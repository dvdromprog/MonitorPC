import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  SystemInfo,
  TelemetryAnomaly,
  TelemetrySnapshot,
} from '../types/telemetry.ts';
import { detectAnomaliesInTick } from '../utils/analytics.ts';

export type StreamStatus = 'connecting' | 'live' | 'paused' | 'error';

const MAX_BUFFER_SIZE = 900; // up to 15 min at 1s

export function useTelemetryStream() {
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [snapshots, setSnapshots] = useState<TelemetrySnapshot[]>([]);
  const [anomalies, setAnomalies] = useState<TelemetryAnomaly[]>([]);
  const [intervalMs, setIntervalMs] = useState<number>(1000);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [status, setStatus] = useState<StreamStatus>('connecting');
  const [zThreshold, setZThreshold] = useState<number>(2.2);

  const historyRef = useRef<TelemetrySnapshot[]>([]);
  const lastAnomalyByMetricRef = useRef<Record<string, number>>({});
  const isPausedRef = useRef(isPaused);
  const zThresholdRef = useRef(zThreshold);

  useEffect(() => {
    isPausedRef.current = isPaused;
    if (isPaused) {
      setStatus('paused');
    }
  }, [isPaused]);

  useEffect(() => {
    zThresholdRef.current = zThreshold;
  }, [zThreshold]);

  useEffect(() => {
    let es: EventSource | null = null;
    let closed = false;

    const connect = () => {
      if (closed) return;
      if (!isPausedRef.current) {
        setStatus('connecting');
      }

      es = new EventSource(`/api/stream?interval=${intervalMs}`);

      es.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'init') {
            if (data.info) setSystemInfo(data.info);
            const initHistory: TelemetrySnapshot[] = Array.isArray(data.history)
              ? data.history
              : [];
            if (initHistory.length > 0 && historyRef.current.length === 0) {
              historyRef.current = initHistory.slice(-MAX_BUFFER_SIZE);
              setSnapshots(historyRef.current);
            }
            if (!isPausedRef.current) setStatus('live');
          } else if (data.type === 'tick' && data.snapshot) {
            if (isPausedRef.current) return;
            const snap: TelemetrySnapshot = data.snapshot;
            const prevHistory = historyRef.current;

            // Detect real-time statistical anomalies against prior rolling baseline
            const detected = detectAnomaliesInTick(
              prevHistory,
              snap,
              zThresholdRef.current
            );
            if (detected.length > 0) {
              const now = snap.timestamp;
              const filtered = detected.filter((a) => {
                const lastTs = lastAnomalyByMetricRef.current[a.metricKey] ?? 0;
                if (now - lastTs >= 6000) {
                  lastAnomalyByMetricRef.current[a.metricKey] = now;
                  return true;
                }
                return false;
              });
              if (filtered.length > 0) {
                setAnomalies((prev) => [...filtered, ...prev].slice(0, 80));
              }
            }

            const next = [...prevHistory, snap].slice(-MAX_BUFFER_SIZE);
            historyRef.current = next;
            setSnapshots(next);
            setStatus('live');
          }
        } catch {
          // ignore malformed event chunk
        }
      };

      es.onerror = () => {
        if (!isPausedRef.current) {
          setStatus('error');
        }
      };
    };

    connect();

    return () => {
      closed = true;
      es?.close();
    };
  }, [intervalMs]);

  const togglePause = useCallback(() => {
    setIsPaused((prev) => {
      const next = !prev;
      setStatus(next ? 'paused' : 'live');
      return next;
    });
  }, []);

  const clearAnomalies = useCallback(() => {
    setAnomalies([]);
  }, []);

  const exportCsv = useCallback(() => {
    const rows = historyRef.current;
    if (rows.length === 0) return;
    const headers = [
      'timestamp_iso',
      'cpu_total_pct',
      'cpu_user_pct',
      'cpu_sys_pct',
      'mem_used_pct',
      'mem_used_mb',
      'net_rx_kbps',
      'net_tx_kbps',
      'disk_io_kbps',
      'event_loop_lag_ms',
      'ctxt_per_sec',
      'load_1m',
    ];
    const csvLines = [headers.join(',')];
    for (const r of rows) {
      csvLines.push(
        [
          new Date(r.timestamp).toISOString(),
          r.cpuTotalPercent.toFixed(2),
          r.cpuUserPercent.toFixed(2),
          r.cpuSysPercent.toFixed(2),
          r.memory.usagePercent.toFixed(2),
          (r.memory.usedBytes / (1024 * 1024)).toFixed(1),
          (r.network.totalRxBytesPerSec / 1024).toFixed(2),
          (r.network.totalTxBytesPerSec / 1024).toFixed(2),
          ((r.disk.io.readBytesPerSec + r.disk.io.writeBytesPerSec) / 1024).toFixed(2),
          r.eventLoopLagMs.toFixed(2),
          r.kernel.contextSwitchesPerSec,
          r.loadAvg[0].toFixed(2),
        ].join(',')
      );
    }
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `telemetry_${new Date().toISOString().replace(/[:.]/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  return {
    systemInfo,
    snapshots,
    latest: snapshots[snapshots.length - 1] ?? null,
    anomalies,
    intervalMs,
    setIntervalMs,
    isPaused,
    togglePause,
    status,
    zThreshold,
    setZThreshold,
    clearAnomalies,
    exportCsv,
  };
}
