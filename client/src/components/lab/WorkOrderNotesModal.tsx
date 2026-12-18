import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../../core/context/ToastContext';
import { useAuth } from '../../core/context/AuthContext';
import { Tooltip } from '../common/Tooltip';
import { DeleteConfirmationModal } from '../common/DeleteConfirmationModal';
import {
  workOrderService,
  WorkOrderListItem,
  WorkOrderNoteItem,
} from '../../services/workOrderService';
import { formatDateTime } from '../../core/utils/dateUtils';
import {
  ModalShell,
  StageBadge,
  EmptyState,
  AppIcon,
} from '../ui';

interface WorkOrderNotesModalProps {
  workOrder: WorkOrderListItem | null;
  isOpen: boolean;
  onClose: () => void;
  onNoteAdded: () => void;
}

export const WorkOrderNotesModal: React.FC<WorkOrderNotesModalProps> = ({
  workOrder,
  isOpen,
  onClose,
  onNoteAdded,
}) => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { user, isTenantAdmin, isLabAdmin } = useAuth();
  const isAdmin = Boolean(isTenantAdmin || isLabAdmin || user?.isSuperAdmin);

  const [newNote, setNewNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localNotes, setLocalNotes] = useState<WorkOrderNoteItem[]>([]);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState('');
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);
  const [noteToDelete, setNoteToDelete] = useState<WorkOrderNoteItem | null>(null);
  const [deletingNote, setDeletingNote] = useState(false);

  useEffect(() => {
    if (workOrder) {
      setLocalNotes((workOrder.notesHistory as WorkOrderNoteItem[]) || []);
      setNewNote('');
      setEditingNoteId(null);
      setEditingNoteText('');
      setNoteToDelete(null);
    }
  }, [workOrder]);

  if (!isOpen || !workOrder) return null;

  const notesList: WorkOrderNoteItem[] = localNotes;

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = newNote.trim();
    if (!val) return;

    setSubmitting(true);
    try {
      const created = await workOrderService.addNote(workOrder.id, val);
      setLocalNotes((prev) => [created, ...prev]);
      toast.success(t('workOrders.notesModal.addSuccess', 'Note added successfully'));
      setNewNote('');
      onNoteAdded();
    } catch (err: any) {
      console.error('Failed to add note', err);
      toast.error(
        err?.response?.data?.message ||
          t('workOrders.notesModal.addFailed', 'Failed to add note'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEditNote = (item: WorkOrderNoteItem) => {
    setEditingNoteId(item.id);
    setEditingNoteText(item.note);
  };

  const handleCancelEditNote = () => {
    setEditingNoteId(null);
    setEditingNoteText('');
  };

  const handleSaveEditNote = async (noteId: string) => {
    const text = editingNoteText.trim();
    if (!text || !workOrder) return;

    setSavingNoteId(noteId);
    try {
      const updated = await workOrderService.updateNote(workOrder.id, noteId, text);
      setLocalNotes((prev) =>
        prev.map((n) => (n.id === noteId ? { ...n, note: updated.note } : n)),
      );
      setEditingNoteId(null);
      setEditingNoteText('');
      toast.success(t('workOrders.editModal.updateNoteSuccess', 'Note updated successfully.'));
      onNoteAdded();
    } catch (err: any) {
      console.error('Failed to update note', err);
      toast.error(
        err?.response?.data?.message ||
          t('workOrders.editModal.updateNoteFailed', 'Failed to update note.'),
      );
    } finally {
      setSavingNoteId(null);
    }
  };

  const handleConfirmDeleteNote = async () => {
    if (!noteToDelete || !workOrder) return;
    setDeletingNote(true);
    try {
      await workOrderService.deleteNote(workOrder.id, noteToDelete.id);
      setLocalNotes((prev) => prev.filter((n) => n.id !== noteToDelete.id));
      setNoteToDelete(null);
      toast.success(t('workOrders.editModal.deleteNoteSuccess', 'Note deleted successfully.'));
      onNoteAdded();
    } catch (err: any) {
      console.error('Failed to delete note', err);
      toast.error(
        err?.response?.data?.message ||
          t('workOrders.editModal.deleteNoteFailed', 'Failed to delete note.'),
      );
    } finally {
      setDeletingNote(false);
    }
  };

  return (
    <>
      <ModalShell
        isOpen={isOpen}
        onClose={onClose}
        title={t('workOrders.notesModal.title', 'Notes & History')}
        subtitle={`${t('workOrders.folio', 'Folio')}: ${workOrder.folioNumber}${
          workOrder.patient ? ` · ${workOrder.patient}` : ''
        }`}
        icon="speaker_notes"
        iconVariant="blue"
        size="md"
        zIndex={1060}
        headerBadge={
          <StageBadge variant="blue" size="sm" mono>
            {notesList.length}
          </StageBadge>
        }
        bodyClassName="space-y-3 min-h-[220px] max-h-[420px] bento-thin-scroll"
        footer={
          <form onSubmit={handleAddNote} className="w-full flex items-center gap-2">
            <input
              type="text"
              className="ui-input flex-1"
              placeholder={t(
                'workOrders.notesModal.inputPlaceholder',
                'Write a note or update for this order...',
              )}
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              disabled={submitting}
            />
            <button
              type="submit"
              className="ui-btn-primary shrink-0"
              disabled={submitting || !newNote.trim()}
            >
              {submitting ? (
                <AppIcon name="progress_activity" size="md" className="animate-spin" />
              ) : (
                <>
                  <AppIcon name="send" size="md" />
                  <span>{t('common.add', 'Add')}</span>
                </>
              )}
            </button>
          </form>
        }
      >
        {notesList.length === 0 ? (
          <EmptyState
            icon="speaker_notes_off"
            title={t('workOrders.notesModal.empty', 'No notes recorded yet for this work order.')}
          />
        ) : (
          notesList.map((item) => {
            const isAuthor = Boolean(
              user?.id &&
                (item.userId === user.id || (item.user && item.user.id === user.id)),
            );
            const canEditOrDelete = isAdmin || isAuthor;
            const isEditing = editingNoteId === item.id;

            return (
              <div
                key={item.id}
                className="p-3.5 rounded-md bg-slate-well border border-hairline-border flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 font-body text-label-md font-bold text-light-on-surface">
                    <AppIcon name="person" size="sm" className="text-light-primary" />
                    <span>{item.doctor?.name || item.user?.name || t('common.user', 'User')}</span>
                    {item.doctor && (
                      <StageBadge variant="blue" size="sm">
                        {t('workOrders.createdByDoctorBadge', 'Doctor')}
                      </StageBadge>
                    )}
                    {isAuthor && (
                      <StageBadge variant="blue" size="sm">
                        {t('common.you', 'You')}
                      </StageBadge>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                      <AppIcon name="schedule" size="sm" />
                      <span>{formatDateTime(item.createdAt)}</span>
                    </span>

                    {canEditOrDelete && !isEditing && (
                      <div className="flex items-center gap-1">
                        <Tooltip content={t('common.edit', 'Edit')}>
                          <button
                            type="button"
                            onClick={() => handleStartEditNote(item)}
                            className="ui-action-well-blue min-h-[28px] min-w-[28px]"
                            aria-label={t('common.edit', 'Edit')}
                          >
                            <AppIcon name="edit" size="sm" />
                          </button>
                        </Tooltip>

                        <Tooltip content={t('common.delete', 'Delete')}>
                          <button
                            type="button"
                            onClick={() => setNoteToDelete(item)}
                            className="ui-action-well-rose min-h-[28px] min-w-[28px]"
                            aria-label={t('common.delete', 'Delete')}
                          >
                            <AppIcon name="delete" size="sm" />
                          </button>
                        </Tooltip>
                      </div>
                    )}
                  </div>
                </div>

                {isEditing ? (
                  <div className="flex flex-col gap-2 mt-1">
                    <textarea
                      rows={2}
                      className="ui-textarea text-body-sm resize-y"
                      value={editingNoteText}
                      onChange={(e) => setEditingNoteText(e.target.value)}
                      disabled={savingNoteId === item.id}
                      autoFocus
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        className="ui-btn-secondary min-h-[34px] px-3 py-1 text-label-md"
                        onClick={handleCancelEditNote}
                        disabled={savingNoteId === item.id}
                      >
                        <AppIcon name="close" size="sm" />
                        <span>{t('common.cancel', 'Cancel')}</span>
                      </button>
                      <button
                        type="button"
                        className="ui-btn-primary min-h-[34px] px-3 py-1 text-label-md"
                        onClick={() => handleSaveEditNote(item.id)}
                        disabled={savingNoteId === item.id || !editingNoteText.trim()}
                      >
                        <AppIcon
                          name={savingNoteId === item.id ? 'progress_activity' : 'check'}
                          size="sm"
                          className={savingNoteId === item.id ? 'animate-spin' : ''}
                        />
                        <span>{t('common.save', 'Save')}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="font-body text-body-sm text-light-on-surface m-0 leading-relaxed whitespace-pre-wrap">
                    {item.note}
                  </p>
                )}
              </div>
            );
          })
        )}
      </ModalShell>

      <DeleteConfirmationModal
        isOpen={Boolean(noteToDelete)}
        onClose={() => !deletingNote && setNoteToDelete(null)}
        onConfirm={handleConfirmDeleteNote}
        title={t('workOrders.editModal.deleteNoteConfirmTitle', 'Delete Note')}
        message={t(
          'workOrders.editModal.deleteNoteConfirmMsg',
          'Are you sure you want to delete this note? This action cannot be undone.',
        )}
        confirmText={t('common.delete', 'Delete')}
        loading={deletingNote}
        zIndex={1120}
      />
    </>
  );
};
