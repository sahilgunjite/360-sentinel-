import React, { useEffect, useState } from 'react';
import { Cpu, Plug, PlugZap, RefreshCw, Unplug } from 'lucide-react';
import type { SerialPortInfo, SystemStatus } from '../types/radar';
import { api } from '../utils/api';

interface DeviceManagementPageProps {
  status: SystemStatus;
  onStatusChange: (status: SystemStatus) => void;
}

export const DeviceManagementPage: React.FC<DeviceManagementPageProps> = ({
  status,
  onStatusChange,
}) => {
  const [ports, setPorts] = useState<SerialPortInfo[]>([]);
  const [selectedPort, setSelectedPort] = useState(status.serial_port || '');
  const [baudRate, setBaudRate] = useState(status.baud_rate || 115200);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshPorts = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getPorts();
      setPorts(res.ports);
      if (res.ports.length > 0 && !selectedPort) {
        const usbPort = res.ports.find(
          (p) => !p.hwid.toUpperCase().startsWith('BTHENUM')
        );
        setSelectedPort((usbPort ?? res.ports[0]).device);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to list COM ports');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refreshPorts();
  }, []);

  const handleConnect = async () => {
    if (!selectedPort) return;
    setLoading(true);
    setError(null);
    try {
      const next = await api.connectHardware(selectedPort, baudRate);
      onStatusChange(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect to serial port');
    } finally {
      setLoading(false);
    }
  };

  const handleDisconnect = async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await api.disconnectHardware();
      onStatusChange(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to disconnect');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Status Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-navy-900/80 p-5">
          <div className="text-xs uppercase text-slate-400">Hardware Connection</div>
          <div
            className={`mt-2 font-mono text-xl font-bold ${
              status.connection_status === 'connected' ? 'text-emerald-400' : 'text-slate-300'
            }`}
          >
            {status.connection_status === 'connected'
              ? `CONNECTED (${status.serial_port})`
              : 'NOT CONNECTED'}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Arduino hardware status is reported directly from PySerial.
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-navy-900/80 p-5">
          <div className="text-xs uppercase text-slate-400">Mock Mode Status</div>
          <div
            className={`mt-2 font-mono text-xl font-bold ${
              status.operating_mode === 'mock' ? 'text-cyan-400' : 'text-slate-400'
            }`}
          >
            {status.operating_mode === 'mock' ? 'ACTIVE (SIMULATED)' : 'INACTIVE'}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Simulated readings are clearly separated from Arduino serial input.
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-navy-900/80 p-5">
          <div className="text-xs uppercase text-slate-400">Configured Baud Rate</div>
          <div className="mt-2 font-mono text-xl font-bold text-white">{baudRate} bps</div>
          <p className="mt-1 text-xs text-slate-500">
            Match your Arduino Serial.begin() rate (9600 or 115200)
          </p>
        </div>
      </div>

      {/* COM Port Controls */}
      <div className="rounded-xl border border-slate-800 bg-navy-900/80 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Cpu className="h-5 w-5 text-cyan-400" />
            <h2 className="text-base font-semibold text-white">Windows COM Port Manager</h2>
          </div>
          <button
            onClick={() => void refreshPorts()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-navy-800 px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-400"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Scan Ports
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
            {error}
          </div>
        )}

        {status.last_error && !error && (
          <div className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
            {status.last_error}
          </div>
        )}

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="block text-xs text-slate-400">Selected COM Port</label>
            <select
              value={selectedPort}
              onChange={(e) => setSelectedPort(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-xs text-slate-200"
            >
              {ports.length === 0 ? (
                <option value="">No serial ports detected</option>
              ) : (
                ports.map((p) => (
                  <option key={p.device} value={p.device}>
                    {p.device} — {p.description || 'Serial Device'}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-400">Baud Rate</label>
            <select
              value={baudRate}
              onChange={(e) => setBaudRate(Number(e.target.value))}
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-navy-950 px-3 py-2 font-mono text-xs text-slate-200"
            >
              <option value={9600}>9600</option>
              <option value={57600}>57600</option>
              <option value={115200}>115200</option>
            </select>
          </div>

          <div className="flex items-end gap-2">
            <button
              disabled={loading || !selectedPort || status.connection_status === 'connected'}
              onClick={() => void handleConnect()}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-navy-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <PlugZap className="h-4 w-4" /> Connect
            </button>
            <button
              disabled={loading || status.connection_status !== 'connected'}
              onClick={() => void handleDisconnect()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs font-semibold text-red-200 hover:bg-red-500/25 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Unplug className="h-4 w-4" /> Disconnect
            </button>
          </div>
        </div>

        {/* Detected Ports Table */}
        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 uppercase text-slate-400">
              <tr>
                <th className="py-2 pr-4">Device</th>
                <th className="py-2 pr-4">Description</th>
                <th className="py-2">Hardware ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono">
              {ports.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-6 text-center font-sans text-slate-500">
                    No COM ports detected on this system.
                  </td>
                </tr>
              ) : (
                ports.map((port) => (
                  <tr
                    key={port.device}
                    onClick={() => setSelectedPort(port.device)}
                    className={`cursor-pointer hover:bg-navy-800/40 ${
                      selectedPort === port.device ? 'bg-cyan-500/10 text-cyan-200' : 'text-slate-300'
                    }`}
                  >
                    <td className="py-2.5 pr-4 font-semibold flex items-center gap-1.5">
                      <Plug className="h-3.5 w-3.5 text-cyan-400" />
                      {port.device}
                    </td>
                    <td className="py-2.5 pr-4 font-sans">{port.description}</td>
                    <td className="py-2.5 text-slate-500">{port.hwid}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
