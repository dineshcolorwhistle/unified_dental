import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDate } from '../../core/utils/dateUtils';
import { AppIcon } from '../ui/AppIcon';

export interface DateRange {
  startDate: string; // YYYY-MM-DD (or empty string for all)
  endDate: string;   // YYYY-MM-DD (or empty string for all)
  preset?: string;
}

export type PresetKey =
  | 'all'
  | 'today'
  | 'yesterday'
  | 'last7Days'
  | 'last30Days'
  | 'thisMonth'
  | 'lastMonth'
  | 'last3Months'
  | 'last6Months'
  | 'thisYear'
  | 'lastYear'
  | 'customRange';

export interface DateRangePickerProps {
  value: DateRange;
  onChange: (range: DateRange) => void;
  className?: string;
  style?: React.CSSProperties;
  align?: 'left' | 'right' | 'auto';
}

function toYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function calculatePresetRange(key: PresetKey): { startDate: string; endDate: string } {
  const today = new Date();
  const todayStr = toYMD(today);

  switch (key) {
    case 'all':
      return { startDate: '', endDate: '' };

    case 'today':
      return { startDate: todayStr, endDate: todayStr };

    case 'yesterday': {
      const y = new Date(today);
      y.setDate(today.getDate() - 1);
      const yStr = toYMD(y);
      return { startDate: yStr, endDate: yStr };
    }

    case 'last7Days': {
      const d = new Date(today);
      d.setDate(today.getDate() - 6);
      return { startDate: toYMD(d), endDate: todayStr };
    }

    case 'last30Days': {
      const d = new Date(today);
      d.setDate(today.getDate() - 29);
      return { startDate: toYMD(d), endDate: todayStr };
    }

    case 'thisMonth': {
      const s = new Date(today.getFullYear(), today.getMonth(), 1);
      const e = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      return { startDate: toYMD(s), endDate: toYMD(e) };
    }

    case 'lastMonth': {
      const s = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const e = new Date(today.getFullYear(), today.getMonth(), 0);
      return { startDate: toYMD(s), endDate: toYMD(e) };
    }

    case 'last3Months': {
      const s = new Date(today.getFullYear(), today.getMonth() - 2, 1);
      const e = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      return { startDate: toYMD(s), endDate: toYMD(e) };
    }

    case 'last6Months': {
      const s = new Date(today.getFullYear(), today.getMonth() - 5, 1);
      const e = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      return { startDate: toYMD(s), endDate: toYMD(e) };
    }

    case 'thisYear': {
      return {
        startDate: `${today.getFullYear()}-01-01`,
        endDate: `${today.getFullYear()}-12-31`,
      };
    }

    case 'lastYear': {
      const prevYear = today.getFullYear() - 1;
      return {
        startDate: `${prevYear}-01-01`,
        endDate: `${prevYear}-12-31`,
      };
    }

    default:
      return { startDate: '', endDate: '' };
  }
}

export const DateRangePicker: React.FC<DateRangePickerProps> = ({
  value,
  onChange,
  className = '',
  style,
  align = 'auto',
}) => {
  const { i18n } = useTranslation();
  const isSpanish = i18n.language?.startsWith('es');
  const locale = isSpanish ? 'es-MX' : 'en-US';

  const [isOpen, setIsOpen] = useState(false);
  const [activePreset, setActivePreset] = useState<PresetKey>(() => {
    if (!value.startDate && !value.endDate) {
      return 'all';
    }
    return (value.preset as PresetKey) || 'customRange';
  });

  const [customStartDate, setCustomStartDate] = useState<string>(() => value.startDate || toYMD(new Date()));
  const [customEndDate, setCustomEndDate] = useState<string>(() => value.endDate || toYMD(new Date()));
  const [computedAlign, setComputedAlign] = useState<'left' | 'right'>('left');

  const containerRef = useRef<HTMLDivElement>(null);

  // Sync external changes
  useEffect(() => {
    if (!value.startDate && !value.endDate) {
      setActivePreset('all');
    } else if (value.preset) {
      setActivePreset(value.preset as PresetKey);
    }
    if (value.startDate) setCustomStartDate(value.startDate);
    if (value.endDate) setCustomEndDate(value.endDate);
  }, [value.startDate, value.endDate, value.preset]);

  // Viewport detection to eliminate right/left overflow
  useEffect(() => {
    if (isOpen && containerRef.current) {
      if (align === 'right') {
        setComputedAlign('right');
      } else if (align === 'left') {
        setComputedAlign('left');
      } else {
        const rect = containerRef.current.getBoundingClientRect();
        // If placing left-aligned popover (230px wide) would cross screen boundary, anchor right
        if (rect.left + 240 > window.innerWidth || window.innerWidth - rect.right < 120) {
          setComputedAlign('right');
        } else {
          setComputedAlign('left');
        }
      }
    }
  }, [isOpen, align]);

  // Close on click outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const presets: { key: PresetKey; label: string }[] = useMemo(() => [
    { key: 'all', label: isSpanish ? 'Todas las Fechas (ALL)' : 'All Dates (ALL)' },
    { key: 'today', label: isSpanish ? 'Hoy' : 'Today' },
    { key: 'yesterday', label: isSpanish ? 'Ayer' : 'Yesterday' },
    { key: 'last7Days', label: isSpanish ? 'Últimos 7 Días' : 'Last 7 Days' },
    { key: 'last30Days', label: isSpanish ? 'Últimos 30 Días' : 'Last 30 Days' },
    { key: 'thisMonth', label: isSpanish ? 'Este Mes' : 'This Month' },
    { key: 'lastMonth', label: isSpanish ? 'Mes Pasado' : 'Last Month' },
    { key: 'last3Months', label: isSpanish ? 'Últimos 3 Meses' : 'Last 3 Months' },
    { key: 'last6Months', label: isSpanish ? 'Últimos 6 Meses' : 'Last 6 Months' },
    { key: 'thisYear', label: isSpanish ? 'Este Año' : 'This Year' },
    { key: 'lastYear', label: isSpanish ? 'Año Pasado' : 'Last Year' },
    { key: 'customRange', label: isSpanish ? 'Rango Personalizado' : 'Custom Range' },
  ], [isSpanish]);

  const handleSelectPreset = (key: PresetKey) => {
    if (key === 'customRange') {
      setActivePreset('customRange');
      setCustomStartDate(value.startDate || toYMD(new Date()));
      setCustomEndDate(value.endDate || toYMD(new Date()));
      return;
    }

    const range = calculatePresetRange(key);
    setActivePreset(key);
    onChange({ ...range, preset: key });
    setIsOpen(false);
  };

  const handleApplyCustomRange = () => {
    if (!customStartDate || !customEndDate) return;
    let s = customStartDate;
    let e = customEndDate;
    if (s > e) {
      s = customEndDate;
      e = customStartDate;
    }
    setActivePreset('customRange');
    onChange({ startDate: s, endDate: e, preset: 'customRange' });
    setIsOpen(false);
  };

  // Formatted trigger label
  const formattedDisplay = useMemo(() => {
    if (!value.startDate && !value.endDate) {
      return 'ALL';
    }
    if (value.startDate && value.endDate) {
      if (value.startDate === value.endDate) {
        return formatDate(value.startDate, { locale });
      }
      return `${formatDate(value.startDate, { locale })} ${isSpanish ? 'a' : 'to'} ${formatDate(value.endDate, { locale })}`;
    }
    if (value.startDate) {
      return `${isSpanish ? 'Desde' : 'From'} ${formatDate(value.startDate, { locale })}`;
    }
    return 'ALL';
  }, [value.startDate, value.endDate, isSpanish, locale]);

  return (
    <div ref={containerRef} style={style} className={`relative inline-block ${className}`.trim()}>
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`inline-flex items-center justify-between gap-2 min-h-[40px] px-3 py-1.5 rounded-md border bg-bento-input text-light-on-surface font-label text-body-sm transition-all duration-state-change ${
          isOpen
            ? 'border-light-primary ring-2 ring-light-primary/20'
            : 'border-hairline-border hover:border-light-primary/40'
        }`}
      >
        <span className="flex items-center gap-2 overflow-hidden">
          <AppIcon name="calendar_today" size="sm" className="text-light-primary shrink-0" />
          <span
            className={`truncate ${
              !value.startDate && !value.endDate ? 'font-semibold font-mono' : 'font-medium'
            }`}
          >
            {formattedDisplay}
          </span>
        </span>
        <AppIcon
          name="expand_more"
          size="sm"
          className={`text-light-on-surface-variant shrink-0 transition-transform duration-state-change ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {/* Popover Dropdown */}
      {isOpen && (
        <div
          className={`absolute top-[calc(100%+8px)] ${
            computedAlign === 'right' ? 'right-0' : 'left-0'
          } z-[1050] w-[240px] max-w-[calc(100vw-24px)] bg-bento-dropdown border border-hairline-border rounded-xl shadow-bento-lg p-2 flex flex-col gap-1`}
        >
          {/* Preset Buttons */}
          <div className="flex flex-col gap-0.5 max-h-[280px] overflow-y-auto">
            {presets.map((preset) => {
              const isActive = activePreset === preset.key;
              return (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => handleSelectPreset(preset.key)}
                  className={`w-full px-3 py-1.5 rounded-md font-label text-body-sm text-left flex items-center justify-between gap-2 transition-colors duration-state-change ${
                    isActive
                      ? 'bg-light-primary text-light-on-primary font-semibold shadow-bento'
                      : 'text-light-on-surface hover:bg-slate-well font-medium'
                  }`}
                >
                  <span>{preset.label}</span>
                  {isActive && <AppIcon name="check" size="sm" />}
                </button>
              );
            })}
          </div>

          {/* Custom Range Expansion */}
          {activePreset === 'customRange' && (
            <div className="pt-2.5 mt-1 border-t border-hairline-border flex flex-col gap-2 px-1 pb-1">
              <div>
                <label className="block font-label text-[11px] font-semibold text-light-on-surface-variant mb-1">
                  {isSpanish ? 'Desde:' : 'From:'}
                </label>
                <input
                  type="date"
                  className="ui-input !min-h-[34px] text-label-md px-2.5 py-1"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                />
              </div>
              <div>
                <label className="block font-label text-[11px] font-semibold text-light-on-surface-variant mb-1">
                  {isSpanish ? 'Hasta:' : 'To:'}
                </label>
                <input
                  type="date"
                  className="ui-input !min-h-[34px] text-label-md px-2.5 py-1"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                />
              </div>
              <button
                type="button"
                onClick={handleApplyCustomRange}
                className="ui-btn-primary !min-h-[34px] w-full text-label-md mt-0.5"
              >
                {isSpanish ? 'Aplicar' : 'Apply'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
