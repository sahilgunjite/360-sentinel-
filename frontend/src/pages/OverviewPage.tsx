import React from 'react';
import {
  Activity,
  AlertTriangle,
  Crosshair,
  Radar as RadarIcon,
  Ruler,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import type {
  AlertItem,
  AnalyticsData,
  NavPage,
  RadarBlip,
  RadarReading,
  RadarSettings,
  SystemStatus,
  TrackedObject,
} from '../types/radar';
import { RadarCanvas } from '../components/RadarCanvas';

interface OverviewPageProps {
  status: SystemStatus;
  wsConnected: boolean;
  analytics: AnalyticsData | null;
  recentReadings: RadarReading[];
  alerts: AlertItem[];
  settings: RadarSettings;
  blipsRef: React.MutableRefObject<RadarBlip[]>;
  sweepAngleRef: React.MutableRefObject<number>;
  trackedRef: React.MutableRefObject<TrackedObject[]>;
  onNavigate: (page: NavPage) => void;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  status,
  wsConnected,
  analytics,
  recentReadings,
  alerts,
  settings,
  blipsRef,
  sweepAngleRef,
  trackedRef,
  onNavigate,
}) => {
  const isScanning = status.operating_mode !== 'idle';

  const kpis = [
    {
      label: 'Total Detections',
      value: String(analytics?.total_detections ?? status.total_detections),
      icon: RadarIcon,
      accent: 'text-cyan-400',
    },
    {
      label: 'Active Targets',
      value: String(status.active_targets),
      icon: Crosshair,
      accent: 'text-sky-400',
    },
    {
      label: 'Critical Alerts',
      value: String(status.critical_alerts),
      icon: AlertTriangle,
      accent: status.critical_alerts > 0 ? 'text-red-400' : 'text-emerald-400',
    },
    {
      label: 'Current Angle',
      value: status.current_angle !== null ? `${status.current_angle.toFixed(0)}°` : '—',
      icon: Activity,
      accent: 'text-cyan-300',
    },
    {
      label: 'Avg Distance',
      value:
        analytics?.average_distance_cm !== null && analytics?.average_distance_cm !== undefined
          ? `${analytics.average_distance_cm.toFixed(1)} cm`
          : '—',
      icon: Ruler,
      accent: 'text-amber-300',
    },
    {
      label: 'Connection',
      value: status.connection_status.toUpperCase(),
      icon: Wifi,
      accent:
        status.connection_status === 'connected'
          ? 'text-emerald-400'
          : status.connection_status === 'simulated'
          ? 'text-cyan-400'
          : 'text-slate-400',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="rounded-xl border border-slate-800/90 bg-navy-900/80 p-4 shadow-sm"
            >
              <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-400">
                <span>{item.label}</span>
                <Icon className={`h-4 w-4 ${item.accent}`} />
              </div>
              <div className={`mt-2 truncate font-mono text-xl font-semibold ${item.accent}`}>
                {item.value}
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-navy-900/80 p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-white">Live Spatial Preview</h2>
              <p className="text-xs text-slate-400">
                Real-time telemetry stream from backend WebSocket
              </p>
            </div>
            <button
              onClick={() => onNavigate('live-radar')}
              className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20"
            >
              Open Full Radar
            </button>
          </div>
          <RadarCanvas
            blipsRef={blipsRef}
            sweepAngleRef={sweepAngleRef}
            trackedRef={trackedRef}
            isScanning={isScanning}
            maxRangeCm={settings.max_range_cm}
            criticalCm={settings.critical_threshold_cm}
            warningCm={settings.warning_threshold_cm}
            showTrails={true}
            trailDurationSec={settings.trail_duration_sec}
            compact
          />
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800 bg-navy-900/80 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">System Health</h2>
              <ShieldCheck
                className={`h-5 w-5 ${wsConnected ? 'text-emerald-400' : 'text-amber-400'}`}
              />
            </div>
            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="whitespace-nowrap text-slate-400">WebSocket Stream</dt>
                <dd
                  className={
                    wsConnected
                      ? 'whitespace-nowrap text-emerald-400 font-medium'
                      : 'whitespace-nowrap text-red-400'
                  }
                >
                  {wsConnected ? 'Connected' : 'Reconnecting'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="whitespace-nowrap text-slate-400">Operating Mode</dt>
                <dd className="whitespace-nowrap font-mono uppercase text-cyan-300">
                  {status.operating_mode}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="whitespace-nowrap text-slate-400">SQLite Persistence</dt>
                <dd className="whitespace-nowrap text-emerald-400">Active (Local)</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="whitespace-nowrap text-slate-400">Radar Range</dt>
                <dd className="whitespace-nowrap font-mono text-slate-200">
                  {settings.max_range_cm} cm
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-xl border border-slate-800 bg-navy-900/80 p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">Alert Summary</h2>
              <button
                onClick={() => onNavigate('alerts')}
                className="text-xs text-cyan-400 hover:underline"
              >
                View all
              </button>
            </div>
            {alerts.length === 0 ? (
              <p className="text-xs text-slate-400">No active alerts recorded yet.</p>
            ) : (
              <div className="space-y-2">
                {alerts.slice(0, 4).map((alert, idx) => (
                  <div
                    key={alert.id ?? `${alert.timestamp}-${idx}`}
                    className={`rounded-lg border px-3 py-2 text-xs ${
                      alert.severity === 'critical'
                        ? 'border-red-500/40 bg-red-500/10 text-red-200'
                        : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                    }`}
                  >
                    <div className="font-semibold uppercase">{alert.severity}</div>
                    <div className="mt-0.5 text-slate-200">{alert.message}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-navy-900/80 p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">Recent Live Detections</h2>
          <button
            onClick={() => onNavigate('history')}
            className="text-xs text-cyan-400 hover:underline"
          >
            Full History
          </button>
        </div>
        {recentReadings.length === 0 ? (
          <p className="text-sm text-slate-400">
            Start Mock Mode, Demo Mode, or connect Arduino hardware to stream live ultrasonic
            detections.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400 uppercase">
                <tr>
                  <th className="py-2 pr-4">Seq #</th>
                  <th className="py-2 pr-4">Angle</th>
                  <th className="py-2 pr-4">Distance</th>
                  <th className="py-2 pr-4">Source</th>
                  <th className="py-2">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono">
                {recentReadings.slice(0, 6).map((r) => (
                  <tr key={r.sequence_number} className="text-slate-200">
                    <td className="py-2 pr-4">#{r.sequence_number}</td>
                    <td className="py-2 pr-4">{r.angle.toFixed(0)}°</td>
                    <td className="py-2 pr-4">
                      {r.distance !== null ? `${r.distance.toFixed(1)} cm` : 'No echo'}
                    </td>
                    <td className="py-2 pr-4 uppercase text-cyan-300">{r.source}</td>
                    <td className="py-2 text-slate-400">
                      {new Date(r.timestamp).toLocaleTimeString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
