// Networking runner (RUNNER-networking-runner — phase-5).
//
// Dispatches 6 pure-JS networking tools that don't need server-side
// resolution. The DNS/whois/IP-lookup/port-checker tools are gated
// behind a server-side runner that lands later.
//
// Tools shipped:
//   1. networking.url_parser           — URL → { protocol, host, port, path, query, hash, ... }
//   2. networking.url_builder          — pieces → URL
//   3. networking.query_string_parser  — ?a=1&b=2 → { a: '1', b: '2' }
//   4. networking.url_extractor        — text blob → array of URLs
//   5. networking.subnet_calculator    — CIDR → network/broadcast/host range/mask
//   6. networking.ipv4_to_ipv6         — IPv4 → IPv4-mapped IPv6 (::ffff:a.b.c.d) + 6to4 prefix

import { telemetry } from '@/lib/telemetry';
import type {
  RunFailure, RunOptions, RunResult, RunSuccess, RunnerModule, RunInputs, RunOutputs,
} from './types';

class ValidationError extends Error {
  constructor(message: string) { super(message); this.name = 'ValidationError'; }
}

function asString(v: unknown, dflt: string): string { return typeof v === 'string' ? v : dflt; }
function requireString(inputs: RunInputs, key: string): string {
  const v = inputs[key];
  if (typeof v !== 'string' || v.length === 0) throw new ValidationError(`Input '${key}' must be a non-empty string`);
  return v;
}
function asBool(v: unknown, dflt: boolean): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') return v === 'true' || v === '1';
  return dflt;
}

// ──────────────────────────────────────────────────────────────────────
// 1. url_parser — URL → components.
// ──────────────────────────────────────────────────────────────────────
function urlParser(inputs: RunInputs): RunOutputs {
  const raw = requireString(inputs, 'url');
  let u: URL;
  try { u = new URL(raw); } catch { throw new ValidationError(`'${raw}' is not a valid URL`); }
  const params: Record<string, string | string[]> = {};
  for (const [k, v] of u.searchParams) {
    const existing = params[k];
    if (existing === undefined) params[k] = v;
    else if (Array.isArray(existing)) existing.push(v);
    else params[k] = [existing, v];
  }
  return {
    href: u.href,
    protocol: u.protocol.replace(/:$/, ''),
    username: u.username,
    password: u.password,
    host: u.host,
    hostname: u.hostname,
    port: u.port,
    pathname: u.pathname,
    search: u.search,
    hash: u.hash,
    origin: u.origin,
    params,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 2. url_builder — components → URL.
// ──────────────────────────────────────────────────────────────────────
function urlBuilder(inputs: RunInputs): RunOutputs {
  const protocol = asString(inputs.protocol, 'https').replace(/:$/, '');
  const host = requireString(inputs, 'host');
  const port = asString(inputs.port, '');
  const path = asString(inputs.path, '/');
  const hash = asString(inputs.hash, '');
  const paramsRaw = inputs.params;
  const username = asString(inputs.username, '');
  const password = asString(inputs.password, '');

  // Build base URL via the URL ctor for correctness.
  const portPart = port ? `:${port}` : '';
  const auth = username ? (password ? `${encodeURIComponent(username)}:${encodeURIComponent(password)}@` : `${encodeURIComponent(username)}@`) : '';
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const base = `${protocol}://${auth}${host}${portPart}${normalizedPath}`;
  let u: URL;
  try { u = new URL(base); } catch { throw new ValidationError(`Cannot assemble URL from given parts`); }

  if (paramsRaw && typeof paramsRaw === 'object' && !Array.isArray(paramsRaw)) {
    for (const [k, v] of Object.entries(paramsRaw as Record<string, unknown>)) {
      if (Array.isArray(v)) for (const item of v) u.searchParams.append(k, String(item));
      else if (v !== undefined && v !== null) u.searchParams.append(k, String(v));
    }
  }
  if (hash) u.hash = hash.startsWith('#') ? hash : `#${hash}`;
  return { url: u.href };
}

// ──────────────────────────────────────────────────────────────────────
// 3. query_string_parser — ?a=1&b=2&a=3 → { a: ['1','3'], b: '2' }
// ──────────────────────────────────────────────────────────────────────
function queryStringParser(inputs: RunInputs): RunOutputs {
  const raw = requireString(inputs, 'query');
  const stripped = raw.replace(/^[?#]/, '');
  const params = new URLSearchParams(stripped);
  const result: Record<string, string | string[]> = {};
  for (const [k, v] of params) {
    const existing = result[k];
    if (existing === undefined) result[k] = v;
    else if (Array.isArray(existing)) existing.push(v);
    else result[k] = [existing, v];
  }
  return {
    params: result,
    count: [...params.keys()].length,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 4. url_extractor — pull all URLs out of a text blob.
//    Uses an RFC-leaning regex that handles http(s)/ftp/mailto schemes.
// ──────────────────────────────────────────────────────────────────────
const URL_REGEX = /\b((?:https?|ftp):\/\/[^\s<>"'`{}|\\^[\]]+|mailto:[^\s<>"']+|www\.[^\s<>"'`{}|\\^[\]]+)/gi;
function urlExtractor(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const unique = asBool(inputs.unique, true);
  const matches = [...text.matchAll(URL_REGEX)].map((m) => m[1]!.replace(/[.,;:!?)\]'"]+$/, ''));
  const out = unique ? [...new Set(matches)] : matches;
  return { urls: out, count: out.length };
}

// ──────────────────────────────────────────────────────────────────────
// 5. subnet_calculator — IPv4 CIDR → network details.
// ──────────────────────────────────────────────────────────────────────
function ipToInt(ip: string): number {
  const parts = ip.split('.');
  if (parts.length !== 4) throw new ValidationError(`Invalid IPv4 address '${ip}'`);
  let n = 0;
  for (const p of parts) {
    const o = Number(p);
    if (!Number.isInteger(o) || o < 0 || o > 255) throw new ValidationError(`Invalid IPv4 octet '${p}'`);
    n = (n << 8 | o) >>> 0;
  }
  return n;
}
function intToIp(n: number): string {
  return `${(n >>> 24) & 0xff}.${(n >>> 16) & 0xff}.${(n >>> 8) & 0xff}.${n & 0xff}`;
}
function subnetCalculator(inputs: RunInputs): RunOutputs {
  const cidr = requireString(inputs, 'cidr');
  const m = cidr.match(/^(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})\/(\d{1,2})$/);
  if (!m) throw new ValidationError(`'${cidr}' is not a valid CIDR notation (e.g., 192.168.1.0/24)`);
  const prefix = Number(m[2]);
  if (prefix < 0 || prefix > 32) throw new ValidationError(`Prefix length must be 0..32 (got ${prefix})`);
  const ipInt = ipToInt(m[1]!);
  const maskInt = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
  const networkInt = (ipInt & maskInt) >>> 0;
  const broadcastInt = (networkInt | (~maskInt >>> 0)) >>> 0;
  const totalHosts = prefix >= 31 ? (prefix === 32 ? 1 : 2) : (broadcastInt - networkInt - 1);
  const firstHost = prefix >= 31 ? networkInt : networkInt + 1;
  const lastHost = prefix >= 31 ? broadcastInt : broadcastInt - 1;
  return {
    network: intToIp(networkInt),
    broadcast: intToIp(broadcastInt),
    netmask: intToIp(maskInt),
    wildcard: intToIp((~maskInt) >>> 0),
    first_host: intToIp(firstHost),
    last_host: intToIp(lastHost),
    prefix,
    total_hosts: totalHosts,
    cidr,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 6. ipv4_to_ipv6 — IPv4-mapped IPv6 + 6to4 prefix.
// ──────────────────────────────────────────────────────────────────────
function ipv4ToIpv6(inputs: RunInputs): RunOutputs {
  const ip = requireString(inputs, 'ipv4');
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) throw new ValidationError(`'${ip}' is not a valid IPv4 address`);
  const octets = m.slice(1, 5).map(Number);
  for (const o of octets) {
    if (o < 0 || o > 255 || !Number.isInteger(o)) throw new ValidationError(`Octet '${o}' out of range`);
  }
  const hex = octets.map((o) => o.toString(16).padStart(2, '0'));
  const mapped = `::ffff:${hex[0]}${hex[1]}:${hex[2]}${hex[3]}`;
  const mappedDecimal = `::ffff:${octets[0]}.${octets[1]}.${octets[2]}.${octets[3]}`;
  const sixToFour = `2002:${hex[0]}${hex[1]}:${hex[2]}${hex[3]}::`;
  return {
    ipv4_mapped: mapped,
    ipv4_mapped_decimal: mappedDecimal,
    six_to_four_prefix: sixToFour,
    input: ip,
  };
}

// ──────────────────────────────────────────────────────────────────────
// Dispatch.
// ──────────────────────────────────────────────────────────────────────

type ToolHandler = (inputs: RunInputs) => RunOutputs;

const HANDLERS: Record<string, ToolHandler> = {
  'networking.url_parser': urlParser,
  'networking.url_builder': urlBuilder,
  'networking.query_string_parser': queryStringParser,
  'networking.url_extractor': urlExtractor,
  'networking.subnet_calculator': subnetCalculator,
  'networking.ipv4_to_ipv6': ipv4ToIpv6,
};

export const NETWORKING_RUNNER_TOOL_IDS: readonly string[] = Object.freeze(Object.keys(HANDLERS));

function utf8ByteLength(value: unknown): number {
  try { return new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value ?? null)).length; }
  catch { return 0; }
}
function makeRunId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const RUNNER_KEY = 'networking-runner';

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
      errorMessage: `networking-runner does not handle tool '${toolId}'`,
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

export const networkingRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['networking']),
  run,
};

export default networkingRunner;
