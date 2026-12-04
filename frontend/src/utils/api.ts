import type {
  AlertItem,
  AnalyticsData,
  DetectionRecord,
  RadarSettings,
  SerialPortInfo,
  SystemStatus,
  TrackedObject,
} from '../types/radar';

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8005'
).replace(/\/$/, '');

export const WS_RADAR_URL =
  import.meta.env.VITE_WS_URL || `${API_BASE_URL.replace(/^http/, 'ws')}/ws/radar`;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    ...init,
  });

  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const body = await response.json();
      if (typeof body?.detail === 'string') {
        detail = body.detail;
      } else if (Array.isArray(body?.detail) && body.detail[0]?.msg) {
        detail = body.detail[0].msg;
      }
    } catch {
      // Ignore JSON parse failure on non-JSON error responses.
    }
    throw new Error(detail);
  }

  return (await response.json()) as T;
}

export const api = {
  getHealth: () =>
    request<{ status: string; database: string; mode: string; ws_clients: number }>('/health'),
  getStatus: () => request<SystemStatus>('/api/status'),
  getSettings: () => request<RadarSettings>('/api/settings'),
  updateSettings: (payload: RadarSettings) =>
    request<RadarSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  getPorts: () => request<{ ports: SerialPortInfo[] }>('/api/ports'),
  startMockMode: () => request<SystemStatus>('/api/mode/mock', { method: 'POST' }),
  restartMockMode: () => request<SystemStatus>('/api/mode/restart', { method: 'POST' }),
  stopMode: () => request<SystemStatus>('/api/mode/stop', { method: 'POST' }),
  startDemoMode: () => request<SystemStatus>('/api/demo/start', { method: 'POST' }),
  stopDemoMode: () => request<SystemStatus>('/api/demo/stop', { method: 'POST' }),
  connectHardware: (port: string, baudRate = 115200) =>
    request<SystemStatus>('/api/hardware/connect', {
      method: 'POST',
      body: JSON.stringify({ port, baud_rate: baudRate }),
    }),
  disconnectHardware: () =>
    request<SystemStatus>('/api/hardware/disconnect', { method: 'POST' }),
  getTracking: () => request<TrackedObject[]>('/api/tracking'),
  getHistory: (params: {
    search?: string;
    zone?: string;
    source?: string;
    limit?: number;
    offset?: number;
  }) => {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.zone && params.zone !== 'all') query.set('zone', params.zone);
    if (params.source && params.source !== 'all') query.set('source', params.source);
    if (params.limit !== undefined) query.set('limit', String(params.limit));
    if (params.offset !== undefined) query.set('offset', String(params.offset));
    return request<{
      items: DetectionRecord[];
      total: number;
      limit: number;
      offset: number;
    }>(`/api/history?${query.toString()}`);
  },
  clearHistory: () => request<{ deleted: number }>('/api/history', { method: 'DELETE' }),
  getAlerts: (severity = 'all', limit = 100) =>
    request<AlertItem[]>(
      `/api/alerts?severity=${encodeURIComponent(severity)}&limit=${limit}`
    ),
  acknowledgeAlert: (id: number) =>
    request<{ acknowledged: boolean; id: number }>(`/api/alerts/${id}/acknowledge`, {
      method: 'POST',
    }),
  clearAlerts: () => request<{ deleted: number }>('/api/alerts', { method: 'DELETE' }),
  getAnalytics: () => request<AnalyticsData>('/api/analytics'),
};
