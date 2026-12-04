import React from 'react';
import { RefreshCw } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AnalyticsData } from '../types/radar';

interface AnalyticsPageProps {
  analytics: AnalyticsData | null;
  loading: boolean;
  onRefresh: () => Promise<void>;
}

const ZONE_COLORS: Record<string, string> = {
  safe: '#10b981',
  warning: '#f59e0b',
  critical: '#ef4444',
};

export const AnalyticsPage: React.FC<AnalyticsPageProps> = ({
  analytics,
  loading,
  onRefresh,
}) => {
  const hasData = (analytics?.total_detections ?? 0) > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-navy-900/80 p-4">
        <div>
          <h2 className="text-base font-semibold text-white">Spatial Analytics (SQLite)</h2>
          <p className="text-xs text-slate-400">
            Charts below are computed exclusively from persisted backend detections and alerts.
          </p>
        </div>
        <button
          onClick={() => void onRefresh()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh Analytics
        </button>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <div className="rounded-xl border border-slate-800 bg-navy-900/80 p-4">
          <div className="text-xs text-slate-400">Total Detections</div>
          <div className="mt-1 font-mono text-2xl font-bold text-cyan-300">
            {analytics?.total_detections ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-navy-900/80 p-4">
          <div className="text-xs text-slate-400">Avg Distance</div>
          <div className="mt-1 font-mono text-2xl font-bold text-white">
            {analytics?.average_distance_cm !== null && analytics?.average_distance_cm !== undefined
              ? `${analytics.average_distance_cm} cm`
              : '—'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-navy-900/80 p-4">
          <div className="text-xs text-slate-400">Closest Echo</div>
          <div className="mt-1 font-mono text-2xl font-bold text-red-400">
            {analytics?.min_distance_cm !== null && analytics?.min_distance_cm !== undefined
              ? `${analytics.min_distance_cm} cm`
              : '—'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-navy-900/80 p-4">
          <div className="text-xs text-slate-400">Farthest Echo</div>
          <div className="mt-1 font-mono text-2xl font-bold text-emerald-400">
            {analytics?.max_distance_cm !== null && analytics?.max_distance_cm !== undefined
              ? `${analytics.max_distance_cm} cm`
              : '—'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-navy-900/80 p-4">
          <div className="text-xs text-slate-400">Total Alerts</div>
          <div className="mt-1 font-mono text-2xl font-bold text-amber-300">
            {analytics?.total_alerts ?? 0}
          </div>
        </div>
      </div>

      {!hasData ? (
        <div className="rounded-xl border border-slate-800 bg-navy-900/80 p-10 text-center text-sm text-slate-400">
          No persisted detections yet. Activate <span className="text-cyan-300">Demo Mode</span> or{' '}
          <span className="text-cyan-300">Mock Mode</span> to populate real analytics.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Detections Over Time */}
          <div className="rounded-xl border border-slate-800 bg-navy-900/80 p-5">
            <h3 className="mb-4 text-sm font-semibold text-white">Detection Count Over Time</h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={analytics?.detections_over_time ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="time" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#070d1f',
                      borderColor: '#1e293b',
                      color: '#e2e8f0',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="detections"
                    stroke="#22d3ee"
                    fill="#22d3ee"
                    fillOpacity={0.2}
                    name="Detections"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Safe / Warning / Critical Distribution */}
          <div className="rounded-xl border border-slate-800 bg-navy-900/80 p-5">
            <h3 className="mb-4 text-sm font-semibold text-white">
              Safe / Warning / Critical Distribution
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={analytics?.zone_distribution ?? []}
                    dataKey="count"
                    nameKey="zone"
                    cx="50%"
                    cy="50%"
                    outerRadius={85}
                    label
                  >
                    {(analytics?.zone_distribution ?? []).map((entry) => (
                      <Cell key={entry.key} fill={ZONE_COLORS[entry.key] || '#38bdf8'} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#070d1f',
                      borderColor: '#1e293b',
                      color: '#e2e8f0',
                    }}
                  />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Distance Distribution */}
          <div className="rounded-xl border border-slate-800 bg-navy-900/80 p-5">
            <h3 className="mb-4 text-sm font-semibold text-white">Distance Distribution</h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics?.distance_distribution ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="range" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#070d1f',
                      borderColor: '#1e293b',
                      color: '#e2e8f0',
                    }}
                  />
                  <Bar dataKey="count" fill="#38bdf8" radius={[6, 6, 0, 0]} name="Readings" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Sector Detection Activity */}
          <div className="rounded-xl border border-slate-800 bg-navy-900/80 p-5">
            <h3 className="mb-4 text-sm font-semibold text-white">Detection Activity by Sector</h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics?.sector_activity ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="sector" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#070d1f',
                      borderColor: '#1e293b',
                      color: '#e2e8f0',
                    }}
                  />
                  <Bar dataKey="detections" fill="#10b981" radius={[6, 6, 0, 0]} name="Hits" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
