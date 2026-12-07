import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useToast } from '../../core/context/ToastContext';
import { useAuth } from '../../core/context/AuthContext';
import {
  supportService,
  type SupportTicket,
  type SupportTicketMessage,
  type SupportTicketStatus,
} from '../../services/supportService';
import { formatDateTime, formatTime } from '../../core/utils/dateUtils';
import { ModalShell } from '../ui/ModalShell';
import { StageBadge } from '../ui/StageBadge';
import { AlertBanner } from '../ui/AlertBanner';
import { AppIcon } from '../ui/AppIcon';

interface TicketDetailModalProps {
  isOpen: boolean;
  ticketId: string | null;
  onClose: () => void;
  onTicketUpdated?: (updated: SupportTicket) => void;
}

export const TicketDetailModal: React.FC<TicketDetailModalProps> = ({
  isOpen,
  ticketId,
  onClose,
  onTicketUpdated,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const { user, isTenantAdmin, isLabAdmin } = useAuth();

  const [ticket, setTicket] = useState<SupportTicket | null>(null);
  const [loading, setLoading] = useState(true);
  const [messages, setMessages] = useState<SupportTicketMessage[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [selectedLightboxImage, setSelectedLightboxImage] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const isPlatformAdmin = Boolean(user?.isSuperAdmin);
  const canUpdateStatus = Boolean(isPlatformAdmin || isLabAdmin);

  const fetchTicketDetails = async (id: string) => {
    setLoading(true);
    try {
      const data = await supportService.getTicketById(id);
      setTicket(data);
      setMessages(data.messages || []);
    } catch (err: any) {
      console.error('Failed to load ticket details:', err);
      toast.error(
        err?.response?.data?.message || t('support.loadError', 'Failed to load ticket details.'),
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && ticketId) {
      fetchTicketDetails(ticketId);
    } else {
      setTicket(null);
      setMessages([]);
      setNewMessage('');
      setSelectedLightboxImage(null);
    }
  }, [isOpen, ticketId]);

  useEffect(() => {
    if (messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages]);

  if (!ticketId) return null;

  const handleStatusChange = async (newStatus: SupportTicketStatus) => {
    if (!ticket || ticket.status === newStatus) return;

    setUpdatingStatus(true);
    try {
      const updated = await supportService.updateStatus(ticket.id, newStatus);
      setTicket((prev) => (prev ? { ...prev, status: updated.status } : null));
      toast.success(
        t('support.statusUpdated', 'Ticket status updated to {{status}}', {
          status: newStatus.replace(/_/g, ' '),
        }),
      );
      if (onTicketUpdated) onTicketUpdated(updated);
    } catch (err: any) {
      console.error('Failed to update status:', err);
      toast.error(
        err?.response?.data?.message ||
          t('support.statusUpdateError', 'Failed to update ticket status.'),
      );
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !ticket) return;

    if (ticket.status === 'COMPLETED') {
      toast.error(
        t('support.completedCannotReply', 'Cannot reply to a completed ticket. Conversation is closed.'),
      );
      return;
    }

    setSendingMessage(true);
    try {
      const sent = await supportService.addMessage(ticket.id, newMessage.trim());
      setMessages((prev) => [...prev, sent]);
      setNewMessage('');
      if (onTicketUpdated) {
        onTicketUpdated({
          ...ticket,
          _count: { messages: (ticket._count?.messages || messages.length) + 1 },
        });
      }
    } catch (err: any) {
      console.error('Failed to send message:', err);
      toast.error(err?.response?.data?.message || t('support.sendError', 'Failed to send message.'));
    } finally {
      setSendingMessage(false);
    }
  };

  const renderStatusBadge = (status: SupportTicketStatus) => {
    switch (status) {
      case 'CREATED':
        return (
          <StageBadge variant="amber" showDot>
            {t('support.statusCreated', 'Created (Awaiting Action)')}
          </StageBadge>
        );
      case 'IN_PROGRESS':
        return (
          <StageBadge variant="blue" showDot>
            {t('support.statusInProgress', 'In Progress')}
          </StageBadge>
        );
      case 'COMPLETED':
        return (
          <StageBadge variant="emerald" showDot>
            {t('support.statusCompleted', 'Completed')}
          </StageBadge>
        );
    }
  };

  return (
    <>
      <ModalShell
        isOpen={isOpen}
        onClose={onClose}
        size="2xl"
        icon="support_agent"
        iconVariant="blue"
        title={ticket?.title || t('common.loading', 'Loading...')}
        headerBadge={
          <div className="flex flex-wrap items-center gap-2">
            <StageBadge variant="blue" size="sm" mono>
              #{ticket?.ticketNumber || '...'}
            </StageBadge>
            {ticket &&
              (canUpdateStatus ? (
                <select
                  value={ticket.status}
                  disabled={updatingStatus}
                  onChange={(e) => handleStatusChange(e.target.value as SupportTicketStatus)}
                  aria-label={t('common.status', 'Status')}
                  className="ui-select !min-h-[32px] py-1 pl-2.5 pr-7 text-label-md font-semibold"
                >
                  <option value="CREATED">{t('support.statusCreated', 'Created')}</option>
                  <option value="IN_PROGRESS">
                    {t('support.statusInProgress', 'In Progress')}
                  </option>
                  <option value="COMPLETED">{t('support.statusCompleted', 'Completed')}</option>
                </select>
              ) : (
                renderStatusBadge(ticket.status)
              ))}
          </div>
        }
        bodyClassName="!p-0 flex flex-col overflow-hidden"
      >
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-light-on-surface-variant">
            <AppIcon
              name="progress_activity"
              size="xl"
              className="animate-spin text-light-primary"
            />
            <span className="font-body text-body-sm">
              {t('support.loadingTicket', 'Loading ticket conversation...')}
            </span>
          </div>
        ) : !ticket ? (
          <div className="py-12 px-6 text-center font-body text-body-md text-light-on-surface-variant">
            {t('support.notFound', 'Support ticket not found.')}
          </div>
        ) : (
          <div className="flex flex-col h-[70vh] min-h-[380px]">
            {/* Metadata Ribbon */}
            <div className="px-4 sm:px-6 py-3 bg-light-surface-container-low border-b border-hairline-border flex flex-wrap items-center gap-x-5 gap-y-2 text-label-md text-light-on-surface-variant shrink-0">
              <div className="inline-flex items-center gap-1.5">
                <AppIcon name="apartment" size="sm" className="text-light-primary" />
                <span>
                  <strong className="text-light-on-surface">
                    {t('support.tenant', 'Tenant')}:
                  </strong>{' '}
                  {ticket.tenant?.name || 'N/A'}
                </span>
              </div>
              {ticket.branch && (
                <div className="inline-flex items-center gap-1.5">
                  <AppIcon name="store" size="sm" className="text-stage-violet-text" />
                  <span>
                    <strong className="text-light-on-surface">
                      {t('support.branch', 'Branch')}:
                    </strong>{' '}
                    {ticket.branch.name}
                  </span>
                </div>
              )}
              <div className="inline-flex items-center gap-1.5">
                <AppIcon name="person" size="sm" className="text-stage-blue-text" />
                <span>
                  <strong className="text-light-on-surface">
                    {t('support.createdBy', 'Created By')}:
                  </strong>{' '}
                  {ticket.createdBy?.name || t('common.user', 'User')}
                </span>
              </div>
              <div className="inline-flex items-center gap-1.5 tabular-nums">
                <AppIcon name="schedule" size="sm" className="text-stage-amber-text" />
                <span>
                  <strong className="text-light-on-surface">
                    {t('support.date', 'Created')}:
                  </strong>{' '}
                  {formatDateTime(ticket.createdAt)}
                </span>
              </div>
            </div>

            {/* Thread Messages */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-light-surface">
              {/* Original Issue Card */}
              <div className="rounded-lg border border-hairline-border bg-stage-slate-bg p-4 sm:p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center font-headline text-label-md font-bold shrink-0">
                      {ticket.createdBy?.name ? ticket.createdBy.name.charAt(0).toUpperCase() : 'L'}
                    </span>
                    <div>
                      <div className="font-label text-body-sm font-semibold text-light-on-surface">
                        {ticket.createdBy?.name || t('support.roleLabAdmin', 'Lab Admin')}
                      </div>
                      <div className="font-body text-[11px] text-light-on-surface-variant">
                        {t('support.originalTicketDescription', 'Original Ticket Description')} •{' '}
                        {formatTime(ticket.createdAt)}
                      </div>
                    </div>
                  </div>
                  <StageBadge variant="blue" size="sm">
                    {t('support.roleLabAdmin', 'Lab Admin')}
                  </StageBadge>
                </div>

                <div className="font-body text-body-md text-light-on-surface leading-relaxed whitespace-pre-wrap">
                  {ticket.description}
                </div>

                {ticket.images && ticket.images.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="font-label text-label-md font-semibold text-light-on-surface-variant">
                      {t('support.attachedScreenshots', 'Attached Images ({{count}}):', {
                        count: ticket.images.length,
                      })}
                    </div>
                    <div className="flex flex-wrap gap-3">
                      {ticket.images.map((img, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setSelectedLightboxImage(img.url)}
                          title={t('support.clickToZoom', 'Click to view full image')}
                          className="group relative w-36 h-24 rounded-md overflow-hidden border border-hairline-border bg-slate-950 flex items-center justify-center"
                        >
                          <img
                            src={img.url}
                            alt={img.name}
                            className="max-w-full max-h-full object-contain"
                          />
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-sm bg-black/70 text-white inline-flex items-center">
                            <AppIcon name="zoom_in" size="xs" />
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {messages.length === 0 ? (
                <div className="py-6 text-center font-body text-body-sm text-light-on-surface-variant italic">
                  {t(
                    'support.noRepliesYet',
                    'No replies in this thread yet. Platform Support will respond shortly.',
                  )}
                </div>
              ) : (
                messages.map((msg) => {
                  const isPlatformSender = Boolean(msg.sender?.isSuperAdmin);
                  const isMe = msg.senderId === user?.id;

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                    >
                      <div className="flex items-center gap-2 mb-1 px-1">
                        <span className="font-label text-body-sm font-semibold text-light-on-surface">
                          {msg.sender?.name || t('common.user', 'User')}
                        </span>
                        <StageBadge variant={isPlatformSender ? 'violet' : 'emerald'} size="sm">
                          {isPlatformSender
                            ? t('support.badgePlatform', 'Platform Support')
                            : t('support.badgeLabAdmin', 'Lab Admin')}
                        </StageBadge>
                        <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                          {formatTime(msg.createdAt)}
                        </span>
                      </div>

                      <div
                        className={`max-w-[82%] sm:max-w-[75%] px-4 py-3 text-body-md leading-relaxed break-words shadow-bento ${
                          isMe
                            ? 'rounded-2xl rounded-tr-sm bg-light-primary text-light-on-primary'
                            : isPlatformSender
                            ? 'rounded-2xl rounded-tl-sm bg-stage-violet-bg border border-stage-violet-border text-light-on-surface'
                            : 'rounded-2xl rounded-tl-sm bg-stage-slate-bg border border-hairline-border text-light-on-surface'
                        }`}
                      >
                        <div className="whitespace-pre-wrap">{msg.message}</div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Reply Footer */}
            {ticket.status === 'COMPLETED' ? (
              <div className="p-4 border-t border-hairline-border bg-light-surface-container-low shrink-0">
                <AlertBanner
                  variant="emerald"
                  icon="lock"
                  title={t('support.ticketCompletedTitle', 'Ticket Marked as Completed')}
                  message={
                    <>
                      {t(
                        'support.repliesDisabledNotice',
                        'This support ticket has been resolved. Further replies in this conversation are disabled.',
                      )}
                      {canUpdateStatus && (
                        <span className="ml-1.5">
                          {t(
                            'support.reopenHint',
                            '(You can change the status above to reopen this ticket).',
                          )}
                        </span>
                      )}
                    </>
                  }
                />
              </div>
            ) : isTenantAdmin && !isLabAdmin && !isPlatformAdmin ? (
              <div className="px-4 sm:px-6 py-4 bg-light-surface-container-low border-t border-hairline-border text-center font-body text-body-sm text-light-on-surface-variant shrink-0">
                {t(
                  'support.tenantAdminReadOnly',
                  'Tenant Admins have view and delete access. Replies are managed by Lab Admins and Platform Admins.',
                )}
              </div>
            ) : (
              <form
                onSubmit={handleSendMessage}
                className="p-3 sm:p-4 border-t border-hairline-border bg-light-surface-container-low flex items-end gap-2.5 shrink-0"
              >
                <textarea
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage(e);
                    }
                  }}
                  placeholder={
                    isPlatformAdmin
                      ? t(
                          'support.replyPlaceholderAdmin',
                          'Type response to Lab Admin (Enter to send)...',
                        )
                      : t(
                          'support.replyPlaceholderUser',
                          'Type message to Platform Support (Enter to send)...',
                        )
                  }
                  rows={2}
                  className="ui-textarea flex-1 resize-none leading-snug"
                />
                <button
                  type="submit"
                  disabled={!newMessage.trim() || sendingMessage}
                  className="ui-btn-primary h-[42px] shrink-0"
                >
                  {sendingMessage ? (
                    <AppIcon name="progress_activity" size="md" className="animate-spin" />
                  ) : (
                    <AppIcon name="send" size="md" />
                  )}
                  <span className="hidden sm:inline">{t('common.send', 'Send')}</span>
                </button>
              </form>
            )}
          </div>
        )}
      </ModalShell>

      {/* Lightbox Zoom Overlay */}
      {selectedLightboxImage &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setSelectedLightboxImage(null)}
            className="fixed inset-0 bg-slate-950/90 z-[1400] flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-[90vw] max-h-[90vh] rounded-xl overflow-hidden bg-slate-950 shadow-bento-lg border border-slate-800"
            >
              <button
                type="button"
                onClick={() => setSelectedLightboxImage(null)}
                aria-label={t('common.close', 'Close')}
                className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/70 text-white hover:bg-black flex items-center justify-center"
              >
                <AppIcon name="close" size="lg" />
              </button>
              <img
                src={selectedLightboxImage}
                alt="Enlarged screenshot"
                className="max-w-[90vw] max-h-[88vh] object-contain block"
              />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};
