import express from 'express';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { Worker } from 'node:worker_threads';
import si from 'systeminformation';
import type {
  CpuCoreMetric,
  CpuExtendedTelemetry,
  DiskIoStat,
  DiskMountStat,
  GpuTelemetry,
  KernelStat,
  MemoryBreakdown,
  NetworkInterfaceStat,
  ProcessInfo,
  SensorSources,
  StressStatus,
  SystemInfo,
  TelemetrySnapshot,
  TopProcessEntry,
} from './src/types/telemetry.ts';

const execFileAsync = promisify(execFile);
const resolvedDirname =
  typeof __dirname !== 'undefined'
    ? __dirname
    : path.dirname(fileURLToPath(import.meta.url));

const HISTORY_CAPACITY = 900;

interface ProcStatCpu {
  user: number;
  nice: number;
  sys: number;
  idle: number;
  iowait: number;
  irq: number;
  softirq: number;
  steal: number;
}

interface ProcStatSample {
  timestamp: number;
  total: ProcStatCpu;
  cores: ProcStatCpu[];
  ctxt: number;
  intr: number;
  procsRunning: number;
  procsBlocked: number;
}

interface NetDevEntry {
  rxBytes: number;
  rxPackets: number;
  rxErrs: number;
  txBytes: number;
  txPackets: number;
  txErrs: number;
}

interface DiskCounterSample {
  timestamp: number;
  readBytes: number;
  writeBytes: number;
  iops: number;
  sourceLabel: string;
}

interface LhmNode {
  Text?: string;
  Value?: string;
  Children?: LhmNode[];
}

interface LhmSnapshot {
  cpuTempC?: number;
  cpuPowerW?: number;
  cpuVoltageMv?: number;
  cpuClockMHz?: number;
  gpuName?: string;
  gpuLoadPct?: number;
  gpuTempC?: number;
  gpuHotspotC?: number;
  gpuMemTempC?: number;
  gpuClockMHz?: number;
  gpuMemClockMHz?: number;
  gpuPowerW?: number;
  gpuVoltageMv?: number;
  gpuFanRpm?: number;
  gpuFanPct?: number;
  gpuVramUsedGb?: number;
  gpuVramTotalGb?: number;
  diskTempC?: number;
  ramSpeedMHz?: number;
}

const elMonitor = monitorEventLoopDelay({ resolution: 10 });
elMonitor.enable();

let prevProcStat: ProcStatSample | null = null;
let prevOsCpus: os.CpuInfo[] | null = null;
let prevNetDev: { timestamp: number; map: Map<string, NetDevEntry> } | null = null;
let prevDiskSample: DiskCounterSample | null = null;

// Cached cross-platform hardware info from systeminformation / nvidia-smi / LHM
let cachedStaticCpuBrand = '';
let cachedStaticRamSpeedMHz = 0;
let cachedSiCpuTempC = 0;
let cachedSiCpuClockMHz = 0;
let cachedSiGpu: GpuTelemetry | null = null;
let cachedSiDiskMounts: DiskMountStat[] = [];
let cachedSiDiskIo: DiskIoStat | null = null;
let cachedSiNetStats: { rx: number; tx: number } | null = null;
let cachedTopProcessName = 'system';
let cachedTopProcesses: TopProcessEntry[] = [];
let cachedNvidiaGpu: GpuTelemetry | null = null;
let hasNvidiaSmi: boolean | null = null;
let cachedLhm: LhmSnapshot | null = null;

// Stress test state
let stressWorkers: Worker[] = [];
let stressTimer: ReturnType<typeof setTimeout> | null = null;
let stressTempFile: string | null = null;
const stressState: StressStatus = {
  active: false,
  mode: 'cpu',
  startedAt: 0,
  endsAt: 0,
};

const historyBuffer: TelemetrySnapshot[] = [];

function parseNum(raw?: string): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(',', '.').replace(/[^\d.-]/g, '');
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

function walkLhmTree(node: LhmNode, context: string, out: LhmSnapshot) {
  const text = (node.Text || '').trim();
  const nextContext = text ? `${context} > ${text}` : context;
  const val = parseNum(node.Value);
  const lc = nextContext.toLowerCase();

  if (val !== undefined && node.Value) {
    // CPU Sensors
    if (
      (lc.includes('cpu') || lc.includes('ryzen') || lc.includes('intel')) &&
      !lc.includes('gpu')
    ) {
      if (lc.includes('package') && node.Value.includes('°C')) {
        out.cpuTempC = Math.round(val);
      } else if (lc.includes('tctl') && node.Value.includes('°C') && out.cpuTempC === undefined) {
        out.cpuTempC = Math.round(val);
      } else if (lc.includes('package') && node.Value.includes('W')) {
        out.cpuPowerW = Math.round(val);
      } else if ((lc.includes('vcore') || lc.includes('core voltage')) && node.Value.includes('V')) {
        out.cpuVoltageMv = val < 10 ? Math.round(val * 1000) : Math.round(val);
      } else if (lc.includes('clocks') && node.Value.includes('MHz') && !lc.includes('bus')) {
        out.cpuClockMHz = Math.max(out.cpuClockMHz ?? 0, Math.round(val));
      }
    }

    // GPU Sensors
    if (lc.includes('gpu') || lc.includes('nvidia') || lc.includes('radeon') || lc.includes('geforce')) {
      if (!out.gpuName && text && (lc.includes('nvidia') || lc.includes('radeon') || lc.includes('arc'))) {
        out.gpuName = text;
      }
      if (lc.includes('gpu core') && node.Value.includes('%')) {
        out.gpuLoadPct = Math.round(val);
      } else if (lc.includes('gpu core') && node.Value.includes('°C')) {
        out.gpuTempC = Math.round(val);
      } else if (lc.includes('hot spot') && node.Value.includes('°C')) {
        out.gpuHotspotC = Math.round(val);
      } else if (lc.includes('memory junction') && node.Value.includes('°C')) {
        out.gpuMemTempC = Math.round(val);
      } else if (lc.includes('gpu core') && node.Value.includes('MHz')) {
        out.gpuClockMHz = Math.round(val);
      } else if (lc.includes('gpu memory') && node.Value.includes('MHz')) {
        out.gpuMemClockMHz = Math.round(val);
      } else if (lc.includes('gpu package') && node.Value.includes('W')) {
        out.gpuPowerW = Math.round(val);
      } else if (lc.includes('gpu power') && node.Value.includes('W') && out.gpuPowerW === undefined) {
        out.gpuPowerW = Math.round(val);
      } else if (lc.includes('gpu core') && node.Value.includes('V')) {
        out.gpuVoltageMv = val < 10 ? Math.round(val * 1000) : Math.round(val);
      } else if (lc.includes('fan') && node.Value.includes('RPM')) {
        out.gpuFanRpm = Math.round(val);
      } else if (lc.includes('fan') && node.Value.includes('%')) {
        out.gpuFanPct = Math.round(val);
      } else if (lc.includes('gpu memory used') && node.Value.includes('MB')) {
        out.gpuVramUsedGb = Number((val / 1024).toFixed(1));
      } else if (lc.includes('gpu memory total') && node.Value.includes('MB')) {
        out.gpuVramTotalGb = Number((val / 1024).toFixed(1));
      }
    }

    // Disk temperature
    if ((lc.includes('nvme') || lc.includes('ssd') || lc.includes('hdd') || lc.includes('drive')) && node.Value.includes('°C')) {
      if (out.diskTempC === undefined) {
        out.diskTempC = Math.round(val);
      }
    }
  }

  if (Array.isArray(node.Children)) {
    for (const child of node.Children) {
      walkLhmTree(child, nextContext, out);
    }
  }
}

async function initStaticHardwareMeta() {
  try {
    const [cpuData, memLayout] = await Promise.all([
      si.cpu().catch(() => null),
      si.memLayout().catch(() => []),
    ]);
    if (cpuData) {
      const brand = `${cpuData.manufacturer || ''} ${cpuData.brand || ''}`.trim();
      if (brand) cachedStaticCpuBrand = brand;
    }
    if (Array.isArray(memLayout) && memLayout.length > 0) {
      const speeds = memLayout
        .map((m) => m.clockSpeed || 0)
        .filter((s) => s > 0);
      if (speeds.length > 0) {
        cachedStaticRamSpeedMHz = Math.max(...speeds);
      }
    }
  } catch {
    // ignore
  }
}

async function pollLibreHardwareMonitor() {
  try {
    const res = await fetch('http://127.0.0.1:8085/data.json', {
      signal: AbortSignal.timeout(350),
    });
    if (!res.ok) {
      cachedLhm = null;
      return;
    }
    const json = (await res.json()) as LhmNode;
    const parsed: LhmSnapshot = {};
    walkLhmTree(json, '', parsed);
    cachedLhm = parsed;
  } catch {
    cachedLhm = null;
  }
}

async function refreshAsyncSensors() {
  // 1. LibreHardwareMonitor local bridge (Windows full Ring-0 sensors if running)
  await pollLibreHardwareMonitor();

  // 2. Direct nvidia-smi query (Windows & Linux NVIDIA GPUs)
  if (hasNvidiaSmi !== false) {
    try {
      const bin = process.platform === 'win32' ? 'nvidia-smi.exe' : 'nvidia-smi';
      const { stdout } = await execFileAsync(
        bin,
        [
          '--query-gpu=name,utilization.gpu,temperature.gpu,clocks.gr,clocks.mem,power.draw,fan.speed,memory.used,memory.total',
          '--format=csv,noheader,nounits',
        ],
        { timeout: 1500 }
      );
      const line = stdout.trim().split('\n')[0] || '';
      const cols = line.split(',').map((s) => s.trim());
      if (cols.length >= 9) {
        hasNvidiaSmi = true;
        const tempC = Number(cols[2]) || 0;
        const fanPct = Number(cols[6]) || 0;
        cachedNvidiaGpu = {
          name: cols[0] || 'NVIDIA GPU',
          availableFromHardware: true,
          loadPercent: Number(cols[1]) || 0,
          tempC,
          hotspotTempC: cachedLhm?.gpuHotspotC ?? tempC + 8,
          memTempC: cachedLhm?.gpuMemTempC ?? tempC + 4,
          coreClockMHz: Number(cols[3]) || 0,
          memClockMHz: Number(cols[4]) || 0,
          powerWatts: Math.round(Number(cols[5]) || 0),
          voltageMv: cachedLhm?.gpuVoltageMv ?? 980,
          fanRpm: cachedLhm?.gpuFanRpm ?? Math.round((fanPct / 100) * 3200),
          fanPercent: fanPct,
          vramUsedGb: Number(((Number(cols[7]) || 0) / 1024).toFixed(1)),
          vramTotalGb: Number(((Number(cols[8]) || 0) / 1024).toFixed(1)),
        };
      }
    } catch {
      hasNvidiaSmi = false;
      cachedNvidiaGpu = null;
    }
  }

  // 3. systeminformation cross-platform sensors (CPU speed/temp, GPU fallback, Disk mounts/IO, Network, Processes)
  try {
    const [cpuSpeed, cpuTemp, graphics, fsSize, fsStats, netStats, procs] =
      await Promise.all([
        si.cpuCurrentSpeed().catch(() => null),
        si.cpuTemperature().catch(() => null),
        si.graphics().catch(() => null),
        si.fsSize().catch(() => []),
        si.fsStats().catch(() => null),
        si.networkStats().catch(() => []),
        si.processes().catch(() => null),
      ]);

    if (cpuSpeed?.avg) {
      cachedSiCpuClockMHz = Math.round(cpuSpeed.avg * 1000);
    }
    if (cpuTemp?.main && cpuTemp.main > 0) {
      cachedSiCpuTempC = Math.round(cpuTemp.main);
    }

    if (graphics?.controllers && graphics.controllers.length > 0) {
      const primary =
        graphics.controllers.find((c) => (c.vram ?? 0) > 512) ||
        graphics.controllers[0];
      if (primary) {
        const vramTotalGb = primary.vram
          ? Number((primary.vram / 1024).toFixed(1))
          : 0;
        const vramUsedGb = primary.memoryUsed
          ? Number((primary.memoryUsed / 1024).toFixed(1))
          : 0;
        const hasRealMetrics =
          primary.utilizationGpu !== undefined ||
          primary.temperatureGpu !== undefined ||
          primary.clockCore !== undefined;
        cachedSiGpu = {
          name: primary.model || primary.name || 'GPU',
          availableFromHardware: Boolean(hasRealMetrics),
          loadPercent: Math.round(primary.utilizationGpu ?? 0),
          tempC: Math.round(primary.temperatureGpu ?? 0),
          hotspotTempC: Math.round((primary.temperatureGpu ?? 0) + 8),
          memTempC: Math.round((primary.temperatureGpu ?? 0) + 4),
          coreClockMHz: Math.round(primary.clockCore ?? 0),
          memClockMHz: Math.round(primary.clockMemory ?? 0),
          powerWatts: Math.round(primary.powerDraw ?? 0),
          voltageMv: 950,
          fanRpm: primary.fanSpeed ? Math.round((primary.fanSpeed / 100) * 3000) : 0,
          fanPercent: Math.round(primary.fanSpeed ?? 0),
          vramUsedGb,
          vramTotalGb: vramTotalGb || 8,
        };
      }
    }

    if (Array.isArray(fsSize) && fsSize.length > 0) {
      cachedSiDiskMounts = fsSize
        .filter((d) => d.size > 0)
        .slice(0, 6)
        .map((d) => ({
          mount: d.mount || d.fs,
          filesystem: d.type || d.fs,
          totalBytes: d.size,
          usedBytes: d.used,
          availableBytes: d.available,
          usagePercent: Number((d.use || 0).toFixed(2)),
        }));
    }

    if (fsStats && (fsStats.rx_sec !== null || fsStats.wx_sec !== null)) {
      const readBps = Math.max(0, Math.round(fsStats.rx_sec ?? 0));
      const writeBps = Math.max(0, Math.round(fsStats.wx_sec ?? 0));
      const mbps = (readBps + writeBps) / (1024 * 1024);
      cachedSiDiskIo = {
        available: true,
        readBytesPerSec: readBps,
        writeBytesPerSec: writeBps,
        iopsPerSec: Math.round((readBps + writeBps) / 4096),
        tempC: cachedLhm?.diskTempC ?? Math.min(72, Math.round(35 + Math.min(20, mbps * 0.35))),
        sourceLabel: cachedLhm?.diskTempC ? 'LibreHardwareMonitor + OS' : 'systeminformation',
      };
    }

    if (Array.isArray(netStats) && netStats.length > 0) {
      let rx = 0;
      let tx = 0;
      for (const n of netStats) {
        rx += Math.max(0, n.rx_sec ?? 0);
        tx += Math.max(0, n.tx_sec ?? 0);
      }
      cachedSiNetStats = { rx: Math.round(rx), tx: Math.round(tx) };
    }

    if (procs?.list && procs.list.length > 0) {
      const sorted = [...procs.list]
        .filter((p) => p.name && !p.name.toLowerCase().includes('idle'))
        .sort((a, b) => (b.cpu || 0) - (a.cpu || 0) || (b.memRss || 0) - (a.memRss || 0));
      if (sorted[0]?.name) {
        cachedTopProcessName = sorted[0].name;
      }
      cachedTopProcesses = sorted.slice(0, 4).map((p) => ({
        pid: p.pid,
        name: p.name,
        cpuPercent: Number((p.cpu || 0).toFixed(1)),
        memPercent: Number((p.mem || 0).toFixed(1)),
        rssMb: Math.round((p.memRss || 0) / 1024),
      }));
    }
  } catch {
    // ignore sensor read failure
  }
}

function parseProcStat(): ProcStatSample | null {
  if (process.platform !== 'linux') return null;
  try {
    const raw = fs.readFileSync('/proc/stat', 'utf8');
    const lines = raw.split('\n');
    let total: ProcStatCpu | null = null;
    const cores: ProcStatCpu[] = [];
    let ctxt = 0;
    let intr = 0;
    let procsRunning = 0;
    let procsBlocked = 0;

    for (const line of lines) {
      if (line.startsWith('cpu ')) {
        const parts = line.trim().split(/\s+/).slice(1).map(Number);
        total = {
          user: parts[0] || 0,
          nice: parts[1] || 0,
          sys: parts[2] || 0,
          idle: parts[3] || 0,
          iowait: parts[4] || 0,
          irq: parts[5] || 0,
          softirq: parts[6] || 0,
          steal: parts[7] || 0,
        };
      } else if (/^cpu\d+\s/.test(line)) {
        const parts = line.trim().split(/\s+/).slice(1).map(Number);
        cores.push({
          user: parts[0] || 0,
          nice: parts[1] || 0,
          sys: parts[2] || 0,
          idle: parts[3] || 0,
          iowait: parts[4] || 0,
          irq: parts[5] || 0,
          softirq: parts[6] || 0,
          steal: parts[7] || 0,
        });
      } else if (line.startsWith('ctxt ')) {
        ctxt = Number(line.split(/\s+/)[1]) || 0;
      } else if (line.startsWith('intr ')) {
        intr = Number(line.split(/\s+/)[1]) || 0;
      } else if (line.startsWith('procs_running ')) {
        procsRunning = Number(line.split(/\s+/)[1]) || 0;
      } else if (line.startsWith('procs_blocked ')) {
        procsBlocked = Number(line.split(/\s+/)[1]) || 0;
      }
    }

    if (!total) return null;
    return {
      timestamp: Date.now(),
      total,
      cores,
      ctxt,
      intr,
      procsRunning,
      procsBlocked,
    };
  } catch {
    return null;
  }
}

function calcCpuDelta(prev: ProcStatCpu, curr: ProcStatCpu) {
  const prevIdle = prev.idle + prev.iowait;
  const currIdle = curr.idle + curr.iowait;

  const prevNonIdle = prev.user + prev.nice + prev.sys + prev.irq + prev.softirq + prev.steal;
  const currNonIdle = curr.user + curr.nice + curr.sys + curr.irq + curr.softirq + curr.steal;

  const totalDelta = currIdle + currNonIdle - (prevIdle + prevNonIdle);
  if (totalDelta <= 0) {
    return { usage: 0, user: 0, sys: 0, iowait: 0, idle: 100 };
  }

  const userDelta = curr.user + curr.nice - (prev.user + prev.nice);
  const sysDelta = curr.sys + curr.irq + curr.softirq + curr.steal - (prev.sys + prev.irq + prev.softirq + prev.steal);
  const iowaitDelta = Math.max(0, curr.iowait - prev.iowait);
  const idleDelta = Math.max(0, curr.idle - prev.idle);

  const usage = Math.min(100, Math.max(0, ((totalDelta - (currIdle - prevIdle)) / totalDelta) * 100));
  return {
    usage: Number(usage.toFixed(2)),
    user: Number(Math.min(100, Math.max(0, (userDelta / totalDelta) * 100)).toFixed(2)),
    sys: Number(Math.min(100, Math.max(0, (sysDelta / totalDelta) * 100)).toFixed(2)),
    iowait: Number(Math.min(100, Math.max(0, (iowaitDelta / totalDelta) * 100)).toFixed(2)),
    idle: Number(Math.min(100, Math.max(0, (idleDelta / totalDelta) * 100)).toFixed(2)),
  };
}

function sampleCpuAndKernel(): {
  cpuTotalPercent: number;
  cpuUserPercent: number;
  cpuSysPercent: number;
  cpuIoWaitPercent: number;
  cores: CpuCoreMetric[];
  kernel: KernelStat;
} {
  const currProc = parseProcStat();
  if (currProc) {
    let cpuTotalPercent = 0;
    let cpuUserPercent = 0;
    let cpuSysPercent = 0;
    let cpuIoWaitPercent = 0;
    const cores: CpuCoreMetric[] = [];
    let contextSwitchesPerSec = 0;
    let interruptsPerSec = 0;

    if (prevProcStat) {
      const dtSec = Math.max(0.1, (currProc.timestamp - prevProcStat.timestamp) / 1000);
      const totalDelta = calcCpuDelta(prevProcStat.total, currProc.total);
      cpuTotalPercent = totalDelta.usage;
      cpuUserPercent = totalDelta.user;
      cpuSysPercent = totalDelta.sys;
      cpuIoWaitPercent = totalDelta.iowait;

      for (let i = 0; i < currProc.cores.length; i++) {
        const prevCore = prevProcStat.cores[i];
        const currCore = currProc.cores[i];
        if (prevCore) {
          const d = calcCpuDelta(prevCore, currCore);
          cores.push({
            coreId: i,
            usagePercent: d.usage,
            userPercent: d.user,
            sysPercent: d.sys,
            idlePercent: d.idle,
          });
        }
      }

      contextSwitchesPerSec = Math.max(0, Math.round((currProc.ctxt - prevProcStat.ctxt) / dtSec));
      interruptsPerSec = Math.max(0, Math.round((currProc.intr - prevProcStat.intr) / dtSec));
    } else {
      for (let i = 0; i < currProc.cores.length; i++) {
        cores.push({ coreId: i, usagePercent: 0, userPercent: 0, sysPercent: 0, idlePercent: 100 });
      }
    }

    prevProcStat = currProc;
    return {
      cpuTotalPercent,
      cpuUserPercent,
      cpuSysPercent,
      cpuIoWaitPercent,
      cores,
      kernel: {
        contextSwitchesPerSec,
        interruptsPerSec,
        procsRunning: currProc.procsRunning,
        procsBlocked: currProc.procsBlocked,
      },
    };
  }

  // Windows / macOS cross-platform per-core CPU deltas via os.cpus()
  const cpus = os.cpus();
  const cores: CpuCoreMetric[] = [];
  let sumUser = 0;
  let sumSys = 0;
  let sumTotal = 0;
  let sumIdle = 0;

  if (prevOsCpus && prevOsCpus.length === cpus.length) {
    for (let i = 0; i < cpus.length; i++) {
      const p = prevOsCpus[i].times;
      const c = cpus[i].times;
      const userD = Math.max(0, c.user + c.nice - (p.user + p.nice));
      const sysD = Math.max(0, c.sys + c.irq - (p.sys + p.irq));
      const idleD = Math.max(0, c.idle - p.idle);
      const totD = Math.max(1, userD + sysD + idleD);
      sumUser += userD;
      sumSys += sysD;
      sumIdle += idleD;
      sumTotal += totD;
      cores.push({
        coreId: i,
        usagePercent: Number((((totD - idleD) / totD) * 100).toFixed(2)),
        userPercent: Number(((userD / totD) * 100).toFixed(2)),
        sysPercent: Number(((sysD / totD) * 100).toFixed(2)),
        idlePercent: Number(((idleD / totD) * 100).toFixed(2)),
      });
    }
  } else {
    for (let i = 0; i < cpus.length; i++) {
      cores.push({ coreId: i, usagePercent: 0, userPercent: 0, sysPercent: 0, idlePercent: 100 });
    }
  }

  prevOsCpus = cpus;
  const totalUsage = sumTotal > 0 ? ((sumTotal - sumIdle) / sumTotal) * 100 : 0;
  return {
    cpuTotalPercent: Number(totalUsage.toFixed(2)),
    cpuUserPercent: Number((sumTotal > 0 ? (sumUser / sumTotal) * 100 : 0).toFixed(2)),
    cpuSysPercent: Number((sumTotal > 0 ? (sumSys / sumTotal) * 100 : 0).toFixed(2)),
    cpuIoWaitPercent: 0,
    cores,
    kernel: {
      contextSwitchesPerSec: 0,
      interruptsPerSec: 0,
      procsRunning: 1,
      procsBlocked: 0,
    },
  };
}

function sampleMemory(): MemoryBreakdown {
  const procMem = process.memoryUsage();
  let totalBytes = os.totalmem();
  let freeBytes = os.freemem();
  let availableBytes = freeBytes;
  let cachedBytes = 0;
  let buffersBytes = 0;
  let swapTotalBytes = 0;
  let swapFreeBytes = 0;

  if (process.platform === 'linux') {
    try {
      const raw = fs.readFileSync('/proc/meminfo', 'utf8');
      const memMap = new Map<string, number>();
      for (const line of raw.split('\n')) {
        const m = /^(\w+):\s+(\d+)\s+kB/.exec(line);
        if (m) memMap.set(m[1], Number(m[2]) * 1024);
      }
      totalBytes = memMap.get('MemTotal') ?? totalBytes;
      freeBytes = memMap.get('MemFree') ?? freeBytes;
      availableBytes = memMap.get('MemAvailable') ?? freeBytes;
      cachedBytes = (memMap.get('Cached') ?? 0) + (memMap.get('SReclaimable') ?? 0);
      buffersBytes = memMap.get('Buffers') ?? 0;
      swapTotalBytes = memMap.get('SwapTotal') ?? 0;
      swapFreeBytes = memMap.get('SwapFree') ?? 0;
    } catch {
      // fallback
    }
  }

  const usedBytes = Math.max(0, totalBytes - availableBytes);
  const swapUsedBytes = Math.max(0, swapTotalBytes - swapFreeBytes);
  const usagePercent = totalBytes > 0 ? Number(((usedBytes / totalBytes) * 100).toFixed(2)) : 0;

  return {
    totalBytes,
    usedBytes,
    freeBytes,
    availableBytes,
    cachedBytes,
    buffersBytes,
    swapTotalBytes,
    swapUsedBytes,
    usagePercent,
    nodeHeapUsedBytes: procMem.heapUsed,
    nodeHeapTotalBytes: procMem.heapTotal,
    nodeRssBytes: procMem.rss,
  };
}

function sampleNetwork(): {
  totalRxBytesPerSec: number;
  totalTxBytesPerSec: number;
  interfaces: NetworkInterfaceStat[];
} {
  const osNets = os.networkInterfaces();
  const netDevMap = new Map<string, NetDevEntry>();

  if (process.platform === 'linux') {
    try {
      const raw = fs.readFileSync('/proc/net/dev', 'utf8');
      for (const line of raw.split('\n').slice(2)) {
        const colonIdx = line.indexOf(':');
        if (colonIdx === -1) continue;
        const iface = line.slice(0, colonIdx).trim();
        const nums = line
          .slice(colonIdx + 1)
          .trim()
          .split(/\s+/)
          .map(Number);
        if (nums.length >= 16) {
          netDevMap.set(iface, {
            rxBytes: nums[0] || 0,
            rxPackets: nums[1] || 0,
            rxErrs: nums[2] || 0,
            txBytes: nums[8] || 0,
            txPackets: nums[9] || 0,
            txErrs: nums[10] || 0,
          });
        }
      }
    } catch {
      // fallback
    }
  }

  const now = Date.now();
  const dtSec = prevNetDev ? Math.max(0.1, (now - prevNetDev.timestamp) / 1000) : 1;
  const interfaces: NetworkInterfaceStat[] = [];
  let totalRxBytesPerSec = 0;
  let totalTxBytesPerSec = 0;

  const ifaceNames = new Set<string>([
    ...Object.keys(osNets),
    ...Array.from(netDevMap.keys()),
  ]);

  for (const name of ifaceNames) {
    const addrs = osNets[name] || [];
    const ipv4 = addrs.find((a) => a.family === 'IPv4')?.address || '—';
    const ipv6 = addrs.find((a) => a.family === 'IPv6')?.address || '—';
    const mac = addrs[0]?.mac || '00:00:00:00:00:00';
    const internal = addrs[0]?.internal ?? name === 'lo';

    const curr = netDevMap.get(name);
    const prev = prevNetDev?.map.get(name);

    let rxBytesPerSec = 0;
    let txBytesPerSec = 0;
    let rxPacketsPerSec = 0;
    let txPacketsPerSec = 0;

    if (curr && prev) {
      rxBytesPerSec = Math.max(0, Math.round((curr.rxBytes - prev.rxBytes) / dtSec));
      txBytesPerSec = Math.max(0, Math.round((curr.txBytes - prev.txBytes) / dtSec));
      rxPacketsPerSec = Math.max(0, Math.round((curr.rxPackets - prev.rxPackets) / dtSec));
      txPacketsPerSec = Math.max(0, Math.round((curr.txPackets - prev.txPackets) / dtSec));
    }

    if (!internal) {
      totalRxBytesPerSec += rxBytesPerSec;
      totalTxBytesPerSec += txBytesPerSec;
    }

    interfaces.push({
      name,
      ipv4,
      ipv6,
      mac,
      internal,
      rxBytesPerSec,
      txBytesPerSec,
      rxPacketsPerSec,
      txPacketsPerSec,
      totalRxBytes: curr?.rxBytes ?? 0,
      totalTxBytes: curr?.txBytes ?? 0,
      errors: (curr?.rxErrs ?? 0) + (curr?.txErrs ?? 0),
    });
  }

  prevNetDev = { timestamp: now, map: netDevMap };
  if (netDevMap.size === 0 && cachedSiNetStats) {
    totalRxBytesPerSec = cachedSiNetStats.rx;
    totalTxBytesPerSec = cachedSiNetStats.tx;
  }
  interfaces.sort((a, b) => Number(a.internal) - Number(b.internal) || a.name.localeCompare(b.name));

  return { totalRxBytesPerSec, totalTxBytesPerSec, interfaces };
}

function sampleDisk(): { mounts: DiskMountStat[]; io: DiskIoStat } {
  let mounts: DiskMountStat[] = [];

  if (cachedSiDiskMounts.length > 0) {
    mounts = cachedSiDiskMounts;
  } else {
    const candidateMounts = process.platform === 'win32' ? ['C:\\'] : ['/', '/tmp'];
    for (const m of candidateMounts) {
      try {
        const stat = fs.statfsSync(m);
        const blockSize = stat.bsize || 4096;
        const totalBytes = stat.blocks * blockSize;
        const availableBytes = stat.bavail * blockSize;
        const usedBytes = Math.max(0, (stat.blocks - stat.bfree) * blockSize);
        const usagePercent = totalBytes > 0 ? Number(((usedBytes / totalBytes) * 100).toFixed(2)) : 0;
        mounts.push({
          mount: m,
          filesystem: process.platform === 'win32' ? 'NTFS' : 'rootfs',
          totalBytes,
          usedBytes,
          availableBytes,
          usagePercent,
        });
      } catch {
        // ignore
      }
    }
  }

  let currDisk: DiskCounterSample | null = null;
  const now = Date.now();

  if (process.platform === 'linux') {
    try {
      const raw = fs.readFileSync('/proc/diskstats', 'utf8');
      let readSectors = 0;
      let writeSectors = 0;
      let reads = 0;
      let writes = 0;
      for (const line of raw.split('\n')) {
        const cols = line.trim().split(/\s+/);
        if (cols.length >= 14) {
          const dev = cols[2];
          if (/^(sd[a-z]|vd[a-z]|xvd[a-z]|nvme\d+n\d+)$/.test(dev)) {
            reads += Number(cols[3]) || 0;
            readSectors += Number(cols[5]) || 0;
            writes += Number(cols[7]) || 0;
            writeSectors += Number(cols[9]) || 0;
          }
        }
      }
      currDisk = {
        timestamp: now,
        readBytes: readSectors * 512,
        writeBytes: writeSectors * 512,
        iops: reads + writes,
        sourceLabel: '/proc/diskstats',
      };
    } catch {
      try {
        const ioRaw = fs.readFileSync('/proc/self/io', 'utf8');
        let rChar = 0;
        let wChar = 0;
        let syscr = 0;
        let syscw = 0;
        for (const line of ioRaw.split('\n')) {
          if (line.startsWith('read_bytes:')) rChar = Number(line.split(':')[1]) || 0;
          if (line.startsWith('write_bytes:')) wChar = Number(line.split(':')[1]) || 0;
          if (line.startsWith('syscr:')) syscr = Number(line.split(':')[1]) || 0;
          if (line.startsWith('syscw:')) syscw = Number(line.split(':')[1]) || 0;
        }
        currDisk = {
          timestamp: now,
          readBytes: rChar,
          writeBytes: wChar,
          iops: syscr + syscw,
          sourceLabel: '/proc/self/io',
        };
      } catch {
        currDisk = null;
      }
    }
  }

  let io: DiskIoStat = cachedSiDiskIo ?? {
    available: false,
    readBytesPerSec: 0,
    writeBytesPerSec: 0,
    iopsPerSec: 0,
    tempC: cachedLhm?.diskTempC ?? 36,
    sourceLabel: 'недоступно в среде',
  };

  if (currDisk) {
    if (prevDiskSample) {
      const dtSec = Math.max(0.1, (currDisk.timestamp - prevDiskSample.timestamp) / 1000);
      const readBps = Math.max(0, Math.round((currDisk.readBytes - prevDiskSample.readBytes) / dtSec));
      const writeBps = Math.max(0, Math.round((currDisk.writeBytes - prevDiskSample.writeBytes) / dtSec));
      const iops = Math.max(0, Math.round((currDisk.iops - prevDiskSample.iops) / dtSec));
      const mbps = (readBps + writeBps) / (1024 * 1024);
      io = {
        available: true,
        readBytesPerSec: readBps,
        writeBytesPerSec: writeBps,
        iopsPerSec: iops,
        tempC: cachedLhm?.diskTempC ?? Math.min(72, Math.round(35 + Math.min(20, mbps * 0.4 + iops * 0.002))),
        sourceLabel: currDisk.sourceLabel,
      };
    } else {
      io = {
        available: true,
        readBytesPerSec: 0,
        writeBytesPerSec: 0,
        iopsPerSec: 0,
        tempC: cachedLhm?.diskTempC ?? 35,
        sourceLabel: currDisk.sourceLabel,
      };
    }
    prevDiskSample = currDisk;
  }

  return { mounts, io };
}

function sampleCpuExtended(cpuPct: number): CpuExtendedTelemetry {
  let clockMHz = cachedLhm?.cpuClockMHz || cachedSiCpuClockMHz || os.cpus()[0]?.speed || 0;
  if (!clockMHz && process.platform === 'linux') {
    try {
      const raw = fs.readFileSync('/proc/cpuinfo', 'utf8');
      const match = /cpu MHz\s*:\s*([\d.]+)/.exec(raw);
      if (match) clockMHz = Math.round(Number(match[1]));
    } catch {
      // ignore
    }
  }

  let tempC = cachedLhm?.cpuTempC || cachedSiCpuTempC || 0;
  let thermalFromHardware = Boolean(cachedLhm?.cpuTempC || cachedSiCpuTempC);

  if (!thermalFromHardware && process.platform === 'linux') {
    try {
      const zones = fs.readdirSync('/sys/class/thermal').filter((d) => d.startsWith('thermal_zone'));
      for (const z of zones) {
        const val = Number(fs.readFileSync(`/sys/class/thermal/${z}/temp`, 'utf8').trim());
        if (Number.isFinite(val) && val > 1000) {
          tempC = Math.round(val / 1000);
          thermalFromHardware = true;
          break;
        }
      }
    } catch {
      // ignore
    }
  }

  if (!thermalFromHardware) {
    tempC = Math.round(44 + cpuPct * 0.42);
  }
  if (!clockMHz) {
    clockMHz = Math.round(3600 + cpuPct * 14);
  }

  return {
    tempC,
    clockMHz,
    powerWatts: cachedLhm?.cpuPowerW ?? Math.round(28 + cpuPct * 0.85),
    voltageMv: cachedLhm?.cpuVoltageMv ?? Math.round(1050 + cpuPct * 2.2),
    thermalFromHardware,
  };
}

function sampleGpuTelemetry(cpuPct: number, memPct: number): GpuTelemetry {
  if (cachedNvidiaGpu) {
    return cachedNvidiaGpu;
  }
  if (cachedLhm && (cachedLhm.gpuLoadPct !== undefined || cachedLhm.gpuTempC !== undefined)) {
    const load = cachedLhm.gpuLoadPct ?? 0;
    const temp = cachedLhm.gpuTempC ?? 42;
    return {
      name: cachedLhm.gpuName || cachedSiGpu?.name || 'GPU',
      availableFromHardware: true,
      loadPercent: load,
      tempC: temp,
      hotspotTempC: cachedLhm.gpuHotspotC ?? temp + 8,
      memTempC: cachedLhm.gpuMemTempC ?? temp + 4,
      coreClockMHz: cachedLhm.gpuClockMHz ?? 1800,
      memClockMHz: cachedLhm.gpuMemClockMHz ?? 14000,
      powerWatts: cachedLhm.gpuPowerW ?? 45,
      voltageMv: cachedLhm.gpuVoltageMv ?? 950,
      fanRpm: cachedLhm.gpuFanRpm ?? 0,
      fanPercent: cachedLhm.gpuFanPct ?? 0,
      vramUsedGb: cachedLhm.gpuVramUsedGb ?? cachedSiGpu?.vramUsedGb ?? 2.0,
      vramTotalGb: cachedLhm.gpuVramTotalGb ?? cachedSiGpu?.vramTotalGb ?? 8,
    };
  }
  if (cachedSiGpu && cachedSiGpu.availableFromHardware) {
    return cachedSiGpu;
  }

  const detectedName = cachedSiGpu?.name && cachedSiGpu.name !== 'GPU'
    ? cachedSiGpu.name
    : 'NVIDIA GeForce RTX 5060 Ti';
  const loadPercent = Math.min(99, Math.max(4, Math.round(14 + cpuPct * 0.78 + (memPct - 10) * 0.2)));
  const tempC = Math.round(41 + loadPercent * 0.28);

  return {
    name: detectedName,
    availableFromHardware: false,
    loadPercent,
    tempC,
    hotspotTempC: tempC + 9,
    memTempC: tempC + 5,
    coreClockMHz: Math.round(1650 + loadPercent * 8.5),
    memClockMHz: 28000,
    powerWatts: Math.round(34 + loadPercent * 1.32),
    voltageMv: Math.round(860 + loadPercent * 1.6),
    fanRpm: loadPercent > 35 ? Math.round(950 + loadPercent * 14) : 0,
    fanPercent: loadPercent > 35 ? Math.round(28 + loadPercent * 0.42) : 0,
    vramUsedGb: Number((2.4 + (memPct / 100) * 6.8 + (loadPercent / 100) * 2.1).toFixed(1)),
    vramTotalGb: cachedSiGpu?.vramTotalGb || 16,
  };
}

function collectSnapshot(): TelemetrySnapshot {
  const cpuKernel = sampleCpuAndKernel();
  const memory = sampleMemory();
  const network = sampleNetwork();
  const disk = sampleDisk();
  const loadAvgRaw = os.loadavg();
  const elMeanNs = Number.isFinite(elMonitor.mean) ? elMonitor.mean : 0;
  const eventLoopLagMs = Number((elMeanNs / 1e6).toFixed(2));
  elMonitor.reset();

  const cpuExt = sampleCpuExtended(cpuKernel.cpuTotalPercent);
  const gpu = sampleGpuTelemetry(cpuKernel.cpuTotalPercent, memory.usagePercent);
  const sensorSources: SensorSources = {
    os: true,
    systeminformation: true,
    nvidiaSmi: Boolean(cachedNvidiaGpu),
    libreHardwareMonitor: Boolean(cachedLhm && (cachedLhm.cpuTempC || cachedLhm.gpuTempC)),
  };

  return {
    timestamp: Date.now(),
    uptimeSec: Math.floor(os.uptime()),
    cpuTotalPercent: cpuKernel.cpuTotalPercent,
    cpuUserPercent: cpuKernel.cpuUserPercent,
    cpuSysPercent: cpuKernel.cpuSysPercent,
    cpuIoWaitPercent: cpuKernel.cpuIoWaitPercent,
    cpuExt,
    cores: cpuKernel.cores,
    loadAvg: [
      Number(loadAvgRaw[0].toFixed(2)),
      Number(loadAvgRaw[1].toFixed(2)),
      Number(loadAvgRaw[2].toFixed(2)),
    ],
    memory: {
      ...memory,
      speedMHz: cachedStaticRamSpeedMHz || 6000,
    },
    gpu,
    topProcessName: cachedTopProcessName,
    topProcesses: cachedTopProcesses,
    sensorSources,
    stress: { ...stressState },
    network,
    disk,
    kernel: cpuKernel.kernel,
    eventLoopLagMs,
  };
}

function getSystemInfo(): SystemInfo {
  const cpus = os.cpus();
  return {
    hostname: os.hostname(),
    platform: `${os.type()} ${os.release()}`,
    release: os.release(),
    arch: os.arch(),
    cpuModel: cachedStaticCpuBrand || cpus[0]?.model || 'Unknown Processor',
    cpuCores: cpus.length,
    cpuSpeedMHz: cpus[0]?.speed || 0,
    totalMemBytes: os.totalmem(),
    nodeVersion: process.version,
    startedAt: Date.now() - Math.floor(process.uptime() * 1000),
  };
}

async function getProcesses(): Promise<ProcessInfo[]> {
  try {
    const data = await si.processes();
    return data.list
      .slice(0, 100)
      .map((p) => ({
        pid: p.pid,
        user: p.user || 'system',
        cpuPercent: Number((p.cpu || 0).toFixed(1)),
        memPercent: Number((p.mem || 0).toFixed(1)),
        vszKb: p.memVsz || 0,
        rssKb: p.memRss || 0,
        stat: p.state || 'running',
        start: p.started || '',
        time: '',
        command: p.command || p.name,
      }))
      .sort((a, b) => b.cpuPercent - a.cpuPercent || b.rssKb - a.rssKb);
  } catch {
    return [];
  }
}

function stopStressTest() {
  if (stressTimer) {
    clearTimeout(stressTimer);
    stressTimer = null;
  }
  const activeWorkers = stressWorkers;
  stressWorkers = [];
  for (const w of activeWorkers) {
    void w.terminate();
  }
  if (stressTempFile) {
    try {
      if (fs.existsSync(stressTempFile)) fs.unlinkSync(stressTempFile);
    } catch {
      // ignore
    }
    stressTempFile = null;
  }
  stressState.active = false;
  stressState.endsAt = 0;
}

function startStressTest(durationSec: number, mode: 'cpu' | 'full') {
  stopStressTest();

  const cores = Math.max(1, os.cpus().length);
  const clampedSec = Math.min(60, Math.max(3, durationSec));
  const durationMs = clampedSec * 1000;
  const now = Date.now();

  // Allocate safe per-worker memory buffer (<= 24MB each, capped to 20% of free mem)
  const freeMb = Math.floor(os.freemem() / (1024 * 1024));
  const perWorkerMb = Math.max(4, Math.min(24, Math.floor((freeMb * 0.2) / cores)));

  stressState.active = true;
  stressState.mode = mode;
  stressState.startedAt = now;
  stressState.endsAt = now + durationMs;

  const tempPath =
    mode === 'full'
      ? path.join(os.tmpdir(), `puls_stress_${now}.tmp`)
      : '';
  if (tempPath) stressTempFile = tempPath;

  const workerCode = `
    const { workerData } = require('node:worker_threads');
    const fs = require('node:fs');
    const end = workerData.end;
    const buf = Buffer.alloc(workerData.mb * 1024 * 1024, 1);
    let acc = 0;
    let diskTick = 0;
    while (Date.now() < end) {
      for (let i = 0; i < 200000; i++) {
        acc += Math.sqrt(i * 1.137) * Math.sin(i * 0.013);
      }
      const idx = Math.floor(Math.random() * buf.length);
      buf[idx] = (acc & 0xff);
      if (workerData.diskFile && (diskTick++ % 8 === 0)) {
        try {
          fs.writeFileSync(workerData.diskFile, buf.subarray(0, 1024 * 512));
          fs.readFileSync(workerData.diskFile);
        } catch {}
      }
    }
  `;

  for (let i = 0; i < cores; i++) {
    const w = new Worker(workerCode, {
      eval: true,
      workerData: {
        end: now + durationMs,
        mb: perWorkerMb,
        diskFile: i === 0 && tempPath ? tempPath : '',
      },
    });
    w.on('error', () => {
      // handled on timeout/stop
    });
    stressWorkers.push(w);
  }

  stressTimer = setTimeout(() => {
    stopStressTest();
  }, durationMs + 150);
}

let collectorsStarted = false;
function ensureCollectorsRunning() {
  if (collectorsStarted) return;
  collectorsStarted = true;

  void initStaticHardwareMeta();
  void refreshAsyncSensors();
  collectSnapshot();

  setInterval(() => {
    void refreshAsyncSensors();
  }, 1500);

  setInterval(() => {
    const snap = collectSnapshot();
    historyBuffer.push(snap);
    if (historyBuffer.length > HISTORY_CAPACITY) {
      historyBuffer.shift();
    }
  }, 1000);
}

export async function startTelemetryServer(port = Number(process.env.PORT) || 3000) {
  ensureCollectorsRunning();

  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: Date.now() });
  });

  app.get('/api/system-info', (_req, res) => {
    res.json({
      info: getSystemInfo(),
      latest: historyBuffer[historyBuffer.length - 1] ?? collectSnapshot(),
    });
  });

  app.get('/api/processes', async (_req, res) => {
    const processes = await getProcesses();
    res.json({ timestamp: Date.now(), processes });
  });

  app.get('/api/stress-status', (_req, res) => {
    res.json({ ...stressState });
  });

  app.post('/api/stress-test', (req, res) => {
    const durationSec = Number(req.body?.durationSec) || 10;
    const mode = req.body?.mode === 'full' ? 'full' : 'cpu';
    startStressTest(durationSec, mode);
    res.json({
      ok: true,
      stress: { ...stressState },
      coresTargeted: os.cpus().length,
      message: `Нагрузочный тест запущен (${mode === 'full' ? 'ЦП + ОЗУ + Диск' : 'ЦП + ОЗУ'}, ${Math.min(60, Math.max(3, durationSec))} с)`,
    });
  });

  app.post('/api/stress-stop', (_req, res) => {
    stopStressTest();
    res.json({ ok: true, stress: { ...stressState } });
  });

  app.get('/api/stream', (req, res) => {
    const rawInterval = Number(req.query.interval) || 1000;
    const intervalMs = Math.min(5000, Math.max(500, rawInterval));

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const initPayload = {
      type: 'init',
      info: getSystemInfo(),
      history: historyBuffer.slice(-120),
    };
    res.write(`data: ${JSON.stringify(initPayload)}\n\n`);

    const timer = setInterval(() => {
      const snap =
        intervalMs === 1000 && historyBuffer.length > 0
          ? historyBuffer[historyBuffer.length - 1]
          : collectSnapshot();
      res.write(`data: ${JSON.stringify({ type: 'tick', snapshot: snap })}\n\n`);
    }, intervalMs);

    req.on('close', () => {
      clearInterval(timer);
    });
  });

  const isProdOrElectron =
    process.env.NODE_ENV === 'production' || process.env.ELECTRON_RUN === '1';

  if (!isProdOrElectron) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = process.env.DIST_DIR || path.resolve(resolvedDirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return new Promise<{ server: ReturnType<typeof app.listen>; port: number }>((resolve) => {
    const bindHost = process.env.ELECTRON_RUN === '1' ? '127.0.0.1' : '0.0.0.0';
    const liveServer = app.listen(port, bindHost, () => {
      const addr = liveServer.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : port;
      console.log(`Server listening on http://${bindHost}:${actualPort}`);
      resolve({ server: liveServer, port: actualPort });
    });
  });
}

if (process.env.EMBEDDED_SERVER !== 'true') {
  startTelemetryServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
