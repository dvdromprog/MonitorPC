import type {
  MetricKey,
  MetricSummaryStats,
  TelemetryAnomaly,
  TelemetrySnapshot,
} from '../types/telemetry.ts';

export interface MetricMeta {
  key: MetricKey;
  label: string;
  shortLabel: string;
  unit: string;
  color: string;
  criticalThreshold?: number;
  minFloorForZ?: number;
}

export const METRIC_CATALOG: Record<MetricKey, MetricMeta> = {
  cpuTotalPercent: {
    key: 'cpuTotalPercent',
    label: 'Загрузка процессора (ЦП)',
    shortLabel: 'ЦП',
    unit: '%',
    color: '#3B82F6',
    criticalThreshold: 85,
    minFloorForZ: 4,
  },
  memoryPercent: {
    key: 'memoryPercent',
    label: 'Оперативная память',
    shortLabel: 'Память',
    unit: '%',
    color: '#10B981',
    criticalThreshold: 88,
    minFloorForZ: 1.5,
  },
  networkRxKbps: {
    key: 'networkRxKbps',
    label: 'Входящий трафик (RX)',
    shortLabel: 'Сеть RX',
    unit: 'КБ/с',
    color: '#0EA5E9',
    minFloorForZ: 15,
  },
  networkTxKbps: {
    key: 'networkTxKbps',
    label: 'Исходящий трафик (TX)',
    shortLabel: 'Сеть TX',
    unit: 'КБ/с',
    color: '#F59E0B',
    minFloorForZ: 15,
  },
  diskIoKbps: {
    key: 'diskIoKbps',
    label: 'Дисковый ввод-вывод (I/O)',
    shortLabel: 'Диск I/O',
    unit: 'КБ/с',
    color: '#8B5CF6',
    minFloorForZ: 10,
  },
  eventLoopLagMs: {
    key: 'eventLoopLagMs',
    label: 'Задержка цикла событий',
    shortLabel: 'Event Loop',
    unit: 'мс',
    color: '#EC4899',
    criticalThreshold: 40,
    minFloorForZ: 2,
  },
  contextSwitchesPerSec: {
    key: 'contextSwitchesPerSec',
    label: 'Переключения контекста',
    shortLabel: 'Контекст/с',
    unit: '/с',
    color: '#14B8A6',
    minFloorForZ: 150,
  },
};

export function extractMetricValue(snap: TelemetrySnapshot, key: MetricKey): number {
  switch (key) {
    case 'cpuTotalPercent':
      return snap.cpuTotalPercent;
    case 'memoryPercent':
      return snap.memory.usagePercent;
    case 'networkRxKbps':
      return Number((snap.network.totalRxBytesPerSec / 1024).toFixed(2));
    case 'networkTxKbps':
      return Number((snap.network.totalTxBytesPerSec / 1024).toFixed(2));
    case 'diskIoKbps':
      return Number(
        ((snap.disk.io.readBytesPerSec + snap.disk.io.writeBytesPerSec) / 1024).toFixed(2)
      );
    case 'eventLoopLagMs':
      return snap.eventLoopLagMs;
    case 'contextSwitchesPerSec':
      return snap.kernel.contextSwitchesPerSec;
  }
}

export function extractMetricSeries(snapshots: TelemetrySnapshot[], key: MetricKey): number[] {
  return snapshots.map((s) => extractMetricValue(s, key));
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export function computeSummaryStats(
  snapshots: TelemetrySnapshot[],
  key: MetricKey
): MetricSummaryStats {
  const meta = METRIC_CATALOG[key];
  const values = extractMetricSeries(snapshots, key);
  if (values.length === 0) {
    return {
      key,
      label: meta.label,
      unit: meta.unit,
      current: 0,
      mean: 0,
      median: 0,
      min: 0,
      max: 0,
      stdDev: 0,
      p95: 0,
      p99: 0,
      slopePerMin: 0,
      zScore: 0,
    };
  }

  const n = values.length;
  const current = values[n - 1];
  const sum = values.reduce((a, b) => a + b, 0);
  const mean = sum / n;
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / n;
  const stdDev = Math.sqrt(variance);

  const sorted = [...values].sort((a, b) => a - b);
  const min = sorted[0];
  const max = sorted[n - 1];
  const median = percentile(sorted, 50);
  const p95 = percentile(sorted, 95);
  const p99 = percentile(sorted, 99);

  // Ordinary least squares linear regression slope (units per minute)
  let slopePerMin = 0;
  if (n >= 3) {
    const t0 = snapshots[0].timestamp;
    const xs = snapshots.map((s) => (s.timestamp - t0) / 60000);
    const meanX = xs.reduce((a, b) => a + b, 0) / n;
    let num = 0;
    let den = 0;
    for (let i = 0; i < n; i++) {
      const dx = xs[i] - meanX;
      num += dx * (values[i] - mean);
      den += dx * dx;
    }
    slopePerMin = den > 1e-9 ? num / den : 0;
  }

  const zScore = stdDev > 1e-6 ? (current - mean) / stdDev : 0;

  return {
    key,
    label: meta.label,
    unit: meta.unit,
    current,
    mean,
    median,
    min,
    max,
    stdDev,
    p95,
    p99,
    slopePerMin,
    zScore,
  };
}

export function computeSMA(values: number[], windowSize = 10): number[] {
  const out: number[] = [];
  let runningSum = 0;
  for (let i = 0; i < values.length; i++) {
    runningSum += values[i];
    if (i >= windowSize) {
      runningSum -= values[i - windowSize];
    }
    const count = Math.min(i + 1, windowSize);
    out.push(runningSum / count);
  }
  return out;
}

export function computeBollinger(
  values: number[],
  windowSize = 15,
  k = 2
): { upper: number[]; lower: number[]; middle: number[] } {
  const middle: number[] = [];
  const upper: number[] = [];
  const lower: number[] = [];

  for (let i = 0; i < values.length; i++) {
    const start = Math.max(0, i - windowSize + 1);
    const slice = values.slice(start, i + 1);
    const mean = slice.reduce((a, b) => a + b, 0) / slice.length;
    const variance = slice.reduce((a, v) => a + (v - mean) ** 2, 0) / slice.length;
    const sd = Math.sqrt(variance);
    middle.push(mean);
    upper.push(mean + k * sd);
    lower.push(Math.max(0, mean - k * sd));
  }

  return { upper, lower, middle };
}

export function pearsonCorrelation(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return 0;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const den = Math.sqrt(denX * denY);
  if (den < 1e-9) return 0;
  return Math.max(-1, Math.min(1, num / den));
}

export function computeCorrelationMatrix(snapshots: TelemetrySnapshot[]): {
  keys: MetricKey[];
  labels: string[];
  matrix: number[][];
} {
  const keys: MetricKey[] = [
    'cpuTotalPercent',
    'memoryPercent',
    'networkRxKbps',
    'networkTxKbps',
    'eventLoopLagMs',
    'contextSwitchesPerSec',
  ];
  const labels = keys.map((k) => METRIC_CATALOG[k].shortLabel);
  const series = keys.map((k) => extractMetricSeries(snapshots, k));

  const matrix = keys.map((_, i) =>
    keys.map((__, j) => {
      if (i === j) return 1;
      return Number(pearsonCorrelation(series[i], series[j]).toFixed(2));
    })
  );

  return { keys, labels, matrix };
}

export interface HistogramBin {
  rangeLabel: string;
  min: number;
  max: number;
  count: number;
  percent: number;
}

export function computeHistogram(values: number[], binCount = 10): HistogramBin[] {
  if (values.length === 0) return [];
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = Math.max(1e-3, maxVal - minVal);
  const step = span / binCount;

  const counts = new Array<number>(binCount).fill(0);
  for (const v of values) {
    const rawIdx = Math.floor((v - minVal) / step);
    const idx = Math.min(binCount - 1, Math.max(0, rawIdx));
    counts[idx] += 1;
  }

  return counts.map((count, idx) => {
    const bMin = minVal + idx * step;
    const bMax = bMin + step;
    return {
      rangeLabel: `${bMin.toFixed(1)}–${bMax.toFixed(1)}`,
      min: bMin,
      max: bMax,
      count,
      percent: Number(((count / values.length) * 100).toFixed(1)),
    };
  });
}

export function detectAnomaliesInTick(
  history: TelemetrySnapshot[],
  latest: TelemetrySnapshot,
  zThreshold = 2.2
): TelemetryAnomaly[] {
  if (history.length < 10) return [];
  const keysToCheck: MetricKey[] = [
    'cpuTotalPercent',
    'memoryPercent',
    'networkRxKbps',
    'networkTxKbps',
    'eventLoopLagMs',
  ];

  const found: TelemetryAnomaly[] = [];
  const baselineWindow = history.slice(-60);

  for (const key of keysToCheck) {
    const meta = METRIC_CATALOG[key];
    const baselineVals = extractMetricSeries(baselineWindow, key);
    const current = extractMetricValue(latest, key);
    const mean = baselineVals.reduce((a, b) => a + b, 0) / baselineVals.length;
    const variance =
      baselineVals.reduce((acc, v) => acc + (v - mean) ** 2, 0) / baselineVals.length;
    const stdDev = Math.sqrt(variance);
    const zScore = stdDev > 0.05 ? (current - mean) / stdDev : 0;

    const minFloor = meta.minFloorForZ ?? 0;
    const isCriticalThreshold =
      meta.criticalThreshold !== undefined && current >= meta.criticalThreshold;
    const isStatisticalSpike =
      zScore >= zThreshold && current - mean >= minFloor;

    if (isCriticalThreshold || isStatisticalSpike) {
      const severity: 'warning' | 'critical' =
        isCriticalThreshold || zScore >= 3.2 ? 'critical' : 'warning';
      found.push({
        id: `${latest.timestamp}-${key}`,
        timestamp: latest.timestamp,
        metricKey: key,
        metricLabel: meta.shortLabel,
        value: Number(current.toFixed(2)),
        unit: meta.unit,
        mean: Number(mean.toFixed(2)),
        stdDev: Number(stdDev.toFixed(2)),
        zScore: Number(zScore.toFixed(2)),
        severity,
        message: isCriticalThreshold
          ? `Превышен порог ${meta.criticalThreshold}${meta.unit} (${current.toFixed(1)}${meta.unit})`
          : `Статистический выброс +${(current - mean).toFixed(1)} ${meta.unit} от базового среднего`,
      });
    }
  }

  return found;
}
