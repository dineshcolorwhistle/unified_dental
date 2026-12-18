import React from 'react';
import { useTranslation } from 'react-i18next';
import { Lock } from 'lucide-react';
import { SearchableSelect, type SearchableSelectOption } from '../common/SearchableSelect';
import { BentoCard, IconWell } from '../ui';

export interface WorkOrderOrderDetailsFieldsProps {
  doctorMode: 'select' | 'locked';
  doctorOptions?: SearchableSelectOption[];
  doctorId?: string;
  onDoctorChange?: (val: string) => void;
  lockedDoctorName?: string;
  lockedDoctorClinicName?: string | null;
  folioPreview: string;
  patient: string;
  onPatientChange: (val: string) => void;
  fileNumber: string;
  onFileNumberChange: (val: string) => void;
  boxNumber: string;
  onBoxNumberChange: (val: string) => void;
  deliveryDate: string;
  onDeliveryDateChange: (val: string) => void;
  prosthesisOptions: SearchableSelectOption[];
  prosthesisTypeId: string;
  onProsthesisTypeChange: (val: string) => void;
  color: string;
  onColorChange: (val: string) => void;
  specification: string;
  onSpecificationChange: (val: string) => void;
  notes: string;
  onNotesChange: (val: string) => void;
  errors: Record<string, string>;
  onClearError?: (field: string) => void;
  disabled?: boolean;
}

/**
 * Shared responsive "WO Order Details" form cards used by both the Lab Admin
 * Create Work Order modal (Tab 1) and the Public Doctor Work Order page.
 */
export const WorkOrderOrderDetailsFields: React.FC<WorkOrderOrderDetailsFieldsProps> = ({
  doctorMode,
  doctorOptions = [],
  doctorId = '',
  onDoctorChange,
  lockedDoctorName = '',
  lockedDoctorClinicName,
  folioPreview,
  patient,
  onPatientChange,
  fileNumber,
  onFileNumberChange,
  boxNumber,
  onBoxNumberChange,
  deliveryDate,
  onDeliveryDateChange,
  prosthesisOptions,
  prosthesisTypeId,
  onProsthesisTypeChange,
  color,
  onColorChange,
  specification,
  onSpecificationChange,
  notes,
  onNotesChange,
  errors,
  onClearError,
  disabled = false,
}) => {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col gap-5">
      {/* Card 1: Order Information & Scheduling */}
      <BentoCard padding="md" className="flex flex-col gap-4">
        <div className="flex items-center gap-2.5 pb-3 border-b border-hairline-border">
          <IconWell icon="assignment" variant="blue" size="sm" />
          <h3 className="font-display text-title-md font-bold text-light-on-surface m-0">
            {t('workOrders.viewModal.orderInfo', 'Order Information')}
          </h3>
        </div>

        {/* Row 1: Doctor & Patient */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('workOrders.form.doctor', 'Doctor')}{' '}
              <span className="text-light-error">*</span>
            </label>
            {doctorMode === 'locked' ? (
              <div className="space-y-1">
                <div
                  aria-readonly="true"
                  className="ui-input !bg-light-surface-container-low min-h-[44px] sm:min-h-[40px] flex items-center justify-between gap-2 text-light-on-surface cursor-not-allowed select-none"
                >
                  <span className="font-medium truncate">
                    {lockedDoctorClinicName
                      ? `${lockedDoctorName} (${lockedDoctorClinicName})`
                      : lockedDoctorName || '—'}
                  </span>
                  <Lock size={14} className="shrink-0 text-light-on-surface-variant" />
                </div>
                <p className="font-body text-label-sm text-light-on-surface-variant m-0">
                  {t('publicWorkOrder.doctorLockedHint')}
                </p>
              </div>
            ) : (
              <>
                <SearchableSelect
                  options={doctorOptions}
                  value={doctorId}
                  onChange={(val) => {
                    onDoctorChange?.(val);
                    onClearError?.('doctorId');
                  }}
                  disabled={disabled}
                  placeholder={t('workOrders.form.selectDoctor', 'Select a doctor')}
                  searchPlaceholder={t(
                    'workOrders.form.searchDoctor',
                    'Search doctor or clinic...',
                  )}
                />
                {errors.doctorId && (
                  <p className="text-light-error text-label-md mt-1 m-0">{errors.doctorId}</p>
                )}
              </>
            )}
          </div>

          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('workOrders.form.patient', 'Patient')}
            </label>
            <input
              type="text"
              disabled={disabled}
              className="ui-input min-h-[44px] sm:min-h-[40px]"
              placeholder={t('workOrders.form.patientPlaceholder', 'e.g., John Doe')}
              value={patient}
              onChange={(e) => onPatientChange(e.target.value)}
            />
          </div>
        </div>

        {/* Row 2: Folio Number | File Number | Box Number | Delivery Date */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('workOrders.form.folioNumber', 'Folio Number')}
            </label>
            <input
              type="text"
              readOnly
              aria-readonly="true"
              className="ui-input min-h-[44px] sm:min-h-[40px] !bg-light-surface-container-low font-mono font-bold italic text-light-primary cursor-default"
              value={folioPreview}
            />
          </div>

          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('workOrders.form.fileNumber', 'File Number')}
            </label>
            <input
              type="text"
              disabled={disabled}
              className="ui-input min-h-[44px] sm:min-h-[40px]"
              placeholder="e.g., FILE-101"
              value={fileNumber}
              onChange={(e) => onFileNumberChange(e.target.value)}
            />
          </div>

          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('workOrders.form.boxNumber', 'Box Number')}
            </label>
            <input
              type="text"
              disabled={disabled}
              className="ui-input min-h-[44px] sm:min-h-[40px]"
              placeholder="e.g., BOX-42"
              value={boxNumber}
              onChange={(e) => onBoxNumberChange(e.target.value)}
            />
          </div>

          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('workOrders.form.deliveryDate', 'Delivery Date')}
            </label>
            <input
              type="date"
              disabled={disabled}
              className="ui-input min-h-[44px] sm:min-h-[40px]"
              value={deliveryDate}
              onChange={(e) => onDeliveryDateChange(e.target.value)}
            />
          </div>
        </div>
      </BentoCard>

      {/* Card 2: Clinical Specifications & Notes */}
      <BentoCard padding="md" className="flex flex-col gap-4">
        <div className="flex items-center gap-2.5 pb-3 border-b border-hairline-border">
          <IconWell icon="biotech" variant="violet" size="sm" />
          <h3 className="font-display text-title-md font-bold text-light-on-surface m-0">
            {t('workOrders.modal.clinicalSpecsTitle', 'Clinical Specifications & Notes')}
          </h3>
        </div>

        {/* Prosthesis Type & Color / Shade */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('workOrders.form.prosthesisType', 'Prosthesis Type')}{' '}
              <span className="text-light-error">*</span>
            </label>
            <SearchableSelect
              options={prosthesisOptions}
              value={prosthesisTypeId}
              onChange={(val) => {
                onProsthesisTypeChange(val);
                onClearError?.('prosthesisTypeId');
              }}
              disabled={disabled}
              placeholder={t('workOrders.form.selectProsthesis', 'Select prosthesis type')}
              searchPlaceholder={t(
                'workOrders.form.searchProsthesis',
                'Search prosthesis types...',
              )}
            />
            {errors.prosthesisTypeId && (
              <p className="text-light-error text-label-md mt-1 m-0">
                {errors.prosthesisTypeId}
              </p>
            )}
          </div>

          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('workOrders.form.color', 'Color')}{' '}
              <span className="text-light-error">*</span>
            </label>
            <input
              type="text"
              disabled={disabled}
              className={`ui-input min-h-[44px] sm:min-h-[40px] ${
                errors.color ? '!border-light-error' : ''
              }`}
              placeholder="e.g., A1, A2, B1..."
              value={color}
              onChange={(e) => {
                onColorChange(e.target.value);
                onClearError?.('color');
              }}
            />
            {errors.color && (
              <p className="text-light-error text-label-md mt-1 m-0">{errors.color}</p>
            )}
          </div>
        </div>

        {/* Specification */}
        <div>
          <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
            {t('workOrders.form.specification', 'Specification')}{' '}
            <span className="text-light-error">*</span>
          </label>
          <textarea
            rows={3}
            disabled={disabled}
            className={`ui-textarea resize-y ${
              errors.specification ? '!border-light-error' : ''
            }`}
            placeholder={t(
              'workOrders.form.specificationPlaceholder',
              'Color, shade, units, material details...',
            )}
            value={specification}
            onChange={(e) => {
              onSpecificationChange(e.target.value);
              onClearError?.('specification');
            }}
          />
          {errors.specification && (
            <p className="text-light-error text-label-md mt-1 m-0">{errors.specification}</p>
          )}
        </div>

        {/* Notes */}
        <div>
          <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
            {t('workOrders.form.notes', 'Notes')}
          </label>
          <textarea
            rows={2}
            disabled={disabled}
            className="ui-textarea resize-y"
            placeholder={t(
              'workOrders.form.notesPlaceholder',
              'General instructions, notes for technicians...',
            )}
            value={notes}
            onChange={(e) => onNotesChange(e.target.value)}
          />
        </div>
      </BentoCard>
    </div>
  );
};
