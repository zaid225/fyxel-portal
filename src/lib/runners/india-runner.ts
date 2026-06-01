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
  return {
    valid: checksumOk && state !== undefined,
    input: gstin,
    state_code: stateCode,
    state: state ?? 'Unknown state code',
    pan,
    entity_number: entityNumber,
    checksum,
    expected_checksum: expectedChecksum,
    checksum_ok: checksumOk,
    reason: !state ? `State code ${stateCode} is not a known Indian state` : (!checksumOk ? `Checksum mismatch (expected ${expectedChecksum})` : null),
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
// Dispatch.
// ──────────────────────────────────────────────────────────────────────

type ToolHandler = (inputs: RunInputs) => RunOutputs | Promise<RunOutputs>;

const HANDLERS: Record<string, ToolHandler> = {
  'india.pan_validator': panValidator,
  'india.aadhaar_format_validator': aadhaarFormatValidator,
  'india.gst_validator': gstValidator,
  'india.ifsc_lookup': ifscLookup,
  'india.pin_code_lookup': pinCodeLookup,
};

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
