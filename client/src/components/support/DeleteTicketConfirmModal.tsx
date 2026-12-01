import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../../core/context/ToastContext';
import { supportService, SupportTicket } from '../../services/supportService';
import { DeleteConfirmationModal } from '../common/DeleteConfirmationModal';

interface DeleteTicketConfirmModalProps {
  isOpen: boolean;
  ticket: SupportTicket | null;
  onClose: () => void;
  onSuccess: (deletedId: string) => void;
}

export const DeleteTicketConfirmModal: React.FC<DeleteTicketConfirmModalProps> = ({
  isOpen,
  ticket,
  onClose,
  onSuccess,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const [isDeleting, setIsDeleting] = useState(false);

  if (!ticket) return null;

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await supportService.deleteTicket(ticket.id);
      toast.success(t('support.deleteSuccess', 'Support ticket deleted successfully.'));
      onSuccess(ticket.id);
      onClose();
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <DeleteConfirmationModal
      isOpen={isOpen}
      onClose={() => !isDeleting && onClose()}
      onConfirm={handleDelete}
      title={`${t('support.deleteTicketTitle', 'Delete Support Ticket')}?`}
      entityName={`#${ticket.ticketNumber} (${ticket.title})`}
      message={`${t(
        'support.deleteTicketWarning',
        'Are you sure you want to delete this ticket? This will permanently delete ticket',
      )} #${ticket.ticketNumber} (${ticket.title}) ${t(
        'support.deleteTicketWarningFollowup',
        'and all its conversation history. This action cannot be undone.',
      )}`}
      confirmText={t('common.delete', 'Delete Ticket')}
      loading={isDeleting}
      zIndex={1150}
    />
  );
};
