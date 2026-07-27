// Math runner (RUNNER-math-runner — phase-5).
//
// Dispatches the 16 pure-math tools under inventory category `math`.
// Every handler is dependency-free (no library imports beyond the runner
// types + telemetry) and synchronous — math is pure JS.
//
// Tools shipped:
//   1.  math.length_converter            — m/cm/mm/km/in/ft/yd/mi/nm/μm
//   2.  math.weight_converter            — g/kg/mg/lb/oz/t/st
//   3.  math.temperature_converter       — C/F/K/R
//   4.  math.volume_converter            — L/mL/m³/gal-us/gal-uk/pt/qt/cup/floz/tbsp/tsp
//   5.  math.area_converter              — m²/cm²/mm²/km²/in²/ft²/yd²/ac/ha
//   6.  math.speed_converter             — m/s, km/h, mph, knot, ft/s
//   7.  math.data_size_converter         — B/KB/MB/GB/TB/PB (decimal + binary)
//   8.  math.number_base_converter       — binary/octal/decimal/hex
//   9.  math.percentage_calculator       — three classic forms (X% of Y, X is what % of Y, % change)
//   10. math.roman_numeral_converter     — int↔roman (1..3999)
//   11. math.scientific_notation         — number ↔ scientific notation
//   12. math.tip_calculator              — bill + tip% + people → split
//   13. math.bmi_calculator              — weight + height → BMI + category
//   14. math.compound_interest_calculator — principal + rate + time + freq
//   15. math.loan_calculator             — amortization (monthly payment + total interest)
//   16. math.discount_calculator         — original + discount% → final + savings

import { telemetry } from '@/lib/telemetry';
import type {
  RunFailure,
  RunOptions,
  RunResult,
  RunSuccess,
  RunnerModule,
  RunInputs,
  RunOutputs,
} from './types';

class ValidationError extends Error {
  constructor(message: string) { super(message); this.name = 'ValidationError'; }
}

function asNumber(v: unknown, dflt: number): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return dflt;
}
function requireNumber(inputs: RunInputs, key: string): number {
  const v = inputs[key];
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  throw new ValidationError(`Input '${key}' must be a finite number`);
}
function asString(v: unknown, dflt: string): string {
  return typeof v === 'string' ? v : dflt;
}
function requireString(inputs: RunInputs, key: string): string {
  const v = inputs[key];
  if (typeof v !== 'string' || v.length === 0) {
    throw new ValidationError(`Input '${key}' must be a non-empty string`);
  }
  return v;
}
function round(n: number, places: number): number {
  if (!Number.isFinite(n)) return n;
  const m = 10 ** places;
  return Math.round(n * m) / m;
}

// ───────────────────────────────────────────────────────────────────────
// 1. length_converter — base unit: metre.
// ───────────────────────────────────────────────────────────────────────
const LENGTH_TO_M: Record<string, number> = {
  m: 1, cm: 0.01, mm: 0.001, km: 1000,
  in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344,
  nm: 1e-9, um: 1e-6,
};
function lengthConverter(inputs: RunInputs): RunOutputs {
  const value = requireNumber(inputs, 'value');
  const from = asString(inputs.from, 'm').toLowerCase();
  const to = asString(inputs.to, 'cm').toLowerCase();
  if (!(from in LENGTH_TO_M)) throw new ValidationError(`Unknown 'from' unit '${from}'`);
  if (!(to in LENGTH_TO_M)) throw new ValidationError(`Unknown 'to' unit '${to}'`);
  const meters = value * LENGTH_TO_M[from]!;
  const out = meters / LENGTH_TO_M[to]!;
  return { value: round(out, 8), from, to, input: value };
}

// ───────────────────────────────────────────────────────────────────────
// 2. weight_converter — base unit: gram.
// ───────────────────────────────────────────────────────────────────────
const WEIGHT_TO_G: Record<string, number> = {
  g: 1, kg: 1000, mg: 0.001, t: 1e6,
  lb: 453.59237, oz: 28.349523125, st: 6350.29318,
};
function weightConverter(inputs: RunInputs): RunOutputs {
  const value = requireNumber(inputs, 'value');
  const from = asString(inputs.from, 'kg').toLowerCase();
  const to = asString(inputs.to, 'lb').toLowerCase();
  if (!(from in WEIGHT_TO_G)) throw new ValidationError(`Unknown 'from' unit '${from}'`);
  if (!(to in WEIGHT_TO_G)) throw new ValidationError(`Unknown 'to' unit '${to}'`);
  const grams = value * WEIGHT_TO_G[from]!;
  const out = grams / WEIGHT_TO_G[to]!;
  return { value: round(out, 8), from, to, input: value };
}

// ───────────────────────────────────────────────────────────────────────
// 3. temperature_converter — non-linear; case-out per unit pair.
// ───────────────────────────────────────────────────────────────────────
function toCelsius(v: number, unit: string): number {
  switch (unit) {
    case 'c': return v;
    case 'f': return (v - 32) * 5 / 9;
    case 'k': return v - 273.15;
    case 'r': return (v - 491.67) * 5 / 9;
    default: throw new ValidationError(`Unknown temp unit '${unit}'`);
  }
}
function fromCelsius(c: number, unit: string): number {
  switch (unit) {
    case 'c': return c;
    case 'f': return c * 9 / 5 + 32;
    case 'k': return c + 273.15;
    case 'r': return (c + 273.15) * 9 / 5;
    default: throw new ValidationError(`Unknown temp unit '${unit}'`);
  }
}
function temperatureConverter(inputs: RunInputs): RunOutputs {
  const value = requireNumber(inputs, 'value');
  const from = asString(inputs.from, 'c').toLowerCase();
  const to = asString(inputs.to, 'f').toLowerCase();
  const c = toCelsius(value, from);
  const out = fromCelsius(c, to);
  return { value: round(out, 4), from, to, input: value };
}

// ───────────────────────────────────────────────────────────────────────
// 4. volume_converter — base unit: litre.
// ───────────────────────────────────────────────────────────────────────
const VOLUME_TO_L: Record<string, number> = {
  l: 1, ml: 0.001, m3: 1000,
  'gal-us': 3.785411784, 'gal-uk': 4.54609,
  pt: 0.473176473, qt: 0.946352946,
  cup: 0.2365882365, floz: 0.0295735295625,
  tbsp: 0.01478676478125, tsp: 0.004928921593750,
};
function volumeConverter(inputs: RunInputs): RunOutputs {
  const value = requireNumber(inputs, 'value');
  const from = asString(inputs.from, 'l').toLowerCase();
  const to = asString(inputs.to, 'gal-us').toLowerCase();
  if (!(from in VOLUME_TO_L)) throw new ValidationError(`Unknown 'from' unit '${from}'`);
  if (!(to in VOLUME_TO_L)) throw new ValidationError(`Unknown 'to' unit '${to}'`);
  const litres = value * VOLUME_TO_L[from]!;
  const out = litres / VOLUME_TO_L[to]!;
  return { value: round(out, 8), from, to, input: value };
}

// ───────────────────────────────────────────────────────────────────────
// 5. area_converter — base unit: square metre.
// ───────────────────────────────────────────────────────────────────────
const AREA_TO_M2: Record<string, number> = {
  m2: 1, cm2: 0.0001, mm2: 1e-6, km2: 1e6,
  in2: 0.00064516, ft2: 0.09290304, yd2: 0.83612736,
  ac: 4046.8564224, ha: 10000,
};
function areaConverter(inputs: RunInputs): RunOutputs {
  const value = requireNumber(inputs, 'value');
  const from = asString(inputs.from, 'm2').toLowerCase();
  const to = asString(inputs.to, 'ft2').toLowerCase();
  if (!(from in AREA_TO_M2)) throw new ValidationError(`Unknown 'from' unit '${from}'`);
  if (!(to in AREA_TO_M2)) throw new ValidationError(`Unknown 'to' unit '${to}'`);
  const m2 = value * AREA_TO_M2[from]!;
  const out = m2 / AREA_TO_M2[to]!;
  return { value: round(out, 8), from, to, input: value };
}

// ───────────────────────────────────────────────────────────────────────
// 6. speed_converter — base unit: metres per second.
// ───────────────────────────────────────────────────────────────────────
const SPEED_TO_MPS: Record<string, number> = {
  mps: 1, kmh: 0.2777777777777778, mph: 0.44704,
  knot: 0.5144444444444445, fps: 0.3048,
};
function speedConverter(inputs: RunInputs): RunOutputs {
  const value = requireNumber(inputs, 'value');
  const from = asString(inputs.from, 'kmh').toLowerCase();
  const to = asString(inputs.to, 'mph').toLowerCase();
  if (!(from in SPEED_TO_MPS)) throw new ValidationError(`Unknown 'from' unit '${from}'`);
  if (!(to in SPEED_TO_MPS)) throw new ValidationError(`Unknown 'to' unit '${to}'`);
  const mps = value * SPEED_TO_MPS[from]!;
  const out = mps / SPEED_TO_MPS[to]!;
  return { value: round(out, 8), from, to, input: value };
}

// ───────────────────────────────────────────────────────────────────────
// 7. data_size_converter — base unit: bytes; supports decimal + binary.
// ───────────────────────────────────────────────────────────────────────
const DATA_TO_BYTES: Record<string, number> = {
  b: 1,
  kb: 1000, mb: 1e6, gb: 1e9, tb: 1e12, pb: 1e15,
  kib: 1024, mib: 1024 ** 2, gib: 1024 ** 3, tib: 1024 ** 4, pib: 1024 ** 5,
};
function dataSizeConverter(inputs: RunInputs): RunOutputs {
  const value = requireNumber(inputs, 'value');
  const from = asString(inputs.from, 'mb').toLowerCase();
  const to = asString(inputs.to, 'mib').toLowerCase();
  if (!(from in DATA_TO_BYTES)) throw new ValidationError(`Unknown 'from' unit '${from}'`);
  if (!(to in DATA_TO_BYTES)) throw new ValidationError(`Unknown 'to' unit '${to}'`);
  const bytes = value * DATA_TO_BYTES[from]!;
  const out = bytes / DATA_TO_BYTES[to]!;
  return { value: round(out, 8), from, to, input: value };
}

// ───────────────────────────────────────────────────────────────────────
// 8. number_base_converter — bin/oct/dec/hex.
// ───────────────────────────────────────────────────────────────────────
const BASES: Record<string, number> = { binary: 2, octal: 8, decimal: 10, hex: 16 };
function numberBaseConverter(inputs: RunInputs): RunOutputs {
  const raw = requireString(inputs, 'value').trim();
  const from = asString(inputs.from, 'decimal').toLowerCase();
  const to = asString(inputs.to, 'hex').toLowerCase();
  if (!(from in BASES)) throw new ValidationError(`Unknown 'from' base '${from}'`);
  if (!(to in BASES)) throw new ValidationError(`Unknown 'to' base '${to}'`);
  const fromBase = BASES[from]!;
  // Strip ONLY the literal prefix matching the SELECTED base — an unconditional
  // /^0x|^0b|^0o/ strip corrupted valid hex like "0B5A" (chopping "0B" as a
  // binary prefix).
  const prefixByBase: Record<number, RegExp> = { 16: /^0x/i, 2: /^0b/i, 8: /^0o/i };
  let valueStr = raw;
  const px = prefixByBase[fromBase];
  if (px) valueStr = valueStr.replace(px, '');
  // Validate the WHOLE token against the base's charset BEFORE parseInt, which
  // otherwise silently partial-parses trailing garbage ("12G" in hex → 18).
  const charset: Record<number, RegExp> = {
    2: /^[01]+$/, 8: /^[0-7]+$/, 10: /^[0-9]+$/, 16: /^[0-9a-f]+$/i,
  };
  const negative = valueStr.startsWith('-');
  const digits = negative ? valueStr.slice(1) : valueStr;
  if (!digits || !charset[fromBase]!.test(digits)) {
    throw new ValidationError(`Value '${raw}' is not a valid ${from} number`);
  }
  const n = parseInt(valueStr, fromBase);
  if (!Number.isFinite(n) || isNaN(n)) {
    throw new ValidationError(`Value '${raw}' is not a valid ${from} number`);
  }
  const out = n.toString(BASES[to]!);
  return { value: out, from, to, input: raw, decimal_value: n };
}

// ───────────────────────────────────────────────────────────────────────
// 9. percentage_calculator — three modes.
// ───────────────────────────────────────────────────────────────────────
function percentageCalculator(inputs: RunInputs): RunOutputs {
  const mode = asString(inputs.mode, 'of').toLowerCase();
  if (mode === 'of') {
    const pct = requireNumber(inputs, 'percent');
    const total = requireNumber(inputs, 'total');
    return { mode, result: round((pct / 100) * total, 6), percent: pct, total };
  }
  if (mode === 'ratio') {
    const part = requireNumber(inputs, 'part');
    const total = requireNumber(inputs, 'total');
    if (total === 0) throw new ValidationError(`Total cannot be zero in 'ratio' mode`);
    return { mode, result: round((part / total) * 100, 6), part, total };
  }
  if (mode === 'change') {
    const oldVal = requireNumber(inputs, 'old');
    const newVal = requireNumber(inputs, 'new');
    if (oldVal === 0) throw new ValidationError(`Old value cannot be zero in 'change' mode`);
    return { mode, result: round(((newVal - oldVal) / Math.abs(oldVal)) * 100, 6), old: oldVal, new: newVal };
  }
  throw new ValidationError(`Unknown mode '${mode}'. Use 'of', 'ratio', or 'change'.`);
}

// ───────────────────────────────────────────────────────────────────────
// 10. roman_numeral_converter — int ↔ roman (1..3999).
// ───────────────────────────────────────────────────────────────────────
const ROMAN_PAIRS: Array<[number, string]> = [
  [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'],
  [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'],
  [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
];
const ROMAN_VALUES: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
function intToRoman(n: number): string {
  let out = '';
  for (const [val, sym] of ROMAN_PAIRS) {
    while (n >= val) { out += sym; n -= val; }
  }
  return out;
}
function romanToInt(s: string): number {
  let total = 0;
  for (let i = 0; i < s.length; i++) {
    const cur = ROMAN_VALUES[s[i]!.toUpperCase()];
    const next = ROMAN_VALUES[s[i + 1]?.toUpperCase() ?? ''];
    if (cur === undefined) throw new ValidationError(`Invalid Roman numeral character '${s[i]}'`);
    if (next !== undefined && next > cur) { total -= cur; } else { total += cur; }
  }
  return total;
}
function romanNumeralConverter(inputs: RunInputs): RunOutputs {
  const direction = asString(inputs.direction, 'to_roman').toLowerCase();
  if (direction === 'to_roman') {
    const n = requireNumber(inputs, 'value');
    if (!Number.isInteger(n) || n < 1 || n > 3999) {
      throw new ValidationError(`Roman numerals support integers 1..3999 only (got ${n})`);
    }
    return { roman: intToRoman(n), integer: n };
  }
  if (direction === 'to_integer') {
    const s = requireString(inputs, 'value').trim();
    const n = romanToInt(s);
    return { integer: n, roman: s.toUpperCase() };
  }
  throw new ValidationError(`Unknown direction '${direction}'. Use 'to_roman' or 'to_integer'.`);
}

// ───────────────────────────────────────────────────────────────────────
// 11. scientific_notation — number ↔ scientific.
// ───────────────────────────────────────────────────────────────────────
function scientificNotation(inputs: RunInputs): RunOutputs {
  const direction = asString(inputs.direction, 'to_scientific').toLowerCase();
  if (direction === 'to_scientific') {
    const n = requireNumber(inputs, 'value');
    const precision = Math.max(0, Math.min(20, Math.floor(asNumber(inputs.precision, 6))));
    return { scientific: n.toExponential(precision), value: n };
  }
  if (direction === 'to_number') {
    const s = requireString(inputs, 'value').trim();
    const n = Number(s);
    if (!Number.isFinite(n)) throw new ValidationError(`'${s}' is not a valid number`);
    return { value: n, scientific: s };
  }
  throw new ValidationError(`Unknown direction '${direction}'. Use 'to_scientific' or 'to_number'.`);
}

// ───────────────────────────────────────────────────────────────────────
// 12. tip_calculator — bill + tip% + people → split.
// ───────────────────────────────────────────────────────────────────────
function tipCalculator(inputs: RunInputs): RunOutputs {
  const bill = requireNumber(inputs, 'bill');
  const tipPercent = asNumber(inputs.tip_percent, 15);
  const people = Math.max(1, Math.floor(asNumber(inputs.people, 1)));
  if (bill < 0 || tipPercent < 0) throw new ValidationError(`Bill and tip percent must be non-negative`);
  const tip = bill * (tipPercent / 100);
  const total = bill + tip;
  const perPerson = total / people;
  return {
    bill: round(bill, 2),
    tip: round(tip, 2),
    total: round(total, 2),
    per_person: round(perPerson, 2),
    tip_percent: tipPercent,
    people,
  };
}

// ───────────────────────────────────────────────────────────────────────
// 13. bmi_calculator — weight + height → BMI + WHO category.
// ───────────────────────────────────────────────────────────────────────
function bmiCalculator(inputs: RunInputs): RunOutputs {
  const unit = asString(inputs.unit, 'metric').toLowerCase();
  let kg: number;
  let m: number;
  if (unit === 'metric') {
    kg = requireNumber(inputs, 'weight_kg');
    const cm = requireNumber(inputs, 'height_cm');
    m = cm / 100;
  } else if (unit === 'imperial') {
    const lb = requireNumber(inputs, 'weight_lb');
    const inches = requireNumber(inputs, 'height_in');
    kg = lb * 0.45359237;
    m = inches * 0.0254;
  } else {
    throw new ValidationError(`Unknown unit '${unit}'. Use 'metric' or 'imperial'.`);
  }
  if (kg <= 0 || m <= 0) throw new ValidationError(`Weight and height must be positive`);
  const bmi = kg / (m * m);
  let category: string;
  if (bmi < 18.5) category = 'Underweight';
  else if (bmi < 25) category = 'Normal';
  else if (bmi < 30) category = 'Overweight';
  else if (bmi < 35) category = 'Obese (Class I)';
  else if (bmi < 40) category = 'Obese (Class II)';
  else category = 'Obese (Class III)';
  return { bmi: round(bmi, 1), category, unit };
}

// ───────────────────────────────────────────────────────────────────────
// 14. compound_interest_calculator — A = P(1 + r/n)^(nt)
// ───────────────────────────────────────────────────────────────────────
function compoundInterestCalculator(inputs: RunInputs): RunOutputs {
  const principal = requireNumber(inputs, 'principal');
  const ratePct = requireNumber(inputs, 'rate');
  const years = requireNumber(inputs, 'years');
  const compoundsPerYear = Math.max(1, Math.floor(asNumber(inputs.compounds_per_year, 12)));
  if (principal < 0 || ratePct < 0 || years < 0) {
    throw new ValidationError(`Principal, rate, and years must be non-negative`);
  }
  const r = ratePct / 100;
  const n = compoundsPerYear;
  const t = years;
  const amount = principal * Math.pow(1 + r / n, n * t);
  const interest = amount - principal;
  return {
    final_amount: round(amount, 2),
    interest_earned: round(interest, 2),
    principal: round(principal, 2),
    rate: ratePct,
    years,
    compounds_per_year: n,
  };
}

// ───────────────────────────────────────────────────────────────────────
// 15. loan_calculator — amortization (fixed-rate monthly).
// ───────────────────────────────────────────────────────────────────────
function loanCalculator(inputs: RunInputs): RunOutputs {
  const principal = requireNumber(inputs, 'principal');
  const annualRatePct = requireNumber(inputs, 'rate');
  const years = requireNumber(inputs, 'years');
  if (principal <= 0 || annualRatePct < 0 || years <= 0) {
    throw new ValidationError(`Principal and years must be positive; rate must be non-negative`);
  }
  const r = annualRatePct / 100 / 12; // monthly rate
  const n = Math.round(years * 12); // total payments
  let monthly: number;
  if (r === 0) {
    monthly = principal / n;
  } else {
    monthly = (principal * r) / (1 - Math.pow(1 + r, -n));
  }
  const total = monthly * n;
  const interest = total - principal;
  return {
    monthly_payment: round(monthly, 2),
    total_paid: round(total, 2),
    total_interest: round(interest, 2),
    principal: round(principal, 2),
    rate: annualRatePct,
    years,
    payments: n,
  };
}

// ───────────────────────────────────────────────────────────────────────
// 16. discount_calculator — original × (1 - discount%) → final.
// ───────────────────────────────────────────────────────────────────────
function discountCalculator(inputs: RunInputs): RunOutputs {
  const original = requireNumber(inputs, 'original');
  const discountPct = requireNumber(inputs, 'discount');
  if (original < 0 || discountPct < 0 || discountPct > 100) {
    throw new ValidationError(`Original must be non-negative; discount must be in [0, 100]`);
  }
  const savings = original * (discountPct / 100);
  const final = original - savings;
  return {
    final_price: round(final, 2),
    savings: round(savings, 2),
    original: round(original, 2),
    discount: discountPct,
  };
}

// ───────────────────────────────────────────────────────────────────────
// 17. prime_checker — primality test + nearest primes
//
// For values up to ~2^53 (Number.MAX_SAFE_INTEGER) we do trial division
// to sqrt(n) with a 6k±1 wheel, which is fast enough for any UI-bound
// number. The handler also returns the next prime above n and the
// previous prime below n (when n > 2) so users can navigate the prime
// space without re-submitting.
// ───────────────────────────────────────────────────────────────────────

function isPrime(n: number): boolean {
  if (!Number.isInteger(n) || n < 2) return false;
  if (n < 4) return true; // 2, 3
  if (n % 2 === 0 || n % 3 === 0) return false;
  const lim = Math.floor(Math.sqrt(n));
  for (let i = 5; i <= lim; i += 6) {
    if (n % i === 0 || n % (i + 2) === 0) return false;
  }
  return true;
}

function nextPrime(n: number): number {
  let c = n + 1;
  while (!isPrime(c)) c += 1;
  return c;
}

function prevPrime(n: number): number | null {
  if (n <= 2) return null;
  let c = n - 1;
  while (c >= 2 && !isPrime(c)) c -= 1;
  return c >= 2 ? c : null;
}

function primeChecker(inputs: RunInputs): RunOutputs {
  const n = requireNumber(inputs, 'number');
  if (!Number.isInteger(n)) {
    throw new ValidationError(`'number' must be an integer; got ${n}`);
  }
  if (n > Number.MAX_SAFE_INTEGER) {
    throw new ValidationError(`'number' exceeds Number.MAX_SAFE_INTEGER (${Number.MAX_SAFE_INTEGER})`);
  }
  const prime = isPrime(n);
  const factors: number[] = [];
  if (!prime && n > 1) {
    let m = n;
    for (let p = 2; p * p <= m; p += 1) {
      while (m % p === 0) { factors.push(p); m = m / p; }
    }
    if (m > 1) factors.push(m);
  }
  return {
    number: n,
    is_prime: prime,
    next_prime: nextPrime(n),
    previous_prime: prevPrime(n),
    factors,
  };
}

// ───────────────────────────────────────────────────────────────────────
// 18. fibonacci_sequence — F(0)=0, F(1)=1, F(n)=F(n-1)+F(n-2).
//
// Returns the first `count` terms as a string array (so values past
// Number.MAX_SAFE_INTEGER survive without precision loss — uses BigInt
// internally). Default count=10, max=200 to keep page rendering snappy.
// ───────────────────────────────────────────────────────────────────────

function fibonacciSequence(inputs: RunInputs): RunOutputs {
  const count = Math.floor(asNumber(inputs.count, 10));
  if (!Number.isFinite(count) || count < 1 || count > 200) {
    throw new ValidationError(`'count' must be an integer in [1, 200]; got ${count}`);
  }
  const startIndex = Math.floor(asNumber(inputs.start_index, 0));
  if (!Number.isFinite(startIndex) || startIndex < 0 || startIndex > 1000) {
    throw new ValidationError(`'start_index' must be in [0, 1000]; got ${startIndex}`);
  }

  // Compute F(start_index)..F(start_index + count - 1).
  // Use BigInt to preserve precision past F(78).
  let a = 0n, b = 1n;
  for (let i = 0; i < startIndex; i += 1) {
    const next = a + b;
    a = b;
    b = next;
  }
  const sequence: string[] = [];
  for (let i = 0; i < count; i += 1) {
    sequence.push(a.toString());
    const next = a + b;
    a = b;
    b = next;
  }
  return {
    sequence,
    count,
    start_index: startIndex,
    last_index: startIndex + count - 1,
  };
}

// ───────────────────────────────────────────────────────────────────────
// 19. radians_degrees_converter — bidirectional radian↔degree conversion.
// ───────────────────────────────────────────────────────────────────────

function radiansDegreesConverter(inputs: RunInputs): RunOutputs {
  const value = requireNumber(inputs, 'value');
  const from = asString(inputs.from, 'degrees').toLowerCase();
  if (from !== 'degrees' && from !== 'radians') {
    throw new ValidationError(`'from' must be 'degrees' or 'radians'; got '${from}'`);
  }
  let degrees: number, radians: number;
  if (from === 'degrees') {
    degrees = value;
    radians = (value * Math.PI) / 180;
  } else {
    radians = value;
    degrees = (value * 180) / Math.PI;
  }
  // Useful trig values at the same angle — sin/cos/tan computed from radians.
  return {
    degrees: round(degrees, 6),
    radians: round(radians, 6),
    from,
    sin: round(Math.sin(radians), 6),
    cos: round(Math.cos(radians), 6),
    tan: round(Math.tan(radians), 6),
  };
}

// ───────────────────────────────────────────────────────────────────────
// bitwise_calculator — AND/OR/XOR/NOT/shifts in any base.
// ───────────────────────────────────────────────────────────────────────
function bitwiseCalculator(inputs: RunInputs): RunOutputs {
  const a = Number(inputs.a);
  const b = Number(inputs.b);
  const op = asString(inputs.op, 'and').toLowerCase();
  if (!Number.isFinite(a)) throw new ValidationError(`Input 'a' must be a number`);
  if (!Number.isFinite(b) && op !== 'not') throw new ValidationError(`Input 'b' must be a number`);
  let result: number;
  switch (op) {
    case 'and': result = a & b; break;
    case 'or': result = a | b; break;
    case 'xor': result = a ^ b; break;
    case 'not': result = ~a; break;
    case 'lshift': result = a << b; break;
    case 'rshift': result = a >> b; break;
    case 'urshift': result = a >>> b; break;
    default: throw new ValidationError(`Unknown op '${op}'. Use and|or|xor|not|lshift|rshift|urshift.`);
  }
  // Format in multiple bases. Use >>> 0 for 32-bit unsigned binary view.
  const u32 = result >>> 0;
  return {
    op, a, b: op === 'not' ? null : b, result,
    binary: u32.toString(2).padStart(32, '0').replace(/(.{8})/g, '$1 ').trim(),
    octal: u32.toString(8),
    hex: '0x' + u32.toString(16).toUpperCase(),
    decimal: result,
  };
}

// ───────────────────────────────────────────────────────────────────────
// geometry_calculator — circle/rectangle/triangle/sphere area & perimeter.
// ───────────────────────────────────────────────────────────────────────
function geometryCalculator(inputs: RunInputs): RunOutputs {
  const shape = asString(inputs.shape, 'circle').toLowerCase();
  function n(key: string): number {
    const v = Number(inputs[key]);
    if (!Number.isFinite(v) || v < 0) throw new ValidationError(`Input '${key}' must be a positive number`);
    return v;
  }
  switch (shape) {
    case 'circle': {
      const r = n('radius');
      return { shape, radius: r, area: Math.PI * r * r, perimeter: 2 * Math.PI * r, diameter: 2 * r };
    }
    case 'rectangle': {
      const w = n('width'); const h = n('height');
      return { shape, width: w, height: h, area: w * h, perimeter: 2 * (w + h), diagonal: Math.sqrt(w * w + h * h) };
    }
    case 'square': {
      const s = n('side');
      return { shape, side: s, area: s * s, perimeter: 4 * s, diagonal: s * Math.SQRT2 };
    }
    case 'triangle': {
      const a = n('a'); const b = n('b'); const c = n('c');
      if (a + b <= c || a + c <= b || b + c <= a) throw new ValidationError('Invalid triangle: sides do not satisfy triangle inequality.');
      const s = (a + b + c) / 2;
      const area = Math.sqrt(s * (s - a) * (s - b) * (s - c));
      return { shape, a, b, c, perimeter: a + b + c, area, semi_perimeter: s };
    }
    case 'sphere': {
      const r = n('radius');
      return { shape, radius: r, surface_area: 4 * Math.PI * r * r, volume: (4 / 3) * Math.PI * r ** 3 };
    }
    case 'cube': {
      const s = n('side');
      return { shape, side: s, surface_area: 6 * s * s, volume: s ** 3, diagonal: s * Math.sqrt(3) };
    }
    case 'cylinder': {
      const r = n('radius'); const h = n('height');
      return { shape, radius: r, height: h, lateral_area: 2 * Math.PI * r * h, total_area: 2 * Math.PI * r * (r + h), volume: Math.PI * r * r * h };
    }
    default: throw new ValidationError(`Unknown shape '${shape}'. Use circle|rectangle|square|triangle|sphere|cube|cylinder.`);
  }
}

// ───────────────────────────────────────────────────────────────────────
// matrix_toolkit — add/subtract/multiply/transpose/determinant.
// ───────────────────────────────────────────────────────────────────────
function parseMatrix(s: string): number[][] {
  const rows = s.trim().split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((row, i) => row.split(/[,\s]+/).filter(Boolean).map((cell) => {
      const n = Number(cell);
      if (!Number.isFinite(n)) throw new ValidationError(`Matrix cell '${cell}' on row ${i + 1} is not a finite number.`);
      return n;
    }));
  // Reject ragged matrices — downstream ops index b[i][j] assuming rectangular.
  if (rows.length > 0) {
    const width = rows[0]!.length;
    if (rows.some((r) => r.length !== width)) {
      throw new ValidationError('All matrix rows must have the same number of columns.');
    }
  }
  return rows;
}
function matrixToolkit(inputs: RunInputs): RunOutputs {
  const op = asString(inputs.op, 'transpose').toLowerCase();
  const a = parseMatrix(asString(inputs.a, ''));
  if (a.length === 0 || a[0]!.length === 0) throw new ValidationError(`Matrix 'a' is required (rows separated by newlines, cells by spaces/commas).`);
  function tx(m: number[][]): number[][] {
    return m[0]!.map((_, j) => m.map((row) => row[j]!));
  }
  function det(m: number[][]): number {
    if (m.length !== m[0]!.length) throw new ValidationError('Determinant requires a square matrix.');
    const n = m.length;
    if (n === 1) return m[0]![0]!;
    if (n === 2) return m[0]![0]! * m[1]![1]! - m[0]![1]! * m[1]![0]!;
    let total = 0;
    for (let c = 0; c < n; c++) {
      const sub = m.slice(1).map((row) => row.filter((_, j) => j !== c));
      total += ((-1) ** c) * m[0]![c]! * det(sub);
    }
    return total;
  }
  if (op === 'transpose') return { op, a, result: tx(a), rows: a[0]!.length, cols: a.length };
  if (op === 'determinant') return { op, a, result: det(a), is_square: a.length === a[0]!.length };
  const b = parseMatrix(asString(inputs.b, ''));
  if (b.length === 0) throw new ValidationError(`Matrix 'b' is required for ${op}.`);
  if (op === 'add' || op === 'subtract') {
    if (a.length !== b.length || a[0]!.length !== b[0]!.length) throw new ValidationError(`${op} requires matching dimensions.`);
    const sign = op === 'add' ? 1 : -1;
    const result = a.map((row, i) => row.map((v, j) => v + sign * b[i]![j]!));
    return { op, a, b, result };
  }
  if (op === 'multiply') {
    if (a[0]!.length !== b.length) throw new ValidationError(`multiply requires A.cols === B.rows.`);
    const result: number[][] = [];
    for (let i = 0; i < a.length; i++) {
      result.push([]);
      for (let j = 0; j < b[0]!.length; j++) {
        let sum = 0;
        for (let k = 0; k < b.length; k++) sum += a[i]![k]! * b[k]![j]!;
        result[i]!.push(sum);
      }
    }
    return { op, a, b, result };
  }
  throw new ValidationError(`Unknown op '${op}'. Use add|subtract|multiply|transpose|determinant.`);
}

// ───────────────────────────────────────────────────────────────────────
// sample_size_calculator — Cochran formula for surveys.
// n = (Z² × p × (1-p)) / E². Finite-population correction applied if N given.
// ───────────────────────────────────────────────────────────────────────
function sampleSizeCalculator(inputs: RunInputs): RunOutputs {
  const confidence = Math.max(50, Math.min(99.9, asNumber(inputs.confidence, 95)));
  const marginOfError = Math.max(0.01, Math.min(50, asNumber(inputs.margin_of_error, 5))) / 100;
  const p = Math.max(0.01, Math.min(0.99, asNumber(inputs.population_proportion, 0.5)));
  const N = asNumber(inputs.population_size, 0);
  // Z scores for common confidence levels
  const Z_MAP: Record<string, number> = { '80': 1.282, '85': 1.440, '90': 1.645, '95': 1.96, '97': 2.17, '99': 2.576, '99.5': 2.807, '99.9': 3.291 };
  const Z = Z_MAP[String(confidence)] ?? 1.96;
  const n0 = (Z * Z * p * (1 - p)) / (marginOfError * marginOfError);
  let n = n0;
  if (N > 0) n = n0 / (1 + (n0 - 1) / N);
  return {
    confidence_pct: confidence,
    z_score: Z,
    margin_of_error_pct: marginOfError * 100,
    population_proportion: p,
    population_size: N || null,
    sample_size_infinite: Math.ceil(n0),
    sample_size_recommended: Math.ceil(n),
    formula: 'n = (Z² × p × (1-p)) / E²',
  };
}

// ───────────────────────────────────────────────────────────────────────
// time_duration_calculator — convert any duration between units.
// ───────────────────────────────────────────────────────────────────────
function timeDurationCalculator(inputs: RunInputs): RunOutputs {
  const value = asNumber(inputs.value, 0);
  const unit = asString(inputs.unit, 'seconds').toLowerCase();
  // Convert everything to milliseconds, then to every unit.
  const TO_MS: Record<string, number> = {
    nanoseconds: 1e-6, microseconds: 1e-3, milliseconds: 1,
    seconds: 1000, minutes: 60_000, hours: 3_600_000,
    days: 86_400_000, weeks: 604_800_000, months: 2_629_746_000, years: 31_556_952_000,
  };
  if (!(unit in TO_MS)) throw new ValidationError(`Unknown unit '${unit}'.`);
  const ms = value * TO_MS[unit]!;
  const out: Record<string, number> = {};
  for (const [u, factor] of Object.entries(TO_MS)) out[u] = ms / factor;
  return { input: { value, unit }, milliseconds: ms, ...out };
}

// ───────────────────────────────────────────────────────────────────────
// Unit converters — electrical, engineering, power, fuel efficiency.
// All factor-table conversions.
// ───────────────────────────────────────────────────────────────────────
const ELECTRICAL: Record<string, number> = {
  // base unit: volts (potential), amps (current), ohms (resistance), watts (power) — we do voltage here
  V: 1, mV: 0.001, kV: 1000, MV: 1_000_000, uV: 1e-6,
};
function electricalUnitConverter(inputs: RunInputs): RunOutputs {
  const v = asNumber(inputs.value, 0); const from = asString(inputs.from, 'V'); const to = asString(inputs.to, 'mV');
  if (!(from in ELECTRICAL) || !(to in ELECTRICAL)) throw new ValidationError(`Unknown unit. Use V/mV/kV/MV/uV.`);
  const result = v * ELECTRICAL[from]! / ELECTRICAL[to]!;
  return { value: result, input: v, from, to, result, all_units: Object.fromEntries(Object.keys(ELECTRICAL).map((u) => [u, v * ELECTRICAL[from]! / ELECTRICAL[u]!])) };
}

const POWER: Record<string, number> = {
  W: 1, mW: 0.001, kW: 1000, MW: 1_000_000, GW: 1e9, hp: 745.7, BTU_per_hour: 0.293_071, kcal_per_hour: 1.163,
};
function powerUnitConverter(inputs: RunInputs): RunOutputs {
  const v = asNumber(inputs.value, 0); const from = asString(inputs.from, 'kW'); const to = asString(inputs.to, 'hp');
  if (!(from in POWER) || !(to in POWER)) throw new ValidationError(`Unknown power unit. Use W/mW/kW/MW/GW/hp/BTU_per_hour/kcal_per_hour.`);
  return { value: v * POWER[from]! / POWER[to]!, input: v, from, to, result: v * POWER[from]! / POWER[to]!, all_units: Object.fromEntries(Object.keys(POWER).map((u) => [u, v * POWER[from]! / POWER[u]!])) };
}

const FUEL: Record<string, { toKpL: (v: number) => number; fromKpL: (v: number) => number }> = {
  // base: kilometers per litre
  kmpl:    { toKpL: (v) => v,           fromKpL: (v) => v },
  mpg_us:  { toKpL: (v) => v * 0.425144, fromKpL: (v) => v / 0.425144 },
  mpg_imp: { toKpL: (v) => v * 0.354006, fromKpL: (v) => v / 0.354006 },
  L_per_100km: { toKpL: (v) => 100 / v, fromKpL: (v) => 100 / v },
};
function fuelEfficiencyConverter(inputs: RunInputs): RunOutputs {
  const v = asNumber(inputs.value, 0); const from = asString(inputs.from, 'mpg_us'); const to = asString(inputs.to, 'kmpl');
  if (!(from in FUEL) || !(to in FUEL)) throw new ValidationError(`Unknown unit. Use kmpl/mpg_us/mpg_imp/L_per_100km.`);
  const kpl = FUEL[from]!.toKpL(v);
  const result = FUEL[to]!.fromKpL(kpl);
  return { value: result, input: v, from, to, result, all_units: Object.fromEntries(Object.keys(FUEL).map((u) => [u, FUEL[u]!.fromKpL(kpl)])) };
}

const ENGINEERING: Record<string, number> = {
  // pressure base: pascal
  Pa: 1, kPa: 1000, MPa: 1_000_000, bar: 100_000, psi: 6894.76, atm: 101_325, mmHg: 133.322, inHg: 3386.39,
};
function engineeringUnitConverter(inputs: RunInputs): RunOutputs {
  const v = asNumber(inputs.value, 0); const from = asString(inputs.from, 'bar'); const to = asString(inputs.to, 'psi');
  if (!(from in ENGINEERING) || !(to in ENGINEERING)) throw new ValidationError(`Unknown pressure unit.`);
  return { value: v * ENGINEERING[from]! / ENGINEERING[to]!, input: v, from, to, result: v * ENGINEERING[from]! / ENGINEERING[to]!, all_units: Object.fromEntries(Object.keys(ENGINEERING).map((u) => [u, v * ENGINEERING[from]! / ENGINEERING[u]!])) };
}

// ───────────────────────────────────────────────────────────────────────
// Dispatch.
// ───────────────────────────────────────────────────────────────────────

type ToolHandler = (inputs: RunInputs) => RunOutputs;

const HANDLERS: Record<string, ToolHandler> = {
  'math.length_converter': lengthConverter,
  'math.weight_converter': weightConverter,
  'math.temperature_converter': temperatureConverter,
  'math.volume_converter': volumeConverter,
  'math.area_converter': areaConverter,
  'math.speed_converter': speedConverter,
  'math.data_size_converter': dataSizeConverter,
  'math.number_base_converter': numberBaseConverter,
  'math.percentage_calculator': percentageCalculator,
  'math.roman_numeral_converter': romanNumeralConverter,
  'math.scientific_notation': scientificNotation,
  'math.tip_calculator': tipCalculator,
  'math.bmi_calculator': bmiCalculator,
  'math.compound_interest_calculator': compoundInterestCalculator,
  'math.loan_calculator': loanCalculator,
  'math.discount_calculator': discountCalculator,
  'math.prime_checker': primeChecker,
  'math.fibonacci_sequence': fibonacciSequence,
  'math.radians_degrees_converter': radiansDegreesConverter,
  'math.bitwise_calculator': bitwiseCalculator,
  'math.geometry_calculator': geometryCalculator,
  'math.matrix_toolkit': matrixToolkit,
  'math.sample_size_calculator': sampleSizeCalculator,
  'math.time_duration_calculator': timeDurationCalculator,
  'math.electrical_unit_converter': electricalUnitConverter,
  'math.power_unit_converter': powerUnitConverter,
  'math.fuel_efficiency_converter': fuelEfficiencyConverter,
  'math.engineering_unit_converter': engineeringUnitConverter,
};

export const MATH_RUNNER_TOOL_IDS: readonly string[] = Object.freeze(Object.keys(HANDLERS));

function utf8ByteLength(value: unknown): number {
  try {
    const s = typeof value === 'string' ? value : JSON.stringify(value ?? null);
    return new TextEncoder().encode(s).length;
  } catch { return 0; }
}
function makeRunId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const RUNNER_KEY = 'math-runner';

export async function run(opts: RunOptions): Promise<RunResult> {
  const start = performance.now();
  const runId = opts.runId ?? makeRunId();
  const toolId = opts.toolId;
  const toolSlug = opts.toolSlug ?? '';
  const userId = opts.userId ?? null;
  const isAnonymous = opts.isAnonymous ?? userId === null;
  const inputByteSize = utf8ByteLength(opts.inputs);

  telemetry.toolRunStarted({
    runId, toolId, toolSlug, userId, isAnonymous, inputByteSize, runnerKey: RUNNER_KEY,
  });

  const handler = HANDLERS[toolId];
  if (!handler) {
    const result: RunFailure = {
      ok: false, errorCode: 'UNKNOWN_TOOL',
      errorMessage: `math-runner does not handle tool '${toolId}'`,
      durationMs: performance.now() - start,
    };
    telemetry.toolRunFailed({
      runId, toolId, toolSlug, userId, isAnonymous,
      durationMs: result.durationMs, errorCode: result.errorCode, errorMessage: result.errorMessage,
    });
    return result;
  }

  try {
    const outputs = handler(opts.inputs);
    const durationMs = performance.now() - start;
    const outputByteSize = utf8ByteLength(outputs);
    const result: RunSuccess = { ok: true, outputs, durationMs, outputByteSize };
    telemetry.toolRunCompleted({
      runId, toolId, toolSlug, userId, isAnonymous,
      durationMs, outputByteSize, outputStorageStrategy: 'inline',
    });
    return result;
  } catch (err) {
    const durationMs = performance.now() - start;
    const errorCode = err instanceof ValidationError ? 'VALIDATION_FAILED' : 'HANDLER_THREW';
    const errorMessage = err instanceof Error ? `${err.name}: ${err.message}` : 'Unknown handler error';
    const result: RunFailure = { ok: false, errorCode, errorMessage, durationMs };
    telemetry.toolRunFailed({
      runId, toolId, toolSlug, userId, isAnonymous, durationMs, errorCode, errorMessage,
    });
    return result;
  }
}

export const mathRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['math']),
  run,
};

export default mathRunner;
