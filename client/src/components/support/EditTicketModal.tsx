import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../../core/context/ToastContext';
import {
  supportService,
  type SupportTicket,
  type TicketImage,
} from '../../services/supportService';
import { ModalShell } from '../ui/ModalShell';
import { AppIcon } from '../ui/AppIcon';
import { TicketImageUploader } from './TicketImageUploader';

interface EditTicketModalProps {
  isOpen: boolean;
  ticket: SupportTicket | null;
  onClose: () => void;
  onSuccess: (updated: SupportTicket) => void;
}

export const EditTicketModal: React.FC<EditTicketModalProps> = ({
  isOpen,
  ticket,
  onClose,
  onSuccess,
}) => {
  const { t } = useTranslation();
  const toast = useToast();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<TicketImage[]>([]);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (ticket) {
      setTitle(ticket.title || '');
      setDescription(ticket.description || '');
      setImages(ticket.images || []);
    }
  }, [ticket]);

  if (!ticket) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!title.trim()) {
      toast.error(t('support.titleRequired', 'Ticket Name is required.'));
      return;
    }

    if (!description.trim()) {
      toast.error(t('support.descRequired', 'Description is required.'));
      return;
    }

    setIsSubmitting(true);
    try {
      const updated = await supportService.updateTicket(ticket.id, {
        title: title.trim(),
        description: description.trim(),
        images,
      });

      toast.success(t('support.updateSuccess', 'Support ticket updated successfully.'));
      onSuccess(updated);
      onClose();
    } catch (err: any) {
      console.error('Failed to update ticket:', err);
      toast.error(
        err?.response?.data?.message || t('support.updateError', 'Failed to update support ticket.'),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      disableClose={isSubmitting}
      size="md"
      icon="edit_note"
      iconVariant="blue"
      title={`${t('support.editTicketTitle', 'Edit Support Ticket')} #${ticket.ticketNumber}`}
      subtitle={t(
        'support.editTicketSubtitle',
        'Modify ticket information or image attachments.',
      )}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="ui-btn-secondary w-full sm:w-auto"
          >
            {t('common.cancel', 'Cancel')}
          </button>
          <button
            type="submit"
            form="edit-support-ticket-form"
            disabled={isSubmitting || uploadingImage}
            className="ui-btn-primary w-full sm:w-auto"
          >
            {isSubmitting && (
              <AppIcon name="progress_activity" size="sm" className="animate-spin" />
            )}
            <span>{t('common.saveChanges', 'Save Changes')}</span>
          </button>
        </>
      }
    >
      <form id="edit-support-ticket-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label className="block font-label text-body-sm font-semibold text-light-on-surface">
            {t('support.ticketName', 'Ticket Name')}{' '}
            <span className="text-light-error">*</span>
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            required
            className="ui-input"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block font-label text-body-sm font-semibold text-light-on-surface">
            {t('support.description', 'Description')}{' '}
            <span className="text-light-error">*</span>
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={5}
            required
            className="ui-textarea leading-relaxed"
          />
        </div>

        <TicketImageUploader
          images={images}
          onChange={setImages}
          uploading={uploadingImage}
          onUploadingChange={setUploadingImage}
        />
      </form>
    </ModalShell>
  );
};
