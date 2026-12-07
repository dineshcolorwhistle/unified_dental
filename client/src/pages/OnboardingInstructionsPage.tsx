import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../core/context/AuthContext';
import {
  AppIcon,
  PageHeader,
  BentoCard,
  StageBadge,
  TableFilterBar,
  EmptyState,
  AlertBanner,
  ModalShell,
} from '../components/ui';
import type { StageVariant } from '../components/ui/StageBadge';
import type { StageFilterOption } from '../components/ui/TableFilterBar';

export type RoleFilter = 'ALL' | 'PLATFORM_ADMIN' | 'TENANT_ADMIN' | 'LAB_ADMIN' | 'TECHNICIAN';

export interface OnboardingStep {
  id: string;
  stepNumber: number;
  role: RoleFilter;
  roleBadgeText: string;
  roleVariant: StageVariant;
  iconName: string;
  iconWellClass: string;
  title: string;
  subtitle: string;
  prerequisites: string;
  requiredFields: string[];
  whatHappensNext: string;
  actionText: string;
  actionRoute: string;
  tip?: string;
  primaryAction?: {
    label: string;
    route: string;
  };
}

export const OnboardingInstructionsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user, isTenantAdmin, isLabAdmin, isLabTechnician } = useAuth();

  // Platform Admin determination: only platform admin can see all tabs
  const isPlatformAdmin = Boolean(user?.isSuperAdmin);

  // Tenant / Lab specific roles
  const isOwner = Boolean(
    isTenantAdmin ||
      user?.tenants?.find((ten) => ten.id === user.activeTenant?.id)?.isOwner ||
      user?.roles?.some((r) => {
        const lower = r.toLowerCase();
        return lower.includes('owner') || lower.includes('tenant-admin') || lower === 'admin';
      }),
  );

  const isLabAdministrator = Boolean(
    isLabAdmin ||
      user?.roles?.some((r) => {
        const lower = r.toLowerCase();
        return lower.includes('lab-admin') || lower.includes('lab admin') || lower.includes('lab administrator');
      }),
  );

  const isTechnician = Boolean(
    isLabTechnician || user?.roles?.some((r) => r.toLowerCase().includes('technician')),
  );

  // Visible role tabs: Platform Admin sees all tabs; other roles only see their own tabs
  const visibleRoleTabs: RoleFilter[] = useMemo(() => {
    if (isPlatformAdmin) {
      return ['ALL', 'PLATFORM_ADMIN', 'TENANT_ADMIN', 'LAB_ADMIN', 'TECHNICIAN'];
    }
    const tabs: RoleFilter[] = [];
    if (isOwner) tabs.push('TENANT_ADMIN');
    if (isLabAdministrator) tabs.push('LAB_ADMIN');
    if (isTechnician) tabs.push('TECHNICIAN');
    if (tabs.length === 0) tabs.push('TENANT_ADMIN');
    return tabs;
  }, [isPlatformAdmin, isOwner, isLabAdministrator, isTechnician]);

  const getInitialRoleFilter = (): RoleFilter => {
    if (isPlatformAdmin) return 'ALL';
    if (isOwner) return 'TENANT_ADMIN';
    if (isLabAdministrator) return 'LAB_ADMIN';
    if (isTechnician) return 'TECHNICIAN';
    return 'TENANT_ADMIN';
  };

  const [selectedRole, setSelectedRole] = useState<RoleFilter>(getInitialRoleFilter);
  const [searchQuery, setSearchQuery] = useState('');
  const [showGlossary, setShowGlossary] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [expandedTips, setExpandedTips] = useState<Record<string, boolean>>({});

  // Ensure non-platform admin users always stay within their permitted tabs
  useEffect(() => {
    if (!isPlatformAdmin && !visibleRoleTabs.includes(selectedRole)) {
      if (visibleRoleTabs.length > 0) {
        setSelectedRole(visibleRoleTabs[0]);
      }
    }
  }, [isPlatformAdmin, visibleRoleTabs, selectedRole]);

  const storageKey = `ud_onboarding_completed_${user?.activeTenant?.id || 'platform'}_${user?.id || 'guest'}`;

  const [completedSteps, setCompletedSteps] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(completedSteps));
    } catch (e) {
      console.error('Failed to save onboarding progress', e);
    }
  }, [completedSteps, storageKey]);

  const toggleStepCompleted = (stepId: string) => {
    setCompletedSteps((prev) => ({
      ...prev,
      [stepId]: !prev[stepId],
    }));
  };

  const confirmResetAllProgress = () => {
    setCompletedSteps({});
    setShowResetModal(false);
  };

  const toggleTip = (stepId: string) => {
    setExpandedTips((prev) => ({
      ...prev,
      [stepId]: !prev[stepId],
    }));
  };

  const getFields = (stepKey: string, fallback: string[]): string[] => {
    const res = t(`onboarding.steps.${stepKey}.requiredFields`, { returnObjects: true });
    return Array.isArray(res) ? (res as string[]) : fallback;
  };

  const steps: OnboardingStep[] = useMemo(
    () => [
      {
        id: 'step-1',
        stepNumber: 1,
        role: 'PLATFORM_ADMIN',
        roleBadgeText: t('onboarding.roles.superAdmin', 'Super Admin'),
        roleVariant: 'violet',
        iconName: 'apartment',
        iconWellClass: 'ui-action-well-violet',
        title: t('onboarding.steps.step1.title', 'Super Admin creates Tenant'),
        subtitle: t(
          'onboarding.steps.step1.subtitle',
          'Super Admin registers the new dental laboratory on the platform and assigns initial user limits.',
        ),
        prerequisites: t('onboarding.steps.step1.prerequisites', 'None (initial platform step).'),
        requiredFields: getFields('step1', [
          'Lab Name',
          'Owner Full Name',
          'Owner Email',
          'User Quotas (Owners, Admins, Techs)',
        ]),
        whatHappensNext: t(
          'onboarding.steps.step1.whatHappensNext',
          'System creates the tenant database boundary and automatically sends an invitation / password reset email to the owner.',
        ),
        actionText: t('onboarding.steps.step1.actionText', 'Go to Tenants'),
        actionRoute: '/tenants',
        tip: t(
          'onboarding.steps.step1.tip',
          'The slug creates a dedicated web address for the lab. For example, "apex-dental" becomes apex-dental.unifieddental.com.',
        ),
        primaryAction: {
          label: t('onboarding.steps.step1.primaryAction', '+ Create Tenant'),
          route: '/tenants',
        },
      },
      {
        id: 'step-2',
        stepNumber: 2,
        role: 'TENANT_ADMIN',
        roleBadgeText: t('onboarding.roles.labOwner', 'Lab Owner'),
        roleVariant: 'blue',
        iconName: 'vpn_key',
        iconWellClass: 'ui-action-well-violet',
        title: t('onboarding.steps.step2.title', 'Owner resets password & logs in'),
        subtitle: t(
          'onboarding.steps.step2.subtitle',
          'The lab owner opens the invitation email, clicks the secure link to set their master password, and logs into the platform.',
        ),
        prerequisites: t('onboarding.steps.step2.prerequisites', 'Tenant created by Super Admin (Step 1).'),
        requiredFields: getFields('step2', ['New Password', 'Confirm Password']),
        whatHappensNext: t(
          'onboarding.steps.step2.whatHappensNext',
          'Account is activated and the owner is redirected to the Owner Dashboard.',
        ),
        actionText: t('onboarding.steps.step2.actionText', 'Go to Login'),
        actionRoute: '/login',
        tip: t(
          'onboarding.steps.step2.tip',
          'Use a strong master passphrase with at least 8 characters, combining uppercase, lowercase, numbers, and symbols.',
        ),
      },
      {
        id: 'step-3',
        stepNumber: 3,
        role: 'TENANT_ADMIN',
        roleBadgeText: t('onboarding.roles.labOwner', 'Lab Owner'),
        roleVariant: 'blue',
        iconName: 'alt_route',
        iconWellClass: 'ui-action-well-blue',
        title: t('onboarding.steps.step3.title', 'Owner creates first Branch'),
        subtitle: t(
          'onboarding.steps.step3.subtitle',
          'The owner creates at least one physical branch/facility. Staff, technicians, and work orders must belong to a branch.',
        ),
        prerequisites: t('onboarding.steps.step3.prerequisites', 'Logged in as Tenant Admin (Step 2).'),
        requiredFields: getFields('step3', [
          'Branch Name',
          'Branch Code',
          'Physical Address',
          'Contact Phone',
        ]),
        whatHappensNext: t(
          'onboarding.steps.step3.whatHappensNext',
          'The branch workspace is initialized. All work orders, team members, and inventory items can now be attached to this branch.',
        ),
        actionText: t('onboarding.steps.step3.actionText', 'Go to Branches'),
        actionRoute: '/branches',
        tip: t(
          'onboarding.steps.step3.tip',
          'Even single-location laboratories must register their primary facility as their first Branch so recipes and cases can be dispatched.',
        ),
        primaryAction: {
          label: t('onboarding.steps.step3.primaryAction', '+ Create Branch'),
          route: '/branches',
        },
      },
      {
        id: 'step-4',
        stepNumber: 4,
        role: 'TENANT_ADMIN',
        roleBadgeText: t('onboarding.roles.labOwner', 'Lab Owner'),
        roleVariant: 'blue',
        iconName: 'group',
        iconWellClass: 'ui-action-well-emerald',
        title: t('onboarding.steps.step4.title', 'Owner creates Lab Admin & assigns Branch'),
        subtitle: t(
          'onboarding.steps.step4.subtitle',
          'The lab owner registers the Lab Administrator and assigns them to their physical lab branch. This grants the Lab Admin management access over daily branch operations.',
        ),
        prerequisites: t('onboarding.steps.step4.prerequisites', 'First Branch created (Step 3).'),
        requiredFields: getFields('step4', [
          'Lab Admin Name',
          'Email Address',
          'Assigned Branch',
          'Contact Phone',
        ]),
        whatHappensNext: t(
          'onboarding.steps.step4.whatHappensNext',
          'System creates the Lab Admin user profile and automatically dispatches an invitation email with a secure password reset link to their inbox.',
        ),
        actionText: t('onboarding.steps.step4.actionText', 'Go to Lab Admins'),
        actionRoute: '/lab/users/admin',
        tip: t(
          'onboarding.steps.step4.tip',
          'Assigning a Lab Admin gives them authority to manage technicians, recipes, and work orders specifically for that branch.',
        ),
        primaryAction: {
          label: t('onboarding.steps.step4.primaryAction', '+ Create Lab Admin'),
          route: '/lab/users/admin',
        },
      },
      {
        id: 'step-5',
        stepNumber: 5,
        role: 'LAB_ADMIN',
        roleBadgeText: t('onboarding.roles.labAdmin', 'Lab Admin'),
        roleVariant: 'emerald',
        iconName: 'vpn_key',
        iconWellClass: 'ui-action-well-violet',
        title: t('onboarding.steps.step5.title', 'Lab Admin resets password & logs in'),
        subtitle: t(
          'onboarding.steps.step5.subtitle',
          'The newly invited Lab Admin opens the welcome email, clicks the password reset link to choose their password, and logs into their branch portal.',
        ),
        prerequisites: t('onboarding.steps.step5.prerequisites', 'Lab Admin created by Owner (Step 4).'),
        requiredFields: getFields('step5', ['New Password', 'Confirm Password']),
        whatHappensNext: t(
          'onboarding.steps.step5.whatHappensNext',
          'Account is activated and the Lab Admin is redirected to the Dental Lab Dashboard for their assigned branch.',
        ),
        actionText: t('onboarding.steps.step5.actionText', 'Go to Login'),
        actionRoute: '/login',
        tip: t(
          'onboarding.steps.step5.tip',
          'The invitation link is valid for 24 hours. If it expires, the Owner can resend the invite from the Lab Admin table.',
        ),
      },
      {
        id: 'step-6',
        stepNumber: 6,
        role: 'LAB_ADMIN',
        roleBadgeText: t('onboarding.roles.labAdmin', 'Lab Admin'),
        roleVariant: 'emerald',
        iconName: 'group',
        iconWellClass: 'ui-action-well-blue',
        title: t('onboarding.steps.step6.title', 'Lab Admin creates Technician (sends reset email)'),
        subtitle: t(
          'onboarding.steps.step6.subtitle',
          'The Lab Admin registers dental technicians who fabricate cases. When created, the system immediately emails each technician an invite with a secure password reset link.',
        ),
        prerequisites: t('onboarding.steps.step6.prerequisites', 'Lab Admin logged in (Step 5).'),
        requiredFields: getFields('step6', [
          'Technician Full Name',
          'Email Address',
          'Assigned Branch',
          'Specialty Area',
        ]),
        whatHappensNext: t(
          'onboarding.steps.step6.whatHappensNext',
          'The technician is registered and an invitation email with a secure password reset link is sent to their inbox to activate their account.',
        ),
        actionText: t('onboarding.steps.step6.actionText', 'Go to Technicians'),
        actionRoute: '/lab/users/technicians',
        tip: t(
          'onboarding.steps.step6.tip',
          "Setting the technician's specialty area (e.g. CAD/CAM, Ceramics) makes recipe task assignment faster and clearer.",
        ),
        primaryAction: {
          label: t('onboarding.steps.step6.primaryAction', '+ Create Technician'),
          route: '/lab/users/technicians',
        },
      },
      {
        id: 'step-7',
        stepNumber: 7,
        role: 'LAB_ADMIN',
        roleBadgeText: t('onboarding.roles.labAdmin', 'Lab Admin'),
        roleVariant: 'emerald',
        iconName: 'layers',
        iconWellClass: 'ui-action-well-amber',
        title: t(
          'onboarding.steps.step7.title',
          'Configure Basic Details (Doctors, Process Areas, Processes, Prosthesis Types)',
        ),
        subtitle: t(
          'onboarding.steps.step7.subtitle',
          "The Lab Admin configures the lab's core operational catalog: partner Doctors/Clinics, physical Process Areas (workstations), fabrication Processes (stages), and Prosthesis Types with step-by-step recipes.",
        ),
        prerequisites: t('onboarding.steps.step7.prerequisites', 'Lab Admin logged in (Step 5).'),
        requiredFields: getFields('step7', [
          'Doctors & Clinics',
          'Process Areas (CAD/CAM, Ceramics)',
          'Processes (Milling, Sintering)',
          'Prosthesis Types & Recipes',
        ]),
        whatHappensNext: t(
          'onboarding.steps.step7.whatHappensNext',
          'Your catalog and automated recipes are ready. When a new case is received, selecting the prosthesis automatically loads all stages with zero manual work.',
        ),
        actionText: t('onboarding.steps.step7.actionText', 'Go to Process Areas'),
        actionRoute: '/lab/process-areas',
        tip: t(
          'onboarding.steps.step7.tip',
          'Recommended order: 1) Add Doctors, 2) Add Process Areas, 3) Add Processes, 4) Create Prosthesis Types and link the processes into a recipe sequence.',
        ),
      },
      {
        id: 'step-8',
        stepNumber: 8,
        role: 'LAB_ADMIN',
        roleBadgeText: t('onboarding.roles.labAdmin', 'Lab Admin'),
        roleVariant: 'emerald',
        iconName: 'assignment_turned_in',
        iconWellClass: 'ui-action-well-violet',
        title: t('onboarding.steps.step8.title', 'Lab Admin creates Work Order (WO)'),
        subtitle: t(
          'onboarding.steps.step8.subtitle',
          'The Lab Admin inputs a new dental prescription order, chooses the prescribing doctor, selects the prosthesis type (recipe auto-loads), assigns the technician, and saves.',
        ),
        prerequisites: t(
          'onboarding.steps.step8.prerequisites',
          'Catalog details and technicians configured (Steps 6 & 7).',
        ),
        requiredFields: getFields('step8', [
          'Doctor Selection',
          'Patient Name / Case ID',
          'Prosthesis Type',
          'Target Delivery Date',
          'Assigned Technician',
        ]),
        whatHappensNext: t(
          'onboarding.steps.step8.whatHappensNext',
          "Work Order is created with an auto-generated folio number, changes status to ASSIGNED, and appears immediately on the technician's workbench.",
        ),
        actionText: t('onboarding.steps.step8.actionText', 'Go to Work Orders'),
        actionRoute: '/lab/work-orders',
        tip: t(
          'onboarding.steps.step8.tip',
          'Use "Save & Assign" when you want Step 1 to immediately start. The assigned technician receives a notification right away.',
        ),
        primaryAction: {
          label: t('onboarding.steps.step8.primaryAction', '+ Create Work Order'),
          route: '/lab/work-orders',
        },
      },
      {
        id: 'step-9',
        stepNumber: 9,
        role: 'TECHNICIAN',
        roleBadgeText: t('onboarding.roles.technician', 'Technician'),
        roleVariant: 'amber',
        iconName: 'vpn_key',
        iconWellClass: 'ui-action-well-violet',
        title: t('onboarding.steps.step9.title', 'Lab Technician resets password & logs in'),
        subtitle: t(
          'onboarding.steps.step9.subtitle',
          'The dental technician opens the invitation email, clicks the password reset link to create their personal password, and logs into the platform.',
        ),
        prerequisites: t('onboarding.steps.step9.prerequisites', 'Technician created by Lab Admin (Step 6).'),
        requiredFields: getFields('step9', ['New Password', 'Confirm Password']),
        whatHappensNext: t(
          'onboarding.steps.step9.whatHappensNext',
          'Technician account is activated and they are redirected to their personalized Workbench displaying their assigned work orders.',
        ),
        actionText: t('onboarding.steps.step9.actionText', 'Go to Login'),
        actionRoute: '/login',
        tip: t(
          'onboarding.steps.step9.tip',
          'Technicians can log in from lab tablets or benchtop workstations to view case details and tooth numbers without handling paper slips.',
        ),
      },
      {
        id: 'step-10',
        stepNumber: 10,
        role: 'TECHNICIAN',
        roleBadgeText: t('onboarding.roles.technician', 'Technician'),
        roleVariant: 'amber',
        iconName: 'assignment_turned_in',
        iconWellClass: 'ui-action-well-emerald',
        title: t('onboarding.steps.step10.title', 'Technician performs Work Order related tasks'),
        subtitle: t(
          'onboarding.steps.step10.subtitle',
          'The technician opens their assigned work order, starts the active stage timer, performs the fabrication work (designing, milling, glazing), pauses/resumes as needed, uploads photos, and completes the stage.',
        ),
        prerequisites: t(
          'onboarding.steps.step10.prerequisites',
          'Work Order assigned (Step 8) and Technician logged in (Step 9).',
        ),
        requiredFields: getFields('step10', [
          'Work Order Folio',
          'Timer Start / Pause / Finish',
          'Inspection & Verification Approval',
        ]),
        whatHappensNext: t(
          'onboarding.steps.step10.whatHappensNext',
          'The platform updates case status in real-time on the lab dashboard, automatically notifies the next technician in line, and prepares the case for delivery.',
        ),
        actionText: t('onboarding.steps.step10.actionText', 'Go to My Work Orders'),
        actionRoute: '/lab/work-orders/my',
        tip: t(
          'onboarding.steps.step10.tip',
          'Timers can be paused for curing or oven cycles and resumed when handling the case again, giving your lab precise manufacturing labor metrics.',
        ),
      },
    ],
    [t, i18n.language],
  );

  const counts = useMemo(
    () => ({
      ALL: steps.length,
      PLATFORM_ADMIN: steps.filter((s) => s.role === 'PLATFORM_ADMIN').length,
      TENANT_ADMIN: steps.filter((s) => s.role === 'TENANT_ADMIN').length,
      LAB_ADMIN: steps.filter((s) => s.role === 'LAB_ADMIN').length,
      TECHNICIAN: steps.filter((s) => s.role === 'TECHNICIAN').length,
    }),
    [steps],
  );

  const roleStageFilters: StageFilterOption<RoleFilter>[] = useMemo(() => {
    const items: StageFilterOption<RoleFilter>[] = [];
    if (isPlatformAdmin) {
      items.push(
        {
          key: 'ALL',
          label: t('onboarding.tabs.all', 'All Steps'),
          count: counts.ALL,
          variant: 'blue',
        },
        {
          key: 'PLATFORM_ADMIN',
          label: t('onboarding.tabs.superAdmin', 'Super Admin'),
          count: counts.PLATFORM_ADMIN,
          variant: 'violet',
        },
      );
    }
    if (isPlatformAdmin || visibleRoleTabs.includes('TENANT_ADMIN')) {
      items.push({
        key: 'TENANT_ADMIN',
        label: t('onboarding.tabs.labOwner', 'Lab Owner'),
        count: counts.TENANT_ADMIN,
        variant: 'blue',
      });
    }
    if (isPlatformAdmin || visibleRoleTabs.includes('LAB_ADMIN')) {
      items.push({
        key: 'LAB_ADMIN',
        label: t('onboarding.tabs.labAdmin', 'Lab Admin'),
        count: counts.LAB_ADMIN,
        variant: 'emerald',
      });
    }
    if (isPlatformAdmin || visibleRoleTabs.includes('TECHNICIAN')) {
      items.push({
        key: 'TECHNICIAN',
        label: t('onboarding.tabs.technician', 'Technician'),
        count: counts.TECHNICIAN,
        variant: 'amber',
      });
    }
    return items;
  }, [isPlatformAdmin, visibleRoleTabs, counts, t]);

  const relevantSteps = useMemo(() => {
    if (isPlatformAdmin) return steps;
    return steps.filter((s) => visibleRoleTabs.includes(s.role));
  }, [steps, isPlatformAdmin, visibleRoleTabs]);

  const filteredSteps = useMemo(() => {
    return steps.filter((step) => {
      if (!isPlatformAdmin && !visibleRoleTabs.includes(step.role)) {
        return false;
      }
      if (selectedRole !== 'ALL' && step.role !== selectedRole) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = step.title.toLowerCase().includes(q);
        const matchesSubtitle = step.subtitle.toLowerCase().includes(q);
        const matchesFields = step.requiredFields.some((f) => f.toLowerCase().includes(q));
        const matchesRole = step.roleBadgeText.toLowerCase().includes(q);
        return matchesTitle || matchesSubtitle || matchesFields || matchesRole;
      }
      return true;
    });
  }, [steps, isPlatformAdmin, visibleRoleTabs, selectedRole, searchQuery]);

  const completedCount = useMemo(
    () => relevantSteps.filter((s) => Boolean(completedSteps[s.id])).length,
    [relevantSteps, completedSteps],
  );

  const totalRelevantCount = relevantSteps.length;
  const completionPercentage =
    totalRelevantCount > 0 ? Math.round((completedCount / totalRelevantCount) * 100) : 0;

  const headerAction = useMemo(() => {
    if (user?.isSuperAdmin && !user.activeTenant) {
      return {
        label: t('onboarding.header.createTenant', 'Create Tenant'),
        onClick: () => navigate('/tenants'),
      };
    }
    if (isTenantAdmin) {
      return {
        label: t('onboarding.header.createBranch', 'Create Branch'),
        onClick: () => navigate('/branches'),
      };
    }
    if (isLabAdmin) {
      return {
        label: t('onboarding.header.createWorkOrder', 'Create Work Order'),
        onClick: () => navigate('/lab/work-orders'),
      };
    }
    return null;
  }, [user, isTenantAdmin, isLabAdmin, navigate, t, i18n.language]);

  const glossaryItems = useMemo(
    () => [
      {
        title: t('onboarding.glossary.tenantTitle', '🏢 Tenant'),
        desc: t(
          'onboarding.glossary.tenantDesc',
          'Your private laboratory organization. All your doctor accounts, case files, recipes, and invoices are completely isolated and private to your business.',
        ),
      },
      {
        title: t('onboarding.glossary.branchTitle', '📍 Branch'),
        desc: t(
          'onboarding.glossary.branchDesc',
          'A physical facility or building where your team produces dental pieces. If you have multiple locations, each location is a separate Branch.',
        ),
      },
      {
        title: t('onboarding.glossary.processAreaTitle', '🏭 Process Area'),
        desc: t(
          'onboarding.glossary.processAreaDesc',
          'A department or workbench zone inside your lab (e.g. CAD/CAM, Ceramics, Casting, Model Pouring, or QC).',
        ),
      },
      {
        title: t('onboarding.glossary.recipeTitle', '📋 Recipe (Workflow Steps)'),
        desc: t(
          'onboarding.glossary.recipeDesc',
          'The ordered sequence of steps required to manufacture an item. For example: Scan → Design → Mill → Sinter → Glaze.',
        ),
      },
      {
        title: t('onboarding.glossary.workOrderTitle', '📦 Work Order'),
        desc: t(
          'onboarding.glossary.workOrderDesc',
          'A specific dental prescription ticket for a patient sent by a dentist. It tracks stage timers, photos, and delivery status.',
        ),
      },
      {
        title: t('onboarding.glossary.verificationTitle', '🔍 Verification Checkpoint'),
        desc: t(
          'onboarding.glossary.verificationDesc',
          'A quality inspection step where a lead technician or the prescribing dentist reviews digital fit before final fabrication.',
        ),
      },
    ],
    [t],
  );

  return (
    <div className="flex flex-col gap-5 pb-8">
      <PageHeader
        title={t('onboarding.header.title', 'Tenant Onboarding Guide')}
        subtitle={t(
          'onboarding.header.subtitle',
          'Step-by-step prerequisite and workflow guide for onboarding a new dental lab tenant onto the platform.',
        )}
        leadingIcon={<AppIcon name="explore" size="lg" />}
        badge={{
          label: `${completedCount}/${totalRelevantCount}`,
          variant: completionPercentage === 100 ? 'emerald' : 'blue',
        }}
        actions={
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setShowGlossary((prev) => !prev)}
              className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
            >
              <AppIcon name="menu_book" size="sm" className="text-light-primary" />
              <span>{t('onboarding.header.glossaryBtn', 'Plain-English Glossary')}</span>
            </button>

            {headerAction && (
              <button
                type="button"
                onClick={headerAction.onClick}
                className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
              >
                <AppIcon name="add" size="sm" />
                <span>{headerAction.label}</span>
              </button>
            )}
          </div>
        }
      />

      {/* Progress Tracker Card */}
      <BentoCard padding="md">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-3">
            <div className="ui-action-well-emerald w-9 h-9 rounded-md flex items-center justify-center shrink-0">
              <AppIcon name="auto_awesome" size="md" />
            </div>
            <div className="flex flex-wrap items-baseline gap-1.5">
              <span className="font-headline text-body-md font-bold text-light-on-surface">
                {t('onboarding.progress.label', 'Your Setup Progress:')}
              </span>
              <span className="font-mono text-body-md font-semibold text-light-primary tabular-nums">
                {t('onboarding.progress.completedText', {
                  completed: completedCount,
                  total: totalRelevantCount,
                  percent: completionPercentage,
                  defaultValue: `${completedCount} of ${totalRelevantCount} steps completed (${completionPercentage}%)`,
                })}
              </span>
            </div>
          </div>

          {completedCount > 0 && (
            <button
              type="button"
              onClick={() => setShowResetModal(true)}
              title={t('onboarding.progress.resetTooltip', 'Reset completed checklist')}
              className="ui-btn-secondary !min-h-[34px] !px-2.5 !py-1 text-label-md"
            >
              <AppIcon name="restart_alt" size="xs" />
              <span>{t('onboarding.progress.reset', 'Reset Progress')}</span>
            </button>
          )}
        </div>

        <div className="w-full h-2.5 rounded-full bg-light-surface-container-high overflow-hidden">
          <div
            className="h-full bg-light-primary rounded-full transition-all duration-300"
            style={{ width: `${completionPercentage}%` }}
          />
        </div>
      </BentoCard>

      {/* Role Filter Tabs & Search Bar */}
      <TableFilterBar<RoleFilter>
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder={t('onboarding.search.placeholder', 'Search instructions...')}
        stageFilters={roleStageFilters}
        activeStage={selectedRole}
        onStageChange={setSelectedRole}
      />

      {/* Plain-English Glossary Accordion */}
      {showGlossary && (
        <BentoCard padding="lg" className="border-stage-blue-border">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <AppIcon name="help" size="lg" className="text-light-primary" />
              <h3 className="font-headline text-title-md font-bold text-light-on-surface m-0">
                {t('onboarding.glossary.title', 'Plain-English Jargon Buster (For Non-Technical Users)')}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowGlossary(false)}
              className="ui-btn-secondary !min-h-[36px] !px-3"
            >
              <span>{t('onboarding.glossary.close', 'Close Glossary ✕')}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {glossaryItems.map((item) => (
              <div
                key={item.title}
                className="p-3.5 rounded-lg bg-light-surface-container-low border border-hairline-border"
              >
                <div className="font-headline font-bold text-body-md text-light-primary">{item.title}</div>
                <p className="font-body text-body-sm text-light-on-surface-variant m-0 mt-1.5 leading-relaxed">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </BentoCard>
      )}

      {/* Step Cards List */}
      <div className="flex flex-col gap-4">
        {filteredSteps.length === 0 ? (
          <BentoCard padding="lg">
            <EmptyState
              icon="explore"
              title={t('onboarding.search.noResultsTitle', {
                query: searchQuery,
                defaultValue: `No onboarding steps found matching "${searchQuery}"`,
              })}
              description={t(
                'onboarding.search.noResultsSubtitle',
                'Try clearing your search term or switching to the "All Steps" tab.',
              )}
            />
          </BentoCard>
        ) : (
          filteredSteps.map((step) => {
            const isCompleted = Boolean(completedSteps[step.id]);
            const isTipOpen = Boolean(expandedTips[step.id]);

            return (
              <BentoCard
                key={step.id}
                padding="lg"
                radius="xl"
                className={isCompleted ? 'border-stage-emerald-border' : ''}
              >
                <div className="flex flex-col sm:flex-row items-start gap-4 sm:gap-5">
                  {/* Left Icon Well */}
                  <div
                    className={`${step.iconWellClass} w-12 h-12 rounded-xl flex items-center justify-center shrink-0`}
                  >
                    <AppIcon name={step.iconName} size="xl" />
                  </div>

                  {/* Card Content */}
                  <div className="flex-1 min-w-0 w-full">
                    {/* Header Row */}
                    <div className="flex flex-wrap items-start justify-between gap-2.5 mb-2">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="font-mono text-label-md font-bold uppercase tracking-wider text-light-primary">
                          {t('onboarding.card.step', 'STEP')} {step.stepNumber}
                        </span>
                        <h2 className="font-headline text-title-md font-bold text-light-on-surface m-0">
                          {step.title}
                        </h2>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <StageBadge variant={step.roleVariant} size="md">
                          {step.roleBadgeText}
                        </StageBadge>

                        <button
                          type="button"
                          onClick={() => toggleStepCompleted(step.id)}
                          title={
                            isCompleted
                              ? t('onboarding.card.markIncompleteTitle', 'Mark as incomplete')
                              : t('onboarding.card.markDoneTitle', 'Mark step as completed')
                          }
                          className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 rounded-full font-label text-label-sm font-semibold border transition-colors ${
                            isCompleted
                              ? 'bg-stage-emerald-bg border-stage-emerald-border text-stage-emerald-text'
                              : 'bg-light-surface border-hairline-border text-light-on-surface-variant hover:bg-slate-well'
                          }`}
                        >
                          <AppIcon
                            name={isCompleted ? 'check_circle' : 'radio_button_unchecked'}
                            size="xs"
                          />
                          <span>
                            {isCompleted
                              ? t('onboarding.card.completed', 'Completed')
                              : t('onboarding.card.markDone', 'Mark Done')}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Subtitle */}
                    <p className="font-body text-body-md text-light-on-surface m-0 mb-3.5 leading-relaxed">
                      {step.subtitle}
                    </p>

                    {/* Details */}
                    <div className="flex flex-col gap-2.5 text-body-sm mb-4">
                      <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-2.5">
                        <strong className="font-label text-label-md font-bold text-light-on-surface sm:min-w-[140px] shrink-0">
                          {t('onboarding.card.prerequisites', 'Prerequisites:')}
                        </strong>
                        <span className="text-light-on-surface-variant">{step.prerequisites}</span>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-start gap-1.5 sm:gap-2.5">
                        <strong className="font-label text-label-md font-bold text-light-on-surface sm:min-w-[140px] shrink-0 sm:pt-0.5">
                          {t('onboarding.card.requiredFields', 'Required Fields:')}
                        </strong>
                        <div className="flex flex-wrap gap-1.5">
                          {step.requiredFields.map((field, idx) => (
                            <StageBadge key={idx} variant="slate" size="sm">
                              {field}
                            </StageBadge>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-2.5">
                        <strong className="font-label text-label-md font-bold text-light-on-surface sm:min-w-[140px] shrink-0">
                          {t('onboarding.card.whatHappensNext', 'What Happens Next:')}
                        </strong>
                        <span className="text-light-on-surface-variant">{step.whatHappensNext}</span>
                      </div>
                    </div>

                    {/* Expandable Pro-Tip */}
                    {step.tip && (
                      <div className="mb-4">
                        <button
                          type="button"
                          onClick={() => toggleTip(step.id)}
                          className="inline-flex items-center gap-1.5 font-label text-label-md font-semibold text-light-primary hover:underline py-1"
                        >
                          <AppIcon name="info" size="xs" />
                          <span>
                            {isTipOpen
                              ? t('onboarding.card.hideTip', 'Hide Tip')
                              : t('onboarding.card.showTip', 'Show Helpful Tip')}
                          </span>
                          <AppIcon name={isTipOpen ? 'expand_less' : 'expand_more'} size="xs" />
                        </button>

                        {isTipOpen && (
                          <div className="mt-2">
                            <AlertBanner
                              variant="info"
                              message={
                                <span>
                                  <strong>{t('onboarding.card.tipLabel', 'Tip:')}</strong> {step.tip}
                                </span>
                              }
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Action Footer */}
                    <div className="flex justify-end pt-3 border-t border-hairline-border">
                      <button
                        type="button"
                        onClick={() => navigate(step.actionRoute)}
                        className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[40px] !border-light-primary !text-light-primary hover:!bg-light-primary hover:!text-light-on-primary"
                      >
                        <span>{step.actionText}</span>
                        <AppIcon name="arrow_forward" size="sm" />
                      </button>
                    </div>
                  </div>
                </div>
              </BentoCard>
            );
          })
        )}
      </div>

      {/* Reset Progress Confirmation Modal */}
      <ModalShell
        isOpen={showResetModal}
        onClose={() => setShowResetModal(false)}
        title={t('onboarding.progress.reset', 'Reset Progress')}
        icon={<AppIcon name="restart_alt" size="md" />}
        iconVariant="warning"
        size="sm"
        footer={
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 w-full">
            <button
              type="button"
              onClick={() => setShowResetModal(false)}
              className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={confirmResetAllProgress}
              className="ui-btn-danger w-full sm:w-auto justify-center min-h-[42px]"
            >
              {t('onboarding.progress.reset', 'Reset Progress')}
            </button>
          </div>
        }
      >
        <p className="font-body text-body-md text-light-on-surface-variant m-0 leading-relaxed">
          {t('onboarding.progress.resetConfirm', 'Reset all completed step progress?')}
        </p>
      </ModalShell>
    </div>
  );
};

export default OnboardingInstructionsPage;
