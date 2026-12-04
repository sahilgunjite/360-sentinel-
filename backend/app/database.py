"""Local SQLite persistence for detection history, alerts, analytics, and settings."""

from __future__ import annotations

import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from app.models import Alert, DetectionRecord, DetectionZone, RadarReading, RadarSettingsUpdate


class RadarDatabase:
    """Thread-safe local SQLite repository for SENTINEL 360."""

    def __init__(self, db_path: str) -> None:
        self.db_path = db_path
        self._lock = threading.Lock()
        self.init_db()

    def _connect(self) -> sqlite3.Connection:
        Path(self.db_path).parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def init_db(self) -> None:
        """Create tables and indexes if they do not exist."""
        with self._lock, self._connect() as conn:
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS detections (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    sequence_number INTEGER NOT NULL,
                    timestamp TEXT NOT NULL,
                    angle REAL NOT NULL,
                    distance REAL NOT NULL,
                    zone TEXT NOT NULL,
                    source TEXT NOT NULL,
                    is_demo INTEGER NOT NULL DEFAULT 0
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS alerts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    severity TEXT NOT NULL,
                    angle REAL NOT NULL,
                    distance REAL NOT NULL,
                    timestamp TEXT NOT NULL,
                    message TEXT NOT NULL,
                    source TEXT NOT NULL,
                    acknowledged INTEGER NOT NULL DEFAULT 0
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS app_settings (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    max_range_cm REAL NOT NULL,
                    safe_threshold_cm REAL NOT NULL,
                    warning_threshold_cm REAL NOT NULL,
                    critical_threshold_cm REAL NOT NULL,
                    audio_alerts_enabled INTEGER NOT NULL,
                    trail_duration_sec REAL NOT NULL,
                    simulation_speed_ms INTEGER NOT NULL
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_detections_ts ON detections(timestamp DESC);"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_alerts_ts ON alerts(timestamp DESC);"
            )
            conn.commit()

    def health_check(self) -> bool:
        """Verify SQLite is readable and writable."""
        try:
            with self._lock, self._connect() as conn:
                conn.execute("SELECT 1;").fetchone()
            return True
        except sqlite3.Error:
            return False

    def insert_detection(
        self, reading: RadarReading, zone: DetectionZone, is_demo: bool = False
    ) -> Optional[int]:
        """Persist a detected radar reading. Missing echoes are never stored as 0 cm."""
        if reading.distance is None or zone == "none":
            return None
        with self._lock, self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO detections
                    (sequence_number, timestamp, angle, distance, zone, source, is_demo)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    reading.sequence_number,
                    reading.timestamp.isoformat(),
                    reading.angle,
                    reading.distance,
                    zone,
                    reading.source,
                    1 if is_demo else 0,
                ),
            )
            conn.commit()
            return cur.lastrowid

    def insert_alert(self, alert: Alert) -> Alert:
        """Persist a proximity alert and return it with its assigned SQLite ID."""
        with self._lock, self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO alerts
                    (severity, angle, distance, timestamp, message, source, acknowledged)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    alert.severity,
                    alert.angle,
                    alert.distance,
                    alert.timestamp.isoformat(),
                    alert.message,
                    alert.source,
                    1 if alert.acknowledged else 0,
                ),
            )
            conn.commit()
            return alert.model_copy(update={"id": cur.lastrowid})

    def get_detections(
        self,
        search: Optional[str] = None,
        zone: Optional[str] = None,
        source: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[DetectionRecord], int]:
        """Query persisted detections with filtering and pagination."""
        clauses: list[str] = []
        params: list[Any] = []

        if zone and zone != "all":
            clauses.append("zone = ?")
            params.append(zone)
        if source and source != "all":
            clauses.append("source = ?")
            params.append(source)
        if search and search.strip():
            term = f"%{search.strip()}%"
            clauses.append(
                "(CAST(id AS TEXT) LIKE ? OR zone LIKE ? OR source LIKE ? "
                "OR CAST(angle AS TEXT) LIKE ? OR CAST(distance AS TEXT) LIKE ?)"
            )
            params.extend([term, term, term, term, term])

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""

        with self._lock, self._connect() as conn:
            total_row = conn.execute(
                f"SELECT COUNT(*) AS cnt FROM detections {where_sql}",
                params,
            ).fetchone()
            total = int(total_row["cnt"]) if total_row else 0

            rows = conn.execute(
                f"""
                SELECT id, sequence_number, timestamp, angle, distance, zone, source, is_demo
                FROM detections
                {where_sql}
                ORDER BY id DESC
                LIMIT ? OFFSET ?
                """,
                [*params, limit, offset],
            ).fetchall()

        records = [
            DetectionRecord(
                id=row["id"],
                sequence_number=row["sequence_number"],
                timestamp=datetime.fromisoformat(row["timestamp"]),
                angle=row["angle"],
                distance=row["distance"],
                zone=row["zone"],
                source=row["source"],
                is_demo=bool(row["is_demo"]),
            )
            for row in rows
        ]
        return records, total

    def get_alerts(self, severity: Optional[str] = None, limit: int = 100) -> list[Alert]:
        """Return recent alerts from SQLite."""
        where_sql = ""
        params: list[Any] = []
        if severity and severity != "all":
            where_sql = "WHERE severity = ?"
            params.append(severity)

        with self._lock, self._connect() as conn:
            rows = conn.execute(
                f"""
                SELECT id, severity, angle, distance, timestamp, message, source, acknowledged
                FROM alerts
                {where_sql}
                ORDER BY id DESC
                LIMIT ?
                """,
                [*params, limit],
            ).fetchall()

        return [
            Alert(
                id=row["id"],
                severity=row["severity"],
                angle=row["angle"],
                distance=row["distance"],
                timestamp=datetime.fromisoformat(row["timestamp"]),
                message=row["message"],
                source=row["source"],
                acknowledged=bool(row["acknowledged"]),
            )
            for row in rows
        ]

    def acknowledge_alert(self, alert_id: int) -> bool:
        """Mark an alert as acknowledged."""
        with self._lock, self._connect() as conn:
            cur = conn.execute("UPDATE alerts SET acknowledged = 1 WHERE id = ?", (alert_id,))
            conn.commit()
            return cur.rowcount > 0

    def clear_alerts(self) -> int:
        """Delete all stored alerts."""
        with self._lock, self._connect() as conn:
            cur = conn.execute("DELETE FROM alerts")
            conn.commit()
            return cur.rowcount

    def clear_detections(self) -> int:
        """Delete all stored detections."""
        with self._lock, self._connect() as conn:
            cur = conn.execute("DELETE FROM detections")
            conn.commit()
            return cur.rowcount

    def get_counts(self) -> tuple[int, int]:
        """Return (total_detections, critical_alerts) quickly for SystemStatus."""
        with self._lock, self._connect() as conn:
            det_row = conn.execute("SELECT COUNT(*) AS cnt FROM detections").fetchone()
            crit_row = conn.execute(
                "SELECT COUNT(*) AS cnt FROM alerts WHERE severity = 'critical' AND acknowledged = 0"
            ).fetchone()
        return (
            int(det_row["cnt"]) if det_row else 0,
            int(crit_row["cnt"]) if crit_row else 0,
        )

    def get_analytics(self) -> dict[str, Any]:
        """Aggregate real SQLite detections and alerts for the Recharts analytics page."""
        with self._lock, self._connect() as conn:
            summary = conn.execute(
                """
                SELECT
                    COUNT(*) AS total_detections,
                    AVG(distance) AS avg_distance,
                    MIN(distance) AS min_distance,
                    MAX(distance) AS max_distance
                FROM detections
                """
            ).fetchone()

            zone_rows = conn.execute(
                "SELECT zone, COUNT(*) AS cnt FROM detections GROUP BY zone"
            ).fetchall()

            alert_rows = conn.execute(
                "SELECT severity, COUNT(*) AS cnt FROM alerts GROUP BY severity"
            ).fetchall()

            sector_rows = conn.execute(
                """
                SELECT
                    CASE
                        WHEN angle < 60 THEN 'Left (0-60°)'
                        WHEN angle <= 120 THEN 'Center (60-120°)'
                        ELSE 'Right (120-180°)'
                    END AS sector,
                    COUNT(*) AS detections,
                    ROUND(AVG(distance), 1) AS avg_distance
                FROM detections
                GROUP BY sector
                """
            ).fetchall()

            dist_rows = conn.execute(
                """
                SELECT
                    CASE
                        WHEN distance < 50 THEN '0-50 cm'
                        WHEN distance <= 100 THEN '50-100 cm'
                        WHEN distance <= 150 THEN '100-150 cm'
                        ELSE '150+ cm'
                    END AS bucket,
                    COUNT(*) AS count
                FROM detections
                GROUP BY bucket
                """
            ).fetchall()

            recent_rows = conn.execute(
                """
                SELECT timestamp, distance, zone
                FROM detections
                ORDER BY id DESC
                LIMIT 120
                """
            ).fetchall()

        zone_counts = {"safe": 0, "warning": 0, "critical": 0}
        for row in zone_rows:
            if row["zone"] in zone_counts:
                zone_counts[row["zone"]] = int(row["cnt"])

        alert_counts = {"critical": 0, "warning": 0, "info": 0}
        for row in alert_rows:
            if row["severity"] in alert_counts:
                alert_counts[row["severity"]] = int(row["cnt"])

        # Group recent detections into chronological time buckets (HH:MM:SS).
        buckets: dict[str, dict[str, Any]] = {}
        for row in reversed(recent_rows):
            dt = datetime.fromisoformat(row["timestamp"]).astimezone(timezone.utc)
            label = dt.strftime("%H:%M:%S")
            if label not in buckets:
                buckets[label] = {
                    "time": label,
                    "detections": 0,
                    "critical": 0,
                    "warning": 0,
                    "safe": 0,
                    "total_dist": 0.0,
                }
            b = buckets[label]
            b["detections"] += 1
            b["total_dist"] += float(row["distance"])
            if row["zone"] in ("critical", "warning", "safe"):
                b[row["zone"]] += 1

        detections_over_time = [
            {
                "time": b["time"],
                "detections": b["detections"],
                "avgDistance": round(b["total_dist"] / b["detections"], 1),
                "critical": b["critical"],
                "warning": b["warning"],
                "safe": b["safe"],
            }
            for b in list(buckets.values())[-20:]
        ]

        dist_map = {row["bucket"]: int(row["count"]) for row in dist_rows}
        distance_distribution = [
            {"range": label, "count": dist_map.get(label, 0)}
            for label in ("0-50 cm", "50-100 cm", "100-150 cm", "150+ cm")
        ]

        sector_map = {row["sector"]: row for row in sector_rows}
        sector_activity = [
            {
                "sector": label,
                "detections": int(sector_map[label]["detections"]) if label in sector_map else 0,
                "avgDistance": float(sector_map[label]["avg_distance"]) if label in sector_map else 0.0,
            }
            for label in ("Left (0-60°)", "Center (60-120°)", "Right (120-180°)")
        ]

        total_det = int(summary["total_detections"]) if summary else 0
        return {
            "total_detections": total_det,
            "average_distance_cm": round(float(summary["avg_distance"]), 1)
            if summary and summary["avg_distance"] is not None
            else None,
            "min_distance_cm": round(float(summary["min_distance"]), 1)
            if summary and summary["min_distance"] is not None
            else None,
            "max_distance_cm": round(float(summary["max_distance"]), 1)
            if summary and summary["max_distance"] is not None
            else None,
            "total_alerts": sum(alert_counts.values()),
            "critical_alerts": alert_counts["critical"],
            "warning_alerts": alert_counts["warning"],
            "zone_distribution": [
                {"zone": "Safe", "key": "safe", "count": zone_counts["safe"]},
                {"zone": "Warning", "key": "warning", "count": zone_counts["warning"]},
                {"zone": "Critical", "key": "critical", "count": zone_counts["critical"]},
            ],
            "distance_distribution": distance_distribution,
            "sector_activity": sector_activity,
            "detections_over_time": detections_over_time,
        }

    def load_settings_override(self) -> Optional[RadarSettingsUpdate]:
        """Load persisted user settings if saved previously."""
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT * FROM app_settings WHERE id = 1").fetchone()
        if row is None:
            return None
        return RadarSettingsUpdate(
            max_range_cm=row["max_range_cm"],
            safe_threshold_cm=row["safe_threshold_cm"],
            warning_threshold_cm=row["warning_threshold_cm"],
            critical_threshold_cm=row["critical_threshold_cm"],
            audio_alerts_enabled=bool(row["audio_alerts_enabled"]),
            trail_duration_sec=row["trail_duration_sec"],
            simulation_speed_ms=row["simulation_speed_ms"],
        )

    def save_settings_override(self, update: RadarSettingsUpdate) -> None:
        """Persist validated user settings to SQLite."""
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO app_settings (
                    id, max_range_cm, safe_threshold_cm, warning_threshold_cm,
                    critical_threshold_cm, audio_alerts_enabled, trail_duration_sec,
                    simulation_speed_ms
                )
                VALUES (1, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    max_range_cm = excluded.max_range_cm,
                    safe_threshold_cm = excluded.safe_threshold_cm,
                    warning_threshold_cm = excluded.warning_threshold_cm,
                    critical_threshold_cm = excluded.critical_threshold_cm,
                    audio_alerts_enabled = excluded.audio_alerts_enabled,
                    trail_duration_sec = excluded.trail_duration_sec,
                    simulation_speed_ms = excluded.simulation_speed_ms
                """,
                (
                    update.max_range_cm,
                    update.safe_threshold_cm,
                    update.warning_threshold_cm,
                    update.critical_threshold_cm,
                    1 if update.audio_alerts_enabled else 0,
                    update.trail_duration_sec,
                    update.simulation_speed_ms,
                ),
            )
            conn.commit()
