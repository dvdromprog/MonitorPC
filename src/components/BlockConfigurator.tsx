import { useState } from 'react';
import { HelpCircle, RotateCcw } from 'lucide-react';
import type { OverlayConfig } from '../types/overlayConfig.ts';

export type ConfigSectionId = 'gpu' | 'cpu' | 'ram' | 'disk' | 'fps';

interface BlockConfiguratorProps {
  section: ConfigSectionId;
  draft: OverlayConfig;
  hardwareSubtitle: string;
  changedCount: number;
  onChangeDraft: (updater: (prev: OverlayConfig) => OverlayConfig) => void;
  onApply: () => void;
  onCancel: () => void;
  onResetDefaults: () => void;
}

export function BlockConfigurator({
  section,
  draft,
  hardwareSubtitle,
  changedCount,
  onChangeDraft,
  onApply,
  onCancel,
  onResetDefaults,
}: BlockConfiguratorProps) {
  const [hintOpen, setHintOpen] = useState<string | null>(null);

  const sectionTitle =
    section === 'gpu'
      ? 'Видеокарта'
      : section === 'cpu'
        ? 'Процессор'
        : section === 'ram'
          ? 'ОЗУ'
          : section === 'disk'
            ? 'Монитор диска'
            : 'FPS и график кадра';

  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#0D0E11] overflow-hidden flex flex-col">
      {/* Header matching mockup Screenshots 2-5 */}
      <div className="px-5 py-4 border-b border-white/[0.08] flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-xl font-semibold text-white tracking-tight">
          {sectionTitle}
        </h2>
        <span className="text-xs font-mono text-[#8E929B] truncate">
          {hardwareSubtitle}
        </span>
      </div>

      {/* Scrollable Configurator Body */}
      <div className="divide-y divide-white/[0.07]">
        {/* Section: Показатели */}
        <div className="px-5 pt-4 pb-1">
          <div className="text-xs font-medium text-[#717784] tracking-wide pb-2">
            Показатели
          </div>

          {section === 'gpu' && (
            <div className="divide-y divide-white/[0.06]">
              <ToggleRow
                label="Показывать блок «Видеокарта»"
                checked={draft.gpu.enabled}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, gpu: { ...p.gpu, enabled: v } }))
                }
              />
              <ToggleRow
                label="Загрузка"
                checked={draft.gpu.showLoad}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, gpu: { ...p.gpu, showLoad: v } }))
                }
              />
              <ToggleRow
                label="Температура"
                checked={draft.gpu.showTemp}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, gpu: { ...p.gpu, showTemp: v } }))
                }
              />
              <ToggleRow
                label="Частота"
                checked={draft.gpu.showClock}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, gpu: { ...p.gpu, showClock: v } }))
                }
              />
              <ToggleRow
                label="Напряжение"
                checked={draft.gpu.showVoltage}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, gpu: { ...p.gpu, showVoltage: v } }))
                }
              />
              <ToggleRow
                label="Потребление"
                checked={draft.gpu.showPower}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, gpu: { ...p.gpu, showPower: v } }))
                }
              />
              <ToggleRow
                label="Обороты вент."
                checked={draft.gpu.showFanRpm}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, gpu: { ...p.gpu, showFanRpm: v } }))
                }
              />
              <ToggleRow
                label="Обороты вент. в %"
                checked={draft.gpu.showFanPercent}
                onChange={(v) =>
                  onChangeDraft((p) => ({
                    ...p,
                    gpu: { ...p.gpu, showFanPercent: v },
                  }))
                }
              />
              <ToggleRow
                label="Температура Hotspot"
                checked={draft.gpu.showHotspotTemp}
                onChange={(v) =>
                  onChangeDraft((p) => ({
                    ...p,
                    gpu: { ...p.gpu, showHotspotTemp: v },
                  }))
                }
              />
              <ToggleRow
                label="Температура памяти"
                checked={draft.gpu.showMemTemp}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, gpu: { ...p.gpu, showMemTemp: v } }))
                }
              />
              <ToggleRow
                label="Память GPU"
                checked={draft.gpu.showMemClock}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, gpu: { ...p.gpu, showMemClock: v } }))
                }
              />
              <ToggleRow
                label="Видеопамять"
                checked={draft.gpu.showVram}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, gpu: { ...p.gpu, showVram: v } }))
                }
              />
            </div>
          )}

          {section === 'cpu' && (
            <div className="divide-y divide-white/[0.06]">
              <ToggleRow
                label="Показывать блок «Процессор»"
                checked={draft.cpu.enabled}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, cpu: { ...p.cpu, enabled: v } }))
                }
              />
              <ToggleRow
                label="Загрузка"
                checked={draft.cpu.showLoad}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, cpu: { ...p.cpu, showLoad: v } }))
                }
              />
              <ToggleRow
                label="Температура"
                checked={draft.cpu.showTemp}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, cpu: { ...p.cpu, showTemp: v } }))
                }
              />
              <ToggleRow
                label="Частота"
                checked={draft.cpu.showClock}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, cpu: { ...p.cpu, showClock: v } }))
                }
              />
              <ToggleRow
                label="Потребление"
                checked={draft.cpu.showPower}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, cpu: { ...p.cpu, showPower: v } }))
                }
              />
              <ToggleRow
                label="Напряжение"
                checked={draft.cpu.showVoltage}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, cpu: { ...p.cpu, showVoltage: v } }))
                }
              />
              <ToggleRow
                label="Поядерная нагрузка"
                checked={draft.cpu.showPerCore}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, cpu: { ...p.cpu, showPerCore: v } }))
                }
              />
            </div>
          )}

          {section === 'ram' && (
            <div className="divide-y divide-white/[0.06]">
              <ToggleRow
                label="Показывать блок «ОЗУ»"
                checked={draft.ram.enabled}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, ram: { ...p.ram, enabled: v } }))
                }
              />
              <ToggleRow
                label="Использовано (ГБ)"
                checked={draft.ram.showUsed}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, ram: { ...p.ram, showUsed: v } }))
                }
              />
              <ToggleRow
                label="Загрузка (%)"
                checked={draft.ram.showLoad}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, ram: { ...p.ram, showLoad: v } }))
                }
              />
              <ToggleRow
                label="Скорость (МГц)"
                checked={draft.ram.showSpeed}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, ram: { ...p.ram, showSpeed: v } }))
                }
              />
              <ToggleRow
                label="Кэш операционной системы"
                checked={draft.ram.showCached}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, ram: { ...p.ram, showCached: v } }))
                }
              />
            </div>
          )}

          {section === 'disk' && (
            <div className="divide-y divide-white/[0.06]">
              <ToggleRow
                label="Показывать блок «Диск»"
                checked={draft.disk.enabled}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, disk: { ...p.disk, enabled: v } }))
                }
              />
              <ToggleRow
                label="Занятый объём (ГБ)"
                checked={draft.disk.showSpace}
                onChange={(v) =>
                  onChangeDraft((p) => ({
                    ...p,
                    disk: { ...p.disk, showSpace: v },
                  }))
                }
              />
              <ToggleRow
                label="Заполнение (%)"
                checked={draft.disk.showUsagePercent}
                onChange={(v) =>
                  onChangeDraft((p) => ({
                    ...p,
                    disk: { ...p.disk, showUsagePercent: v },
                  }))
                }
              />
              <ToggleRow
                label="Скорость чтения (МБ/с)"
                checked={draft.disk.showReadSpeed}
                onChange={(v) =>
                  onChangeDraft((p) => ({
                    ...p,
                    disk: { ...p.disk, showReadSpeed: v },
                  }))
                }
              />
              <ToggleRow
                label="Скорость записи (МБ/с)"
                checked={draft.disk.showWriteSpeed}
                onChange={(v) =>
                  onChangeDraft((p) => ({
                    ...p,
                    disk: { ...p.disk, showWriteSpeed: v },
                  }))
                }
              />
              <ToggleRow
                label="Температура диска"
                checked={draft.disk.showTemp}
                onChange={(v) =>
                  onChangeDraft((p) => ({
                    ...p,
                    disk: { ...p.disk, showTemp: v },
                  }))
                }
              />
            </div>
          )}

          {section === 'fps' && (
            <div className="divide-y divide-white/[0.06]">
              <ToggleRow
                label="Показывать блок «FPS»"
                checked={draft.fps.enabled}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, fps: { ...p.fps, enabled: v } }))
                }
              />
              <ToggleRow
                label="Средний FPS (AVG)"
                checked={draft.fps.showAvg}
                onChange={(v) =>
                  onChangeDraft((p) => ({ ...p, fps: { ...p.fps, showAvg: v } }))
                }
              />
              <ToggleRow
                label="1% Low"
                checked={draft.fps.showOnePercentLow}
                onChange={(v) =>
                  onChangeDraft((p) => ({
                    ...p,
                    fps: { ...p.fps, showOnePercentLow: v },
                  }))
                }
              />
              <ToggleRow
                label="0.1% Low"
                checked={draft.fps.showPointOneLow}
                onChange={(v) =>
                  onChangeDraft((p) => ({
                    ...p,
                    fps: { ...p.fps, showPointOneLow: v },
                  }))
                }
              />
              <ToggleRow
                label="Задержка (Latency)"
                checked={draft.fps.showLatency}
                onChange={(v) =>
                  onChangeDraft((p) => ({
                    ...p,
                    fps: { ...p.fps, showLatency: v },
                  }))
                }
              />
              <ToggleRow
                label="Активное окно / процесс"
                checked={draft.fps.showWindowName}
                onChange={(v) =>
                  onChangeDraft((p) => ({
                    ...p,
                    fps: { ...p.fps, showWindowName: v },
                  }))
                }
              />
              <ToggleRow
                label="График времени кадра (ms)"
                checked={draft.fps.showFrameGraph}
                onChange={(v) =>
                  onChangeDraft((p) => ({
                    ...p,
                    fps: { ...p.fps, showFrameGraph: v },
                  }))
                }
              />
              <ToggleRow
                label="Фиксировать и анализировать статтеры"
                checked={draft.fps.stutterRecordingEnabled}
                onChange={(v) =>
                  onChangeDraft((p) => ({
                    ...p,
                    fps: { ...p.fps, stutterRecordingEnabled: v },
                  }))
                }
              />
              <ToggleRow
                label="Счётчик статтеров в оверлее"
                checked={draft.fps.showStuttersInHud}
                onChange={(v) =>
                  onChangeDraft((p) => ({
                    ...p,
                    fps: { ...p.fps, showStuttersInHud: v },
                  }))
                }
              />
            </div>
          )}
        </div>

        {/* Section: Внешний вид */}
        <div className="px-5 pt-4 pb-2">
          <div className="text-xs font-medium text-[#717784] tracking-wide pb-2">
            Внешний вид
          </div>

          {section !== 'fps' ? (
            <div className="divide-y divide-white/[0.06]">
              <ColorRow
                label="Цвет заголовка"
                value={draft[section].headerColor}
                onChange={(c) =>
                  onChangeDraft((p) => ({
                    ...p,
                    [section]: { ...p[section], headerColor: c },
                  }))
                }
              />
              <ColorRow
                label="Цвет подписей"
                value={draft[section].labelColor}
                onChange={(c) =>
                  onChangeDraft((p) => ({
                    ...p,
                    [section]: { ...p[section], labelColor: c },
                  }))
                }
              />
              <ColorRow
                label="Цвет значений"
                value={draft[section].valueColor}
                onChange={(c) =>
                  onChangeDraft((p) => ({
                    ...p,
                    [section]: { ...p[section], valueColor: c },
                  }))
                }
              />
              <TextRow
                label="Пользовательское название"
                value={draft[section].customName}
                placeholder="Название блока..."
                onChange={(v) =>
                  onChangeDraft((p) => ({
                    ...p,
                    [section]: { ...p[section], customName: v },
                  }))
                }
              />
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              <ColorRow
                label="Цвет счётчика FPS"
                value={draft.fps.fpsColor}
                onChange={(c) =>
                  onChangeDraft((p) => ({
                    ...p,
                    fps: { ...p.fps, fpsColor: c },
                  }))
                }
              />
              <ColorRow
                label="Цвет графика кадра"
                value={draft.fps.graphColor}
                onChange={(c) =>
                  onChangeDraft((p) => ({
                    ...p,
                    fps: { ...p.fps, graphColor: c },
                  }))
                }
              />
              <TextRow
                label="Имя окна (пусто = авто)"
                value={draft.fps.customWindowName}
                placeholder="Автоопределение процесса"
                onChange={(v) =>
                  onChangeDraft((p) => ({
                    ...p,
                    fps: { ...p.fps, customWindowName: v },
                  }))
                }
              />
            </div>
          )}
        </div>

        {/* Section: Пороги предупреждений */}
        {section !== 'fps' && (
          <div className="px-5 pt-4 pb-3">
            <div className="text-xs font-medium text-[#717784] tracking-wide pb-2">
              Пороги предупреждений
            </div>

            <div className="divide-y divide-white/[0.06]">
              <div className="py-3.5 flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <span className="text-sm text-white/90">
                    {section === 'gpu'
                      ? 'Цветовая индикация загрузки GPU'
                      : section === 'cpu'
                        ? 'Цветовая индикация загрузки ЦП'
                        : section === 'ram'
                          ? 'Цветовая индикация заполнения ОЗУ'
                          : 'Цветовая индикация состояния диска'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setHintOpen(hintOpen === 'alert' ? null : 'alert')
                    }
                    className="text-white/40 hover:text-white/80 cursor-pointer"
                    aria-label="Подсказка по цветовой индикации"
                  >
                    <HelpCircle className="w-4 h-4" />
                  </button>
                </div>
                <OrangeToggle
                  checked={draft[section].loadColorAlert}
                  onChange={(v) =>
                    onChangeDraft((p) => ({
                      ...p,
                      [section]: { ...p[section], loadColorAlert: v },
                    }))
                  }
                />
              </div>

              {hintOpen === 'alert' && (
                <div className="py-2.5 text-xs text-[#9CA3AF]">
                  При превышении порога предупреждения значение окрашивается в янтарный цвет, а при критическом пороге — в красный.
                </div>
              )}

              {section === 'ram' ? (
                <>
                  <SliderRow
                    label="Порог предупреждения"
                    unit="%"
                    value={draft.ram.usageWarning}
                    min={50}
                    max={95}
                    onChange={(val) =>
                      onChangeDraft((p) => ({
                        ...p,
                        ram: { ...p.ram, usageWarning: val },
                      }))
                    }
                  />
                  <SliderRow
                    label="Критический порог"
                    unit="%"
                    value={draft.ram.usageCritical}
                    min={65}
                    max={99}
                    onChange={(val) =>
                      onChangeDraft((p) => ({
                        ...p,
                        ram: { ...p.ram, usageCritical: val },
                      }))
                    }
                  />
                </>
              ) : section === 'disk' ? (
                <>
                  <SliderRow
                    label="Порог заполнения"
                    unit="%"
                    value={draft.disk.usageWarning}
                    min={50}
                    max={95}
                    onChange={(val) =>
                      onChangeDraft((p) => ({
                        ...p,
                        disk: { ...p.disk, usageWarning: val },
                      }))
                    }
                  />
                  <SliderRow
                    label="Критический объём"
                    unit="%"
                    value={draft.disk.usageCritical}
                    min={65}
                    max={99}
                    onChange={(val) =>
                      onChangeDraft((p) => ({
                        ...p,
                        disk: { ...p.disk, usageCritical: val },
                      }))
                    }
                  />
                  <SliderRow
                    label="Температура предупреждения"
                    unit="°C"
                    value={draft.disk.tempWarning}
                    min={40}
                    max={75}
                    onChange={(val) =>
                      onChangeDraft((p) => ({
                        ...p,
                        disk: { ...p.disk, tempWarning: val },
                      }))
                    }
                  />
                  <SliderRow
                    label="Температура критическая"
                    unit="°C"
                    value={draft.disk.tempCritical}
                    min={50}
                    max={85}
                    onChange={(val) =>
                      onChangeDraft((p) => ({
                        ...p,
                        disk: { ...p.disk, tempCritical: val },
                      }))
                    }
                  />
                </>
              ) : (
                <>
                  <SliderRow
                    label="Температура предупреждения"
                    unit="°C"
                    value={draft[section].tempWarning}
                    min={50}
                    max={95}
                    onChange={(val) =>
                      onChangeDraft((p) => ({
                        ...p,
                        [section]: { ...p[section], tempWarning: val },
                      }))
                    }
                  />
                  <SliderRow
                    label="Температура критическая"
                    unit="°C"
                    value={draft[section].tempCritical}
                    min={60}
                    max={105}
                    onChange={(val) =>
                      onChangeDraft((p) => ({
                        ...p,
                        [section]: { ...p[section], tempCritical: val },
                      }))
                    }
                  />
                </>
              )}
            </div>
          </div>
        )}

        {section === 'fps' && (
          <div className="px-5 pt-4 pb-3">
            <div className="text-xs font-medium text-[#717784] tracking-wide pb-2">
              Параметры фиксации статтеров
            </div>
            <div className="divide-y divide-white/[0.06]">
              <SliderRow
                label="Порог статтера"
                unit="мс"
                value={draft.fps.stutterThresholdMs}
                min={16}
                max={100}
                onChange={(val) =>
                  onChangeDraft((p) => ({
                    ...p,
                    fps: { ...p.fps, stutterThresholdMs: val },
                  }))
                }
              />
              <SliderRow
                label="Множитель от нормы"
                unit="×"
                value={draft.fps.stutterMultiplier}
                min={1.5}
                max={4.0}
                step={0.5}
                onChange={(val) =>
                  onChangeDraft((p) => ({
                    ...p,
                    fps: { ...p.fps, stutterMultiplier: val },
                  }))
                }
              />
            </div>
          </div>
        )}
      </div>

      {/* Bottom Sticky Action Bar matching mockup */}
      <div className="px-5 py-3.5 border-t border-white/[0.08] bg-[#0B0C0E] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-sm">
          <span className="text-[#8E929B]">
            Изменено{' '}
            <strong className="font-mono tabular-nums text-white ml-1">
              {changedCount}
            </strong>
          </span>
          <button
            type="button"
            onClick={onResetDefaults}
            className="inline-flex items-center gap-1 text-xs text-[#717784] hover:text-white transition-colors cursor-pointer"
            title="Сбросить настройки по умолчанию"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Сброс</span>
          </button>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={changedCount === 0}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-white/[0.14] text-white/90 hover:bg-white/[0.06] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={onApply}
            disabled={changedCount === 0}
            className={`px-4 py-2 text-sm font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
              changedCount > 0
                ? 'bg-[#FF6B00] border-[#FF6B00] text-white hover:bg-[#FF7D1A]'
                : 'border-white/[0.1] bg-white/[0.04] text-[#717784]'
            }`}
          >
            Применить
          </button>
        </div>
      </div>
    </div>
  );
}

function OrangeToggle({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6B00] ${
        checked ? 'bg-[#FF6B00]' : 'bg-[#2A2D35]'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-150 mt-0.5 ${
          checked ? 'translate-x-5.5' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="py-3.5 flex items-center justify-between gap-4">
      <span className="text-sm text-white/90">{label}</span>
      <OrangeToggle checked={checked} onChange={onChange} />
    </div>
  );
}

function ColorRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
}) {
  return (
    <div className="py-3.5 flex items-center justify-between gap-4">
      <span className="text-sm text-white/90">{label}</span>
      <div className="flex items-center gap-2.5">
        <label className="relative w-8 h-8 rounded-lg overflow-hidden border border-white/[0.15] cursor-pointer shrink-0">
          <input
            type="color"
            value={/^#[0-9A-Fa-f]{6}$/.test(value) ? value : '#FFFFFF'}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            aria-label={label}
          />
          <span
            className="block w-full h-full"
            style={{ backgroundColor: value }}
          />
        </label>
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          maxLength={7}
          className="w-28 px-3 py-1.5 rounded-lg border border-white/[0.14] bg-[#14161B] text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#FF6B00]"
          aria-label={`${label} HEX`}
        />
      </div>
    </div>
  );
}

function TextRow({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  onChange: (val: string) => void;
}) {
  return (
    <div className="py-3.5 flex items-center justify-between gap-4">
      <span className="text-sm text-white/90">{label}</span>
      <input
        type="text"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-44 sm:w-52 px-3 py-1.5 rounded-lg border border-white/[0.14] bg-[#14161B] text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-[#FF6B00]"
      />
    </div>
  );
}

function SliderRow({
  label,
  unit,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (val: number) => void;
}) {
  const pct = Math.min(100, Math.max(0, ((value - min) / Math.max(1e-3, max - min)) * 100));

  return (
    <div className="py-3.5 flex items-center justify-between gap-4">
      <span className="text-sm text-white/90 max-w-[160px] leading-snug">
        {label}
      </span>

      <div className="flex items-center gap-4 flex-1 max-w-[240px] justify-end">
        <div className="relative flex-1 pt-1 pb-3">
          <div className="relative h-1.5 rounded-full bg-[#2A2D35]">
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-[#FF6B00]"
              style={{ width: `${pct}%` }}
            />
          </div>
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => onChange(Number(e.target.value))}
            aria-label={label}
            className="absolute inset-x-0 top-0 w-full h-4 opacity-0 cursor-pointer z-10"
          />
          <div
            className="pointer-events-none absolute top-0 w-2.5 h-3.5 rounded-xs bg-white shadow-sm -translate-x-1/2"
            style={{ left: `${pct}%` }}
          />
          {/* Tick marks under slider matching Screenshot 5 */}
          <div className="mt-2 flex justify-between px-0.5" aria-hidden="true">
            {Array.from({ length: 11 }).map((_, idx) => (
              <span key={idx} className="w-px h-1.5 bg-white/20" />
            ))}
          </div>
        </div>

        <span className="w-14 text-right font-mono tabular-nums text-sm text-white shrink-0">
          {step < 1 ? value.toFixed(1) : value} {unit}
        </span>
      </div>
    </div>
  );
}
