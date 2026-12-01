import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { X, MessageCircle, ExternalLink, Phone, FileText, Loader2 } from 'lucide-react';
import { useToast } from '../../core/context/ToastContext';
import {
  whatsappTemplateService,
  WhatsappTemplateItem,
} from '../../services/whatsappTemplateService';
import { SearchableSelect } from '../common/SearchableSelect';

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
    <>
      <div
        onClick={onClose}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9998,
          backgroundColor: 'rgba(15, 23, 42, 0.55)',
          backdropFilter: 'blur(3px)',
        }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="lab-whatsapp-modal-title"
        style={{
          position: 'fixed',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          zIndex: 9999,
          width: 'calc(100% - 24px)',
          maxWidth: '500px',
          maxHeight: '90dvh',
          overflowY: 'auto',
          borderRadius: '16px',
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-color)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.25)',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '18px 22px',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '10px',
                backgroundColor: '#dcfce7',
                color: '#15803d',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <MessageCircle size={19} />
            </div>
            <div style={{ minWidth: 0 }}>
              <h3
                id="lab-whatsapp-modal-title"
                style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: 'var(--text-heading)' }}
              >
                {t('labWhatsappModal.title')}
              </h3>
              <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                {t('labWhatsappModal.subtitle', { folio: target.folioNumber })}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              backgroundColor: 'transparent',
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div
            style={{
              padding: '10px 14px',
              borderRadius: '10px',
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '8px',
            }}
          >
            <div>
              <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                {t('labWhatsappModal.recipientLabel')}
              </div>
              <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-heading)', marginTop: '2px' }}>
                {target.doctorName || '—'}
              </div>
            </div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '4px 10px',
                borderRadius: '999px',
                backgroundColor: '#dcfce7',
                color: '#15803d',
                fontSize: '12px',
                fontWeight: 700,
              }}
            >
              <Phone size={12} />
              <span>{target.doctorPhone || '—'}</span>
            </div>
          </div>

          <div>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '12px',
                fontWeight: 700,
                color: 'var(--text-main)',
                marginBottom: '6px',
              }}
            >
              <FileText size={13} />
              <span>{t('labWhatsappModal.selectTemplate')}</span>
              {loadingTemplates && <Loader2 size={12} className="spinner" />}
            </label>
            <SearchableSelect
              options={templateOptions}
              value={selectedTemplateId}
              onChange={handleSelectTemplate}
              placeholder={t('labWhatsappModal.selectTemplate')}
            />
          </div>

          <div>
            <label
              htmlFor="lab-whatsapp-message-input"
              style={{
                display: 'block',
                fontSize: '12px',
                fontWeight: 700,
                color: 'var(--text-main)',
                marginBottom: '6px',
              }}
            >
              {t('labWhatsappModal.messageLabel')}
            </label>
            <textarea
              id="lab-whatsapp-message-input"
              rows={4}
              className="form-input"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t('labWhatsappModal.messagePlaceholder')}
              style={{ width: '100%', fontSize: '13px', resize: 'vertical', minHeight: '96px' }}
            />
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: '10px',
            flexWrap: 'wrap',
            padding: '14px 22px',
            borderTop: '1px solid var(--border-subtle)',
            backgroundColor: 'var(--bg-surface-muted)',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            className="btn btn-secondary"
            style={{ minHeight: '40px', padding: '8px 16px', fontSize: '13px', fontWeight: 600 }}
          >
            {t('common.cancel', 'Cancel')}
          </button>
          <button
            type="button"
            onClick={handleOpenWhatsapp}
            style={{
              minHeight: '40px',
              padding: '8px 18px',
              borderRadius: '8px',
              border: 'none',
              backgroundColor: '#16a34a',
              color: '#ffffff',
              fontSize: '13px',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              cursor: 'pointer',
              boxShadow: '0 2px 8px rgba(22, 163, 74, 0.28)',
            }}
          >
            <MessageCircle size={15} />
            <span>{t('labWhatsappModal.sendViaWhatsapp')}</span>
            <ExternalLink size={13} />
          </button>
        </div>
      </div>
    </>
  );
};
