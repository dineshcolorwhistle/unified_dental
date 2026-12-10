import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { SearchableSelect, SearchableSelectOption } from '../common/SearchableSelect';
import { ModalShell, SegmentedTabs, StageBadge, AppIcon } from '../ui';
import { PatientRecord } from '../../services/clinicPatientService';

const COUNTRY_DIALING_CODES: SearchableSelectOption[] = [
  { value: '+52', label: '+52' },
  { value: '+1', label: '+1' },
  { value: '+51', label: '+51' },
  { value: '+34', label: '+34' },
  { value: '+57', label: '+57' },
  { value: '+54', label: '+54' },
  { value: '+56', label: '+56' },
  { value: '+44', label: '+44' },
];

type ModalTab = 'personal' | 'contact' | 'medical';

export function computeAgeYears(dateOfBirth?: string | null): number | null {
  if (!dateOfBirth) return null;
  const dob = new Date(dateOfBirth);
  if (isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age--;
  }
  return age >= 0 ? age : null;
}

interface PatientFormModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  patient?: PatientRecord | null;
  availableBranches?: Array<{ id: string; name: string }>;
  isTenantAdmin: boolean;
  onClose: () => void;
  onSuccess: (savedPatient?: PatientRecord) => void;
}

const initialFormState = {
  firstName: '',
  fatherLastName: '',
  motherLastName: '',
  gender: 'MALE',
  dateOfBirth: '',
  height: '',
  weight: '',
  status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE',
  branchId: '',
  email: '',
  phoneCountryCode: '+52',
  phoneNumber: '',
  address: '',
  emergencyContactName: '',
  emergencyContactRelation: '',
  emergencyContactCountryCode: '+52',
  emergencyContactPhone: '',
  medications: '',
  allergies: '',
  referralSource: '',
  notes: '',
};

export const PatientFormModal: React.FC<PatientFormModalProps> = ({
  isOpen,
  mode,
  patient,
  availableBranches = [],
  isTenantAdmin,
  onClose,
  onSuccess,
}) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { success, error } = useToast();

  const [activeTab, setActiveTab] = useState<ModalTab>('personal');
  const [formData, setFormData] = useState(initialFormState);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    if (mode === 'edit' && patient) {
      const dobString = patient.dateOfBirth ? patient.dateOfBirth.substring(0, 10) : '';
      setFormData({
        firstName: patient.firstName || '',
        fatherLastName: patient.fatherLastName || '',
        motherLastName: patient.motherLastName || '',
        gender: patient.gender || 'MALE',
        dateOfBirth: dobString,
        height: patient.height !== null && patient.height !== undefined ? patient.height.toString() : '',
        weight: patient.weight !== null && patient.weight !== undefined ? patient.weight.toString() : '',
        status: patient.status,
        branchId: patient.branch?.id || patient.branchId || '',
        email: patient.email || '',
        phoneCountryCode: patient.phoneCountryCode || '+52',
        phoneNumber: patient.phoneNumber || '',
        address: patient.address || '',
        emergencyContactName: patient.emergencyContactName || '',
        emergencyContactRelation: patient.emergencyContactRelation || '',
        emergencyContactCountryCode: patient.emergencyContactCountryCode || '+52',
        emergencyContactPhone: patient.emergencyContactPhone || '',
        medications: patient.medications || '',
        allergies: patient.allergies || '',
        referralSource: patient.referralSource || '',
        notes: patient.notes || '',
      });
    } else {
      const defaultBranchId =
        !isTenantAdmin && user?.activeBranchId && user.activeBranchId !== 'all'
          ? user.activeBranchId
          : availableBranches[0]?.id || '';
      setFormData({
        ...initialFormState,
        branchId: defaultBranchId,
      });
    }

    setFormErrors({});
    setActiveTab('personal');
  }, [isOpen, mode, patient, isTenantAdmin, user?.activeBranchId, availableBranches]);

  const calculatedAge = useMemo(
    () => computeAgeYears(formData.dateOfBirth),
    [formData.dateOfBirth],
  );

  const calculatedBmi = useMemo(() => {
    const h = parseFloat(formData.height);
    const w = parseFloat(formData.weight);
    if (!h || !w || h <= 0 || w <= 0) return null;
    const heightInMeters = h / 100;
    const bmiVal = w / (heightInMeters * heightInMeters);
    const rounded = Math.round(bmiVal * 10) / 10;

    let category = t('clinicPatients.profile.bmiNormal', 'Normal');
    let toneClass =
      'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300';

    if (rounded < 18.5) {
      category = t('clinicPatients.profile.bmiUnderweight', 'Underweight');
      toneClass = 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300';
    } else if (rounded >= 25 && rounded < 30) {
      category = t('clinicPatients.profile.bmiOverweight', 'Overweight');
      toneClass = 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300';
    } else if (rounded >= 30) {
      category = t('clinicPatients.profile.bmiObese', 'Obese');
      toneClass = 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300';
    }

    return { value: rounded, category, toneClass };
  }, [formData.height, formData.weight, t]);

  const handleNextTab = (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }

    if (activeTab === 'personal') {
      const errors: Record<string, string> = {};
      if (!formData.firstName.trim()) {
        errors.firstName = t('clinicPatients.modal.nameRequired', 'First name is required');
      }
      if (!formData.dateOfBirth) {
        errors.dateOfBirth = t('clinicPatients.modal.dobRequired', 'Date of birth is required');
      }
      if (Object.keys(errors).length > 0) {
        setFormErrors(errors);
        return;
      }
      setFormErrors({});
      setActiveTab('contact');
    } else if (activeTab === 'contact') {
      const errors: Record<string, string> = {};
      if (!formData.phoneNumber.trim()) {
        errors.phoneNumber = t(
          'clinicPatients.modal.phoneRequired',
          'Contact phone number is required',
        );
      }
      if (Object.keys(errors).length > 0) {
        setFormErrors(errors);
        return;
      }
      setFormErrors({});
      setActiveTab('medical');
    }
  };

  const validateAll = () => {
    const errors: Record<string, string> = {};
    if (!formData.firstName.trim()) {
      errors.firstName = t('clinicPatients.modal.nameRequired', 'First name is required');
    }
    if (!formData.dateOfBirth) {
      errors.dateOfBirth = t('clinicPatients.modal.dobRequired', 'Date of birth is required');
    }
    if (!formData.phoneNumber.trim()) {
      errors.phoneNumber = t(
        'clinicPatients.modal.phoneRequired',
        'Contact phone number is required',
      );
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateAll()) {
      if (!formData.firstName.trim() || !formData.dateOfBirth) {
        setActiveTab('personal');
      } else if (!formData.phoneNumber.trim()) {
        setActiveTab('contact');
      }
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        firstName: formData.firstName.trim(),
        fatherLastName: formData.fatherLastName.trim() || undefined,
        motherLastName: formData.motherLastName.trim() || undefined,
        gender: formData.gender,
        dateOfBirth: formData.dateOfBirth || undefined,
        height: formData.height ? parseFloat(formData.height) : undefined,
        weight: formData.weight ? parseFloat(formData.weight) : undefined,
        status: formData.status,
        branchId: formData.branchId || undefined,
        email: formData.email.trim() || undefined,
        phoneCountryCode: formData.phoneCountryCode,
        phoneNumber: formData.phoneNumber.trim() || undefined,
        address: formData.address.trim() || undefined,
        emergencyContactName: formData.emergencyContactName.trim() || undefined,
        emergencyContactRelation: formData.emergencyContactRelation.trim() || undefined,
        emergencyContactCountryCode: formData.emergencyContactCountryCode,
        emergencyContactPhone: formData.emergencyContactPhone.trim() || undefined,
        medications: formData.medications.trim() || undefined,
        allergies: formData.allergies.trim() || undefined,
        referralSource: formData.referralSource || undefined,
        notes: formData.notes.trim() || undefined,
      };

      let saved: PatientRecord | undefined;
      if (mode === 'create') {
        const res = await api.post('/clinic/patients', payload);
        saved = res.data;
        success(t('clinicPatients.alerts.createSuccess', 'Patient registered successfully.'));
      } else if (patient?.id) {
        const res = await api.patch(`/clinic/patients/${patient.id}`, payload);
        saved = res.data;
        success(t('clinicPatients.alerts.updateSuccess', 'Patient updated successfully.'));
      }

      onSuccess(saved);
      onClose();
    } catch (err: any) {
      const msg =
        err.response?.data?.message ||
        (mode === 'create'
          ? t('clinicPatients.alerts.createFailed', 'Failed to register patient.')
          : t('clinicPatients.alerts.updateFailed', 'Failed to update patient.'));
      error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={() => !isSubmitting && onClose()}
      title={
        mode === 'create'
          ? t('clinicPatients.modal.createTitle', 'Register New Patient')
          : t('clinicPatients.modal.editTitle', 'Edit Patient Record')
      }
      subtitle={t(
        'clinicPatients.pageSubtitle',
        'Manage clinical patient records, contact directories, medical alerts, and intake history.',
      )}
      icon={<AppIcon name={mode === 'create' ? 'person_add' : 'edit'} size="md" />}
      iconVariant="blue"
      size="2xl"
      zIndex={1100}
      disableClose={isSubmitting}
      bodyClassName="!p-0 !overflow-hidden flex flex-col"
    >
      {/* Modal Tabs */}
      <div className="px-4 sm:px-6 py-2.5 border-b border-hairline-border bg-light-surface-container-low shrink-0">
        <SegmentedTabs
          fullWidth
          value={activeTab}
          onChange={(tab) => {
            setFormErrors({});
            setActiveTab(tab);
          }}
          items={[
            {
              key: 'personal',
              label: t('clinicPatients.tabs.personal', 'Personal'),
              icon: <AppIcon name="person" size="sm" />,
              badge:
                formErrors.firstName || formErrors.dateOfBirth ? (
                  <span className="w-2 h-2 rounded-full bg-red-500 inline-block" />
                ) : undefined,
            },
            {
              key: 'contact',
              label: t('clinicPatients.tabs.contact', 'Contact'),
              icon: <AppIcon name="call" size="sm" />,
              badge: formErrors.phoneNumber ? (
                <span className="w-2 h-2 rounded-full bg-red-500 inline-block" />
              ) : undefined,
            },
            {
              key: 'medical',
              label: t('clinicPatients.tabs.medical', 'Medical'),
              icon: <AppIcon name="medication" size="sm" />,
            },
          ]}
        />
      </div>

      {/* Form Body & Footer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (activeTab === 'medical') {
            handleSave(e);
          } else {
            handleNextTab();
          }
        }}
        className="flex flex-col flex-1 min-h-0"
      >
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 bento-thin-scroll flex flex-col gap-4">
          {/* TAB 1: PERSONAL */}
          {activeTab === 'personal' && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                    {t('clinicPatients.modal.name', 'First Name')}{' '}
                    <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    className={`ui-input !min-h-[40px] ${
                      formErrors.firstName ? '!border-red-500' : ''
                    }`}
                    placeholder="e.g. Maria"
                    value={formData.firstName}
                    onChange={(e) => {
                      setFormData({ ...formData, firstName: e.target.value });
                      if (formErrors.firstName) setFormErrors({ ...formErrors, firstName: '' });
                    }}
                  />
                  {formErrors.firstName && (
                    <span className="block text-label-sm text-red-500 mt-1">
                      {formErrors.firstName}
                    </span>
                  )}
                </div>

                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                    {t('clinicPatients.modal.fatherLastName', "Father's Last Name")}
                  </label>
                  <input
                    type="text"
                    className="ui-input !min-h-[40px]"
                    placeholder="e.g. Rodriguez"
                    value={formData.fatherLastName}
                    onChange={(e) => setFormData({ ...formData, fatherLastName: e.target.value })}
                  />
                </div>

                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                    {t('clinicPatients.modal.motherLastName', "Mother's Last Name")}
                  </label>
                  <input
                    type="text"
                    className="ui-input !min-h-[40px]"
                    placeholder="e.g. Lopez"
                    value={formData.motherLastName}
                    onChange={(e) => setFormData({ ...formData, motherLastName: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                    {t('clinicPatients.modal.gender', 'Gender')}
                  </label>
                  <SearchableSelect
                    options={[
                      { value: 'MALE', label: t('clinicPatients.modal.genderMale', 'Male') },
                      { value: 'FEMALE', label: t('clinicPatients.modal.genderFemale', 'Female') },
                      { value: 'OTHER', label: t('clinicPatients.modal.genderOther', 'Other') },
                      {
                        value: 'PREFER_NOT_TO_SAY',
                        label: t('clinicPatients.modal.genderPreferNotToSay', 'Prefer not to say'),
                      },
                    ]}
                    value={formData.gender || ''}
                    onChange={(val) => setFormData({ ...formData, gender: val })}
                    placeholder={t('clinicPatients.modal.genderSelect', 'Select Gender')}
                    searchPlaceholder={t('common.search', 'Search...')}
                  />
                </div>

                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                    {t('clinicPatients.modal.dateOfBirth', 'Date of Birth')}{' '}
                    <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    className={`ui-input !min-h-[40px] ${
                      formErrors.dateOfBirth ? '!border-red-500' : ''
                    }`}
                    value={formData.dateOfBirth}
                    onChange={(e) => {
                      setFormData({ ...formData, dateOfBirth: e.target.value });
                      if (formErrors.dateOfBirth) {
                        setFormErrors({ ...formErrors, dateOfBirth: '' });
                      }
                    }}
                  />
                  {formErrors.dateOfBirth && (
                    <span className="block text-label-sm text-red-500 mt-1">
                      {formErrors.dateOfBirth}
                    </span>
                  )}
                  <div className="mt-1.5 flex items-center gap-1.5">
                    {calculatedAge !== null ? (
                      <StageBadge variant="blue" size="sm">
                        {t('clinicPatients.modal.ageCalculated', '{{age}} years old', {
                          age: calculatedAge,
                        })}
                      </StageBadge>
                    ) : (
                      <span className="text-label-sm text-light-on-surface-variant">
                        {t('clinicPatients.modal.ageHint', 'Age will be calculated automatically')}
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                    {t('clinicPatients.modal.status', 'Status')}
                  </label>
                  <select
                    className="ui-select !min-h-[40px]"
                    value={formData.status}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        status: e.target.value as 'ACTIVE' | 'INACTIVE',
                      })
                    }
                  >
                    <option value="ACTIVE">{t('clinicPatients.modal.statusActive', 'Active')}</option>
                    <option value="INACTIVE">
                      {t('clinicPatients.modal.statusInactive', 'Inactive')}
                    </option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                    {t('clinicPatients.modal.height', 'Height')} (
                    {t('clinicPatients.modal.heightUnit', 'cm')})
                  </label>
                  <input
                    type="number"
                    className="ui-input !min-h-[40px]"
                    placeholder="e.g. 170"
                    value={formData.height}
                    onChange={(e) => setFormData({ ...formData, height: e.target.value })}
                  />
                </div>

                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                    {t('clinicPatients.modal.weight', 'Weight')} (
                    {t('clinicPatients.modal.weightUnit', 'kg')})
                  </label>
                  <input
                    type="number"
                    className="ui-input !min-h-[40px]"
                    placeholder="e.g. 68"
                    value={formData.weight}
                    onChange={(e) => setFormData({ ...formData, weight: e.target.value })}
                  />
                </div>

                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                    {t('clinicPatients.modal.bmi', 'BMI')}
                  </label>
                  <div
                    className={`min-h-[40px] flex items-center px-3 rounded-lg border text-label-md font-semibold ${
                      calculatedBmi
                        ? calculatedBmi.toneClass
                        : 'bg-light-surface-container-low border-hairline-border text-light-on-surface-variant'
                    }`}
                  >
                    {calculatedBmi ? (
                      <span>
                        {t('clinicPatients.modal.bmi', 'BMI')}:{' '}
                        <strong>{calculatedBmi.value}</strong> ({calculatedBmi.category})
                      </span>
                    ) : (
                      <span>{t('clinicPatients.profile.bmiPrompt', 'Enter height & weight')}</span>
                    )}
                  </div>
                </div>
              </div>

              {isTenantAdmin && availableBranches.length > 0 && (
                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                    {t('clinicPatients.table.branch', 'Branch')}
                  </label>
                  <select
                    className="ui-select !min-h-[40px]"
                    value={formData.branchId}
                    onChange={(e) => setFormData({ ...formData, branchId: e.target.value })}
                  >
                    <option value="">{t('clinicPatients.allBranches', 'All Branches')}</option>
                    {availableBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: CONTACT */}
          {activeTab === 'contact' && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                    {t('clinicPatients.modal.phone', 'Contact Number')}{' '}
                    <span className="text-red-500">*</span>
                  </label>
                  <div className="flex gap-2 items-center">
                    <div className="w-[90px] shrink-0">
                      <SearchableSelect
                        options={COUNTRY_DIALING_CODES}
                        value={formData.phoneCountryCode}
                        onChange={(val) => setFormData({ ...formData, phoneCountryCode: val })}
                      />
                    </div>
                    <input
                      type="tel"
                      className={`ui-input flex-1 !min-h-[40px] ${
                        formErrors.phoneNumber ? '!border-red-500' : ''
                      }`}
                      placeholder={t('clinicPatients.modal.phonePlaceholder', '55 1234 5678')}
                      value={formData.phoneNumber}
                      onChange={(e) => {
                        setFormData({ ...formData, phoneNumber: e.target.value });
                        if (formErrors.phoneNumber) {
                          setFormErrors({ ...formErrors, phoneNumber: '' });
                        }
                      }}
                    />
                  </div>
                  {formErrors.phoneNumber && (
                    <span className="block text-label-sm text-red-500 mt-1">
                      {formErrors.phoneNumber}
                    </span>
                  )}
                </div>

                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                    {t('clinicPatients.modal.email', 'Email Address')}
                  </label>
                  <input
                    type="email"
                    className="ui-input !min-h-[40px]"
                    placeholder="patient@example.com"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                  {t('clinicPatients.modal.address', 'Address')}
                </label>
                <input
                  type="text"
                  className="ui-input !min-h-[40px]"
                  placeholder={t(
                    'clinicPatients.modal.addressPlaceholder',
                    'Street, number, neighborhood...',
                  )}
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                />
              </div>

              <div className="p-4 rounded-xl bg-light-surface-container-low border border-hairline-border flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-sky-500/10 text-medical-blue flex items-center justify-center shrink-0">
                    <AppIcon name="call" size="xs" />
                  </span>
                  <span className="text-body-sm font-bold text-light-on-surface">
                    {t('clinicPatients.modal.emergencySection', 'Guardian / Emergency Contact')}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                      {t('clinicPatients.modal.emergencyName', 'Contact Name')}
                    </label>
                    <input
                      type="text"
                      className="ui-input !min-h-[40px]"
                      placeholder="e.g. Carlos Rodriguez"
                      value={formData.emergencyContactName}
                      onChange={(e) =>
                        setFormData({ ...formData, emergencyContactName: e.target.value })
                      }
                    />
                  </div>

                  <div>
                    <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                      {t('clinicPatients.modal.emergencyRelation', 'Contact Relation')}
                    </label>
                    <input
                      type="text"
                      className="ui-input !min-h-[40px]"
                      placeholder={t(
                        'clinicPatients.modal.emergencyRelationPlaceholder',
                        'e.g. Parent, Spouse, Sibling',
                      )}
                      value={formData.emergencyContactRelation}
                      onChange={(e) =>
                        setFormData({ ...formData, emergencyContactRelation: e.target.value })
                      }
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                    {t('clinicPatients.modal.emergencyPhone', 'Contact Phone')}
                  </label>
                  <div className="flex gap-2 items-center">
                    <div className="w-[90px] shrink-0">
                      <SearchableSelect
                        options={COUNTRY_DIALING_CODES}
                        value={formData.emergencyContactCountryCode}
                        onChange={(val) =>
                          setFormData({ ...formData, emergencyContactCountryCode: val })
                        }
                      />
                    </div>
                    <input
                      type="tel"
                      className="ui-input flex-1 !min-h-[40px]"
                      placeholder="55 9876 5432"
                      value={formData.emergencyContactPhone}
                      onChange={(e) =>
                        setFormData({ ...formData, emergencyContactPhone: e.target.value })
                      }
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: MEDICAL */}
          {activeTab === 'medical' && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="flex items-center gap-1.5 text-label-md font-semibold text-light-on-surface mb-1">
                    <AppIcon name="medication" size="xs" />
                    <span>{t('clinicPatients.modal.medications', 'Current Medications')}</span>
                  </label>
                  <textarea
                    className="ui-textarea min-h-[84px]"
                    placeholder={t(
                      'clinicPatients.modal.medicationsPlaceholder',
                      'Add current medications...',
                    )}
                    rows={3}
                    value={formData.medications}
                    onChange={(e) => setFormData({ ...formData, medications: e.target.value })}
                  />
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="flex items-center gap-1.5 text-label-md font-semibold text-light-on-surface m-0">
                      <AppIcon name="warning" size="xs" className="text-red-500" />
                      <span>{t('clinicPatients.modal.allergies', 'Known Allergies')}</span>
                    </label>
                    {formData.allergies.trim() && (
                      <StageBadge variant="rose" size="sm">
                        {t('clinicPatients.modal.allergiesWarning', 'Critical Medical Alert')}
                      </StageBadge>
                    )}
                  </div>
                  <textarea
                    className="ui-textarea min-h-[84px]"
                    placeholder={t(
                      'clinicPatients.modal.allergiesPlaceholder',
                      'List any known allergies (penicillin, latex, etc.)...',
                    )}
                    rows={3}
                    value={formData.allergies}
                    onChange={(e) => setFormData({ ...formData, allergies: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                    {t('clinicPatients.modal.referralSource', 'How did you hear about our clinic?')}
                  </label>
                  <select
                    className="ui-select !min-h-[40px]"
                    value={formData.referralSource}
                    onChange={(e) => setFormData({ ...formData, referralSource: e.target.value })}
                  >
                    <option value="">
                      {t('clinicPatients.modal.referralSelect', 'Select an option')}
                    </option>
                    <option value="GOOGLE">
                      {t('clinicPatients.modal.referralGoogle', 'Google Search')}
                    </option>
                    <option value="SOCIAL_MEDIA">
                      {t(
                        'clinicPatients.modal.referralSocial',
                        'Social Media (Instagram/Facebook)',
                      )}
                    </option>
                    <option value="FRIEND_FAMILY">
                      {t('clinicPatients.modal.referralFriend', 'Friend or Family Recommendation')}
                    </option>
                    <option value="DOCTOR_REFERRAL">
                      {t('clinicPatients.modal.referralDoctor', 'Doctor or Specialist Referral')}
                    </option>
                    <option value="WALK_IN">
                      {t('clinicPatients.modal.referralWalkin', 'Walk-in / Clinic Signage')}
                    </option>
                    <option value="WEBSITE">
                      {t('clinicPatients.modal.referralWebsite', 'Clinic Website')}
                    </option>
                    <option value="OTHER">{t('clinicPatients.modal.referralOther', 'Other')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                    {t('clinicPatients.modal.description', 'Internal Description / Notes')}
                  </label>
                  <textarea
                    className="ui-textarea min-h-[84px]"
                    placeholder={t(
                      'clinicPatients.modal.descriptionPlaceholder',
                      'Add internal clinical reception notes...',
                    )}
                    rows={3}
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Pinned Modal Navigation Actions */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 border-t border-hairline-border bg-light-surface-container-low shrink-0">
          <button
            type="button"
            className="ui-btn-secondary !min-h-[42px]"
            onClick={onClose}
            disabled={isSubmitting}
          >
            {t('clinicPatients.modal.cancelBtn', 'Cancel')}
          </button>

          <div className="flex items-center gap-2">
            {activeTab !== 'personal' && (
              <button
                type="button"
                className="ui-btn-secondary !min-h-[42px]"
                onClick={() => {
                  if (activeTab === 'medical') setActiveTab('contact');
                  else if (activeTab === 'contact') setActiveTab('personal');
                }}
              >
                <AppIcon name="chevron_left" size="sm" />
                <span>{t('clinicPatients.modal.prevBtn', 'Previous')}</span>
              </button>
            )}

            {activeTab !== 'medical' ? (
              <button
                type="button"
                className="ui-btn-primary !min-h-[42px]"
                onClick={(e) => handleNextTab(e)}
              >
                <span>{t('clinicPatients.modal.nextBtn', 'Next')}</span>
                <AppIcon name="chevron_right" size="sm" />
              </button>
            ) : (
              <button
                type="submit"
                className="ui-btn-primary !min-h-[42px]"
                disabled={isSubmitting}
              >
                {isSubmitting
                  ? t('clinicPatients.modal.savingBtn', 'Saving...')
                  : mode === 'create'
                    ? t('clinicPatients.modal.saveBtn', 'Save Patient')
                    : t('clinicPatients.modal.updateBtn', 'Update Patient')}
              </button>
            )}
          </div>
        </div>
      </form>
    </ModalShell>
  );
};
