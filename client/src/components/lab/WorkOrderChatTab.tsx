import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../core/context/AuthContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { formatTime } from '../../core/utils/dateUtils';
import {
  workOrderService,
  WorkOrderChatParticipant,
  WorkOrderChatMessageItem,
  WorkOrderChatAttachment,
  TenantStorageUsage,
  WorkOrderListItem,
} from '../../services/workOrderService';
import {
  StageBadge,
  IconWell,
  AlertBanner,
  EmptyState,
  AppIcon,
} from '../ui';

interface WorkOrderChatTabProps {
  workOrderId: string;
  workOrder?: WorkOrderListItem | null;
  onMessageSent?: () => void;
}

interface QueuedImage {
  id: string;
  file: File;
  previewUrl: string;
  name: string;
  sizeBytes: number;
  sizeFormatted: string;
  error?: string;
}

const AVATAR_CLASSES = [
  'bg-blue-600 text-white',
  'bg-sky-600 text-white',
  'bg-emerald-600 text-white',
  'bg-amber-600 text-white',
  'bg-violet-600 text-white',
  'bg-cyan-600 text-white',
  'bg-pink-600 text-white',
  'bg-teal-600 text-white',
];

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
}

function getInitials(name: string): string {
  if (!name) return '??';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getAvatarClass(idOrName: string): string {
  let hash = 0;
  for (let i = 0; i < idOrName.length; i++) {
    hash = (hash << 5) - hash + idOrName.charCodeAt(i);
    hash |= 0;
  }
  const index = Math.abs(hash) % AVATAR_CLASSES.length;
  return AVATAR_CLASSES[index];
}

export const WorkOrderChatTab: React.FC<WorkOrderChatTabProps> = ({
  workOrderId,
  onMessageSent,
}) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { socket } = useNotifications();

  const [loading, setLoading] = useState(true);
  const [participants, setParticipants] = useState<WorkOrderChatParticipant[]>([]);
  const [messages, setMessages] = useState<WorkOrderChatMessageItem[]>([]);
  const [showMembers, setShowMembers] = useState(false);
  const [inputMessage, setInputMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Storage usage state
  const [storageUsage, setStorageUsage] = useState<TenantStorageUsage | null>(null);

  // Image queue state for pre-upload
  const [queuedImages, setQueuedImages] = useState<QueuedImage[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const dragCounterRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Lightbox modal state
  const [activeLightboxImage, setActiveLightboxImage] = useState<WorkOrderChatAttachment | null>(
    null,
  );
  const [lightboxZoom, setLightboxZoom] = useState(1);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    messagesEndRef.current?.scrollIntoView({ behavior });
  };

  // Fetch chat data and storage usage
  const loadChat = async (isInitial = false) => {
    try {
      if (isInitial) setLoading(true);
      const [data, storage] = await Promise.all([
        workOrderService.getChat(workOrderId),
        workOrderService.getChatStorageUsage(workOrderId).catch(() => null),
      ]);
      setParticipants(data.participants || []);
      setMessages(data.messages || []);
      if (storage) {
        setStorageUsage(storage);
      }
      setError(null);
    } catch (err) {
      console.error('Failed to load chat:', err);
      setError(t('workOrders.viewModal.chatTab.loadError', 'Failed to load chat conversation.'));
    } finally {
      if (isInitial) setLoading(false);
    }
  };

  useEffect(() => {
    loadChat(true);
  }, [workOrderId]);

  useEffect(() => {
    if (!loading) {
      scrollToBottom('auto');
    }
  }, [loading, messages.length]);

  useEffect(() => {
    return () => {
      queuedImages.forEach((img) => URL.revokeObjectURL(img.previewUrl));
    };
  }, []);

  // Real-time socket listener for incoming messages
  useEffect(() => {
    if (!socket) return;

    const handleIncomingMessage = (payload: {
      workOrderId: string;
      message: WorkOrderChatMessageItem;
    }) => {
      if (payload?.workOrderId === workOrderId && payload.message) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === payload.message.id)) return prev;
          return [...prev, payload.message];
        });
        workOrderService.markChatRead(workOrderId).catch(() => {});
      }
    };

    socket.on('work_order:chat_message', handleIncomingMessage);

    return () => {
      socket.off('work_order:chat_message', handleIncomingMessage);
    };
  }, [socket, workOrderId]);

  // Lightbox keyboard listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveLightboxImage(null);
        setLightboxZoom(1);
      }
    };
    if (activeLightboxImage) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeLightboxImage]);

  const addFilesToQueue = (fileList: FileList | File[]) => {
    const newItems: QueuedImage[] = [];
    let validationErrorMessage = '';

    const filesArray = Array.from(fileList);

    if (queuedImages.length + filesArray.length > 10) {
      setError(
        t(
          'workOrders.viewModal.chatTab.maxFilesExceeded',
          'A maximum of 10 images can be attached at once.',
        ),
      );
      return;
    }

    filesArray.forEach((file) => {
      if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
        validationErrorMessage = t('workOrders.viewModal.chatTab.invalidType', {
          name: file.name,
          defaultValue: `Unsupported file type: ${file.name}. Allowed: JPG, PNG, WEBP, GIF`,
        });
        return;
      }

      if (file.size > MAX_IMAGE_SIZE_BYTES) {
        validationErrorMessage = t('workOrders.viewModal.chatTab.maxSizeExceeded', {
          name: file.name,
          defaultValue: `Image exceeds the 5 MB limit: ${file.name}`,
        });
        return;
      }

      const previewUrl = URL.createObjectURL(file);
      newItems.push({
        id: `${file.name}-${file.lastModified}-${Math.random()}`,
        file,
        previewUrl,
        name: file.name,
        sizeBytes: file.size,
        sizeFormatted: formatBytes(file.size),
      });
    });

    if (validationErrorMessage) {
      setError(validationErrorMessage);
    } else {
      setError(null);
    }

    if (newItems.length > 0) {
      setQueuedImages((prev) => [...prev, ...newItems]);
    }
  };

  const handleRemoveQueuedImage = (idToRemove: string) => {
    setQueuedImages((prev) => {
      const target = prev.find((img) => img.id === idToRemove);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((img) => img.id !== idToRemove);
    });
  };

  const handleClearAllQueuedImages = () => {
    queuedImages.forEach((img) => URL.revokeObjectURL(img.previewUrl));
    setQueuedImages([]);
    setError(null);
  };

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current += 1;
    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current -= 1;
    if (dragCounterRef.current <= 0) {
      setIsDragging(false);
      dragCounterRef.current = 0;
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    dragCounterRef.current = 0;

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      addFilesToQueue(e.dataTransfer.files);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      addFilesToQueue(e.target.files);
      e.target.value = '';
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = inputMessage.trim();
    const hasImages = queuedImages.length > 0;

    if ((!text && !hasImages) || sending) return;

    if (hasImages && storageUsage) {
      const totalBatchBytes = queuedImages.reduce((sum, img) => sum + img.sizeBytes, 0);
      if (totalBatchBytes > storageUsage.remainingBytes) {
        setError(
          t('workOrders.viewModal.chatTab.storageQuotaExceeded', {
            available: storageUsage.remainingMb,
            defaultValue: `Tenant storage limit reached. Available: ${storageUsage.remainingMb} MB`,
          }),
        );
        return;
      }
    }

    try {
      setSending(true);
      setError(null);

      let sentMsg: WorkOrderChatMessageItem;

      if (hasImages) {
        const filesToUpload = queuedImages.map((q) => q.file);
        const result = await workOrderService.uploadChatImages(
          workOrderId,
          filesToUpload,
          text || undefined,
        );
        sentMsg = result.message;
        if (result.storageUsage) {
          setStorageUsage(result.storageUsage);
        }
        queuedImages.forEach((img) => URL.revokeObjectURL(img.previewUrl));
        setQueuedImages([]);
      } else {
        sentMsg = await workOrderService.sendChatMessage(workOrderId, text);
      }

      setMessages((prev) => {
        if (prev.some((m) => m.id === sentMsg.id)) return prev;
        return [...prev, sentMsg];
      });

      setInputMessage('');
      if (onMessageSent) onMessageSent();
      setTimeout(() => scrollToBottom(), 60);
    } catch (err: any) {
      console.error('Failed to send chat message:', err);
      const errorMsg =
        err?.response?.data?.message ||
        t('workOrders.viewModal.chatTab.sendError', 'Failed to send message.');
      setError(errorMsg);
    } finally {
      setSending(false);
    }
  };

  const getRoleColorClass = (role: string) => {
    switch (role) {
      case 'Administrator':
        return 'text-stage-blue-text font-bold';
      case 'Technician':
        return 'text-stage-emerald-text font-bold';
      case 'Doctor':
        return 'text-stage-amber-text font-bold';
      default:
        return 'text-light-on-surface-variant font-semibold';
    }
  };

  const getLocalizedRole = (role: string) => {
    if (role === 'Administrator') {
      return t('workOrders.viewModal.chatTab.roleAdmin', 'Administrator');
    }
    if (role === 'Technician') {
      return t('workOrders.viewModal.chatTab.roleTechnician', 'Technician');
    }
    if (role === 'Doctor') return t('workOrders.viewModal.chatTab.roleDoctor', 'Doctor');
    return role;
  };

  const queuedTotalBytes = useMemo(
    () => queuedImages.reduce((sum, img) => sum + img.sizeBytes, 0),
    [queuedImages],
  );

  if (loading) {
    return (
      <div className="py-16 px-5 text-center flex flex-col items-center gap-3 text-light-on-surface-variant">
        <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
        <span className="font-body text-body-sm">{t('common.loading', 'Loading...')}</span>
      </div>
    );
  }

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="flex flex-col h-full min-h-[460px] bg-light-surface rounded-lg border border-hairline-border overflow-hidden relative"
    >
      {/* Drag & Drop Overlay */}
      {isDragging && (
        <div className="absolute inset-0 z-50 bg-stage-blue-bg/85 backdrop-blur-xs border-2 border-dashed border-light-primary rounded-lg flex flex-col items-center justify-center gap-3 text-light-primary pointer-events-none">
          <div className="w-16 h-16 rounded-full bg-light-primary/15 flex items-center justify-center">
            <AppIcon name="cloud_upload" size="xl" />
          </div>
          <div className="font-display text-title-md font-bold text-center px-4">
            {t(
              'workOrders.viewModal.chatTab.dropzoneText',
              'Drop images here to attach (Max 5 MB per image)',
            )}
          </div>
        </div>
      )}

      {/* 1. Chat Header */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-hairline-border bg-slate-well flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <IconWell icon="forum" variant="blue" size="md" />
          <div>
            <h3 className="m-0 font-display text-title-sm font-bold text-light-on-surface">
              {t('workOrders.viewModal.chatTab.title', 'Work Order Chat')}
            </h3>
            <p className="m-0 font-body text-label-md text-light-on-surface-variant">
              {t('workOrders.viewModal.chatTab.participantsCount', {
                count: participants.length,
                defaultValue: `${participants.length} participants in this chat`,
              })}
            </p>
          </div>
        </div>

        {/* Storage Quota Usage */}
        {storageUsage && (
          <div
            title={`${storageUsage.usedMb} MB used of ${storageUsage.limitMb} MB (${storageUsage.percentageUsed}%)`}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md border font-mono text-label-md font-semibold tabular-nums ${
              storageUsage.percentageUsed >= 95
                ? 'bg-stage-rose-bg border-stage-rose-border text-stage-rose-text'
                : storageUsage.percentageUsed >= 80
                ? 'bg-stage-amber-bg border-stage-amber-border text-stage-amber-text'
                : 'bg-light-surface border-hairline-border text-light-on-surface-variant'
            }`}
          >
            <AppIcon name="hard_drive" size="sm" />
            <span>
              {storageUsage.usedMb} MB / {storageUsage.limitMb} MB
            </span>
            <div className="w-10 h-1.5 rounded-full bg-hairline-border overflow-hidden">
              <div
                className={`h-full rounded-full ${
                  storageUsage.percentageUsed >= 95
                    ? 'bg-light-error'
                    : storageUsage.percentageUsed >= 80
                    ? 'bg-warning'
                    : 'bg-light-primary'
                }`}
                style={{ width: `${Math.min(100, storageUsage.percentageUsed)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* 2. Participants Bar */}
      <div className="px-4 sm:px-5 py-2.5 border-b border-hairline-border bg-light-surface flex items-center justify-between flex-wrap gap-2.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          {participants.map((p) => (
            <div
              key={p.id}
              title={`${p.name} (${getLocalizedRole(p.role)})`}
              className={`w-8 h-8 rounded-full flex items-center justify-center font-label text-label-sm font-bold shadow-sm select-none ${getAvatarClass(
                p.id || p.name,
              )}`}
            >
              {getInitials(p.name)}
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setShowMembers((prev) => !prev)}
          className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 rounded-sm border border-hairline-border bg-slate-well hover:bg-light-surface text-light-on-surface font-label text-label-md font-semibold transition-colors"
        >
          <AppIcon name="group" size="sm" className="text-light-on-surface-variant" />
          <span>
            {showMembers
              ? t('workOrders.viewModal.chatTab.hideMembers', 'Hide members')
              : t('workOrders.viewModal.chatTab.showMembers', 'Show members')}
          </span>
        </button>
      </div>

      {/* 3. Expandable Members Directory */}
      {showMembers && (
        <div className="max-h-40 overflow-y-auto bento-thin-scroll border-b border-hairline-border bg-slate-well px-4 sm:px-5 py-2.5 flex flex-col gap-2">
          {participants.map((p) => {
            const isMe = p.id === user?.id;

            return (
              <div key={p.id} className="flex items-center justify-between py-1">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center font-label text-label-sm font-bold shrink-0 ${getAvatarClass(
                      p.id || p.name,
                    )}`}
                  >
                    {getInitials(p.name)}
                  </div>
                  <div className="min-w-0">
                    <div className="font-body text-body-sm font-bold text-light-on-surface flex items-center gap-1.5 flex-wrap">
                      <span className="truncate">{p.name}</span>
                      {isMe && (
                        <StageBadge variant="blue" size="sm">
                          {t('workOrders.viewModal.chatTab.youTag', '(You)')}
                        </StageBadge>
                      )}
                    </div>
                    <div className="font-body text-label-sm text-light-on-surface-variant">
                      <span className={getRoleColorClass(p.role)}>{getLocalizedRole(p.role)}</span>
                      {p.branchName && <span> · {p.branchName}</span>}
                    </div>
                  </div>
                </div>

                <AppIcon
                  name={isMe ? 'expand_less' : 'expand_more'}
                  size="md"
                  className="text-light-on-surface-variant/60 shrink-0"
                />
              </div>
            );
          })}
        </div>
      )}

      {/* 4. Messages Stream */}
      <div className="flex-1 overflow-y-auto bento-thin-scroll p-4 sm:p-5 flex flex-col gap-3.5 bg-light-surface">
        {messages.length === 0 ? (
          <div className="flex-1 flex items-center justify-center">
            <EmptyState
              icon="chat_bubble_outline"
              title={t(
                'workOrders.viewModal.chatTab.noMessages',
                'No messages yet. Start the conversation!',
              )}
            />
          </div>
        ) : (
          messages.map((msg) => {
            const isMe = msg.senderId === user?.id;
            const senderParticipant = participants.find((p) => p.id === msg.senderId);
            const senderName = msg.sender?.name || senderParticipant?.name || 'User';
            const role = senderParticipant?.role || msg.sender?.role || 'User';
            const hasAttachments = Array.isArray(msg.attachments) && msg.attachments.length > 0;

            return (
              <div
                key={msg.id}
                className={`flex items-start gap-2.5 max-w-[85%] sm:max-w-[78%] ${
                  isMe ? 'flex-row-reverse self-end' : 'flex-row self-start'
                }`}
              >
                {!isMe && (
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center font-label text-label-sm font-bold shrink-0 mt-0.5 ${getAvatarClass(
                      msg.senderId || senderName,
                    )}`}
                  >
                    {getInitials(senderName)}
                  </div>
                )}

                <div className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                  <div className="flex items-center gap-1.5 mb-1 px-1 text-label-sm text-light-on-surface-variant flex-wrap">
                    <span className="font-bold text-light-on-surface">
                      {isMe ? t('workOrders.chat.you', 'You') : senderName}
                    </span>
                    {!isMe && (
                      <span className={getRoleColorClass(role)}>({getLocalizedRole(role)})</span>
                    )}
                    <span>·</span>
                    <span className="font-mono tabular-nums">{formatTime(msg.createdAt)}</span>
                  </div>

                  <div
                    className={`px-3.5 py-2.5 text-body-sm leading-relaxed break-words shadow-bento ${
                      isMe
                        ? 'rounded-2xl rounded-br-xs bg-light-primary text-light-on-primary'
                        : 'rounded-2xl rounded-bl-xs bg-slate-well text-light-on-surface border border-hairline-border'
                    }`}
                  >
                    {hasAttachments && (
                      <div
                        className={`grid gap-2 ${msg.message ? 'mb-2.5' : ''} ${
                          msg.attachments!.length === 1
                            ? 'grid-cols-1 max-w-[300px]'
                            : 'grid-cols-2 max-w-[400px]'
                        }`}
                      >
                        {msg.attachments!.map((att) => (
                          <div
                            key={att.id}
                            onClick={() => {
                              setActiveLightboxImage(att);
                              setLightboxZoom(1);
                            }}
                            className={`relative rounded-md overflow-hidden bg-slate-900/10 cursor-pointer border max-h-[220px] group ${
                              isMe ? 'border-white/25' : 'border-hairline-border'
                            } ${msg.attachments!.length === 1 ? 'aspect-[16/10]' : 'aspect-square'}`}
                          >
                            <img
                              src={att.url}
                              alt={att.originalName}
                              loading="lazy"
                              className="w-full h-full object-cover block transition-transform duration-200 group-hover:scale-105"
                            />
                            <div className="absolute top-1.5 right-1.5 w-6 h-6 rounded-xs bg-slate-950/60 text-white flex items-center justify-center backdrop-blur-xs">
                              <AppIcon name="open_in_full" size="sm" />
                            </div>
                            <div className="absolute bottom-1 left-1.5 px-1.5 py-0.5 rounded-xs bg-slate-950/65 text-white font-mono text-[10px] font-semibold">
                              {formatBytes(att.size)}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {msg.message && <div className="whitespace-pre-wrap">{msg.message}</div>}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Error Banner */}
      {error && (
        <div className="px-4 py-2 border-t border-stage-rose-border bg-stage-rose-bg">
          <AlertBanner
            variant="danger"
            description={error}
            actions={
              <button
                type="button"
                onClick={() => setError(null)}
                className="text-stage-rose-text hover:opacity-75 p-1"
              >
                <AppIcon name="close" size="sm" />
              </button>
            }
          />
        </div>
      )}

      {/* 5. Pre-upload Image Shelf */}
      {queuedImages.length > 0 && (
        <div className="px-4 sm:px-5 py-3 border-t border-hairline-border bg-slate-well flex flex-col gap-2">
          <div className="flex items-center justify-between font-label text-label-md font-bold text-light-on-surface-variant">
            <span>
              {queuedImages.length === 1
                ? t('workOrders.viewModal.chatTab.selectedImagesSummary', {
                    count: 1,
                    size: (queuedTotalBytes / (1024 * 1024)).toFixed(2),
                    defaultValue: `1 image selected (${(queuedTotalBytes / (1024 * 1024)).toFixed(2)} MB total)`,
                  })
                : t('workOrders.viewModal.chatTab.selectedImagesSummary_plural', {
                    count: queuedImages.length,
                    size: (queuedTotalBytes / (1024 * 1024)).toFixed(2),
                    defaultValue: `${queuedImages.length} images selected (${(
                      queuedTotalBytes /
                      (1024 * 1024)
                    ).toFixed(2)} MB total)`,
                  })}
            </span>
            <button
              type="button"
              onClick={handleClearAllQueuedImages}
              disabled={sending}
              className="font-label text-label-md font-semibold text-light-on-surface-variant hover:text-light-error underline"
            >
              {t('workOrders.viewModal.chatTab.clearAll', 'Clear all')}
            </button>
          </div>

          <div className="flex gap-2.5 overflow-x-auto pb-1 bento-thin-scroll">
            {queuedImages.map((img) => (
              <div
                key={img.id}
                className="relative w-20 h-20 rounded-md overflow-hidden border border-hairline-border bg-light-surface shrink-0 shadow-bento"
              >
                <img
                  src={img.previewUrl}
                  alt={img.name}
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => handleRemoveQueuedImage(img.id)}
                  disabled={sending}
                  title={t('workOrders.viewModal.chatTab.removeImage', 'Remove image')}
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-slate-950/75 text-white flex items-center justify-center hover:bg-light-error transition-colors"
                >
                  <AppIcon name="close" size="sm" />
                </button>
                <div className="absolute bottom-1 left-1 right-1 bg-slate-950/70 text-white font-mono text-[9px] font-bold px-1 py-0.5 rounded-xs text-center truncate">
                  {img.sizeFormatted}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6. Chat Input Form */}
      <form
        onSubmit={handleSendMessage}
        className="px-3.5 sm:px-5 py-3 border-t border-hairline-border bg-slate-well flex items-center gap-2.5"
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={handleFileInputChange}
          disabled={sending}
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={sending}
          title={t(
            'workOrders.viewModal.chatTab.attachImages',
            'Attach images (max 5 MB each)',
          )}
          className={`ui-btn-icon shrink-0 ${
            queuedImages.length > 0
              ? 'border-light-primary text-light-primary bg-stage-blue-bg'
              : ''
          }`}
        >
          <AppIcon name="image" size="lg" />
        </button>

        <input
          type="text"
          className="ui-input flex-1"
          value={inputMessage}
          onChange={(e) => setInputMessage(e.target.value)}
          placeholder={
            queuedImages.length > 0
              ? t('workOrders.viewModal.chatTab.captionPlaceholder', 'Add an optional caption...')
              : t('workOrders.viewModal.chatTab.typeMessagePlaceholder', 'Type a message...')
          }
          disabled={sending}
        />

        <button
          type="submit"
          disabled={sending || (!inputMessage.trim() && queuedImages.length === 0)}
          className="ui-btn-primary shrink-0"
        >
          <AppIcon
            name={sending ? 'progress_activity' : 'send'}
            size="md"
            className={sending ? 'animate-spin' : ''}
          />
          <span className="hidden sm:inline">
            {t('workOrders.viewModal.chatTab.sendBtn', 'Send')}
          </span>
        </button>
      </form>

      {/* 7. Fullscreen Image Lightbox */}
      {activeLightboxImage && (
        <div
          className="fixed inset-0 z-[9999] bg-slate-950/90 backdrop-blur-md flex flex-col"
          onClick={() => {
            setActiveLightboxImage(null);
            setLightboxZoom(1);
          }}
        >
          <div
            className="px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 text-white bg-black/40 border-b border-white/15"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <div className="font-display text-title-sm font-bold truncate">
                {activeLightboxImage.originalName}
              </div>
              <div className="font-mono text-label-md text-white/70">
                {formatBytes(activeLightboxImage.size)}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setLightboxZoom((prev) => Math.max(0.5, prev - 0.25))}
                title={t('workOrders.viewModal.chatTab.zoomOut', 'Zoom out')}
                className="w-9 h-9 rounded-md bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
              >
                <AppIcon name="zoom_out" size="lg" />
              </button>

              <span className="font-mono text-label-md font-bold min-w-[46px] text-center tabular-nums">
                {Math.round(lightboxZoom * 100)}%
              </span>

              <button
                type="button"
                onClick={() => setLightboxZoom((prev) => Math.min(3, prev + 0.25))}
                title={t('workOrders.viewModal.chatTab.zoomIn', 'Zoom in')}
                className="w-9 h-9 rounded-md bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
              >
                <AppIcon name="zoom_in" size="lg" />
              </button>

              <a
                href={activeLightboxImage.url}
                download={activeLightboxImage.originalName}
                target="_blank"
                rel="noreferrer"
                title={t('workOrders.viewModal.chatTab.downloadImage', 'Download')}
                className="w-9 h-9 rounded-md bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
              >
                <AppIcon name="download" size="lg" />
              </a>

              <button
                type="button"
                onClick={() => {
                  setActiveLightboxImage(null);
                  setLightboxZoom(1);
                }}
                title={t('workOrders.viewModal.chatTab.close', 'Close')}
                className="w-9 h-9 rounded-md bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center ml-1 transition-colors"
              >
                <AppIcon name="close" size="lg" />
              </button>
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center overflow-auto p-5">
            <img
              src={activeLightboxImage.url}
              alt={activeLightboxImage.originalName}
              style={{ transform: `scale(${lightboxZoom})` }}
              className="max-w-[90vw] max-h-[85vh] object-contain transition-transform duration-150 shadow-2xl rounded-md"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        </div>
      )}
    </div>
  );
};
