import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  Clock,
  Cpu,
  Crosshair,
  History,
  LayoutDashboard,
  Menu,
  PlayCircle,
  Radar,
  Settings as SettingsIcon,
  StopCircle,
  X,
} from 'lucide-react';
import { useAudioAlert } from './hooks/useAudioAlert';
import { useRadarSocket } from './hooks/useRadarSocket';
import { AlertsPage } from './pages/AlertsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { DetectionHistoryPage } from './pages/DetectionHistoryPage';
import { DeviceManagementPage } from './pages/DeviceManagementPage';
import { LiveRadarPage } from './pages/LiveRadarPage';
import { ObjectTrackingPage } from './pages/ObjectTrackingPage';
import { OverviewPage } from './pages/OverviewPage';
import { SettingsPage } from './pages/SettingsPage';
import type { AlertItem, AnalyticsData, NavPage, RadarSettings } from './types/radar';
import { api } from './utils/api';

const DEFAULT_SETTINGS: RadarSettings = {
  max_range_cm: 200,
  safe_threshold_cm: 200,
  warning_threshold_cm: 100,
  critical_threshold_cm: 50,
  audio_alerts_enabled: false,
  trail_duration_sec: 4,
  simulation_speed_ms: 60,
};

const NAV_ITEMS: Array<{ id: NavPage; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'live-radar', label: 'Live Radar', icon: Radar },
  { id: 'tracking', label: 'Object Tracking', icon: Crosshair },
  { id: 'history', label: 'Detection History', icon: History },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'alerts', label: 'Alerts', icon: Bell },
  { id: 'devices', label: 'Device Management', icon: Cpu },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];

export function App() {
  const [activePage, setActivePage] = useState<NavPage>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settings, setSettings] = useState<RadarSettings>(DEFAULT_SETTINGS);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [storedAlerts, setStoredAlerts] = useState<AlertItem[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);
  const [nowText, setNowText] = useState(() => new Date().toLocaleString());

  const { unlock: unlockAudio, playTone } = useAudioAlert(settings.audio_alerts_enabled);

  const handleIncomingAlert = useCallback(
    (alert: AlertItem) => {
      setStoredAlerts((prev) => [alert, ...prev].slice(0, 100));
      playTone(alert.severity);
    },
    [playTone]
  );

  const {
    wsConnected,
    wsError,
    status,
    setStatus,
    latestReading,
    latestZone,
    trackedObjects,
    recentReadings,
    blipsRef,
    sweepAngleRef,
    trackedRef,
    clearVisualBuffer,
  } = useRadarSocket({
    onAlert: handleIncomingAlert,
    trailDurationSec: settings.trail_duration_sec,
  });

  const refreshAnalytics = useCallback(async () => {
    setAnalyticsLoading(true);
    try {
      const data = await api.getAnalytics();
      setAnalytics(data);
    } catch {
      // Handled by initial connection banner if backend is unreachable.
    } finally {
      setAnalyticsLoading(false);
    }
  }, []);

  const refreshAlerts = useCallback(async () => {
    try {
      const list = await api.getAlerts('all', 100);
      setStoredAlerts(list);
    } catch {
      // Ignore transient error
    }
  }, []);

  // Load initial configuration, status, alerts, and analytics from backend.
  useEffect(() => {
    let mounted = true;
    const bootstrap = async () => {
      try {
        const [cfg, st, al, an] = await Promise.all([
          api.getSettings(),
          api.getStatus(),
          api.getAlerts('all', 100),
          api.getAnalytics(),
        ]);
        if (!mounted) return;
        setSettings(cfg);
        setStatus(st);
        setStoredAlerts(al);
        setAnalytics(an);
        setApiError(null);
      } catch (err) {
        if (!mounted) return;
        setApiError(
          err instanceof Error
            ? `Backend unreachable (${err.message}). Ensure FastAPI server is running.`
            : 'Backend unreachable.'
        );
      }
    };
    void bootstrap();
    return () => {
      mounted = false;
    };
  }, [setStatus]);

  // Live header clock.
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowText(new Date().toLocaleString());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Keep analytics refreshed periodically while scanning or visiting analytics/overview.
  useEffect(() => {
    if (activePage === 'analytics' || activePage === 'overview') {
      void refreshAnalytics();
    }
    if (activePage === 'alerts') {
      void refreshAlerts();
    }
  }, [activePage, status.total_detections, refreshAnalytics, refreshAlerts]);

  const handleStartMock = async () => {
    setApiError(null);
    const next = await api.startMockMode();
    setStatus(next);
  };

  const handleStopScan = async () => {
    setApiError(null);
    const next = await api.stopMode();
    setStatus(next);
    await refreshAnalytics();
  };

  const handleRestartScan = async () => {
    setApiError(null);
    clearVisualBuffer();
    if (status.operating_mode === 'hardware') {
      return;
    }
    const next = await api.restartMockMode();
    setStatus(next);
  };

  const handleToggleDemo = async () => {
    setApiError(null);
    if (status.demo_mode) {
      const next = await api.stopDemoMode();
      setStatus(next);
      await refreshAnalytics();
    } else {
      clearVisualBuffer();
      const next = await api.startDemoMode();
      setStatus(next);
      setActivePage('live-radar');
    }
  };

  const handleSaveSettings = async (updated: RadarSettings) => {
    if (updated.audio_alerts_enabled) unlockAudio();
    const saved = await api.updateSettings(updated);
    setSettings(saved);
  };

  const handleRangeChange = async (rangeCm: number) => {
    const safeThreshold = Math.min(settings.safe_threshold_cm, rangeCm);
    const warningThreshold = Math.min(settings.warning_threshold_cm, safeThreshold);
    const criticalThreshold = Math.min(settings.critical_threshold_cm, warningThreshold - 5);
    await handleSaveSettings({
      ...settings,
      max_range_cm: rangeCm,
      safe_threshold_cm: Math.max(rangeCm, safeThreshold),
      warning_threshold_cm: warningThreshold,
      critical_threshold_cm: criticalThreshold,
    });
  };

  const handleToggleAudio = async () => {
    const nextVal = !settings.audio_alerts_enabled;
    if (nextVal) unlockAudio();
    await handleSaveSettings({ ...settings, audio_alerts_enabled: nextVal });
  };

  const handleAcknowledgeAlert = async (id: number) => {
    await api.acknowledgeAlert(id);
    await refreshAlerts();
  };

  const handleClearAlerts = async () => {
    await api.clearAlerts();
    setStoredAlerts([]);
  };

  const unacknowledgedCount = storedAlerts.filter((a) => !a.acknowledged).length;

  return (
    <div className="flex min-h-screen bg-navy-950 text-slate-100 command-grid">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-800/90 bg-navy-900/95 backdrop-blur transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/15">
              <Radar className="h-5 w-5 text-cyan-400" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-wider text-white">SENTINEL 360</div>
              <div className="text-[10px] uppercase tracking-widest text-cyan-400">
                Spatial Command
              </div>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="text-slate-400 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActivePage(item.id);
                  setSidebarOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3.5 py-2.5 text-left text-xs font-medium transition ${
                  active
                    ? 'border border-cyan-500/40 bg-cyan-500/15 text-cyan-300 shadow-sm'
                    : 'text-slate-400 hover:bg-navy-800/70 hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.id === 'alerts' && unacknowledgedCount > 0 && (
                  <span className="rounded-full bg-red-500 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                    {unacknowledgedCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-4 text-[11px] text-slate-500">
          <div>Mode: {status.operating_mode.toUpperCase()}</div>
          <div className="mt-0.5">Local SQLite + FastAPI</div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Navigation */}
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/90 bg-navy-900/90 px-4 py-3 backdrop-blur md:px-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-slate-700 p-1.5 text-slate-300 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  wsConnected ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-red-500'
                }`}
              />
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                {wsConnected ? 'System Operational' : 'Backend Reconnecting'}
              </span>
            </div>

            {status.operating_mode === 'hardware' ? (
              <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
                HARDWARE LIVE ({status.serial_port})
              </span>
            ) : status.operating_mode === 'mock' ? (
              <span className="rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-cyan-300">
                {status.demo_mode ? 'DEMO / SIMULATED DATA' : 'MOCK MODE (SIMULATED)'}
              </span>
            ) : (
              <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 font-mono text-[11px] text-slate-400">
                IDLE
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => void handleToggleDemo()}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                status.demo_mode
                  ? 'border border-red-500/50 bg-red-500/20 text-red-200 hover:bg-red-500/30'
                  : 'bg-gradient-to-r from-cyan-500 to-sky-500 text-navy-950 hover:from-cyan-400 hover:to-sky-400'
              }`}
            >
              {status.demo_mode ? (
                <>
                  <StopCircle className="h-4 w-4" /> Stop Demo
                </>
              ) : (
                <>
                  <PlayCircle className="h-4 w-4" /> Demo Mode
                </>
              )}
            </button>

            <button
              onClick={() => setActivePage('alerts')}
              className="relative rounded-lg border border-slate-700 bg-navy-950 p-2 text-slate-300 hover:border-cyan-500/40"
              title="Alerts"
            >
              <Bell className="h-4 w-4" />
              {unacknowledgedCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 font-mono text-[9px] font-bold text-white">
                  {unacknowledgedCount}
                </span>
              )}
            </button>

            <div className="hidden items-center gap-1.5 font-mono text-xs text-slate-400 sm:flex">
              <Clock className="h-3.5 w-3.5 text-cyan-400" />
              <span>{nowText}</span>
            </div>
          </div>
        </header>

        {/* Connection / Error Banners */}
        {(apiError || wsError) && (
          <div className="border-b border-red-500/30 bg-red-500/10 px-6 py-2 text-xs text-red-200">
            {apiError || wsError}
          </div>
        )}

        {/* Active Page Body */}
        <main className="flex-1 p-4 md:p-6">
          {activePage === 'overview' && (
            <OverviewPage
              status={status}
              wsConnected={wsConnected}
              analytics={analytics}
              recentReadings={recentReadings}
              alerts={storedAlerts}
              settings={settings}
              blipsRef={blipsRef}
              sweepAngleRef={sweepAngleRef}
              trackedRef={trackedRef}
              onNavigate={setActivePage}
            />
          )}

          {activePage === 'live-radar' && (
            <LiveRadarPage
              status={status}
              latestReading={latestReading}
              latestZone={latestZone}
              settings={settings}
              blipsRef={blipsRef}
              sweepAngleRef={sweepAngleRef}
              trackedRef={trackedRef}
              onStartScan={handleStartMock}
              onStopScan={handleStopScan}
              onRestartScan={handleRestartScan}
              onRangeChange={handleRangeChange}
            />
          )}

          {activePage === 'tracking' && <ObjectTrackingPage trackedObjects={trackedObjects} />}

          {activePage === 'history' && <DetectionHistoryPage />}

          {activePage === 'analytics' && (
            <AnalyticsPage
              analytics={analytics}
              loading={analyticsLoading}
              onRefresh={refreshAnalytics}
            />
          )}

          {activePage === 'alerts' && (
            <AlertsPage
              alerts={storedAlerts}
              currentZone={latestZone}
              audioEnabled={settings.audio_alerts_enabled}
              onToggleAudio={handleToggleAudio}
              onAcknowledge={handleAcknowledgeAlert}
              onClearAlerts={handleClearAlerts}
            />
          )}

          {activePage === 'devices' && (
            <DeviceManagementPage
              status={status}
              onStatusChange={(next) => {
                if (next.connection_status === 'connected') {
                  clearVisualBuffer();
                }
                setStatus(next);
              }}
            />
          )}

          {activePage === 'settings' && (
            <SettingsPage settings={settings} onSave={handleSaveSettings} />
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
