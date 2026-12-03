import { useEffect, useRef, useState } from 'react';

export interface FrameMetrics {
  fps: number;
  avgFps: number;
  onePercentLow: number;
  pointOnePercentLow: number;
  currentFrameMs: number;
  medianFrameMs: number;
  peakRecentMs: number;
  peakTimestamp: number;
  frameHistoryMs: number[];
}

const MAX_FRAME_SAMPLES = 90;
const STATS_WINDOW = 240;

export function useFrameMetrics(isPaused: boolean): FrameMetrics {
  const [metrics, setMetrics] = useState<FrameMetrics>({
    fps: 60,
    avgFps: 60,
    onePercentLow: 58,
    pointOnePercentLow: 55,
    currentFrameMs: 16.7,
    medianFrameMs: 16.7,
    peakRecentMs: 16.7,
    peakTimestamp: 0,
    frameHistoryMs: [],
  });

  const frameDurationsRef = useRef<number[]>([]);
  const lastTimeRef = useRef<number | null>(null);
  const lastEmitRef = useRef<number>(0);
  const peakSinceEmitRef = useRef<{ ms: number; wallTs: number }>({
    ms: 0,
    wallTs: 0,
  });

  useEffect(() => {
    if (isPaused) {
      lastTimeRef.current = null;
      return;
    }

    let rafId = 0;

    const loop = (now: number) => {
      if (lastTimeRef.current !== null) {
        const dt = Math.min(400, Math.max(1, now - lastTimeRef.current));
        frameDurationsRef.current.push(dt);
        if (frameDurationsRef.current.length > STATS_WINDOW) {
          frameDurationsRef.current.shift();
        }

        if (dt > peakSinceEmitRef.current.ms) {
          peakSinceEmitRef.current = { ms: dt, wallTs: Date.now() };
        }

        if (now - lastEmitRef.current >= 220) {
          lastEmitRef.current = now;
          const samples = frameDurationsRef.current;
          const recent = samples.slice(-15);
          const recentAvgMs =
            recent.reduce((a, b) => a + b, 0) / Math.max(1, recent.length);
          const fps = Math.round(1000 / Math.max(1, recentAvgMs));

          const avgMs =
            samples.reduce((a, b) => a + b, 0) / Math.max(1, samples.length);
          const avgFps = Math.round(1000 / Math.max(1, avgMs));

          const sortedAsc = [...samples].sort((a, b) => a - b);
          const medianFrameMs =
            sortedAsc[Math.floor(sortedAsc.length / 2)] || 16.7;

          const sortedDesc = [...sortedAsc].reverse();
          const onePctCount = Math.max(1, Math.ceil(sortedDesc.length * 0.05));
          const onePctAvgMs =
            sortedDesc.slice(0, onePctCount).reduce((a, b) => a + b, 0) /
            onePctCount;
          const onePercentLow = Math.max(1, Math.round(1000 / onePctAvgMs));
          const pointOnePercentLow = Math.max(
            1,
            Math.round(1000 / (sortedDesc[0] || avgMs))
          );

          const peak = peakSinceEmitRef.current;
          peakSinceEmitRef.current = { ms: 0, wallTs: 0 };

          setMetrics({
            fps,
            avgFps,
            onePercentLow,
            pointOnePercentLow,
            currentFrameMs: Number(dt.toFixed(1)),
            medianFrameMs: Number(medianFrameMs.toFixed(1)),
            peakRecentMs: Number(peak.ms.toFixed(1)),
            peakTimestamp: peak.wallTs,
            frameHistoryMs: samples.slice(-MAX_FRAME_SAMPLES),
          });
        }
      }

      lastTimeRef.current = now;
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [isPaused]);

  return metrics;
}
