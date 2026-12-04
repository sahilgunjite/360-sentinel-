"""Modular PySerial interface for Arduino radar telemetry (separate from Mock Mode)."""

from __future__ import annotations

from typing import Any, Optional

import serial
from pydantic import ValidationError
from serial.tools import list_ports

from app.models import RadarReading

NO_ECHO_TOKENS = {"", "none", "null", "nan", "timeout", "-1", "0", "0.0"}


def list_available_ports() -> list[dict[str, str]]:
    """Return available serial/COM ports on the local machine."""
    ports: list[dict[str, str]] = []
    for port in list_ports.comports():
        ports.append(
            {
                "device": port.device,
                "description": port.description or "",
                "hwid": port.hwid or "",
            }
        )
    return ports


class SerialReader:
    """Non-auto-connecting PySerial reader for ``angle,distance`` Arduino frames."""

    def __init__(self, baud_rate: int = 115200, timeout: float = 1.0) -> None:
        self.baud_rate = baud_rate
        self.timeout = timeout
        self._port: Optional[str] = None
        self._connection: Optional[serial.Serial] = None
        self._sequence_number = 0

    @property
    def is_connected(self) -> bool:
        """True when a serial port is currently open."""
        return self._connection is not None and self._connection.is_open

    @property
    def port(self) -> Optional[str]:
        """Currently configured COM port name, if any."""
        return self._port

    def connect(self, port: str) -> None:
        """Open a serial connection to ``port`` explicitly."""
        self.disconnect()
        self._connection = serial.Serial(
            port=port,
            baudrate=self.baud_rate,
            timeout=self.timeout,
        )
        self._port = port

    def disconnect(self) -> None:
        """Close the serial port cleanly if open."""
        if self._connection is not None:
            try:
                if self._connection.is_open:
                    self._connection.close()
            except serial.SerialException:
                pass
            finally:
                self._connection = None

    @staticmethod
    def parse_line(raw_line: str, sequence_number: int) -> Optional[RadarReading]:
        """Parse an incoming ``angle,distance`` line into a RadarReading.

        Returns ``None`` if the line is empty or malformed. Missing ultrasonic
        echoes (e.g., ``-1``, ``0``, ``timeout``, ``none``) are mapped to
        ``distance=None``.
        """
        cleaned = raw_line.strip()
        if not cleaned or "," not in cleaned:
            return None

        parts = [part.strip() for part in cleaned.split(",")]
        if len(parts) != 2:
            return None

        angle_str, distance_str = parts
        try:
            angle = float(angle_str)
        except ValueError:
            return None

        distance: Optional[float]
        if distance_str.lower() in NO_ECHO_TOKENS:
            distance = None
        else:
            try:
                parsed_distance = float(distance_str)
            except ValueError:
                return None
            distance = None if parsed_distance <= 0.0 else parsed_distance

        try:
            return RadarReading(
                angle=angle,
                distance=distance,
                source="hardware",
                sequence_number=sequence_number,
            )
        except ValidationError:
            return None

    def read_once(self) -> Optional[RadarReading]:
        """Read and parse one line from the open serial port.

        Handles serial disconnection errors by closing the broken port and
        raising ``ConnectionError`` so callers can react cleanly.
        """
        if not self.is_connected or self._connection is None:
            raise ConnectionError("Serial port is not connected.")

        try:
            raw_bytes: bytes = self._connection.readline()
        except (serial.SerialException, OSError) as exc:
            self.disconnect()
            raise ConnectionError(f"Serial connection lost on {self._port}: {exc}") from exc

        if not raw_bytes:
            return None

        decoded = raw_bytes.decode("utf-8", errors="ignore")
        self._sequence_number += 1
        reading = self.parse_line(decoded, sequence_number=self._sequence_number)
        if reading is None:
            self._sequence_number -= 1
        return reading
