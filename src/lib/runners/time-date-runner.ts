// Time & date runner (RUNNER-time-date-runner).
//
// Dispatches the deterministic / stateless time-date tools. UI-stateful
// tools (stopwatch, countdown_timer, world_time_clock) don't have runner
// handlers — they live entirely in React state in their pages.
//
// Tools shipped via runner:
//   1. time_date.unix_timestamp_converter
//   2. time_date.timezone_converter
//   3. time_date.date_difference
//   4. time_date.iso_date_formatter
//   5. time_date.age_calculator
//   6. time_date.cron_explain

import { telemetry } from '@/lib/telemetry';
import type {
  RunFailure, RunOptions, RunResult, RunSuccess, RunnerModule, RunInputs, RunOutputs,
} from './types';

class ValidationError extends Error {
  constructor(message: string) { super(message); this.name = 'ValidationError'; }
}

function asString(v: unknown, dflt: string): string {
  return typeof v === 'string' ? v : dflt;
}
function requireString(inputs: RunInputs, key: string): string {
  const v = inputs[key];
  if (typeof v !== 'string' || v.length === 0) throw new ValidationError(`Input '${key}' must be a non-empty string`);
  return v;
}
function asNumber(v: unknown, dflt: number): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return dflt;
}

/**
 * Make offset-less ISO datetimes deterministic: `new Date('2024-06-15T10:30')`
 * parses in the BROWSER'S local zone, so the same displayed input produced
 * different unix/rfc outputs per viewer timezone. Treat a zone-less datetime as
 * UTC by appending 'Z' (date-only strings already parse as UTC per spec;
 * strings carrying Z or ±hh:mm pass through untouched).
 */
function normalizeOffsetlessIso(s: string): string {
  const t = s.trim();
  return /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(t)
    ? `${t.replace(' ', 'T')}Z`
    : t;
}

// ──────────────────────────────────────────────────────────────────────
// 1. unix_timestamp_converter
//    direction = 'to_iso' | 'to_unix'
// ──────────────────────────────────────────────────────────────────────
function unixTimestampConverter(inputs: RunInputs): RunOutputs {
  const direction = asString(inputs.direction, 'to_iso');
  if (direction === 'to_iso') {
    const ts = asNumber(inputs.timestamp, Number.NaN);
    if (!Number.isFinite(ts)) throw new ValidationError(`Input 'timestamp' must be a number (seconds or ms since epoch)`);
    // Heuristic: timestamps > 1e12 are milliseconds; otherwise seconds.
    const ms = Math.abs(ts) > 1e12 ? ts : ts * 1000;
    const d = new Date(ms);
    if (isNaN(d.getTime())) throw new ValidationError(`Timestamp ${ts} is out of range`);
    return {
      iso: d.toISOString(),
      local: d.toString(),
      utc: d.toUTCString(),
      timestamp: ts,
    };
  }
  if (direction === 'to_unix') {
    const iso = requireString(inputs, 'iso');
    const d = new Date(normalizeOffsetlessIso(iso));
    if (isNaN(d.getTime())) throw new ValidationError(`'${iso}' is not a valid date string`);
    return {
      timestamp_seconds: Math.floor(d.getTime() / 1000),
      timestamp_ms: d.getTime(),
      iso: d.toISOString(),
    };
  }
  throw new ValidationError(`Unknown direction '${direction}'. Use 'to_iso' or 'to_unix'.`);
}

// ──────────────────────────────────────────────────────────────────────
// 2. timezone_converter
//    inputs: datetime (ISO), from_tz (IANA), to_tz (IANA)
//
// Strategy: parse the input as a wall-clock time in `from_tz`, render
// the same instant in `to_tz`. Uses Intl.DateTimeFormat for both. The
// "interpret wall-clock as TZ A" step requires reverse-engineering UTC
// from the wall-clock + the TZ's offset at that wall-clock.
// ──────────────────────────────────────────────────────────────────────
function getTzOffsetMs(date: Date, tz: string): number {
  // Returns the offset of `tz` from UTC at `date`, in milliseconds.
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const parts = dtf.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) if (p.type !== 'literal') map[p.type] = p.value;
  const tzMs = Date.UTC(
    Number(map.year), Number(map.month) - 1, Number(map.day),
    Number(map.hour === '24' ? '0' : map.hour), Number(map.minute), Number(map.second),
  );
  return tzMs - date.getTime();
}
function parseWallClockInTz(isoLocal: string, tz: string): Date {
  // Treat `isoLocal` as a wall-clock value in `tz` (no Z, no offset).
  // CRITICAL: extract the Y/M/D/h/m/s components as plain numbers — do NOT use
  // `new Date(offsetlessString)`, which the ES spec parses in the BROWSER's OWN
  // local timezone, silently skewing every conversion by the client machine's
  // UTC offset (two users on different machines got different wrong answers).
  const m = isoLocal.trim().match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) throw new ValidationError(`Invalid datetime '${isoLocal}'`);
  // The wall-clock components interpreted AS IF UTC; then corrected by tz's
  // real offset at that instant. Iterate twice so a DST-boundary offset settles.
  const asUtc = Date.UTC(
    Number(m[1]), Number(m[2]) - 1, Number(m[3]),
    Number(m[4]), Number(m[5]), Number(m[6] ?? '0'),
  );
  let utc = asUtc;
  for (let i = 0; i < 2; i++) {
    const offset = getTzOffsetMs(new Date(utc), tz);
    utc = asUtc - offset;
  }
  return new Date(utc);
}
function formatInTz(d: Date, tz: string): string {
  const dtf = new Intl.DateTimeFormat('sv-SE', {
    timeZone: tz, hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  // sv-SE locale formats ISO-like "YYYY-MM-DD HH:MM:SS"
  return dtf.format(d).replace(' ', 'T');
}
function timezoneConverter(inputs: RunInputs): RunOutputs {
  const datetime = requireString(inputs, 'datetime');
  const fromTz = asString(inputs.from_tz, 'UTC');
  const toTz = asString(inputs.to_tz, 'UTC');
  try {
    const utcDate = parseWallClockInTz(datetime, fromTz);
    const result = formatInTz(utcDate, toTz);
    return {
      converted: result,
      utc: utcDate.toISOString(),
      from_tz: fromTz,
      to_tz: toTz,
      input: datetime,
    };
  } catch (err) {
    if (err instanceof ValidationError) throw err;
    throw new ValidationError(`Failed to convert: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// ──────────────────────────────────────────────────────────────────────
// 3. date_difference
//    inputs: start, end (ISO strings) → difference in years/months/days/hours/minutes/seconds.
// ──────────────────────────────────────────────────────────────────────
function dateDifference(inputs: RunInputs): RunOutputs {
  const startStr = requireString(inputs, 'start');
  const endStr = requireString(inputs, 'end');
  const start = new Date(startStr);
  const end = new Date(endStr);
  if (isNaN(start.getTime())) throw new ValidationError(`'start' is not a valid date`);
  if (isNaN(end.getTime())) throw new ValidationError(`'end' is not a valid date`);
  const diffMs = end.getTime() - start.getTime();
  const absMs = Math.abs(diffMs);
  const seconds = Math.floor(absMs / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  // Calendar-aware breakdown for years/months/days
  let y = end.getUTCFullYear() - start.getUTCFullYear();
  let m = end.getUTCMonth() - start.getUTCMonth();
  let d = end.getUTCDate() - start.getUTCDate();
  if (d < 0) {
    const prevMonthLen = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 0)).getUTCDate();
    d += prevMonthLen;
    m -= 1;
  }
  if (m < 0) { m += 12; y -= 1; }
  const sign = diffMs < 0 ? -1 : 1;

  return {
    years: y * sign,
    months: m * sign,
    days_remainder: d * sign,
    total_days: days * sign,
    total_hours: hours * sign,
    total_minutes: minutes * sign,
    total_seconds: seconds * sign,
    total_ms: diffMs,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 4. iso_date_formatter — reformat between ISO 8601 variants.
//    formats: iso, iso_date_only, iso_no_ms, iso_compact, rfc2822, unix_seconds, unix_ms
// ──────────────────────────────────────────────────────────────────────
function isoDateFormatter(inputs: RunInputs): RunOutputs {
  const input = requireString(inputs, 'datetime');
  const format = asString(inputs.format, 'iso');
  const d = new Date(normalizeOffsetlessIso(input));
  if (isNaN(d.getTime())) throw new ValidationError(`'${input}' is not a valid date`);
  let formatted: string;
  switch (format) {
    case 'iso':
      formatted = d.toISOString(); break;
    case 'iso_date_only':
      formatted = d.toISOString().slice(0, 10); break;
    case 'iso_no_ms':
      formatted = d.toISOString().replace(/\.\d{3}Z$/, 'Z'); break;
    case 'iso_compact':
      formatted = d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); break;
    case 'rfc2822':
      formatted = d.toUTCString(); break;
    case 'unix_seconds':
      formatted = String(Math.floor(d.getTime() / 1000)); break;
    case 'unix_ms':
      formatted = String(d.getTime()); break;
    default:
      throw new ValidationError(`Unknown format '${format}'`);
  }
  return { formatted, format, input };
}

// ──────────────────────────────────────────────────────────────────────
// 5. age_calculator — birthdate + reference date → years/months/days.
// ──────────────────────────────────────────────────────────────────────
function ageCalculator(inputs: RunInputs): RunOutputs {
  const birthStr = requireString(inputs, 'birth_date');
  const refStr = asString(inputs.reference_date, '');
  const birth = new Date(birthStr);
  if (isNaN(birth.getTime())) throw new ValidationError(`'birth_date' is invalid`);
  // birth_date arrives date-only (<input type="date">) → parses as UTC midnight,
  // and the math below reads getUTC* fields. The default "today" must therefore
  // be the user's LOCAL calendar date lifted into UTC-field space — a bare
  // `new Date()` is a local instant whose UTC date is YESTERDAY for positive
  // offsets until the offset passes (e.g. IST: age didn't increment until
  // 05:30 on the user's birthday morning).
  const now = new Date();
  const ref = refStr === ''
    ? new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()))
    : new Date(refStr);
  if (isNaN(ref.getTime())) throw new ValidationError(`'reference_date' is invalid`);
  if (ref < birth) throw new ValidationError(`Reference date cannot be earlier than birth date`);

  let y = ref.getUTCFullYear() - birth.getUTCFullYear();
  let m = ref.getUTCMonth() - birth.getUTCMonth();
  let d = ref.getUTCDate() - birth.getUTCDate();
  if (d < 0) {
    const prevMonthLen = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), 0)).getUTCDate();
    d += prevMonthLen;
    m -= 1;
  }
  if (m < 0) { m += 12; y -= 1; }
  const totalDays = Math.floor((ref.getTime() - birth.getTime()) / 86400000);
  return {
    years: y, months: m, days: d,
    total_days: totalDays,
    birth_date: birth.toISOString().slice(0, 10),
    reference_date: ref.toISOString().slice(0, 10),
  };
}

// ──────────────────────────────────────────────────────────────────────
// 6. cron_explain — produce a plain-English summary of a cron expression.
//
// Supports the standard 5-field cron (minute, hour, day-of-month, month,
// day-of-week). Wildcards (*), step (*/n), ranges (a-b), and lists (a,b)
// are all explained.
// ──────────────────────────────────────────────────────────────────────
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOW_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function explainField(field: string, kind: 'minute' | 'hour' | 'dom' | 'month' | 'dow'): string {
  if (field === '*') return '';
  if (field.startsWith('*/')) {
    const step = field.slice(2);
    if (kind === 'minute') return `every ${step} minutes`;
    if (kind === 'hour') return `every ${step} hours`;
    if (kind === 'dom') return `every ${step} days of the month`;
    if (kind === 'month') return `every ${step} months`;
    if (kind === 'dow') return `every ${step} days of the week`;
  }
  if (field.includes(',')) {
    const parts = field.split(',');
    if (kind === 'month') return `in ${parts.map(p => MONTH_NAMES[Number(p) - 1] ?? p).join(', ')}`;
    if (kind === 'dow') return `on ${parts.map(p => DOW_NAMES[Number(p) % 7] ?? p).join(', ')}`;
    return `at ${kind} ${parts.join(', ')}`;
  }
  if (field.includes('-')) {
    const [a, b] = field.split('-');
    return `between ${kind} ${a} and ${b}`;
  }
  // Plain number
  if (kind === 'minute') return `at minute ${field}`;
  if (kind === 'hour') return `at hour ${field}`;
  if (kind === 'dom') return `on day ${field} of the month`;
  if (kind === 'month') return `in ${MONTH_NAMES[Number(field) - 1] ?? field}`;
  if (kind === 'dow') return `on ${DOW_NAMES[Number(field) % 7] ?? field}`;
  return field;
}
function cronExplain(inputs: RunInputs): RunOutputs {
  const expr = requireString(inputs, 'expression').trim();
  const fields = expr.split(/\s+/);
  if (fields.length !== 5) {
    throw new ValidationError(`Expected 5 space-separated fields (minute hour day-of-month month day-of-week), got ${fields.length}`);
  }
  const [minute, hour, dom, month, dow] = fields;
  const parts: string[] = [];
  // Minute + hour → a time clause. Only PLAIN numeric minute+hour reads as
  // "At HH:MM"; anything using */step, lists (a,b), or ranges (a-b) must route
  // through explainField, otherwise it renders garbled ("At minute */15 of
  // every hour", "At 9,17:00", "At */2:30").
  const isPlainNum = (f: string) => /^\d+$/.test(f);
  if (minute === '*' && hour === '*') {
    parts.push('Every minute');
  } else if (isPlainNum(minute!) && isPlainNum(hour!)) {
    parts.push(`At ${hour!.padStart(2, '0')}:${minute!.padStart(2, '0')}`);
  } else if (isPlainNum(minute!) && hour === '*') {
    parts.push(`At minute ${minute} of every hour`);
  } else if (minute === '0' && isPlainNum(hour!)) {
    parts.push(`At ${hour!.padStart(2, '0')}:00`);
  } else {
    const minPhrase = minute === '*' ? '' : explainField(minute!, 'minute');
    const hourPhrase = hour === '*' ? '' : explainField(hour!, 'hour');
    const joined = [minPhrase, hourPhrase].filter(Boolean).join(', ');
    parts.push(joined ? joined.charAt(0).toUpperCase() + joined.slice(1) : 'Every minute');
  }

  if (dom !== '*') parts.push(explainField(dom!, 'dom'));
  if (month !== '*') parts.push(explainField(month!, 'month'));
  if (dow !== '*') parts.push(explainField(dow!, 'dow'));

  const summary = parts.filter(Boolean).join(', ');
  return {
    summary,
    fields: { minute, hour, day_of_month: dom, month, day_of_week: dow },
    expression: expr,
  };
}

// ──────────────────────────────────────────────────────────────────────
// week_number_calculator — ISO 8601 + US week numbers for a given date.
// ──────────────────────────────────────────────────────────────────────
function isoWeekNumber(d: Date): { week: number; year: number } {
  // ISO 8601: Week 1 contains the first Thursday of the year.
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { week, year: date.getUTCFullYear() };
}
function usWeekNumber(d: Date): number {
  // US: Week starts Sunday, week 1 contains Jan 1.
  const start = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const daysSince = (d.getTime() - start.getTime()) / 86400000;
  return Math.floor((daysSince + start.getUTCDay()) / 7) + 1;
}
function weekNumberCalculator(inputs: RunInputs): RunOutputs {
  const dateStr = asString(inputs.date, '').trim();
  if (!dateStr) throw new ValidationError(`Input 'date' is required (YYYY-MM-DD).`);
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) throw new ValidationError(`Invalid date: ${dateStr}`);
  const iso = isoWeekNumber(date);
  const us = usWeekNumber(date);
  // Day of year
  const start = new Date(Date.UTC(date.getUTCFullYear(), 0, 0));
  const dayOfYear = Math.floor((date.getTime() - start.getTime()) / 86400000);
  // Days remaining
  const yearEnd = new Date(Date.UTC(date.getUTCFullYear(), 11, 31));
  const daysRemaining = Math.floor((yearEnd.getTime() - date.getTime()) / 86400000);
  // Weeks in year (ISO)
  const lastIso = isoWeekNumber(new Date(Date.UTC(date.getUTCFullYear(), 11, 28)));
  return {
    date: dateStr,
    iso_week: iso.week,
    iso_week_year: iso.year,
    iso_format: `${iso.year}-W${String(iso.week).padStart(2, '0')}`,
    us_week: us,
    day_of_year: dayOfYear,
    days_remaining_in_year: daysRemaining,
    day_of_week: date.toLocaleDateString('en-US', { weekday: 'long' }),
    weeks_in_year: lastIso.week,
    quarter: Math.floor(date.getUTCMonth() / 3) + 1,
  };
}

// ──────────────────────────────────────────────────────────────────────
// working_hours_calculator — hours/days between two dates, excluding
// weekends and (optionally) supplied holidays.
// ──────────────────────────────────────────────────────────────────────
function workingHoursCalculator(inputs: RunInputs): RunOutputs {
  const startStr = asString(inputs.start, '').trim();
  const endStr = asString(inputs.end, '').trim();
  if (!startStr || !endStr) throw new ValidationError(`Inputs 'start' and 'end' are required (YYYY-MM-DD).`);
  const start = new Date(startStr);
  const end = new Date(endStr);
  if (isNaN(start.getTime()) || isNaN(end.getTime())) throw new ValidationError(`Invalid dates.`);
  if (end < start) throw new ValidationError(`end must be on or after start.`);

  const hoursPerDay = Math.max(1, Math.min(24, asNumber(inputs.hours_per_day, 8)));
  const holidayList = asString(inputs.holidays, '').split(/[\s,;\n]+/).filter(Boolean);
  const holidays = new Set(holidayList);

  let totalDays = 0;
  let workingDays = 0;
  let weekendDays = 0;
  let holidayDays = 0;
  // Iterate in UTC throughout. A `type="date"` value parses to UTC midnight, so
  // using LOCAL getDay()/setDate() (as before) shifted the weekday by one for
  // any user at a negative UTC offset (all of the Americas), miscounting
  // weekends/holidays. getUTCDay + toISOString (also UTC) are now consistent.
  const cursor = new Date(start);
  while (cursor <= end) {
    totalDays++;
    const day = cursor.getUTCDay();
    const iso = cursor.toISOString().slice(0, 10);
    if (day === 0 || day === 6) weekendDays++;
    else if (holidays.has(iso)) holidayDays++;
    else workingDays++;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  const workingHours = workingDays * hoursPerDay;
  return {
    start: startStr,
    end: endStr,
    total_days: totalDays,
    working_days: workingDays,
    weekend_days: weekendDays,
    holiday_days: holidayDays,
    hours_per_day: hoursPerDay,
    working_hours: workingHours,
    holidays_count: holidays.size,
  };
}

// ──────────────────────────────────────────────────────────────────────
// meeting_time_planner — find common business hours across timezones.
// Inputs: zones (comma-separated IANA), date (YYYY-MM-DD), work_start, work_end.
// Returns an hour-by-hour grid showing local time in each zone for every UTC hour.
// ──────────────────────────────────────────────────────────────────────
function meetingTimePlanner(inputs: RunInputs): RunOutputs {
  const zonesRaw = asString(inputs.zones, '').trim();
  if (!zonesRaw) throw new ValidationError(`Input 'zones' is required (comma-separated IANA names).`);
  const zones = zonesRaw.split(/[,\s;\n]+/).map((s) => s.trim()).filter(Boolean);
  const dateStr = asString(inputs.date, '').trim();
  if (!dateStr) throw new ValidationError(`Input 'date' is required (YYYY-MM-DD).`);
  const workStart = Math.max(0, Math.min(23, asNumber(inputs.work_start, 9)));
  const workEnd = Math.max(workStart + 1, Math.min(24, asNumber(inputs.work_end, 18)));

  // Build 24 UTC hour slots
  const slots: Array<{ utc_hour: number; per_zone: Array<{ zone: string; local_time: string; in_work_hours: boolean }>; overlap_count: number }> = [];
  for (let h = 0; h < 24; h++) {
    const utcDate = new Date(`${dateStr}T${String(h).padStart(2, '0')}:00:00Z`);
    if (isNaN(utcDate.getTime())) throw new ValidationError(`Invalid date.`);
    const perZone = zones.map((zone) => {
      let local: string;
      let hourLocal: number;
      try {
        const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short' }).formatToParts(utcDate);
        const hh = parts.find((p) => p.type === 'hour')?.value ?? '00';
        const mm = parts.find((p) => p.type === 'minute')?.value ?? '00';
        const wd = parts.find((p) => p.type === 'weekday')?.value ?? '';
        local = `${wd} ${hh}:${mm}`;
        hourLocal = Number(hh);
      } catch {
        local = `(invalid: ${zone})`;
        hourLocal = -1;
      }
      const inWork = hourLocal >= workStart && hourLocal < workEnd;
      return { zone, local_time: local, in_work_hours: inWork };
    });
    const overlap = perZone.filter((z) => z.in_work_hours).length;
    slots.push({ utc_hour: h, per_zone: perZone, overlap_count: overlap });
  }
  const maxOverlap = Math.max(...slots.map((s) => s.overlap_count));
  const bestSlots = slots.filter((s) => s.overlap_count === maxOverlap && maxOverlap > 0);
  return {
    zones,
    date: dateStr,
    work_window: `${String(workStart).padStart(2, '0')}:00 – ${String(workEnd).padStart(2, '0')}:00 local`,
    slots,
    best_overlap_count: maxOverlap,
    best_slots_utc: bestSlots.map((s) => s.utc_hour),
  };
}

// ──────────────────────────────────────────────────────────────────────
// Dispatch.
// ──────────────────────────────────────────────────────────────────────

type ToolHandler = (inputs: RunInputs) => RunOutputs;

const HANDLERS: Record<string, ToolHandler> = {
  'time_date.unix_timestamp_converter': unixTimestampConverter,
  'time_date.timezone_converter': timezoneConverter,
  'time_date.date_difference': dateDifference,
  'time_date.iso_date_formatter': isoDateFormatter,
  'time_date.age_calculator': ageCalculator,
  'time_date.cron_explain': cronExplain,
  'time_date.week_number_calculator': weekNumberCalculator,
  'time_date.working_hours_calculator': workingHoursCalculator,
  'time_date.meeting_time_planner': meetingTimePlanner,
};

export const TIME_DATE_RUNNER_TOOL_IDS: readonly string[] = Object.freeze(Object.keys(HANDLERS));

function utf8ByteLength(value: unknown): number {
  try { return new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value ?? null)).length; }
  catch { return 0; }
}
function makeRunId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const RUNNER_KEY = 'time-date-runner';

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
      errorMessage: `time-date-runner does not handle tool '${toolId}'`,
      durationMs: performance.now() - start,
    };
    telemetry.toolRunFailed({ runId, toolId, toolSlug, userId, isAnonymous, durationMs: result.durationMs, errorCode: result.errorCode, errorMessage: result.errorMessage });
    return result;
  }
  try {
    const outputs = handler(opts.inputs);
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

export const timeDateRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['time_date']),
  run,
};

export default timeDateRunner;
