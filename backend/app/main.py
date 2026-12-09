"""FastAPI application entry point for SENTINEL 360."""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager, suppress
import time
from typing import Any, Optional

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
import serial

from app.config import AlertThresholds, Settings, load_settings
from app.database import RadarDatabase
from app.models import (
    Alert,
    RadarReading,
    RadarSettingsUpdate,
    SerialConnectRequest,
    SystemStatus,
    TrackedObject,
)
from app.serial_reader import SerialReader, list_available_ports
from app.simulator import MockRadarSimulator
from app.tracking import AlertGenerator, ObjectTracker, classify_zone
from app.ws_manager import ConnectionManager


class AppState:
    """Holds shared runtime state for the FastAPI application."""

    def __init__(self, app_settings: Settings) -> None:
        self.settings = app_settings
        self.db = RadarDatabase(app_settings.db_path)
        self._apply_saved_settings()

        self.simulator = MockRadarSimulator(
            interval_sec=self.settings.simulation_interval_sec,
            max_range_cm=self.settings.default_radar_range_cm,
        )
        self.serial_reader = SerialReader(baud_rate=self.settings.serial_baud_rate)
        self.tracker = ObjectTracker()
        self.alert_generator = AlertGenerator()
        self.ws_manager = ConnectionManager()
        self.mode_lock = asyncio.Lock()
        self.stream_task: Optional[asyncio.Task[None]] = None

        total_det, crit_alerts = self.db.get_counts()
        self.status = SystemStatus(
            baud_rate=self.settings.serial_baud_rate,
            total_detections=total_det,
            critical_alerts=crit_alerts,
        )

    def _apply_saved_settings(self) -> None:
        saved = self.db.load_settings_override()
        if saved is None:
            return
        self.settings.default_radar_range_cm = saved.max_range_cm
        self.settings.alert_thresholds = AlertThresholds(
            critical_cm=saved.critical_threshold_cm,
            warning_cm=saved.warning_threshold_cm,
            safe_cm=saved.safe_threshold_cm,
        )
        self.settings.audio_alerts_enabled = saved.audio_alerts_enabled
        self.settings.trail_duration_sec = saved.trail_duration_sec
        self.settings.simulation_interval_sec = saved.simulation_speed_ms / 1000.0


state = AppState(load_settings())


def _settings_view() -> dict[str, Any]:
    return {
        "max_range_cm": state.settings.default_radar_range_cm,
        "safe_threshold_cm": state.settings.alert_thresholds.safe_cm,
        "warning_threshold_cm": state.settings.alert_thresholds.warning_cm,
        "critical_threshold_cm": state.settings.alert_thresholds.critical_cm,
        "audio_alerts_enabled": state.settings.audio_alerts_enabled,
        "trail_duration_sec": state.settings.trail_duration_sec,
        "simulation_speed_ms": int(round(state.settings.simulation_interval_sec * 1000)),
    }


async def _process_and_broadcast(reading: RadarReading) -> None:
    """Classify zone, update tracking, persist history/alerts, and broadcast via WS."""
    zone = classify_zone(
        reading.distance,
        state.settings.alert_thresholds,
        max_range_cm=state.settings.default_radar_range_cm,
    )
    tracked = state.tracker.update(reading, zone)

    if reading.distance is not None and zone != "none":
        state.db.insert_detection(reading, zone, is_demo=state.status.demo_mode)

    generated_alert = state.alert_generator.evaluate(reading, zone)
    stored_alert: Optional[Alert] = None
    if generated_alert is not None:
        stored_alert = state.db.insert_alert(generated_alert)

    total_det, crit_alerts = state.db.get_counts()
    state.status.current_angle = reading.angle
    state.status.current_distance = reading.distance
    state.status.current_zone = zone
    state.status.active_targets = len([t for t in tracked if t.status == "active"])
    state.status.total_detections = total_det
    state.status.critical_alerts = crit_alerts

    payload = {
        "type": "telemetry",
        "reading": reading.model_dump(mode="json"),
        "zone": zone,
        "tracked_objects": [t.model_dump(mode="json") for t in tracked],
        "alert": stored_alert.model_dump(mode="json") if stored_alert else None,
        "status": state.status.model_dump(mode="json"),
    }
    await state.ws_manager.broadcast_json(payload)


async def _mock_stream_loop() -> None:
    """Continuously generate mock readings and broadcast them over WebSocket."""
    try:
        while state.simulator.is_running:
            reading = state.simulator.next_reading()
            await _process_and_broadcast(reading)
            await asyncio.sleep(state.simulator.interval_sec)
    except asyncio.CancelledError:
        raise
    except Exception as exc:
        state.status.last_error = f"Simulator error: {exc}"
        state.simulator.stop()
        state.status.connection_status = "disconnected"
        state.status.operating_mode = "idle"


async def _hardware_stream_loop() -> None:
    """Continuously poll the connected serial port and broadcast valid readings."""
    started_at = time.monotonic()
    valid_frames = 0
    warned_no_frames = False

    try:
        while state.serial_reader.is_connected:
            try:
                reading = await asyncio.to_thread(state.serial_reader.read_once)
            except ConnectionError as exc:
                state.status.last_error = str(exc)
                state.status.connection_status = "disconnected"
                state.status.operating_mode = "idle"
                state.status.serial_port = None
                await state.ws_manager.broadcast_json(
                    {
                        "type": "status",
                        "status": state.status.model_dump(mode="json"),
                        "tracked_objects": [
                            t.model_dump(mode="json") for t in state.tracker.get_targets()
                        ],
                    }
                )
                break

            if reading is not None:
                valid_frames += 1
                if state.status.last_error is not None:
                    state.status.last_error = None
                await _process_and_broadcast(reading)
            else:
                if (
                    valid_frames == 0
                    and not warned_no_frames
                    and (time.monotonic() - started_at) >= 4.0
                ):
                    warned_no_frames = True
                    state.status.last_error = (
                        f"Connected to {state.serial_reader.port} at "
                        f"{state.serial_reader.baud_rate} bps, but no valid radar frames "
                        "received yet. Check Baud Rate (many Arduino sketches use 9600) "
                        "and serial format (<angle>,<distance>)."
                    )
                    await state.ws_manager.broadcast_json(
                        {
                            "type": "status",
                            "status": state.status.model_dump(mode="json"),
                            "tracked_objects": [
                                t.model_dump(mode="json") for t in state.tracker.get_targets()
                            ],
                        }
                    )
                await asyncio.sleep(0.01)
    except asyncio.CancelledError:
        raise


async def _stop_active_streams_locked() -> None:
    """Stop simulator or hardware stream tasks cleanly (must hold ``state.mode_lock``)."""
    state.simulator.stop()
    state.serial_reader.disconnect()

    if state.stream_task is not None and not state.stream_task.done():
        state.stream_task.cancel()
        with suppress(asyncio.CancelledError):
            await state.stream_task

    state.stream_task = None
    state.status.connection_status = "disconnected"
    state.status.operating_mode = "idle"
    state.status.demo_mode = False
    state.status.serial_port = None


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Handle FastAPI startup and shutdown cleanly."""
    yield
    async with state.mode_lock:
        await _stop_active_streams_locked()
    await state.ws_manager.close_all()


app = FastAPI(
    title=state.settings.app_name,
    description="Local real-time radar and spatial awareness backend.",
    version="0.2.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "http://localhost:5175",
        "http://127.0.0.1:5175",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
async def root() -> dict[str, str]:
    """Return application name and current running status."""
    return {
        "application": state.settings.app_name,
        "status": "running",
        "mode": state.status.operating_mode,
    }


@app.get("/health")
async def health() -> dict[str, Any]:
    """Return backend and SQLite health status."""
    db_ok = state.db.health_check()
    return {
        "status": "healthy" if db_ok else "degraded",
        "database": "ok" if db_ok else "error",
        "mode": state.status.operating_mode,
        "ws_clients": len(state.ws_manager.active_connections),
    }


@app.get("/api/status", response_model=SystemStatus)
async def get_status() -> SystemStatus:
    """Return current system connection and sweep status."""
    total_det, crit_alerts = state.db.get_counts()
    state.status.total_detections = total_det
    state.status.critical_alerts = crit_alerts
    return state.status


@app.get("/api/config", response_model=Settings)
async def get_config() -> Settings:
    """Return active backend configuration."""
    return state.settings


@app.get("/api/settings")
async def get_settings() -> dict[str, Any]:
    """Return flattened user-configurable settings."""
    return _settings_view()


@app.put("/api/settings")
async def update_settings(payload: RadarSettingsUpdate) -> dict[str, Any]:
    """Validate, persist, and apply radar settings live."""
    state.settings.default_radar_range_cm = payload.max_range_cm
    state.settings.alert_thresholds = AlertThresholds(
        critical_cm=payload.critical_threshold_cm,
        warning_cm=payload.warning_threshold_cm,
        safe_cm=payload.safe_threshold_cm,
    )
    state.settings.audio_alerts_enabled = payload.audio_alerts_enabled
    state.settings.trail_duration_sec = payload.trail_duration_sec
    state.settings.simulation_interval_sec = payload.simulation_speed_ms / 1000.0

    state.simulator.max_range_cm = payload.max_range_cm
    state.simulator.interval_sec = state.settings.simulation_interval_sec
    state.db.save_settings_override(payload)
    return _settings_view()


@app.get("/api/ports")
async def get_ports() -> dict[str, list[dict[str, str]]]:
    """List available local serial/COM ports."""
    return {"ports": list_available_ports()}


@app.post("/api/mode/mock", response_model=SystemStatus)
async def start_mock_mode() -> SystemStatus:
    """Enable Mock Mode and start streaming simulated radar readings."""
    async with state.mode_lock:
        if state.status.operating_mode == "mock" and state.simulator.is_running:
            return state.status
        await _stop_active_streams_locked()
        state.status.last_error = None
        state.simulator.max_range_cm = state.settings.default_radar_range_cm
        state.simulator.interval_sec = state.settings.simulation_interval_sec
        state.simulator.start()
        state.status.connection_status = "simulated"
        state.status.operating_mode = "mock"
        state.status.demo_mode = False
        state.stream_task = asyncio.create_task(_mock_stream_loop())
    return state.status


@app.post("/api/mode/restart", response_model=SystemStatus)
async def restart_mock_mode() -> SystemStatus:
    """Reset sweep angle/sequence and restart Mock Mode cleanly."""
    async with state.mode_lock:
        was_demo = state.status.demo_mode
        await _stop_active_streams_locked()
        state.simulator.reset()
        state.tracker.reset()
        state.alert_generator.reset()
        state.status.last_error = None
        state.status.current_angle = None
        state.status.current_distance = None
        state.status.current_zone = "none"
        state.status.active_targets = 0
        state.simulator.max_range_cm = state.settings.default_radar_range_cm
        state.simulator.interval_sec = state.settings.simulation_interval_sec
        state.simulator.start()
        state.status.connection_status = "simulated"
        state.status.operating_mode = "mock"
        state.status.demo_mode = was_demo
        state.stream_task = asyncio.create_task(_mock_stream_loop())
    return state.status


@app.post("/api/mode/stop", response_model=SystemStatus)
async def stop_mode() -> SystemStatus:
    """Stop any active simulation or hardware stream and return to idle mode."""
    async with state.mode_lock:
        await _stop_active_streams_locked()
    await state.ws_manager.broadcast_json(
        {
            "type": "status",
            "status": state.status.model_dump(mode="json"),
            "tracked_objects": [t.model_dump(mode="json") for t in state.tracker.get_targets()],
        }
    )
    return state.status


@app.post("/api/demo/start", response_model=SystemStatus)
async def start_demo_mode() -> SystemStatus:
    """Activate 5-minute Demo Mode using the deterministic backend simulator."""
    async with state.mode_lock:
        await _stop_active_streams_locked()
        state.simulator.reset()
        state.tracker.reset()
        state.alert_generator.reset()
        state.status.last_error = None
        state.simulator.max_range_cm = state.settings.default_radar_range_cm
        state.simulator.interval_sec = state.settings.simulation_interval_sec
        state.simulator.start()
        state.status.connection_status = "simulated"
        state.status.operating_mode = "mock"
        state.status.demo_mode = True
        state.stream_task = asyncio.create_task(_mock_stream_loop())
    return state.status


@app.post("/api/demo/stop", response_model=SystemStatus)
async def stop_demo_mode() -> SystemStatus:
    """Stop Demo Mode and return to idle."""
    return await stop_mode()


@app.post("/api/hardware/connect", response_model=SystemStatus)
async def connect_hardware(req: SerialConnectRequest) -> SystemStatus:
    """Attempt an explicit connection to an Arduino COM port (never fakes connection)."""
    async with state.mode_lock:
        await _stop_active_streams_locked()
        state.tracker.reset()
        state.alert_generator.reset()
        state.serial_reader.baud_rate = req.baud_rate
        try:
            state.serial_reader.connect(req.port)
        except (serial.SerialException, OSError, ValueError) as exc:
            state.status.connection_status = "disconnected"
            state.status.operating_mode = "idle"
            state.status.serial_port = None
            state.status.last_error = f"Failed to open {req.port}: {exc}"
            raise HTTPException(status_code=400, detail=state.status.last_error) from exc

        state.status.last_error = None
        state.status.connection_status = "connected"
        state.status.operating_mode = "hardware"
        state.status.serial_port = req.port
        state.status.baud_rate = req.baud_rate
        state.status.current_angle = None
        state.status.current_distance = None
        state.status.current_zone = "none"
        state.status.active_targets = 0
        state.stream_task = asyncio.create_task(_hardware_stream_loop())
    await state.ws_manager.broadcast_json(
        {
            "type": "status",
            "status": state.status.model_dump(mode="json"),
            "tracked_objects": [],
        }
    )
    return state.status


@app.post("/api/hardware/disconnect", response_model=SystemStatus)
async def disconnect_hardware() -> SystemStatus:
    """Disconnect active serial port cleanly."""
    return await stop_mode()


@app.get("/api/tracking", response_model=list[TrackedObject])
async def get_tracking() -> list[TrackedObject]:
    """Return current approximate tracked object estimates."""
    return state.tracker.get_targets()


@app.get("/api/history")
async def get_history(
    search: Optional[str] = Query(default=None),
    zone: Optional[str] = Query(default=None),
    source: Optional[str] = Query(default=None),
    limit: int = Query(default=25, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    """Return paginated SQLite detection history."""
    records, total = state.db.get_detections(
        search=search, zone=zone, source=source, limit=limit, offset=offset
    )
    return {
        "items": [r.model_dump(mode="json") for r in records],
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@app.delete("/api/history")
async def clear_history() -> dict[str, int]:
    """Clear stored detection history from SQLite."""
    deleted = state.db.clear_detections()
    total_det, crit_alerts = state.db.get_counts()
    state.status.total_detections = total_det
    state.status.critical_alerts = crit_alerts
    return {"deleted": deleted}


@app.get("/api/alerts", response_model=list[Alert])
async def get_alerts(
    severity: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
) -> list[Alert]:
    """Return stored alerts from SQLite."""
    return state.db.get_alerts(severity=severity, limit=limit)


@app.post("/api/alerts/{alert_id}/acknowledge")
async def acknowledge_alert(alert_id: int) -> dict[str, Any]:
    """Acknowledge a specific alert by ID."""
    ok = state.db.acknowledge_alert(alert_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Alert not found")
    _, crit_alerts = state.db.get_counts()
    state.status.critical_alerts = crit_alerts
    return {"acknowledged": True, "id": alert_id}


@app.delete("/api/alerts")
async def clear_alerts() -> dict[str, int]:
    """Clear stored alerts from SQLite."""
    deleted = state.db.clear_alerts()
    total_det, crit_alerts = state.db.get_counts()
    state.status.total_detections = total_det
    state.status.critical_alerts = crit_alerts
    return {"deleted": deleted}


@app.get("/api/analytics")
async def get_analytics() -> dict[str, Any]:
    """Return aggregated statistics and chart datasets computed from SQLite."""
    return state.db.get_analytics()


@app.websocket("/ws/radar")
async def radar_websocket(websocket: WebSocket) -> None:
    """WebSocket endpoint streaming live radar readings to frontend clients."""
    await state.ws_manager.connect(websocket)
    try:
        await websocket.send_json(
            {
                "type": "snapshot",
                "status": state.status.model_dump(mode="json"),
                "tracked_objects": [
                    t.model_dump(mode="json") for t in state.tracker.get_targets()
                ],
            }
        )
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        state.ws_manager.disconnect(websocket)
    except Exception:
        state.ws_manager.disconnect(websocket)
