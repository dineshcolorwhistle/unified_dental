import api from './api';

export type RegistrationTargetRole =
  | 'LAB_ADMIN'
  | 'CLINIC_ADMIN'
  | 'LAB_TECHNICIAN'
  | 'CLINIC_STAFF';

export type RegistrationRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type RegistrationRequestStatusFilter = 'ALL' | RegistrationRequestStatus;
export type RegistrationModuleKey = 'LAB' | 'CLINIC';

export interface RegistrationQrInfo {
  id: string;
  token: string;
  targetRole: RegistrationTargetRole;
  moduleKey: RegistrationModuleKey;
  isActive: boolean;
  regeneratedAt?: string | null;
  createdAt: string;
  tenant: {
    id: string;
    name: string;
    slug: string;
    logoUrl?: string | null;
  };
  branch: {
    id: string;
    name: string;
    code?: string | null;
  } | null;
  branchCount: number;
  registrationPath: string;
}

export interface PublicRegistrationContext {
  valid: boolean;
  targetRole: RegistrationTargetRole;
  moduleKey: RegistrationModuleKey;
  scopeType: 'BRANCH' | 'TENANT';
  tenant: {
    name: string;
    slug: string;
    logoUrl?: string | null;
  };
  branch: {
    id: string;
    name: string;
    code?: string | null;
  } | null;
  branches: Array<{
    id: string;
    name: string;
    code?: string | null;
    isDefault?: boolean;
  }>;
}

export interface SubmitPublicRegistrationPayload {
  firstName: string;
  lastName?: string;
  email: string;
  phoneCountryCode?: string;
  phoneNumber?: string;
  branchId?: string;
  roleTitle?: string;
  preferredLocale?: string;
}

export interface SubmitPublicRegistrationResult {
  id: string;
  status: RegistrationRequestStatus;
  targetRole: RegistrationTargetRole;
  moduleKey: RegistrationModuleKey;
  firstName: string;
  lastName: string | null;
  fullName: string;
  email: string;
  branch: {
    id: string;
    name: string;
    code?: string | null;
  } | null;
  tenant: {
    name: string;
    slug: string;
  };
  createdAt: string;
}

export interface RegistrationRequestItem {
  id: string;
  targetRole: RegistrationTargetRole;
  moduleKey: RegistrationModuleKey;
  status: RegistrationRequestStatus;
  firstName: string;
  lastName: string | null;
  fullName: string;
  email: string;
  phoneCountryCode: string | null;
  phoneNumber: string | null;
  phone: string | null;
  roleTitle: string | null;
  preferredLocale: string;
  rejectionReason: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  branch: {
    id: string;
    name: string;
    code?: string | null;
  } | null;
  reviewedBy: {
    id: string;
    name: string | null;
    email: string;
  } | null;
  createdUser: {
    id: string;
    name: string | null;
    email: string;
    status: string;
  } | null;
}

export interface QueryRegistrationRequestsParams {
  targetRole: RegistrationTargetRole;
  status?: RegistrationRequestStatusFilter;
  branchId?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface RegistrationRequestsListResponse {
  items: RegistrationRequestItem[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
  counts: {
    all: number;
    pending: number;
    approved: number;
    rejected: number;
  };
  canManage: boolean;
}

export interface ApproveRegistrationPayload {
  branchId?: string;
  isDefaultAdmin?: boolean;
  isDefaultTechnician?: boolean;
  roleTitle?: string;
}

export interface ApproveRegistrationResponse {
  success: boolean;
  requestId: string;
  status: RegistrationRequestStatus;
  user: Record<string, any>;
  message: string;
}

export interface RejectRegistrationResponse {
  success: boolean;
  requestId: string;
  status: RegistrationRequestStatus;
  message: string;
}

export async function getPublicRegistrationContext(
  qrToken: string,
): Promise<PublicRegistrationContext> {
  const res = await api.get<PublicRegistrationContext>(
    `/public/user-registration/${encodeURIComponent(qrToken)}`,
  );
  return res.data;
}

export async function submitPublicRegistration(
  qrToken: string,
  payload: SubmitPublicRegistrationPayload,
): Promise<SubmitPublicRegistrationResult> {
  const res = await api.post<SubmitPublicRegistrationResult>(
    `/public/user-registration/${encodeURIComponent(qrToken)}`,
    payload,
  );
  return res.data;
}

export async function getRegistrationQr(
  targetRole: RegistrationTargetRole,
  branchId?: string,
): Promise<RegistrationQrInfo> {
  const res = await api.get<RegistrationQrInfo>('/user-registration/qr', {
    params: {
      targetRole,
      ...(branchId ? { branchId } : {}),
    },
  });
  return res.data;
}

export async function regenerateRegistrationQr(
  targetRole: RegistrationTargetRole,
  branchId?: string,
): Promise<RegistrationQrInfo> {
  const res = await api.post<RegistrationQrInfo>('/user-registration/qr/regenerate', {
    targetRole,
    ...(branchId ? { branchId } : {}),
  });
  return res.data;
}

export async function getRegistrationRequests(
  params: QueryRegistrationRequestsParams,
): Promise<RegistrationRequestsListResponse> {
  const res = await api.get<RegistrationRequestsListResponse>('/user-registration/requests', {
    params,
  });
  return res.data;
}

export async function approveRegistrationRequest(
  requestId: string,
  payload: ApproveRegistrationPayload = {},
): Promise<ApproveRegistrationResponse> {
  const res = await api.post<ApproveRegistrationResponse>(
    `/user-registration/requests/${encodeURIComponent(requestId)}/approve`,
    payload,
  );
  return res.data;
}

export async function rejectRegistrationRequest(
  requestId: string,
  reason?: string,
): Promise<RejectRegistrationResponse> {
  const res = await api.post<RejectRegistrationResponse>(
    `/user-registration/requests/${encodeURIComponent(requestId)}/reject`,
    reason?.trim() ? { reason: reason.trim() } : {},
  );
  return res.data;
}
