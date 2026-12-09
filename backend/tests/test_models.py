"""Automated unit tests for SENTINEL 360 models, simulator, and serial parser."""

from __future__ import annotations

from datetime import datetime

import pytest
from pydantic import ValidationError

from app.models import Alert, RadarReading, SystemStatus
from app.serial_reader import SerialReader
from app.simulator import DEFAULT_TARGETS, MockRadarSimulator


def test_valid_radar_reading() -> None:
    """Valid angle, distance, source, and sequence number create a detected reading."""
    reading = RadarReading(
        angle=90.0,
        distance=125.5,
        source="mock",
        sequence_number=1,
    )
    assert reading.angle == 90.0
    assert reading.distance == 125.5
    assert reading.detected is True
    assert reading.source == "mock"
    assert reading.sequence_number == 1
    assert isinstance(reading.timestamp, datetime)


@pytest.mark.parametrize("bad_angle", [-0.1, -45.0, 180.1, 360.0])
def test_invalid_angle_values_rejected(bad_angle: float) -> None:
    """Angles outside [0, 180] degrees must raise ValidationError."""
    with pytest.raises(ValidationError):
        RadarReading(
            angle=bad_angle,
            distance=50.0,
            source="mock",
            sequence_number=1,
        )


@pytest.mark.parametrize("bad_distance", [0.0, -5.0, 400.1, 999.0])
def test_invalid_distance_values_rejected(bad_distance: float) -> None:
    """Distances <= 0 (including 0.0 cm) or > 400 cm must raise ValidationError."""
    with pytest.raises(ValidationError):
        RadarReading(
            angle=45.0,
            distance=bad_distance,
            source="hardware",
            sequence_number=1,
        )


def test_missing_echo_represented_as_no_detection() -> None:
    """Missing ultrasonic echo uses distance=None and detected=False, never 0.0 cm."""
    reading = RadarReading(
        angle=120.0,
        distance=None,
        source="hardware",
        sequence_number=2,
    )
    assert reading.distance is None
    assert reading.detected is False
    dumped = reading.model_dump(mode="json")
    assert dumped["distance"] is None
    assert dumped["detected"] is False


def test_sequence_number_generation_and_validation() -> None:
    """Sequence numbers must be >= 1 and increment monotonically in simulator."""
    with pytest.raises(ValidationError):
        RadarReading(angle=10.0, distance=50.0, source="mock", sequence_number=0)

    sim = MockRadarSimulator()
    readings = [sim.next_reading() for _ in range(5)]
    assert [r.sequence_number for r in readings] == [1, 2, 3, 4, 5]


def test_simulator_output_structure_and_targets() -> None:
    """Simulator sweeps 0-180, hits >=3 targets, includes no-detections, and starts/stops."""
    sim = MockRadarSimulator(step_degrees=2.0)
    assert sim.is_running is False
    sim.start()
    assert sim.is_running is True

    # One full 0 -> 180 sweep with 2-degree steps = 91 readings.
    sweep = [sim.next_reading() for _ in range(91)]
    angles = [r.angle for r in sweep]
    detected_readings = [r for r in sweep if r.detected]
    no_detection_readings = [r for r in sweep if not r.detected]

    assert angles[0] == 0.0
    assert angles[-1] == 180.0
    assert all(r.source == "mock" for r in sweep)
    assert len(no_detection_readings) > 0
    assert len(detected_readings) >= len(DEFAULT_TARGETS)

    # Verify each configured stationary target is detected at its angle.
    for target in DEFAULT_TARGETS:
        matching = [r for r in detected_readings if r.angle == target.angle]
        assert len(matching) == 1
        assert matching[0].distance == target.distance

    sim.stop()
    assert sim.is_running is False


def test_serial_parser_handles_valid_missing_echo_and_malformed() -> None:
    """SerialReader.parse_line handles valid frames, missing echoes, and bad input."""
    valid = SerialReader.parse_line("45,123.45\n", sequence_number=1)
    assert valid is not None
    assert valid.angle == 45.0
    assert valid.distance == 123.45
    assert valid.source == "hardware"
    assert valid.detected is True

    for token in ("-1", "0", "0.0", "timeout", "none", ""):
        missing = SerialReader.parse_line(f"60,{token}\n", sequence_number=2)
        assert missing is not None
        assert missing.distance is None
        assert missing.detected is False

    for bad_line in ("", "garbage", "45", "200,50", "45,500", "abc,100"):
        assert SerialReader.parse_line(bad_line, sequence_number=3) is None

    period_frame = SerialReader.parse_line("15,142.", sequence_number=4)
    assert period_frame is not None
    assert period_frame.angle == 15.0
    assert period_frame.distance == 142.0


def test_serial_reader_streams_period_and_newline_delimiters() -> None:
    """SerialReader.read_once parses period-delimited Arduino frames and newline frames."""

    class FakeSerial:
        def __init__(self, chunks: list[bytes]) -> None:
            self._chunks = list(chunks)
            self._buf = b""
            self.is_open = True
            self.timeout = 1.0

        @property
        def in_waiting(self) -> int:
            if not self._buf and self._chunks:
                self._buf = self._chunks.pop(0)
            return len(self._buf)

        def read(self, size: int = 1) -> bytes:
            if not self._buf and self._chunks:
                self._buf = self._chunks.pop(0)
            out = self._buf[:size]
            self._buf = self._buf[size:]
            return out

        def close(self) -> None:
            self.is_open = False

    # Period-delimited stream with a partial leading fragment ("42.")
    reader = SerialReader(baud_rate=9600)
    reader._connection = FakeSerial([b"42.15,142.16,148.", b"17,0."])
    r1 = reader.read_once()
    r2 = reader.read_once()
    r3 = reader.read_once()
    assert (r1.angle, r1.distance) == (15.0, 142.0)
    assert (r2.angle, r2.distance) == (16.0, 148.0)
    assert (r3.angle, r3.distance) == (17.0, None)

    # Newline-delimited stream with decimal distances
    nl_reader = SerialReader(baud_rate=115200)
    nl_reader._connection = FakeSerial([b"45,123.", b"45\n60,-1\n"])
    n1 = nl_reader.read_once()
    n2 = nl_reader.read_once()
    assert (n1.angle, n1.distance) == (45.0, 123.45)
    assert (n2.angle, n2.distance) == (60.0, None)


def test_system_status_and_alert_models() -> None:
    """SystemStatus defaults and Alert validation behave as expected."""
    status = SystemStatus()
    assert status.connection_status == "disconnected"
    assert status.operating_mode == "idle"

    alert = Alert(
        severity="critical",
        distance=24.0,
        angle=36.0,
        message="Object in critical zone",
    )
    assert alert.severity == "critical"
    assert alert.distance == 24.0
