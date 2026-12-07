import React from 'react';
import { useTranslation } from 'react-i18next';
import { PatientAdvancePaymentItem } from '../../services/clinicAdvancePaymentService';
import { AppIcon, StageBadge, AlertBanner } from '../ui';

export interface AdvancePaymentSelectorProps {
  advances: PatientAdvancePaymentItem[];
  incomeType: 'APPOINTMENT' | 'INVENTORY';
  doctorName?: string | null;
  billRemainingDue: number;
  selections: Record<string, number>;
  onChange: (nextSelections: Record<string, number>) => void;
  loading?: boolean;
  disabled?: boolean;
}

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export const AdvancePaymentSelector: React.FC<AdvancePaymentSelectorProps> = ({
  advances,
  incomeType,
  doctorName,
  billRemainingDue,
  selections,
  onChange,
  loading = false,
  disabled = false,
}) => {
  const { t, i18n } = useTranslation();

  const fmtCurrency = (val: number) =>
    `$${(Number(val) || 0).toLocaleString(i18n.language?.startsWith('es') ? 'es-MX' : 'en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const fmtDate = (isoDate: string) => {
    try {
      const d = new Date(isoDate);
      if (isNaN(d.getTime())) return isoDate;
      return d.toLocaleDateString(i18n.language?.startsWith('es') ? 'es-MX' : 'en-US', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      });
    } catch {
      return isoDate;
    }
  };

  const billCapacity = Math.max(0, round2(billRemainingDue));

  const totalAvailable = round2(
    advances.reduce((sum, adv) => sum + Number(adv.balanceRemaining || 0), 0),
  );

  const totalSelected = round2(
    advances.reduce((sum, adv) => {
      const sel = selections[adv.id];
      return sum + (sel && sel > 0 ? Number(sel) : 0);
    }, 0),
  );

  const remainingBillPayable = Math.max(0, round2(billCapacity - totalSelected));
  const remainingAdvanceTotal = Math.max(0, round2(totalAvailable - totalSelected));

  const handleToggleAdvance = (adv: PatientAdvancePaymentItem) => {
    if (disabled) return;
    const isSelected = Object.prototype.hasOwnProperty.call(selections, adv.id);
    if (isSelected) {
      const next = { ...selections };
      delete next[adv.id];
      onChange(next);
      return;
    }

    const otherSelected = round2(
      advances.reduce((sum, item) => {
        if (item.id === adv.id) return sum;
        return sum + (selections[item.id] ? Number(selections[item.id]) : 0);
      }, 0),
    );
    const availableForThis = round2(Number(adv.balanceRemaining || 0));
    const uncoveredBill = Math.max(0, round2(billCapacity - otherSelected));
    const defaultApply = round2(Math.min(availableForThis, uncoveredBill));

    if (defaultApply <= 0) return;

    onChange({
      ...selections,
      [adv.id]: defaultApply,
    });
  };

  const handleAmountChange = (adv: PatientAdvancePaymentItem, rawValue: string) => {
    if (disabled) return;
    const parsed = parseFloat(rawValue);
    if (isNaN(parsed) || parsed <= 0) {
      onChange({
        ...selections,
        [adv.id]: 0,
      });
      return;
    }

    const otherSelected = round2(
      advances.reduce((sum, item) => {
        if (item.id === adv.id) return sum;
        return sum + (selections[item.id] ? Number(selections[item.id]) : 0);
      }, 0),
    );
    const maxAllowed = round2(
      Math.min(
        Number(adv.balanceRemaining || 0),
        Math.max(0, round2(billCapacity - otherSelected)),
      ),
    );
    const clamped = round2(Math.min(Math.max(0, parsed), maxAllowed));

    onChange({
      ...selections,
      [adv.id]: clamped,
    });
  };

  const handleAutoAllocate = () => {
    if (disabled || billCapacity <= 0 || advances.length === 0) return;
    let remainingToCover = billCapacity;
    const next: Record<string, number> = {};
    for (const adv of advances) {
      if (remainingToCover <= 0) break;
      const avail = round2(Number(adv.balanceRemaining || 0));
      if (avail <= 0) continue;
      const apply = round2(Math.min(avail, remainingToCover));
      if (apply > 0) {
        next[adv.id] = apply;
        remainingToCover = round2(remainingToCover - apply);
      }
    }
    onChange(next);
  };

  const handleClear = () => {
    if (disabled) return;
    onChange({});
  };

  const isInventory = incomeType === 'INVENTORY';
  const titleText = isInventory
    ? t('income.advanceSelector.generalAdvancesTitle')
    : t('income.advanceSelector.doctorAdvancesTitle');
  const scopeBadgeText = isInventory
    ? t('income.advanceSelector.generalScopeBadge')
    : doctorName
      ? `${t('income.advanceSelector.doctorScopeBadge')} • ${doctorName}`
      : t('income.advanceSelector.doctorScopeBadge');

  return (
    <div className="border border-hairline-border rounded-xl bg-light-surface-container-low p-3 sm:p-4 flex flex-col gap-3 min-w-0">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-body-md font-bold text-light-on-surface">
              <AppIcon name="account_balance_wallet" size="sm" className="text-emerald-600 shrink-0" />
              <span>{titleText}</span>
            </span>
            <StageBadge variant={advances.length > 0 ? 'emerald' : 'slate'} size="sm">
              {t('income.advanceSelector.availableCountLabel', { count: advances.length })}
            </StageBadge>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 text-label-sm font-semibold ${
              isInventory ? 'text-sky-600 dark:text-sky-400' : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            <AppIcon name={isInventory ? 'inventory_2' : 'person_check'} size="xs" />
            <span className="truncate">{scopeBadgeText}</span>
          </div>
        </div>

        {advances.length > 0 && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleAutoAllocate}
              disabled={disabled || billCapacity <= 0}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-label-sm font-semibold hover:bg-emerald-500/15 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <AppIcon name="auto_awesome" size="xs" />
              <span>{t('income.advanceSelector.autoAllocateBtn')}</span>
            </button>

            {totalSelected > 0 && (
              <button
                type="button"
                onClick={handleClear}
                disabled={disabled}
                className="ui-btn-secondary !min-h-[38px] !px-2.5 !py-1.5 text-label-sm"
              >
                <AppIcon name="close" size="xs" />
                <span>{t('income.advanceSelector.clearSelectionBtn')}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Advance List / Loading / Empty State */}
      {loading ? (
        <div className="p-3.5 rounded-lg bg-light-surface border border-hairline-border text-light-on-surface-variant text-body-sm text-center flex items-center justify-center gap-2">
          <AppIcon name="progress_activity" size="sm" className="animate-spin text-medical-blue" />
          <span>{t('common.loading')}</span>
        </div>
      ) : advances.length === 0 ? (
        <div className="px-3.5 py-3 rounded-lg bg-light-surface border border-dashed border-hairline-border text-light-on-surface-variant text-body-sm leading-relaxed">
          {isInventory
            ? t('income.advanceSelector.noGeneralAdvances')
            : t('income.advanceSelector.noDoctorAdvances')}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {advances.map((adv) => {
            const avail = round2(Number(adv.balanceRemaining || 0));
            const deposited = round2(Number(adv.amount || 0));
            const isChecked = Object.prototype.hasOwnProperty.call(selections, adv.id);
            const appliedAmt = isChecked ? round2(Number(selections[adv.id] || 0)) : 0;
            const remainingAfter = Math.max(0, round2(avail - appliedAmt));

            const otherSelected = round2(
              advances.reduce((sum, item) => {
                if (item.id === adv.id) return sum;
                return sum + (selections[item.id] ? Number(selections[item.id]) : 0);
              }, 0),
            );
            const rowMax = round2(
              Math.min(avail, Math.max(0, round2(billCapacity - otherSelected))),
            );

            const isPartial = adv.status === 'PARTIALLY_USED' || avail < deposited - 0.01;

            return (
              <div
                key={adv.id}
                className={`rounded-xl border transition-colors p-2.5 sm:p-3 flex flex-col gap-2 ${
                  isChecked
                    ? 'border-emerald-500 bg-emerald-500/[0.04]'
                    : 'border-hairline-border bg-light-surface'
                }`}
              >
                {/* Selectable Header */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => handleToggleAdvance(adv)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleToggleAdvance(adv);
                    }
                  }}
                  className={`flex items-center justify-between gap-2 flex-wrap ${
                    disabled ? 'cursor-not-allowed' : 'cursor-pointer'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`min-w-[40px] min-h-[40px] inline-flex items-center justify-center shrink-0 ${
                        isChecked
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-light-on-surface-variant'
                      }`}
                    >
                      <AppIcon
                        name={isChecked ? 'check_box' : 'check_box_outline_blank'}
                        size="md"
                        filled={isChecked}
                      />
                    </span>

                    <div className="flex flex-col gap-0.5 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="inline-flex items-center gap-1.5 font-bold text-body-md text-light-on-surface">
                          <AppIcon name="calendar_today" size="xs" className="text-emerald-600" />
                          <span>{fmtDate(adv.paymentDate)}</span>
                        </span>
                        <StageBadge variant={isPartial ? 'amber' : 'emerald'} size="sm">
                          {isPartial
                            ? t('income.advanceSelector.partiallyUsedBadge')
                            : t('income.advanceSelector.availableBadge')}
                        </StageBadge>
                      </div>
                      <div className="text-label-sm text-light-on-surface-variant">
                        {t('income.advanceSelector.depositedLabel')}: {fmtCurrency(deposited)}
                      </div>
                    </div>
                  </div>

                  <div className="text-right pl-[46px] sm:pl-0">
                    <div className="text-[11px] font-semibold text-light-on-surface-variant uppercase tracking-wide">
                      {t('income.advanceSelector.availableLabel')}
                    </div>
                    <div className="text-body-lg font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {fmtCurrency(avail)}
                    </div>
                  </div>
                </div>

                {/* Selected Amount Adjustment Controls */}
                {isChecked && (
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 bg-light-surface-container-low rounded-lg p-2.5 border border-hairline-border">
                    <div className="flex items-center gap-2 flex-wrap flex-1 min-w-0">
                      <label
                        htmlFor={`adv-apply-${adv.id}`}
                        className="text-label-md font-semibold text-light-on-surface whitespace-nowrap"
                      >
                        {t('income.advanceSelector.applyAmountLabel')}:
                      </label>
                      <div className="relative w-[135px] max-w-full">
                        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-light-on-surface-variant font-bold text-body-sm">
                          $
                        </span>
                        <input
                          id={`adv-apply-${adv.id}`}
                          type="number"
                          step="0.01"
                          min="0"
                          max={rowMax}
                          disabled={disabled}
                          value={appliedAmt === 0 ? '' : appliedAmt}
                          onChange={(e) => handleAmountChange(adv, e.target.value)}
                          placeholder="0.00"
                          className="ui-input !pl-6 !min-h-[40px] !font-bold !border-emerald-500 tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-label-md">
                      <span className="text-light-on-surface-variant">
                        {t('income.advanceSelector.afterAdjustmentLabel')}:
                      </span>
                      <span
                        className={`font-bold tabular-nums ${
                          remainingAfter > 0
                            ? 'text-sky-600 dark:text-sky-400'
                            : 'text-light-on-surface-variant'
                        }`}
                      >
                        {fmtCurrency(remainingAfter)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Live Multi-Metric Summary Bar */}
      {advances.length > 0 && (
        <div className="border-t border-hairline-border pt-2.5 flex flex-col gap-2.5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="bg-light-surface border border-hairline-border rounded-lg px-2.5 py-2">
              <div className="text-[11px] font-semibold text-light-on-surface-variant truncate">
                {t('income.advanceSelector.totalAvailableSummary')}
              </div>
              <div className="text-body-md font-bold text-light-on-surface mt-0.5 tabular-nums">
                {fmtCurrency(totalAvailable)}
              </div>
            </div>

            <div className="bg-light-surface border border-hairline-border rounded-lg px-2.5 py-2">
              <div className="text-[11px] font-semibold text-light-on-surface-variant truncate">
                {t('income.advanceSelector.totalAdvanceUsedSummary')}
              </div>
              <div
                className={`text-body-md font-extrabold mt-0.5 tabular-nums ${
                  totalSelected > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-light-on-surface-variant'
                }`}
              >
                {fmtCurrency(totalSelected)}
              </div>
            </div>

            <div className="bg-light-surface border border-hairline-border rounded-lg px-2.5 py-2">
              <div className="text-[11px] font-semibold text-light-on-surface-variant truncate">
                {t('income.advanceSelector.remainingBillSummary')}
              </div>
              <div
                className={`text-body-md font-extrabold mt-0.5 tabular-nums ${
                  remainingBillPayable > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {fmtCurrency(remainingBillPayable)}
              </div>
            </div>

            <div className="bg-light-surface border border-hairline-border rounded-lg px-2.5 py-2">
              <div className="text-[11px] font-semibold text-light-on-surface-variant truncate">
                {t('income.advanceSelector.unusedAdvanceSummary')}
              </div>
              <div className="text-body-md font-bold text-sky-600 dark:text-sky-400 mt-0.5 tabular-nums">
                {fmtCurrency(remainingAdvanceTotal)}
              </div>
            </div>
          </div>

          {totalSelected > 0 && remainingBillPayable <= 0 && (
            <AlertBanner
              variant="success"
              message={t('income.advanceSelector.settledByAdvanceBadge')}
            />
          )}
        </div>
      )}
    </div>
  );
};
