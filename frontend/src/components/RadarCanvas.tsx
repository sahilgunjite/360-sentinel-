import React, { useEffect, useRef } from 'react';
import type { RadarBlip, TrackedObject } from '../types/radar';
import { polarToCanvas, trailOpacity, zoneColor } from '../utils/radarMath';

interface RadarCanvasProps {
  blipsRef: React.MutableRefObject<RadarBlip[]>;
  sweepAngleRef: React.MutableRefObject<number>;
  trackedRef: React.MutableRefObject<TrackedObject[]>;
  isScanning: boolean;
  maxRangeCm: number;
  criticalCm: number;
  warningCm: number;
  showTrails: boolean;
  trailDurationSec: number;
  compact?: boolean;
}

export const RadarCanvas: React.FC<RadarCanvasProps> = ({
  blipsRef,
  sweepAngleRef,
  trackedRef,
  isScanning,
  maxRangeCm,
  criticalCm,
  warningCm,
  showTrails,
  trailDurationSec,
  compact = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const propsRef = useRef({
    isScanning,
    maxRangeCm,
    criticalCm,
    warningCm,
    showTrails,
    trailDurationSec,
    compact,
  });
  propsRef.current = {
    isScanning,
    maxRangeCm,
    criticalCm,
    warningCm,
    showTrails,
    trailDurationSec,
    compact,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let animationId = 0;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const width = Math.max(300, Math.floor(rect.width));
      const height = Math.max(190, Math.floor(width * (propsRef.current.compact ? 0.56 : 0.55)));
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    resize();
    let resizeRaf = 0;
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(resizeRaf);
      resizeRaf = window.requestAnimationFrame(resize);
    });
    observer.observe(container);

    const draw = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;
      const cfg = propsRef.current;

      ctx.save();
      ctx.scale(dpr, dpr);

      // Background fill
      ctx.fillStyle = '#040917';
      ctx.fillRect(0, 0, width, height);

      const padX = cfg.compact ? 24 : 42;
      const padBottom = cfg.compact ? 22 : 34;
      const padTop = cfg.compact ? 16 : 26;
      const radius = Math.min((width - padX * 2) / 2, height - padBottom - padTop);
      const cx = width / 2;
      const cy = height - padBottom;

      // Subtle zone background fills (Critical / Warning / Safe)
      const critRatio = Math.min(1, cfg.criticalCm / cfg.maxRangeCm);
      const warnRatio = Math.min(1, cfg.warningCm / cfg.maxRangeCm);

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, Math.PI, 0, false);
      ctx.closePath();
      ctx.fillStyle = 'rgba(16, 185, 129, 0.04)';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius * warnRatio, Math.PI, 0, false);
      ctx.closePath();
      ctx.fillStyle = 'rgba(245, 158, 11, 0.06)';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius * critRatio, Math.PI, 0, false);
      ctx.closePath();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.09)';
      ctx.fill();

      // Concentric range rings
      const rings = 4;
      ctx.font = `${cfg.compact ? 10 : 11}px monospace`;
      ctx.textAlign = 'left';
      for (let i = 1; i <= rings; i++) {
        const r = (radius / rings) * i;
        const distLabel = Math.round((cfg.maxRangeCm / rings) * i);
        ctx.beginPath();
        ctx.arc(cx, cy, r, Math.PI, 0, false);
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.18)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
        ctx.fillText(`${distLabel}cm`, cx + 4, cy - r + 12);
      }

      // Highlight critical & warning boundary arcs
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(cx, cy, radius * critRatio, Math.PI, 0, false);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.5)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, radius * warnRatio, Math.PI, 0, false);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
      ctx.stroke();
      ctx.setLineDash([]);

      // Radial angle lines (0 to 180 deg)
      const angles = [0, 30, 60, 90, 120, 150, 180];
      for (const deg of angles) {
        const end = polarToCanvas(deg, cfg.maxRangeCm, cfg.maxRangeCm, cx, cy, radius);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(end.x, end.y);
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.14)';
        ctx.lineWidth = 1;
        ctx.stroke();

        const labelPos = polarToCanvas(
          deg,
          cfg.maxRangeCm * 1.07,
          cfg.maxRangeCm,
          cx,
          cy,
          radius
        );
        ctx.fillStyle = 'rgba(103, 232, 249, 0.85)';
        ctx.textAlign = deg === 90 ? 'center' : deg < 90 ? 'left' : 'right';
        ctx.fillText(`${deg}°`, labelPos.x, labelPos.y + 3);
      }

      // Animated scanning beam & phosphor cone
      const beamAngle = sweepAngleRef.current;
      if (cfg.isScanning) {
        const sweepRad = (beamAngle * Math.PI) / 180;
        const coneWidth = (14 * Math.PI) / 180;
        const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
        grad.addColorStop(0, 'rgba(34, 211, 238, 0.35)');
        grad.addColorStop(1, 'rgba(34, 211, 238, 0.04)');

        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, radius, -sweepRad - coneWidth / 2, -sweepRad + coneWidth / 2, false);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();

        const beamTip = polarToCanvas(beamAngle, cfg.maxRangeCm, cfg.maxRangeCm, cx, cy, radius);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(beamTip.x, beamTip.y);
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Draw detection blips & trails
      const nowMs = performance.now();
      const blips = blipsRef.current;
      for (let i = 0; i < blips.length; i++) {
        const blip = blips[i];
        if (blip.distance > cfg.maxRangeCm) continue;
        const ageMs = nowMs - blip.receivedAtMs;
        const opacity = cfg.showTrails
          ? trailOpacity(ageMs, cfg.trailDurationSec)
          : ageMs < 450
          ? 1
          : 0;

        if (opacity <= 0.02) continue;

        const pos = polarToCanvas(blip.angle, blip.distance, cfg.maxRangeCm, cx, cy, radius);
        const color = zoneColor(blip.zone);

        ctx.save();
        ctx.globalAlpha = opacity;

        // Outer glow halo
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, cfg.compact ? 6 : 9, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.globalAlpha = opacity * 0.25;
        ctx.fill();

        // Core marker
        ctx.globalAlpha = opacity;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, cfg.compact ? 3 : 4.2, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.restore();
      }

      // Draw estimated tracked target reticles (distinct dashed squares + distance label)
      if (!cfg.compact) {
        const tracked = trackedRef.current;
        for (const obj of tracked) {
          if (obj.estimated_distance > cfg.maxRangeCm) continue;
          const pos = polarToCanvas(
            obj.estimated_angle,
            obj.estimated_distance,
            cfg.maxRangeCm,
            cx,
            cy,
            radius
          );
          const color = zoneColor(obj.zone);
          ctx.save();
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([3, 2]);
          ctx.strokeRect(pos.x - 10, pos.y - 10, 20, 20);
          ctx.setLineDash([]);
          ctx.fillStyle = color;
          ctx.font = 'bold 10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(
            `${obj.target_id} (${obj.estimated_distance.toFixed(0)}cm)`,
            pos.x,
            pos.y - 14
          );
          ctx.restore();
        }
      }

      // Origin emitter hub
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#22d3ee';
      ctx.fill();

      // Baseline
      ctx.beginPath();
      ctx.moveTo(cx - radius, cy);
      ctx.lineTo(cx + radius, cy);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.restore();
      animationId = window.requestAnimationFrame(draw);
    };

    animationId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(animationId);
      window.cancelAnimationFrame(resizeRaf);
      observer.disconnect();
    };
  }, [blipsRef, sweepAngleRef, trackedRef]);

  return (
    <div
      ref={containerRef}
      className="w-full overflow-hidden rounded-xl border border-cyan-500/20 bg-navy-950 shadow-inner"
    >
      <canvas ref={canvasRef} className="block w-full" />
    </div>
  );
};
