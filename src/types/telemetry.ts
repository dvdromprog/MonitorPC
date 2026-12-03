export type MetricKey =
  | 'cpuTotalPercent'
  | 'memoryPercent'
  | 'networkRxKbps'
  | 'networkTxKbps'
  | 'diskIoKbps'
  | 'eventLoopLagMs'
  | 'contextSwitchesPerSec';

export interface SystemInfo {
  hostname: string;
  platform: string;
  release: string;
  arch: string;
  cpuModel: string;
  cpuCores: number;
  cpuSpeedMHz: number;
  totalMemBytes: number;
  nodeVersion: string;
  startedAt: number;
}

export interface CpuCoreMetric {
  coreId: number;
  usagePercent: number;
  userPercent: number;
  sysPercent: number;
  idlePercent: number;
}

export interface MemoryBreakdown {
  totalBytes: number;
  usedBytes: number;
  freeBytes: number;
  availableBytes: number;
  cachedBytes: number;
  buffersBytes: number;
  swapTotalBytes: number;
  swapUsedBytes: number;
  usagePercent: number;
  nodeHeapUsedBytes: number;
  nodeHeapTotalBytes: number;
  nodeRssBytes: number;
}

export interface NetworkInterfaceStat {
  name: string;
  ipv4: string;
  ipv6: string;
  mac: string;
  internal: boolean;
  rxBytesPerSec: number;
  txBytesPerSec: number;
  rxPacketsPerSec: number;
  txPacketsPerSec: number;
  totalRxBytes: number;
  totalTxBytes: number;
  errors: number;
}

export interface DiskMountStat {
  mount: string;
  filesystem: string;
  totalBytes: number;
  usedBytes: number;
  availableBytes: number;
  usagePercent: number;
}

export interface DiskIoStat {
  available: boolean;
  readBytesPerSec: number;
  writeBytesPerSec: number;
  iopsPerSec: number;
  tempC: number;
  sourceLabel: string;
}

export interface KernelStat {
  contextSwitchesPerSec: number;
  interruptsPerSec: number;
  procsRunning: number;
  procsBlocked: number;
}

export interface GpuTelemetry {
  name: string;
  availableFromHardware: boolean;
  loadPercent: number;
  tempC: number;
  hotspotTempC: number;
  memTempC: number;
  coreClockMHz: number;
  memClockMHz: number;
  powerWatts: number;
  voltageMv: number;
  fanRpm: number;
  fanPercent: number;
  vramUsedGb: number;
  vramTotalGb: number;
}

export interface CpuExtendedTelemetry {
  tempC: number;
  clockMHz: number;
  powerWatts: number;
  voltageMv: number;
  thermalFromHardware: boolean;
}

export interface SensorSources {
  os: boolean;
  systeminformation: boolean;
  nvidiaSmi: boolean;
  libreHardwareMonitor: boolean;
}

export interface StressStatus {
  active: boolean;
  mode: 'cpu' | 'full';
  startedAt: number;
  endsAt: number;
}

export interface TopProcessEntry {
  pid: number;
  name: string;
  cpuPercent: number;
  memPercent: number;
  rssMb: number;
}

export type StutterCauseCategory =
  | 'cpu'
  | 'gpu'
  | 'ram'
  | 'disk'
  | 'thermal'
  | 'render';

export interface StutterEvent {
  id: string;
  timestamp: number;
  frameMs: number;
  baselineMs: number;
  severity: 'minor' | 'major' | 'critical';
  causeCategory: StutterCauseCategory;
  causeTitle: string;
  explanation: string;
  confidence: 'Высокая' | 'Средняя';
  culpritProcess: TopProcessEntry | null;
  metricsAtStutter: {
    cpuPercent: number;
    maxCorePercent: number;
    cpuTempC: number;
    cpuClockMHz: number;
    gpuPercent: number;
    gpuTempC: number;
    vramPercent: number;
    ramPercent: number;
    diskMbps: number;
    diskTempC: number;
    eventLoopLagMs: number;
  };
}

export interface TelemetrySnapshot {
  timestamp: number;
  uptimeSec: number;
  cpuTotalPercent: number;
  cpuUserPercent: number;
  cpuSysPercent: number;
  cpuIoWaitPercent: number;
  cpuExt: CpuExtendedTelemetry;
  cores: CpuCoreMetric[];
  loadAvg: [number, number, number];
  memory: MemoryBreakdown & { speedMHz: number };
  gpu: GpuTelemetry;
  topProcessName: string;
  topProcesses: TopProcessEntry[];
  sensorSources: SensorSources;
  stress: StressStatus;
  network: {
    totalRxBytesPerSec: number;
    totalTxBytesPerSec: number;
    interfaces: NetworkInterfaceStat[];
  };
  disk: {
    mounts: DiskMountStat[];
    io: DiskIoStat;
  };
  kernel: KernelStat;
  eventLoopLagMs: number;
}

export interface ProcessInfo {
  pid: number;
  user: string;
  cpuPercent: number;
  memPercent: number;
  vszKb: number;
  rssKb: number;
  stat: string;
  start: string;
  time: string;
  command: string;
}

export interface TelemetryAnomaly {
  id: string;
  timestamp: number;
  metricKey: MetricKey;
  metricLabel: string;
  value: number;
  unit: string;
  mean: number;
  stdDev: number;
  zScore: number;
  severity: 'warning' | 'critical';
  message: string;
}

export interface MetricSummaryStats {
  key: MetricKey;
  label: string;
  unit: string;
  current: number;
  mean: number;
  median: number;
  min: number;
  max: number;
  stdDev: number;
  p95: number;
  p99: number;
  slopePerMin: number;
  zScore: number;
}
