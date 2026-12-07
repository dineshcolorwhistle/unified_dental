import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../../core/context/ToastContext';
import { supportService, type TicketImage } from '../../services/supportService';
import { ModalShell } from '../ui/ModalShell';
import { AlertBanner } from '../ui/AlertBanner';
import { AppIcon } from '../ui/AppIcon';
import { TicketImageUploader } from './TicketImageUploader';

interface CreateTicketModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  branchId?: string;
}

export const CreateTicketModal: React.FC<CreateTicketModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  branchId,
}) => {
  const { t } = useTranslation();
  const toast = useToast();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<TicketImage[]>([]);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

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
      await supportService.createTicket({
        title: title.trim(),
        description: description.trim(),
        images,
        branchId,
      });

      toast.success(
        t(
          'support.createSuccess',
          'Support ticket created successfully! Platform Admins have been notified.',
        ),
      );
      setTitle('');
      setDescription('');
      setImages([]);
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Failed to create ticket:', err);
      toast.error(
        err?.response?.data?.message || t('support.createError', 'Failed to create support ticket.'),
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
      icon="support_agent"
      iconVariant="blue"
      title={t('support.createTicketTitle', 'Create Support Ticket')}
      subtitle={t(
        'support.createTicketSubtitle',
        'Submit your query or technical issue directly to Platform Support.',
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
            form="create-support-ticket-form"
            disabled={isSubmitting || uploadingImage}
            className="ui-btn-primary w-full sm:w-auto"
          >
            {isSubmitting && (
              <AppIcon name="progress_activity" size="sm" className="animate-spin" />
            )}
            <span>{t('support.submitTicket', 'Submit Ticket')}</span>
          </button>
        </>
      }
    >
      <form id="create-support-ticket-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label className="block font-label text-body-sm font-semibold text-light-on-surface">
            {t('support.ticketName', 'Ticket Name')}{' '}
            <span className="text-light-error">*</span>
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('support.ticketNamePlaceholder', 'Brief summary of the issue...')}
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
            placeholder={t(
              'support.descriptionPlaceholder',
              'Provide detailed information about the issue, steps to reproduce, or assistance needed...',
            )}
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
          allowMultipleOnEmpty
        />

        <AlertBanner
          variant="blue"
          message={t(
            'support.autoTrackingNotice',
            'Your Tenant details, Branch, Author name, and creation timestamp will be recorded automatically with this ticket.',
          )}
        />
      </form>
    </ModalShell>
  );
};
