import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Loader2, Mail, Phone, Building2, UserCheck, Briefcase } from 'lucide-react';
import type {
  ApproveRegistrationPayload,
  RegistrationRequestItem,
} from '../../services/userRegistrationService';
import { SearchableSelect } from '../common/SearchableSelect';
import { ModalShell } from '../ui';

export interface ApproveRegistrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  request: RegistrationRequestItem | null;
  branches: Array<{ id: string; name: string; code?: string | null; isDefault?: boolean }>;
  submitting: boolean;
  onConfirm: (payload: ApproveRegistrationPayload) => Promise<void>;
}

export const ApproveRegistrationModal: React.FC<ApproveRegistrationModalProps> = ({
  isOpen,
  onClose,
  request,
  branches,
  submitting,
  onConfirm,
}) => {
  const { t } = useTranslation();
  const [branchId, setBranchId] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [isDefaultAdmin, setIsDefaultAdmin] = useState(false);
  const [isDefaultTechnician, setIsDefaultTechnician] = useState(false);

  useEffect(() => {
    if (isOpen && request) {
      setBranchId(request.branch?.id || branches[0]?.id || '');
      setRoleTitle(request.roleTitle || '');
      setIsDefaultAdmin(false);
      setIsDefaultTechnician(false);
    }
  }, [isOpen, request, branches]);

  if (!request) return null;

  const isTenantAdminRole =
    request.targetRole === 'LAB_ADMIN' || request.targetRole === 'CLINIC_ADMIN';
  const isLabTechRole = request.targetRole === 'LAB_TECHNICIAN';
  const isClinicStaffRole = request.targetRole === 'CLINIC_STAFF';

  const branchOptions = branches.map((b) => ({
    value: b.id,
    label: b.code ? `${b.name} (${b.code})` : b.name,
  }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload: ApproveRegistrationPayload = {};
    if (isTenantAdminRole && branchId) {
      payload.branchId = branchId;
      payload.isDefaultAdmin = isDefaultAdmin;
    }
    if (isLabTechRole) {
      payload.isDefaultTechnician = isDefaultTechnician;
    }
    if (isClinicStaffRole) {
      payload.roleTitle = roleTitle.trim();
    }
    await onConfirm(payload);
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      title={t('userRegistration.approveModal.title')}
      subtitle={t('userRegistration.approveModal.subtitle')}
      icon="how_to_reg"
      iconVariant="emerald"
      size="md"
      disableClose={submitting}
      footer={
        <div className="flex flex-col-reverse sm:flex-row w-full justify-end gap-2.5">
          <button
            type="button"
            className="ui-btn-secondary w-full sm:w-auto min-h-[42px]"
            onClick={onClose}
            disabled={submitting}
          >
            {t('common.cancel', 'Cancel')}
          </button>
          <button
            type="submit"
            form="approve-registration-form"
            disabled={submitting || (isTenantAdminRole && branchOptions.length > 0 && !branchId)}
            className="min-h-[42px] px-4 py-2 rounded-lg bg-success text-on-success font-label text-[13px] font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer disabled:opacity-60 w-full sm:w-auto"
          >
            {submitting ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <CheckCircle2 size={15} />
            )}
            <span>
              {submitting
                ? t('userRegistration.approveModal.approving')
                : t('userRegistration.approveModal.confirmBtn')}
            </span>
          </button>
        </div>
      }
    >
      <form id="approve-registration-form" onSubmit={handleSubmit} className="flex flex-col gap-4">
        {/* Applicant Summary Card */}
        <div className="rounded-xl border border-hairline-border bg-light-surface-container-low p-3.5 space-y-2.5">
          <div className="font-label text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant">
            {t('userRegistration.approveModal.summaryTitle')}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[13px]">
            <div className="flex items-start gap-2">
              <UserCheck size={15} className="text-light-primary shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-[11px] text-light-on-surface-variant">
                  {t('userRegistration.approveModal.applicantLabel')}
                </div>
                <div className="font-semibold text-light-on-surface break-words">
                  {request.fullName}
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <Mail size={15} className="text-light-primary shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-[11px] text-light-on-surface-variant">
                  {t('userRegistration.approveModal.emailLabel')}
                </div>
                <div className="font-medium text-light-on-surface break-all">{request.email}</div>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <Phone size={15} className="text-light-primary shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-[11px] text-light-on-surface-variant">
                  {t('userRegistration.approveModal.phoneLabel')}
                </div>
                <div className="font-medium text-light-on-surface">
                  {request.phone || t('userRegistration.incoming.noPhone')}
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <Building2 size={15} className="text-light-primary shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-[11px] text-light-on-surface-variant">
                  {t('userRegistration.approveModal.branchLabel')}
                </div>
                <div className="font-medium text-light-on-surface">
                  {request.branch?.name || '—'}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Role-specific approval controls */}
        {isTenantAdminRole && branchOptions.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <label className="font-label text-[12.5px] font-semibold text-light-on-surface">
              {t('userRegistration.approveModal.selectBranchLabel')}
            </label>
            <SearchableSelect
              options={branchOptions}
              value={branchId}
              onChange={setBranchId}
              placeholder={t('userRegistration.publicForm.branchPlaceholder')}
            />
            <span className="text-[11.5px] text-light-on-surface-variant">
              {t('userRegistration.approveModal.selectBranchHint')}
            </span>
          </div>
        )}

        {isClinicStaffRole && (
          <div className="flex flex-col gap-1.5">
            <label className="font-label text-[12.5px] font-semibold text-light-on-surface flex items-center gap-1.5">
              <Briefcase size={14} className="text-light-on-surface-variant" />
              <span>{t('userRegistration.approveModal.roleTitleInputLabel')}</span>
            </label>
            <input
              type="text"
              maxLength={100}
              className="ui-input min-h-[42px]"
              placeholder={t('userRegistration.approveModal.roleTitlePlaceholder')}
              value={roleTitle}
              onChange={(e) => setRoleTitle(e.target.value)}
            />
          </div>
        )}

        {isTenantAdminRole && (
          <label className="flex items-center gap-2.5 p-3 rounded-lg border border-hairline-border bg-light-surface cursor-pointer min-h-[44px]">
            <input
              type="checkbox"
              checked={isDefaultAdmin}
              onChange={(e) => setIsDefaultAdmin(e.target.checked)}
              className="w-4 h-4 rounded border-hairline-border accent-light-primary cursor-pointer"
            />
            <span className="font-label text-[13px] font-medium text-light-on-surface">
              {t('userRegistration.approveModal.defaultAdminLabel')}
            </span>
          </label>
        )}

        {isLabTechRole && (
          <label className="flex items-center gap-2.5 p-3 rounded-lg border border-hairline-border bg-light-surface cursor-pointer min-h-[44px]">
            <input
              type="checkbox"
              checked={isDefaultTechnician}
              onChange={(e) => setIsDefaultTechnician(e.target.checked)}
              className="w-4 h-4 rounded border-hairline-border accent-light-primary cursor-pointer"
            />
            <span className="font-label text-[13px] font-medium text-light-on-surface">
              {t('userRegistration.approveModal.defaultTechnicianLabel')}
            </span>
          </label>
        )}

        {/* Password reset email notice */}
        <div className="rounded-lg border border-stage-emerald-border bg-stage-emerald-bg px-3.5 py-2.5 text-[12.5px] text-stage-emerald-text leading-snug">
          {t('userRegistration.approveModal.passwordEmailNotice', { email: request.email })}
        </div>
      </form>
    </ModalShell>
  );
};
