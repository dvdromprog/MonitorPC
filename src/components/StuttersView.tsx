import { useMemo, useState } from 'react';
import {
  AlertOctagon,
  Cpu,
  Download,
  Flame,
  HardDrive,
  Layers,
  Monitor,
  Thermometer,
  Trash2,
  Zap,
} from 'lucide-react';
import type { StutterCauseCategory, StutterEvent } from '../types/telemetry.ts';
import { formatTimestamp } from '../utils/formatters.ts';

interface StuttersViewProps {
  stutters: StutterEvent[];
  recordingEnabled: boolean;
  thresholdMs: number;
  multiplier: number;
  onClear: () => void;
  onExportCsv: () => void;
  onTriggerTestStutter: () => void;
  onOpenFpsSettings: () => void;
}

const CAUSE_META: Record<
  StutterCauseCategory,
  { label: string; color: string; icon: typeof Cpu }
> = {
  cpu: { label: 'Процессор и процессы', color: '#4C9AFF', icon: Cpu },
  disk: { label: 'Диск / подгрузка I/O', color: '#06B6D4', icon: HardDrive },
  ram: { label: 'Память (ОЗУ / Swap)', color: '#A855F7', icon: Layers },
  gpu: { label: 'Видеокарта / VRAM', color: '#35D463', icon: Monitor },
  thermal: { label: 'Троттлинг (t°)', color: '#EF4444', icon: Thermometer },
  render: { label: 'Поток рендера / шейдеры', color: '#F59E0B', icon: Zap },
};

export function StuttersView({
  stutters,
  recordingEnabled,
  thresholdMs,
  multiplier,
  onClear,
  onExportCsv,
  onTriggerTestStutter,
  onOpenFpsSettings,
}: StuttersViewProps) {
  const [filterCause, setFilterCause] = useState<'all' | StutterCauseCategory>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const summary = useMemo(() => {
    if (stutters.length === 0) {
      return {
        total: 0,
        worstMs: 0,
        avgMs: 0,
        topCause: null as { category: StutterCauseCategory; count: number; pct: number } | null,
        breakdown: [] as Array<{ category: StutterCauseCategory; count: number; pct: number }>,
      };
    }

    const worstMs = Math.max(...stutters.map((s) => s.frameMs));
    const avgMs =
      stutters.reduce((acc, s) => acc + s.frameMs, 0) / stutters.length;

    const counts = new Map<StutterCauseCategory, number>();
    for (const s of stutters) {
      counts.set(s.causeCategory, (counts.get(s.causeCategory) ?? 0) + 1);
    }

    const breakdown = Array.from(counts.entries())
      .map(([category, count]) => ({
        category,
        count,
        pct: Math.round((count / stutters.length) * 100),
      }))
      .sort((a, b) => b.count - a.count);

    return {
      total: stutters.length,
      worstMs,
      avgMs,
      topCause: breakdown[0] ?? null,
      breakdown,
    };
  }, [stutters]);

  const filtered = useMemo(
    () =>
      filterCause === 'all'
        ? stutters
        : stutters.filter((s) => s.causeCategory === filterCause),
    [stutters, filterCause]
  );

  const selectedEvent = useMemo(
    () => stutters.find((s) => s.id === selectedId) ?? filtered[0] ?? null,
    [stutters, filtered, selectedId]
  );

  return (
    <div className="space-y-5">
      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-white/[0.08] bg-[#0D0E11] p-4">
          <div className="text-xs text-[#8E929B]">Зафиксировано статтеров</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-white">
            {summary.total}
          </div>
          <div className="mt-1 text-xs font-mono text-[#8E929B]">
            {recordingEnabled ? (
              <span className="text-[#35D463]">
                Запись активна (≥ {thresholdMs} мс, {multiplier.toFixed(1)}×)
              </span>
            ) : (
              <button
                type="button"
                onClick={onOpenFpsSettings}
                className="text-amber-400 hover:underline cursor-pointer"
              >
                Запись выключена · Включить
              </button>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0D0E11] p-4">
          <div className="text-xs text-[#8E929B]">Максимальный фриз</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#FF6B00]">
            {summary.worstMs > 0 ? `${summary.worstMs.toFixed(1)} мс` : '—'}
          </div>
          <div className="mt-1 text-xs text-[#8E929B]">
            Худшее время одного кадра
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0D0E11] p-4">
          <div className="text-xs text-[#8E929B]">Средний статтер</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-white">
            {summary.avgMs > 0 ? `${summary.avgMs.toFixed(1)} мс` : '—'}
          </div>
          <div className="mt-1 text-xs text-[#8E929B]">
            По всем записанным рывкам
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0D0E11] p-4">
          <div className="text-xs text-[#8E929B]">Главная причина</div>
          <div className="mt-1.5 text-base font-bold text-white truncate">
            {summary.topCause
              ? CAUSE_META[summary.topCause.category].label
              : 'Не выявлена'}
          </div>
          <div className="mt-1 text-xs font-mono tabular-nums text-[#8E929B]">
            {summary.topCause
              ? `${summary.topCause.count} событий (${summary.topCause.pct}%)`
              : 'Ожидание событий'}
          </div>
        </div>
      </div>

      {/* Root Cause Breakdown Bar + Controls */}
      <section className="rounded-xl border border-white/[0.08] bg-[#0D0E11] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Анализ первопричин статтеров
            </h2>
            <p className="text-xs text-[#8E929B] mt-0.5">
              Сопоставление рывков кадра с загрузкой ядер ЦП, процессами, ОЗУ, диском I/O и температурами
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onTriggerTestStutter}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Flame className="w-3.5 h-3.5" />
              <span>Тест статтера (75 мс)</span>
            </button>

            <button
              type="button"
              onClick={onExportCsv}
              disabled={stutters.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/[0.12] text-white/90 hover:bg-white/[0.06] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>

            {stutters.length > 0 && (
              <button
                type="button"
                onClick={onClear}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/[0.12] text-[#8E929B] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Очистить</span>
              </button>
            )}
          </div>
        </div>

        {/* Breakdown Bar */}
        {summary.breakdown.length > 0 && (
          <div className="space-y-2.5">
            <div className="h-2.5 w-full rounded-full bg-white/[0.06] overflow-hidden flex">
              {summary.breakdown.map((b) => (
                <div
                  key={b.category}
                  style={{
                    width: `${b.pct}%`,
                    backgroundColor: CAUSE_META[b.category].color,
                  }}
                  title={`${CAUSE_META[b.category].label}: ${b.pct}%`}
                />
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setFilterCause('all')}
                className={`px-3 py-1 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                  filterCause === 'all'
                    ? 'border-[#FF6B00] bg-[#FF6B00]/15 text-white'
                    : 'border-white/[0.08] text-[#8E929B] hover:text-white'
                }`}
              >
                Все ({stutters.length})
              </button>
              {summary.breakdown.map((b) => {
                const meta = CAUSE_META[b.category];
                const active = filterCause === b.category;
                return (
                  <button
                    key={b.category}
                    type="button"
                    onClick={() =>
                      setFilterCause(active ? 'all' : b.category)
                    }
                    className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'border-white/40 bg-white/[0.1] text-white'
                        : 'border-white/[0.08] text-[#8E929B] hover:text-white'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: meta.color }}
                      aria-hidden="true"
                    />
                    <span>
                      {meta.label}: {b.count} ({b.pct}%)
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Main Split: Recorded Stutter Timeline + Detailed Telemetry Inspector */}
      {stutters.length === 0 ? (
        <section className="rounded-xl border border-white/[0.08] bg-[#0D0E11] p-8 text-center space-y-3">
          <AlertOctagon className="w-7 h-7 text-[#8E929B] mx-auto" />
          <h3 className="text-sm font-semibold text-white">
            Статтеры ещё не зафиксированы
          </h3>
          <p className="text-xs text-[#8E929B] max-w-md mx-auto leading-relaxed">
            Как только время кадра превысит {thresholdMs} мс и {multiplier.toFixed(1)}× от текущей медианы, приложение запишет снимок состояния ЦП, GPU, ОЗУ, диска, температур и активных процессов и определит причину фриза.
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={onTriggerTestStutter}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#FF6B00] text-white hover:bg-[#FF7D1A] transition-colors cursor-pointer"
            >
              <Flame className="w-3.5 h-3.5" />
              <span>Проверить фиксацию статтера</span>
            </button>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Stutter Event List */}
          <section className="lg:col-span-7 rounded-xl border border-white/[0.08] bg-[#0D0E11] overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between text-xs text-[#8E929B]">
              <span>Журнал зафиксированных статтеров</span>
              <span className="font-mono tabular-nums">{filtered.length} записей</span>
            </div>

            <div className="divide-y divide-white/[0.06] max-h-[460px] overflow-y-auto">
              {filtered.map((ev) => {
                const meta = CAUSE_META[ev.causeCategory];
                const isSelected = selectedEvent?.id === ev.id;
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => setSelectedId(ev.id)}
                    className={`w-full text-left px-4 py-3 flex items-start justify-between gap-4 transition-colors cursor-pointer ${
                      isSelected ? 'bg-white/[0.06]' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className="font-semibold"
                          style={{ color: meta.color }}
                        >
                          {ev.causeTitle}
                        </span>
                        <span className="text-white/30" aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-[#8E929B]">
                          {formatTimestamp(ev.timestamp)}
                        </span>
                        <span className="text-white/30" aria-hidden="true">·</span>
                        <span
                          className={
                            ev.severity === 'critical'
                              ? 'text-red-400'
                              : ev.severity === 'major'
                                ? 'text-amber-400'
                                : 'text-[#8E929B]'
                          }
                        >
                          {ev.severity === 'critical'
                            ? 'Критический'
                            : ev.severity === 'major'
                              ? 'Сильный'
                              : 'Умеренный'}
                        </span>
                      </div>
                      <p className="text-xs text-[#A1A7B3] line-clamp-2">
                        {ev.explanation}
                      </p>
                    </div>

                    <div className="text-right shrink-0 font-mono tabular-nums">
                      <div className="text-sm font-bold text-[#FF6B00]">
                        {ev.frameMs.toFixed(1)} мс
                      </div>
                      <div className="text-[11px] text-[#8E929B]">
                        норма {ev.baselineMs.toFixed(1)} мс
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Detailed Root-Cause Inspector */}
          {selectedEvent && (
            <section className="lg:col-span-5 rounded-xl border border-white/[0.08] bg-[#0D0E11] overflow-hidden">
              <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-[#8E929B]">
                    Разбор события · {formatTimestamp(selectedEvent.timestamp)}
                  </div>
                  <h3 className="text-sm font-semibold text-white mt-0.5">
                    {selectedEvent.causeTitle}
                  </h3>
                </div>
                <span className="text-xs font-mono text-[#8E929B]">
                  Точность: {selectedEvent.confidence}
                </span>
              </div>

              <div className="p-5 space-y-4 text-xs">
                <p className="text-white/90 leading-relaxed">
                  {selectedEvent.explanation}
                </p>

                {selectedEvent.culpritProcess && (
                  <div className="pt-3 border-t border-white/[0.07] space-y-1">
                    <div className="text-[#717784] font-medium">
                      Наиболее активный процесс в момент фриза
                    </div>
                    <div className="flex items-center justify-between font-mono tabular-nums text-white">
                      <span className="truncate">
                        {selectedEvent.culpritProcess.name} (PID{' '}
                        {selectedEvent.culpritProcess.pid})
                      </span>
                      <span className="shrink-0 ml-2">
                        {selectedEvent.culpritProcess.cpuPercent.toFixed(1)}% ЦП ·{' '}
                        {selectedEvent.culpritProcess.rssMb} МБ
                      </span>
                    </div>
                  </div>
                )}

                <div className="pt-3 border-t border-white/[0.07] space-y-2">
                  <div className="text-[#717784] font-medium">
                    Снимок телеметрии в момент статтера
                  </div>
                  <div className="grid grid-cols-2 gap-y-2 gap-x-4 font-mono tabular-nums">
                    <MetricSnapRow
                      label="ЦП (общ / пик ядра)"
                      value={`${selectedEvent.metricsAtStutter.cpuPercent}% / ${selectedEvent.metricsAtStutter.maxCorePercent}%`}
                    />
                    <MetricSnapRow
                      label="ЦП t° / частота"
                      value={`${selectedEvent.metricsAtStutter.cpuTempC}°C · ${selectedEvent.metricsAtStutter.cpuClockMHz} МГц`}
                    />
                    <MetricSnapRow
                      label="GPU / VRAM"
                      value={`${selectedEvent.metricsAtStutter.gpuPercent}% / ${selectedEvent.metricsAtStutter.vramPercent}%`}
                    />
                    <MetricSnapRow
                      label="GPU температура"
                      value={`${selectedEvent.metricsAtStutter.gpuTempC} °C`}
                    />
                    <MetricSnapRow
                      label="ОЗУ заполнено"
                      value={`${selectedEvent.metricsAtStutter.ramPercent} %`}
                    />
                    <MetricSnapRow
                      label="Диск I/O"
                      value={`${selectedEvent.metricsAtStutter.diskMbps} МБ/с · ${selectedEvent.metricsAtStutter.diskTempC}°C`}
                    />
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function MetricSnapRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-[#8E929B] font-sans text-[11px]">{label}</span>
      <span className="text-white font-semibold mt-0.5">{value}</span>
    </div>
  );
}
