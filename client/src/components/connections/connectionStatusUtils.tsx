import React from 'react';
import { type TFunction } from 'i18next';
import { StageBadge } from '../ui';
import { type SearchableSelectOption } from '../common/SearchableSelect';
import type { PartnerConnectionStatus } from '../../services/labClinicService';

export const COUNTRY_DIALING_CODES: SearchableSelectOption[] = [
  { value: '+52', label: '+52' },
  { value: '+1', label: '+1' },
  { value: '+51', label: '+51' },
  { value: '+34', label: '+34' },
  { value: '+57', label: '+57' },
  { value: '+54', label: '+54' },
  { value: '+56', label: '+56' },
  { value: '+44', label: '+44' },
];

export function getDisplayHost(rawUrl: string): string {
  if (!rawUrl) return '—';
  try {
    const withProtocol = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    return new URL(withProtocol).host || rawUrl;
  } catch {
    return rawUrl.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  }
}

export function isValidPartnerUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProtocol);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.hostname.includes('.') &&
      parsed.hostname.split('.').every((part) => part.length > 0)
    );
  } catch {
    return false;
  }
}

export function splitPhoneNumber(rawPhone?: string | null): {
  countryCode: string;
  number: string;
} {
  if (!rawPhone || !rawPhone.trim()) {
    return { countryCode: '+52', number: '' };
  }
  const trimmed = rawPhone.trim();
  const matched = COUNTRY_DIALING_CODES.find((c) => trimmed.startsWith(`${c.value} `));
  if (matched) {
    return {
      countryCode: matched.value,
      number: trimmed.slice(matched.value.length).trim(),
    };
  }
  const matchedNoSpace = COUNTRY_DIALING_CODES.find((c) => trimmed.startsWith(c.value));
  if (matchedNoSpace) {
    return {
      countryCode: matchedNoSpace.value,
      number: trimmed.slice(matchedNoSpace.value.length).trim(),
    };
  }
  return { countryCode: '+52', number: trimmed };
}

export const ConnectionStatusBadge: React.FC<{
  status: PartnerConnectionStatus;
  t: TFunction;
}> = ({ status, t }) => {
  switch (status) {
    case 'CONNECTED':
      return (
        <StageBadge variant="emerald" size="sm" showDot>
          {t('partnerConnections.statusConnected')}
        </StageBadge>
      );
    case 'PENDING':
      return (
        <StageBadge variant="amber" size="sm" showDot>
          {t('partnerConnections.statusPending')}
        </StageBadge>
      );
    case 'REJECTED':
      return (
        <StageBadge variant="rose" size="sm" showDot>
          {t('partnerConnections.statusRejected')}
        </StageBadge>
      );
    case 'DISCONNECTED':
      return (
        <StageBadge variant="violet" size="sm" showDot>
          {t('partnerConnections.statusDisconnected')}
        </StageBadge>
      );
    case 'NOT_CONNECTED':
    default:
      return (
        <StageBadge variant="slate" size="sm" showDot>
          {t('partnerConnections.statusNotConnected')}
        </StageBadge>
      );
  }
};
