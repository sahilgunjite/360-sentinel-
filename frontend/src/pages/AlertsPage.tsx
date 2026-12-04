import React, { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  ShieldCheck,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AlertItem, DetectionZone } from '../types/radar';

interface AlertsPageProps {
  alerts: AlertItem[];
  currentZone: DetectionZone;
  audioEnabled: boolean;
  onToggleAudio: () => Promise<void>;
  onAcknowledge: (id: number) => Promise<void>;
  onClearAlerts: () => Promise<void>;
}

export const AlertsPage: React.FC<AlertsPageProps> = ({
  alerts,
  currentZone,
  audioEnabled,
  onToggleAudio,
  onAcknowledge,
  onClearAlerts,
}) => {
  const [filter, setFilter] = useState<'all' | 'critical' | 'warning'>('all');

  const criticalList = alerts.filter((a) => a.severity === 'critical');
  const warningList = alerts.filter((a) => a.severity === 'warning');
  const unackCritical = criticalList.filter((a) => !a.acknowledged).length;
  const unackWarning = warningList.filter((a) => !a.acknowledged).length;
  const visible =
    filter === 'all' ? alerts : alerts.filter((a) => a.severity === filter);

  return (
    <div className="space-y-5">
      {/* Status & Audio Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-navy-900/80 p-4">
        <div className="flex items-center gap-3">
          {currentZone === 'critical' || unackCritical > 0 ? (
            <div className="flex items-center gap-2 rounded-lg border border-red-500/50 bg-red-500/15 px-3 py-2 text-xs font-semibold text-red-300">
              <AlertTriangle className="h-4 w-4 animate-pulse" />
              {currentZone === 'critical'
                ? 'CRITICAL ZONE ACTIVE'
                : `${unackCritical} UNACKNOWLEDGED CRITICAL`}
            </div>
          ) : currentZone === 'warning' || unackWarning > 0 ? (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/50 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-300">
              <Bell className="h-4 w-4" />
              {currentZone === 'warning'
                ? 'WARNING ZONE ACTIVE'
                : `${unackWarning} UNACKNOWLEDGED WARNING`}
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300">
              <ShieldCheck className="h-4 w-4" />
              SAFE PERIMETER STATUS
            </div>
          )}

          <span className="text-xs text-slate-400">
            Critical: <strong className="text-red-300">{criticalList.length}</strong> | Warning:{' '}
            <strong className="text-amber-300">{warningList.length}</strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => void onToggleAudio()}
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium ${
              audioEnabled
                ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                : 'border-slate-700 bg-navy-950 text-slate-400'
            }`}
          >
            {audioEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            Audio Alerts: {audioEnabled ? 'ENABLED' : 'MUTED'}
          </button>

          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as 'all' | 'critical' | 'warning')}
            className="rounded-lg border border-slate-700 bg-navy-950 px-3 py-1.5 text-xs text-slate-200"
          >
            <option value="all">All Severities</option>
            <option value="critical">Critical Only</option>
            <option value="warning">Warning Only</option>
          </select>

          <button
            onClick={() => void onClearAlerts()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/20"
          >
            <Trash2 className="h-3.5 w-3.5" /> Clear Alerts
          </button>
        </div>
      </div>

      {/* Alert List */}
      {visible.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-navy-900/80 p-10 text-center text-sm text-slate-400">
          No alerts matching the current filter.
        </div>
      ) : (
        <div className="space-y-2.5">
          {visible.map((alert, idx) => {
            const isCritical = alert.severity === 'critical';
            return (
              <div
                key={alert.id ?? `${alert.timestamp}-${idx}`}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${
                  isCritical
                    ? 'border-red-500/40 bg-red-500/10'
                    : 'border-amber-500/40 bg-amber-500/10'
                } ${alert.acknowledged ? 'opacity-60' : ''}`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                        isCritical
                          ? 'bg-red-500/30 text-red-200'
                          : 'bg-amber-500/30 text-amber-200'
                      }`}
                    >
                      {alert.severity}
                    </span>
                    <span className="font-mono text-xs text-slate-300">
                      {new Date(alert.timestamp).toLocaleString()}
                    </span>
                    <span className="rounded bg-navy-950/80 px-2 py-0.5 font-mono text-[10px] uppercase text-cyan-300">
                      {alert.source}
                    </span>
                  </div>
                  <div className="text-sm font-medium text-white">{alert.message}</div>
                </div>

                {alert.id && !alert.acknowledged ? (
                  <button
                    onClick={() => void onAcknowledge(alert.id!)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-navy-900 px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-400"
                  >
                    <Check className="h-3.5 w-3.5 text-emerald-400" /> Acknowledge
                  </button>
                ) : (
                  <span className="text-xs text-slate-400">
                    {alert.acknowledged ? 'Acknowledged' : 'Live'}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
