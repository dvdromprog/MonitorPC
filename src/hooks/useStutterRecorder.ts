import { useCallback, useEffect, useRef, useState } from 'react';
import type { FrameMetrics } from './useFrameMetrics.ts';
import type { OverlayConfig } from '../types/overlayConfig.ts';
import type { StutterEvent, TelemetrySnapshot } from '../types/telemetry.ts';
import { analyzeStutterRootCause } from '../utils/stutterAnalyzer.ts';

const STUTTER_STORAGE_KEY = 'puls_stutter_log_v1';
const MAX_STUTTER_LOG = 200;

function loadSavedStutters(): StutterEvent[] {
  try {
    const raw = localStorage.getItem(STUTTER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_STUTTER_LOG) : [];
  } catch {
    return [];
  }
}

export function useStutterRecorder(params: {
  frameMetrics: FrameMetrics;
  snapshots: TelemetrySnapshot[];
  config: OverlayConfig;
  isPaused: boolean;
}) {
  const { frameMetrics, snapshots, config, isPaused } = params;
  const [stutters, setStutters] = useState<StutterEvent[]>(loadSavedStutters);
  const lastCaptureTimeRef = useRef<number>(0);

  const persist = useCallback((list: StutterEvent[]) => {
    try {
      localStorage.setItem(STUTTER_STORAGE_KEY, JSON.stringify(list));
    } catch {
      // ignore storage quota
    }
  }, []);

  const recordEvent = useCallback(
    (event: StutterEvent) => {
      setStutters((prev) => {
        const next = [event, ...prev].slice(0, MAX_STUTTER_LOG);
        persist(next);
        return next;
      });
    },
    [persist]
  );

  // Automatic capture on real frametime spikes or event loop stalls
  useEffect(() => {
    if (isPaused || !config.fps.stutterRecordingEnabled) return;
    if (frameMetrics.peakTimestamp === 0) return;

    const now = frameMetrics.peakTimestamp;
    // 1.2s cooldown so a single micro-freeze burst records once
    if (now - lastCaptureTimeRef.current < 1200) return;

    const latest = snapshots[snapshots.length - 1] ?? null;
    const prev = snapshots[snapshots.length - 2] ?? null;

    const thresholdMs = config.fps.stutterThresholdMs;
    const multThreshold =
      Math.max(8, frameMetrics.medianFrameMs) * config.fps.stutterMultiplier;

    const frameSpike =
      frameMetrics.peakRecentMs >= thresholdMs &&
      frameMetrics.peakRecentMs >= multThreshold;
    const eventLoopSpike =
      latest !== null && latest.eventLoopLagMs >= thresholdMs;

    if (!frameSpike && !eventLoopSpike) return;

    const measuredMs = frameSpike
      ? frameMetrics.peakRecentMs
      : Math.max(frameMetrics.currentFrameMs, latest?.eventLoopLagMs ?? thresholdMs);

    lastCaptureTimeRef.current = now;
    const diagnosed = analyzeStutterRootCause({
      timestamp: now,
      frameMs: measuredMs,
      baselineMs: frameMetrics.medianFrameMs,
      curr: latest,
      prev,
      config,
    });
    recordEvent(diagnosed);
  }, [
    frameMetrics.peakTimestamp,
    frameMetrics.peakRecentMs,
    frameMetrics.medianFrameMs,
    frameMetrics.currentFrameMs,
    snapshots,
    config,
    isPaused,
    recordEvent,
  ]);

  // Simulate a real 75ms main-thread render hitch so the user can test detection & analysis
  const triggerTestRenderStutter = useCallback(() => {
    const start = performance.now();
    while (performance.now() - start < 75) {
      // intentional synchronous frame stall for testing stutter recorder
    }
  }, []);

  const clearStutters = useCallback(() => {
    setStutters([]);
    try {
      localStorage.removeItem(STUTTER_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const exportStuttersCsv = useCallback(() => {
    if (stutters.length === 0) return;
    const header = [
      'timestamp_iso',
      'frame_ms',
      'baseline_ms',
      'severity',
      'cause_category',
      'cause_title',
      'culprit_process',
      'cpu_pct',
      'gpu_pct',
      'ram_pct',
      'disk_mbps',
      'cpu_temp_c',
      'gpu_temp_c',
      'explanation',
    ].join(',');
    const rows = stutters.map((s) =>
      [
        new Date(s.timestamp).toISOString(),
        s.frameMs.toFixed(1),
        s.baselineMs.toFixed(1),
        s.severity,
        s.causeCategory,
        `"${s.causeTitle.replace(/"/g, '""')}"`,
        `"${s.culpritProcess ? `${s.culpritProcess.name} (PID ${s.culpritProcess.pid})` : ''}"`,
        s.metricsAtStutter.cpuPercent,
        s.metricsAtStutter.gpuPercent,
        s.metricsAtStutter.ramPercent,
        s.metricsAtStutter.diskMbps,
        s.metricsAtStutter.cpuTempC,
        s.metricsAtStutter.gpuTempC,
        `"${s.explanation.replace(/"/g, '""')}"`,
      ].join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stutters_${new Date().toISOString().replace(/[:.]/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [stutters]);

  return {
    stutters,
    clearStutters,
    exportStuttersCsv,
    triggerTestRenderStutter,
  };
}
