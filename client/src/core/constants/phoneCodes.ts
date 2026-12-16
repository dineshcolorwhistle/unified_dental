export interface CountryDialingCodeOption {
  value: string;
  label: string;
}

/**
 * Shared E.164 dialing code list.
 * Rule 6: Mexico (+52) is pre-selected as the default and options display
 * ONLY the dialing code string (no country names).
 */
export const DEFAULT_COUNTRY_DIALING_CODE = '+52';

export const COUNTRY_DIALING_CODES: CountryDialingCodeOption[] = [
  { value: '+52', label: '+52' },
  { value: '+1', label: '+1' },
  { value: '+51', label: '+51' },
  { value: '+57', label: '+57' },
  { value: '+54', label: '+54' },
  { value: '+56', label: '+56' },
  { value: '+55', label: '+55' },
  { value: '+34', label: '+34' },
  { value: '+44', label: '+44' },
  { value: '+91', label: '+91' },
  { value: '+49', label: '+49' },
  { value: '+33', label: '+33' },
  { value: '+39', label: '+39' },
  { value: '+61', label: '+61' },
  { value: '+81', label: '+81' },
  { value: '+82', label: '+82' },
  { value: '+86', label: '+86' },
  { value: '+502', label: '+502' },
  { value: '+503', label: '+503' },
  { value: '+504', label: '+504' },
  { value: '+505', label: '+505' },
  { value: '+506', label: '+506' },
  { value: '+507', label: '+507' },
  { value: '+591', label: '+591' },
  { value: '+593', label: '+593' },
  { value: '+595', label: '+595' },
  { value: '+598', label: '+598' },
  { value: '+58', label: '+58' },
  { value: '+971', label: '+971' },
];
