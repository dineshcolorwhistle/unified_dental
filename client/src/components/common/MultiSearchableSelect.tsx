import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { AppIcon } from '../ui/AppIcon';
import { StageBadge, type StageVariant } from '../ui/StageBadge';

export interface MultiSelectOption {
  value: string;
  label: string;
  sublabel?: string;
  badge?: string;
  profession?: string;
}

export interface MultiSearchableSelectProps {
  options: MultiSelectOption[];
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const MultiSearchableSelect: React.FC<MultiSearchableSelectProps> = ({
  options,
  values,
  onChange,
  placeholder,
  searchPlaceholder,
  disabled = false,
  className = '',
  style,
}) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [dropUp, setDropUp] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Flip upward if close to bottom
  useEffect(() => {
    if (isOpen && wrapperRef.current) {
      const rect = wrapperRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      setDropUp(spaceBelow < 260 && spaceAbove > spaceBelow);
    }
  }, [isOpen]);

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false);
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

  // Focus search input
  useEffect(() => {
    if (isOpen && searchInputRef.current) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 50);
    }
  }, [isOpen]);

  // Escape key handler
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
        setSearch('');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const selectedOptions = useMemo(() => {
    return options.filter((opt) => values.includes(opt.value));
  }, [options, values]);

  const filteredOptions = useMemo(() => {
    if (!search.trim()) return options;
    const term = search.toLowerCase().trim();
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(term) ||
        (opt.sublabel && opt.sublabel.toLowerCase().includes(term)) ||
        (opt.profession && opt.profession.toLowerCase().includes(term)),
    );
  }, [options, search]);

  const toggleOption = (val: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (values.includes(val)) {
      onChange(values.filter((v) => v !== val));
    } else {
      onChange([...values, val]);
    }
  };

  const removeValue = (val: string, e: React.MouseEvent) => {
    e.stopPropagation();
    onChange(values.filter((v) => v !== val));
  };

  const getProfessionVariant = (profession?: string): StageVariant => {
    if (profession === 'Doctor') return 'blue';
    if (profession === 'Tenant Admin') return 'amber';
    if (profession === 'Lab Admin') return 'emerald';
    return 'slate';
  };

  return (
    <div
      className={`relative ${className}`.trim()}
      style={{
        ...style,
        zIndex: isOpen ? 1000 : undefined,
      }}
      ref={wrapperRef}
    >
      {/* Trigger */}
      <button
        type="button"
        onClick={() => !disabled && setIsOpen(!isOpen)}
        disabled={disabled}
        className={`w-full min-h-[40px] px-3 py-1.5 rounded-md border bg-bento-input text-light-on-surface text-body-sm text-left flex items-center justify-between gap-2 transition-all duration-state-change focus:outline-none ${
          isOpen
            ? 'border-light-primary ring-2 ring-light-primary/20'
            : 'border-hairline-border hover:border-light-primary/40'
        } ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
      >
        <div className="flex items-center flex-wrap gap-1.5 flex-1 min-w-0">
          {selectedOptions.length === 0 ? (
            <span className="text-light-on-surface-variant">
              {placeholder || t('reminders.selectUsersPlaceholder', 'Select users to assign')}
            </span>
          ) : (
            selectedOptions.map((opt) => (
              <span
                key={opt.value}
                className="inline-flex items-center gap-1 bg-light-primary-container text-light-on-primary-container border border-stage-blue-border px-2 py-0.5 rounded-sm font-label text-label-md font-semibold max-w-full"
              >
                <span className="truncate">{opt.label}</span>
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(e) => removeValue(opt.value, e)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      removeValue(opt.value, e as any);
                    }
                  }}
                  className="inline-flex items-center justify-center rounded-full hover:bg-black/10 dark:hover:bg-white/10 p-0.5 cursor-pointer"
                >
                  <AppIcon name="close" size="xs" />
                </span>
              </span>
            ))
          )}
        </div>
        <AppIcon
          name="expand_more"
          size="md"
          className={`text-light-on-surface-variant shrink-0 transition-transform duration-state-change ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div
          className={`absolute left-0 right-0 ${
            dropUp ? 'bottom-[calc(100%+6px)]' : 'top-[calc(100%+6px)]'
          } bg-bento-dropdown border border-hairline-border rounded-xl shadow-bento-lg z-[1050] overflow-hidden max-h-[280px] flex flex-col`}
        >
          {/* Search Box */}
          <div className="px-2.5 py-2 border-b border-hairline-border bg-light-surface-container-low flex items-center gap-2">
            <AppIcon name="search" size="sm" className="text-light-on-surface-variant shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={searchPlaceholder || t('common.search', 'Search...')}
              onClick={(e) => e.stopPropagation()}
              className="w-full bg-transparent border-0 outline-none focus:ring-0 p-0 text-body-sm text-light-on-surface placeholder:text-light-on-surface-variant"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="text-light-on-surface-variant hover:text-light-on-surface flex items-center"
              >
                <AppIcon name="close" size="xs" />
              </button>
            )}
          </div>

          {/* Options List */}
          <div className="overflow-y-auto max-h-[230px] p-1.5 space-y-0.5">
            {filteredOptions.length === 0 ? (
              <div className="py-4 px-3 text-center text-light-on-surface-variant text-label-md">
                {t('common.noOptionsFound', 'No options found')}
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = values.includes(opt.value);
                return (
                  <div
                    key={opt.value}
                    onClick={(e) => toggleOption(opt.value, e)}
                    className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-md cursor-pointer text-body-sm transition-colors duration-state-change ${
                      isSelected
                        ? 'bg-light-primary-container text-light-on-primary-container'
                        : 'text-light-on-surface hover:bg-slate-well'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-4 h-4 rounded-sm flex items-center justify-center shrink-0 border ${
                          isSelected
                            ? 'bg-light-primary border-light-primary text-white'
                            : 'border-hairline-border bg-bento-input'
                        }`}
                      >
                        {isSelected && <AppIcon name="check" size="xs" />}
                      </span>
                      <span className={`truncate ${isSelected ? 'font-semibold' : 'font-medium'}`}>
                        {opt.label}
                      </span>
                    </div>

                    {opt.profession && (
                      <StageBadge
                        variant={getProfessionVariant(opt.profession)}
                        size="sm"
                        bordered={false}
                      >
                        {opt.profession}
                      </StageBadge>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
