"""Detection zone classification, alert generation, and approximate object tracking.

All tracking outputs in this module are clearly separated from raw sensor readings
(RadarReading) and explicitly marked as approximate estimates.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from app.config import AlertThresholds
from app.models import Alert, DetectionZone, MovementTrend, RadarReading, TrackedObject


def classify_zone(
    distance: Optional[float],
    thresholds: AlertThresholds,
    max_range_cm: float = 200.0,
) -> DetectionZone:
    """Classify a measured distance into CRITICAL, WARNING, SAFE, or none."""
    if distance is None or distance > max_range_cm:
        return "none"
    if distance < thresholds.critical_cm:
        return "critical"
    if distance <= thresholds.warning_cm:
        return "warning"
    return "safe"


class ObjectTracker:
    """Groups adjacent raw detections into approximate tracked object estimates."""

    def __init__(
        self,
        angle_tolerance: float = 12.0,
        distance_tolerance: float = 30.0,
        stale_after_sec: float = 12.0,
        expire_after_sec: float = 30.0,
    ) -> None:
        self.angle_tolerance = angle_tolerance
        self.distance_tolerance = distance_tolerance
        self.stale_after_sec = stale_after_sec
        self.expire_after_sec = expire_after_sec
        self._targets: dict[str, TrackedObject] = {}
        self._next_id = 1

    def reset(self) -> None:
        """Clear all tracked target estimates."""
        self._targets.clear()
        self._next_id = 1

    def _prune(self, now: datetime) -> None:
        expired_ids: list[str] = []
        for target_id, obj in self._targets.items():
            age = (now - obj.last_seen).total_seconds()
            if age > self.expire_after_sec:
                expired_ids.append(target_id)
            elif age > self.stale_after_sec:
                obj.status = "stale"
        for target_id in expired_ids:
            self._targets.pop(target_id, None)

    def update(self, reading: RadarReading, zone: DetectionZone) -> list[TrackedObject]:
        """Update target estimates from a reading and return current targets."""
        now = reading.timestamp
        self._prune(now)

        if reading.distance is None or zone == "none":
            return self.get_targets()

        best_match: Optional[TrackedObject] = None
        best_score = float("inf")
        for obj in self._targets.values():
            if obj.source != reading.source:
                continue
            angle_diff = abs(obj.estimated_angle - reading.angle)
            dist_diff = abs(obj.estimated_distance - reading.distance)
            if angle_diff <= self.angle_tolerance and dist_diff <= self.distance_tolerance:
                score = angle_diff + dist_diff
                if score < best_score:
                    best_score = score
                    best_match = obj

        if best_match is None:
            target_id = f"TGT-{self._next_id:02d}"
            self._next_id += 1
            self._targets[target_id] = TrackedObject(
                target_id=target_id,
                estimated_angle=round(reading.angle, 1),
                estimated_distance=round(reading.distance, 1),
                previous_distance=None,
                movement_trend="stationary",
                estimated_speed_cm_s=0.0,
                zone=zone,
                confidence=0.55,
                hit_count=1,
                status="active",
                source=reading.source,
                is_estimated=True,
                last_seen=now,
            )
        else:
            dt = max((now - best_match.last_seen).total_seconds(), 0.05)
            prev_dist = best_match.estimated_distance
            smoothed_angle = round(0.65 * best_match.estimated_angle + 0.35 * reading.angle, 1)
            smoothed_dist = round(0.65 * prev_dist + 0.35 * reading.distance, 1)
            delta = smoothed_dist - prev_dist

            trend: MovementTrend = "stationary"
            if delta < -1.0:
                trend = "approaching"
            elif delta > 1.0:
                trend = "receding"

            best_match.previous_distance = prev_dist
            best_match.estimated_angle = smoothed_angle
            best_match.estimated_distance = smoothed_dist
            best_match.movement_trend = trend
            best_match.estimated_speed_cm_s = round(abs(delta) / dt, 1)
            best_match.zone = zone
            best_match.hit_count += 1
            best_match.confidence = round(min(0.99, 0.5 + best_match.hit_count * 0.05), 2)
            best_match.status = "active"
            best_match.last_seen = now

        return self.get_targets()

    def get_targets(self) -> list[TrackedObject]:
        """Return active/stale tracked objects sorted by target ID."""
        return sorted(self._targets.values(), key=lambda t: t.target_id)


class AlertGenerator:
    """Creates cooldown-throttled alerts for WARNING and CRITICAL detections."""

    def __init__(self, cooldown_sec: float = 4.0) -> None:
        self.cooldown_sec = cooldown_sec
        self._last_alert_by_sector: dict[int, tuple[datetime, str]] = {}

    def reset(self) -> None:
        """Clear alert cooldown history."""
        self._last_alert_by_sector.clear()

    def evaluate(self, reading: RadarReading, zone: DetectionZone) -> Optional[Alert]:
        """Return an Alert if the reading warrants notification, else None."""
        if reading.distance is None or zone not in ("warning", "critical"):
            return None

        sector = int(reading.angle // 15)
        now = reading.timestamp or datetime.now(timezone.utc)
        last = self._last_alert_by_sector.get(sector)

        if last is not None:
            last_time, last_zone = last
            elapsed = (now - last_time).total_seconds()
            # Suppress repeated alerts in the same sector unless severity escalates.
            if elapsed < self.cooldown_sec and not (last_zone == "warning" and zone == "critical"):
                return None

        self._last_alert_by_sector[sector] = (now, zone)
        if zone == "critical":
            msg = f"CRITICAL intrusion at {reading.angle:.0f}° ({reading.distance:.1f} cm)"
        else:
            msg = f"WARNING object detected at {reading.angle:.0f}° ({reading.distance:.1f} cm)"

        return Alert(
            severity=zone,
            distance=reading.distance,
            angle=reading.angle,
            timestamp=now,
            message=msg,
            source=reading.source,
            acknowledged=False,
        )
