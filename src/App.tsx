import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Download,
  Flame,
  Pause,
  Pin,
  Play,
  Square,
} from 'lucide-react';
import {
  BlockConfigurator,
  type ConfigSectionId,
} from './components/BlockConfigurator.tsx';
import { HudOverlayPreview } from './components/HudOverlayPreview.tsx';
import { StuttersView } from './components/StuttersView.tsx';
import { useFrameMetrics } from './hooks/useFrameMetrics.ts';
import { useStutterRecorder } from './hooks/useStutterRecorder.ts';
import { useTelemetryStream } from './hooks/useTelemetryStream.ts';
import {
  DEFAULT_OVERLAY_CONFIG,
  type OverlayConfig,
  countTotalDiffs,
} from './types/overlayConfig.ts';
import { formatBytes, formatUptime } from './utils/formatters.ts';

declare global {
  interface Window {
    desktopApi?: {
      isDesktop: boolean;
      setAlwaysOnTop: (enabled: boolean) => Promise<boolean>;
      setCompactOverlay: (compact: boolean) => Promise<boolean>;
    };
  }
}

type SubView = 'overlay' | 'settings' | 'stutters';

const STORAGE_KEY = 'puls_overlay_config_v2';

const CONFIG_SECTIONS: Array<{ id: ConfigSectionId; label: string }> = [
  { id: 'gpu', label: 'Видеокарта' },
  { id: 'cpu', label: 'Процессор' },
  { id: 'ram', label: 'ОЗУ' },
  { id: 'disk', label: 'Диск' },
  { id: 'fps', label: 'FPS и график' },
];

function loadSavedConfig(): OverlayConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_OVERLAY_CONFIG;
    const parsed = JSON.parse(raw) as Partial<OverlayConfig>;
    return {
      gpu: { ...DEFAULT_OVERLAY_CONFIG.gpu, ...parsed.gpu },
      cpu: { ...DEFAULT_OVERLAY_CONFIG.cpu, ...parsed.cpu },
      ram: { ...DEFAULT_OVERLAY_CONFIG.ram, ...parsed.ram },
      disk: { ...DEFAULT_OVERLAY_CONFIG.disk, ...parsed.disk },
      fps: { ...DEFAULT_OVERLAY_CONFIG.fps, ...parsed.fps },
    };
  } catch {
    return DEFAULT_OVERLAY_CONFIG;
  }
}

export default function App() {
  const [subView, setSubView] = useState<SubView>('overlay');
  const [configSection, setConfigSection] = useState<ConfigSectionId>('gpu');

  const [appliedConfig, setAppliedConfig] = useState<OverlayConfig>(loadSavedConfig);
  const [draftConfig, setDraftConfig] = useState<OverlayConfig>(loadSavedConfig);

  const [stressDurationSec, setStressDurationSec] = useState<number>(10);
  const [stressMode, setStressMode] = useState<'cpu' | 'full'>('full');
  const [stressPending, setStressPending] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(Date.now());
  const [compactOverlay, setCompactOverlay] = useState<boolean>(false);

  const isDesktop = Boolean(window.desktopApi?.isDesktop);

  const {
    systemInfo,
    snapshots,
    latest,
    intervalMs,
    setIntervalMs,
    isPaused,
    togglePause,
    status,
    exportCsv,
  } = useTelemetryStream();

  const frameMetrics = useFrameMetrics(isPaused);

  const {
    stutters,
    clearStutters,
    exportStuttersCsv,
    triggerTestRenderStutter,
  } = useStutterRecorder({
    frameMetrics,
    snapshots,
    config: appliedConfig,
    isPaused,
  });

  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  const stressActive = Boolean(latest?.stress?.active);

  useEffect(() => {
    if (!stressActive) return;
    const t = setInterval(() => setNowMs(Date.now()), 250);
    return () => clearInterval(t);
  }, [stressActive]);

  const stressRemainingSec =
    stressActive && latest?.stress?.endsAt
      ? Math.max(0, Math.ceil((latest.stress.endsAt - nowMs) / 1000))
      : 0;

  const changedCount = useMemo(
    () => countTotalDiffs(appliedConfig, draftConfig),
    [appliedConfig, draftConfig]
  );

  const handleApply = () => {
    setAppliedConfig(draftConfig);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(draftConfig));
    } catch {
      // ignore
    }
  };

  const handleCancel = () => {
    setDraftConfig(appliedConfig);
  };

  const handleResetDefaults = () => {
    setDraftConfig(DEFAULT_OVERLAY_CONFIG);
  };

  const handleToggleStress = async () => {
    if (stressPending) return;
    setStressPending(true);
    try {
      if (stressActive) {
        await fetch('/api/stress-stop', { method: 'POST' });
      } else {
        setNowMs(Date.now());
        await fetch('/api/stress-test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            durationSec: stressDurationSec,
            mode: stressMode,
          }),
        });
      }
    } catch {
      // ignore
    } finally {
      setStressPending(false);
    }
  };

  const handleToggleCompactOverlay = async () => {
    if (!window.desktopApi) return;
    const next = !compactOverlay;
    await window.desktopApi.setCompactOverlay(next);
    setCompactOverlay(next);
    if (next) setSubView('overlay');
  };

  const hardwareSubtitle = useMemo(() => {
    if (configSection === 'gpu') {
      return latest?.gpu.name || 'Видеокарта';
    }
    if (configSection === 'cpu') {
      return systemInfo?.cpuModel && systemInfo.cpuModel !== 'unknown'
        ? systemInfo.cpuModel
        : `${systemInfo?.cpuCores ?? 4} ядер · ${systemInfo?.arch ?? 'x64'}`;
    }
    if (configSection === 'ram') {
      return systemInfo
        ? `${formatBytes(systemInfo.totalMemBytes, 0)} · ${latest?.memory.speedMHz ?? 6000} МГц`
        : 'Оперативная память';
    }
    if (configSection === 'disk') {
      const mount = latest?.disk.mounts[0];
      return mount
        ? `${mount.mount} · ${formatBytes(mount.totalBytes, 0)}`
        : 'Накопитель ОС';
    }
    return `Frame Pacing · ${frameMetrics.fps} FPS`;
  }, [configSection, latest, systemInfo, frameMetrics.fps]);

  const statusText =
    status === 'live'
      ? `Поток активен · ${(intervalMs / 1000).toFixed(intervalMs < 1000 ? 1 : 0)} с`
      : status === 'paused'
        ? 'Пауза'
        : 'Подключение...';

  const activeSourcesLabel = useMemo(() => {
    const s = latest?.sensorSources;
    if (!s) return 'ОС';
    const list = ['ОС'];
    if (s.nvidiaSmi) list.push('nvidia-smi');
    if (s.libreHardwareMonitor) list.push('LibreHardwareMonitor');
    return list.join(' + ');
  }, [latest?.sensorSources]);

  return (
    <div className="min-h-screen bg-[#090A0C] text-[#F2F2F2] flex flex-col">
      {/* Top Bar: 3 zones */}
      <header className="h-14 px-4 sm:px-6 border-b border-white/[0.08] bg-[#0D0E11] flex items-center justify-between gap-4 sticky top-0 z-30">
        <div className="flex items-center gap-2.5 text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0">
          <Activity className="w-5 h-5 text-[#FF6B00] shrink-0" />
          <span>GameMonitor</span>
        </div>

        <nav
          className="hidden sm:flex items-center text-sm font-medium"
          aria-label="Текущий раздел"
        >
          <span className="py-4 border-b-2 border-[#FF6B00] text-white whitespace-nowrap shrink-0">
            Монитор и оверлей
          </span>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          {isDesktop && (
            <button
              type="button"
              onClick={handleToggleCompactOverlay}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                compactOverlay
                  ? 'border-[#FF6B00] bg-[#FF6B00]/15 text-[#FF8A33]'
                  : 'border-white/[0.12] text-white/90 hover:bg-white/[0.06]'
              }`}
            >
              <Pin className="w-3.5 h-3.5" />
              <span>{compactOverlay ? 'Обычное окно' : 'Поверх окон'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={togglePause}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/[0.12] text-white/90 hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isPaused ? (
              <>
                <Play className="w-3.5 h-3.5 text-[#FF6B00]" />
                <span>Старт</span>
              </>
            ) : (
              <>
                <Pause className="w-3.5 h-3.5" />
                <span>Пауза</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={exportCsv}
            disabled={snapshots.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#FF6B00] text-white hover:bg-[#FF7D1A] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Экспорт CSV</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1120px] mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* SubView Tabs (Оверлей | Настройка | Статтеры) + Stress Test Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center p-1 rounded-xl bg-[#0D0E11] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setSubView('overlay')}
              className={`px-4 py-1.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subView === 'overlay'
                  ? 'bg-[#FF6B00] text-white'
                  : 'text-[#8E929B] hover:text-white'
              }`}
            >
              Оверлей
            </button>
            <button
              type="button"
              onClick={() => setSubView('settings')}
              className={`px-4 py-1.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subView === 'settings'
                  ? 'bg-[#FF6B00] text-white'
                  : 'text-[#8E929B] hover:text-white'
              }`}
            >
              Настройка
              {changedCount > 0 && (
                <span className="ml-1.5 font-mono tabular-nums text-xs opacity-90">
                  ({changedCount})
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSubView('stutters')}
              className={`px-4 py-1.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subView === 'stutters'
                  ? 'bg-[#FF6B00] text-white'
                  : 'text-[#8E929B] hover:text-white'
              }`}
            >
              Статтеры
              {stutters.length > 0 && (
                <span className="ml-1.5 font-mono tabular-nums text-xs opacity-90">
                  ({stutters.length})
                </span>
              )}
            </button>
          </div>

          {/* Real Multi-Core Stress Test Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={stressMode}
              onChange={(e) => setStressMode(e.target.value as 'cpu' | 'full')}
              disabled={stressActive}
              aria-label="Режим нагрузочного теста"
              className="text-xs px-2.5 py-1.5 rounded-lg border border-white/[0.12] bg-[#0D0E11] text-white/90 disabled:opacity-50 cursor-pointer"
            >
              <option value="cpu">ЦП + ОЗУ</option>
              <option value="full">ЦП + ОЗУ + Диск</option>
            </select>

            <select
              value={stressDurationSec}
              onChange={(e) => setStressDurationSec(Number(e.target.value))}
              disabled={stressActive}
              aria-label="Длительность теста"
              className="text-xs font-mono tabular-nums px-2.5 py-1.5 rounded-lg border border-white/[0.12] bg-[#0D0E11] text-white/90 disabled:opacity-50 cursor-pointer"
            >
              <option value={5}>5 с</option>
              <option value={10}>10 с</option>
              <option value={30}>30 с</option>
            </select>

            <button
              type="button"
              onClick={handleToggleStress}
              disabled={stressPending}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                stressActive
                  ? 'border-red-500/60 bg-red-500/15 text-red-400 hover:bg-red-500/25'
                  : 'border-[#FF6B00]/50 bg-[#FF6B00]/15 text-[#FF8A33] hover:bg-[#FF6B00]/25'
              }`}
            >
              {stressActive ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span className="font-mono tabular-nums">
                    Стоп тест ({stressRemainingSec} с)
                  </span>
                </>
              ) : (
                <>
                  <Flame className="w-3.5 h-3.5" />
                  <span>Тест нагрузки ПК</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Unboxed Host & Sensor Metadata Line */}
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-[#8E929B]">
          <span className="inline-flex items-center gap-1.5 text-white/90">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                status === 'live'
                  ? 'bg-[#35D463]'
                  : status === 'paused'
                    ? 'bg-[#FF6B00]'
                    : 'bg-slate-500'
              }`}
              aria-hidden="true"
            />
            {statusText}
          </span>
          <span aria-hidden="true">·</span>
          <span>{systemInfo ? systemInfo.hostname : 'localhost'}</span>
          <span aria-hidden="true">·</span>
          <span>Датчики: {activeSourcesLabel}</span>
          {latest && (
            <>
              <span aria-hidden="true">·</span>
              <span>Аптайм {formatUptime(latest.uptimeSec)}</span>
            </>
          )}
        </div>

        {/* Sub-view 1: Оверлей */}
        {subView === 'overlay' && (
          <div className="max-w-md mx-auto w-full pt-1">
            <HudOverlayPreview
              config={appliedConfig}
              latest={latest}
              systemInfo={systemInfo}
              frameMetrics={frameMetrics}
              stutterCount={stutters.length}
              lastStutter={stutters[0] ?? null}
              onOpenStutters={() => setSubView('stutters')}
            />
          </div>
        )}

        {/* Sub-view 2: Настройка */}
        {subView === 'settings' && (
          <div className="max-w-3xl mx-auto w-full space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#0D0E11] border border-white/[0.08]"
                role="tablist"
                aria-label="Блоки мониторинга"
              >
                {CONFIG_SECTIONS.map((sec) => {
                  const active = configSection === sec.id;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setConfigSection(sec.id)}
                      className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#FF6B00] text-white'
                          : 'text-[#8E929B] hover:text-white'
                      }`}
                    >
                      {sec.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center p-1 rounded-xl bg-[#0D0E11] border border-white/[0.08] text-xs">
                {[
                  { label: '500 мс', ms: 500 },
                  { label: '1 с', ms: 1000 },
                  { label: '2 с', ms: 2000 },
                ].map((opt) => (
                  <button
                    key={opt.ms}
                    type="button"
                    onClick={() => setIntervalMs(opt.ms)}
                    className={`px-2.5 py-1 rounded-lg font-mono tabular-nums transition-colors cursor-pointer ${
                      intervalMs === opt.ms
                        ? 'bg-white/[0.12] text-white'
                        : 'text-[#8E929B] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <BlockConfigurator
              section={configSection}
              draft={draftConfig}
              hardwareSubtitle={hardwareSubtitle}
              changedCount={changedCount}
              onChangeDraft={setDraftConfig}
              onApply={handleApply}
              onCancel={handleCancel}
              onResetDefaults={handleResetDefaults}
            />
          </div>
        )}

        {/* Sub-view 3: Статтеры (Фиксация и анализ причин) */}
        {subView === 'stutters' && (
          <StuttersView
            stutters={stutters}
            recordingEnabled={appliedConfig.fps.stutterRecordingEnabled}
            thresholdMs={appliedConfig.fps.stutterThresholdMs}
            multiplier={appliedConfig.fps.stutterMultiplier}
            onClear={clearStutters}
            onExportCsv={exportStuttersCsv}
            onTriggerTestStutter={triggerTestRenderStutter}
            onOpenFpsSettings={() => {
              setConfigSection('fps');
              setSubView('settings');
            }}
          />
        )}
      </main>
    </div>
  );
}
