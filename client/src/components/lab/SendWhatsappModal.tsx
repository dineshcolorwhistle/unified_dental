import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { MessageCircle, ExternalLink, Phone, FileText, Loader2 } from 'lucide-react';
import { useToast } from '../../core/context/ToastContext';
import {
  whatsappTemplateService,
  WhatsappTemplateItem,
} from '../../services/whatsappTemplateService';
import { SearchableSelect } from '../common/SearchableSelect';
import {
  ModalShell,
  StageBadge,
} from '../ui';

export interface WhatsappTargetData {
  folioNumber: string;
  patient?: string | null;
  doctorName?: string | null;
  doctorPhone?: string | null;
  boxNumber?: string | null;
  processName?: string | null;
  qrToken?: string | null;
}

interface SendWhatsappModalProps {
  isOpen: boolean;
  onClose: () => void;
  target: WhatsappTargetData | null;
}

function interpolateTemplate(raw: string, target: WhatsappTargetData): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const verificationLink = target.qrToken
    ? `${origin}/qr/${target.qrToken}`
    : `${origin}/lab/work-orders`;

  const replacements: Record<string, string> = {
    '{doctor_name}': target.doctorName || '',
    '{nombre_doctor}': target.doctorName || '',
    '{workorder_number}': target.folioNumber || '',
    '{numero_orden_trabajo}': target.folioNumber || '',
    '{numero_orden}': target.folioNumber || '',
    '{folio_number}': target.folioNumber || '',
    '{numero_folio}': target.folioNumber || '',
    '{boxnumber}': target.boxNumber || '—',
    '{numero_caja}': target.boxNumber || '—',
    '{caja}': target.boxNumber || '—',
    '{verification_link}': verificationLink,
    '{enlace_verificacion}': verificationLink,
    '{link_verificacion}': verificationLink,
  };

  let result = raw;
  for (const [token, value] of Object.entries(replacements)) {
    result = result.split(token).join(value);
  }
  return result;
}

function sanitizeWhatsappDigits(phone?: string | null): string {
  if (!phone) return '';
  const digits = phone.replace(/[^\d]/g, '');
  if (!digits) return '';
  // Default Mexico country code (+52) if 10-digit local number
  if (digits.length === 10) {
    return `52${digits}`;
  }
  return digits;
}

export const SendWhatsappModal: React.FC<SendWhatsappModalProps> = ({
  isOpen,
  onClose,
  target,
}) => {
  const { t } = useTranslation();
  const { toast } = useToast();

  const [templates, setTemplates] = useState<WhatsappTemplateItem[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('CUSTOM');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!isOpen || !target) return;

    setSelectedTemplateId('CUSTOM');
    setMessage(
      t('labWhatsappModal.defaultMessage', {
        doctorName: target.doctorName || '',
        folioNumber: target.folioNumber || '',
        patientName: target.patient || '—',
        processName: target.processName || '',
      }),
    );

    let cancelled = false;
    setLoadingTemplates(true);
    whatsappTemplateService
      .getAll({ status: 'ACTIVE' })
      .then((list) => {
        if (!cancelled) {
          setTemplates(Array.isArray(list) ? list : []);
        }
      })
      .catch(() => {
        if (!cancelled) setTemplates([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingTemplates(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, target?.folioNumber, target?.processName, t]);

  const templateOptions = useMemo(() => {
    return [
      { value: 'CUSTOM', label: t('labWhatsappModal.noTemplatesOption') },
      ...templates.map((tpl) => ({
        value: tpl.id,
        label: tpl.name,
      })),
    ];
  }, [templates, t]);

  if (!isOpen || !target) return null;

  const handleSelectTemplate = (tplId: string) => {
    setSelectedTemplateId(tplId);
    if (tplId === 'CUSTOM') {
      setMessage(
        t('labWhatsappModal.defaultMessage', {
          doctorName: target.doctorName || '',
          folioNumber: target.folioNumber || '',
          patientName: target.patient || '—',
          processName: target.processName || '',
        }),
      );
      return;
    }
    const found = templates.find((tpl) => tpl.id === tplId);
    if (found) {
      setMessage(interpolateTemplate(found.message, target));
    }
  };

  const handleOpenWhatsapp = () => {
    const digits = sanitizeWhatsappDigits(target.doctorPhone);
    if (!digits) {
      toast.error(t('labWhatsappModal.noPhoneError'));
      return;
    }
    if (!message.trim()) {
      toast.error(t('labWhatsappModal.emptyMessageError'));
      return;
    }
    const url = `https://wa.me/${digits}?text=${encodeURIComponent(message.trim())}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    onClose();
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('labWhatsappModal.title')}
      subtitle={t('labWhatsappModal.subtitle', { folio: target.folioNumber })}
      icon={<MessageCircle size={19} />}
      iconVariant="emerald"
      headerBadge={
        <StageBadge variant="emerald" size="sm" mono>
          {target.folioNumber}
        </StageBadge>
      }
      size="md"
      zIndex={1070}
      footer={
        <div className="flex flex-col-reverse sm:flex-row w-full justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="ui-btn-secondary w-full sm:w-auto"
          >
            {t('common.cancel', 'Cancel')}
          </button>
          <button
            type="button"
            onClick={handleOpenWhatsapp}
            className="ui-btn-primary !bg-emerald-600 hover:!bg-emerald-700 !border-emerald-600 text-white w-full sm:w-auto"
          >
            <MessageCircle size={15} />
            <span>{t('labWhatsappModal.sendViaWhatsapp')}</span>
            <ExternalLink size={13} />
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {/* Recipient Card */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 dark:border-[#1E2A42] bg-slate-50/70 dark:bg-[#0C1324] px-4 py-3">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t('labWhatsappModal.recipientLabel')}
            </div>
            <div className="text-[13.5px] font-bold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
              {target.doctorName || '—'}
            </div>
          </div>
          <StageBadge variant="emerald" size="md" mono>
            <span className="inline-flex items-center gap-1.5">
              <Phone size={12} />
              <span>{target.doctorPhone || '—'}</span>
            </span>
          </StageBadge>
        </div>

        {/* Template Picker */}
        <div className="flex flex-col gap-1.5">
          <label className="flex items-center gap-1.5 text-[12px] font-bold text-slate-700 dark:text-slate-300">
            <FileText size={13} />
            <span>{t('labWhatsappModal.selectTemplate')}</span>
            {loadingTemplates && <Loader2 size={12} className="animate-spin text-blue-600 dark:text-blue-400" />}
          </label>
          <SearchableSelect
            options={templateOptions}
            value={selectedTemplateId}
            onChange={handleSelectTemplate}
            placeholder={t('labWhatsappModal.selectTemplate')}
          />
        </div>

        {/* Message Editor */}
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="lab-whatsapp-message-input"
            className="text-[12px] font-bold text-slate-700 dark:text-slate-300"
          >
            {t('labWhatsappModal.messageLabel')}
          </label>
          <textarea
            id="lab-whatsapp-message-input"
            rows={4}
            className="ui-textarea min-h-[104px]"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={t('labWhatsappModal.messagePlaceholder')}
          />
        </div>
      </div>
    </ModalShell>
  );
};
