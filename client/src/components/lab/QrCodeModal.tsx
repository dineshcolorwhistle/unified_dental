import React, { useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import { useTranslation } from 'react-i18next';
import { Download, Printer, QrCode } from 'lucide-react';
import { useToast } from '../../core/context/ToastContext';
import { ModalShell, StageBadge } from '../ui';

interface QrCodeModalProps {
  order: {
    id: string;
    folioNumber: string;
    qrToken: string;
    patient?: string | null;
    boxNumber?: string | null;
    doctor?: {
      name?: string | null;
      clinicName?: string | null;
    } | null;
  } | null;
  onClose: () => void;
}

export const QrCodeModal: React.FC<QrCodeModalProps> = ({ order, onClose }) => {
  const { t } = useTranslation();
  const toast = useToast();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const publicTrackingUrl = order ? `${window.location.origin}/qr/${order.qrToken}` : '';

  useEffect(() => {
    if (order && canvasRef.current && order.qrToken) {
      QRCode.toCanvas(
        canvasRef.current,
        publicTrackingUrl,
        {
          width: 220,
          margin: 1,
          color: {
            dark: '#0f172a',
            light: '#ffffff',
          },
          errorCorrectionLevel: 'M',
        },
        (error) => {
          if (error) {
            console.error('Failed to generate QR code canvas:', error);
          }
        },
      );
    }
  }, [order, order?.qrToken, publicTrackingUrl]);

  if (!order) return null;

  /**
   * Generates a high-resolution, branded PNG image of the QR card
   * matching the printable label layout for download.
   */
  const handleDownload = async () => {
    try {
      const cardCanvas = document.createElement('canvas');
      const ctx = cardCanvas.getContext('2d');
      if (!ctx) return;

      const width = 480;
      const height = 670;
      const scale = 2;

      cardCanvas.width = width * scale;
      cardCanvas.height = height * scale;
      ctx.scale(scale, scale);

      // 1. Background
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(0, 0, width, height, 16);
      ctx.fill();

      // Card border
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 2. WO Folio Header
      ctx.fillStyle = '#0f172a';
      ctx.font = '800 24px "Outfit", "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`WO #${order.folioNumber}`, width / 2, 52);

      // 3. Dashed line divider
      ctx.beginPath();
      ctx.setLineDash([6, 6]);
      ctx.moveTo(40, 74);
      ctx.lineTo(width - 40, 74);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);

      // 4. Patient Name Label & Value
      ctx.fillStyle = '#64748b';
      ctx.font = '600 12px "Inter", sans-serif';
      ctx.fillText(t('qrModal.patientNameLabel', 'Patient Name').toUpperCase(), width / 2, 98);

      ctx.fillStyle = '#0f172a';
      ctx.font = '700 17px "Inter", sans-serif';
      ctx.fillText(order.patient || '—', width / 2, 122);

      // 5. Box # & Doctor Name section (2 columns)
      ctx.fillStyle = '#64748b';
      ctx.font = '600 11px "Inter", sans-serif';
      ctx.fillText(t('qrModal.boxNumberLabel', 'Box #').toUpperCase(), width / 4, 154);

      ctx.fillStyle = '#0284c7';
      ctx.font = '800 16px "Inter", sans-serif';
      ctx.fillText(order.boxNumber ? `#${order.boxNumber}` : '—', width / 4, 178);

      ctx.fillStyle = '#64748b';
      ctx.font = '600 11px "Inter", sans-serif';
      ctx.fillText(t('qrModal.doctorNameLabel', 'Doctor Name').toUpperCase(), (width * 3) / 4, 154);

      ctx.fillStyle = '#0f172a';
      ctx.font = '700 15px "Inter", sans-serif';
      const doctorDisplayName = order.doctor?.name || '—';
      ctx.fillText(doctorDisplayName, (width * 3) / 4, 178);

      // 6. QR Code inner rounded frame
      const qrBoxX = 90;
      const qrBoxY = 202;
      const qrBoxSize = 300;

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 16);
      ctx.fill();

      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // 7. Render QR Code onto the card
      const qrDataUrl = await QRCode.toDataURL(publicTrackingUrl, {
        width: 260,
        margin: 1,
        color: { dark: '#0f172a', light: '#ffffff' },
        errorCorrectionLevel: 'H',
      });

      const qrImg = new Image();
      qrImg.crossOrigin = 'anonymous';
      qrImg.onload = () => {
        ctx.drawImage(qrImg, qrBoxX + 20, qrBoxY + 20, 260, 260);

        // 8. Trigger PNG download
        const dataUrl = cardCanvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.download = `WO-${order.folioNumber}-QR.png`;
        link.href = dataUrl;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        toast.success(
          t('qrModal.downloadSuccess', {
            folio: order.folioNumber,
            defaultValue: `QR code for WO #${order.folioNumber} downloaded.`,
          }),
        );
      };
      qrImg.src = qrDataUrl;
    } catch (err) {
      console.error('Failed to download QR code image:', err);
      toast.error(t('qrModal.downloadFailed', 'Failed to download QR code image'));
    }
  };

  /**
   * Prints the QR card cleanly using an invisible iframe.
   */
  const handlePrint = async () => {
    try {
      const qrDataUrl = await QRCode.toDataURL(publicTrackingUrl, {
        width: 300,
        margin: 1,
        color: { dark: '#000000', light: '#ffffff' },
        errorCorrectionLevel: 'H',
      });

      let iframe = document.getElementById('qr-print-iframe') as HTMLIFrameElement | null;
      if (!iframe) {
        iframe = document.createElement('iframe');
        iframe.id = 'qr-print-iframe';
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0';
        iframe.style.height = '0';
        iframe.style.border = '0';
        iframe.style.visibility = 'hidden';
        document.body.appendChild(iframe);
      }

      const doc = iframe.contentWindow?.document || iframe.contentDocument;
      if (!doc || !iframe.contentWindow) {
        toast.error(t('qrModal.printFailed', 'Failed to print QR code'));
        return;
      }

      const htmlContent = `
        <!DOCTYPE html>
        <html>
          <head>
            <title>WO #${order.folioNumber} - QR Code</title>
            <style>
              @page {
                size: auto;
                margin: 8mm;
              }
              * {
                box-sizing: border-box;
              }
              body {
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
                display: flex;
                align-items: center;
                justify-content: center;
                margin: 0;
                padding: 16px;
                background: #ffffff;
                color: #0f172a;
              }
              .qr-card {
                border: 2px solid #0f172a;
                border-radius: 16px;
                padding: 24px 20px;
                width: 320px;
                text-align: center;
                background: #ffffff;
              }
              .folio-title {
                font-size: 22px;
                font-weight: 800;
                margin: 0 0 8px 0;
                letter-spacing: 0.02em;
                color: #0f172a;
              }
              .divider {
                border-bottom: 1.5px dashed #94a3b8;
                margin: 8px 0 10px 0;
              }
              .meta-label {
                font-size: 10px;
                font-weight: 600;
                color: #64748b;
                text-transform: uppercase;
                letter-spacing: 0.04em;
                margin-bottom: 2px;
              }
              .patient-name {
                font-size: 16px;
                font-weight: 700;
                color: #0f172a;
                margin: 0 0 10px 0;
              }
              .meta-row {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
                background-color: #f8fafc;
                border: 1px solid #e2e8f0;
                border-radius: 8px;
                padding: 6px 12px;
                margin-bottom: 12px;
              }
              .meta-col {
                flex: 1;
                text-align: center;
              }
              .box-badge {
                font-size: 14px;
                font-weight: 800;
                color: #0284c7;
              }
              .doctor-name {
                font-size: 13px;
                font-weight: 700;
                color: #0f172a;
              }
              .qr-image-wrapper {
                border: 1px solid #cbd5e1;
                border-radius: 12px;
                padding: 8px;
                display: inline-block;
                background: #ffffff;
              }
              .qr-image {
                display: block;
                width: 200px;
                height: 200px;
              }
            </style>
          </head>
          <body>
            <div class="qr-card">
              <div class="folio-title">WO #${order.folioNumber}</div>
              <div class="divider"></div>
              <div class="meta-label">${t('qrModal.patientNameLabel', 'Patient Name')}</div>
              <div class="patient-name">${order.patient || '—'}</div>
              <div class="meta-row">
                <div class="meta-col">
                  <div class="meta-label">${t('qrModal.boxNumberLabel', 'Box #')}</div>
                  <div class="box-badge">${order.boxNumber ? '#' + order.boxNumber : '—'}</div>
                </div>
                <div class="meta-col">
                  <div class="meta-label">${t('qrModal.doctorNameLabel', 'Doctor Name')}</div>
                  <div class="doctor-name">${order.doctor?.name || '—'}</div>
                </div>
              </div>
              <div class="qr-image-wrapper">
                <img id="qr-code-img" class="qr-image" src="${qrDataUrl}" alt="QR Code" />
              </div>
            </div>
          </body>
        </html>
      `;

      doc.open();
      doc.write(htmlContent);
      doc.close();

      const triggerPrint = () => {
        try {
          iframe?.contentWindow?.focus();
          iframe?.contentWindow?.print();
        } catch (printErr) {
          console.error('Print execution failed:', printErr);
        }
      };

      const qrImg = doc.getElementById('qr-code-img') as HTMLImageElement | null;
      if (qrImg) {
        if (qrImg.complete) {
          setTimeout(triggerPrint, 50);
        } else {
          qrImg.onload = () => setTimeout(triggerPrint, 50);
        }
      } else {
        setTimeout(triggerPrint, 50);
      }
    } catch (err) {
      console.error('Failed to print QR code:', err);
      toast.error(t('qrModal.printFailed', 'Failed to print QR code'));
    }
  };

  return (
    <ModalShell
      isOpen={Boolean(order)}
      onClose={onClose}
      title={t('qrModal.title', 'QR Code')}
      icon={<QrCode size={19} />}
      iconVariant="blue"
      headerBadge={
        <StageBadge variant="blue" size="sm" mono>
          WO #{order.folioNumber}
        </StageBadge>
      }
      size="sm"
      zIndex={1060}
      bodyClassName="bg-slate-100/70 dark:bg-[#091020] flex flex-col items-center justify-center"
      footer={
        <div className="flex flex-col-reverse sm:flex-row w-full justify-between items-stretch sm:items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="ui-btn-secondary w-full sm:w-auto"
          >
            {t('common.close', 'Close')}
          </button>
          <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleDownload}
              className="ui-btn-secondary w-full sm:w-auto"
              aria-label={t('qrModal.downloadTooltip', 'Download QR Card')}
            >
              <Download size={15} />
              <span>{t('qrModal.downloadTooltip', 'Download QR Card')}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="ui-btn-primary w-full sm:w-auto"
              aria-label={t('qrModal.printTooltip', 'Print QR Card')}
            >
              <Printer size={15} />
              <span>{t('qrModal.printTooltip', 'Print QR Card')}</span>
            </button>
          </div>
        </div>
      }
    >
      {/* Pure high-contrast QR label card for camera scanning */}
      <div className="w-full max-w-[320px] bg-white rounded-2xl border border-slate-200 p-6 flex flex-col items-center shadow-xs text-center">
        <div className="text-[21px] font-extrabold text-slate-900 tracking-tight font-mono">
          WO #{order.folioNumber}
        </div>

        <div className="w-full border-b border-dashed border-slate-300 my-3" />

        <div className="w-full mb-2.5">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">
            {t('qrModal.patientNameLabel', 'Patient Name')}
          </div>
          <div className="text-[16px] font-bold text-slate-900">
            {order.patient || '—'}
          </div>
        </div>

        <div className="w-full grid grid-cols-2 gap-2 px-2.5 py-2 bg-slate-50 rounded-xl border border-slate-200 mb-3.5 text-center">
          <div className="min-w-0">
            <div className="text-[10px] font-bold text-slate-500 uppercase">
              {t('qrModal.boxNumberLabel', 'Box #')}
            </div>
            <div className="text-[14px] font-extrabold text-sky-600 mt-0.5 font-mono">
              {order.boxNumber ? `#${order.boxNumber}` : '—'}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-bold text-slate-500 uppercase">
              {t('qrModal.doctorNameLabel', 'Doctor Name')}
            </div>
            <div
              className="text-[13px] font-bold text-slate-900 mt-0.5 truncate"
              title={order.doctor?.name || ''}
            >
              {order.doctor?.name || '—'}
            </div>
          </div>
        </div>

        <div className="bg-white p-2.5 rounded-2xl border border-slate-200 flex items-center justify-center">
          <canvas
            ref={canvasRef}
            className="block w-[200px] h-[200px]"
          />
        </div>
      </div>
    </ModalShell>
  );
};
