import React from 'react';
import { ArrowDownRight, ArrowUpRight, Crosshair, Info, Minus } from 'lucide-react';
import type { TrackedObject } from '../types/radar';

interface ObjectTrackingPageProps {
  trackedObjects: TrackedObject[];
}

export const ObjectTrackingPage: React.FC<ObjectTrackingPageProps> = ({ trackedObjects }) => {
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-xl border border-sky-500/30 bg-sky-500/10 p-4 text-xs text-sky-100">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
        <div>
          <span className="font-semibold">Approximate Tracking Estimates:</span> Target IDs,
          smoothed positions, and movement trends below are computed software estimates grouped from
          adjacent echoes. Raw sensor measurements remain isolated in Detection History.
        </div>
      </div>

      {trackedObjects.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-navy-900/80 p-10 text-center">
          <Crosshair className="mx-auto h-10 w-10 text-slate-600" />
          <p className="mt-3 text-sm font-medium text-slate-300">No tracked objects yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Start Mock Mode, Demo Mode, or Hardware scanning to detect and track targets.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {trackedObjects.map((obj) => {
            const zoneStyle =
              obj.zone === 'critical'
                ? 'border-red-500/50 text-red-300 bg-red-500/15'
                : obj.zone === 'warning'
                ? 'border-amber-500/50 text-amber-300 bg-amber-500/15'
                : 'border-emerald-500/50 text-emerald-300 bg-emerald-500/15';

            const TrendIcon =
              obj.movement_trend === 'approaching'
                ? ArrowDownRight
                : obj.movement_trend === 'receding'
                ? ArrowUpRight
                : Minus;

            return (
              <div
                key={obj.target_id}
                className="rounded-xl border border-slate-800 bg-navy-900/85 p-5 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-lg font-bold text-cyan-300">
                      {obj.target_id}
                    </span>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-medium uppercase text-slate-300">
                      ESTIMATED
                    </span>
                  </div>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase ${zoneStyle}`}
                  >
                    {obj.zone}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-lg bg-navy-950/70 p-3">
                    <div className="text-[11px] text-slate-400">Est. Distance</div>
                    <div className="mt-0.5 font-mono text-lg font-semibold text-white">
                      {obj.estimated_distance.toFixed(1)} cm
                    </div>
                  </div>
                  <div className="rounded-lg bg-navy-950/70 p-3">
                    <div className="text-[11px] text-slate-400">Est. Angle</div>
                    <div className="mt-0.5 font-mono text-lg font-semibold text-cyan-200">
                      {obj.estimated_angle.toFixed(1)}°
                    </div>
                  </div>
                </div>

                <div className="mt-4 space-y-2 text-xs text-slate-300">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Movement Estimate</span>
                    <span className="inline-flex items-center gap-1 font-medium">
                      <TrendIcon className="h-3.5 w-3.5 text-cyan-400" />
                      <span className="capitalize">{obj.movement_trend}</span> (
                      {obj.estimated_speed_cm_s.toFixed(1)} cm/s)
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Confidence / Hits</span>
                    <span className="font-mono">
                      {Math.round(obj.confidence * 100)}% ({obj.hit_count} hits)
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Target Status</span>
                    <span
                      className={
                        obj.status === 'active'
                          ? 'font-semibold uppercase text-emerald-400'
                          : 'font-semibold uppercase text-slate-400'
                      }
                    >
                      {obj.status}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
