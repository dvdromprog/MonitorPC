import type { OverlayConfig } from '../types/overlayConfig.ts';
import type {
  StutterCauseCategory,
  StutterEvent,
  TelemetrySnapshot,
} from '../types/telemetry.ts';

export function analyzeStutterRootCause(params: {
  timestamp: number;
  frameMs: number;
  baselineMs: number;
  curr: TelemetrySnapshot | null;
  prev: TelemetrySnapshot | null;
  config: OverlayConfig;
}): StutterEvent {
  const { timestamp, frameMs, baselineMs, curr, prev, config } = params;

  const severity: StutterEvent['severity'] =
    frameMs >= 75 || frameMs >= baselineMs * 4
      ? 'critical'
      : frameMs >= 42 || frameMs >= baselineMs * 2.6
        ? 'major'
        : 'minor';

  if (!curr) {
    return {
      id: `${timestamp}-${Math.round(frameMs)}`,
      timestamp,
      frameMs,
      baselineMs,
      severity,
      causeCategory: 'render',
      causeTitle: 'Микрофриз потока рендера',
      explanation: `Время кадра подскочило до ${frameMs.toFixed(1)} мс (при норме ${baselineMs.toFixed(1)} мс) до накопления телеметрии ОС.`,
      confidence: 'Средняя',
      culpritProcess: null,
      metricsAtStutter: {
        cpuPercent: 0,
        maxCorePercent: 0,
        cpuTempC: 0,
        cpuClockMHz: 0,
        gpuPercent: 0,
        gpuTempC: 0,
        vramPercent: 0,
        ramPercent: 0,
        diskMbps: 0,
        diskTempC: 0,
        eventLoopLagMs: 0,
      },
    };
  }

  const maxCorePercent =
    curr.cores.length > 0
      ? Math.max(...curr.cores.map((c) => c.usagePercent))
      : curr.cpuTotalPercent;
  const diskMbps = Number(
    ((curr.disk.io.readBytesPerSec + curr.disk.io.writeBytesPerSec) / (1024 * 1024)).toFixed(1)
  );
  const prevDiskMbps = prev
    ? (prev.disk.io.readBytesPerSec + prev.disk.io.writeBytesPerSec) / (1024 * 1024)
    : diskMbps;
  const vramPercent =
    curr.gpu.vramTotalGb > 0
      ? Number(((curr.gpu.vramUsedGb / curr.gpu.vramTotalGb) * 100).toFixed(1))
      : 0;

  const topProc = curr.topProcesses?.[0] ?? null;

  // Score candidate subsystems based on absolute load, threshold violations, and sudden deltas
  const candidates: Array<{
    score: number;
    category: StutterCauseCategory;
    title: string;
    explanation: string;
    confidence: 'Высокая' | 'Средняя';
  }> = [];

  // 1. Thermal Throttling (CPU or GPU hitting critical/warning temp + clock drop)
  const cpuThermal = curr.cpuExt.tempC >= config.cpu.tempCritical;
  const gpuThermal = curr.gpu.tempC >= config.gpu.tempCritical;
  const cpuClockDrop =
    prev && curr.cpuExt.tempC >= config.cpu.tempWarning
      ? prev.cpuExt.clockMHz - curr.cpuExt.clockMHz
      : 0;
  const gpuClockDrop =
    prev && curr.gpu.tempC >= config.gpu.tempWarning
      ? prev.gpu.coreClockMHz - curr.gpu.coreClockMHz
      : 0;

  if (cpuThermal || gpuThermal || cpuClockDrop >= 250 || gpuClockDrop >= 180) {
    const score =
      (cpuThermal || gpuThermal ? 95 : 72) +
      (cpuClockDrop >= 250 || gpuClockDrop >= 180 ? 15 : 0);
    candidates.push({
      score,
      category: 'thermal',
      title: 'Троттлинг по температуре',
      explanation: cpuThermal
        ? `Температура ЦП достигла ${curr.cpuExt.tempC} °C (порог ${config.cpu.tempCritical} °C), вызвав сброс частоты до ${curr.cpuExt.clockMHz} МГц.`
        : `Температура GPU достигла ${curr.gpu.tempC} °C (порог ${config.gpu.tempCritical} °C), частота снизилась до ${curr.gpu.coreClockMHz} МГц.`,
      confidence: 'Высокая',
    });
  }

  // 2. Disk I/O & Asset Streaming Spike
  const diskDelta = diskMbps - prevDiskMbps;
  if (
    diskMbps >= 35 ||
    curr.disk.io.iopsPerSec >= 300 ||
    curr.cpuIoWaitPercent >= 4 ||
    (diskMbps >= 10 && diskDelta >= 8)
  ) {
    const score =
      (diskMbps >= 80 || curr.cpuIoWaitPercent >= 6 ? 90 : 68) +
      Math.min(20, diskDelta * 0.5);
    candidates.push({
      score,
      category: 'disk',
      title: 'Подгрузка с диска / I/O задержка',
      explanation: `В момент фриза зафиксирован всплеск дискового ввода-вывода (${diskMbps.toFixed(1)} МБ/с, ${curr.disk.io.iopsPerSec} IOPS${curr.cpuIoWaitPercent > 0.5 ? `, ожидание I/O ${curr.cpuIoWaitPercent.toFixed(1)}%` : ''}).`,
      confidence: diskMbps >= 45 || curr.cpuIoWaitPercent >= 4 ? 'Высокая' : 'Средняя',
    });
  }

  // 3. RAM / Pagefile Pressure
  const ramCrit = curr.memory.usagePercent >= config.ram.usageCritical;
  const ramHigh = curr.memory.usagePercent >= config.ram.usageWarning;
  const swapJump =
    prev && curr.memory.swapUsedBytes - prev.memory.swapUsedBytes > 16 * 1024 * 1024;
  if (ramCrit || swapJump || (ramHigh && curr.memory.usagePercent >= 85)) {
    const score = ramCrit ? 92 : swapJump ? 86 : 66;
    candidates.push({
      score,
      category: 'ram',
      title: 'Нехватка ОЗУ / обращение к файлу подкачки',
      explanation: `Заполнение оперативной памяти достигло ${curr.memory.usagePercent.toFixed(1)}%${swapJump ? ', зафиксирован рост использования файла подкачки (Swap)' : ''}.`,
      confidence: ramCrit || swapJump ? 'Высокая' : 'Средняя',
    });
  }

  // 4. CPU / Single-Core Saturation or Background Process Spike
  const cpuDelta = prev ? curr.cpuTotalPercent - prev.cpuTotalPercent : 0;
  const ctxtSpike =
    prev &&
    prev.kernel.contextSwitchesPerSec > 0 &&
    curr.kernel.contextSwitchesPerSec > prev.kernel.contextSwitchesPerSec * 2.2;

  if (
    curr.cpuTotalPercent >= 78 ||
    maxCorePercent >= 92 ||
    cpuDelta >= 18 ||
    ctxtSpike
  ) {
    const procNote =
      topProc && topProc.cpuPercent >= 15
        ? ` Наибольшую нагрузку дал процесс «${topProc.name}» (PID ${topProc.pid}, ${topProc.cpuPercent.toFixed(1)}% ЦП).`
        : '';
    const score =
      (curr.cpuTotalPercent >= 88 || maxCorePercent >= 96 ? 89 : 70) +
      Math.min(18, Math.max(0, cpuDelta * 0.4));
    candidates.push({
      score,
      category: 'cpu',
      title:
        topProc && topProc.cpuPercent >= 35
          ? `Упор в ЦП (процесс «${topProc.name}»)`
          : 'Пиковая нагрузка на процессор',
      explanation: `Общая загрузка ЦП составила ${curr.cpuTotalPercent.toFixed(1)}% (пик по ядру ${maxCorePercent.toFixed(1)}%).${procNote}`,
      confidence: curr.cpuTotalPercent >= 82 || maxCorePercent >= 94 ? 'Высокая' : 'Средняя',
    });
  }

  // 5. GPU / VRAM Saturation
  if (vramPercent >= 91 || curr.gpu.loadPercent >= 97) {
    const isVram = vramPercent >= 91;
    const score = isVram ? 88 : 65;
    candidates.push({
      score,
      category: 'gpu',
      title: isVram ? 'Переполнение видеопамяти (VRAM)' : 'Полный упор в видеокарту (GPU 99%)',
      explanation: isVram
        ? `Видеопамять заполнена на ${vramPercent.toFixed(1)}% (${curr.gpu.vramUsedGb.toFixed(1)} / ${curr.gpu.vramTotalGb} ГБ), что вызывает сброс текстур в ОЗУ.`
        : `Загрузка GPU составила ${curr.gpu.loadPercent}% при частоте ${curr.gpu.coreClockMHz} МГц и времени кадра ${frameMs.toFixed(1)} мс.`,
      confidence: isVram ? 'Высокая' : 'Средняя',
    });
  }

  // 6. Main-Thread / Render Pipeline / Shader Compilation Hitch (fallback when hardware isn't saturated)
  const renderScore = curr.eventLoopLagMs >= 15 ? 78 : 50;
  candidates.push({
    score: renderScore,
    category: 'render',
    title:
      curr.eventLoopLagMs >= 15
        ? 'Блокировка главного потока / планировщика'
        : 'Задержка кадра в потоке рендера (компиляция шейдеров / GC)',
    explanation:
      curr.eventLoopLagMs >= 15
        ? `Задержка цикла событий подскочила до ${curr.eventLoopLagMs.toFixed(1)} мс при умеренной загрузке ЦП (${curr.cpuTotalPercent.toFixed(1)}%) и GPU (${curr.gpu.loadPercent}%).`
        : `Аппаратные ресурсы не перегружены (ЦП ${curr.cpuTotalPercent.toFixed(1)}%, ОЗУ ${curr.memory.usagePercent.toFixed(1)}%, Диск ${diskMbps.toFixed(1)} МБ/с) — статтер вызван синхронной задачей в потоке кадра.`,
    confidence: curr.eventLoopLagMs >= 15 ? 'Высокая' : 'Средняя',
  });

  candidates.sort((a, b) => b.score - a.score);
  const winner = candidates[0];

  return {
    id: `${timestamp}-${Math.round(frameMs)}`,
    timestamp,
    frameMs: Number(frameMs.toFixed(1)),
    baselineMs: Number(baselineMs.toFixed(1)),
    severity,
    causeCategory: winner.category,
    causeTitle: winner.title,
    explanation: winner.explanation,
    confidence: winner.confidence,
    culpritProcess: topProc,
    metricsAtStutter: {
      cpuPercent: Number(curr.cpuTotalPercent.toFixed(1)),
      maxCorePercent: Number(maxCorePercent.toFixed(1)),
      cpuTempC: curr.cpuExt.tempC,
      cpuClockMHz: curr.cpuExt.clockMHz,
      gpuPercent: curr.gpu.loadPercent,
      gpuTempC: curr.gpu.tempC,
      vramPercent,
      ramPercent: Number(curr.memory.usagePercent.toFixed(1)),
      diskMbps,
      diskTempC: curr.disk.io.tempC,
      eventLoopLagMs: curr.eventLoopLagMs,
    },
  };
}
