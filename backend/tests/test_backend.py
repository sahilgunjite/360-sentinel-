"""Automated integration and unit tests for SENTINEL 360 backend."""

from __future__ import annotations

import asyncio
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import AlertThresholds, Settings
from app.database import RadarDatabase
from app.main import AppState, _process_and_broadcast, state
from app.models import RadarReading
from app.tracking import AlertGenerator, ObjectTracker, classify_zone


@pytest.fixture()
def isolated_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Isolate global AppState to a temporary SQLite database per test."""
    db_file = tmp_path / "test_sentinel.db"
    test_settings = Settings(db_path=str(db_file), simulation_interval_sec=0.02)
    fresh = AppState(test_settings)

    monkeypatch.setattr(state, "settings", fresh.settings)
    monkeypatch.setattr(state, "db", fresh.db)
    monkeypatch.setattr(state, "simulator", fresh.simulator)
    monkeypatch.setattr(state, "serial_reader", fresh.serial_reader)
    monkeypatch.setattr(state, "tracker", fresh.tracker)
    monkeypatch.setattr(state, "alert_generator", fresh.alert_generator)
    monkeypatch.setattr(state, "ws_manager", fresh.ws_manager)
    monkeypatch.setattr(state, "status", fresh.status)
    monkeypatch.setattr(state, "stream_task", None)
    return fresh


def test_detection_zone_classification() -> None:
    """SAFE > 100 cm, WARNING 50-100 cm, CRITICAL < 50 cm, missing echo -> none."""
    thresholds = AlertThresholds(critical_cm=50.0, warning_cm=100.0, safe_cm=200.0)
    assert classify_zone(None, thresholds) == "none"
    assert classify_zone(25.0, thresholds) == "critical"
    assert classify_zone(49.9, thresholds) == "critical"
    assert classify_zone(50.0, thresholds) == "warning"
    assert classify_zone(100.0, thresholds) == "warning"
    assert classify_zone(100.1, thresholds) == "safe"
    assert classify_zone(195.0, thresholds) == "safe"
    assert classify_zone(250.0, thresholds, max_range_cm=200.0) == "none"


def test_sqlite_persistence_and_analytics(tmp_path: Path) -> None:
    """SQLite stores detections/alerts (never 0 cm) and computes accurate analytics."""
    db = RadarDatabase(str(tmp_path / "radar.db"))
    thresholds = AlertThresholds()
    tracker = ObjectTracker()
    alert_gen = AlertGenerator(cooldown_sec=0.0)

    samples = [
        RadarReading(angle=36.0, distance=28.0, source="mock", sequence_number=1),
        RadarReading(angle=92.0, distance=74.0, source="mock", sequence_number=2),
        RadarReading(angle=146.0, distance=145.0, source="mock", sequence_number=3),
        RadarReading(angle=10.0, distance=None, source="mock", sequence_number=4),
    ]

    for reading in samples:
        zone = classify_zone(reading.distance, thresholds)
        tracker.update(reading, zone)
        db.insert_detection(reading, zone, is_demo=True)
        alert = alert_gen.evaluate(reading, zone)
        if alert is not None:
            db.insert_alert(alert)

    records, total = db.get_detections()
    assert total == 3  # None reading must not be persisted as 0 cm
    assert len(records) == 3

    alerts = db.get_alerts()
    assert len(alerts) == 2  # critical + warning

    analytics = db.get_analytics()
    assert analytics["total_detections"] == 3
    assert analytics["critical_alerts"] == 1
    assert analytics["warning_alerts"] == 1
    assert len(tracker.get_targets()) == 3
    assert all(t.is_estimated for t in tracker.get_targets())


def test_rest_endpoints_and_settings(isolated_env: AppState) -> None:
    """Verify health, config, status, mock mode start/stop, and settings validation."""
    from app.main import app

    with TestClient(app) as client:
        assert client.get("/health").json()["database"] == "ok"
        assert client.get("/api/config").status_code == 200
        assert client.get("/api/status").json()["operating_mode"] == "idle"
        assert "ports" in client.get("/api/ports").json()

        # Start and stop Mock Mode cleanly (including duplicate start protection).
        r1 = client.post("/api/mode/mock")
        assert r1.status_code == 200
        assert r1.json()["operating_mode"] == "mock"

        r2 = client.post("/api/mode/mock")
        assert r2.status_code == 200
        assert r2.json()["operating_mode"] == "mock"

        r_stop = client.post("/api/mode/stop")
        assert r_stop.status_code == 200
        assert r_stop.json()["operating_mode"] == "idle"

        # Invalid settings ordering must fail validation (critical >= warning).
        bad_settings = {
            "max_range_cm": 200,
            "safe_threshold_cm": 200,
            "warning_threshold_cm": 60,
            "critical_threshold_cm": 80,
            "audio_alerts_enabled": False,
            "trail_duration_sec": 4.0,
            "simulation_speed_ms": 60,
        }
        assert client.put("/api/settings", json=bad_settings).status_code == 422

        good_settings = {
            "max_range_cm": 250,
            "safe_threshold_cm": 250,
            "warning_threshold_cm": 110,
            "critical_threshold_cm": 45,
            "audio_alerts_enabled": True,
            "trail_duration_sec": 5.0,
            "simulation_speed_ms": 80,
        }
        ok = client.put("/api/settings", json=good_settings)
        assert ok.status_code == 200
        assert ok.json()["max_range_cm"] == 250


def test_websocket_delivery_during_demo_mode(isolated_env: AppState) -> None:
    """WebSocket receives snapshot on connect and telemetry frames when Demo Mode runs."""
    from app.main import app

    with TestClient(app) as client:
        with client.websocket_connect("/ws/radar") as ws:
            snapshot = ws.receive_json()
            assert snapshot["type"] == "snapshot"

            resp = client.post("/api/demo/start")
            assert resp.status_code == 200
            assert resp.json()["demo_mode"] is True

            received = []
            for _ in range(25):
                msg = ws.receive_json()
                if msg["type"] == "telemetry":
                    received.append(msg)

            assert len(received) > 0
            assert all(m["reading"]["source"] == "mock" for m in received)
            assert client.post("/api/demo/stop").status_code == 200
