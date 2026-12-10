import * as crypto from 'crypto';
import { BadRequestException } from '@nestjs/common';

const PARTNER_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const SYSTEM_SUBDOMAINS = new Set([
  'www',
  'api',
  'app',
  'admin',
  'staging',
  'staging-unified',
  'dev',
  'demo',
  'platform',
  'portal',
  'root',
  'superadmin',
  'backend',
  'localhost',
]);

/**
 * Generate a human-readable, collision-checked partner branch code (e.g. LAB-7K9P2M or CLN-4X8W3Q).
 */
export async function generateUniquePartnerCode(
  prismaOrTx: { branch: { findUnique: (args: any) => Promise<any> } },
  moduleKey: string,
): Promise<string> {
  const prefix = String(moduleKey || '').toUpperCase() === 'LAB' ? 'LAB' : 'CLN';

  for (let attempt = 0; attempt < 20; attempt++) {
    const bytes = crypto.randomBytes(6);
    let suffix = '';
    for (let i = 0; i < 6; i++) {
      suffix += PARTNER_CODE_ALPHABET[bytes[i] % PARTNER_CODE_ALPHABET.length];
    }
    const candidate = `${prefix}-${suffix}`;
    const existing = await prismaOrTx.branch.findUnique({
      where: { partnerCode: candidate },
      select: { id: true },
    });
    if (!existing) {
      return candidate;
    }
  }

  throw new Error('Unable to generate unique partner code for branch.');
}

/**
 * Normalize website URL so bare domains, localhost subdomains, and full http/https URLs validate uniformly.
 */
export function normalizeWebsiteUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new BadRequestException('Website URL is required.');
  }

  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    throw new BadRequestException('Please provide a valid website URL.');
  }

  const hostParts = parsed.hostname.split('.');
  if (
    (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
    !parsed.hostname.includes('.') ||
    hostParts.some((part) => part.length === 0)
  ) {
    throw new BadRequestException('Please provide a valid website URL.');
  }

  if (parsed.pathname === '/' && !parsed.search && !parsed.hash) {
    return parsed.origin;
  }

  return parsed.toString().replace(/\/$/, '');
}

/**
 * Extract tenant subdomain slug from a website/portal URL using the same resolution rules as TenancyMiddleware.
 */
export function extractTenantSlugFromUrl(rawUrl: string, configuredBaseDomain?: string): string | null {
  const normalized = normalizeWebsiteUrl(rawUrl);
  let hostname = '';
  try {
    hostname = new URL(normalized).hostname.toLowerCase();
  } catch {
    return null;
  }

  const baseDomain = (configuredBaseDomain || process.env.BASE_DOMAIN || '').toLowerCase().trim();

  if (baseDomain) {
    if (hostname === baseDomain || hostname === `www.${baseDomain}`) {
      return null;
    }
    if (hostname.endsWith(`.${baseDomain}`)) {
      const sub = hostname.slice(0, -(baseDomain.length + 1));
      if (sub && !sub.includes('.') && !SYSTEM_SUBDOMAINS.has(sub)) {
        return sub;
      }
      return null;
    }
  }

  const parts = hostname.split('.');

  // e.g. smile-clinic.localhost
  if (parts.length >= 2 && parts[parts.length - 1] === 'localhost') {
    const sub = parts[0];
    if (sub && !SYSTEM_SUBDOMAINS.has(sub)) {
      return sub;
    }
    return null;
  }

  // e.g. smile-clinic.sarvadent.com or smile-clinic.app.example.com
  if (parts.length >= 3) {
    const sub = parts[0];
    if (sub && !SYSTEM_SUBDOMAINS.has(sub)) {
      return sub;
    }
  }

  return null;
}

/**
 * Construct canonical tenant portal URL matching MailService.getTenantBaseUrl behavior.
 */
export function buildTenantWebsiteUrl(
  tenantSlug: string,
  configuredBaseDomain?: string,
  configuredAppUrl?: string,
): string {
  const cleanSlug = String(tenantSlug || '').toLowerCase().trim();
  const rawAppUrl =
    configuredAppUrl ||
    process.env.FRONTEND_URL ||
    process.env.APP_URL ||
    'http://localhost:5173';

  if (!cleanSlug) {
    return rawAppUrl.replace(/\/+$/, '');
  }

  try {
    const parsed = new URL(rawAppUrl);
    const protocol = parsed.protocol;
    const port = parsed.port ? `:${parsed.port}` : '';
    const hostname = parsed.hostname;
    const baseDomain = configuredBaseDomain || process.env.BASE_DOMAIN;

    if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.localhost')) {
      return `${protocol}//${cleanSlug}.localhost${port}`;
    }
    if (baseDomain && !baseDomain.includes('localhost')) {
      return `${protocol}//${cleanSlug}.${baseDomain}${port}`;
    }
    const strippedHost = hostname.replace(/^(app\.|www\.)/, '');
    return `${protocol}//${cleanSlug}.${strippedHost}${port}`;
  } catch {
    return `http://${cleanSlug}.localhost:5173`;
  }
}
