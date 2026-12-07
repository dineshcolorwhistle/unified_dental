import React from 'react';
import { useTranslation } from 'react-i18next';
import { Printer, QrCode } from 'lucide-react';
import { WorkOrderListItem } from '../../services/workOrderService';
import { ModalShell, StageBadge } from '../ui';

interface PrintQrModalProps {
  workOrder: WorkOrderListItem;
  onClose: () => void;
}

export const PrintQrModal: React.FC<PrintQrModalProps> = ({ workOrder, onClose }) => {
  const { t } = useTranslation();

  const handlePrint = () => {
    window.print();
  };

  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=8&data=${encodeURIComponent(
    workOrder.qrToken || workOrder.folioNumber,
  )}`;

  return (
    <ModalShell
      isOpen={true}
      onClose={onClose}
      title={t('technician.qrModal.title', { defaultValue: 'Work Order QR Code' })}
      icon={<QrCode size={19} />}
      iconVariant="blue"
      headerBadge={
        <StageBadge variant="blue" size="sm" mono>
          WO #{workOrder.folioNumber}
        </StageBadge>
      }
      size="sm"
      zIndex={1060}
      footer={
        <div className="flex flex-col-reverse sm:flex-row w-full justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="ui-btn-secondary w-full sm:w-auto"
          >
            {t('common.close', { defaultValue: 'Close' })}
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="ui-btn-primary w-full sm:w-auto"
          >
            <Printer size={15} />
            <span>{t('technician.print', { defaultValue: 'Print' })}</span>
          </button>
        </div>
      }
    >
      <div className="print-area flex flex-col items-center text-center gap-4">
        <div className="inline-flex items-center px-3 py-1 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 font-extrabold text-[15px] font-mono">
          WO#: {workOrder.folioNumber}
        </div>

        {workOrder.patient && (
          <div className="text-[16px] font-bold text-slate-900 dark:text-slate-100">
            {workOrder.patient}
          </div>
        )}

        {/* QR Code Container (strictly pure white for high contrast scanning & printing) */}
        <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-xs inline-block">
          <img
            src={qrUrl}
            alt={`QR Code for ${workOrder.folioNumber}`}
            className="w-[180px] h-[180px] block"
          />
        </div>

        <div className="w-full rounded-xl border border-slate-200 dark:border-[#1E2A42] bg-slate-50/70 dark:bg-[#0C1324] px-4 py-3 text-left flex flex-col gap-1.5 text-[13px] text-slate-500 dark:text-slate-400">
          <div>
            <strong className="text-slate-800 dark:text-slate-200">
              {t('technician.prosthesis', { defaultValue: 'Prosthesis' })}:
            </strong>{' '}
            {workOrder.prosthesisType?.name || '—'}
          </div>
          <div>
            <strong className="text-slate-800 dark:text-slate-200">
              {t('technician.doctor', { defaultValue: 'Doctor' })}:
            </strong>{' '}
            {workOrder.doctor?.name || '—'}
          </div>
          {workOrder.boxNumber && (
            <div>
              <strong className="text-slate-800 dark:text-slate-200">
                {t('technician.boxNumber', { defaultValue: 'Box Number' })}:
              </strong>{' '}
              {workOrder.boxNumber}
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  );
};
