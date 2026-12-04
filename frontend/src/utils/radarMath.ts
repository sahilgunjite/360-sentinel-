import type { DetectionZone } from '../types/radar';

/**
 * Convert polar radar coordinates (angle 0-180 deg, distance in cm)
 * into HTML Canvas X/Y coordinates centered at (centerX, centerY).
 * 0 deg points right, 90 deg points straight up, 180 deg points left.
 */
export function polarToCanvas(
  angleDeg: number,
  distanceCm: number,
  maxRangeCm: number,
  centerX: number,
  centerY: number,
  radiusPx: number
): { x: number; y: number } {
  const clampedAngle = Math.max(0, Math.min(180, angleDeg));
  const clampedDist = Math.max(0, Math.min(maxRangeCm, distanceCm));
  const rad = (clampedAngle * Math.PI) / 180;
  const r = (clampedDist / maxRangeCm) * radiusPx;
  return {
    x: centerX + r * Math.cos(rad),
    y: centerY - r * Math.sin(rad),
  };
}

export function zoneColor(zone: DetectionZone): string {
  switch (zone) {
    case 'critical':
      return '#ef4444';
    case 'warning':
      return '#f59e0b';
    case 'safe':
      return '#10b981';
    default:
      return '#38bdf8';
  }
}

export function trailOpacity(ageMs: number, maxTrailDurationSec: number): number {
  const maxMs = Math.max(500, maxTrailDurationSec * 1000);
  if (ageMs <= 0) return 1;
  if (ageMs >= maxMs) return 0;
  return Math.max(0, 1 - ageMs / maxMs);
}

export function classifyDistanceLocal(
  distanceCm: number | null,
  criticalCm: number,
  warningCm: number,
  maxRangeCm: number
): DetectionZone {
  if (distanceCm === null || distanceCm > maxRangeCm) return 'none';
  if (distanceCm < criticalCm) return 'critical';
  if (distanceCm <= warningCm) return 'warning';
  return 'safe';
}
