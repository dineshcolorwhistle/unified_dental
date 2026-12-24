import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Search, Settings, Check, Loader2, DollarSign } from 'lucide-react';
import { useToast } from '../../core/context/ToastContext';
import { formatCurrency } from '../../core/utils/dateUtils';
import { getApiErrorMessage } from '../../core/utils/apiError';
import {
  labClinicService,
  type LabClinicItem,
  type LabClinicProsthesisSettingItem,
} from '../../services/labClinicService';
import { ModalShell, StageBadge, AlertBanner } from '../ui';
import { Pagination } from '../common/Pagination';

interface EditableProsthesisRow extends LabClinicProsthesisSettingItem {
  priceInput: string;
}

interface ClinicProsthesisSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  clinic: LabClinicItem | null;
  currency: string;
  onSaved: () => void;
}

export const ClinicProsthesisSettingsModal: React.FC<
  ClinicProsthesisSettingsModalProps
> = ({ isOpen, onClose, clinic, currency, onSaved }) => {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const toastRef = React.useRef(toast);
  toastRef.current = toast;

  const currencyLocale = i18n.language?.startsWith('en') ? 'en' : 'es-MX';
  const fmtMoney = useCallback(
    (val: number | string | null | undefined) =>
      formatCurrency(val, currency, currencyLocale),
    [currency, currencyLocale],
  );

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [rows, setRows] = useState<EditableProsthesisRow[]>([]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    if (!isOpen || !clinic?.id) {
      setRows([]);
      setSearch('');
      setErrorMsg('');
      setPage(1);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorMsg('');

    labClinicService
      .getProsthesisSettings(clinic.id)
      .then((res) => {
        if (cancelled) return;
        setRows(
          (res.items || []).map((item) => ({
            ...item,
            priceInput: String(
              Number.isFinite(Number(item.customPrice))
                ? item.customPrice
                : item.defaultPrice,
            ),
          })),
        );
        setPage(1);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(
            getApiErrorMessage(
              err,
              t('labClinics.prosthesisSettings.loadFailed'),
            ),
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, clinic?.id, t]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        (r.description && r.description.toLowerCase().includes(q)),
    );
  }, [rows, search]);

  const totalItems = filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);

  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, safePage, pageSize]);

  const selectedCount = useMemo(
    () => rows.filter((r) => r.assigned).length,
    [rows],
  );

  const allSelected = rows.length > 0 && selectedCount === rows.length;

  const toggleRow = (prosthesisTypeId: string) => {
    setRows((prev) =>
      prev.map((row) =>
        row.prosthesisTypeId === prosthesisTypeId
          ? {
              ...row,
              assigned: !row.assigned,
              priceInput:
                !row.assigned && (!row.priceInput || Number.isNaN(Number(row.priceInput)))
                  ? String(row.defaultPrice)
                  : row.priceInput,
            }
          : row,
      ),
    );
  };

  const toggleAll = () => {
    const targetAssigned = !allSelected;
    setRows((prev) =>
      prev.map((row) => ({
        ...row,
        assigned: targetAssigned,
      })),
    );
  };

  const updateRowPrice = (prosthesisTypeId: string, value: string) => {
    setRows((prev) =>
      prev.map((row) =>
        row.prosthesisTypeId === prosthesisTypeId
          ? { ...row, priceInput: value }
          : row,
      ),
    );
  };

  const handleSave = async () => {
    if (!clinic?.id) return;

    const selectedRows = rows.filter((r) => r.assigned);
    for (const row of selectedRows) {
      const parsed = Number(row.priceInput);
      if (row.priceInput.trim() === '' || Number.isNaN(parsed) || parsed < 0) {
        const msg = t('labClinics.prosthesisSettings.priceRequired', {
          name: row.name,
        });
        setErrorMsg(msg);
        toastRef.current.error(msg);
        return;
      }
    }

    setSaving(true);
    setErrorMsg('');
    try {
      const assignments = selectedRows.map((row) => ({
        prosthesisTypeId: row.prosthesisTypeId,
        price: Math.round(Number(row.priceInput) * 100) / 100,
      }));
      await labClinicService.updateProsthesisSettings(clinic.id, assignments);
      toastRef.current.success(
        t('labClinics.prosthesisSettings.saveSuccess', {
          name: clinic.name,
        }),
      );
      onSaved();
      onClose();
    } catch (err) {
      const msg = getApiErrorMessage(
        err,
        t('labClinics.prosthesisSettings.saveFailed'),
      );
      setErrorMsg(msg);
      toastRef.current.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={() => !saving && onClose()}
      title={t('labClinics.prosthesisSettings.title')}
      subtitle={t('labClinics.prosthesisSettings.subtitle', {
        name: clinic?.name || '',
      })}
      icon={<Settings size={20} />}
      iconVariant="blue"
      size="lg"
      zIndex={1120}
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 w-full">
          <span className="text-[12.5px] font-semibold text-light-on-surface-variant">
            {t('labClinics.prosthesisSettings.selectedCount', {
              count: selectedCount,
              total: rows.length,
            })}
          </span>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="ui-btn-secondary w-full sm:w-auto min-h-[42px]"
            >
              {t('labClinics.prosthesisSettings.cancelBtn')}
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={loading || saving}
              className="ui-btn-primary w-full sm:w-auto min-h-[42px]"
            >
              {saving ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Check size={16} />
              )}
              <span>
                {saving
                  ? t('labClinics.prosthesisSettings.savingBtn')
                  : t('labClinics.prosthesisSettings.saveBtn')}
              </span>
            </button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {errorMsg && (
          <AlertBanner
            variant="danger"
            onDismiss={() => setErrorMsg('')}
            message={errorMsg}
          />
        )}

        {/* Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant pointer-events-none"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={t('labClinics.prosthesisSettings.searchPlaceholder')}
              className="ui-input pl-9 min-h-[42px] w-full"
            />
          </div>

          {rows.length > 0 && (
            <button
              type="button"
              onClick={toggleAll}
              disabled={loading || saving}
              className="ui-btn-secondary min-h-[42px] px-3.5 shrink-0"
            >
              {allSelected
                ? t('labClinics.prosthesisSettings.deselectAll')
                : t('labClinics.prosthesisSettings.selectAll')}
            </button>
          )}
        </div>

        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2.5 text-light-on-surface-variant text-body-md">
            <Loader2 size={18} className="animate-spin text-light-primary" />
            <span>{t('common.loading', 'Loading...')}</span>
          </div>
        ) : rows.length === 0 ? (
          <div className="p-6 rounded-xl border border-hairline-border bg-light-surface-container-low text-center">
            <div className="font-bold text-[14px] text-light-on-surface">
              {t('labClinics.prosthesisSettings.emptyTitle')}
            </div>
            <p className="text-[13px] text-light-on-surface-variant mt-1 mb-0">
              {t('labClinics.prosthesisSettings.emptyDesc')}
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-hairline-border overflow-hidden bg-light-surface">
            {/* Desktop Table (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="bg-slate-well border-b border-hairline-border">
                    <th className="w-12 px-3.5 py-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={toggleAll}
                        aria-label={t('labClinics.prosthesisSettings.selectAll')}
                        className="w-4 h-4 rounded cursor-pointer accent-light-primary"
                      />
                    </th>
                    <th className="px-3.5 py-2.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                      {t('labClinics.prosthesisSettings.prosthesisName')}
                    </th>
                    <th className="px-3.5 py-2.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right whitespace-nowrap">
                      {t('labClinics.prosthesisSettings.defaultAmount')}
                    </th>
                    <th className="px-3.5 py-2.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right whitespace-nowrap w-48">
                      {t('labClinics.prosthesisSettings.customAmount')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline-border">
                  {paginatedRows.map((row) => (
                    <tr
                      key={row.prosthesisTypeId}
                      className={`transition-colors ${
                        row.assigned
                          ? 'bg-stage-blue-bg/25'
                          : 'hover:bg-slate-well/50'
                      }`}
                    >
                      <td className="px-3.5 py-3 text-center align-middle">
                        <input
                          type="checkbox"
                          checked={row.assigned}
                          onChange={() => toggleRow(row.prosthesisTypeId)}
                          aria-label={row.name}
                          className="w-4 h-4 rounded cursor-pointer accent-light-primary"
                        />
                      </td>
                      <td
                        className="px-3.5 py-3 align-middle cursor-pointer"
                        onClick={() => toggleRow(row.prosthesisTypeId)}
                      >
                        <div className="font-semibold text-[13.5px] text-light-on-surface">
                          {row.name}
                        </div>
                        {row.description && (
                          <div className="text-[12px] text-light-on-surface-variant line-clamp-1 mt-0.5">
                            {row.description}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-3 align-middle text-right whitespace-nowrap">
                        <StageBadge variant="slate" size="sm" mono>
                          {fmtMoney(row.defaultPrice)}
                        </StageBadge>
                      </td>
                      <td className="px-3.5 py-3 align-middle text-right">
                        <div className="relative inline-flex items-center w-40">
                          <DollarSign
                            size={14}
                            className="absolute left-2.5 text-light-on-surface-variant pointer-events-none"
                          />
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={row.priceInput}
                            disabled={!row.assigned || saving}
                            onChange={(e) =>
                              updateRowPrice(row.prosthesisTypeId, e.target.value)
                            }
                            aria-label={`${row.name} ${t(
                              'labClinics.prosthesisSettings.customAmount',
                            )}`}
                            className="ui-input pl-7 pr-2.5 text-right font-mono min-h-[38px] disabled:opacity-50"
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Cards (< md) */}
            <div className="md:hidden divide-y divide-hairline-border p-3 space-y-2.5">
              {paginatedRows.map((row) => (
                <div
                  key={`mobile-${row.prosthesisTypeId}`}
                  className={`p-3 rounded-xl border transition-colors flex flex-col gap-2.5 ${
                    row.assigned
                      ? 'border-stage-blue-border bg-stage-blue-bg/20'
                      : 'border-hairline-border bg-light-surface-container-low'
                  }`}
                >
                  <label className="flex items-start gap-3 cursor-pointer min-h-[42px]">
                    <input
                      type="checkbox"
                      checked={row.assigned}
                      onChange={() => toggleRow(row.prosthesisTypeId)}
                      className="w-5 h-5 mt-0.5 rounded accent-light-primary shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-[13.5px] text-light-on-surface">
                        {row.name}
                      </div>
                      {row.description && (
                        <div className="text-[12px] text-light-on-surface-variant mt-0.5">
                          {row.description}
                        </div>
                      )}
                    </div>
                  </label>

                  <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-hairline-border items-center">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-light-on-surface-variant">
                        {t('labClinics.prosthesisSettings.defaultAmount')}
                      </div>
                      <div className="font-mono font-bold text-[13px] text-light-on-surface mt-0.5">
                        {fmtMoney(row.defaultPrice)}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wide text-light-on-surface-variant mb-1">
                        {t('labClinics.prosthesisSettings.customAmount')}
                      </label>
                      <div className="relative flex items-center">
                        <DollarSign
                          size={14}
                          className="absolute left-2.5 text-light-on-surface-variant pointer-events-none"
                        />
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={row.priceInput}
                          disabled={!row.assigned || saving}
                          onChange={(e) =>
                            updateRowPrice(row.prosthesisTypeId, e.target.value)
                          }
                          className="ui-input pl-7 pr-2.5 text-right font-mono min-h-[42px] w-full disabled:opacity-50"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {totalItems > 0 && (
              <div className="border-t border-hairline-border px-3">
                <Pagination
                  currentPage={safePage}
                  totalPages={totalPages}
                  totalItems={totalItems}
                  pageSize={pageSize}
                  pageSizeOptions={[10, 25, 50, 100]}
                  onPageChange={(p) => setPage(p)}
                  onPageSizeChange={(sz) => {
                    setPageSize(sz);
                    setPage(1);
                  }}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </ModalShell>
  );
};
