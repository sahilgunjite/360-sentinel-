import React, { useState } from 'react';
import { Eye, EyeOff, Play, RotateCcw, Square } from 'lucide-react';
import type {
  DetectionZone,
  RadarBlip,
  RadarReading,
  RadarSettings,
  SystemStatus,
  TrackedObject,
} from '../types/radar';
import { RadarCanvas } from '../components/RadarCanvas';

interface LiveRadarPageProps {
  status: SystemStatus;
  latestReading: RadarReading | null;
  latestZone: DetectionZone;
  settings: RadarSettings;
  blipsRef: React.MutableRefObject<RadarBlip[]>;
  sweepAngleRef: React.MutableRefObject<number>;
  trackedRef: React.MutableRefObject<TrackedObject[]>;
  onStartScan: () => Promise<void>;
  onStopScan: () => Promise<void>;
  onRestartScan: () => Promise<void>;
  onRangeChange: (rangeCm: number) => Promise<void>;
}

export const LiveRadarPage: React.FC<LiveRadarPageProps> = ({
  status,
  latestReading,
  latestZone,
  settings,
  blipsRef,
  sweepAngleRef,
  trackedRef,
  onStartScan,
  onStopScan,
  onRestartScan,
  onRangeChange,
}) => {
  const [showTrails, setShowTrails] = useState(true);
  const [busy, setBusy] = useState(false);
  const isScanning = status.operating_mode !== 'idle';

  const runAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const zoneBadge =
    latestZone === 'critical'
      ? 'border-red-500/50 bg-red-500/15 text-red-300'
      : latestZone === 'warning'
      ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
      : latestZone === 'safe'
      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
      : 'border-slate-700 bg-slate-800/50 text-slate-400';

  return (
    <div className="space-y-5">
      {/* Control Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-navy-900/90 p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            disabled={busy || isScanning}
            onClick={() => runAction(onStartScan)}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-navy-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Play className="h-4 w-4" /> Start Scanning
          </button>
          <button
            disabled={busy || !isScanning}
            onClick={() => runAction(onStopScan)}
            className="inline-flex items-center gap-2 rounded-lg border border-red-500/50 bg-red-500/15 px-4 py-2 text-xs font-semibold text-red-200 transition hover:bg-red-500/25 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Square className="h-4 w-4" /> Stop Scanning
          </button>
          <button
            disabled={busy}
            onClick={() => runAction(onRestartScan)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-navy-800 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-cyan-500/40"
          >
            <RotateCcw className="h-4 w-4" /> Restart Sweep
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <span>Range:</span>
            <select
              value={settings.max_range_cm}
              onChange={(e) => void onRangeChange(Number(e.target.value))}
              className="rounded-lg border border-slate-700 bg-navy-950 px-2.5 py-1.5 font-mono text-xs text-cyan-300 focus:border-cyan-400 focus:outline-none"
            >
              <option value={100}>100 cm</option>
              <option value={150}>150 cm</option>
              <option value={200}>200 cm</option>
              <option value={300}>300 cm</option>
              <option value={400}>400 cm</option>
            </select>
          </label>

          <button
            onClick={() => setShowTrails((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
              showTrails
                ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                : 'border-slate-700 bg-navy-950 text-slate-400'
            }`}
          >
            {showTrails ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            Trails: {showTrails ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {/* Main Radar + Live Telemetry Panel */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
        <div className="lg:col-span-3 rounded-xl border border-slate-800 bg-navy-900/80 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-red-500" /> Critical (&lt;{' '}
                {settings.critical_threshold_cm} cm)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Warning (
                {settings.critical_threshold_cm}–{settings.warning_threshold_cm} cm)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Safe (&gt;{' '}
                {settings.warning_threshold_cm} cm)
              </span>
            </div>
            <span className="font-mono text-cyan-300">
              Source: {status.operating_mode === 'hardware' ? 'HARDWARE SERIAL' : 'BACKEND MOCK'}
            </span>
          </div>

          <RadarCanvas
            blipsRef={blipsRef}
            sweepAngleRef={sweepAngleRef}
            trackedRef={trackedRef}
            isScanning={isScanning}
            maxRangeCm={settings.max_range_cm}
            criticalCm={settings.critical_threshold_cm}
            warningCm={settings.warning_threshold_cm}
            showTrails={showTrails}
            trailDurationSec={settings.trail_duration_sec}
          />
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800 bg-navy-900/80 p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Live Sensor Readout
            </h3>
            <div className="mt-4 space-y-4">
              <div>
                <div className="text-xs text-slate-400">Servo Angle</div>
                <div className="font-mono text-3xl font-bold text-cyan-300">
                  {status.current_angle !== null ? `${status.current_angle.toFixed(0)}°` : '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Measured Distance</div>
                <div className="font-mono text-3xl font-bold text-white">
                  {status.current_distance !== null
                    ? `${status.current_distance.toFixed(1)} cm`
                    : 'NO ECHO'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Classification Zone</div>
                <div
                  className={`mt-1 inline-block rounded-md border px-2.5 py-1 font-mono text-xs font-semibold uppercase ${zoneBadge}`}
                >
                  {latestZone}
                </div>
              </div>
              <div className="border-t border-slate-800 pt-3 text-xs text-slate-400 space-y-1">
                <div className="flex justify-between">
                  <span>Sequence #</span>
                  <span className="font-mono text-slate-200">
                    {latestReading?.sequence_number ?? '—'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Active Targets</span>
                  <span className="font-mono text-cyan-300">{status.active_targets}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
