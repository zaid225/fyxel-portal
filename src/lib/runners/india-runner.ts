// India runner (RUNNER-india-runner — phase-5).
//
// Pure-JS validators for Indian government IDs. IFSC and PIN-code
// lookups are server-bound (need a maintained DB) and stay todo.
//
// Tools shipped:
//   1. india.pan_validator             — PAN format + entity-type heuristic
//   2. india.aadhaar_format_validator  — Verhoeff checksum verification
//   3. india.gst_validator             — GSTIN format + state code lookup

import { telemetry } from '@/lib/telemetry';
import type {
  RunFailure, RunOptions, RunResult, RunSuccess, RunnerModule, RunInputs, RunOutputs,
} from './types';

class ValidationError extends Error {
  constructor(message: string) { super(message); this.name = 'ValidationError'; }
}

function requireString(inputs: RunInputs, key: string): string {
  const v = inputs[key];
  if (typeof v !== 'string') throw new ValidationError(`Input '${key}' must be a string`);
  return v;
}

// ──────────────────────────────────────────────────────────────────────
// 1. PAN validator
// ──────────────────────────────────────────────────────────────────────
const PAN_REGEX = /^([A-Z]{3})([ABCFGHLJPT])([A-Z])(\d{4})([A-Z])$/;
const PAN_ENTITY: Record<string, string> = {
  A: 'Association of Persons (AOP)',
  B: 'Body of Individuals (BOI)',
  C: 'Company',
  F: 'Firm / Limited Liability Partnership',
  G: 'Government',
  H: 'HUF (Hindu Undivided Family)',
  L: 'Local Authority',
  J: 'Artificial Juridical Person',
  P: 'Individual / Person',
  T: 'Trust',
};
function panValidator(inputs: RunInputs): RunOutputs {
  const pan = requireString(inputs, 'pan').toUpperCase().trim();
  const m = pan.match(PAN_REGEX);
  if (!m) {
    return {
      valid: false,
      input: pan,
      reason: 'PAN must be 10 characters: 5 letters, 4 digits, 1 letter (e.g., ABCPK1234E). The 4th character indicates entity type.',
    };
  }
  const [, prefix, entityCode, surnameInitial, serial, check] = m;
  return {
    valid: true,
    input: pan,
    prefix,
    entity_type_code: entityCode,
    entity_type: PAN_ENTITY[entityCode!] ?? 'Unknown',
    surname_initial: surnameInitial,
    serial,
    check_char: check,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 2. Aadhaar format validator (Verhoeff checksum)
//
// Aadhaar is 12 digits with a Verhoeff checksum on the last digit.
// We validate format + checksum but do NOT do any network call.
// ──────────────────────────────────────────────────────────────────────
const VERHOEFF_D: number[][] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const VERHOEFF_P: number[][] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];
function verhoeffValidate(num: string): boolean {
  let c = 0;
  const reversed = num.split('').reverse();
  for (let i = 0; i < reversed.length; i++) {
    c = VERHOEFF_D[c]![VERHOEFF_P[i % 8]![Number(reversed[i])]!]!;
  }
  return c === 0;
}
function aadhaarFormatValidator(inputs: RunInputs): RunOutputs {
  const aadhaar = requireString(inputs, 'aadhaar').replace(/\s+/g, '');
  if (!/^\d{12}$/.test(aadhaar)) {
    return {
      valid: false,
      input: aadhaar,
      reason: 'Aadhaar must be exactly 12 digits (whitespace is allowed and stripped).',
    };
  }
  if (aadhaar.startsWith('0') || aadhaar.startsWith('1')) {
    return {
      valid: false,
      input: aadhaar,
      reason: 'Aadhaar numbers do not start with 0 or 1 by UIDAI policy.',
    };
  }
  const checksumOk = verhoeffValidate(aadhaar);
  return {
    valid: checksumOk,
    input: aadhaar,
    formatted: `${aadhaar.slice(0, 4)} ${aadhaar.slice(4, 8)} ${aadhaar.slice(8, 12)}`,
    checksum_ok: checksumOk,
    reason: checksumOk ? null : 'Verhoeff checksum failed — last digit does not match the rest.',
  };
}

// ──────────────────────────────────────────────────────────────────────
// 3. GSTIN validator
//
// 15 chars: SS PPPPPPPPPP E Z C
//   SS         — state code (01..38)
//   PPPPPPPPPP — PAN of the entity (10 chars)
//   E          — entity number (1..9, A..Z)
//   Z          — fixed letter Z
//   C          — checksum (mod-36 of preceding 14 chars via custom alphabet)
// ──────────────────────────────────────────────────────────────────────
const GSTIN_REGEX = /^(\d{2})([A-Z]{5}\d{4}[A-Z])(\d|[A-Z])(Z)([\dA-Z])$/;
const GSTIN_STATE: Record<string, string> = {
  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
  '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh',
  '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland',
  '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya',
  '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand', '21': 'Odisha',
  '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat', '25': 'Daman and Diu',
  '26': 'Dadra and Nagar Haveli', '27': 'Maharashtra', '28': 'Andhra Pradesh (Old)',
  '29': 'Karnataka', '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala',
  '33': 'Tamil Nadu', '34': 'Puducherry', '35': 'Andaman and Nicobar Islands',
  '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh',
};
const GSTIN_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function gstinChecksum(first14: string): string {
  let factor = 2;
  let sum = 0;
  const base = 36;
  for (let i = first14.length - 1; i >= 0; i--) {
    const idx = GSTIN_ALPHABET.indexOf(first14[i]!);
    if (idx === -1) return '?';
    let digit = idx * factor;
    digit = Math.floor(digit / base) + (digit % base);
    sum += digit;
    factor = factor === 2 ? 1 : 2;
  }
  const remainder = sum % base;
  const checkCode = (base - remainder) % base;
  return GSTIN_ALPHABET[checkCode]!;
}
function gstValidator(inputs: RunInputs): RunOutputs {
  const gstin = requireString(inputs, 'gstin').toUpperCase().trim();
  const m = gstin.match(GSTIN_REGEX);
  if (!m) {
    return {
      valid: false,
      input: gstin,
      reason: 'GSTIN must be 15 characters: 2-digit state code + 10-char PAN + entity number + Z + checksum.',
    };
  }
  const [, stateCode, pan, entityNumber, , checksum] = m;
  const expectedChecksum = gstinChecksum(gstin.slice(0, 14));
  const checksumOk = expectedChecksum === checksum;
  const state = GSTIN_STATE[stateCode!];
  // The chars 3–12 of a GSTIN are the holder's PAN; its 4th char is the PAN
  // entity-type code, which must be one of the recognized values. GSTIN_REGEX
  // only enforces "a letter" there, so validate PAN structure explicitly.
  const panEntityCode = pan!.charAt(3);
  const panEntity = PAN_ENTITY[panEntityCode];
  const panOk = panEntity !== undefined;
  return {
    valid: checksumOk && state !== undefined && panOk,
    input: gstin,
    state_code: stateCode,
    state: state ?? 'Unknown state code',
    pan,
    pan_entity_type: panEntity ?? 'Invalid PAN entity code',
    entity_number: entityNumber,
    checksum,
    expected_checksum: expectedChecksum,
    checksum_ok: checksumOk,
    reason: !state
      ? `State code ${stateCode} is not a known Indian state`
      : !panOk
        ? `Embedded PAN is malformed — '${panEntityCode}' is not a valid PAN entity-type character (position 4)`
        : (!checksumOk ? `Checksum mismatch (expected ${expectedChecksum})` : null),
  };
}

// ──────────────────────────────────────────────────────────────────────
// 4. IFSC Lookup — uses ifsc.razorpay.com (public, free, no auth, CORS-friendly).
// ──────────────────────────────────────────────────────────────────────
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
async function ifscLookup(inputs: RunInputs): Promise<RunOutputs> {
  const ifsc = requireString(inputs, 'ifsc').toUpperCase().trim();
  if (!IFSC_REGEX.test(ifsc)) {
    throw new ValidationError(`IFSC must be 4 letters + '0' + 6 alphanumeric (e.g., HDFC0001234). Got '${ifsc}'.`);
  }
  let res: Response;
  try { res = await fetch(`https://ifsc.razorpay.com/${ifsc}`); }
  catch (e) { throw new ValidationError(`IFSC lookup failed: ${e instanceof Error ? e.message : String(e)}`); }
  if (res.status === 404) throw new ValidationError(`No bank record for IFSC '${ifsc}' (may be inactive or invalid)`);
  if (!res.ok) throw new ValidationError(`IFSC lookup returned HTTP ${res.status}`);
  const data = (await res.json()) as Record<string, unknown>;
  return {
    ifsc,
    bank: typeof data.BANK === 'string' ? data.BANK : null,
    branch: typeof data.BRANCH === 'string' ? data.BRANCH : null,
    address: typeof data.ADDRESS === 'string' ? data.ADDRESS : null,
    city: typeof data.CITY === 'string' ? data.CITY : null,
    district: typeof data.DISTRICT === 'string' ? data.DISTRICT : null,
    state: typeof data.STATE === 'string' ? data.STATE : null,
    centre: typeof data.CENTRE === 'string' ? data.CENTRE : null,
    contact: typeof data.CONTACT === 'string' ? data.CONTACT : null,
    micr: typeof data.MICR === 'string' ? data.MICR : null,
    swift: typeof data.SWIFT === 'string' ? data.SWIFT : null,
    iso3166: typeof data.ISO3166 === 'string' ? data.ISO3166 : null,
    upi: data.UPI === true,
    neft: data.NEFT === true,
    imps: data.IMPS === true,
    rtgs: data.RTGS === true,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 5. PIN Code Lookup — uses api.postalpincode.in (public, no auth, CORS-friendly).
// ──────────────────────────────────────────────────────────────────────
const PIN_REGEX = /^[1-9]\d{5}$/;
interface PostOffice {
  Name?: string; Description?: string | null; BranchType?: string; DeliveryStatus?: string;
  Circle?: string; District?: string; Division?: string; Region?: string;
  Block?: string; State?: string; Country?: string; Pincode?: string;
}
async function pinCodeLookup(inputs: RunInputs): Promise<RunOutputs> {
  const pin = requireString(inputs, 'pin').trim();
  if (!PIN_REGEX.test(pin)) {
    throw new ValidationError(`PIN code must be 6 digits and not start with 0. Got '${pin}'.`);
  }
  let res: Response;
  try { res = await fetch(`https://api.postalpincode.in/pincode/${pin}`); }
  catch (e) { throw new ValidationError(`PIN lookup failed: ${e instanceof Error ? e.message : String(e)}`); }
  if (!res.ok) throw new ValidationError(`PIN lookup returned HTTP ${res.status}`);
  const data = (await res.json()) as Array<{ Message?: string; Status?: string; PostOffice?: PostOffice[] | null }>;
  if (!Array.isArray(data) || data.length === 0) throw new ValidationError(`Unexpected response shape`);
  const first = data[0]!;
  if (first.Status !== 'Success' || !Array.isArray(first.PostOffice) || first.PostOffice.length === 0) {
    throw new ValidationError(first.Message ?? `No post offices found for PIN ${pin}`);
  }
  const offices = first.PostOffice.map((po) => ({
    name: po.Name ?? null,
    branch_type: po.BranchType ?? null,
    delivery_status: po.DeliveryStatus ?? null,
    district: po.District ?? null,
    division: po.Division ?? null,
    region: po.Region ?? null,
    circle: po.Circle ?? null,
    state: po.State ?? null,
    country: po.Country ?? null,
    pincode: po.Pincode ?? null,
  }));
  return {
    pin,
    count: offices.length,
    state: offices[0]?.state ?? null,
    district: offices[0]?.district ?? null,
    offices,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 6. india.cin_validator — Corporate Identification Number (21 chars).
//    Format: U|L + 5-digit industry code + 2-letter state + 4-digit YYYY +
//    3-letter ownership + 6-digit registration. No checksum — structural only.
// ──────────────────────────────────────────────────────────────────────
const CIN_REGEX = /^([UL])(\d{5})([A-Z]{2})(\d{4})([A-Z]{3})(\d{6})$/;
const CIN_OWNERSHIP: Record<string, string> = {
  PLC: 'Public Limited Company', PTC: 'Private Limited Company',
  FTC: 'Foreign-Owned Subsidiary', GAP: 'General Association of Persons',
  GOI: 'Government of India', NPL: 'Not-for-Profit (Section 8)',
  SGC: 'State Government Company', ULL: 'Unlimited Liability',
  ULT: 'Unlimited Liability', OPC: 'One-Person Company',
};
function cinValidator(inputs: RunInputs): RunOutputs {
  const cin = requireString(inputs, 'cin').toUpperCase().trim().replace(/\s+/g, '');
  const m = cin.match(CIN_REGEX);
  if (!m) {
    return { valid: false, cin, reason: 'Format mismatch. Expected: U/L + 5-digit industry + 2-letter state + 4-digit year + 3-letter ownership + 6-digit registration (21 chars total).' };
  }
  const [, listing, industry, state, year, ownership, reg] = m;
  const yearN = Number(year);
  const ownershipName = CIN_OWNERSHIP[ownership!] ?? 'Unknown ownership type';
  return {
    valid: true,
    cin,
    listing: listing === 'U' ? 'Unlisted' : 'Listed',
    industry_code: industry,
    state_code: state,
    year_of_incorporation: yearN,
    ownership_code: ownership,
    ownership_name: ownershipName,
    registration_number: reg,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 7. india.tan_validator — Tax Deduction Account Number (10 chars).
//    Format: 4 letters + 5 digits + 1 letter. Structural validation only.
// ──────────────────────────────────────────────────────────────────────
const TAN_REGEX = /^([A-Z]{4})(\d{5})([A-Z])$/;
function tanValidator(inputs: RunInputs): RunOutputs {
  const tan = requireString(inputs, 'tan').toUpperCase().trim().replace(/\s+/g, '');
  const m = tan.match(TAN_REGEX);
  if (!m) {
    return { valid: false, tan, reason: 'Format mismatch. Expected: 4 letters + 5 digits + 1 letter (e.g. PUNE12345C).' };
  }
  return {
    valid: true,
    tan,
    city_code: m[1]!.slice(0, 3),
    first_letter_of_name: m[1]!.slice(3),
    serial: m[2],
    check_letter: m[3],
  };
}

// ──────────────────────────────────────────────────────────────────────
// 8. india.fssai_validator — FSSAI License Number (14 digits, structural).
//    Format: 14 numeric digits. First digit = license category (1 state, 2 central).
//    Digits 2-3 = year, 4-5 = state code, 6-7 = unit type, 8-14 = serial.
// ──────────────────────────────────────────────────────────────────────
const FSSAI_REGEX = /^(\d)(\d{2})(\d{2})(\d{2})(\d{7})$/;
function fssaiValidator(inputs: RunInputs): RunOutputs {
  const raw = requireString(inputs, 'fssai').trim().replace(/\s+/g, '');
  if (raw.length !== 14 || !/^\d+$/.test(raw)) {
    return { valid: false, fssai: raw, reason: 'FSSAI license must be exactly 14 digits.' };
  }
  const m = raw.match(FSSAI_REGEX)!;
  const [, cat, year, state, unit, serial] = m;
  const yearN = 2000 + Number(year);
  return {
    valid: true,
    fssai: raw,
    license_category: cat === '1' ? 'State License' : cat === '2' ? 'Central License' : `Category ${cat}`,
    issue_year: yearN,
    state_code: state,
    unit_type_code: unit,
    serial,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 9. india.phone_formatter — Indian phone number formatter.
//    Accepts 10-digit mobile, with/without +91 / 0 prefix, with spaces/dashes.
//    Returns canonical formats: +91 98765 43210 / +91-9876543210 / 09876543210.
// ──────────────────────────────────────────────────────────────────────
function phoneFormatter(inputs: RunInputs): RunOutputs {
  const raw = requireString(inputs, 'phone').replace(/[\s\-()]/g, '');
  // Strip leading +91, 91, or 0
  let normalized = raw;
  if (normalized.startsWith('+91')) normalized = normalized.slice(3);
  else if (normalized.startsWith('91') && normalized.length === 12) normalized = normalized.slice(2);
  else if (normalized.startsWith('0') && normalized.length === 11) normalized = normalized.slice(1);

  if (!/^[6-9]\d{9}$/.test(normalized)) {
    return {
      valid: false,
      input: raw,
      reason: 'Invalid Indian mobile number. Must be 10 digits starting with 6/7/8/9 (with optional +91/91/0 prefix).',
    };
  }
  const tenDigits = normalized;
  return {
    valid: true,
    input: raw,
    digits: tenDigits,
    international: `+91 ${tenDigits.slice(0, 5)} ${tenDigits.slice(5)}`,
    international_compact: `+91${tenDigits}`,
    international_dashed: `+91-${tenDigits}`,
    domestic: `0${tenDigits}`,
    e164: `+91${tenDigits}`,
    operator_circle: classifyCircle(tenDigits),
  };
}

// Coarse operator/circle heuristic based on first digit. Real TRAI lookup
// requires a maintained MNP database (server-bound); this is just a hint.
function classifyCircle(num: string): string {
  const first = num[0];
  if (first === '9') return 'Pan-India / Mixed';
  if (first === '8') return 'Pan-India / Mixed';
  if (first === '7') return 'Pan-India / Mixed';
  return 'Jio (post-2016)';
}

// ──────────────────────────────────────────────────────────────────────
// 10. india.inr_formatter — Indian numbering system (Lakh / Crore).
//     Converts a number to the Indian comma-separated format.
//     Examples: 100000 → 1,00,000 (1 Lakh); 10000000 → 1,00,00,000 (1 Crore).
// ──────────────────────────────────────────────────────────────────────
function inrFormatter(inputs: RunInputs): RunOutputs {
  const raw = inputs.amount;
  let amount: number;
  if (typeof raw === 'number') amount = raw;
  else if (typeof raw === 'string' && raw.trim() !== '') {
    const cleaned = raw.replace(/[,₹\s]/g, '');
    amount = Number(cleaned);
    if (!Number.isFinite(amount)) throw new ValidationError(`Invalid amount: ${raw}`);
  } else throw new ValidationError(`Input 'amount' is required`);

  const isNegative = amount < 0;
  // Round to 2 decimals FIRST so a .99x carry propagates into the rupee part
  // (999.995 → 1,000.00, not "999.00" with the carried rupee silently dropped).
  const rounded = Math.round(Math.abs(amount) * 100) / 100;
  const intPart = Math.floor(rounded);
  const decCents = Math.round((rounded - intPart) * 100);

  // Indian grouping: last 3 digits then groups of 2.
  const intStr = String(intPart);
  let formatted: string;
  if (intStr.length <= 3) {
    formatted = intStr;
  } else {
    const last3 = intStr.slice(-3);
    const rest = intStr.slice(0, -3);
    const restGrouped = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    formatted = `${restGrouped},${last3}`;
  }
  // Append decimal if non-zero
  if (decCents > 0) {
    formatted += '.' + String(decCents).padStart(2, '0');
  }
  const sign = isNegative ? '-' : '';

  // Lakh/Crore word form
  let words = '';
  if (rounded >= 10_000_000) words = `${(rounded / 10_000_000).toFixed(2).replace(/\.?0+$/, '')} Crore`;
  else if (rounded >= 100_000) words = `${(rounded / 100_000).toFixed(2).replace(/\.?0+$/, '')} Lakh`;
  else if (rounded >= 1000) words = `${(rounded / 1000).toFixed(2).replace(/\.?0+$/, '')} Thousand`;
  else words = String(intPart);

  return {
    amount,
    inr_formatted: `${sign}₹${formatted}`,
    plain: `${sign}${formatted}`,
    lakh_crore_words: words,
    is_negative: isNegative,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 11. india.emi_calculator — EMI (Equated Monthly Installment) calculator.
//     Inputs: principal (₹), annual_rate (%), tenure_months.
//     EMI = P × r × (1+r)^n / ((1+r)^n - 1), where r = annual_rate / 12 / 100.
// ──────────────────────────────────────────────────────────────────────
function emiCalculator(inputs: RunInputs): RunOutputs {
  const principal = Number(inputs.principal);
  const annualRate = Number(inputs.annual_rate);
  const tenureMonths = Math.round(Number(inputs.tenure_months));
  if (!Number.isFinite(principal) || principal <= 0) throw new ValidationError(`principal must be a positive number`);
  if (!Number.isFinite(annualRate) || annualRate < 0) throw new ValidationError(`annual_rate must be 0 or positive`);
  if (!Number.isFinite(tenureMonths) || tenureMonths <= 0) throw new ValidationError(`tenure_months must be a positive integer`);

  let emi: number;
  if (annualRate === 0) {
    emi = principal / tenureMonths;
  } else {
    const r = annualRate / 12 / 100;
    const pow = Math.pow(1 + r, tenureMonths);
    emi = (principal * r * pow) / (pow - 1);
  }
  const total = emi * tenureMonths;
  const interest = total - principal;
  return {
    principal,
    annual_rate: annualRate,
    tenure_months: tenureMonths,
    emi: Math.round(emi * 100) / 100,
    total_payment: Math.round(total * 100) / 100,
    total_interest: Math.round(interest * 100) / 100,
    interest_pct_of_total: total > 0 ? Math.round((interest / total) * 10000) / 100 : 0,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 12. india.gst_calculator — GST calculator (inclusive/exclusive).
//     Inputs: amount (₹), rate (%), mode ('inclusive'|'exclusive').
// ──────────────────────────────────────────────────────────────────────
function gstCalculator(inputs: RunInputs): RunOutputs {
  const amount = Number(inputs.amount);
  const rate = Number(inputs.rate);
  const mode = (typeof inputs.mode === 'string' ? inputs.mode : 'exclusive').toLowerCase();
  if (!Number.isFinite(amount) || amount < 0) throw new ValidationError(`amount must be 0 or positive`);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) throw new ValidationError(`rate must be between 0 and 100`);

  let netAmount: number;
  let gstAmount: number;
  let grossAmount: number;
  if (mode === 'inclusive') {
    grossAmount = amount;
    netAmount = (amount * 100) / (100 + rate);
    gstAmount = grossAmount - netAmount;
  } else {
    netAmount = amount;
    gstAmount = (amount * rate) / 100;
    grossAmount = amount + gstAmount;
  }
  // CGST + SGST split (intra-state) or single IGST (inter-state).
  const halfGst = gstAmount / 2;
  return {
    mode,
    rate,
    net_amount: Math.round(netAmount * 100) / 100,
    gst_amount: Math.round(gstAmount * 100) / 100,
    gross_amount: Math.round(grossAmount * 100) / 100,
    cgst: Math.round(halfGst * 100) / 100,
    sgst: Math.round(halfGst * 100) / 100,
    igst: Math.round(gstAmount * 100) / 100,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 13. india.number_to_words — Convert a number to Indian English words.
//     Uses Lakh/Crore system. Handles up to 99,99,99,999 (~99 Crore).
// ──────────────────────────────────────────────────────────────────────
const NTW_ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const NTW_TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigit(n: number): string {
  if (n < 20) return NTW_ONES[n]!;
  const t = Math.floor(n / 10);
  const r = n % 10;
  return r === 0 ? NTW_TENS[t]! : `${NTW_TENS[t]} ${NTW_ONES[r]}`;
}

function threeDigit(n: number): string {
  if (n < 100) return twoDigit(n);
  const h = Math.floor(n / 100);
  const r = n % 100;
  return r === 0 ? `${NTW_ONES[h]} Hundred` : `${NTW_ONES[h]} Hundred ${twoDigit(r)}`;
}

function numberToWordsImpl(n: number): string {
  if (n === 0) return 'Zero';
  if (n < 0) return `Negative ${numberToWordsImpl(-n)}`;
  if (n > 9_99_99_99_999) return 'Number too large (max 99,99,99,99,999)';
  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1000);
  const remainder = n % 1000;
  const parts: string[] = [];
  if (crore > 0) parts.push(`${threeDigit(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigit(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigit(thousand)} Thousand`);
  if (remainder > 0) parts.push(threeDigit(remainder));
  return parts.join(' ');
}

// ──────────────────────────────────────────────────────────────────────
// 14. india.income_tax_estimator — FY 2025-26 income tax estimator.
//     Supports the New Regime (default per Section 115BAC, post-Budget 2025)
//     and the Old Regime (with the 80C / 80D / HRA deduction stack).
//     Surcharge thresholds + 4% Health & Education Cess applied on top.
//
//     Slabs are encoded inline because they are public law. The actual
//     legislative source is the Finance Act 2025 + CBDT notifications.
//     If FY 2026-27 changes them, update SLABS_FY25_26.
// ──────────────────────────────────────────────────────────────────────

interface Slab { upTo: number; rate: number }
// New Regime — Budget 2025 (effective AY 2026-27 / FY 2025-26).
// Rebate u/s 87A: zero tax up to ₹12,00,000 taxable income (raised in Budget 2025).
// Budget 2025 New Regime slabs: 0-4L nil, 4-8L 5%, 8-12L 10%, 12-16L 15%,
// 16-20L 20%, 20-24L 25%, >24L 30%. (The old code used the stale FY2023-24
// 3/6/9/12/15L brackets with no 25% band → ~50% overstatement above ₹12L.)
const SLABS_FY25_26_NEW: Slab[] = [
  { upTo: 400_000, rate: 0 },
  { upTo: 800_000, rate: 0.05 },
  { upTo: 1_200_000, rate: 0.10 },
  { upTo: 1_600_000, rate: 0.15 },
  { upTo: 2_000_000, rate: 0.20 },
  { upTo: 2_400_000, rate: 0.25 },
  { upTo: Infinity, rate: 0.30 },
];

// Old Regime — unchanged through FY 2025-26.
// Rebate u/s 87A: zero tax up to ₹5,00,000 taxable income.
const SLABS_FY25_26_OLD: Slab[] = [
  { upTo: 250_000, rate: 0 },
  { upTo: 500_000, rate: 0.05 },
  { upTo: 1_000_000, rate: 0.20 },
  { upTo: Infinity, rate: 0.30 },
];

function applySlabs(taxable: number, slabs: Slab[]): { tax: number; breakdown: Array<{ from: number; to: number; rate: number; tax: number }> } {
  let tax = 0;
  let prev = 0;
  const breakdown: Array<{ from: number; to: number; rate: number; tax: number }> = [];
  for (const slab of slabs) {
    if (taxable <= prev) break;
    const slabTop = Math.min(taxable, slab.upTo);
    const slabAmount = slabTop - prev;
    const slabTax = slabAmount * slab.rate;
    if (slabAmount > 0) breakdown.push({ from: prev, to: slabTop, rate: slab.rate, tax: slabTax });
    tax += slabTax;
    prev = slab.upTo;
    if (taxable <= slab.upTo) break;
  }
  return { tax, breakdown };
}

// Surcharge per Finance Act 2025 (capped at 25% under new regime).
function surchargeRate(taxableIncome: number, regime: 'new' | 'old'): number {
  if (taxableIncome <= 5_000_000) return 0;
  if (taxableIncome <= 10_000_000) return 0.10;
  if (taxableIncome <= 20_000_000) return 0.15;
  if (regime === 'new') {
    // New regime caps surcharge at 25% (Section 115BAC(1A) proviso).
    return taxableIncome <= 50_000_000 ? 0.25 : 0.25;
  }
  return taxableIncome <= 50_000_000 ? 0.25 : 0.37;
}

function incomeTaxEstimator(inputs: RunInputs): RunOutputs {
  const grossIncome = Number(inputs.gross_income);
  const regime = (typeof inputs.regime === 'string' ? inputs.regime : 'new').toLowerCase() as 'new' | 'old';
  const deductions80c = Math.min(150_000, Math.max(0, Number(inputs.deductions_80c) || 0));
  const deductions80d = Math.min(75_000, Math.max(0, Number(inputs.deductions_80d) || 0));
  const hraExempt = Math.max(0, Number(inputs.hra_exempt) || 0);
  const otherDeductions = Math.max(0, Number(inputs.other_deductions) || 0);

  if (!Number.isFinite(grossIncome) || grossIncome < 0) {
    throw new ValidationError(`gross_income must be 0 or positive`);
  }

  // Standard deduction:
  //   - New regime: ₹75,000 (Budget 2024 onwards).
  //   - Old regime: ₹50,000.
  const standardDeduction = regime === 'new' ? 75_000 : 50_000;

  let taxableIncome: number;
  let totalDeductions: number;
  if (regime === 'new') {
    // New regime ignores 80C/80D/HRA — only standard deduction applies.
    totalDeductions = standardDeduction;
    taxableIncome = Math.max(0, grossIncome - standardDeduction);
  } else {
    totalDeductions = standardDeduction + deductions80c + deductions80d + hraExempt + otherDeductions;
    taxableIncome = Math.max(0, grossIncome - totalDeductions);
  }

  const slabs = regime === 'new' ? SLABS_FY25_26_NEW : SLABS_FY25_26_OLD;
  const { tax: slabTax, breakdown } = applySlabs(taxableIncome, slabs);

  // Rebate u/s 87A
  let rebate = 0;
  if (regime === 'new' && taxableIncome <= 1_200_000) rebate = slabTax;
  else if (regime === 'old' && taxableIncome <= 500_000) rebate = slabTax;

  const taxAfterRebate = Math.max(0, slabTax - rebate);
  const surchRate = surchargeRate(taxableIncome, regime);
  const surcharge = taxAfterRebate * surchRate;
  const cessBase = taxAfterRebate + surcharge;
  const cess = cessBase * 0.04; // 4% Health & Education Cess
  const totalTax = cessBase + cess;

  const inHandMonthly = (grossIncome - totalTax) / 12;
  const effectiveRate = grossIncome > 0 ? (totalTax / grossIncome) * 100 : 0;

  return {
    regime,
    gross_income: grossIncome,
    standard_deduction: standardDeduction,
    total_deductions: totalDeductions,
    taxable_income: Math.round(taxableIncome),
    slab_tax: Math.round(slabTax),
    rebate_87a: Math.round(rebate),
    tax_after_rebate: Math.round(taxAfterRebate),
    surcharge_rate_pct: Math.round(surchRate * 100),
    surcharge: Math.round(surcharge),
    health_education_cess: Math.round(cess),
    total_tax: Math.round(totalTax),
    in_hand_annual: Math.round(grossIncome - totalTax),
    in_hand_monthly: Math.round(inHandMonthly),
    effective_tax_rate_pct: Math.round(effectiveRate * 100) / 100,
    slab_breakdown: breakdown.map((b) => ({
      from: b.from, to: b.to, rate_pct: Math.round(b.rate * 100), tax: Math.round(b.tax),
    })),
    fy: 'FY 2025-26 (AY 2026-27)',
  };
}

function numberToWords(inputs: RunInputs): RunOutputs {
  const raw = inputs.amount;
  let amount: number;
  if (typeof raw === 'number') amount = raw;
  else if (typeof raw === 'string' && raw.trim() !== '') {
    const cleaned = raw.replace(/[,₹\s]/g, '');
    amount = Number(cleaned);
    if (!Number.isFinite(amount)) throw new ValidationError(`Invalid amount: ${raw}`);
  } else throw new ValidationError(`Input 'amount' is required`);

  const intPartRaw = Math.trunc(amount);
  let paise = Math.round((Math.abs(amount) - Math.abs(intPartRaw)) * 100);
  let intPart = intPartRaw;
  if (paise >= 100) {
    // Rounding carried a full rupee (e.g. 999.999 → 1000.00). Propagate it —
    // otherwise twoDigit(100) is undefined and printed the literal "undefined Paise".
    intPart = intPartRaw + (intPartRaw < 0 ? -1 : 1);
    paise = 0;
  }
  let words = numberToWordsImpl(intPart);
  // Single paise clause (the old code appended paise twice for non-integers).
  if (paise > 0) words += ` Rupees and ${twoDigit(paise)} Paise only`;
  else words += ' Rupees only';
  return {
    amount,
    words: words.trim(),
    integer_part: intPart,
    paise_part: paise,
  };
}

// ──────────────────────────────────────────────────────────────────────
// Dispatch.
// ──────────────────────────────────────────────────────────────────────

type ToolHandler = (inputs: RunInputs) => RunOutputs | Promise<RunOutputs>;

const HANDLERS: Record<string, ToolHandler> = {
  'india.pan_validator': panValidator,
  'india.aadhaar_format_validator': aadhaarFormatValidator,
  'india.gst_validator': gstValidator,
  'india.ifsc_lookup': ifscLookup,
  'india.pin_code_lookup': pinCodeLookup,
  'india.cin_validator': cinValidator,
  'india.tan_validator': tanValidator,
  'india.fssai_validator': fssaiValidator,
  'india.phone_formatter': phoneFormatter,
  'india.inr_formatter': inrFormatter,
  'india.emi_calculator': emiCalculator,
  'india.gst_calculator': gstCalculator,
  'india.number_to_words': numberToWords,
  'india.income_tax_estimator': incomeTaxEstimator,
  'india.vehicle_reg_parser': vehicleRegParser,
  'india.upi_id_validator': upiIdValidator,
};

// ──────────────────────────────────────────────────────────────────────
// 16. india.upi_id_validator — UPI Virtual Payment Address validator.
//     Format: handle@psp (e.g. user@oksbi, 9876543210@paytm).
// ──────────────────────────────────────────────────────────────────────
const UPI_PSPS: Record<string, string> = {
  oksbi: 'State Bank of India',
  okhdfcbank: 'HDFC Bank',
  okicici: 'ICICI Bank',
  okaxis: 'Axis Bank',
  ybl: 'PhonePe (Yes Bank)',
  ibl: 'PhonePe (ICICI Bank)',
  axl: 'PhonePe (Axis Bank)',
  paytm: 'Paytm',
  apl: 'Amazon Pay',
  upi: 'BHIM UPI',
  jupiteraxis: 'Jupiter Money',
  fbl: 'Federal Bank',
  freecharge: 'Freecharge',
  hdfcbank: 'HDFC Bank',
  icici: 'ICICI Bank',
  sbi: 'State Bank of India',
  kotak: 'Kotak Mahindra Bank',
  pnb: 'Punjab National Bank',
  airtel: 'Airtel Payments Bank',
  cred: 'CRED',
  cnrb: 'Canara Bank',
  uboi: 'Union Bank of India',
  rbl: 'RBL Bank',
};
function upiIdValidator(inputs: RunInputs): RunOutputs {
  const raw = requireString(inputs, 'upi_id').trim().toLowerCase();
  // Basic format: ^[a-z0-9.\-_]{2,256}@[a-z]{2,64}$
  const m = raw.match(/^([a-z0-9.\-_]{2,256})@([a-z][a-z0-9]{1,63})$/);
  if (!m) {
    return { valid: false, upi_id: raw, reason: 'Invalid UPI ID. Format: handle@psp (e.g. user@oksbi, 9876543210@paytm). Handle: 2-256 chars [a-z0-9._-]. PSP: 2-64 letters/digits.' };
  }
  const [, handle, psp] = m;
  const psName = UPI_PSPS[psp!] ?? 'Unknown PSP';
  const isPhoneHandle = /^[6-9]\d{9}$/.test(handle!);
  return {
    valid: true,
    upi_id: raw,
    handle,
    psp,
    psp_name: psName,
    handle_type: isPhoneHandle ? 'Mobile number' : 'Custom handle',
    is_known_psp: psp! in UPI_PSPS,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 15. india.vehicle_reg_parser — parse Indian vehicle registration plates.
//     Format: AA-NN-AA-NNNN (state + district + series + number).
//     Plus BH-series and EV-special prefixes per MORTH 2021+.
// ──────────────────────────────────────────────────────────────────────
const RTO_STATES: Record<string, string> = {
  AN: 'Andaman & Nicobar Islands', AP: 'Andhra Pradesh', AR: 'Arunachal Pradesh',
  AS: 'Assam', BR: 'Bihar', CG: 'Chhattisgarh', CH: 'Chandigarh', DD: 'Daman & Diu',
  DL: 'Delhi', DN: 'Dadra & Nagar Haveli', GA: 'Goa', GJ: 'Gujarat', HP: 'Himachal Pradesh',
  HR: 'Haryana', JH: 'Jharkhand', JK: 'Jammu & Kashmir', KA: 'Karnataka', KL: 'Kerala',
  LA: 'Ladakh', LD: 'Lakshadweep', MH: 'Maharashtra', ML: 'Meghalaya', MN: 'Manipur',
  MP: 'Madhya Pradesh', MZ: 'Mizoram', NL: 'Nagaland', OD: 'Odisha', OR: 'Odisha (old)',
  PB: 'Punjab', PY: 'Puducherry', RJ: 'Rajasthan', SK: 'Sikkim', TN: 'Tamil Nadu',
  TR: 'Tripura', TS: 'Telangana', UA: 'Uttarakhand', UK: 'Uttarakhand', UP: 'Uttar Pradesh',
  WB: 'West Bengal', BH: 'Bharat (BH-series)',
};
function vehicleRegParser(inputs: RunInputs): RunOutputs {
  const raw = requireString(inputs, 'plate').toUpperCase().trim().replace(/[\s-]/g, '');
  // Standard AA-NN-AA-NNNN: 2 letters + 1-2 digits + 1-3 letters + 4 digits
  const standard = raw.match(/^([A-Z]{2})(\d{1,2})([A-Z]{1,3})(\d{4})$/);
  // BH-series: NN-BH-NNNN-AA (year + BH + 4-digit serial + 2-letter check)
  const bh = raw.match(/^(\d{2})BH(\d{4})([A-Z]{1,2})$/);
  if (bh) {
    const [, year, serial, check] = bh;
    return {
      valid: true,
      plate: raw,
      format: 'BH-series',
      registration_year: 2000 + Number(year),
      serial,
      check_letters: check,
      state_name: 'Bharat (BH-series — pan-India)',
      vehicle_category_hint: 'Defense/Govt/IT employee mobility plate',
    };
  }
  if (!standard) {
    return {
      valid: false,
      plate: raw,
      reason: 'Plate format not recognized. Standard: AA-NN-AA(A)-NNNN. BH-series: NN-BH-NNNN-AA.',
    };
  }
  const [, state, district, series, number] = standard;
  // A structurally-plausible plate with a state code that isn't a real RTO
  // prefix (e.g. "ZZ01AB1234") is NOT a valid registration — gate `valid` on
  // the lookup (mirrors gstValidator's state check) instead of reporting a
  // contradictory valid:true + "Unknown state".
  const stateName = RTO_STATES[state!];
  return {
    valid: stateName !== undefined,
    plate: raw,
    format: 'standard',
    state_code: state,
    state_name: stateName ?? 'Unknown state code',
    district_code: district,
    series,
    serial_number: number,
    formatted: `${state} ${district} ${series} ${number}`,
    ...(stateName === undefined
      ? { reason: `'${state}' is not a recognized Indian state/UT RTO code` }
      : {}),
  };
}

export const INDIA_RUNNER_TOOL_IDS: readonly string[] = Object.freeze(Object.keys(HANDLERS));

function utf8ByteLength(value: unknown): number {
  try { return new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value ?? null)).length; }
  catch { return 0; }
}
function makeRunId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const RUNNER_KEY = 'india-runner';

export async function run(opts: RunOptions): Promise<RunResult> {
  const start = performance.now();
  const runId = opts.runId ?? makeRunId();
  const toolId = opts.toolId;
  const toolSlug = opts.toolSlug ?? '';
  const userId = opts.userId ?? null;
  const isAnonymous = opts.isAnonymous ?? userId === null;
  const inputByteSize = utf8ByteLength(opts.inputs);

  telemetry.toolRunStarted({ runId, toolId, toolSlug, userId, isAnonymous, inputByteSize, runnerKey: RUNNER_KEY });

  const handler = HANDLERS[toolId];
  if (!handler) {
    const result: RunFailure = {
      ok: false, errorCode: 'UNKNOWN_TOOL',
      errorMessage: `india-runner does not handle tool '${toolId}'`,
      durationMs: performance.now() - start,
    };
    telemetry.toolRunFailed({ runId, toolId, toolSlug, userId, isAnonymous, durationMs: result.durationMs, errorCode: result.errorCode, errorMessage: result.errorMessage });
    return result;
  }
  try {
    const outputs = await handler(opts.inputs);
    const durationMs = performance.now() - start;
    const outputByteSize = utf8ByteLength(outputs);
    const result: RunSuccess = { ok: true, outputs, durationMs, outputByteSize };
    telemetry.toolRunCompleted({ runId, toolId, toolSlug, userId, isAnonymous, durationMs, outputByteSize, outputStorageStrategy: 'inline' });
    return result;
  } catch (err) {
    const durationMs = performance.now() - start;
    const errorCode = err instanceof ValidationError ? 'VALIDATION_FAILED' : 'HANDLER_THREW';
    const errorMessage = err instanceof Error ? `${err.name}: ${err.message}` : 'Unknown handler error';
    const result: RunFailure = { ok: false, errorCode, errorMessage, durationMs };
    telemetry.toolRunFailed({ runId, toolId, toolSlug, userId, isAnonymous, durationMs, errorCode, errorMessage });
    return result;
  }
}

export const indiaRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['india']),
  run,
};

export default indiaRunner;
