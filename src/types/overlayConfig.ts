export interface GpuBlockConfig {
  enabled: boolean;
  customName: string;
  headerColor: string;
  labelColor: string;
  valueColor: string;
  showLoad: boolean;
  showTemp: boolean;
  showClock: boolean;
  showVoltage: boolean;
  showPower: boolean;
  showFanRpm: boolean;
  showFanPercent: boolean;
  showHotspotTemp: boolean;
  showMemTemp: boolean;
  showMemClock: boolean;
  showVram: boolean;
  loadColorAlert: boolean;
  tempWarning: number;
  tempCritical: number;
}

export interface CpuBlockConfig {
  enabled: boolean;
  customName: string;
  headerColor: string;
  labelColor: string;
  valueColor: string;
  showLoad: boolean;
  showTemp: boolean;
  showClock: boolean;
  showPower: boolean;
  showVoltage: boolean;
  showPerCore: boolean;
  loadColorAlert: boolean;
  tempWarning: number;
  tempCritical: number;
}

export interface RamBlockConfig {
  enabled: boolean;
  customName: string;
  headerColor: string;
  labelColor: string;
  valueColor: string;
  showUsed: boolean;
  showLoad: boolean;
  showSpeed: boolean;
  showCached: boolean;
  loadColorAlert: boolean;
  usageWarning: number;
  usageCritical: number;
}

export interface DiskBlockConfig {
  enabled: boolean;
  customName: string;
  headerColor: string;
  labelColor: string;
  valueColor: string;
  showSpace: boolean;
  showUsagePercent: boolean;
  showReadSpeed: boolean;
  showWriteSpeed: boolean;
  showTemp: boolean;
  loadColorAlert: boolean;
  usageWarning: number;
  usageCritical: number;
  tempWarning: number;
  tempCritical: number;
}

export interface FpsBlockConfig {
  enabled: boolean;
  fpsColor: string;
  showAvg: boolean;
  showOnePercentLow: boolean;
  showPointOneLow: boolean;
  showLatency: boolean;
  showWindowName: boolean;
  showFrameGraph: boolean;
  graphColor: string;
  customWindowName: string;
  stutterRecordingEnabled: boolean;
  showStuttersInHud: boolean;
  stutterThresholdMs: number;
  stutterMultiplier: number;
}

export interface OverlayConfig {
  gpu: GpuBlockConfig;
  cpu: CpuBlockConfig;
  ram: RamBlockConfig;
  disk: DiskBlockConfig;
  fps: FpsBlockConfig;
}

export const DEFAULT_OVERLAY_CONFIG: OverlayConfig = {
  gpu: {
    enabled: true,
    customName: 'RTX 5060 Ti',
    headerColor: '#35D463',
    labelColor: '#35D463',
    valueColor: '#F2F2F2',
    showLoad: true,
    showTemp: true,
    showClock: true,
    showVoltage: false,
    showPower: true,
    showFanRpm: false,
    showFanPercent: false,
    showHotspotTemp: false,
    showMemTemp: false,
    showMemClock: true,
    showVram: true,
    loadColorAlert: true,
    tempWarning: 75,
    tempCritical: 85,
  },
  cpu: {
    enabled: true,
    customName: 'Ryzen 7 7800X3D',
    headerColor: '#4C9AFF',
    labelColor: '#4C9AFF',
    valueColor: '#F2F2F2',
    showLoad: true,
    showTemp: true,
    showClock: true,
    showPower: true,
    showVoltage: false,
    showPerCore: false,
    loadColorAlert: true,
    tempWarning: 75,
    tempCritical: 88,
  },
  ram: {
    enabled: true,
    customName: 'ОЗУ',
    headerColor: '#A855F7',
    labelColor: '#A855F7',
    valueColor: '#F2F2F2',
    showUsed: true,
    showLoad: true,
    showSpeed: true,
    showCached: false,
    loadColorAlert: true,
    usageWarning: 80,
    usageCritical: 92,
  },
  disk: {
    enabled: true,
    customName: 'Диск (NVMe)',
    headerColor: '#06B6D4',
    labelColor: '#06B6D4',
    valueColor: '#F2F2F2',
    showSpace: true,
    showUsagePercent: true,
    showReadSpeed: true,
    showWriteSpeed: true,
    showTemp: true,
    loadColorAlert: true,
    usageWarning: 80,
    usageCritical: 92,
    tempWarning: 55,
    tempCritical: 70,
  },
  fps: {
    enabled: true,
    fpsColor: '#FF6B00',
    showAvg: true,
    showOnePercentLow: true,
    showPointOneLow: true,
    showLatency: true,
    showWindowName: true,
    showFrameGraph: true,
    graphColor: '#EF4444',
    customWindowName: '',
    stutterRecordingEnabled: true,
    showStuttersInHud: true,
    stutterThresholdMs: 28,
    stutterMultiplier: 2.0,
  },
};

export function countSectionDiffs<T extends Record<string, unknown>>(
  a: T,
  b: T
): number {
  let count = 0;
  for (const key of Object.keys(a)) {
    if (a[key] !== b[key]) count += 1;
  }
  return count;
}

export function countTotalDiffs(a: OverlayConfig, b: OverlayConfig): number {
  return (
    countSectionDiffs(a.gpu as unknown as Record<string, unknown>, b.gpu as unknown as Record<string, unknown>) +
    countSectionDiffs(a.cpu as unknown as Record<string, unknown>, b.cpu as unknown as Record<string, unknown>) +
    countSectionDiffs(a.ram as unknown as Record<string, unknown>, b.ram as unknown as Record<string, unknown>) +
    countSectionDiffs(a.disk as unknown as Record<string, unknown>, b.disk as unknown as Record<string, unknown>) +
    countSectionDiffs(a.fps as unknown as Record<string, unknown>, b.fps as unknown as Record<string, unknown>)
  );
}
