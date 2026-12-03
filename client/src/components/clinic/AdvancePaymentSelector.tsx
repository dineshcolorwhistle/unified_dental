import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Calendar,
  CheckSquare,
  Square,
  Sparkles,
  Wallet,
  X,
  CheckCircle2,
  UserCheck,
  Package,
} from 'lucide-react';
import { PatientAdvancePaymentItem } from '../../services/clinicAdvancePaymentService';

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
    <div
      style={{
        border: '1px solid var(--border-color)',
        borderRadius: '12px',
        background: 'var(--bg-secondary)',
        padding: '12px',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        minWidth: 0,
        boxSizing: 'border-box',
      }}
    >
      <style>{`
        .adv-selector-summary-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
        }
        @media (min-width: 640px) {
          .adv-selector-summary-grid {
            grid-template-columns: repeat(4, minmax(0, 1fr));
          }
        }
        .adv-row-apply-bar {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        @media (min-width: 640px) {
          .adv-row-apply-bar {
            flex-direction: row;
            align-items: center;
            justify-content: space-between;
          }
        }
      `}</style>

      {/* Header Row */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '0.88rem',
                fontWeight: 700,
                color: 'var(--text-heading)',
              }}
            >
              <Wallet size={15} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} />
              {titleText}
            </span>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: '999px',
                background:
                  advances.length > 0 ? 'rgba(16, 185, 129, 0.14)' : 'var(--bg-card)',
                color: advances.length > 0 ? '#10b981' : 'var(--text-muted)',
                border: `1px solid ${
                  advances.length > 0 ? 'rgba(16, 185, 129, 0.25)' : 'var(--border-color)'
                }`,
              }}
            >
              {t('income.advanceSelector.availableCountLabel', { count: advances.length })}
            </span>
          </div>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '0.73rem',
              color: isInventory ? '#0ea5e9' : 'var(--accent-primary)',
              fontWeight: 600,
            }}
          >
            {isInventory ? <Package size={12} /> : <UserCheck size={12} />}
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{scopeBadgeText}</span>
          </div>
        </div>

        {advances.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
            <button
              type="button"
              onClick={handleAutoAllocate}
              disabled={disabled || billCapacity <= 0}
              style={{
                minHeight: '36px',
                padding: '6px 10px',
                borderRadius: '8px',
                border: '1px solid rgba(20, 184, 166, 0.35)',
                background: 'rgba(20, 184, 166, 0.1)',
                color: 'var(--accent-primary)',
                fontSize: '0.76rem',
                fontWeight: 600,
                cursor: disabled || billCapacity <= 0 ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                opacity: disabled || billCapacity <= 0 ? 0.55 : 1,
              }}
            >
              <Sparkles size={13} />
              {t('income.advanceSelector.autoAllocateBtn')}
            </button>

            {totalSelected > 0 && (
              <button
                type="button"
                onClick={handleClear}
                disabled={disabled}
                style={{
                  minHeight: '36px',
                  padding: '6px 10px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-card)',
                  color: 'var(--text-secondary)',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  cursor: disabled ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <X size={13} />
                {t('income.advanceSelector.clearSelectionBtn')}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Advance List / Loading / Empty State */}
      {loading ? (
        <div
          style={{
            padding: '14px',
            borderRadius: '8px',
            background: 'var(--bg-card)',
            border: '1px solid var(--border-color)',
            color: 'var(--text-muted)',
            fontSize: '0.82rem',
            textAlign: 'center',
          }}
        >
          {t('common.loading')}
        </div>
      ) : advances.length === 0 ? (
        <div
          style={{
            padding: '12px 14px',
            borderRadius: '8px',
            background: 'var(--bg-card)',
            border: '1px dashed var(--border-color)',
            color: 'var(--text-muted)',
            fontSize: '0.8rem',
            lineHeight: 1.45,
          }}
        >
          {isInventory
            ? t('income.advanceSelector.noGeneralAdvances')
            : t('income.advanceSelector.noDoctorAdvances')}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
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
                style={{
                  borderRadius: '10px',
                  border: `1.5px solid ${
                    isChecked ? 'var(--accent-primary)' : 'var(--border-color)'
                  }`,
                  background: isChecked ? 'rgba(20, 184, 166, 0.05)' : 'var(--bg-card)',
                  padding: '8px 10px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  transition: 'border-color 0.15s ease, background 0.15s ease',
                }}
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
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    flexWrap: 'wrap',
                    cursor: disabled ? 'not-allowed' : 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                    <span
                      style={{
                        minWidth: '40px',
                        minHeight: '40px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: isChecked ? 'var(--accent-primary)' : 'var(--text-muted)',
                        flexShrink: 0,
                      }}
                    >
                      {isChecked ? <CheckSquare size={20} /> : <Square size={20} />}
                    </span>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            fontWeight: 700,
                            fontSize: '0.88rem',
                            color: 'var(--text-heading)',
                          }}
                        >
                          <Calendar size={14} style={{ color: 'var(--accent-primary)' }} />
                          {fmtDate(adv.paymentDate)}
                        </span>
                        <span
                          style={{
                            fontSize: '0.68rem',
                            fontWeight: 700,
                            padding: '1px 7px',
                            borderRadius: '999px',
                            background: isPartial
                              ? 'rgba(245, 158, 11, 0.14)'
                              : 'rgba(16, 185, 129, 0.14)',
                            color: isPartial ? '#d97706' : '#10b981',
                          }}
                        >
                          {isPartial
                            ? t('income.advanceSelector.partiallyUsedBadge')
                            : t('income.advanceSelector.availableBadge')}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                        {t('income.advanceSelector.depositedLabel')}: {fmtCurrency(deposited)}
                      </div>
                    </div>
                  </div>

                  <div style={{ textAlign: 'right', paddingLeft: '46px' }}>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                      {t('income.advanceSelector.availableLabel')}
                    </div>
                    <div
                      style={{
                        fontSize: '0.96rem',
                        fontWeight: 800,
                        color: '#10b981',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {fmtCurrency(avail)}
                    </div>
                  </div>
                </div>

                {/* Selected Amount Adjustment Controls */}
                {isChecked && (
                  <div
                    className="adv-row-apply-bar"
                    style={{
                      background: 'var(--bg-secondary)',
                      borderRadius: '8px',
                      padding: '8px 10px',
                      border: '1px solid var(--border-color)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        flexWrap: 'wrap',
                        flex: 1,
                        minWidth: 0,
                      }}
                    >
                      <label
                        htmlFor={`adv-apply-${adv.id}`}
                        style={{
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          color: 'var(--text-secondary)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {t('income.advanceSelector.applyAmountLabel')}:
                      </label>
                      <div style={{ position: 'relative', width: '130px', maxWidth: '100%' }}>
                        <span
                          style={{
                            position: 'absolute',
                            left: '10px',
                            top: '50%',
                            transform: 'translateY(-50%)',
                            color: 'var(--text-muted)',
                            fontWeight: 700,
                            fontSize: '0.84rem',
                          }}
                        >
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
                          style={{
                            width: '100%',
                            minHeight: '40px',
                            padding: '6px 10px 6px 22px',
                            borderRadius: '8px',
                            border: '1px solid var(--accent-primary)',
                            background: 'var(--bg-card)',
                            color: 'var(--text-heading)',
                            fontWeight: 700,
                            fontSize: '0.88rem',
                            boxSizing: 'border-box',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        />
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '6px',
                        fontSize: '0.76rem',
                      }}
                    >
                      <span style={{ color: 'var(--text-muted)' }}>
                        {t('income.advanceSelector.afterAdjustmentLabel')}:
                      </span>
                      <span
                        style={{
                          fontWeight: 700,
                          color: remainingAfter > 0 ? '#0ea5e9' : 'var(--text-muted)',
                          fontVariantNumeric: 'tabular-nums',
                        }}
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
        <div
          style={{
            borderTop: '1px solid var(--border-color)',
            paddingTop: '10px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <div className="adv-selector-summary-grid">
            <div
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-color)',
                borderRadius: '8px',
                padding: '7px 9px',
              }}
            >
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                {t('income.advanceSelector.totalAvailableSummary')}
              </div>
              <div
                style={{
                  fontSize: '0.88rem',
                  fontWeight: 700,
                  color: 'var(--text-heading)',
                  marginTop: '2px',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {fmtCurrency(totalAvailable)}
              </div>
            </div>

            <div
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-color)',
                borderRadius: '8px',
                padding: '7px 9px',
              }}
            >
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                {t('income.advanceSelector.totalAdvanceUsedSummary')}
              </div>
              <div
                style={{
                  fontSize: '0.88rem',
                  fontWeight: 800,
                  color: totalSelected > 0 ? '#10b981' : 'var(--text-muted)',
                  marginTop: '2px',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {fmtCurrency(totalSelected)}
              </div>
            </div>

            <div
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-color)',
                borderRadius: '8px',
                padding: '7px 9px',
              }}
            >
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                {t('income.advanceSelector.remainingBillSummary')}
              </div>
              <div
                style={{
                  fontSize: '0.88rem',
                  fontWeight: 800,
                  color: remainingBillPayable > 0 ? '#f59e0b' : '#10b981',
                  marginTop: '2px',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {fmtCurrency(remainingBillPayable)}
              </div>
            </div>

            <div
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-color)',
                borderRadius: '8px',
                padding: '7px 9px',
              }}
            >
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                {t('income.advanceSelector.unusedAdvanceSummary')}
              </div>
              <div
                style={{
                  fontSize: '0.88rem',
                  fontWeight: 700,
                  color: '#0ea5e9',
                  marginTop: '2px',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {fmtCurrency(remainingAdvanceTotal)}
              </div>
            </div>
          </div>

          {totalSelected > 0 && remainingBillPayable <= 0 && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '0.78rem',
                fontWeight: 600,
                color: '#10b981',
                background: 'rgba(16, 185, 129, 0.1)',
                padding: '6px 10px',
                borderRadius: '8px',
                border: '1px solid rgba(16, 185, 129, 0.25)',
              }}
            >
              <CheckCircle2 size={14} />
              {t('income.advanceSelector.settledByAdvanceBadge')}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
