# SENTINEL 360

**Intelligent Real-Time Radar and Spatial Awareness System**

SENTINEL 360 is a locally running college engineering project featuring a FastAPI + PySerial + SQLite backend and a React + TypeScript + Tailwind CSS aerospace command dashboard with HTML Canvas radar visualization and Recharts analytics.

---

## Technology Stack

- **Backend:** Python 3.12, FastAPI, Uvicorn, PySerial, Pydantic v2, WebSockets, SQLite
- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, HTML Canvas, Recharts, Lucide Icons
- **Hardware (Optional):** Arduino Uno, HC-SR04 Ultrasonic Sensor, Servo Motor (`firmware/sentinel_radar/`)

---

## Architecture Summary

```text
Arduino Uno (USB COM) ─┐
                       ├─► FastAPI Backend (127.0.0.1:8005)
Mock Radar Simulator ──┘      ├── Zone Classifier (Critical <50, Warning 50-100, Safe >100 cm)
                              ├── Object Tracker (separate approximate estimates)
                              ├── SQLite DB (backend/data/sentinel360.db)
                              └── WebSocket /ws/radar + REST API
                                      │
                                      ▼
                        React Dashboard (127.0.0.1:5175)
                        (60 FPS Canvas Radar, Recharts, History, Alerts, Devices, Settings)
```

---

## Installation Instructions (Windows)

### 1. Backend Setup
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

### 2. Frontend Setup
```powershell
cd frontend
npm.cmd install
```

---

## Startup Instructions

### Option A: One-Click Demo Launcher (Recommended)
Double-click `start_demo.bat` in the project root (or run it from Command Prompt):
- Starts the FastAPI backend on `http://127.0.0.1:8005`
- Starts the React + Vite frontend on `http://127.0.0.1:5175`
- Prevents duplicate server launches if already running
- Opens `http://127.0.0.1:5175` automatically

To shut down both servers cleanly, run `stop_demo.bat`.

### Option B: Manual Startup
Terminal 1 (Backend):
```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8005
```

Terminal 2 (Frontend):
```powershell
cd frontend
npm.cmd run dev
```

---

## Five-Minute Demonstration Guide

1. Open **`http://127.0.0.1:5175`** (API Docs: `http://127.0.0.1:8005/docs`).
2. Click **Demo Mode** in the top navigation bar.
3. Observe **Live Radar** sweeping `0°–180°` across all three zones (`CRITICAL < 50 cm`, `WARNING 50–100 cm`, `SAFE > 100 cm`) with `DEMO / SIMULATED DATA` clearly indicated.
4. Walk through **Object Tracking**, **Detection History**, **Analytics**, **Alerts**, **Device Management**, and **Settings**.
5. Click **Stop Demo** when finished.

See [docs/demo_guide.md](docs/demo_guide.md), [docs/architecture.md](docs/architecture.md), [docs/hardware_wiring.md](docs/hardware_wiring.md), and [docs/testing_guide.md](docs/testing_guide.md) for full details.
