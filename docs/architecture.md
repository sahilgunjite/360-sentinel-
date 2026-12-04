# SENTINEL 360 — System Architecture

## 1. Overview
SENTINEL 360 runs 100% locally on Windows with three decoupled layers:

```text
[Arduino Uno + HC-SR04 + Servo]   (Optional physical hardware via USB COM port)
        │  Serial UART (115200 baud): "angle,distance_cm\n"
        ▼
[Python Backend — FastAPI + PySerial + SQLite]   (http://127.0.0.1:8005)
        ├── MockRadarSimulator   (deterministic 0-180° sweep, 3 targets, no hardware needed)
        ├── SerialReader         (modular COM port parser with disconnect handling)
        ├── ZoneClassifier       (CRITICAL < 50 cm, WARNING 50-100 cm, SAFE > 100 cm)
        ├── ObjectTracker        (approximate target clustering, separate from raw readings)
        ├── RadarDatabase        (local SQLite history, alerts, analytics, settings)
        └── ConnectionManager    (WebSocket /ws/radar real-time broadcaster)
        ▼
[React + TypeScript + Tailwind Frontend]         (http://127.0.0.1:5175)
        ├── RadarCanvas          (useRef + requestAnimationFrame, 60 FPS, zero React lag)
        ├── Recharts Analytics   (computed directly from SQLite records)
        └── 8-Page Command UI    (Overview, Live Radar, Tracking, History, Analytics, Alerts, Devices, Settings)
```

## 2. Key Engineering Principles
- **Missing Echo Integrity:** When the HC-SR04 receives no echo, `distance` is `None` (`detected = false`), never `0.0 cm`.
- **Raw vs. Estimated Separation:** Raw sensor frames (`RadarReading`) are persisted untouched in SQLite, while `ObjectTracker` generates clearly labeled approximate `TrackedObject` estimates.
- **Zero-Lag Radar Canvas:** WebSocket frames write into a mutable `useRef` buffer rendered via `requestAnimationFrame`; React state only updates at a throttled rate for UI readouts.
