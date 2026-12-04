import React, { useEffect, useState } from 'react';
import { CheckCircle2, Save } from 'lucide-react';
import type { RadarSettings } from '../types/radar';

interface SettingsPageProps {
  settings: RadarSettings;
  onSave: (updated: RadarSettings) => Promise<void>;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ settings, onSave }) => {
  const [form, setForm] = useState<RadarSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const validate = (): string | null => {
    if (form.max_range_cm < 50 || form.max_range_cm > 400) {
      return 'Maximum radar range must be between 50 and 400 cm.';
    }
    if (form.critical_threshold_cm <= 0 || form.critical_threshold_cm >= form.warning_threshold_cm) {
      return 'Critical threshold must be greater than 0 and strictly less than Warning threshold.';
    }
    if (form.warning_threshold_cm > form.safe_threshold_cm) {
      return 'Warning threshold cannot exceed Safe threshold.';
    }
    if (form.safe_threshold_cm > form.max_range_cm) {
      return 'Safe threshold cannot exceed Maximum radar range.';
    }
    if (form.trail_duration_sec < 0.5 || form.trail_duration_sec > 20) {
      return 'Detection trail duration must be between 0.5 and 20 seconds.';
    }
    if (form.simulation_speed_ms < 20 || form.simulation_speed_ms > 1000) {
      return 'Simulation interval must be between 20 ms and 1000 ms.';
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedBanner(false);
    const validationErr = validate();
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSave(form);
      setSavedBanner(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="max-w-3xl space-y-6 rounded-xl border border-slate-800 bg-navy-900/80 p-6"
    >
      <div>
        <h2 className="text-base font-semibold text-white">Radar & Alert Configuration</h2>
        <p className="mt-1 text-xs text-slate-400">
          Validated settings are persisted to local SQLite and applied immediately.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
          {error}
        </div>
      )}

      {savedBanner && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          Settings validated, saved to SQLite, and applied live.
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div>
          <label className="block text-xs text-slate-300">Maximum Radar Range (cm)</label>
          <input
            type="number"
            min={50}
            max={400}
            value={form.max_range_cm}
            onChange={(e) => setForm({ ...form, max_range_cm: Number(e.target.value) })}
            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-sm text-white"
          />
        </div>

        <div>
          <label className="block text-xs text-slate-300">Safe Threshold (cm)</label>
          <input
            type="number"
            min={50}
            max={400}
            value={form.safe_threshold_cm}
            onChange={(e) => setForm({ ...form, safe_threshold_cm: Number(e.target.value) })}
            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-sm text-emerald-300"
          />
        </div>

        <div>
          <label className="block text-xs text-slate-300">Warning Threshold (cm)</label>
          <input
            type="number"
            min={10}
            max={400}
            value={form.warning_threshold_cm}
            onChange={(e) => setForm({ ...form, warning_threshold_cm: Number(e.target.value) })}
            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-sm text-amber-300"
          />
        </div>

        <div>
          <label className="block text-xs text-slate-300">Critical Threshold (cm)</label>
          <input
            type="number"
            min={5}
            max={390}
            value={form.critical_threshold_cm}
            onChange={(e) => setForm({ ...form, critical_threshold_cm: Number(e.target.value) })}
            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-sm text-red-300"
          />
        </div>

        <div>
          <label className="block text-xs text-slate-300">Detection Trail Duration (sec)</label>
          <input
            type="number"
            step={0.5}
            min={0.5}
            max={20}
            value={form.trail_duration_sec}
            onChange={(e) => setForm({ ...form, trail_duration_sec: Number(e.target.value) })}
            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-sm text-white"
          />
        </div>

        <div>
          <label className="block text-xs text-slate-300">Simulation Step Interval (ms)</label>
          <input
            type="number"
            step={10}
            min={20}
            max={1000}
            value={form.simulation_speed_ms}
            onChange={(e) => setForm({ ...form, simulation_speed_ms: Number(e.target.value) })}
            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-sm text-white"
          />
        </div>
      </div>

      <label className="flex items-center gap-3 rounded-lg border border-slate-800 bg-navy-950/70 p-3.5 text-sm text-slate-200 cursor-pointer">
        <input
          type="checkbox"
          checked={form.audio_alerts_enabled}
          onChange={(e) => setForm({ ...form, audio_alerts_enabled: e.target.checked })}
          className="h-4 w-4 accent-cyan-500"
        />
        <span>Enable Audio Alert Tones (plays only after explicit user opt-in)</span>
      </label>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-5 py-2.5 text-xs font-semibold text-navy-950 hover:bg-cyan-400 disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Saving...' : 'Save & Apply Settings'}
        </button>
      </div>
    </form>
  );
};
