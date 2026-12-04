"""WebSocket connection manager for broadcasting live radar telemetry."""

from __future__ import annotations

from typing import Any

from fastapi import WebSocket


class ConnectionManager:
    """Tracks active WebSocket clients and broadcasts JSON payloads safely."""

    def __init__(self) -> None:
        self.active_connections: list[WebSocket] = []

    async def connect(self, websocket: WebSocket) -> None:
        """Accept and register a new WebSocket client."""
        await websocket.accept()
        if websocket not in self.active_connections:
            self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        """Remove a WebSocket client if present."""
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    async def broadcast_json(self, payload: dict[str, Any]) -> None:
        """Send JSON to all connected clients without letting one failure stop others."""
        disconnected: list[WebSocket] = []
        for connection in list(self.active_connections):
            try:
                await connection.send_json(payload)
            except Exception:
                disconnected.append(connection)

        for connection in disconnected:
            self.disconnect(connection)

    async def close_all(self) -> None:
        """Gracefully close all active WebSocket connections on shutdown."""
        for connection in list(self.active_connections):
            try:
                await connection.close()
            except Exception:
                pass
            finally:
                self.disconnect(connection)
