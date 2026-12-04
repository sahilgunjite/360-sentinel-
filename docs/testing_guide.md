# SENTINEL 360 — Testing Guide

## Backend Automated Tests (`pytest`)
```powershell
cd backend
.\.venv\Scripts\pytest.exe tests -v
```
Covers:
- `RadarReading` validation (angles `0–180°`, distance `(0, 400]` cm, `None` for missing echoes).
- `MockRadarSimulator` sweep determinism, target hits, sequence numbers, start/stop.
- `SerialReader.parse_line` valid frames, missing-echo tokens, and malformed-line rejection.
- Zone classification (`critical < 50`, `warning 50–100`, `safe > 100`).
- SQLite persistence, analytics aggregation, REST endpoints, settings validation, and `/ws/radar` WebSocket streaming.

## Frontend Automated Tests & Build (`Vitest` + `TypeScript` + `Vite`)
```powershell
cd frontend
npm.cmd test
npm.cmd run build
```
Covers polar-to-Canvas coordinate math, zone classification helpers, trail opacity decay, TypeScript type checking, and production bundling.
