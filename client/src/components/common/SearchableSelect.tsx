import React, { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { AppIcon } from '../ui/AppIcon';

export interface SearchableSelectOption {
  value: string;
  label: string;
  selectedLabel?: string;
  sublabel?: string;
  group?: string;
  badge?: string;
  badgeBg?: string;
  badgeColor?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
}

export interface SearchableSelectProps {
  options: SearchableSelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  compact?: boolean;
  triggerStyle?: React.CSSProperties;
  icon?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export const SearchableSelect: React.FC<SearchableSelectProps> = ({
  options,
  value,
  onChange,
  placeholder,
  searchPlaceholder,
  disabled = false,
  compact = false,
  triggerStyle,
  icon,
  className = '',
  style,
}) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [isPositioned, setIsPositioned] = useState(false);
  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    minWidth: number;
    maxWidth: number;
    listMaxHeight: number;
    dropUp: boolean;
  }>({
    left: 0,
    minWidth: 180,
    maxWidth: 420,
    listMaxHeight: 240,
    dropUp: false,
  });
  const wrapperRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value],
  );

  const filteredOptions = useMemo(() => {
    if (!search.trim()) return options;
    const term = search.toLowerCase().trim();
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(term) ||
        opt.value.toLowerCase().includes(term) ||
        (opt.sublabel && opt.sublabel.toLowerCase().includes(term)) ||
        (opt.group && opt.group.toLowerCase().includes(term)),
    );
  }, [options, search]);

  const calculatePosition = useCallback(() => {
    if (!wrapperRef.current) return;
    const rect = wrapperRef.current.getBoundingClientRect();

    // Auto-close if trigger completely scrolled outside the viewport
    if (
      rect.bottom < 0 ||
      rect.top > window.innerHeight ||
      rect.right < 0 ||
      rect.left > window.innerWidth
    ) {
      setIsOpen(false);
      setIsPositioned(false);
      setSearch('');
      return;
    }

    const spaceBelow = Math.max(0, window.innerHeight - rect.bottom - 10);
    const spaceAbove = Math.max(0, rect.top - 10);
    const shouldDropUp = spaceBelow < 240 && spaceAbove > spaceBelow;
    const availableHeight = shouldDropUp ? spaceAbove : spaceBelow;
    const listMaxHeight = Math.max(110, Math.min(240, availableHeight - 58));

    const maxWidth = Math.min(420, Math.max(160, window.innerWidth - 16));
    const minWidth = Math.min(rect.width, maxWidth);
    if (dropdownRef.current) {
      dropdownRef.current.style.minWidth = `${minWidth}px`;
      dropdownRef.current.style.maxWidth = `${maxWidth}px`;
    }
    const measuredWidth = dropdownRef.current
      ? Math.min(Math.max(dropdownRef.current.offsetWidth, minWidth), maxWidth)
      : minWidth;

    let left = rect.left;
    if (left + measuredWidth > window.innerWidth - 8) {
      left = rect.right - measuredWidth;
    }
    left = Math.max(8, Math.min(left, window.innerWidth - measuredWidth - 8));

    setCoords({
      top: shouldDropUp ? undefined : rect.bottom + 6,
      bottom: shouldDropUp ? window.innerHeight - rect.top + 6 : undefined,
      left,
      minWidth,
      maxWidth,
      listMaxHeight,
      dropUp: shouldDropUp,
    });
    setIsPositioned(true);
  }, []);

  // Compute portal coordinates synchronously before paint when opened or filtered list changes
  useLayoutEffect(() => {
    if (isOpen) {
      calculatePosition();
    } else {
      setIsPositioned(false);
    }
  }, [isOpen, filteredOptions.length, calculatePosition]);

  // Keep aligned with trigger on scroll or resize
  useEffect(() => {
    if (!isOpen) return;

    const handleScroll = (event: Event) => {
      if (dropdownRef.current && dropdownRef.current.contains(event.target as Node)) {
        return;
      }
      calculatePosition();
    };

    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', calculatePosition);

    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', calculatePosition);
    };
  }, [isOpen, calculatePosition]);

  // Close dropdown on click outside (covering both trigger wrapper and portaled menu)
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(target) &&
        (!dropdownRef.current || !dropdownRef.current.contains(target))
      ) {
        setIsOpen(false);
        setIsPositioned(false);
        setSearch('');
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Focus search input when dropdown opens without jumping scroll
  useEffect(() => {
    if (isOpen && searchInputRef.current) {
      const timer = window.setTimeout(() => {
        searchInputRef.current?.focus({ preventScroll: true });
      }, 30);
      return () => window.clearTimeout(timer);
    }
  }, [isOpen]);

  // Handle escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
        setIsPositioned(false);
        setSearch('');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // Group filtered options if groups exist
  const groupedOptions = useMemo(() => {
    const hasGroups = filteredOptions.some((opt) => opt.group);
    if (!hasGroups) return null;

    const groups: Record<string, SearchableSelectOption[]> = {};
    for (const opt of filteredOptions) {
      const groupName = opt.group || 'General';
      if (!groups[groupName]) {
        groups[groupName] = [];
      }
      groups[groupName].push(opt);
    }
    return groups;
  }, [filteredOptions]);

  const handleSelect = (val: string) => {
    onChange(val);
    setIsOpen(false);
    setIsPositioned(false);
    setSearch('');
  };

  const renderOptionRow = (opt: SearchableSelectOption) => {
    const isSelected = opt.value === value;
    const isDisabled = !!opt.disabled;
    return (
      <button
        key={opt.value}
        type="button"
        disabled={isDisabled}
        onClick={() => !isDisabled && handleSelect(opt.value)}
        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-left font-body text-body-sm transition-colors duration-state-change ${
          isSelected
            ? 'bg-light-primary-container text-light-on-primary-container font-semibold'
            : 'text-light-on-surface hover:bg-slate-well'
        } ${isDisabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}`}
      >
        <div className="flex items-center gap-2 overflow-hidden flex-1 min-w-0">
          {opt.icon}
          <span className="truncate flex-1 min-w-0">{opt.label}</span>
          {opt.badge && (
            <span
              className="px-1.5 py-0.5 rounded-sm font-mono text-[10px] font-bold shrink-0"
              style={{
                backgroundColor: opt.badgeBg || 'var(--ui-bg-well)',
                color: opt.badgeColor || (isSelected ? 'var(--ui-on-primary-container)' : 'var(--ui-text-muted)'),
                border: opt.badgeColor ? `1px solid ${opt.badgeColor}33` : '1px solid var(--ui-border-hairline)',
              }}
            >
              {opt.badge}
            </span>
          )}
        </div>
        {isSelected && <AppIcon name="check" size="sm" className="text-light-primary shrink-0" />}
      </button>
    );
  };

  const dropdownMenu = isOpen ? (
    <div
      ref={dropdownRef}
      className="fixed bg-bento-dropdown rounded-xl border border-hairline-border shadow-bento-lg overflow-hidden flex flex-col"
      style={{
        top: coords.top !== undefined ? `${coords.top}px` : 'auto',
        bottom: coords.bottom !== undefined ? `${coords.bottom}px` : 'auto',
        left: `${coords.left}px`,
        right: 'auto',
        minWidth: `${coords.minWidth}px`,
        maxWidth: `${coords.maxWidth}px`,
        zIndex: 100000,
        visibility: isPositioned ? 'visible' : 'hidden',
      }}
    >
      {/* Search Input Bar */}
      <div className="px-2.5 py-2 border-b border-hairline-border bg-light-surface-container-low flex items-center gap-2">
        <AppIcon name="search" size="sm" className="text-light-on-surface-variant shrink-0" />
        <input
          ref={searchInputRef}
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={searchPlaceholder || t('common.search')}
          className="w-full bg-transparent border-0 outline-none focus:ring-0 p-0 text-body-sm text-light-on-surface placeholder:text-light-on-surface-variant"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            aria-label={t('common.close', 'Clear')}
            className="p-0.5 rounded-sm text-light-on-surface-variant hover:text-light-on-surface flex items-center justify-center"
          >
            <AppIcon name="close" size="xs" />
          </button>
        )}
      </div>

      {/* Options List */}
      <div className="overflow-y-auto p-1.5 space-y-0.5" style={{ maxHeight: `${coords.listMaxHeight}px` }}>
        {filteredOptions.length === 0 ? (
          <div className="py-4 px-3 text-center text-label-md text-light-on-surface-variant">
            {t('common.noOptionsFound', 'No results')}
          </div>
        ) : groupedOptions ? (
          Object.entries(groupedOptions).map(([groupName, items]) => (
            <div key={groupName} className="space-y-0.5">
              <div className="px-2.5 pt-2 pb-1 font-label text-[10px] font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {groupName}
              </div>
              {items.map(renderOptionRow)}
            </div>
          ))
        ) : (
          filteredOptions.map(renderOptionRow)
        )}
      </div>
    </div>
  ) : null;

  return (
    <div
      className={`relative ${className}`.trim()}
      style={{
        ...style,
        zIndex: isOpen ? 1000 : undefined,
      }}
      ref={wrapperRef}
    >
      {/* Select Trigger */}
      <button
        type="button"
        onClick={() => !disabled && setIsOpen(!isOpen)}
        disabled={disabled}
        className={`w-full min-w-0 flex items-center justify-between gap-2 border bg-bento-input text-light-on-surface text-left transition-all duration-state-change focus:outline-none ${
          compact
            ? 'px-2 py-1 min-h-[32px] h-[32px] rounded-sm text-label-md'
            : 'px-3 py-2 min-h-[40px] rounded-md text-body-md'
        } ${
          isOpen
            ? 'border-light-primary ring-2 ring-light-primary/20'
            : 'border-hairline-border hover:border-light-primary/40'
        } ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
        style={triggerStyle}
      >
        <div className="flex items-center gap-2 overflow-hidden flex-1 min-w-0">
          {icon && (
            <span className="text-light-on-surface-variant flex items-center shrink-0">{icon}</span>
          )}
          {selectedOption ? (
            <div
              className="flex items-center gap-2 overflow-hidden flex-1 min-w-0"
              title={selectedOption.selectedLabel || selectedOption.label}
            >
              {selectedOption.icon && (
                <span className="inline-flex items-center shrink-0">{selectedOption.icon}</span>
              )}
              <span className="font-label font-semibold text-light-on-surface truncate block min-w-0 flex-1">
                {selectedOption.selectedLabel || selectedOption.label}
              </span>
              {selectedOption.badge && (
                <span
                  className="px-1.5 py-0.5 rounded-sm font-mono text-[11px] font-bold shrink-0"
                  style={{
                    backgroundColor: selectedOption.badgeBg || 'var(--ui-primary-container)',
                    color: selectedOption.badgeColor || 'var(--ui-on-primary-container)',
                    border: selectedOption.badgeColor ? `1px solid ${selectedOption.badgeColor}33` : undefined,
                  }}
                >
                  {selectedOption.badge}
                </span>
              )}
            </div>
          ) : (
            <span className="text-light-on-surface-variant truncate min-w-0 flex-1">
              {placeholder || t('common.search')}
            </span>
          )}
        </div>
        <AppIcon
          name="expand_more"
          size={compact ? 'xs' : 'md'}
          className={`text-light-on-surface-variant shrink-0 transition-transform duration-state-change ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {/* Portaled Searchable Dropdown */}
      {dropdownMenu &&
        (typeof document !== 'undefined' ? createPortal(dropdownMenu, document.body) : dropdownMenu)}
    </div>
  );
};
