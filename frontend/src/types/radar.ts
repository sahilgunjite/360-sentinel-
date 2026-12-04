export type DataSource = 'mock' | 'hardware';
export type ConnectionStatus = 'disconnected' | 'connected' | 'simulated';
export type OperatingMode = 'idle' | 'mock' | 'hardware';
export type DetectionZone = 'safe' | 'warning' | 'critical' | 'none';
export type AlertSeverity = 'info' | 'warning' | 'critical';
export type MovementTrend = 'stationary' | 'approaching' | 'receding';

export type NavPage =
  | 'overview'
  | 'live-radar'
  | 'tracking'
  | 'history'
  | 'analytics'
  | 'alerts'
  | 'devices'
  | 'settings';

export interface RadarReading {
  angle: number;
  distance: number | null;
  timestamp: string;
  source: DataSource;
  sequence_number: number;
  detected: boolean;
}

export interface SystemStatus {
  connection_status: ConnectionStatus;
  operating_mode: OperatingMode;
  demo_mode: boolean;
  serial_port: string | null;
  baud_rate: number;
  current_angle: number | null;
  current_distance: number | null;
  current_zone: DetectionZone;
  active_targets: number;
  total_detections: number;
  critical_alerts: number;
  last_error: string | null;
}

export interface AlertItem {
  id?: number;
  severity: AlertSeverity;
  distance: number;
  angle: number;
  timestamp: string;
  message: string;
  source: DataSource;
  acknowledged: boolean;
}

export interface TrackedObject {
  target_id: string;
  estimated_angle: number;
  estimated_distance: number;
  previous_distance: number | null;
  movement_trend: MovementTrend;
  estimated_speed_cm_s: number;
  zone: DetectionZone;
  confidence: number;
  hit_count: number;
  status: 'active' | 'stale';
  source: DataSource;
  is_estimated: boolean;
  last_seen: string;
}

export interface DetectionRecord {
  id: number;
  sequence_number: number;
  timestamp: string;
  angle: number;
  distance: number;
  zone: DetectionZone;
  source: DataSource;
  is_demo: boolean;
}

export interface RadarSettings {
  max_range_cm: number;
  safe_threshold_cm: number;
  warning_threshold_cm: number;
  critical_threshold_cm: number;
  audio_alerts_enabled: boolean;
  trail_duration_sec: number;
  simulation_speed_ms: number;
}

export interface SerialPortInfo {
  device: string;
  description: string;
  hwid: string;
}

export interface AnalyticsData {
  total_detections: number;
  average_distance_cm: number | null;
  min_distance_cm: number | null;
  max_distance_cm: number | null;
  total_alerts: number;
  critical_alerts: number;
  warning_alerts: number;
  zone_distribution: Array<{ zone: string; key: string; count: number }>;
  distance_distribution: Array<{ range: string; count: number }>;
  sector_activity: Array<{ sector: string; detections: number; avgDistance: number }>;
  detections_over_time: Array<{
    time: string;
    detections: number;
    avgDistance: number;
    critical: number;
    warning: number;
    safe: number;
  }>;
}

export interface RadarBlip {
  angle: number;
  distance: number;
  zone: DetectionZone;
  source: DataSource;
  sequenceNumber: number;
  receivedAtMs: number;
}

export interface TelemetryFrame {
  type: 'telemetry' | 'snapshot' | 'status';
  reading?: RadarReading;
  zone?: DetectionZone;
  tracked_objects?: TrackedObject[];
  alert?: AlertItem | null;
  status?: SystemStatus;
}
