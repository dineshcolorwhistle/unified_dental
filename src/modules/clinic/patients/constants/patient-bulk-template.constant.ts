import { PatientStatus } from '@prisma/client';

export const PATIENT_BULK_TEMPLATE_SHEET = 'Patients';
export const PATIENT_BULK_INSTRUCTIONS_SHEET = 'Instructions';
export const MAX_BULK_PATIENT_ROWS = 2000;
export const MAX_BULK_FILE_BYTES = 10 * 1024 * 1024; // 10MB

export const DEFAULT_DIALING_CODE = '+52';
export const SUPPORTED_DIALING_CODES = ['+52', '+1', '+51', '+34', '+57', '+54', '+56', '+44'] as const;

export const SUPPORTED_GENDER_VALUES = [
  'MALE',
  'FEMALE',
  'OTHER',
  'PREFER_NOT_TO_SAY',
] as const;

export const SUPPORTED_STATUS_VALUES = [
  PatientStatus.ACTIVE,
  PatientStatus.INACTIVE,
] as const;

export const SUPPORTED_REFERRAL_SOURCES = [
  'GOOGLE',
  'SOCIAL_MEDIA',
  'FRIEND_FAMILY',
  'DOCTOR_REFERRAL',
  'WALK_IN',
  'WEBSITE',
  'OTHER',
] as const;

export interface PatientBulkColumnDef {
  key: string;
  header: string;
  width: number;
  required: boolean;
  isTextFormat?: boolean;
  isDateFormat?: boolean;
  allowedValues?: string;
  description: string;
  example: string;
}

/**
 * Immutable fixed column schema (Columns A–T).
 * Headers and column order MUST NOT be changed or localized.
 */
export const PATIENT_BULK_COLUMNS: readonly PatientBulkColumnDef[] = [
  {
    key: 'firstName',
    header: 'First Name *',
    width: 22,
    required: true,
    description: 'Patient given name (max 100 characters).',
    example: 'Maria',
  },
  {
    key: 'fatherLastName',
    header: 'Father Last Name',
    width: 22,
    required: false,
    description: "Patient paternal surname (max 100 characters).",
    example: 'Rodriguez',
  },
  {
    key: 'motherLastName',
    header: 'Mother Last Name',
    width: 22,
    required: false,
    description: "Patient maternal surname (max 100 characters).",
    example: 'Lopez',
  },
  {
    key: 'dateOfBirth',
    header: 'Date of Birth *',
    width: 20,
    required: true,
    isDateFormat: true,
    description: 'Select date from calendar or enter YYYY-MM-DD / DD/MM/YYYY (1900-01-01 to today).',
    example: '1992-05-14',
  },
  {
    key: 'gender',
    header: 'Gender',
    width: 20,
    required: false,
    allowedValues: SUPPORTED_GENDER_VALUES.join(', '),
    description: 'Optional gender selection.',
    example: 'FEMALE',
  },
  {
    key: 'phoneCountryCode',
    header: 'Phone Country Code',
    width: 20,
    required: false,
    isTextFormat: true,
    allowedValues: SUPPORTED_DIALING_CODES.join(', '),
    description: 'Dialing code only (defaults to +52 if blank).',
    example: '+52',
  },
  {
    key: 'phoneNumber',
    header: 'Phone Number *',
    width: 20,
    required: true,
    isTextFormat: true,
    description: 'Primary contact phone number (7–20 digits).',
    example: '5512345678',
  },
  {
    key: 'email',
    header: 'Email',
    width: 28,
    required: false,
    description: 'Optional valid email address.',
    example: 'maria.rodriguez@example.com',
  },
  {
    key: 'address',
    header: 'Address',
    width: 34,
    required: false,
    description: 'Street, exterior/interior number, neighborhood (max 500 characters).',
    example: 'Av. Reforma 123, Col. Juarez',
  },
  {
    key: 'height',
    header: 'Height (cm)',
    width: 14,
    required: false,
    description: 'Optional height in centimeters (> 0 and <= 300).',
    example: '165',
  },
  {
    key: 'weight',
    header: 'Weight (kg)',
    width: 14,
    required: false,
    description: 'Optional weight in kilograms (> 0 and <= 500).',
    example: '62',
  },
  {
    key: 'status',
    header: 'Status',
    width: 14,
    required: false,
    allowedValues: SUPPORTED_STATUS_VALUES.join(', '),
    description: 'Patient record status (defaults to ACTIVE if blank).',
    example: 'ACTIVE',
  },
  {
    key: 'emergencyContactName',
    header: 'Emergency Contact Name',
    width: 26,
    required: false,
    description: 'Guardian or emergency contact full name (max 150 characters).',
    example: 'Carlos Rodriguez',
  },
  {
    key: 'emergencyContactRelation',
    header: 'Emergency Contact Relation',
    width: 24,
    required: false,
    description: 'Relationship to patient (e.g. Parent, Spouse, Sibling).',
    example: 'Spouse',
  },
  {
    key: 'emergencyContactCountryCode',
    header: 'Emergency Contact Country Code',
    width: 28,
    required: false,
    isTextFormat: true,
    allowedValues: SUPPORTED_DIALING_CODES.join(', '),
    description: 'Emergency phone dialing code only (defaults to +52 if blank).',
    example: '+52',
  },
  {
    key: 'emergencyContactPhone',
    header: 'Emergency Contact Phone',
    width: 24,
    required: false,
    isTextFormat: true,
    description: 'Optional emergency phone number (7–20 digits if provided).',
    example: '5598765432',
  },
  {
    key: 'medications',
    header: 'Medications',
    width: 28,
    required: false,
    description: 'Current medications (max 1,000 characters).',
    example: 'None',
  },
  {
    key: 'allergies',
    header: 'Allergies',
    width: 28,
    required: false,
    description: 'Known allergies; triggers Medical Alert badge (max 1,000 characters).',
    example: 'Penicillin',
  },
  {
    key: 'referralSource',
    header: 'Referral Source',
    width: 22,
    required: false,
    allowedValues: SUPPORTED_REFERRAL_SOURCES.join(', '),
    description: 'How the patient heard about the clinic.',
    example: 'GOOGLE',
  },
  {
    key: 'notes',
    header: 'Notes',
    width: 34,
    required: false,
    description: 'Internal clinical reception notes (max 2,000 characters).',
    example: 'Prefers morning appointments',
  },
] as const;

export const FIXED_PATIENT_TEMPLATE_HEADERS: readonly string[] = PATIENT_BULK_COLUMNS.map(
  (col) => col.header,
);
