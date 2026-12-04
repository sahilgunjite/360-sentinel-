import { useCallback, useRef } from 'react';
import type { AlertSeverity } from '../types/radar';

export function useAudioAlert(enabled: boolean) {
  const ctxRef = useRef<AudioContext | null>(null);
  const lastPlayedRef = useRef<number>(0);

  const unlock = useCallback(() => {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!ctxRef.current) {
      ctxRef.current = new AudioCtx();
    }
    if (ctxRef.current.state === 'suspended') {
      void ctxRef.current.resume();
    }
  }, []);

  const playTone = useCallback(
    (severity: AlertSeverity) => {
      if (!enabled || severity === 'info') return;
      const nowMs = Date.now();
      if (nowMs - lastPlayedRef.current < 1200) return;
      lastPlayedRef.current = nowMs;

      const ctx = ctxRef.current;
      if (!ctx || ctx.state !== 'running') return;

      const triggerBeep = (startOffset: number, freq: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = severity === 'critical' ? 'sawtooth' : 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
        gain.gain.setValueAtTime(0.08, ctx.currentTime + startOffset);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + startOffset);
        osc.stop(ctx.currentTime + startOffset + duration);
      };

      if (severity === 'critical') {
        triggerBeep(0, 880, 0.12);
        triggerBeep(0.16, 1040, 0.14);
      } else {
        triggerBeep(0, 620, 0.12);
      }
    },
    [enabled]
  );

  return { unlock, playTone };
}
