# SENTINEL 360 — Five-Minute Teacher Demonstration Guide

## Before You Begin
1. Double-click `start_demo.bat` in `c:\Users\asus\Downloads\SENTINEL360\`.
2. Wait ~4 seconds for both terminals and your browser to open `http://127.0.0.1:5175`.
3. Confirm the top bar shows **SYSTEM OPERATIONAL** (green dot).

## 5-Minute Walkthrough Script

### Minute 1 — Overview & Architecture
- Start on **Overview**. Point out the 6 live KPI tiles, System Health card (`WebSocket Stream: Connected`, `SQLite Persistence: Active`), and explain the 3-tier local architecture (Arduino/Mock -> FastAPI + WebSocket + SQLite -> React + HTML Canvas).

### Minute 2 — Activate Demo Mode & Live Radar
- Click the cyan **Demo Mode** button in the top navigation bar.
- The badge switches to **DEMO / SIMULATED DATA**, and the app opens **Live Radar**.
- Point out the smooth `0°–180°` Canvas sweep hitting all three deterministic zones:
  - **CRITICAL (< 50 cm):** Red blip around `36°` at `28 cm`
  - **WARNING (50–100 cm):** Amber blip around `92°` at `74 cm`
  - **SAFE (> 100 cm):** Green blip around `146°` at `145 cm`
- Toggle **Trails** or change the **Range** dropdown (`100 cm` / `200 cm` / `300 cm`) to show live configurability.

### Minute 3 — Object Tracking & Alerts
- Open **Object Tracking** in the sidebar. Show `TGT-01`, `TGT-02`, and `TGT-03` with confidence, hit count, and the banner explaining that tracking estimates are kept separate from raw sensor readings.
- Open **Alerts**. Show generated Critical/Warning alerts, click **Acknowledge** on one alert, and point out that audio tones remain **MUTED** until explicitly enabled by the user.

### Minute 4 — SQLite Detection History & Recharts Analytics
- Open **Detection History**. Filter by `Critical` or search by angle (`36`) to show live SQLite querying and pagination.
- Open **Analytics**. Show all four Recharts visualizations populated from real persisted SQLite records (Detection Count Over Time, Zone Distribution, Distance Distribution, Sector Activity).

### Minute 5 — Hardware Readiness & Settings
- Open **Device Management**. Show real Windows COM port scanning (`COM7 USB-SERIAL CH340`, etc.) and highlight that hardware connection honestly reports `NOT CONNECTED` rather than faking hardware.
- Open **Settings**, adjust a threshold or simulation speed, click **Save & Apply Settings**, and finally click **Stop Demo** in the top bar (run `stop_demo.bat` after the presentation).
