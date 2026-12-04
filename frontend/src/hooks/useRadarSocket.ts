import { useEffect, useRef, useState } from 'react';
import type {
  AlertItem,
  DetectionZone,
  RadarBlip,
  RadarReading,
  SystemStatus,
  TelemetryFrame,
  TrackedObject,
} from '../types/radar';
import { WS_RADAR_URL } from '../utils/api';

const DEFAULT_STATUS: SystemStatus = {
  connection_status: 'disconnected',
  operating_mode: 'idle',
  demo_mode: false,
  serial_port: null,
  baud_rate: 115200,
  current_angle: null,
  current_distance: null,
  current_zone: 'none',
  active_targets: 0,
  total_detections: 0,
  critical_alerts: 0,
  last_error: null,
};

interface UseRadarSocketOptions {
  onAlert?: (alert: AlertItem) => void;
  trailDurationSec: number;
}

export function useRadarSocket({ onAlert, trailDurationSec }: UseRadarSocketOptions) {
  const [wsConnected, setWsConnected] = useState(false);
  const [wsError, setWsError] = useState<string | null>(null);
  const [status, setStatus] = useState<SystemStatus>(DEFAULT_STATUS);
  const [latestReading, setLatestReading] = useState<RadarReading | null>(null);
  const [latestZone, setLatestZone] = useState<DetectionZone>('none');
  const [trackedObjects, setTrackedObjects] = useState<TrackedObject[]>([]);
  const [recentReadings, setRecentReadings] = useState<RadarReading[]>([]);
  const [liveAlerts, setLiveAlerts] = useState<AlertItem[]>([]);

  // Mutable refs for 60 FPS Canvas drawing without triggering React re-renders per frame.
  const blipsRef = useRef<RadarBlip[]>([]);
  const sweepAngleRef = useRef<number>(0);
  const trackedRef = useRef<TrackedObject[]>([]);
  const onAlertRef = useRef(onAlert);
  const trailDurationRef = useRef(trailDurationSec);

  onAlertRef.current = onAlert;
  trailDurationRef.current = trailDurationSec;

  useEffect(() => {
    let active = true;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let attempt = 0;
    let lastUiFlushMs = 0;

    const connect = () => {
      if (!active) return;
      try {
        socket = new WebSocket(WS_RADAR_URL);
      } catch (err) {
        setWsConnected(false);
        setWsError(err instanceof Error ? err.message : 'WebSocket initialization failed');
        return;
      }

      socket.onopen = () => {
        if (!active) return;
        attempt = 0;
        setWsConnected(true);
        setWsError(null);
      };

      socket.onmessage = (event) => {
        if (!active) return;
        try {
          const payload = JSON.parse(event.data) as TelemetryFrame;

          if (payload.status) {
            setStatus(payload.status);
          }
          if (payload.tracked_objects) {
            trackedRef.current = payload.tracked_objects;
          }

          if (payload.type === 'telemetry' && payload.reading) {
            const reading = payload.reading;
            const zone = payload.zone ?? 'none';
            const nowMs = performance.now();

            sweepAngleRef.current = reading.angle;

            if (reading.detected && reading.distance !== null) {
              blipsRef.current.push({
                angle: reading.angle,
                distance: reading.distance,
                zone,
                source: reading.source,
                sequenceNumber: reading.sequence_number,
                receivedAtMs: nowMs,
              });
            }

            // Prune expired blips cleanly inside the mutable buffer.
            const maxAgeMs = Math.max(2000, trailDurationRef.current * 1000);
            if (blipsRef.current.length > 360 || nowMs % 10 < 1) {
              blipsRef.current = blipsRef.current.filter((b) => nowMs - b.receivedAtMs <= maxAgeMs);
            }

            if (payload.alert) {
              const newAlert = payload.alert;
              setLiveAlerts((prev) => [newAlert, ...prev].slice(0, 50));
              onAlertRef.current?.(newAlert);
            }

            // Throttle React state updates to ~8 Hz while Canvas renders at 60 FPS.
            if (nowMs - lastUiFlushMs >= 120) {
              lastUiFlushMs = nowMs;
              setLatestReading(reading);
              setLatestZone(zone);
              if (payload.tracked_objects) {
                setTrackedObjects(payload.tracked_objects);
              }
              if (reading.detected) {
                setRecentReadings((prev) => [reading, ...prev].slice(0, 15));
              }
            }
          } else if (payload.tracked_objects) {
            setTrackedObjects(payload.tracked_objects);
          }
        } catch {
          // Ignore malformed WS packets safely.
        }
      };

      socket.onerror = () => {
        if (!active) return;
        setWsError('WebSocket connection error — retrying...');
      };

      socket.onclose = () => {
        if (!active) return;
        setWsConnected(false);
        attempt += 1;
        const delayMs = Math.min(5000, 600 * Math.pow(1.4, attempt));
        reconnectTimer = window.setTimeout(connect, delayMs);
      };
    };

    connect();

    return () => {
      active = false;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (socket && socket.readyState <= WebSocket.OPEN) {
        socket.close();
      }
    };
  }, []);

  const clearVisualBuffer = () => {
    blipsRef.current = [];
    trackedRef.current = [];
    setRecentReadings([]);
    setTrackedObjects([]);
  };

  return {
    wsConnected,
    wsError,
    status,
    setStatus,
    latestReading,
    latestZone,
    trackedObjects,
    recentReadings,
    liveAlerts,
    blipsRef,
    sweepAngleRef,
    trackedRef,
    clearVisualBuffer,
  };
}
