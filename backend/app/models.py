"""Validated Pydantic data models for radar telemetry, tracking, alerts, and settings."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal, Optional

from pydantic import BaseModel, Field, computed_field, field_validator, model_validator

DataSource = Literal["mock", "hardware"]
ConnectionStatus = Literal["disconnected", "connected", "simulated"]
OperatingMode = Literal["idle", "mock", "hardware"]
AlertSeverity = Literal["info", "warning", "critical"]
DetectionZone = Literal["safe", "warning", "critical", "none"]
MovementTrend = Literal["stationary", "approaching", "receding"]


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class RadarReading(BaseModel):
    """Single ultrasonic reading at a specific servo angle.

    A missing ultrasonic echo is represented as ``distance=None`` (and
    ``detected=False``) rather than ``0.0`` cm, so open space is never
    confused with an obstacle touching the sensor.
    """

    angle: float = Field(..., ge=0.0, le=180.0, description="Servo angle in degrees (0-180).")
    distance: Optional[float] = Field(
        default=None,
        description="Measured distance in cm, or None when no echo is detected.",
    )
    timestamp: datetime = Field(default_factory=_utc_now)
    source: DataSource
    sequence_number: int = Field(..., ge=1, description="Monotonically increasing reading ID.")

    @field_validator("distance")
    @classmethod
    def validate_distance(cls, value: Optional[float]) -> Optional[float]:
        """Ensure detected distances fall within the HC-SR04 valid range (0, 400] cm."""
        if value is None:
            return None
        if value <= 0.0 or value > 400.0:
            raise ValueError("distance must be > 0.0 and <= 400.0 cm, or None for no detection")
        return round(value, 2)

    @computed_field
    @property
    def detected(self) -> bool:
        """True when a valid echo was received; False for missing echoes."""
        return self.distance is not None


class SystemStatus(BaseModel):
    """Snapshot of the backend's current operating state."""

    connection_status: ConnectionStatus = "disconnected"
    operating_mode: OperatingMode = "idle"
    demo_mode: bool = False
    serial_port: Optional[str] = None
    baud_rate: int = 115200
    current_angle: Optional[float] = Field(default=None, ge=0.0, le=180.0)
    current_distance: Optional[float] = None
    current_zone: DetectionZone = "none"
    active_targets: int = 0
    total_detections: int = 0
    critical_alerts: int = 0
    last_error: Optional[str] = None


class Alert(BaseModel):
    """Proximity alert emitted when a detected target enters a monitored zone."""

    id: Optional[int] = None
    severity: AlertSeverity
    distance: float = Field(..., gt=0.0, le=400.0)
    angle: float = Field(..., ge=0.0, le=180.0)
    timestamp: datetime = Field(default_factory=_utc_now)
    message: str = Field(..., min_length=1)
    source: DataSource = "mock"
    acknowledged: bool = False


class TrackedObject(BaseModel):
    """Approximate object estimate derived from raw detections (never raw hardware data)."""

    target_id: str
    estimated_angle: float = Field(..., ge=0.0, le=180.0)
    estimated_distance: float = Field(..., gt=0.0, le=400.0)
    previous_distance: Optional[float] = None
    movement_trend: MovementTrend = "stationary"
    estimated_speed_cm_s: float = 0.0
    zone: DetectionZone
    confidence: float = Field(..., ge=0.0, le=1.0)
    hit_count: int = Field(..., ge=1)
    status: Literal["active", "stale"] = "active"
    source: DataSource
    is_estimated: bool = True
    last_seen: datetime = Field(default_factory=_utc_now)


class DetectionRecord(BaseModel):
    """Persisted detection event stored in SQLite."""

    id: int
    sequence_number: int
    timestamp: datetime
    angle: float
    distance: float
    zone: DetectionZone
    source: DataSource
    is_demo: bool = False


class RadarSettingsUpdate(BaseModel):
    """Validated user-configurable settings payload."""

    max_range_cm: float = Field(..., ge=50.0, le=400.0)
    safe_threshold_cm: float = Field(..., ge=50.0, le=400.0)
    warning_threshold_cm: float = Field(..., gt=0.0, le=400.0)
    critical_threshold_cm: float = Field(..., gt=0.0, le=400.0)
    audio_alerts_enabled: bool = False
    trail_duration_sec: float = Field(..., ge=0.5, le=20.0)
    simulation_speed_ms: int = Field(..., ge=20, le=1000)

    @model_validator(mode="after")
    def validate_thresholds(self) -> "RadarSettingsUpdate":
        if self.critical_threshold_cm >= self.warning_threshold_cm:
            raise ValueError("Critical threshold must be less than warning threshold.")
        if self.warning_threshold_cm > self.safe_threshold_cm:
            raise ValueError("Warning threshold must be less than or equal to safe threshold.")
        if self.safe_threshold_cm > self.max_range_cm:
            raise ValueError("Safe threshold cannot exceed maximum radar range.")
        return self


class SerialConnectRequest(BaseModel):
    """Request body for connecting to a local COM port."""

    port: str = Field(..., min_length=1)
    baud_rate: int = Field(default=115200, gt=0)
