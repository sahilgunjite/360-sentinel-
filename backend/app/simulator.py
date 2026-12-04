"""Hardware-independent simulated radar sweep generator for Mock Mode."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Sequence

from app.models import RadarReading


@dataclass(frozen=True)
class SimulatedTarget:
    """Stationary virtual target positioned at a fixed angle and distance."""

    angle: float
    distance: float
    angular_width: float = 4.0


# Deterministic targets covering all three spatial zones:
# - Target 1: CRITICAL (< 50 cm)
# - Target 2: WARNING  (50-100 cm)
# - Target 3: SAFE     (> 100 cm)
DEFAULT_TARGETS: tuple[SimulatedTarget, ...] = (
    SimulatedTarget(angle=36.0, distance=28.0, angular_width=4.0),
    SimulatedTarget(angle=92.0, distance=74.0, angular_width=5.0),
    SimulatedTarget(angle=146.0, distance=145.0, angular_width=4.0),
)


class MockRadarSimulator:
    """Generates deterministic 0-180 degree radar sweep readings without hardware."""

    def __init__(
        self,
        interval_sec: float = 0.06,
        step_degrees: float = 2.0,
        max_range_cm: float = 200.0,
        targets: Sequence[SimulatedTarget] = DEFAULT_TARGETS,
    ) -> None:
        self.interval_sec = interval_sec
        self.step_degrees = step_degrees
        self.max_range_cm = max_range_cm
        self.targets = list(targets)
        self._running = False
        self._current_angle = 0.0
        self._direction = 1
        self._sequence_number = 0

    @property
    def is_running(self) -> bool:
        """Whether Mock Mode simulation is currently active."""
        return self._running

    @property
    def current_angle(self) -> float:
        """Most recent servo angle in the simulated sweep."""
        return self._current_angle

    def start(self) -> None:
        """Enable the simulator."""
        self._running = True

    def stop(self) -> None:
        """Pause/stop the simulator."""
        self._running = False

    def reset(self) -> None:
        """Reset sweep position and sequence counter."""
        self._current_angle = 0.0
        self._direction = 1
        self._sequence_number = 0

    def _measure_at_angle(self, angle: float) -> float | None:
        """Return the closest in-range target distance at ``angle``, or None if open space."""
        hits = [
            target.distance
            for target in self.targets
            if abs(angle - target.angle) <= target.angular_width
            and target.distance <= self.max_range_cm
        ]
        if not hits:
            return None
        return min(hits)

    def next_reading(self) -> RadarReading:
        """Advance one sweep step and return a validated mock RadarReading."""
        angle = self._current_angle
        self._sequence_number += 1
        distance = self._measure_at_angle(angle)

        reading = RadarReading(
            angle=angle,
            distance=distance,
            source="mock",
            sequence_number=self._sequence_number,
        )

        # Advance angle for the next step, reversing cleanly at 0 and 180 degrees.
        next_angle = angle + (self._direction * self.step_degrees)
        if next_angle >= 180.0:
            self._current_angle = 180.0
            self._direction = -1
        elif next_angle <= 0.0:
            self._current_angle = 0.0
            self._direction = 1
        else:
            self._current_angle = next_angle

        return reading
