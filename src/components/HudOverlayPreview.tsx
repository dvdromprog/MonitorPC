import type { FrameMetrics } from '../hooks/useFrameMetrics.ts';
import type { OverlayConfig } from '../types/overlayConfig.ts';
import type { StutterEvent, SystemInfo, TelemetrySnapshot } from '../types/telemetry.ts';

interface HudOverlayPreviewProps {
  config: OverlayConfig;
  latest: TelemetrySnapshot | null;
  systemInfo: SystemInfo | null;
  frameMetrics: FrameMetrics;
  stutterCount?: number;
  lastStutter?: StutterEvent | null;
  onOpenStutters?: () => void;
}

export function HudOverlayPreview({
  config,
  latest,
  systemInfo,
  frameMetrics,
  stutterCount = 0,
  lastStutter = null,
  onOpenStutters,
}: HudOverlayPreviewProps) {
  const { gpu, cpu, ram, disk, fps } = config;

  const getTempColor = (
    tempC: number,
    warn: number,
    crit: number,
    alertOn: boolean,
    fallbackColor: string
  ) => {
    if (!alertOn) return fallbackColor;
    if (tempC >= crit) return '#EF4444';
    if (tempC >= warn) return '#F59E0B';
    return fallbackColor;
  };

  const getLoadColor = (
    pct: number,
    warn: number,
    crit: number,
    alertOn: boolean,
    fallbackColor: string
  ) => {
    if (!alertOn) return fallbackColor;
    if (pct >= crit) return '#EF4444';
    if (pct >= warn) return '#F59E0B';
    return fallbackColor;
  };

  // Build frametime waveform SVG path inside pure black box
  const W = 320;
  const H = 64;
  const samples = frameMetrics.frameHistoryMs;
  const maxMs = Math.max(24, ...samples, 1);
  const pathPoints =
    samples.length >= 2
      ? samples
          .map((ms, i) => {
            const x = (i / (samples.length - 1)) * W;
            const norm = Math.min(1, ms / maxMs);
            const y = H - 6 - norm * (H - 14);
            return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
          })
          .join(' ')
      : `M 0 ${H - 10} L ${W} ${H - 10}`;

  const totalMemGb = latest
    ? latest.memory.totalBytes / (1024 * 1024 * 1024)
    : systemInfo
      ? systemInfo.totalMemBytes / (1024 * 1024 * 1024)
      : 4;
  const usedMemGb = latest
    ? latest.memory.usedBytes / (1024 * 1024 * 1024)
    : 0;

  const primaryMount = latest?.disk.mounts[0];
  const diskUsedGb = primaryMount
    ? primaryMount.usedBytes / (1024 * 1024 * 1024)
    : 0;
  const diskTotalGb = primaryMount
    ? primaryMount.totalBytes / (1024 * 1024 * 1024)
    : 0;
  const diskUsagePct = primaryMount ? primaryMount.usagePercent : 0;
  const diskReadMbps = latest
    ? latest.disk.io.readBytesPerSec / (1024 * 1024)
    : 0;
  const diskWriteMbps = latest
    ? latest.disk.io.writeBytesPerSec / (1024 * 1024)
    : 0;

  const gpuData = latest?.gpu;
  const cpuExt = latest?.cpuExt;
  const windowName = fps.customWindowName.trim() || latest?.topProcessName || 'system';
  const combinedLatencyMs = latest
    ? (frameMetrics.currentFrameMs + latest.eventLoopLagMs).toFixed(1)
    : frameMetrics.currentFrameMs.toFixed(1);

  return (
    <aside
      aria-label="Живой оверлей мониторинга"
      className="rounded-2xl bg-[#0B0C0E] border border-white/[0.1] p-4 sm:p-5 text-[#F2F2F2] shadow-2xl select-none"
    >
      {/* FPS Header Block */}
      {fps.enabled && (
        <div className="pb-3.5 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="text-[26px] leading-none font-bold tracking-tight text-white">
              FPS
            </div>
            {fps.showLatency && (
              <div className="mt-2 text-[13px] font-mono tabular-nums text-white/85">
                Latency: {combinedLatencyMs} мс
              </div>
            )}
            {fps.showWindowName && (
              <div className="mt-0.5 text-[13px] text-white/80 truncate">
                Окно: <span className="font-mono">{windowName}</span>
              </div>
            )}
            {fps.showStuttersInHud && (
              <button
                type="button"
                onClick={onOpenStutters}
                className="mt-1 text-left text-[12px] font-mono tabular-nums text-white/75 hover:text-white transition-colors cursor-pointer block"
              >
                Статтеры:{' '}
                <span className={stutterCount > 0 ? 'text-amber-400 font-semibold' : 'text-white/90'}>
                  {stutterCount}
                </span>
                {lastStutter ? ` · ${lastStutter.causeTitle}` : ''}
              </button>
            )}
          </div>

          <div className="flex flex-col items-end text-right shrink-0">
            <span
              className="text-[28px] leading-none font-bold font-mono tabular-nums"
              style={{ color: fps.fpsColor }}
            >
              {frameMetrics.fps}
            </span>

            {(fps.showAvg || fps.showOnePercentLow || fps.showPointOneLow) && (
              <div className="mt-1.5 flex flex-col items-end gap-0.5 text-[13px] font-mono tabular-nums text-white/90 leading-snug">
                {fps.showAvg && <span>AVG: {frameMetrics.avgFps}</span>}
                {fps.showOnePercentLow && (
                  <span>1% Low: {frameMetrics.onePercentLow}</span>
                )}
                {fps.showPointOneLow && (
                  <span>0.1% Low: {frameMetrics.pointOnePercentLow}</span>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* GPU Block */}
      {gpu.enabled && (
        <div
          className={`${fps.enabled ? 'border-t border-white/[0.12] pt-3.5' : ''} pb-3.5`}
        >
          <div
            className="text-[16px] font-bold tracking-tight mb-2"
            style={{ color: gpu.headerColor }}
          >
            {gpu.customName || gpuData?.name || 'Видеокарта'}
          </div>

          <div className="space-y-1 text-[14px]">
            {gpu.showLoad && (
              <HudRow
                label="Загрузка"
                value={gpuData ? `${gpuData.loadPercent} %` : '—'}
                labelColor={gpu.labelColor}
                valueColor={getLoadColor(
                  gpuData?.loadPercent ?? 0,
                  80,
                  95,
                  gpu.loadColorAlert,
                  gpu.valueColor
                )}
              />
            )}
            {gpu.showTemp && (
              <HudRow
                label="Температура"
                value={gpuData ? `${gpuData.tempC} °C` : '—'}
                labelColor={gpu.labelColor}
                valueColor={getTempColor(
                  gpuData?.tempC ?? 0,
                  gpu.tempWarning,
                  gpu.tempCritical,
                  gpu.loadColorAlert,
                  gpu.valueColor
                )}
              />
            )}
            {gpu.showHotspotTemp && (
              <HudRow
                label="Температура Hotspot"
                value={gpuData ? `${gpuData.hotspotTempC} °C` : '—'}
                labelColor={gpu.labelColor}
                valueColor={getTempColor(
                  gpuData?.hotspotTempC ?? 0,
                  gpu.tempWarning + 8,
                  gpu.tempCritical + 8,
                  gpu.loadColorAlert,
                  gpu.valueColor
                )}
              />
            )}
            {gpu.showMemTemp && (
              <HudRow
                label="Температура памяти"
                value={gpuData ? `${gpuData.memTempC} °C` : '—'}
                labelColor={gpu.labelColor}
                valueColor={gpu.valueColor}
              />
            )}
            {gpu.showClock && (
              <HudRow
                label="Частота"
                value={gpuData ? `${gpuData.coreClockMHz} МГц` : '—'}
                labelColor={gpu.labelColor}
                valueColor={gpu.valueColor}
              />
            )}
            {gpu.showMemClock && (
              <HudRow
                label="Память"
                value={gpuData ? `${gpuData.memClockMHz} МГц` : '—'}
                labelColor={gpu.labelColor}
                valueColor={gpu.valueColor}
              />
            )}
            {gpu.showVoltage && (
              <HudRow
                label="Напряжение"
                value={gpuData ? `${gpuData.voltageMv} мВ` : '—'}
                labelColor={gpu.labelColor}
                valueColor={gpu.valueColor}
              />
            )}
            {gpu.showPower && (
              <HudRow
                label="Потребление"
                value={gpuData ? `${gpuData.powerWatts} Вт` : '—'}
                labelColor={gpu.labelColor}
                valueColor={gpu.valueColor}
              />
            )}
            {gpu.showFanRpm && (
              <HudRow
                label="Обороты вент."
                value={gpuData ? `${gpuData.fanRpm} об/м` : '—'}
                labelColor={gpu.labelColor}
                valueColor={gpu.valueColor}
              />
            )}
            {gpu.showFanPercent && (
              <HudRow
                label="Обороты вент. в %"
                value={gpuData ? `${gpuData.fanPercent} %` : '—'}
                labelColor={gpu.labelColor}
                valueColor={gpu.valueColor}
              />
            )}
            {gpu.showVram && (
              <HudRow
                label="Видеопамять"
                value={
                  gpuData
                    ? `${gpuData.vramUsedGb.toFixed(1)} / ${gpuData.vramTotalGb} ГБ`
                    : '—'
                }
                labelColor={gpu.labelColor}
                valueColor={gpu.valueColor}
              />
            )}
          </div>
        </div>
      )}

      {/* CPU Block */}
      {cpu.enabled && (
        <div
          className={`${
            fps.enabled || gpu.enabled
              ? 'border-t border-white/[0.12] pt-3.5'
              : ''
          } pb-3.5`}
        >
          <div
            className="text-[16px] font-bold tracking-tight mb-2"
            style={{ color: cpu.headerColor }}
          >
            {cpu.customName || systemInfo?.cpuModel || 'Процессор'}
          </div>

          <div className="space-y-1 text-[14px]">
            {cpu.showLoad && (
              <HudRow
                label="Загрузка"
                value={latest ? `${Math.round(latest.cpuTotalPercent)} %` : '—'}
                labelColor={cpu.labelColor}
                valueColor={getLoadColor(
                  latest?.cpuTotalPercent ?? 0,
                  75,
                  90,
                  cpu.loadColorAlert,
                  cpu.valueColor
                )}
              />
            )}
            {cpu.showTemp && (
              <HudRow
                label="Температура"
                value={cpuExt ? `${cpuExt.tempC} °C` : '—'}
                labelColor={cpu.labelColor}
                valueColor={getTempColor(
                  cpuExt?.tempC ?? 0,
                  cpu.tempWarning,
                  cpu.tempCritical,
                  cpu.loadColorAlert,
                  cpu.valueColor
                )}
              />
            )}
            {cpu.showClock && (
              <HudRow
                label="Частота"
                value={cpuExt ? `${cpuExt.clockMHz} МГц` : '—'}
                labelColor={cpu.labelColor}
                valueColor={cpu.valueColor}
              />
            )}
            {cpu.showPower && (
              <HudRow
                label="Потребление"
                value={cpuExt ? `${cpuExt.powerWatts} Вт` : '—'}
                labelColor={cpu.labelColor}
                valueColor={cpu.valueColor}
              />
            )}
            {cpu.showVoltage && (
              <HudRow
                label="Напряжение"
                value={cpuExt ? `${cpuExt.voltageMv} мВ` : '—'}
                labelColor={cpu.labelColor}
                valueColor={cpu.valueColor}
              />
            )}
            {cpu.showPerCore && latest && latest.cores.length > 0 && (
              <div className="pt-1.5 grid grid-cols-2 gap-x-4 gap-y-0.5 text-[12px]">
                {latest.cores.map((c) => (
                  <div key={c.coreId} className="flex justify-between">
                    <span style={{ color: cpu.labelColor }}>
                      Ядро {c.coreId}
                    </span>
                    <span
                      className="font-mono tabular-nums font-semibold"
                      style={{ color: cpu.valueColor }}
                    >
                      {Math.round(c.usagePercent)}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* RAM Block */}
      {ram.enabled && (
        <div
          className={`${
            fps.enabled || gpu.enabled || cpu.enabled
              ? 'border-t border-white/[0.12] pt-3.5'
              : ''
          } pb-3.5`}
        >
          <div
            className="text-[16px] font-bold tracking-tight mb-2"
            style={{ color: ram.headerColor }}
          >
            {ram.customName || 'ОЗУ'}
          </div>

          <div className="space-y-1 text-[14px]">
            {ram.showUsed && (
              <HudRow
                label="Использовано"
                value={
                  latest
                    ? `${usedMemGb.toFixed(1)} / ${totalMemGb.toFixed(0)} ГБ`
                    : '—'
                }
                labelColor={ram.labelColor}
                valueColor={ram.valueColor}
              />
            )}
            {ram.showLoad && (
              <HudRow
                label="Загрузка"
                value={latest ? `${Math.round(latest.memory.usagePercent)} %` : '—'}
                labelColor={ram.labelColor}
                valueColor={getLoadColor(
                  latest?.memory.usagePercent ?? 0,
                  ram.usageWarning,
                  ram.usageCritical,
                  ram.loadColorAlert,
                  ram.valueColor
                )}
              />
            )}
            {ram.showSpeed && (
              <HudRow
                label="Скорость"
                value={latest ? `${latest.memory.speedMHz} МГц` : '6000 МГц'}
                labelColor={ram.labelColor}
                valueColor={ram.valueColor}
              />
            )}
            {ram.showCached && latest && (
              <HudRow
                label="Кэш ОС"
                value={`${(latest.memory.cachedBytes / (1024 * 1024 * 1024)).toFixed(1)} ГБ`}
                labelColor={ram.labelColor}
                valueColor={ram.valueColor}
              />
            )}
          </div>
        </div>
      )}

      {/* Disk Block */}
      {disk.enabled && (
        <div
          className={`${
            fps.enabled || gpu.enabled || cpu.enabled || ram.enabled
              ? 'border-t border-white/[0.12] pt-3.5'
              : ''
          } pb-3.5`}
        >
          <div
            className="text-[16px] font-bold tracking-tight mb-2"
            style={{ color: disk.headerColor }}
          >
            {disk.customName || 'Диск'}
          </div>

          <div className="space-y-1 text-[14px]">
            {disk.showSpace && (
              <HudRow
                label="Занято"
                value={
                  primaryMount
                    ? `${diskUsedGb.toFixed(1)} / ${diskTotalGb.toFixed(0)} ГБ`
                    : '—'
                }
                labelColor={disk.labelColor}
                valueColor={disk.valueColor}
              />
            )}
            {disk.showUsagePercent && (
              <HudRow
                label="Заполнение"
                value={primaryMount ? `${diskUsagePct.toFixed(1)} %` : '—'}
                labelColor={disk.labelColor}
                valueColor={getLoadColor(
                  diskUsagePct,
                  disk.usageWarning,
                  disk.usageCritical,
                  disk.loadColorAlert,
                  disk.valueColor
                )}
              />
            )}
            {disk.showReadSpeed && (
              <HudRow
                label="Чтение"
                value={latest ? `${diskReadMbps.toFixed(1)} МБ/с` : '—'}
                labelColor={disk.labelColor}
                valueColor={disk.valueColor}
              />
            )}
            {disk.showWriteSpeed && (
              <HudRow
                label="Запись"
                value={latest ? `${diskWriteMbps.toFixed(1)} МБ/с` : '—'}
                labelColor={disk.labelColor}
                valueColor={disk.valueColor}
              />
            )}
            {disk.showTemp && (
              <HudRow
                label="Температура"
                value={latest ? `${latest.disk.io.tempC} °C` : '—'}
                labelColor={disk.labelColor}
                valueColor={getTempColor(
                  latest?.disk.io.tempC ?? 0,
                  disk.tempWarning,
                  disk.tempCritical,
                  disk.loadColorAlert,
                  disk.valueColor
                )}
              />
            )}
          </div>
        </div>
      )}

      {/* Bottom Recessed Pure-Black Frametime Graph */}
      {fps.showFrameGraph && (
        <div className="mt-1 rounded-lg bg-black border border-white/[0.08] p-2.5">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-[64px] block"
            preserveAspectRatio="none"
            aria-label="График времени кадра"
          >
            <path
              d={pathPoints}
              fill="none"
              stroke={fps.graphColor}
              strokeWidth={1.75}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {samples.map((ms, i) => {
              if (
                !fps.stutterRecordingEnabled ||
                ms < fps.stutterThresholdMs ||
                ms < frameMetrics.medianFrameMs * fps.stutterMultiplier
              ) {
                return null;
              }
              const x = (i / Math.max(1, samples.length - 1)) * W;
              const norm = Math.min(1, ms / maxMs);
              const y = H - 6 - norm * (H - 14);
              return (
                <circle
                  key={i}
                  cx={x}
                  cy={y}
                  r={2.5}
                  fill="#F59E0B"
                />
              );
            })}
          </svg>
          <div className="mt-1 flex items-center justify-between text-[13px] font-bold font-mono tabular-nums">
            <span style={{ color: fps.graphColor }}>
              {frameMetrics.currentFrameMs.toFixed(1)} ms
            </span>
            {fps.stutterRecordingEnabled && (
              <span className="text-[11px] font-normal text-white/45">
                порог {fps.stutterThresholdMs} ms
              </span>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}

function HudRow({
  label,
  value,
  labelColor,
  valueColor,
}: {
  label: string;
  value: string;
  labelColor: string;
  valueColor: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 leading-snug">
      <span className="truncate" style={{ color: labelColor }}>
        {label}
      </span>
      <span
        className="font-mono tabular-nums font-semibold whitespace-nowrap shrink-0"
        style={{ color: valueColor }}
      >
        {value}
      </span>
    </div>
  );
}
