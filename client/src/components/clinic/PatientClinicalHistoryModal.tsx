import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { clinicOdontogramService } from '../../services/clinicOdontogramService';
import { useToast } from '../../core/context/ToastContext';
import { useAuth } from '../../core/context/AuthContext';
import { Pagination } from '../common/Pagination';
import { DeleteConfirmationModal } from '../common/DeleteConfirmationModal';
import { ToothIcon } from '../common/ToothIcon';
import { Tooltip } from '../common/Tooltip';
import { formatDate, formatDateTime } from '../../core/utils/dateUtils';
import {
  ModalShell,
  StageBadge,
  EmptyState,
  AppIcon,
} from '../ui';

export interface PatientNoteItem {
  id: string;
  patientId: string;
  createdById: string;
  noteDate: string;
  topic?: string | null;
  note: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: {
    id: string;
    name?: string | null;
    email?: string | null;
  } | null;
}

interface PatientClinicalHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  patient: {
    id: string;
    recordNumber: string;
    firstName: string;
    fatherLastName?: string | null;
    motherLastName?: string | null;
    phoneNumber?: string | null;
    phoneCountryCode?: string | null;
    gender?: string | null;
    dateOfBirth?: string | null;
    branch?: {
      id: string;
      name: string;
    } | null;
  } | null;
  onOpenAddNote: (patientId: string) => void;
}

export const PatientClinicalHistoryModal: React.FC<PatientClinicalHistoryModalProps> = ({
  isOpen,
  onClose,
  patient,
  onOpenAddNote,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { success, error } = useToast();
  const errorRef = useRef(error);
  useEffect(() => {
    errorRef.current = error;
  }, [error]);

  const [notes, setNotes] = useState<PatientNoteItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [hasTreatments, setHasTreatments] = useState<boolean>(false);
  const [search, setSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(10);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalCount, setTotalCount] = useState<number>(0);

  // Note delete confirmation
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Check if current user is Tenant Admin
  const isTenantAdmin = Boolean(
    user?.isSuperAdmin ||
      user?.roles?.some((r: string) => {
        const lower = r.toLowerCase();
        return (
          lower === 'tenant-admin' ||
          lower.includes('tenant administrator') ||
          lower.includes('tenant admin')
        );
      }),
  );

  const fetchHistory = useCallback(async () => {
    if (!patient?.id) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.append('page', page.toString());
      params.append('limit', limit.toString());
      if (search.trim()) params.append('search', search.trim());

      const res = await api.get(`/clinic/patients/${patient.id}/notes?${params.toString()}`);
      setNotes(res.data?.notes || []);
      setTotalPages(res.data?.totalPages || 1);
      setTotalCount(res.data?.total || 0);
    } catch (err: any) {
      console.error('Failed to load clinical history notes:', err);
      const msg =
        err.response?.data?.message ||
        t(
          'clinicPatients.clinicalHistoryModal.loadFailed',
          'Failed to load clinical history notes.',
        );
      errorRef.current(msg);
    } finally {
      setLoading(false);
    }
  }, [patient?.id, page, limit, search, t]);

  useEffect(() => {
    let isMounted = true;
    if (isOpen && patient?.id) {
      fetchHistory();
      clinicOdontogramService
        .getPatientOdontogram(patient.id)
        .then((res) => {
          if (isMounted) {
            setHasTreatments(Boolean(res?.treatments && res.treatments.length > 0));
          }
        })
        .catch((err) => {
          console.warn('Could not fetch patient odontogram treatments:', err);
          if (isMounted) {
            setHasTreatments(false);
          }
        });
    } else if (!isOpen) {
      setNotes([]);
      setSearch('');
      setPage(1);
      setHasTreatments(false);
    }
    return () => {
      isMounted = false;
    };
  }, [isOpen, patient?.id, fetchHistory]);

  const handleDeleteNote = async (noteId: string) => {
    if (!patient?.id) return;
    setIsDeleting(true);
    try {
      await api.delete(`/clinic/patients/${patient.id}/notes/${noteId}`);
      success(
        t(
          'clinicPatients.clinicalHistoryModal.deleteSuccess',
          'Clinical note deleted successfully.',
        ),
      );
      setDeleteTargetId(null);
      fetchHistory();
    } finally {
      setIsDeleting(false);
    }
  };

  if (!isOpen || !patient) return null;

  const patientFullName = [patient.firstName, patient.fatherLastName, patient.motherLastName]
    .filter(Boolean)
    .join(' ');

  const formatAuditDateTime = (dateString: string) => {
    return formatDateTime(dateString);
  };

  const formatNoteDateOnly = (dateString: string) => {
    return formatDate(dateString, { format: 'medium' });
  };

  return (
    <>
      <ModalShell
        isOpen={isOpen && Boolean(patient)}
        onClose={onClose}
        title={t('clinicPatients.clinicalHistoryModal.title', 'Clinical History')}
        subtitle={`${patientFullName} · #${patient.recordNumber}${patient.branch?.name ? ` · ${patient.branch.name}` : ''}`}
        icon={<AppIcon name="history" size="md" />}
        iconVariant="violet"
        headerBadge={
          <StageBadge variant="violet" size="sm">
            {totalCount}
          </StageBadge>
        }
        size="4xl"
        zIndex={1050}
        bodyClassName="!p-0 !overflow-hidden flex flex-col"
      >
        {/* Quick Clinical Actions + Search Bar */}
        <div className="px-4 sm:px-6 py-3 bg-light-surface-container-low border-b border-hairline-border flex flex-col gap-3 shrink-0">
          {/* Patient Action Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="ui-btn-secondary !min-h-[40px] text-label-md"
                onClick={() => {
                  onClose();
                  navigate(`/clinic/patients/${patient.id}/odontogram`);
                }}
                aria-label={t('clinicPatients.clinicalHistoryModal.viewOdontogram', 'View Odontogram')}
              >
                <ToothIcon size={15} />
                <span>{t('clinicPatients.clinicalHistoryModal.viewOdontogram', 'View Odontogram')}</span>
              </button>

              {hasTreatments && (
                <button
                  type="button"
                  className="ui-btn-secondary !min-h-[40px] text-label-md"
                  onClick={() => {
                    onClose();
                    navigate(`/clinic/patients/${patient.id}/treatment-plan`);
                  }}
                  aria-label={t('clinicPatients.clinicalHistoryModal.treatmentPlan', 'Treatment Plan')}
                >
                  <AppIcon name="assignment" size="sm" />
                  <span>{t('clinicPatients.clinicalHistoryModal.treatmentPlan', 'Treatment Plan')}</span>
                </button>
              )}
            </div>

            <button
              type="button"
              className="ui-btn-primary !min-h-[40px] text-label-md"
              onClick={() => onOpenAddNote(patient.id)}
            >
              <AppIcon name="note_add" size="sm" />
              <span>{t('clinicPatients.clinicalHistoryModal.addNoteBtn', 'Add Note')}</span>
            </button>
          </div>

          {/* Search & Stats Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px] sm:max-w-[420px]">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant flex items-center">
                <AppIcon name="search" size="sm" />
              </span>
              <input
                type="text"
                className="ui-input !pl-9 !min-h-[40px]"
                placeholder={t(
                  'clinicPatients.clinicalHistoryModal.searchPlaceholder',
                  'Search notes by topic or content...',
                )}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="text-body-sm font-medium text-light-on-surface-variant">
                {t('clinicPatients.clinicalHistoryModal.totalNotes', 'Total Notes')}:{' '}
                <strong className="text-light-on-surface font-semibold tabular-nums">{totalCount}</strong>
              </span>
              <Tooltip content={t('common.refresh', 'Refresh')}>
                <button
                  type="button"
                  className="ui-btn-icon !w-10 !h-10"
                  onClick={fetchHistory}
                  aria-label={t('common.refresh', 'Refresh')}
                >
                  <AppIcon
                    name="refresh"
                    size="sm"
                    className={loading ? 'animate-spin' : ''}
                  />
                </button>
              </Tooltip>
            </div>
          </div>
        </div>

        {/* Modal Body: Notes Timeline List */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 bento-thin-scroll flex flex-col gap-4 bg-light-surface">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-light-on-surface-variant">
              <AppIcon name="progress_activity" size="lg" className="animate-spin text-medical-blue" />
              <p className="text-body-sm m-0">
                {t('clinicPatients.clinicalHistoryModal.loading', 'Loading clinical history...')}
              </p>
            </div>
          ) : notes.length === 0 ? (
            <EmptyState
              icon={<AppIcon name="description" size="lg" />}
              title={t('clinicPatients.clinicalHistoryModal.emptyTitle', 'No Clinical Notes Recorded')}
              description={t(
                'clinicPatients.clinicalHistoryModal.emptyHelp',
                'No clinical notes have been added for this patient yet. Click "+ Add Note" to create the first note.',
              )}
              action={
                <button
                  type="button"
                  className="ui-btn-primary !min-h-[40px]"
                  onClick={() => onOpenAddNote(patient.id)}
                >
                  <AppIcon name="note_add" size="sm" />
                  <span>{t('clinicPatients.clinicalHistoryModal.addNoteBtn', 'Add Note')}</span>
                </button>
              }
            />
          ) : (
            notes.map((item) => {
              const canDelete = isTenantAdmin || (user?.id && item.createdById === user.id);

              return (
                <div
                  key={item.id}
                  className="bg-light-surface border border-hairline-border rounded-xl p-4 sm:p-5 shadow-xs flex flex-col gap-3"
                >
                  {/* Note Card Header */}
                  <div className="flex items-start justify-between flex-wrap gap-2 pb-2.5 border-b border-hairline-border">
                    <div className="flex items-center gap-2 flex-wrap">
                      <StageBadge variant="blue" size="sm">
                        <AppIcon name="calendar_today" size="xs" />
                        <span>{formatNoteDateOnly(item.noteDate)}</span>
                      </StageBadge>

                      {item.topic && (
                        <StageBadge variant="violet" size="sm">
                          <AppIcon name="sell" size="xs" />
                          <span>{item.topic}</span>
                        </StageBadge>
                      )}
                    </div>

                    {canDelete && (
                      <Tooltip
                        content={t(
                          'clinicPatients.clinicalHistoryModal.deleteNoteTitle',
                          'Delete Clinical Note',
                        )}
                      >
                        <button
                          type="button"
                          className="ui-action-well-rose !w-9 !h-9"
                          onClick={() => setDeleteTargetId(item.id)}
                          aria-label={t(
                            'clinicPatients.clinicalHistoryModal.deleteNoteTitle',
                            'Delete Clinical Note',
                          )}
                        >
                          <AppIcon name="delete" size="sm" />
                        </button>
                      </Tooltip>
                    )}
                  </div>

                  {/* Note Content Body */}
                  <div className="text-body-md text-light-on-surface leading-relaxed whitespace-pre-wrap break-words">
                    {item.note}
                  </div>

                  {/* Creator and Audit Information Footer */}
                  <div className="flex items-center justify-between flex-wrap gap-2 pt-2.5 border-t border-dashed border-hairline-border text-label-sm text-light-on-surface-variant">
                    <div className="flex items-center gap-1.5">
                      <AppIcon name="person" size="xs" className="text-medical-blue" />
                      <span>
                        {t('clinicPatients.clinicalHistoryModal.createdBy', 'Created by')}:{' '}
                        <strong className="text-light-on-surface font-semibold">
                          {item.createdBy?.name || item.createdBy?.email || 'Staff'}
                        </strong>
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 tabular-nums">
                      <AppIcon name="schedule" size="xs" />
                      <span>
                        {t('clinicPatients.clinicalHistoryModal.onDate', 'on')}{' '}
                        {formatAuditDateTime(item.createdAt)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Modal Pagination Footer (Rule 11: Render when totalCount > 0) */}
        {totalCount > 0 && (
          <div className="px-4 sm:px-6 py-2.5 border-t border-hairline-border bg-light-surface-container-low shrink-0">
            <Pagination
              currentPage={page}
              totalPages={totalPages}
              pageSize={limit}
              pageSizeOptions={[10, 25, 50, 100]}
              onPageChange={(p) => setPage(p)}
              onPageSizeChange={(newSize) => {
                setLimit(newSize);
                setPage(1);
              }}
              totalItems={totalCount}
            />
          </div>
        )}
      </ModalShell>

      {/* Delete Confirmation Dialog */}
      <DeleteConfirmationModal
        isOpen={Boolean(deleteTargetId)}
        onClose={() => !isDeleting && setDeleteTargetId(null)}
        onConfirm={() =>
          deleteTargetId ? handleDeleteNote(deleteTargetId) : Promise.resolve()
        }
        title={t(
          'clinicPatients.clinicalHistoryModal.deleteNoteTitle',
          'Delete Clinical Note',
        )}
        message={t(
          'clinicPatients.clinicalHistoryModal.deleteNoteConfirm',
          'Are you sure you want to delete this clinical note? This action cannot be undone.',
        )}
        confirmText={t('common.delete', 'Delete')}
        cancelText={t('clinicPatients.addNoteModal.cancelBtn', 'Cancel')}
        loading={isDeleting}
        zIndex={1300}
      />
    </>
  );
};
