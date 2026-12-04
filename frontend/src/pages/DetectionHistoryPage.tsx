import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, Search, Trash2 } from 'lucide-react';
import type { DetectionRecord } from '../types/radar';
import { api } from '../utils/api';

export const DetectionHistoryPage: React.FC = () => {
  const [records, setRecords] = useState<DetectionRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [zone, setZone] = useState('all');
  const [source, setSource] = useState('all');
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const limit = 15;

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getHistory({
        search,
        zone,
        source,
        limit,
        offset: page * limit,
      });
      setRecords(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load history');
    } finally {
      setLoading(false);
    }
  }, [search, zone, source, page]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const handleClear = async () => {
    await api.clearHistory();
    setPage(0);
    await loadHistory();
  };

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-navy-900/80 p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setPage(0);
                setSearch(e.target.value);
              }}
              placeholder="Search ID, angle, distance..."
              className="rounded-lg border border-slate-700 bg-navy-950 py-1.5 pl-8 pr-3 text-xs text-slate-200 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <select
            value={zone}
            onChange={(e) => {
              setPage(0);
              setZone(e.target.value);
            }}
            className="rounded-lg border border-slate-700 bg-navy-950 px-3 py-1.5 text-xs text-slate-200"
          >
            <option value="all">All Severities</option>
            <option value="critical">Critical</option>
            <option value="warning">Warning</option>
            <option value="safe">Safe</option>
          </select>

          <select
            value={source}
            onChange={(e) => {
              setPage(0);
              setSource(e.target.value);
            }}
            className="rounded-lg border border-slate-700 bg-navy-950 px-3 py-1.5 text-xs text-slate-200"
          >
            <option value="all">All Sources</option>
            <option value="mock">Mock</option>
            <option value="hardware">Hardware</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => void loadHistory()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-navy-800 px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-500/40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            onClick={() => void handleClear()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/20"
          >
            <Trash2 className="h-3.5 w-3.5" /> Clear
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-800 bg-navy-900/80">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-navy-950/60 uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Detection ID</th>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Angle</th>
                <th className="px-4 py-3">Distance</th>
                <th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono">
              {records.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center font-sans text-slate-400">
                    {loading ? 'Loading SQLite records...' : 'No detection records found.'}
                  </td>
                </tr>
              ) : (
                records.map((rec) => (
                  <tr key={rec.id} className="hover:bg-navy-800/40">
                    <td className="px-4 py-2.5 text-cyan-300">DET-{rec.id}</td>
                    <td className="px-4 py-2.5 text-slate-300">
                      {new Date(rec.timestamp).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5">{rec.angle.toFixed(0)}°</td>
                    <td className="px-4 py-2.5">{rec.distance.toFixed(1)} cm</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          rec.zone === 'critical'
                            ? 'bg-red-500/20 text-red-300'
                            : rec.zone === 'warning'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {rec.zone}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 uppercase text-slate-300">
                      {rec.source}
                      {rec.is_demo ? ' (DEMO)' : ''}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-slate-800 px-4 py-3 text-xs text-slate-400">
          <span>
            Showing {records.length} of {total} persisted SQLite records
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="rounded border border-slate-700 p-1 hover:border-cyan-500/40 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="font-mono">
              Page {page + 1} / {totalPages}
            </span>
            <button
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded border border-slate-700 p-1 hover:border-cyan-500/40 disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
