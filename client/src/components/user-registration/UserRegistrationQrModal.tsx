import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
import {
  Copy,
  Check,
  Download,
  Printer,
  RefreshCw,
  ExternalLink,
  AlertTriangle,
  Loader2,
  Building2,
  ShieldCheck,
} from 'lucide-react';
import type { RegistrationQrInfo } from '../../services/userRegistrationService';
import { getTenantPublicRegistrationUrl } from '../../core/utils/tenantContext';
import { useToast } from '../../core/context/ToastContext';
import { ModalShell, StageBadge } from '../ui';

export interface UserRegistrationQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  qrInfo: RegistrationQrInfo | null;
  regenerating?: boolean;
  onRegenerate: () => Promise<void>;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const UserRegistrationQrModal: React.FC<UserRegistrationQrModalProps> = ({
  isOpen,
  onClose,
  qrInfo,
  regenerating = false,
  onRegenerate,
}) => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [copied, setCopied] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const [exporting, setExporting] = useState(false);

  const registrationUrl = qrInfo
    ? getTenantPublicRegistrationUrl(qrInfo.tenant.slug, qrInfo.token)
    : '';
  const roleLabel = qrInfo ? t(`userRegistration.roles.${qrInfo.targetRole}`) : '';
  const scopeValue = qrInfo
    ? qrInfo.branch
      ? t('userRegistration.qrModal.branchValue', { branch: qrInfo.branch.name })
      : t('userRegistration.qrModal.allBranchesValue', { count: qrInfo.branchCount || 1 })
    : '';

  useEffect(() => {
    if (!isOpen) {
      setConfirmRegenerate(false);
      setCopied(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !registrationUrl || !canvasRef.current) return;
    QRCode.toCanvas(
      canvasRef.current,
      registrationUrl,
      {
        width: 220,
        margin: 2,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
        errorCorrectionLevel: 'M',
      },
      (err) => {
        if (err) {
          console.error('Failed to render QR code canvas:', err);
        }
      },
    );
  }, [isOpen, registrationUrl]);

  const handleCopyUrl = async () => {
    if (!registrationUrl) return;
    try {
      await navigator.clipboard.writeText(registrationUrl);
      setCopied(true);
      toast.success(t('userRegistration.qrModal.alerts.copySuccess'));
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error(t('userRegistration.qrModal.alerts.copyError'));
    }
  };

  const handleDownloadPng = async () => {
    if (!qrInfo || !registrationUrl) return;
    setExporting(true);
    try {
      const cardCanvas = document.createElement('canvas');
      cardCanvas.width = 880;
      cardCanvas.height = 1040;
      const ctx = cardCanvas.getContext('2d');
      if (!ctx) return;

      // Crisp clean clinical card surface
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, cardCanvas.width, cardCanvas.height);

      // Subtle top accent header bar
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, cardCanvas.width, 190);

      ctx.fillStyle = '#7dd3fc';
      ctx.font = 'bold 24px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        t('userRegistration.qrModal.printCardEyebrow').toUpperCase(),
        cardCanvas.width / 2,
        68,
      );

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 40px Inter, system-ui, sans-serif';
      ctx.fillText(qrInfo.tenant.name, cardCanvas.width / 2, 122);

      ctx.fillStyle = '#bae6fd';
      ctx.font = '600 26px Inter, system-ui, sans-serif';
      ctx.fillText(`${roleLabel} • ${qrInfo.branch?.name || qrInfo.tenant.slug}`, cardCanvas.width / 2, 164);

      // High-DPI QR rendering into temporary canvas
      const qrCanvas = document.createElement('canvas');
      await QRCode.toCanvas(qrCanvas, registrationUrl, {
        width: 520,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' },
        errorCorrectionLevel: 'M',
      });

      // QR border frame
      const qrX = (cardCanvas.width - 560) / 2;
      const qrY = 236;
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 3;
      ctx.strokeRect(qrX, qrY, 560, 560);
      ctx.drawImage(qrCanvas, qrX + 20, qrY + 20, 520, 520);

      // Footer instruction
      ctx.fillStyle = '#0f172a';
      ctx.font = '600 26px Inter, system-ui, sans-serif';
      ctx.fillText(
        t('userRegistration.qrModal.printCardInstruction'),
        cardCanvas.width / 2,
        864,
        780,
      );

      ctx.fillStyle = '#475569';
      ctx.font = 'normal 22px Inter, system-ui, sans-serif';
      ctx.fillText(
        t('userRegistration.qrModal.printCardApprovalNote'),
        cardCanvas.width / 2,
        914,
        780,
      );

      ctx.fillStyle = '#0284c7';
      ctx.font = '500 20px monospace';
      ctx.fillText(registrationUrl, cardCanvas.width / 2, 982, 800);

      const dataUrl = cardCanvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `qr-${qrInfo.targetRole.toLowerCase()}-${qrInfo.tenant.slug}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast.success(t('userRegistration.qrModal.alerts.downloadSuccess'));
    } catch (err) {
      console.error('Failed to export QR card PNG:', err);
    } finally {
      setExporting(false);
    }
  };

  const handlePrintCard = async () => {
    if (!qrInfo || !registrationUrl) return;
    try {
      const qrDataUrl = await QRCode.toDataURL(registrationUrl, {
        width: 420,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' },
        errorCorrectionLevel: 'M',
      });

      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow?.document;
      if (!doc) {
        iframe.remove();
        return;
      }

      const html = `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8" />
            <title>${escapeHtml(roleLabel)} — ${escapeHtml(qrInfo.tenant.name)}</title>
            <style>
              * { box-sizing: border-box; }
              body {
                margin: 0;
                padding: 32px;
                font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
                display: flex;
                justify-content: center;
                align-items: center;
                min-height: 100vh;
                color: #0f172a;
                background: #ffffff;
              }
              .card {
                width: 420px;
                border: 2px solid #cbd5e1;
                border-radius: 18px;
                overflow: hidden;
                text-align: center;
              }
              .card-head {
                background: #0f172a;
                color: #ffffff;
                padding: 22px 20px;
              }
              .eyebrow {
                font-size: 11px;
                letter-spacing: 0.12em;
                text-transform: uppercase;
                color: #7dd3fc;
                font-weight: 700;
              }
              .org {
                margin-top: 6px;
                font-size: 22px;
                font-weight: 800;
              }
              .role {
                margin-top: 4px;
                font-size: 14px;
                color: #bae6fd;
                font-weight: 600;
              }
              .qr-box {
                padding: 26px 24px 16px;
              }
              .qr-box img {
                width: 240px;
                height: 240px;
                border: 1px solid #e2e8f0;
                border-radius: 12px;
                padding: 8px;
              }
              .notes {
                padding: 0 24px 24px;
                font-size: 13px;
                color: #334155;
                line-height: 1.5;
              }
              .subnote {
                margin-top: 8px;
                font-size: 11.5px;
                color: #64748b;
              }
              .url {
                margin-top: 12px;
                font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
                font-size: 10.5px;
                color: #0284c7;
                word-break: break-all;
              }
            </style>
          </head>
          <body>
            <div class="card">
              <div class="card-head">
                <div class="eyebrow">${escapeHtml(t('userRegistration.qrModal.printCardEyebrow'))}</div>
                <div class="org">${escapeHtml(qrInfo.tenant.name)}</div>
                <div class="role">${escapeHtml(roleLabel)} &bull; ${escapeHtml(
                  qrInfo.branch?.name || qrInfo.tenant.slug,
                )}</div>
              </div>
              <div class="qr-box">
                <img src="${qrDataUrl}" alt="QR Code" />
              </div>
              <div class="notes">
                <div><strong>${escapeHtml(t('userRegistration.qrModal.printCardInstruction'))}</strong></div>
                <div class="subnote">${escapeHtml(
                  t('userRegistration.qrModal.printCardApprovalNote'),
                )}</div>
                <div class="url">${escapeHtml(registrationUrl)}</div>
              </div>
            </div>
          </body>
        </html>
      `;

      doc.open();
      doc.write(html);
      doc.close();

      window.setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        window.setTimeout(() => iframe.remove(), 1200);
      }, 250);
    } catch (err) {
      console.error('Failed to print QR card:', err);
    }
  };

  const handleConfirmRegenerate = async () => {
    await onRegenerate();
    setConfirmRegenerate(false);
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={() => !regenerating && onClose()}
      title={t('userRegistration.qrModal.title', { role: roleLabel })}
      subtitle={t('userRegistration.qrModal.subtitle')}
      icon="qr_code_2"
      iconVariant="blue"
      size="md"
      disableClose={regenerating}
      footer={
        <div className="flex flex-col sm:flex-row w-full items-stretch sm:items-center justify-between gap-2.5">
          {!confirmRegenerate ? (
            <button
              type="button"
              onClick={() => setConfirmRegenerate(true)}
              disabled={!qrInfo || regenerating}
              className="min-h-[42px] px-3.5 py-2 rounded-lg border border-stage-amber-border bg-stage-amber-bg text-stage-amber-text font-label text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={14} />
              <span>{t('userRegistration.qrModal.regenerateBtn')}</span>
            </button>
          ) : (
            <div />
          )}

          <button
            type="button"
            onClick={onClose}
            disabled={regenerating}
            className="ui-btn-secondary w-full sm:w-auto min-h-[42px]"
          >
            {t('common.close', 'Close')}
          </button>
        </div>
      }
    >
      {qrInfo && (
        <div className="flex flex-col gap-4">
          {/* Organization + Role + Scope strip */}
          <div className="rounded-xl border border-hairline-border bg-light-surface-container-low p-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <Building2 size={16} className="text-light-primary shrink-0" />
              <div className="min-w-0">
                <div className="font-label text-[13px] font-bold text-light-on-surface truncate">
                  {qrInfo.tenant.name}
                </div>
                <div className="font-body text-[12px] text-light-on-surface-variant truncate">
                  {scopeValue}
                </div>
              </div>
            </div>

            <StageBadge variant="blue" showDot>
              {roleLabel}
            </StageBadge>
          </div>

          {/* QR Display Canvas */}
          <div className="flex flex-col items-center justify-center rounded-xl border border-hairline-border bg-light-surface-container-low py-5 px-4">
            <div className="bg-white p-3.5 rounded-xl border border-hairline-border shadow-bento">
              <canvas ref={canvasRef} className="block max-w-full h-auto" />
            </div>
            <div className="mt-3 flex items-center gap-1.5 text-[12px] text-light-on-surface-variant text-center">
              <ShieldCheck size={14} className="text-success shrink-0" />
              <span>{t('userRegistration.qrModal.printCardInstruction')}</span>
            </div>
          </div>

          {/* Public URL Copy Box */}
          <div className="flex flex-col gap-1.5">
            <label className="font-label text-[12px] font-semibold text-light-on-surface-variant">
              {t('userRegistration.qrModal.urlLabel')}
            </label>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                readOnly
                value={registrationUrl}
                onClick={(e) => (e.target as HTMLInputElement).select()}
                className="ui-input flex-1 font-mono text-[12px] min-h-[42px]"
              />
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="ui-btn-secondary flex-1 sm:flex-initial min-h-[42px] px-3 text-[12.5px]"
                >
                  {copied ? <Check size={14} className="text-success" /> : <Copy size={14} />}
                  <span>
                    {copied
                      ? t('userRegistration.banner.copied')
                      : t('userRegistration.qrModal.copyUrl')}
                  </span>
                </button>
                <a
                  href={registrationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ui-btn-secondary flex-1 sm:flex-initial min-h-[42px] px-3 text-[12.5px] no-underline"
                >
                  <ExternalLink size={14} />
                  <span>{t('userRegistration.qrModal.openForm')}</span>
                </a>
              </div>
            </div>
          </div>

          {/* Export / Print Action Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={exporting}
              className="ui-btn-primary w-full min-h-[42px] text-[13px]"
            >
              {exporting ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
              <span>{t('userRegistration.qrModal.downloadPng')}</span>
            </button>
            <button
              type="button"
              onClick={handlePrintCard}
              className="ui-btn-secondary w-full min-h-[42px] text-[13px]"
            >
              <Printer size={15} />
              <span>{t('userRegistration.qrModal.printCard')}</span>
            </button>
          </div>

          {/* Regenerate Token Confirmation */}
          {confirmRegenerate && (
            <div className="rounded-xl border border-stage-amber-border bg-stage-amber-bg p-3.5 flex flex-col gap-2.5">
              <div className="flex items-start gap-2.5">
                <AlertTriangle size={18} className="text-stage-amber-text shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="font-label text-[13px] font-bold text-stage-amber-text">
                    {t('userRegistration.qrModal.regenerateConfirmTitle')}
                  </div>
                  <p className="font-body text-[12px] text-light-on-surface mt-0.5 leading-snug">
                    {t('userRegistration.qrModal.regenerateConfirmDesc')}
                  </p>
                </div>
              </div>
              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmRegenerate(false)}
                  disabled={regenerating}
                  className="ui-btn-secondary min-h-[38px] text-[12.5px]"
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmRegenerate}
                  disabled={regenerating}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-warning text-on-warning font-label text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer disabled:opacity-60"
                >
                  {regenerating ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <RefreshCw size={14} />
                  )}
                  <span>
                    {regenerating
                      ? t('userRegistration.qrModal.regenerating')
                      : t('userRegistration.qrModal.regenerateConfirmBtn')}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </ModalShell>
  );
};
