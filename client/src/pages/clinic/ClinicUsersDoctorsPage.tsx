import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { SearchableSelect, SearchableSelectOption } from '../../components/common/SearchableSelect';
import { Tooltip } from '../../components/common/Tooltip';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import { getTodayDateString } from '../../core/utils/dateUtils';
import { exportToCSV, type ExportColumnDef } from '../../core/utils/exportUtils';
import {
  ActionWellButton,
  AlertBanner,
  AppIcon,
  DataTableShell,
  IconWell,
  KpiStatCard,
  ModalShell,
  PageHeader,
  SegmentedTabs,
  StageBadge,
  TableFilterBar,
} from '../../components/ui';
import {
  Stethoscope,
  Plus,
  Search,
  Building2,
  Mail,
  Phone,
  Send,
  Trash2,
  Edit2,
  Award,
  MapPin,
  Palette,
  Briefcase,
  Lock,
  Download,
  User,
  ShieldAlert,
} from 'lucide-react';
import {
  specializationService,
  SpecializationItem,
} from '../../services/specializationService';
import {
  clinicServiceService,
  ClinicServiceItem,
} from '../../services/clinicServiceService';

export interface DoctorAssignedService {
  serviceId: string;
  customPrice: number;
  serviceName?: string;
  basePrice?: number;
}

interface ClinicDoctorRecord {
  id: string;
  email: string;
  name: string;
  phone?: string;
  address?: string | null;
  status: 'ACTIVE' | 'INVITED' | 'INACTIVE';
  avatarUrl?: string;
  specialization: string;
  qualification?: string | null;
  licenseNumber?: string | null;
  colorCode?: string | null;
  createdAt: string;
  branch: {
    id: string;
    name: string;
    code?: string;
  } | null;
  isOwner?: boolean;
  roles: string[];
  services?: DoctorAssignedService[];
}

export const PRESET_DOCTOR_COLORS = [
  { hex: '#0EA5E9', name: 'Sky Blue' },
  { hex: '#10B981', name: 'Emerald' },
  { hex: '#6366F1', name: 'Indigo' },
  { hex: '#8B5CF6', name: 'Purple' },
  { hex: '#EC4899', name: 'Pink' },
  { hex: '#F59E0B', name: 'Amber' },
  { hex: '#14B8A6', name: 'Teal' },
  { hex: '#F97316', name: 'Orange' },
  { hex: '#06B6D4', name: 'Cyan' },
  { hex: '#84CC16', name: 'Lime' },
  { hex: '#3B82F6', name: 'Blue' },
  { hex: '#D946EF', name: 'Fuchsia' },
  { hex: '#E11D48', name: 'Rose' },
  { hex: '#059669', name: 'Sea Green' },
  { hex: '#7C3AED', name: 'Violet' },
  { hex: '#D97706', name: 'Ochre' },
];

export const getDuplicateColorDoctor = (
  hex?: string,
  doctors: ClinicDoctorRecord[] = [],
  excludeId?: string,
): ClinicDoctorRecord | undefined => {
  if (!hex) return undefined;
  const normalized = hex.trim().toUpperCase();
  return doctors.find(
    (d) =>
      d.id !== excludeId &&
      d.colorCode &&
      d.colorCode.trim().toUpperCase() === normalized,
  );
};

export const findNextAvailableColor = (
  doctors: ClinicDoctorRecord[] = [],
  excludeId?: string,
): string => {
  for (const preset of PRESET_DOCTOR_COLORS) {
    if (!getDuplicateColorDoctor(preset.hex, doctors, excludeId)) {
      return preset.hex;
    }
  }
  return PRESET_DOCTOR_COLORS[0].hex;
};

const DoctorColorPicker: React.FC<{
  value: string;
  onChange: (color: string) => void;
  existingDoctors: ClinicDoctorRecord[];
  currentDoctorId?: string;
}> = ({ value, onChange, existingDoctors, currentDoctorId }) => {
  const { t } = useTranslation();
  const duplicateDoc = useMemo(() => {
    return getDuplicateColorDoctor(value, existingDoctors, currentDoctorId);
  }, [value, existingDoctors, currentDoctorId]);

  return (
    <div className="space-y-1.5">
      <label className="flex items-center gap-1.5 font-label text-label-md font-semibold text-light-on-surface">
        <Palette size={13} className="text-light-primary" />
        <span>{t('clinicDoctors.modal.colorCode', 'Doctor Calendar Color')}</span>
      </label>

      <div className="flex items-center gap-2.5">
        <div
          className="relative w-8 h-8 rounded-full overflow-hidden border-2 border-hairline-border shadow-bento cursor-pointer shrink-0 flex items-center justify-center"
          style={{ backgroundColor: value || '#0EA5E9' }}
        >
          <input
            type="color"
            value={value || '#0EA5E9'}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
            className="absolute -inset-2 w-12 h-12 border-0 p-0 cursor-pointer opacity-0"
            title={t('clinicDoctors.modal.selectColor', 'Select Color')}
          />
        </div>
        <input
          type="text"
          placeholder="#HEX"
          value={value || ''}
          maxLength={7}
          onChange={(e) => {
            let val = e.target.value.trim().toUpperCase();
            if (!val.startsWith('#') && val.length > 0) val = '#' + val;
            onChange(val);
          }}
          className="ui-input !w-[100px] !min-h-[34px] h-[34px] py-1 px-2.5 font-mono text-body-sm font-bold"
        />
      </div>

      {duplicateDoc && (
        <AlertBanner
          variant="rose"
          message={t('clinicDoctors.modal.colorDuplicate', {
            name: duplicateDoc.name,
            defaultValue: `Color already assigned to Dr. ${duplicateDoc.name}. Please select a unique color.`,
          })}
        />
      )}
    </div>
  );
};

export interface ServicePriceItemState {
  isAssigned: boolean;
  customPrice: string;
}

const DoctorServicesPricingSection: React.FC<{
  services: ClinicServiceItem[];
  loading: boolean;
  value: Record<string, ServicePriceItemState>;
  onChange: (updated: Record<string, ServicePriceItemState>) => void;
}> = ({ services, loading, value, onChange }) => {
  const { t } = useTranslation();
  const [searchFilter, setSearchFilter] = useState('');

  const filteredServices = useMemo(() => {
    if (!searchFilter.trim()) return services;
    const q = searchFilter.toLowerCase().trim();
    return services.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.description && s.description.toLowerCase().includes(q)),
    );
  }, [services, searchFilter]);

  const assignedCount = useMemo(() => {
    return Object.values(value).filter((v) => v.isAssigned).length;
  }, [value]);

  const toggleService = (serviceId: string, basePrice: number | string) => {
    const current = value[serviceId] || {
      isAssigned: false,
      customPrice: Number(basePrice).toFixed(2),
    };
    const nextAssigned = !current.isAssigned;
    onChange({
      ...value,
      [serviceId]: {
        isAssigned: nextAssigned,
        customPrice: current.customPrice || Number(basePrice).toFixed(2),
      },
    });
  };

  const updatePrice = (serviceId: string, newPrice: string) => {
    const current = value[serviceId];
    if (!current) return;
    onChange({
      ...value,
      [serviceId]: {
        ...current,
        customPrice: newPrice,
      },
    });
  };

  return (
    <div className="flex flex-col h-full min-h-0 p-4 sm:p-5 gap-3">
      <div className="flex flex-col gap-1.5 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Briefcase size={15} className="text-light-primary shrink-0" />
            <span className="font-headline text-body-md font-bold text-light-on-surface">
              {t('clinicDoctors.services.title', 'Services & Custom Pricing')}
            </span>
            <StageBadge variant={assignedCount > 0 ? 'blue' : 'slate'} size="sm" mono>
              {assignedCount} {t('clinicDoctors.services.assigned', 'assigned')}
            </StageBadge>
          </div>

          <div className="relative flex-1 min-w-[160px] max-w-[230px]">
            <Search
              size={13}
              className="text-light-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="text"
              className="ui-input !min-h-[32px] h-[32px] pl-8 pr-2 text-body-sm"
              placeholder={t('common.search', 'Search services...')}
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
            />
          </div>
        </div>

        <p className="font-body text-label-md text-light-on-surface-variant leading-relaxed">
          {t(
            'clinicDoctors.services.subtitle',
            'Assign services and specify custom doctor rates. The service base price is shown for reference only and cannot be modified here.',
          )}
        </p>
      </div>

      {loading ? (
        <div className="py-10 text-center font-body text-body-sm text-light-on-surface-variant">
          {t('common.loading', 'Loading services...')}
        </div>
      ) : services.length === 0 ? (
        <div className="p-6 text-center rounded-lg border border-dashed border-hairline-border bg-light-surface font-body text-body-sm text-light-on-surface-variant">
          {t(
            'clinicDoctors.services.noServices',
            'No services available. Configure services in Clinic Settings first.',
          )}
        </div>
      ) : filteredServices.length === 0 ? (
        <div className="py-6 text-center font-body text-body-sm text-light-on-surface-variant">
          {t('common.noMatches', 'No matching services found')}
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto rounded-lg border border-hairline-border bg-light-surface">
          <table className="w-full border-collapse text-left text-body-sm">
            <thead className="sticky top-0 z-10 bg-slate-well border-b border-hairline-border">
              <tr>
                <th className="px-2.5 py-2 w-10 text-center font-label text-label-sm uppercase text-light-on-surface-variant">
                  {t('common.assign', 'Assign')}
                </th>
                <th className="px-2.5 py-2 font-label text-label-sm uppercase text-light-on-surface-variant">
                  {t('clinicDoctors.services.service', 'Service')}
                </th>
                <th className="px-2.5 py-2 w-[115px] font-label text-label-sm uppercase text-light-on-surface-variant">
                  <span className="inline-flex items-center gap-1">
                    <Lock size={10} />
                    <span>{t('clinicDoctors.services.basePrice', 'Base Price (Ref)')}</span>
                  </span>
                </th>
                <th className="px-2.5 py-2 w-[130px] font-label text-label-sm uppercase text-light-on-surface-variant">
                  {t('clinicDoctors.services.customPrice', 'Doctor Custom Price')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline-border">
              {filteredServices.map((service) => {
                const itemState = value[service.id] || {
                  isAssigned: false,
                  customPrice: Number(service.price).toFixed(2),
                };
                const isAssigned = itemState.isAssigned;

                return (
                  <tr
                    key={service.id}
                    className={`transition-colors ${
                      isAssigned ? 'bg-light-primary-container/35' : 'hover:bg-slate-well/40'
                    }`}
                  >
                    <td className="px-2.5 py-2 text-center align-middle">
                      <input
                        type="checkbox"
                        checked={isAssigned}
                        onChange={() => toggleService(service.id, service.price)}
                        className="ui-checkbox cursor-pointer"
                      />
                    </td>
                    <td className="px-2.5 py-2 align-middle">
                      <div
                        onClick={() => toggleService(service.id, service.price)}
                        className="cursor-pointer font-semibold text-light-on-surface"
                      >
                        {service.name}
                      </div>
                      {service.description && (
                        <div className="text-[11px] text-light-on-surface-variant truncate max-w-[210px]">
                          {service.description}
                        </div>
                      )}
                    </td>
                    <td className="px-2.5 py-2 align-middle">
                      <span
                        className="inline-flex items-center px-2 py-0.5 rounded-sm bg-slate-well border border-hairline-border font-mono text-[11px] font-semibold text-light-on-surface-variant cursor-not-allowed tabular-nums"
                        title={t(
                          'clinicDoctors.services.basePriceReadonly',
                          'Base price is read-only for reference',
                        )}
                      >
                        $
                        {Number(service.price).toLocaleString(undefined, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </span>
                    </td>
                    <td className="px-2.5 py-2 align-middle">
                      <div className="flex items-center gap-1">
                        <span
                          className={`font-mono text-body-sm font-bold ${
                            isAssigned ? 'text-light-on-surface' : 'text-light-on-surface-variant'
                          }`}
                        >
                          $
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          disabled={!isAssigned}
                          value={itemState.customPrice}
                          onChange={(e) => updatePrice(service.id, e.target.value)}
                          placeholder={Number(service.price).toFixed(2)}
                          className={`ui-input !w-[88px] !min-h-[30px] h-[30px] px-2 py-0.5 font-mono text-body-sm font-semibold tabular-nums ${
                            isAssigned ? 'border-light-primary/60' : 'opacity-60'
                          }`}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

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

export const ClinicUsersDoctorsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isSpanish = i18n.language?.startsWith('es');
  const { user, isTenantAdmin } = useAuth();
  const { toast } = useToast();

  const isClinicAdmin = Boolean(
    !isTenantAdmin &&
      user?.roles?.some((r) => {
        const lower = r.toLowerCase();
        return lower === 'clinic admin' || lower === 'clinic-admin';
      }),
  );

  const [doctorsList, setDoctorsList] = useState<ClinicDoctorRecord[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [availableSpecializations, setAvailableSpecializations] = useState<SpecializationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedBranchFilter, setSelectedBranchFilter] = useState('all');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<ClinicDoctorRecord | null>(null);
  const [deletingDoctor, setDeletingDoctor] = useState<ClinicDoctorRecord | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);

  const [activeDoctorMobileTab, setActiveDoctorMobileTab] = useState<'details' | 'services'>(
    'details',
  );

  // Services State
  const [availableServices, setAvailableServices] = useState<ClinicServiceItem[]>([]);
  const [loadingServices, setLoadingServices] = useState(false);
  const [createServices, setCreateServices] = useState<Record<string, ServicePriceItemState>>({});
  const [editServices, setEditServices] = useState<Record<string, ServicePriceItemState>>({});

  // Create Form State
  const [createFormData, setCreateFormData] = useState({
    name: '',
    email: '',
    phoneCountryCode: '+52',
    phoneNumber: '',
    address: '',
    specialization: '',
    qualification: '',
    colorCode: PRESET_DOCTOR_COLORS[0].hex,
  });

  // Edit Form State
  const [editFormData, setEditFormData] = useState({
    name: '',
    phoneCountryCode: '+52',
    phoneNumber: '',
    address: '',
    specialization: '',
    qualification: '',
    colorCode: PRESET_DOCTOR_COLORS[0].hex,
    status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE',
  });

  const parsePhone = (rawPhone?: string) => {
    if (!rawPhone) return { code: '+52', number: '' };
    const match = rawPhone.match(/^(\+\d{1,4})\s*(.*)$/);
    if (match) {
      return { code: match[1], number: match[2] };
    }
    return { code: '+52', number: rawPhone };
  };

  // Debounced search for server sync
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  const loadData = async (isBackground = false) => {
    try {
      if (!isBackground) {
        setLoading(true);
      }
      setLoadingServices(true);
      const [docRes, branchesRes, specsRes, servicesRes] = await Promise.allSettled([
        api.get('/clinic/users/doctors', {
          params: {
            branchId:
              isTenantAdmin && selectedBranchFilter !== 'all' ? selectedBranchFilter : undefined,
            search: debouncedSearch.trim() || undefined,
          },
        }),
        api.get('/branches', {
          params: { moduleKey: 'CLINIC' },
        }),
        specializationService.getAll({ status: 'ACTIVE' }),
        clinicServiceService.getAll({ status: 'ACTIVE' }),
      ]);

      if (docRes.status === 'fulfilled') {
        setDoctorsList(docRes.value.data || []);
      }
      if (branchesRes.status === 'fulfilled') {
        setBranches(branchesRes.value.data || []);
      }
      if (specsRes.status === 'fulfilled') {
        setAvailableSpecializations(specsRes.value || []);
      }
      if (servicesRes.status === 'fulfilled') {
        setAvailableServices(servicesRes.value || []);
      }
    } catch (e) {
      console.error('Failed to load clinic doctors data:', e);
    } finally {
      setLoading(false);
      setLoadingServices(false);
    }
  };

  useEffect(() => {
    loadData(false);
  }, [user?.activeTenant?.id, selectedBranchFilter]);

  useEffect(() => {
    loadData(true);
  }, [debouncedSearch]);

  const branchFilterOptions: SearchableSelectOption[] = useMemo(() => {
    return [
      { value: 'all', label: t('clinicDoctors.allBranches', 'All Branches') },
      ...branches.map((b) => ({
        value: b.id,
        label: `${b.name} ${b.code ? `(${b.code})` : ''}`,
      })),
    ];
  }, [branches, t]);

  const baseSpecializationOptions: SearchableSelectOption[] = useMemo(() => {
    return availableSpecializations.map((s) => ({
      value: s.name,
      label: s.name,
      sublabel: s.description || undefined,
    }));
  }, [availableSpecializations]);

  const createSpecializationOptions: SearchableSelectOption[] = useMemo(() => {
    const opts = [...baseSpecializationOptions];
    if (
      createFormData.specialization &&
      !opts.some((o) => o.value === createFormData.specialization)
    ) {
      opts.unshift({
        value: createFormData.specialization,
        label: createFormData.specialization,
        sublabel: t('common.custom', 'Custom'),
      });
    }
    return opts;
  }, [baseSpecializationOptions, createFormData.specialization, t]);

  const editSpecializationOptions: SearchableSelectOption[] = useMemo(() => {
    const opts = [...baseSpecializationOptions];
    if (
      editFormData.specialization &&
      !opts.some((o) => o.value === editFormData.specialization)
    ) {
      opts.unshift({
        value: editFormData.specialization,
        label: editFormData.specialization,
        sublabel: t('common.current', 'Current'),
      });
    }
    return opts;
  }, [baseSpecializationOptions, editFormData.specialization, t]);

  const createDuplicateDoctor = useMemo(() => {
    return getDuplicateColorDoctor(createFormData.colorCode, doctorsList);
  }, [createFormData.colorCode, doctorsList]);

  const editDuplicateDoctor = useMemo(() => {
    return editingDoctor
      ? getDuplicateColorDoctor(editFormData.colorCode, doctorsList, editingDoctor.id)
      : undefined;
  }, [editFormData.colorCode, doctorsList, editingDoctor]);

  // Filtered & Paginated Doctors
  const filteredDoctors = useMemo(() => {
    const q = search.toLowerCase().trim();
    return doctorsList.filter((doc) => {
      const matchesBranch =
        selectedBranchFilter === 'all' || doc.branch?.id === selectedBranchFilter;
      const matchesSearch =
        !q ||
        doc.name?.toLowerCase().includes(q) ||
        doc.email?.toLowerCase().includes(q) ||
        doc.specialization?.toLowerCase().includes(q) ||
        (doc.qualification && doc.qualification.toLowerCase().includes(q)) ||
        (doc.licenseNumber && doc.licenseNumber.toLowerCase().includes(q)) ||
        (doc.phone && doc.phone.toLowerCase().includes(q)) ||
        (doc.colorCode && doc.colorCode.toLowerCase().includes(q)) ||
        (doc.branch?.name && doc.branch.name.toLowerCase().includes(q)) ||
        (doc.branch?.code && doc.branch.code.toLowerCase().includes(q));

      return matchesBranch && matchesSearch;
    });
  }, [doctorsList, selectedBranchFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filteredDoctors.length / pageSize));
  const paginatedDoctors = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredDoctors.slice(start, start + pageSize);
  }, [filteredDoctors, currentPage, pageSize]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedBranchFilter]);

  const stats = useMemo(() => {
    const total = doctorsList.length;
    const active = doctorsList.filter((d) => d.status === 'ACTIVE').length;
    const withServices = doctorsList.filter((d) => d.services && d.services.length > 0).length;
    return { total, active, withServices };
  }, [doctorsList]);

  // Export Doctors to CSV
  const handleExportDoctors = () => {
    if (filteredDoctors.length === 0) {
      toast.error(t('exportDoctors.noRecordsToast', 'No doctors available to export'));
      return;
    }

    const columns: ExportColumnDef<ClinicDoctorRecord>[] = [
      {
        header: t('exportDoctors.doctorName', 'Doctor Name'),
        accessor: (doc) => doc.name || '',
      },
      {
        header: t('exportDoctors.clinicPractice', 'Clinic / Practice'),
        accessor: (doc) => doc.branch?.name || '',
      },
      {
        header: t('exportDoctors.email', 'Email'),
        accessor: (doc) => doc.email || '',
      },
      {
        header: t('exportDoctors.phone', 'Phone'),
        accessor: (doc) => doc.phone || '',
      },
      {
        header: t('exportDoctors.specialization', 'Specialization'),
        accessor: (doc) => doc.specialization || '',
      },
      {
        header: t('exportDoctors.address', 'Address'),
        accessor: (doc) => doc.address || '',
      },
    ];

    const todayStr = getTodayDateString();
    const filename = `doctors_clinic_${todayStr}`;
    const exported = exportToCSV(filename, columns, filteredDoctors);

    if (exported) {
      toast.success(
        t('exportDoctors.successToast', {
          count: filteredDoctors.length,
          defaultValue: `Exported ${filteredDoctors.length} doctor records successfully`,
        }),
      );
    }
  };

  const handleOpenCreateModal = () => {
    const nextColor = findNextAvailableColor(doctorsList);
    setCreateFormData({
      name: '',
      email: '',
      phoneCountryCode: '+52',
      phoneNumber: '',
      address: '',
      specialization: availableSpecializations[0]?.name || '',
      qualification: '',
      colorCode: nextColor,
    });
    const initServices: Record<string, ServicePriceItemState> = {};
    for (const s of availableServices) {
      initServices[s.id] = {
        isAssigned: false,
        customPrice: Number(s.price).toFixed(2),
      };
    }
    setCreateServices(initServices);
    setActiveDoctorMobileTab('details');
    setShowCreateModal(true);
  };

  const handleCreateDoctor = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!createFormData.name.trim()) {
      toast.error(t('clinicDoctors.modal.nameRequired', 'Doctor name is required'));
      return;
    }
    if (!createFormData.email.trim()) {
      toast.error(t('clinicDoctors.modal.emailRequired', 'Email is required'));
      return;
    }

    if (createDuplicateDoctor) {
      toast.error(
        t('clinicDoctors.modal.colorDuplicate', {
          name: createDuplicateDoctor.name,
          defaultValue: `This color code is already assigned to Dr. ${createDuplicateDoctor.name}. Please select a unique color.`,
        }),
      );
      return;
    }

    const assignedServicesPayload = Object.entries(createServices)
      .filter(([_, state]) => state.isAssigned)
      .map(([serviceId, state]) => ({
        serviceId,
        customPrice: parseFloat(String(state.customPrice)) || 0,
      }));

    try {
      setSubmitting(true);
      await api.post('/clinic/users/doctors', {
        name: createFormData.name.trim(),
        email: createFormData.email.trim(),
        phoneCountryCode: createFormData.phoneCountryCode,
        phoneNumber: createFormData.phoneNumber?.trim() || undefined,
        address: createFormData.address?.trim() || undefined,
        specialization: createFormData.specialization?.trim() || undefined,
        qualification: createFormData.qualification?.trim() || undefined,
        colorCode: createFormData.colorCode?.trim() || undefined,
        services: assignedServicesPayload,
      });
      toast.success(
        t('clinicDoctors.alerts.createSuccess', {
          name: createFormData.name.startsWith('Dr.')
            ? createFormData.name
            : `Dr. ${createFormData.name}`.trim(),
          defaultValue: 'Clinic Doctor invited successfully. Welcome email dispatched.',
        }),
        t('clinicDoctors.modal.createTitle', 'Doctor Added'),
      );
      setShowCreateModal(false);
      loadData(true);
    } catch (err: any) {
      const msg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('clinicDoctors.alerts.createFailed', 'Failed to create Doctor profile');
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenEdit = (doc: ClinicDoctorRecord) => {
    const { code, number } = parsePhone(doc.phone);

    setEditingDoctor(doc);
    setActiveDoctorMobileTab('details');
    setEditFormData({
      name: doc.name || '',
      phoneCountryCode: code,
      phoneNumber: number,
      address: doc.address || '',
      specialization: doc.specialization || '',
      qualification: doc.qualification || doc.licenseNumber || '',
      colorCode: doc.colorCode || findNextAvailableColor(doctorsList, doc.id),
      status: doc.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    });

    const assignedMap = new Map((doc.services || []).map((s) => [s.serviceId, s.customPrice]));
    const initEditServices: Record<string, ServicePriceItemState> = {};
    for (const s of availableServices) {
      const isAssigned = assignedMap.has(s.id);
      initEditServices[s.id] = {
        isAssigned,
        customPrice: isAssigned
          ? Number(assignedMap.get(s.id)).toFixed(2)
          : Number(s.price).toFixed(2),
      };
    }
    setEditServices(initEditServices);
  };

  const handleUpdateDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDoctor) return;

    if (!editFormData.name.trim()) {
      toast.error(t('clinicDoctors.modal.nameRequired', 'Doctor name is required'));
      return;
    }

    if (editDuplicateDoctor) {
      toast.error(
        t('clinicDoctors.modal.colorDuplicate', {
          name: editDuplicateDoctor.name,
          defaultValue: `This color code is already assigned to Dr. ${editDuplicateDoctor.name}. Please select a unique color.`,
        }),
      );
      return;
    }

    const assignedServicesPayload = Object.entries(editServices)
      .filter(([_, state]) => state.isAssigned)
      .map(([serviceId, state]) => ({
        serviceId,
        customPrice: parseFloat(String(state.customPrice)) || 0,
      }));

    try {
      setSubmitting(true);
      await api.patch(`/clinic/users/doctors/${editingDoctor.id}`, {
        name: editFormData.name.trim(),
        phoneCountryCode: editFormData.phoneCountryCode,
        phoneNumber: editFormData.phoneNumber?.trim() || undefined,
        address: editFormData.address?.trim() || undefined,
        specialization: editFormData.specialization?.trim() || undefined,
        qualification: editFormData.qualification?.trim() || undefined,
        colorCode: editFormData.colorCode?.trim() || undefined,
        status: editingDoctor.isOwner ? 'ACTIVE' : editFormData.status,
        services: assignedServicesPayload,
      });
      toast.success(
        t('clinicDoctors.alerts.updateSuccess', 'Doctor profile updated successfully'),
      );
      setEditingDoctor(null);
      loadData(true);
    } catch (err: any) {
      const msg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('clinicDoctors.alerts.updateFailed', 'Failed to update Doctor profile');
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendInvite = async (doc: ClinicDoctorRecord) => {
    try {
      setResendingId(doc.id);
      await api.post(`/clinic/users/doctors/${doc.id}/resend-invite`);
      toast.success(
        t('clinicDoctors.alerts.resendSuccess', {
          email: doc.email,
          defaultValue: `Invitation email resent to ${doc.email}`,
        }),
      );
    } catch (err: any) {
      const msg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('clinicDoctors.alerts.resendFailed', 'Failed to resend invitation email');
      toast.error(msg);
    } finally {
      setResendingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingDoctor) return;

    try {
      setSubmitting(true);
      await api.delete(`/clinic/users/doctors/${deletingDoctor.id}`);
      toast.success(t('clinicDoctors.alerts.deleteSuccess', 'Doctor removed successfully'));
      setDeletingDoctor(null);
      loadData(true);
    } finally {
      setSubmitting(false);
    }
  };

  const renderStatusBadge = (status: ClinicDoctorRecord['status']) => (
    <StageBadge
      variant={status === 'ACTIVE' ? 'emerald' : status === 'INVITED' ? 'amber' : 'rose'}
      size="sm"
      showDot
    >
      {status}
    </StageBadge>
  );

  const renderRowActions = (doc: ClinicDoctorRecord, isMobile = false) => {
    const dim = isMobile ? '!min-h-[40px] !min-w-[40px]' : '';
    const isOwnerAccount = Boolean(doc.isOwner);
    const ownerProtectedMsg = t(
      'clinicDoctors.ownerProtectedTooltip',
      'Organization Owner roles are managed in Organization Settings.',
    );

    return (
      <div className="inline-flex items-center justify-end gap-1.5">
        <Tooltip
          content={
            isOwnerAccount
              ? ownerProtectedMsg
              : t('clinicDoctors.actions.resendInvite', 'Resend Welcome Email')
          }
        >
          <span className="inline-flex">
            <ActionWellButton
              icon={<Send size={14} className={resendingId === doc.id ? 'animate-spin' : ''} />}
              variant={isOwnerAccount ? 'slate' : 'blue'}
              label={t('clinicDoctors.actions.resendInvite', 'Resend Welcome Email')}
              onClick={() => !isOwnerAccount && handleResendInvite(doc)}
              disabled={isOwnerAccount || resendingId === doc.id}
              className={`${dim} ${isOwnerAccount ? 'opacity-45 pointer-events-none' : ''}`}
            />
          </span>
        </Tooltip>

        {(isClinicAdmin || isTenantAdmin) && (
          <Tooltip
            content={
              isOwnerAccount
                ? ownerProtectedMsg
                : t('clinicDoctors.actions.edit', 'Edit Profile')
            }
          >
            <span className="inline-flex">
              <ActionWellButton
                icon={<Edit2 size={14} />}
                variant={isOwnerAccount ? 'slate' : 'amber'}
                label={t('clinicDoctors.actions.edit', 'Edit Profile')}
                onClick={() => !isOwnerAccount && handleOpenEdit(doc)}
                disabled={isOwnerAccount}
                className={`${dim} ${isOwnerAccount ? 'opacity-45 pointer-events-none' : ''}`}
              />
            </span>
          </Tooltip>
        )}

        {isTenantAdmin && (
          <Tooltip
            content={
              isOwnerAccount
                ? ownerProtectedMsg
                : t('clinicDoctors.actions.delete', 'Remove Doctor')
            }
          >
            <span className="inline-flex">
              <ActionWellButton
                icon={<Trash2 size={14} />}
                variant={isOwnerAccount ? 'slate' : 'rose'}
                label={t('clinicDoctors.actions.delete', 'Remove Doctor')}
                onClick={() => !isOwnerAccount && setDeletingDoctor(doc)}
                disabled={isOwnerAccount}
                className={`${dim} ${isOwnerAccount ? 'opacity-45 pointer-events-none' : ''}`}
              />
            </span>
          </Tooltip>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Page Header */}
      <PageHeader
        title={t('clinicDoctors.pageTitle', 'Clinic Doctors & Dentists')}
        subtitle={t(
          'clinicDoctors.pageSubtitle',
          'Manage attending dentists, surgeon profiles, specializations, and credentials.',
        )}
        leadingIcon={<IconWell icon="stethoscope" variant="blue" size="lg" />}
        onRefresh={() => loadData(false)}
        refreshing={loading}
        elevated
        actions={
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              className="ui-btn-secondary flex-1 sm:flex-initial"
              onClick={handleExportDoctors}
              disabled={loading || filteredDoctors.length === 0}
              aria-label={t('exportDoctors.exportBtn', 'Export CSV')}
            >
              <Download size={16} />
              <span>{t('exportDoctors.exportBtn', 'Export CSV')}</span>
            </button>

            {isTenantAdmin ? (
              <Tooltip
                content={t(
                  'clinicDoctors.rule1Notice',
                  'Tenant Admins cannot create Doctor users. Doctors must be created by the branch Clinic Admin.',
                )}
              >
                <span className="inline-block flex-1 sm:flex-initial">
                  <button
                    type="button"
                    className="ui-btn-secondary w-full sm:w-auto opacity-60 cursor-not-allowed"
                    disabled
                  >
                    <ShieldAlert size={16} />
                    <span>{t('clinicDoctors.addDoctorBtn', 'Add Doctor')}</span>
                  </button>
                </span>
              </Tooltip>
            ) : (
              <button
                type="button"
                className="ui-btn-primary flex-1 sm:flex-initial"
                onClick={handleOpenCreateModal}
              >
                <Plus size={16} />
                <span>{t('clinicDoctors.addDoctorBtn', 'Add Doctor')}</span>
              </button>
            )}
          </div>
        }
      />

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiStatCard
          label={t('clinicDoctors.pageTitle', 'Clinic Doctors & Dentists')}
          value={stats.total}
          icon="stethoscope"
          variant="blue"
        />
        <KpiStatCard
          label={t('common.active', 'Active')}
          value={stats.active}
          icon="check_circle"
          variant="emerald"
        />
        <KpiStatCard
          label={t('clinicDoctors.services.title', 'Services & Custom Pricing')}
          value={stats.withServices}
          icon="medical_services"
          variant="violet"
        />
      </div>

      {/* Filter Bar */}
      <TableFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={t(
          'clinicDoctors.searchPlaceholder',
          'Search doctor by name, email, specialization...',
        )}
        dropdownFilters={
          isTenantAdmin ? (
            <div className="w-full sm:w-[240px]">
              <SearchableSelect
                options={branchFilterOptions}
                value={selectedBranchFilter}
                onChange={(val) => setSelectedBranchFilter(val)}
                placeholder={t('clinicDoctors.filterBranch', 'Filter by Branch')}
                icon={<Building2 size={15} />}
              />
            </div>
          ) : user?.availableBranches && user.availableBranches.length > 0 ? (
            <StageBadge variant="blue" size="md">
              <Building2 size={14} className="shrink-0" />
              <span>{user.availableBranches[0]?.name}</span>
            </StageBadge>
          ) : undefined
        }
      />

      {/* Doctors Table + Mobile Cards + Pagination */}
      <DataTableShell
        loading={loading}
        isEmpty={!loading && paginatedDoctors.length === 0}
        emptyState={{
          icon: 'stethoscope',
          title: t('clinicDoctors.table.emptyTitle', 'No Clinic Doctors Found'),
          description: isClinicAdmin
            ? t(
                'clinicDoctors.table.emptyAdminHelp',
                'Click "+ Add Doctor" to invite your attending dental practitioners.',
              )
            : t(
                'clinicDoctors.table.emptyTenantHelp',
                'Doctor profiles are created and managed by the Clinic Admin of each branch.',
              ),
          action:
            !isTenantAdmin && !search ? (
              <button
                type="button"
                className="ui-btn-primary"
                onClick={handleOpenCreateModal}
              >
                <Plus size={16} />
                <span>{t('clinicDoctors.addDoctorBtn', 'Add Doctor')}</span>
              </button>
            ) : undefined,
        }}
        pagination={
          filteredDoctors.length > 0
            ? {
                currentPage,
                totalPages,
                totalItems: filteredDoctors.length,
                pageSize,
                pageSizeOptions: [10, 25, 50, 100],
                onPageChange: setCurrentPage,
                onPageSizeChange: (size) => {
                  setPageSize(size);
                  setCurrentPage(1);
                },
              }
            : undefined
        }
        mobileCards={paginatedDoctors.map((doc) => (
          <div key={doc.id} className="p-4 space-y-3 bg-light-surface">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="relative w-10 h-10 rounded-full flex items-center justify-center font-bold text-body-sm shrink-0"
                  style={{
                    backgroundColor: doc.colorCode ? `${doc.colorCode}22` : 'var(--ui-primary-container)',
                    color: doc.colorCode || 'var(--ui-on-primary-container)',
                    border: `2px solid ${doc.colorCode || 'var(--ui-on-primary-container)'}`,
                  }}
                >
                  {doc.avatarUrl ? (
                    <img
                      src={doc.avatarUrl}
                      alt={doc.name}
                      className="w-full h-full rounded-full object-cover"
                    />
                  ) : (
                    doc.name.charAt(0).toUpperCase()
                  )}
                  <span
                    className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-light-surface"
                    style={{ backgroundColor: doc.colorCode || '#0EA5E9' }}
                  />
                </div>
                <div className="min-w-0">
                  <div className="font-body text-body-md font-semibold text-light-on-surface truncate">
                    {doc.name.startsWith('Dr.') ? doc.name : `Dr. ${doc.name}`}
                  </div>
                  <div className="font-body text-label-md text-light-on-surface-variant truncate">
                    {doc.qualification || t('clinicDoctors.badgePractitioner', 'Practitioner')}
                  </div>
                </div>
              </div>
              {renderStatusBadge(doc.status)}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {doc.isOwner && (
                <StageBadge variant="violet" size="sm">
                  {t('clinicDoctors.ownerBadge', 'Owner')}
                </StageBadge>
              )}
              {doc.specialization && (
                <StageBadge variant="blue" size="sm">
                  <Award size={11} className="shrink-0" />
                  <span>{doc.specialization}</span>
                </StageBadge>
              )}
              {doc.colorCode && (
                <span
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full font-mono text-[11px] font-semibold border"
                  style={{
                    color: doc.colorCode,
                    backgroundColor: `${doc.colorCode}18`,
                    borderColor: `${doc.colorCode}35`,
                  }}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: doc.colorCode }}
                  />
                  {doc.colorCode}
                </span>
              )}
              {doc.services && doc.services.length > 0 && (
                <StageBadge variant="violet" size="sm">
                  <Briefcase size={11} className="shrink-0" />
                  <span>
                    {t('clinicDoctors.services.serviceCount', {
                      count: doc.services.length,
                      defaultValue: `${doc.services.length} ${
                        doc.services.length === 1 ? 'service' : 'services'
                      }`,
                    })}
                  </span>
                </StageBadge>
              )}
            </div>

            <div className="space-y-1 font-body text-body-sm text-light-on-surface-variant">
              <div className="flex items-center gap-1.5 truncate">
                <Mail size={13} className="shrink-0" />
                <span className="truncate">{doc.email}</span>
              </div>
              {doc.phone && (
                <div className="flex items-center gap-1.5 font-mono">
                  <Phone size={13} className="shrink-0" />
                  <span>{doc.phone}</span>
                </div>
              )}
              {doc.address && (
                <div className="flex items-center gap-1.5 truncate">
                  <MapPin size={13} className="shrink-0" />
                  <span className="truncate">{doc.address}</span>
                </div>
              )}
            </div>

            <div className="pt-2.5 border-t border-hairline-border flex items-center justify-between gap-2">
              <span className="font-body text-label-md text-light-on-surface-variant">
                {doc.branch?.name || '—'}
              </span>
              {renderRowActions(doc, true)}
            </div>
          </div>
        ))}
      >
        <table className="w-full min-w-[960px] border-collapse text-left">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border">
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicDoctors.table.doctor', 'Doctor / Practitioner')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicDoctors.table.specialization', 'Specialization')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicDoctors.table.contact', 'Contact')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicDoctors.table.branch', 'Branch')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center">
                {t('clinicDoctors.table.status', 'Status')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                {t('clinicDoctors.table.actions', 'Actions')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border">
            {paginatedDoctors.map((doc) => (
              <tr
                key={doc.id}
                className="hover:bg-slate-well/60 transition-colors duration-state-change"
              >
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div
                      className="relative w-10 h-10 rounded-full flex items-center justify-center font-bold text-body-sm shrink-0"
                      style={{
                        backgroundColor: doc.colorCode
                          ? `${doc.colorCode}22`
                          : 'var(--ui-primary-container)',
                        color: doc.colorCode || 'var(--ui-on-primary-container)',
                        border: `2px solid ${doc.colorCode || 'var(--ui-on-primary-container)'}`,
                      }}
                    >
                      {doc.avatarUrl ? (
                        <img
                          src={doc.avatarUrl}
                          alt={doc.name}
                          className="w-full h-full rounded-full object-cover"
                        />
                      ) : (
                        doc.name.charAt(0).toUpperCase()
                      )}
                      <span
                        className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-light-surface"
                        style={{ backgroundColor: doc.colorCode || '#0EA5E9' }}
                        title={`Calendar Color: ${doc.colorCode || '#0EA5E9'}`}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-body text-body-md font-semibold text-light-on-surface">
                          {doc.name.startsWith('Dr.') ? doc.name : `Dr. ${doc.name}`}
                        </span>
                        {doc.isOwner && (
                          <StageBadge variant="violet" size="sm">
                            {t('clinicDoctors.ownerBadge', 'Owner')}
                          </StageBadge>
                        )}
                        {doc.colorCode && (
                          <span
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full font-mono text-[11px] font-semibold border"
                            style={{
                              color: doc.colorCode,
                              backgroundColor: `${doc.colorCode}18`,
                              borderColor: `${doc.colorCode}35`,
                            }}
                            title={`Calendar Color: ${doc.colorCode}`}
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ backgroundColor: doc.colorCode }}
                            />
                            {doc.colorCode}
                          </span>
                        )}
                        {doc.services && doc.services.length > 0 && (
                          <StageBadge variant="blue" size="sm">
                            <Briefcase size={10} className="shrink-0" />
                            <span>
                              {t('clinicDoctors.services.serviceCount', {
                                count: doc.services.length,
                                defaultValue: `${doc.services.length} ${
                                  doc.services.length === 1 ? 'service' : 'services'
                                }`,
                              })}
                            </span>
                          </StageBadge>
                        )}
                      </div>
                      <div className="font-body text-label-md text-light-on-surface-variant">
                        {doc.qualification || t('clinicDoctors.badgePractitioner', 'Practitioner')}
                      </div>
                    </div>
                  </div>
                </td>

                <td className="px-4 py-3">
                  {doc.specialization ? (
                    <StageBadge variant="slate" size="sm">
                      <Award size={12} className="text-light-primary shrink-0" />
                      <span>{doc.specialization}</span>
                    </StageBadge>
                  ) : (
                    <span className="text-light-on-surface-variant">—</span>
                  )}
                </td>

                <td className="px-4 py-3">
                  <div className="flex flex-col gap-1 font-body text-body-sm text-light-on-surface-variant">
                    <span className="inline-flex items-center gap-1.5">
                      <Mail size={13} className="shrink-0" />
                      <span>{doc.email}</span>
                    </span>
                    {doc.phone && (
                      <span className="inline-flex items-center gap-1.5 font-mono">
                        <Phone size={13} className="shrink-0" />
                        <span>{doc.phone}</span>
                      </span>
                    )}
                    {doc.address && (
                      <span
                        className="inline-flex items-center gap-1.5 text-label-md"
                        title={doc.address}
                      >
                        <MapPin size={12} className="shrink-0" />
                        <span className="truncate max-w-[180px]">{doc.address}</span>
                      </span>
                    )}
                  </div>
                </td>

                <td className="px-4 py-3">
                  {doc.branch ? (
                    <div className="inline-flex items-center gap-1.5">
                      <Building2 size={14} className="text-light-primary shrink-0" />
                      <span className="font-body text-body-sm font-semibold text-light-on-surface">
                        {doc.branch.name}
                      </span>
                    </div>
                  ) : (
                    <span className="text-light-on-surface-variant">—</span>
                  )}
                </td>

                <td className="px-4 py-3 text-center">{renderStatusBadge(doc.status)}</td>

                <td className="px-4 py-3 text-right">{renderRowActions(doc)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>

      {/* CREATE DOCTOR MODAL */}
      <ModalShell
        isOpen={showCreateModal}
        onClose={() => !submitting && setShowCreateModal(false)}
        disableClose={submitting}
        size="4xl"
        zIndex={1050}
        icon={<Stethoscope size={18} />}
        iconVariant="blue"
        title={t('clinicDoctors.createModal.title', 'Invite Clinic Doctor')}
        subtitle={t(
          'clinicDoctors.createModal.subtitle',
          'Add a dental practitioner and send an invite link',
        )}
        bodyClassName="!p-0 !overflow-hidden flex flex-col"
        footer={
          <>
            <button
              type="button"
              className="ui-btn-secondary w-full sm:w-auto"
              onClick={() => setShowCreateModal(false)}
              disabled={submitting}
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="submit"
              form="clinic-doctor-create-form"
              className="ui-btn-primary w-full sm:w-auto"
              disabled={submitting || Boolean(createDuplicateDoctor)}
            >
              {submitting ? (
                <>
                  <AppIcon name="progress_activity" size="sm" className="animate-spin" />
                  <span>{t('common.saving', 'Adding Doctor...')}</span>
                </>
              ) : (
                <>
                  <Send size={15} />
                  <span>{t('clinicDoctors.modal.sendInviteBtn', 'Add & Send Invite')}</span>
                </>
              )}
            </button>
          </>
        }
      >
        {/* Mobile Switcher (< md) */}
        <div className="md:hidden px-4 py-2 border-b border-hairline-border bg-light-surface-container-low shrink-0">
          <SegmentedTabs<'details' | 'services'>
            fullWidth
            value={activeDoctorMobileTab}
            onChange={setActiveDoctorMobileTab}
            items={[
              {
                key: 'details',
                label: t(
                  'clinicDoctors.modal.tabDetails',
                  isSpanish ? 'Detalles del Doctor' : 'Doctor Details',
                ),
                icon: <User size={14} />,
              },
              {
                key: 'services',
                label: t(
                  'clinicDoctors.modal.tabServices',
                  isSpanish ? 'Servicios y Tarifas' : 'Services & Pricing',
                ),
                icon: <Briefcase size={14} />,
              },
            ]}
          />
        </div>

        <form
          id="clinic-doctor-create-form"
          onSubmit={handleCreateDoctor}
          className="flex flex-col md:flex-row flex-1 min-h-0 overflow-hidden"
        >
          {/* Left Pane: Details */}
          <div
            className={`${
              activeDoctorMobileTab === 'details' ? 'flex' : 'hidden md:flex'
            } w-full md:w-[48%] flex-col min-h-0 overflow-y-auto p-4 sm:p-5 border-b md:border-b-0 md:border-r border-hairline-border bg-light-surface`}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label className="block font-label text-label-md font-semibold text-light-on-surface">
                  {t('clinicDoctors.modal.name', 'Doctor Name')}{' '}
                  <span className="text-light-error">*</span>
                </label>
                <input
                  type="text"
                  className="ui-input"
                  placeholder="e.g. Dr. Alejandro Morales"
                  value={createFormData.name}
                  onChange={(e) =>
                    setCreateFormData({ ...createFormData, name: e.target.value })
                  }
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="block font-label text-label-md font-semibold text-light-on-surface">
                  {t('clinicDoctors.modal.email', 'Email Address')}{' '}
                  <span className="text-light-error">*</span>
                </label>
                <input
                  type="email"
                  className="ui-input"
                  placeholder="dr.morales@clinic.com"
                  value={createFormData.email}
                  onChange={(e) =>
                    setCreateFormData({ ...createFormData, email: e.target.value })
                  }
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="block font-label text-label-md font-semibold text-light-on-surface">
                  {t('clinicDoctors.modal.phone', 'Phone Number')}
                </label>
                <div className="flex items-center gap-2">
                  <div className="w-[90px] shrink-0">
                    <SearchableSelect
                      options={COUNTRY_DIALING_CODES}
                      value={createFormData.phoneCountryCode}
                      onChange={(val) =>
                        setCreateFormData({ ...createFormData, phoneCountryCode: val })
                      }
                    />
                  </div>
                  <input
                    type="tel"
                    className="ui-input flex-1"
                    placeholder="55 1234 5678"
                    value={createFormData.phoneNumber}
                    onChange={(e) =>
                      setCreateFormData({ ...createFormData, phoneNumber: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block font-label text-label-md font-semibold text-light-on-surface">
                  {t('clinicDoctors.modal.specialization', 'Specialization')}
                </label>
                <SearchableSelect
                  options={createSpecializationOptions}
                  value={createFormData.specialization}
                  onChange={(val) =>
                    setCreateFormData({ ...createFormData, specialization: val })
                  }
                  placeholder={t(
                    'clinicDoctors.modal.selectSpecialization',
                    'Select specialization...',
                  )}
                  searchPlaceholder={t('common.search', 'Search...')}
                />
                {availableSpecializations.length === 0 && (
                  <p className="font-body text-[11px] text-light-on-surface-variant">
                    {t(
                      'clinicDoctors.modal.noSpecializationsConfigured',
                      'No active specializations configured in Clinic settings.',
                    )}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block font-label text-label-md font-semibold text-light-on-surface">
                  {t('clinicDoctors.modal.qualification', 'Qualification')}
                </label>
                <input
                  type="text"
                  className="ui-input"
                  placeholder={t(
                    'clinicDoctors.modal.qualificationPlaceholder',
                    'e.g. DDS, DMD, Master in Orthodontics...',
                  )}
                  value={createFormData.qualification}
                  onChange={(e) =>
                    setCreateFormData({ ...createFormData, qualification: e.target.value })
                  }
                />
              </div>

              <div className="space-y-1.5">
                <label className="block font-label text-label-md font-semibold text-light-on-surface">
                  {t('clinicDoctors.modal.address', 'Address')}
                </label>
                <input
                  type="text"
                  className="ui-input"
                  placeholder="e.g. Av. Insurgentes Sur 123, Col. Roma, CDMX"
                  value={createFormData.address}
                  onChange={(e) =>
                    setCreateFormData({ ...createFormData, address: e.target.value })
                  }
                />
              </div>

              <div className="sm:col-span-2 pt-1">
                <DoctorColorPicker
                  value={createFormData.colorCode}
                  onChange={(hex) => setCreateFormData({ ...createFormData, colorCode: hex })}
                  existingDoctors={doctorsList}
                />
              </div>
            </div>
          </div>

          {/* Right Pane: Services & Custom Pricing */}
          <div
            className={`${
              activeDoctorMobileTab === 'services' ? 'flex' : 'hidden md:flex'
            } w-full md:w-[52%] flex-col min-h-0 overflow-hidden bg-light-surface-container-low`}
          >
            <DoctorServicesPricingSection
              services={availableServices}
              loading={loadingServices}
              value={createServices}
              onChange={setCreateServices}
            />
          </div>
        </form>
      </ModalShell>

      {/* EDIT DOCTOR MODAL */}
      <ModalShell
        isOpen={Boolean(editingDoctor)}
        onClose={() => !submitting && setEditingDoctor(null)}
        disableClose={submitting}
        size="4xl"
        zIndex={1050}
        icon={<Edit2 size={18} />}
        iconVariant="blue"
        title={t('clinicDoctors.editModal.title', 'Edit Doctor Profile')}
        subtitle={t(
          'clinicDoctors.editModal.subtitle',
          'Update practitioner information and appointment calendar color',
        )}
        bodyClassName="!p-0 !overflow-hidden flex flex-col"
        footer={
          <>
            <button
              type="button"
              className="ui-btn-secondary w-full sm:w-auto"
              onClick={() => setEditingDoctor(null)}
              disabled={submitting}
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="submit"
              form="clinic-doctor-edit-form"
              className="ui-btn-primary w-full sm:w-auto"
              disabled={submitting || Boolean(editDuplicateDoctor)}
            >
              {submitting ? t('common.saving', 'Saving...') : t('common.saveChanges', 'Save Changes')}
            </button>
          </>
        }
      >
        {editingDoctor && (
          <>
            <div className="md:hidden px-4 py-2 border-b border-hairline-border bg-light-surface-container-low shrink-0">
              <SegmentedTabs<'details' | 'services'>
                fullWidth
                value={activeDoctorMobileTab}
                onChange={setActiveDoctorMobileTab}
                items={[
                  {
                    key: 'details',
                    label: t(
                      'clinicDoctors.modal.tabDetails',
                      isSpanish ? 'Detalles del Doctor' : 'Doctor Details',
                    ),
                    icon: <User size={14} />,
                  },
                  {
                    key: 'services',
                    label: t(
                      'clinicDoctors.modal.tabServices',
                      isSpanish ? 'Servicios y Tarifas' : 'Services & Pricing',
                    ),
                    icon: <Briefcase size={14} />,
                  },
                ]}
              />
            </div>

            <form
              id="clinic-doctor-edit-form"
              onSubmit={handleUpdateDoctor}
              className="flex flex-col md:flex-row flex-1 min-h-0 overflow-hidden"
            >
              <div
                className={`${
                  activeDoctorMobileTab === 'details' ? 'flex' : 'hidden md:flex'
                } w-full md:w-[48%] flex-col min-h-0 overflow-y-auto p-4 sm:p-5 border-b md:border-b-0 md:border-r border-hairline-border bg-light-surface`}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="block font-label text-label-md font-semibold text-light-on-surface">
                      {t('clinicDoctors.modal.name', 'Doctor Name')}{' '}
                      <span className="text-light-error">*</span>
                    </label>
                    <input
                      type="text"
                      className="ui-input"
                      value={editFormData.name}
                      onChange={(e) =>
                        setEditFormData({ ...editFormData, name: e.target.value })
                      }
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block font-label text-label-md font-semibold text-light-on-surface">
                      {t('clinicDoctors.modal.status', 'Status')}
                    </label>
                    <select
                      className={`ui-select w-full ${
                        editingDoctor.isOwner ? 'opacity-60 cursor-not-allowed' : ''
                      }`}
                      disabled={Boolean(editingDoctor.isOwner)}
                      value={editingDoctor.isOwner ? 'ACTIVE' : editFormData.status}
                      onChange={(e) =>
                        setEditFormData({
                          ...editFormData,
                          status: e.target.value as 'ACTIVE' | 'INACTIVE',
                        })
                      }
                    >
                      <option value="ACTIVE">{t('common.active', 'Active')}</option>
                      <option value="INACTIVE">{t('common.inactive', 'Inactive')}</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block font-label text-label-md font-semibold text-light-on-surface">
                      {t('clinicDoctors.modal.phone', 'Phone Number')}
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="w-[90px] shrink-0">
                        <SearchableSelect
                          options={COUNTRY_DIALING_CODES}
                          value={editFormData.phoneCountryCode}
                          onChange={(val) =>
                            setEditFormData({ ...editFormData, phoneCountryCode: val })
                          }
                        />
                      </div>
                      <input
                        type="tel"
                        className="ui-input flex-1"
                        value={editFormData.phoneNumber}
                        onChange={(e) =>
                          setEditFormData({ ...editFormData, phoneNumber: e.target.value })
                        }
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block font-label text-label-md font-semibold text-light-on-surface">
                      {t('clinicDoctors.modal.specialization', 'Specialization')}
                    </label>
                    <SearchableSelect
                      options={editSpecializationOptions}
                      value={editFormData.specialization}
                      onChange={(val) =>
                        setEditFormData({ ...editFormData, specialization: val })
                      }
                      placeholder={t(
                        'clinicDoctors.modal.selectSpecialization',
                        'Select specialization...',
                      )}
                      searchPlaceholder={t('common.search', 'Search...')}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block font-label text-label-md font-semibold text-light-on-surface">
                      {t('clinicDoctors.modal.qualification', 'Qualification')}
                    </label>
                    <input
                      type="text"
                      className="ui-input"
                      placeholder={t(
                        'clinicDoctors.modal.qualificationPlaceholder',
                        'e.g. DDS, DMD, Master in Orthodontics...',
                      )}
                      value={editFormData.qualification}
                      onChange={(e) =>
                        setEditFormData({ ...editFormData, qualification: e.target.value })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block font-label text-label-md font-semibold text-light-on-surface">
                      {t('clinicDoctors.modal.address', 'Address')}
                    </label>
                    <input
                      type="text"
                      className="ui-input"
                      value={editFormData.address}
                      onChange={(e) =>
                        setEditFormData({ ...editFormData, address: e.target.value })
                      }
                    />
                  </div>

                  <div className="sm:col-span-2 pt-1">
                    <DoctorColorPicker
                      value={editFormData.colorCode}
                      onChange={(hex) => setEditFormData({ ...editFormData, colorCode: hex })}
                      existingDoctors={doctorsList}
                      currentDoctorId={editingDoctor.id}
                    />
                  </div>
                </div>
              </div>

              <div
                className={`${
                  activeDoctorMobileTab === 'services' ? 'flex' : 'hidden md:flex'
                } w-full md:w-[52%] flex-col min-h-0 overflow-hidden bg-light-surface-container-low`}
              >
                <DoctorServicesPricingSection
                  services={availableServices}
                  loading={loadingServices}
                  value={editServices}
                  onChange={setEditServices}
                />
              </div>
            </form>
          </>
        )}
      </ModalShell>

      {/* DELETE CONFIRMATION MODAL */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingDoctor)}
        onClose={() => !submitting && setDeletingDoctor(null)}
        onConfirm={handleConfirmDelete}
        title={t('clinicDoctors.deleteModal.title', 'Remove Doctor?')}
        entityName={deletingDoctor?.name}
        message={t(
          'clinicDoctors.deleteModal.confirmText',
          'Are you sure you want to remove Dr. {{name}}? This will revoke their access to the clinic branch.',
          { name: deletingDoctor?.name || '' },
        )}
        confirmText={t('common.confirmDelete', 'Remove Doctor')}
        loading={submitting}
      />
    </div>
  );
};
