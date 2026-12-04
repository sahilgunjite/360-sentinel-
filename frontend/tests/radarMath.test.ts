import { describe, expect, it } from 'vitest';
import {
  classifyDistanceLocal,
  polarToCanvas,
  trailOpacity,
  zoneColor,
} from '../src/utils/radarMath';

describe('radarMath utilities', () => {
  it('converts polar coordinates at 0, 90, and 180 degrees', () => {
    const p0 = polarToCanvas(0, 200, 200, 300, 300, 200);
    expect(Math.round(p0.x)).toBe(500);
    expect(Math.round(p0.y)).toBe(300);

    const p90 = polarToCanvas(90, 200, 200, 300, 300, 200);
    expect(Math.round(p90.x)).toBe(300);
    expect(Math.round(p90.y)).toBe(100);

    const p180 = polarToCanvas(180, 200, 200, 300, 300, 200);
    expect(Math.round(p180.x)).toBe(100);
    expect(Math.round(p180.y)).toBe(300);
  });

  it('classifies detection zones accurately', () => {
    expect(classifyDistanceLocal(null, 50, 100, 200)).toBe('none');
    expect(classifyDistanceLocal(25, 50, 100, 200)).toBe('critical');
    expect(classifyDistanceLocal(75, 50, 100, 200)).toBe('warning');
    expect(classifyDistanceLocal(150, 50, 100, 200)).toBe('safe');
    expect(classifyDistanceLocal(250, 50, 100, 200)).toBe('none');
  });

  it('computes trail opacity and zone colors', () => {
    expect(trailOpacity(0, 4)).toBe(1);
    expect(trailOpacity(2000, 4)).toBeCloseTo(0.5);
    expect(trailOpacity(5000, 4)).toBe(0);
    expect(zoneColor('critical')).toBe('#ef4444');
    expect(zoneColor('warning')).toBe('#f59e0b');
    expect(zoneColor('safe')).toBe('#10b981');
  });
});
