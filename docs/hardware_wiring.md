# SENTINEL 360 — Hardware Wiring & Serial Protocol (Reference)

> **Note:** SENTINEL 360 runs end-to-end in **Mock Mode** and **Demo Mode** without hardware connected. Use this guide when connecting a physical Arduino Uno.

## Pinout Reference
| Component | Pin | Arduino Uno Pin | Notes |
|---|---|---|---|
| **HC-SR04 Ultrasonic** | VCC | 5V | Ultrasonic power |
| **HC-SR04 Ultrasonic** | GND | GND | Common ground |
| **HC-SR04 Ultrasonic** | TRIG | D9 | Trigger pulse |
| **HC-SR04 Ultrasonic** | ECHO | D10 | Echo pulse |
| **Servo Motor (SG90/MG996R)** | Signal | D11 | PWM control |
| **Servo Motor** | VCC | External 5V (recommended) | Avoid USB brownouts |
| **Servo Motor** | GND | Common GND | Must share GND with Arduino |

## Expected Serial Format
- **Baud Rate:** `115200`
- **Frame Format:** `<angle>,<distance_cm>\n` (e.g., `45,112.4\n`)
- **Missing Echo Tokens:** `-1`, `0`, `timeout`, or `none` (parsed as `distance = null` / no detection).
