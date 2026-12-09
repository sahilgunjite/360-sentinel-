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
        self._rx_buffer = ""
        self._saw_newline = False
        self._period_mode = False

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
        self._rx_buffer = ""
        self._saw_newline = False
        self._period_mode = False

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
        self._rx_buffer = ""
        self._saw_newline = False
        self._period_mode = False

    @staticmethod
    def parse_line(raw_line: str, sequence_number: int) -> Optional[RadarReading]:
        """Parse an incoming ``angle,distance`` line into a RadarReading.

        Returns ``None`` if the line is empty or malformed. Missing ultrasonic
        echoes (e.g., ``-1``, ``0``, ``timeout``, ``none``) are mapped to
        ``distance=None``.
        """
        cleaned = raw_line.strip().rstrip(".")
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
        normalized_dist = distance_str.rstrip(".").lower()
        if distance_str.lower() in NO_ECHO_TOKENS or normalized_dist in NO_ECHO_TOKENS:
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

    def _extract_frame(self, flush_trailing_period: bool = False) -> Optional[str]:
        """Extract one complete frame from ``_rx_buffer``.

        Supports both newline-delimited frames (``angle,distance\\n``) and classic
        period-delimited Arduino/Processing radar frames (``angle,distance.``).
        """
        while self._rx_buffer:
            if "\n" in self._rx_buffer:
                self._saw_newline = True
                self._period_mode = False
                line, rest = self._rx_buffer.split("\n", 1)
                if line.count(",") > 1 and "." in line:
                    sub, rem = line.split(".", 1)
                    self._rx_buffer = f"{rem}\n{rest}"
                    return sub
                self._rx_buffer = rest
                return line

            if "." in self._rx_buffer and not self._saw_newline:
                head, tail = self._rx_buffer.split(".", 1)
                if "," not in head:
                    # Discard partial startup fragment before the first complete frame.
                    self._rx_buffer = tail
                    continue
                if "," in tail or self._period_mode or flush_trailing_period:
                    self._period_mode = True
                    self._rx_buffer = tail
                    return head
                return None

            return None
        return None

    def _parse_buffered_frame(self, flush_trailing_period: bool = False) -> Optional[RadarReading]:
        """Consume buffered frames until one parses into a RadarReading or buffer empties."""
        while True:
            frame = self._extract_frame(flush_trailing_period=flush_trailing_period)
            if frame is None:
                return None
            self._sequence_number += 1
            reading = self.parse_line(frame, sequence_number=self._sequence_number)
            if reading is not None:
                return reading
            self._sequence_number -= 1

    def _read_chunk(self, wait_timeout: float) -> bytes:
        """Read available bytes from the serial port without unnecessary blocking."""
        assert self._connection is not None
        waiting = getattr(self._connection, "in_waiting", 0)
        if waiting > 0:
            return self._connection.read(waiting)

        original_timeout = self._connection.timeout
        try:
            self._connection.timeout = wait_timeout
            first = self._connection.read(1)
        finally:
            self._connection.timeout = original_timeout

        if not first:
            return b""

        extra_waiting = getattr(self._connection, "in_waiting", 0)
        if extra_waiting > 0:
            return first + self._connection.read(extra_waiting)
        return first

    def read_once(self) -> Optional[RadarReading]:
        """Read and parse one reading from the open serial port.

        Handles serial disconnection errors by closing the broken port and
        raising ``ConnectionError`` so callers can react cleanly.
        """
        if not self.is_connected or self._connection is None:
            raise ConnectionError("Serial port is not connected.")

        for _ in range(2):
            buffered = self._parse_buffered_frame()
            if buffered is not None:
                return buffered

            pending_period = (
                "." in self._rx_buffer and not self._saw_newline and not self._period_mode
            )
            wait_timeout = min(self.timeout, 0.06) if pending_period else min(self.timeout, 0.25)

            try:
                raw_bytes = self._read_chunk(wait_timeout)
            except (serial.SerialException, OSError) as exc:
                self.disconnect()
                raise ConnectionError(f"Serial connection lost on {self._port}: {exc}") from exc

            if raw_bytes:
                self._rx_buffer += raw_bytes.decode("utf-8", errors="ignore")
                if len(self._rx_buffer) > 4096:
                    self._rx_buffer = self._rx_buffer[-512:]
                parsed = self._parse_buffered_frame()
                if parsed is not None:
                    return parsed
                if "." in self._rx_buffer and not self._saw_newline and not self._period_mode:
                    continue
                return None

            if pending_period:
                return self._parse_buffered_frame(flush_trailing_period=True)

            return None

        return None
