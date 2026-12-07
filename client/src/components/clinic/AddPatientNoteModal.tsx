import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useToast } from '../../core/context/ToastContext';
import { SearchableSelect, SearchableSelectOption } from '../common/SearchableSelect';
import { Pagination } from '../common/Pagination';
import { Tooltip } from '../common/Tooltip';
import { formatDate, getTodayDateString } from '../../core/utils/dateUtils';
import {
  ModalShell,
  SegmentedTabs,
  StageBadge,
  AlertBanner,
  EmptyState,
  AppIcon,
} from '../ui';

export interface PatientOptionItem {
  id: string;
  recordNumber: string;
  firstName: string;
  fatherLastName?: string | null;
  motherLastName?: string | null;
  phoneCountryCode?: string | null;
  phoneNumber?: string | null;
  branchId?: string | null;
}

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

interface AddPatientNoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  initialPatientId?: string | null;
  patientsList?: PatientOptionItem[];
}

const DEFAULT_PATIENTS_LIST: PatientOptionItem[] = [];

export const AddPatientNoteModal: React.FC<AddPatientNoteModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialPatientId,
  patientsList = DEFAULT_PATIENTS_LIST,
}) => {
  const { t } = useTranslation();
  const { success, error } = useToast();

  const [allPatients, setAllPatients] = useState<PatientOptionItem[]>(patientsList);
  const [loadingPatients, setLoadingPatients] = useState<boolean>(false);

  // Form states
  const [patientId, setPatientId] = useState<string>(initialPatientId || '');
  const [noteDate, setNoteDate] = useState<string>(getTodayDateString());
  const [topic, setTopic] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  // Existing notes history states
  const [existingNotes, setExistingNotes] = useState<PatientNoteItem[]>([]);
  const [loadingNotes, setLoadingNotes] = useState<boolean>(false);
  const [notesSearch, setNotesSearch] = useState<string>('');
  const [notesPage, setNotesPage] = useState<number>(1);
  const [notesLimit, setNotesLimit] = useState<number>(5);
  const [notesTotal, setNotesTotal] = useState<number>(0);
  const [notesTotalPages, setNotesTotalPages] = useState<number>(1);
  const [copiedNoteId, setCopiedNoteId] = useState<string | null>(null);

  const [activeMobileTab, setActiveMobileTab] = useState<'form' | 'history'>('form');

  // Fetch patient notes history
  const fetchNotes = useCallback(
    async (pId: string, pageNum: number, pageSize: number, searchKeyword: string) => {
      if (!pId) {
        setExistingNotes([]);
        setNotesTotal(0);
        setNotesTotalPages(1);
        return;
      }
      setLoadingNotes(true);
      try {
        const params = new URLSearchParams();
        params.append('page', pageNum.toString());
        params.append('limit', pageSize.toString());
        if (searchKeyword.trim()) {
          params.append('search', searchKeyword.trim());
        }
        const res = await api.get(`/clinic/patients/${pId}/notes?${params.toString()}`);
        setExistingNotes(res.data?.notes || []);
        setNotesTotal(res.data?.total || 0);
        setNotesTotalPages(res.data?.totalPages || 1);
      } catch (err: any) {
        console.warn('Failed to fetch patient existing notes:', err);
        setExistingNotes([]);
        setNotesTotal(0);
        setNotesTotalPages(1);
      } finally {
        setLoadingNotes(false);
      }
    },
    [],
  );

  // Fetch notes when patientId, page, or limit changes
  useEffect(() => {
    if (isOpen && patientId) {
      fetchNotes(patientId, notesPage, notesLimit, notesSearch);
    } else if (!patientId) {
      setExistingNotes([]);
      setNotesTotal(0);
      setNotesTotalPages(1);
    }
  }, [isOpen, patientId, notesPage, notesLimit, fetchNotes]);

  // Debounced search on notes
  const searchTimeoutRef = useRef<any>(null);
  const handleSearchChange = (val: string) => {
    setNotesSearch(val);
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    searchTimeoutRef.current = setTimeout(() => {
      setNotesPage(1);
      if (patientId) {
        fetchNotes(patientId, 1, notesLimit, val);
      }
    }, 350);
  };

  // Reset or load initial patient when modal opens
  useEffect(() => {
    if (isOpen) {
      const activeId = initialPatientId || '';
      setPatientId(activeId);
      setNoteDate(getTodayDateString());
      setTopic('');
      setNote('');
      setValidationErrors({});
      setNotesSearch('');
      setNotesPage(1);
      setActiveMobileTab('form');
      setCopiedNoteId(null);

      if (patientsList && patientsList.length > 0) {
        setAllPatients(patientsList);
      } else if (allPatients.length === 0) {
        setLoadingPatients(true);
        api
          .get('/clinic/patients?limit=100&status=ACTIVE')
          .then((res) => {
            const list = res.data?.patients || [];
            setAllPatients(list);
          })
          .catch(() => {
            // fallback
          })
          .finally(() => {
            setLoadingPatients(false);
          });
      }
    } else {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    }
  }, [isOpen, initialPatientId]);

  const selectedPatient = useMemo(() => {
    if (!patientId) return null;
    return allPatients.find((p) => p.id === patientId) || null;
  }, [allPatients, patientId]);

  const patientSelectOptions: SearchableSelectOption[] = useMemo(() => {
    return allPatients.map((p) => {
      const parts = [p.firstName, p.fatherLastName, p.motherLastName].filter(Boolean);
      const fullName = parts.join(' ').trim();
      const phone = p.phoneNumber
        ? `${p.phoneCountryCode || '+52'}${p.phoneNumber}`
        : '';
      const displayLabel = phone ? `${fullName} - ${phone}` : fullName;

      return {
        value: p.id,
        label: displayLabel,
        sublabel: p.recordNumber,
      };
    });
  }, [allPatients]);

  const handleCopyNote = (item: PatientNoteItem) => {
    const formattedDate = formatDate(item.noteDate);
    const quoteHeader = item.topic ? `[${formattedDate} - ${item.topic}]` : `[${formattedDate}]`;
    const snippet = `${quoteHeader}\n${item.note}`;

    setNote((prev) => {
      if (!prev.trim()) return snippet;
      return `${prev.trim()}\n\n${snippet}`;
    });

    setCopiedNoteId(item.id);
    setTimeout(() => {
      setCopiedNoteId(null);
    }, 2000);

    success(t('clinicPatients.addNoteModal.copiedToNote', 'Note text copied to editor'));
    setActiveMobileTab('form');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};

    if (!patientId) {
      errors.patientId = t('clinicPatients.addNoteModal.patientRequired', 'Patient is required');
    }
    if (!noteDate) {
      errors.noteDate = t('clinicPatients.addNoteModal.noteDateRequired', 'Note date is required');
    }
    if (!note.trim()) {
      errors.note = t('clinicPatients.addNoteModal.noteRequired', 'Please fill in this field.');
    }

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      return;
    }

    setIsSubmitting(true);
    try {
      await api.post(`/clinic/patients/${patientId}/notes`, {
        patientId,
        noteDate,
        topic: topic.trim() || undefined,
        note: note.trim(),
      });

      success(
        t('clinicPatients.addNoteModal.createSuccess', 'Clinical note created successfully.'),
      );
      onSuccess();
      onClose();
    } catch (err: any) {
      const msg =
        err.response?.data?.message ||
        t('clinicPatients.addNoteModal.createFailed', 'Failed to create clinical note.');
      error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('clinicPatients.addNoteModal.title', 'Add Note')}
      subtitle={t(
        'clinicPatients.addNoteModal.subtitle',
        'Record clinical observations, visit details, or treatment notes.',
      )}
      icon={<AppIcon name="description" size="md" />}
      iconVariant="blue"
      headerBadge={
        selectedPatient ? (
          <StageBadge variant="blue" size="sm">
            <span>#{selectedPatient.recordNumber}</span>
            <span>·</span>
            <span>
              {selectedPatient.firstName} {selectedPatient.fatherLastName || ''}
            </span>
          </StageBadge>
        ) : undefined
      }
      size="4xl"
      zIndex={1060}
      disableClose={isSubmitting}
      bodyClassName="!p-0 !overflow-hidden flex flex-col"
    >
      {/* Mobile Segmented Switcher (< md) */}
      <div className="md:hidden px-3 py-2 border-b border-hairline-border bg-light-surface-container-low shrink-0">
        <SegmentedTabs<'form' | 'history'>
          fullWidth
          value={activeMobileTab}
          onChange={setActiveMobileTab}
          items={[
            {
              key: 'form',
              label: t('clinicPatients.addNoteModal.tabForm', 'New Note'),
              icon: <AppIcon name="edit_note" size="sm" />,
            },
            {
              key: 'history',
              label: t('clinicPatients.addNoteModal.tabHistory', 'Existing Notes'),
              icon: <AppIcon name="history" size="sm" />,
              count: notesTotal > 0 ? notesTotal : undefined,
              countVariant: 'violet',
            },
          ]}
        />
      </div>

      {/* Main Split Body */}
      <div className="flex flex-col md:flex-row flex-1 min-h-0 overflow-hidden">
        {/* LEFT PANE: CREATE NOTE FORM */}
        <div
          className={`${
            activeMobileTab === 'form' ? 'flex' : 'hidden md:flex'
          } w-full md:w-[52%] md:border-r border-hairline-border flex-col min-h-0 overflow-y-auto bento-thin-scroll bg-light-surface`}
        >
          <form onSubmit={handleSubmit} className="flex flex-col flex-1 justify-between">
            <div className="p-4 sm:p-6 flex flex-col gap-4">
              {/* Top Row: Patient & Note Date */}
              <div className="grid grid-cols-1 sm:grid-cols-[1.2fr_0.8fr] gap-3.5">
                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1.5">
                    {t('clinicPatients.addNoteModal.patient', 'Patient')}{' '}
                    <span className="text-red-500">*</span>
                  </label>
                  <SearchableSelect
                    options={patientSelectOptions}
                    value={patientId}
                    onChange={(val) => {
                      setPatientId(val);
                      setNotesPage(1);
                      setNotesSearch('');
                      if (validationErrors.patientId) {
                        setValidationErrors((prev) => ({ ...prev, patientId: '' }));
                      }
                    }}
                    placeholder={
                      loadingPatients
                        ? t('common.loading', 'Loading...')
                        : t('clinicPatients.addNoteModal.patientPlaceholder', 'Select patient...')
                    }
                    searchPlaceholder={t(
                      'clinicPatients.searchPlaceholder',
                      'Search by patient name, record #, phone...',
                    )}
                  />
                  {validationErrors.patientId && (
                    <span className="block text-label-sm text-red-500 mt-1 font-medium">
                      {validationErrors.patientId}
                    </span>
                  )}
                </div>

                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1.5">
                    {t('clinicPatients.addNoteModal.noteDate', 'Note Date')}{' '}
                    <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    className={`ui-input !min-h-[40px] ${
                      validationErrors.noteDate ? '!border-red-500' : ''
                    }`}
                    value={noteDate}
                    onChange={(e) => {
                      setNoteDate(e.target.value);
                      if (validationErrors.noteDate) {
                        setValidationErrors((prev) => ({ ...prev, noteDate: '' }));
                      }
                    }}
                  />
                  {validationErrors.noteDate && (
                    <span className="block text-label-sm text-red-500 mt-1 font-medium">
                      {validationErrors.noteDate}
                    </span>
                  )}
                </div>
              </div>

              {/* Topic Field */}
              <div>
                <label className="block text-label-md font-semibold text-light-on-surface mb-1.5">
                  {t('clinicPatients.addNoteModal.topic', 'Topic')}
                </label>
                <input
                  type="text"
                  className="ui-input !min-h-[40px]"
                  placeholder={t(
                    'clinicPatients.addNoteModal.topicPlaceholder',
                    'Enter topic or subject...',
                  )}
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  maxLength={255}
                />
                <span className="block text-label-sm text-light-on-surface-variant mt-1">
                  {t(
                    'clinicPatients.addNoteModal.topicHelp',
                    'Optional: Add a topic or subject for this note to help categorize it.',
                  )}
                </span>
              </div>

              {/* Note Field */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-label-md font-semibold text-light-on-surface m-0">
                    {t('clinicPatients.addNoteModal.note', 'Note')}{' '}
                    <span className="text-red-500">*</span>
                  </label>
                  {notesTotal > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveMobileTab('history')}
                      className="md:hidden inline-flex items-center gap-1 text-label-sm font-semibold text-medical-blue cursor-pointer bg-transparent border-0 p-0"
                    >
                      <AppIcon name="history" size="xs" />
                      <span>
                        {t('clinicPatients.addNoteModal.tabHistory', 'Existing Notes')} ({notesTotal})
                      </span>
                    </button>
                  )}
                </div>
                <textarea
                  className={`ui-textarea min-h-[110px] sm:min-h-[135px] ${
                    validationErrors.note ? '!border-red-500' : ''
                  }`}
                  placeholder={t(
                    'clinicPatients.addNoteModal.notePlaceholder',
                    'Enter a note about this patient...',
                  )}
                  value={note}
                  onChange={(e) => {
                    setNote(e.target.value);
                    if (validationErrors.note) {
                      setValidationErrors((prev) => ({ ...prev, note: '' }));
                    }
                  }}
                  rows={5}
                />
                {validationErrors.note && (
                  <span className="block text-label-sm text-red-500 mt-1 font-medium">
                    {validationErrors.note}
                  </span>
                )}
                <span className="block text-label-sm text-light-on-surface-variant mt-1">
                  {t(
                    'clinicPatients.addNoteModal.noteHelp',
                    "Add detailed notes about the patient's visit, treatment, or any other relevant information.",
                  )}
                </span>
              </div>

              <AlertBanner
                variant="info"
                message={t(
                  'clinicPatients.addNoteModal.auditNotice',
                  'Each note records the creator and timestamp for audit purposes.',
                )}
              />
            </div>

            {/* Left Pane Footer */}
            <div className="px-4 sm:px-6 py-3.5 border-t border-hairline-border bg-light-surface-container-low flex items-center justify-end gap-3 shrink-0">
              <button
                type="button"
                className="ui-btn-secondary !min-h-[42px]"
                onClick={onClose}
                disabled={isSubmitting}
              >
                {t('clinicPatients.addNoteModal.cancelBtn', 'Cancel')}
              </button>
              <button
                type="submit"
                className="ui-btn-primary !min-h-[42px]"
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <AppIcon name="progress_activity" size="sm" className="animate-spin" />
                    <span>{t('clinicPatients.addNoteModal.savingBtn', 'Saving...')}</span>
                  </>
                ) : (
                  <>
                    <AppIcon name="save" size="sm" />
                    <span>{t('clinicPatients.addNoteModal.saveBtn', 'Save Note')}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* RIGHT PANE: PATIENT EXISTING NOTES */}
        <div
          className={`${
            activeMobileTab === 'history' ? 'flex' : 'hidden md:flex'
          } w-full md:w-[48%] flex-col min-h-0 bg-light-surface-container-low overflow-hidden`}
        >
          {/* History Pane Header */}
          <div className="px-4 py-3.5 border-b border-hairline-border bg-light-surface flex flex-col gap-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AppIcon name="history" size="sm" className="text-violet-600" />
                <h3 className="text-body-md font-bold m-0 text-light-on-surface">
                  {t('clinicPatients.addNoteModal.historyTitle', 'Clinical Notes History')}
                </h3>
                {patientId && (
                  <StageBadge variant="violet" size="sm">
                    {t('clinicPatients.addNoteModal.notesCount', {
                      count: notesTotal,
                      defaultValue: `${notesTotal} notes`,
                    })}
                  </StageBadge>
                )}
              </div>

              {patientId && (
                <Tooltip content={t('clinicPatients.addNoteModal.refreshNotes', 'Refresh notes')}>
                  <button
                    type="button"
                    className="ui-btn-icon !w-8 !h-8"
                    onClick={() => fetchNotes(patientId, notesPage, notesLimit, notesSearch)}
                    aria-label={t('clinicPatients.addNoteModal.refreshNotes', 'Refresh notes')}
                  >
                    <AppIcon
                      name="refresh"
                      size="xs"
                      className={loadingNotes ? 'animate-spin' : ''}
                    />
                  </button>
                </Tooltip>
              )}
            </div>

            {patientId && (
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant flex items-center">
                  <AppIcon name="search" size="xs" />
                </span>
                <input
                  type="text"
                  className="ui-input !pl-8 !min-h-[38px] !text-body-sm"
                  placeholder={t(
                    'clinicPatients.addNoteModal.searchNotesPlaceholder',
                    'Search past notes by topic or content...',
                  )}
                  value={notesSearch}
                  onChange={(e) => handleSearchChange(e.target.value)}
                />
                {notesSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setNotesSearch('');
                      setNotesPage(1);
                      fetchNotes(patientId, 1, notesLimit, '');
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-light-on-surface-variant hover:text-light-on-surface cursor-pointer bg-transparent border-0"
                    aria-label={t('common.clear', 'Clear')}
                  >
                    <AppIcon name="close" size="xs" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* History Cards Scrollable Area */}
          <div className="p-4 overflow-y-auto flex-1 bento-thin-scroll flex flex-col gap-3">
            {!patientId ? (
              <EmptyState
                icon={<AppIcon name="person_search" size="lg" />}
                title={t(
                  'clinicPatients.addNoteModal.noPatientSelected',
                  'Select a patient above to view their previous clinical notes.',
                )}
                description={t(
                  'clinicPatients.addNoteModal.patientPlaceholder',
                  'Select patient from the list on the left.',
                )}
              />
            ) : loadingNotes ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-light-on-surface-variant m-auto">
                <AppIcon name="progress_activity" size="lg" className="animate-spin text-medical-blue" />
                <p className="text-body-sm m-0">
                  {t('clinicPatients.addNoteModal.loadingNotes', 'Loading patient notes...')}
                </p>
              </div>
            ) : existingNotes.length === 0 ? (
              <EmptyState
                icon={<AppIcon name="description" size="lg" />}
                title={
                  notesSearch
                    ? t('clinicPatients.addNoteModal.noSearchMatch', 'No notes match your search.')
                    : t(
                        'clinicPatients.addNoteModal.noNotesFound',
                        'No previous clinical notes recorded for this patient.',
                      )
                }
                description={
                  notesSearch
                    ? t('common.tryAnotherSearch', 'Try a different keyword or clear search.')
                    : t(
                        'clinicPatients.addNoteModal.noNotesHelp',
                        "This will be the first note added to this patient's record.",
                      )
                }
              />
            ) : (
              existingNotes.map((item) => {
                const isCopied = copiedNoteId === item.id;
                return (
                  <div
                    key={item.id}
                    className="bg-light-surface border border-hairline-border rounded-xl p-3.5 shadow-xs flex flex-col gap-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <StageBadge variant="blue" size="sm">
                          <AppIcon name="calendar_today" size="xs" />
                          <span>{formatDate(item.noteDate)}</span>
                        </StageBadge>

                        {item.topic && (
                          <StageBadge variant="violet" size="sm">
                            <span>{item.topic}</span>
                          </StageBadge>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleCopyNote(item)}
                        aria-label={t('clinicPatients.addNoteModal.copyToNote', 'Copy to Note')}
                        className={`inline-flex items-center gap-1 px-2.5 min-h-[30px] rounded-lg text-label-sm font-semibold shrink-0 transition-colors cursor-pointer border ${
                          isCopied
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                            : 'bg-sky-500/10 border-sky-500/20 text-sky-700 dark:text-sky-300 hover:bg-sky-500/15'
                        }`}
                      >
                        <AppIcon name={isCopied ? 'check' : 'content_copy'} size="xs" />
                        <span>
                          {isCopied
                            ? t('common.copied', 'Copied')
                            : t('clinicPatients.addNoteModal.copyToNote', 'Copy to Note')}
                        </span>
                      </button>
                    </div>

                    <div className="text-body-sm leading-relaxed text-light-on-surface whitespace-pre-wrap break-words bg-light-surface-container-low px-3 py-2 rounded-lg border border-hairline-border">
                      {item.note}
                    </div>

                    <div className="flex items-center justify-between flex-wrap gap-1.5 text-label-sm text-light-on-surface-variant">
                      <span className="inline-flex items-center gap-1">
                        <AppIcon name="person" size="xs" />
                        <span>
                          {item.createdBy?.name ||
                            t('clinicPatients.clinicalHistoryModal.createdBy', 'Doctor')}
                        </span>
                      </span>

                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <AppIcon name="schedule" size="xs" />
                        <span>
                          {t('clinicPatients.addNoteModal.createdOn', 'Created on')}{' '}
                          {formatDate(item.createdAt)}
                        </span>
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* History Pane Footer: Rule 11 Pagination */}
          {notesTotal > 0 && (
            <div className="px-3.5 py-2 border-t border-hairline-border bg-light-surface shrink-0">
              <Pagination
                currentPage={notesPage}
                totalPages={notesTotalPages}
                totalItems={notesTotal}
                pageSize={notesLimit}
                pageSizeOptions={[5, 10, 25, 50]}
                onPageChange={(p) => setNotesPage(p)}
                onPageSizeChange={(sz) => {
                  setNotesLimit(sz);
                  setNotesPage(1);
                }}
              />
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  );
};
