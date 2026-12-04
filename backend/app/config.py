"""Application configuration loaded from environment variables with safe defaults."""

from __future__ import annotations

import os
from pathlib import Path

from pydantic import BaseModel, Field, model_validator


BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DB_PATH = BASE_DIR / "data" / "sentinel360.db"


class AlertThresholds(BaseModel):
    """Distance thresholds (in centimeters) for spatial awareness zones.

    - CRITICAL: distance < critical_cm (default < 50 cm)
    - WARNING:  critical_cm <= distance <= warning_cm (default 50-100 cm)
    - SAFE:     distance > warning_cm (default > 100 cm)
    """

    critical_cm: float = Field(default=50.0, gt=0.0, le=400.0)
    warning_cm: float = Field(default=100.0, gt=0.0, le=400.0)
    safe_cm: float = Field(default=200.0, gt=0.0, le=400.0)

    @model_validator(mode="after")
    def validate_order(self) -> "AlertThresholds":
        if self.critical_cm >= self.warning_cm:
            raise ValueError("critical_cm must be strictly less than warning_cm")
        if self.warning_cm > self.safe_cm:
            raise ValueError("warning_cm must be less than or equal to safe_cm")
        return self


class Settings(BaseModel):
    """Global backend settings for SENTINEL 360."""

    app_name: str = "SENTINEL 360"
    default_radar_range_cm: float = Field(default=200.0, ge=50.0, le=400.0)
    alert_thresholds: AlertThresholds = Field(default_factory=AlertThresholds)
    serial_baud_rate: int = Field(default=115200, gt=0)
    simulation_interval_sec: float = Field(default=0.06, ge=0.02, le=2.0)
    audio_alerts_enabled: bool = False
    trail_duration_sec: float = Field(default=4.0, ge=0.5, le=20.0)
    db_path: str = str(DEFAULT_DB_PATH)


def _get_float_env(name: str, default: float) -> float:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        return float(raw)
    except ValueError:
        return default


def _get_int_env(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        return int(raw)
    except ValueError:
        return default


def load_settings() -> Settings:
    """Build a Settings instance from local environment variables."""
    return Settings(
        app_name=os.getenv("SENTINEL_APP_NAME", "SENTINEL 360"),
        default_radar_range_cm=_get_float_env("SENTINEL_RADAR_RANGE_CM", 200.0),
        alert_thresholds=AlertThresholds(
            critical_cm=_get_float_env("SENTINEL_CRITICAL_DISTANCE_CM", 50.0),
            warning_cm=_get_float_env("SENTINEL_WARNING_DISTANCE_CM", 100.0),
            safe_cm=_get_float_env("SENTINEL_SAFE_DISTANCE_CM", 200.0),
        ),
        serial_baud_rate=_get_int_env("SENTINEL_SERIAL_BAUD_RATE", 115200),
        simulation_interval_sec=_get_float_env("SENTINEL_SIMULATION_INTERVAL_SEC", 0.06),
        db_path=os.getenv("SENTINEL_DB_PATH", str(DEFAULT_DB_PATH)),
    )


settings = load_settings()
