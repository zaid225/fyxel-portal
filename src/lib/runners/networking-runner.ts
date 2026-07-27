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
function asNumber(v: unknown, dflt: number): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return dflt;
}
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
    // `count` is the total number of key=value pairs (repeats included);
    // `unique_keys` matches the deduped `params` object so the two agree.
    count: [...params.keys()].length,
    unique_keys: Object.keys(result).length,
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
// 7. dns_lookup — DNS over HTTPS via Cloudflare's 1.1.1.1 DoH endpoint.
//    Works on Workers (fetch-only, no UDP socket).
// ──────────────────────────────────────────────────────────────────────
const DNS_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'SOA', 'CAA', 'SRV'] as const;
type DnsType = (typeof DNS_TYPES)[number];

interface DohAnswer { name: string; type: number; TTL: number; data: string; }
interface DohResponse { Status: number; Answer?: DohAnswer[]; Authority?: DohAnswer[]; Question?: Array<{ name: string; type: number }>; }
const DNS_TYPE_CODES: Record<DnsType, number> = {
  A: 1, NS: 2, CNAME: 5, SOA: 6, MX: 15, TXT: 16, AAAA: 28, SRV: 33, CAA: 257,
};
const DNS_TYPE_NAMES: Record<number, string> = Object.fromEntries(
  Object.entries(DNS_TYPE_CODES).map(([k, v]) => [v, k]),
);

async function dnsLookup(inputs: RunInputs): Promise<RunOutputs> {
  const name = requireString(inputs, 'name').trim().toLowerCase();
  if (!/^[a-z0-9._-]+$/.test(name)) {
    throw new ValidationError(`Invalid hostname '${name}' — only letters, digits, dot, dash, underscore allowed`);
  }
  const typeRaw = asString(inputs.type, 'A').toUpperCase();
  const type = (DNS_TYPES as readonly string[]).includes(typeRaw) ? (typeRaw as DnsType) : 'A';

  let dohRes: Response;
  try {
    dohRes = await fetch(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`,
      { headers: { 'Accept': 'application/dns-json' } },
    );
  } catch (e) {
    throw new ValidationError(`DoH fetch failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!dohRes.ok) throw new ValidationError(`DoH returned HTTP ${dohRes.status}`);
  const json = (await dohRes.json()) as DohResponse;
  if (json.Status !== 0) {
    // RFC 8484 status codes: 3 = NXDOMAIN, 2 = SERVFAIL, etc.
    const statusNames: Record<number, string> = { 1: 'FORMERR', 2: 'SERVFAIL', 3: 'NXDOMAIN', 4: 'NOTIMP', 5: 'REFUSED' };
    throw new ValidationError(`DNS query failed: ${statusNames[json.Status] ?? `status ${json.Status}`}`);
  }
  const answers = (json.Answer ?? []).map((a) => ({
    name: a.name,
    type: DNS_TYPE_NAMES[a.type] ?? String(a.type),
    ttl: a.TTL,
    data: a.data,
  }));
  return {
    query: name,
    query_type: type,
    answers,
    count: answers.length,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 8. whois_lookup — RDAP (Registration Data Access Protocol).
//
// rdap.org auto-bootstraps via IANA so a single endpoint covers .com,
// .net, .io, country TLDs, etc. Returns RFC 7483 JSON with `events`,
// `entities`, `nameservers`, `status`.
// ──────────────────────────────────────────────────────────────────────
interface RdapEvent { eventAction: string; eventDate: string; }
interface RdapEntity { roles?: string[]; vcardArray?: unknown; handle?: string; }
interface RdapNameserver { ldhName?: string; }
interface RdapResponse {
  ldhName?: string;
  handle?: string;
  status?: string[];
  events?: RdapEvent[];
  entities?: RdapEntity[];
  nameservers?: RdapNameserver[];
  notices?: Array<{ title?: string; description?: string[] }>;
  errorCode?: number;
  title?: string;
  description?: string[];
}

// Extract a flat field from vCard4 array (RFC 6350 — wire format used
// inside RDAP entities). The array looks like:
//   ['vcard', [['version', {}, 'text', '4.0'], ['fn', {}, 'text', 'NAME'], …]]
function vcardField(vcardArray: unknown, name: string): string | null {
  if (!Array.isArray(vcardArray) || vcardArray.length < 2) return null;
  const props = vcardArray[1];
  if (!Array.isArray(props)) return null;
  for (const p of props) {
    if (!Array.isArray(p) || p.length < 4) continue;
    if (p[0] === name) return String(p[3]);
  }
  return null;
}

async function whoisLookup(inputs: RunInputs): Promise<RunOutputs> {
  const domain = requireString(inputs, 'domain').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) {
    throw new ValidationError(`Invalid domain '${domain}' — expected something like example.com`);
  }
  let res: Response;
  try {
    res = await fetch(`https://rdap.org/domain/${encodeURIComponent(domain)}`, {
      headers: { 'Accept': 'application/rdap+json' },
    });
  } catch (e) {
    throw new ValidationError(`RDAP fetch failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (res.status === 404) throw new ValidationError(`Domain '${domain}' not found in any RDAP registry`);
  if (!res.ok) throw new ValidationError(`RDAP returned HTTP ${res.status}`);
  const json = (await res.json()) as RdapResponse;

  // Flatten common fields the UI cares about.
  const events: Record<string, string> = {};
  for (const e of json.events ?? []) {
    if (e.eventAction && e.eventDate) events[e.eventAction] = e.eventDate;
  }
  const registrant: Record<string, string | null> = {};
  const registrar: Record<string, string | null> = {};
  for (const ent of json.entities ?? []) {
    const roles = ent.roles ?? [];
    if (roles.includes('registrant')) {
      registrant.name = vcardField(ent.vcardArray, 'fn');
      registrant.org = vcardField(ent.vcardArray, 'org');
      registrant.email = vcardField(ent.vcardArray, 'email');
      registrant.handle = ent.handle ?? null;
    }
    if (roles.includes('registrar')) {
      registrar.name = vcardField(ent.vcardArray, 'fn');
      registrar.handle = ent.handle ?? null;
    }
  }
  const nameservers = (json.nameservers ?? [])
    .map((ns) => ns.ldhName)
    .filter((s): s is string => typeof s === 'string')
    .map((s) => s.toLowerCase());

  return {
    domain: json.ldhName ?? domain,
    handle: json.handle ?? null,
    status: json.status ?? [],
    events,
    registrant: Object.values(registrant).some((v) => v) ? registrant : null,
    registrar: Object.values(registrar).some((v) => v) ? registrar : null,
    nameservers,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 9. ip_lookup — RDAP for IP addresses (routes to ARIN/RIPE/APNIC/etc).
// ──────────────────────────────────────────────────────────────────────
interface RdapIpResponse {
  startAddress?: string;
  endAddress?: string;
  handle?: string;
  name?: string;
  country?: string;
  type?: string;
  cidr0_cidrs?: Array<{ v4prefix?: string; v6prefix?: string; length: number }>;
  ipVersion?: string;
  status?: string[];
  events?: RdapEvent[];
  entities?: RdapEntity[];
  notices?: Array<{ title?: string }>;
}

async function ipLookup(inputs: RunInputs): Promise<RunOutputs> {
  const ip = requireString(inputs, 'ip').trim();
  // Lenient validation — IPv4 dotted-quad or IPv6 (contains ':') accepted.
  const isIpv4 = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(ip);
  const isIpv6 = /:/.test(ip) && /^[0-9a-fA-F:]+$/.test(ip.replace(/::/, ':'));
  if (!isIpv4 && !isIpv6) throw new ValidationError(`'${ip}' is not a valid IPv4 or IPv6 address`);
  let res: Response;
  try {
    res = await fetch(`https://rdap.org/ip/${encodeURIComponent(ip)}`, {
      headers: { 'Accept': 'application/rdap+json' },
    });
  } catch (e) {
    throw new ValidationError(`RDAP fetch failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (res.status === 404) throw new ValidationError(`No RDAP record for '${ip}'`);
  if (!res.ok) throw new ValidationError(`RDAP returned HTTP ${res.status}`);
  const json = (await res.json()) as RdapIpResponse;

  const events: Record<string, string> = {};
  for (const e of json.events ?? []) {
    if (e.eventAction && e.eventDate) events[e.eventAction] = e.eventDate;
  }
  // Pick a primary entity (registrant or admin) for org name.
  let orgName: string | null = null;
  for (const ent of json.entities ?? []) {
    const fn = vcardField(ent.vcardArray, 'fn');
    if (fn && !orgName) orgName = fn;
  }
  const cidrs = (json.cidr0_cidrs ?? [])
    .map((c) => c.v4prefix ? `${c.v4prefix}/${c.length}` : c.v6prefix ? `${c.v6prefix}/${c.length}` : null)
    .filter((s): s is string => typeof s === 'string');
  return {
    ip,
    start_address: json.startAddress ?? null,
    end_address: json.endAddress ?? null,
    handle: json.handle ?? null,
    name: json.name ?? null,
    country: json.country ?? null,
    type: json.type ?? null,
    ip_version: json.ipVersion ?? (isIpv4 ? 'v4' : 'v6'),
    status: json.status ?? [],
    events,
    cidrs,
    organization: orgName,
  };
}

// ──────────────────────────────────────────────────────────────────────
// email_extractor — find all email addresses in pasted text.
// ──────────────────────────────────────────────────────────────────────
function emailExtractor(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const matches = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) ?? [];
  const unique = [...new Set(matches.map((m) => m.toLowerCase()))];
  // Domain grouping
  const byDomain: Record<string, string[]> = {};
  for (const e of unique) {
    const domain = e.split('@')[1]!;
    (byDomain[domain] ||= []).push(e);
  }
  return {
    count: matches.length,
    unique_count: unique.length,
    emails: unique,
    by_domain: byDomain,
    output: unique.join('\n'),
  };
}

// ──────────────────────────────────────────────────────────────────────
// domain_extractor — extract domain names from text or URLs.
// ──────────────────────────────────────────────────────────────────────
function domainExtractor(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  // URLs first
  const urlRe = /https?:\/\/([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})(?:[/?#]|$)/g;
  const fromUrls: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = urlRe.exec(text)) !== null) fromUrls.push(m[1]!.toLowerCase());
  // Bare domains (heuristic — not in email, not in URL)
  const bareRe = /\b([a-z0-9][a-z0-9-]{0,62}\.[a-z]{2,})\b/gi;
  const fromBare: string[] = [];
  while ((m = bareRe.exec(text)) !== null) {
    const d = m[1]!.toLowerCase();
    if (!d.match(/^\d+\.\d+$/)) fromBare.push(d); // skip version numbers like 1.0
  }
  const all = [...new Set([...fromUrls, ...fromBare])];
  return {
    count: all.length,
    domains: all,
    from_urls: [...new Set(fromUrls)],
    output: all.join('\n'),
  };
}

// ──────────────────────────────────────────────────────────────────────
// href_extractor — pull <a href="..."> values from pasted HTML.
// ──────────────────────────────────────────────────────────────────────
function hrefExtractor(inputs: RunInputs): RunOutputs {
  const html = requireString(inputs, 'html');
  const re = /<a\s[^>]*href=["']([^"']+)["'][^>]*>/gi;
  const refs: Array<{ href: string; absolute: boolean; protocol: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const href = m[1]!;
    const absolute = /^[a-z]+:\/\//i.test(href) || href.startsWith('//');
    let protocol = '';
    const pm = href.match(/^([a-z]+):/i);
    if (pm) protocol = pm[1]!.toLowerCase();
    else if (href.startsWith('//')) protocol = 'protocol-relative';
    else if (href.startsWith('/')) protocol = 'root-relative';
    else if (href.startsWith('#')) protocol = 'fragment';
    else if (href.startsWith('mailto:')) protocol = 'mailto';
    else protocol = 'relative';
    refs.push({ href, absolute, protocol });
  }
  return {
    count: refs.length,
    unique_count: new Set(refs.map((r) => r.href)).size,
    refs,
    output: refs.map((r) => r.href).join('\n'),
  };
}

// ──────────────────────────────────────────────────────────────────────
// ip_format_converter — IPv4 between dotted-decimal / int / binary / hex.
// ──────────────────────────────────────────────────────────────────────
function ipFormatConverter(inputs: RunInputs): RunOutputs {
  const raw = requireString(inputs, 'ip').trim();
  // Parse from any format
  let octets: number[] | null = null;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(raw)) {
    octets = raw.split('.').map(Number);
  } else if (/^\d+$/.test(raw)) {
    const n = BigInt(raw);
    if (n > 4294967295n) throw new ValidationError('Integer exceeds IPv4 range.');
    octets = [Number((n >> 24n) & 0xffn), Number((n >> 16n) & 0xffn), Number((n >> 8n) & 0xffn), Number(n & 0xffn)];
  } else if (/^0x[0-9a-f]{8}$/i.test(raw)) {
    const n = parseInt(raw, 16);
    octets = [(n >> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
  } else if (/^[01]{32}$/.test(raw)) {
    octets = [parseInt(raw.slice(0, 8), 2), parseInt(raw.slice(8, 16), 2), parseInt(raw.slice(16, 24), 2), parseInt(raw.slice(24, 32), 2)];
  } else {
    throw new ValidationError(`Invalid IP. Accepted formats: dotted-decimal (192.168.1.1), integer (3232235777), hex (0xC0A80101), 32-bit binary.`);
  }
  if (octets.some((o) => o < 0 || o > 255)) throw new ValidationError('Octets out of range 0-255.');
  const dotted = octets.join('.');
  // Apply >>>0 to the WHOLE expression — applying it only to the first shift let
  // the subsequent `|` ops run JS ToInt32, so any IP >= 128.x.x.x (e.g. the
  // default 192.168.1.1) came out NEGATIVE with a "0x-..." hex string.
  const integer = ((octets[0]! << 24) | (octets[1]! << 16) | (octets[2]! << 8) | octets[3]!) >>> 0;
  const hex = '0x' + integer.toString(16).toUpperCase().padStart(8, '0');
  const binary = octets.map((o) => o.toString(2).padStart(8, '0')).join('.');
  return {
    input: raw,
    dotted_decimal: dotted,
    integer,
    hex,
    binary,
    binary_packed: binary.replace(/\./g, ''),
    octets,
  };
}

// ──────────────────────────────────────────────────────────────────────
// random_mac_generator — generate a random locally-administered MAC.
// ──────────────────────────────────────────────────────────────────────
function randomMacGenerator(inputs: RunInputs): RunOutputs {
  const count = Math.max(1, Math.min(100, asNumber(inputs.count, 1)));
  const sep = asString(inputs.separator, ':');
  const isLocallyAdministered = inputs.locally_administered !== false;
  const macs: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = new Uint8Array(6);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
    else for (let j = 0; j < 6; j++) bytes[j] = Math.floor(Math.random() * 256);
    // Set the locally-administered bit (b1) on the first octet; clear multicast (b0)
    if (isLocallyAdministered) {
      bytes[0] = (bytes[0]! | 0b00000010) & 0b11111110;
    }
    macs.push(Array.from(bytes).map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(sep));
  }
  return { count, macs, mac: macs[0], output: macs.join('\n'), separator: sep };
}

// ──────────────────────────────────────────────────────────────────────
// url_validator_bulk — validate many URLs against RFC 3986 + reachability hints.
// ──────────────────────────────────────────────────────────────────────
function urlValidatorBulk(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'urls');
  const urls = text.split(/[\s,;\n]+/).filter(Boolean);
  const results = urls.map((u) => {
    try {
      const parsed = new URL(u);
      return {
        input: u, valid: true,
        protocol: parsed.protocol.replace(':', ''),
        host: parsed.host,
        path: parsed.pathname,
        is_https: parsed.protocol === 'https:',
        is_localhost: parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1',
      };
    } catch (e) {
      return { input: u, valid: false, reason: e instanceof Error ? e.message : String(e) };
    }
  });
  const valid = results.filter((r) => r.valid).length;
  return {
    count: urls.length,
    valid_count: valid,
    invalid_count: urls.length - valid,
    results,
    https_count: results.filter((r) => r.valid && r.is_https).length,
  };
}

// ──────────────────────────────────────────────────────────────────────
// mac_address_lookup — return OUI (organizationally unique identifier).
// Uses a small built-in OUI table for common vendors; full DB is server-bound.
// ──────────────────────────────────────────────────────────────────────
const OUI_TABLE: Record<string, string> = {
  '00:00:0C': 'Cisco Systems',
  '00:50:56': 'VMware',
  '08:00:27': 'Oracle VirtualBox',
  '52:54:00': 'QEMU/KVM',
  '00:1B:21': 'Intel',
  '00:1C:42': 'Parallels',
  '00:0C:29': 'VMware',
  '00:05:69': 'VMware',
  '3C:5A:B4': 'Google',
  'AC:DE:48': 'Private',
  'B8:27:EB': 'Raspberry Pi',
  'DC:A6:32': 'Raspberry Pi',
  'E4:5F:01': 'Raspberry Pi',
  '00:16:3E': 'Xen / Linux',
  'F8:E7:1E': 'Ruckus Wireless',
  '00:1D:0F': 'TP-LINK',
  '00:25:00': 'Apple',
  '00:0A:95': 'Apple',
  'B8:09:8A': 'Apple',
  'F0:18:98': 'Apple',
};
function macAddressLookup(inputs: RunInputs): RunOutputs {
  const raw = requireString(inputs, 'mac').toUpperCase().replace(/[-]/g, ':');
  if (!/^[0-9A-F]{2}(:[0-9A-F]{2}){5}$/.test(raw)) {
    throw new ValidationError('Invalid MAC. Use AA:BB:CC:DD:EE:FF or AA-BB-CC-DD-EE-FF.');
  }
  const oui = raw.slice(0, 8); // First 3 octets
  const vendor = OUI_TABLE[oui] ?? null;
  const firstOctet = parseInt(raw.slice(0, 2), 16);
  const isMulticast = (firstOctet & 0b00000001) === 0b00000001;
  const isLocallyAdministered = (firstOctet & 0b00000010) === 0b00000010;
  return {
    mac: raw,
    oui,
    nic_specific: raw.slice(9),
    vendor: vendor ?? 'Unknown (offline OUI DB has limited entries — try ieee.org/oui)',
    is_multicast: isMulticast,
    is_unicast: !isMulticast,
    is_locally_administered: isLocallyAdministered,
    is_globally_unique: !isLocallyAdministered,
  };
}

// ──────────────────────────────────────────────────────────────────────
// ssl_cert_decoder — parse a PEM-encoded X.509 certificate client-side
// via pkijs/asn1js. Returns subject, issuer, validity, public key, SANs,
// fingerprint, and the full ASN.1 dump.
// ──────────────────────────────────────────────────────────────────────
async function sslCertDecoder(inputs: RunInputs): Promise<RunOutputs> {
  const pem = requireString(inputs, 'pem').trim();
  // Strip PEM headers + whitespace; decode base64 → DER bytes.
  const m = pem.match(/-----BEGIN CERTIFICATE-----\s*([\s\S]+?)\s*-----END CERTIFICATE-----/);
  const b64 = (m ? m[1]! : pem).replace(/[\s\r\n]+/g, '');
  let der: Uint8Array;
  try {
    const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
    der = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) der[i] = bin.charCodeAt(i);
  } catch (e) {
    throw new ValidationError(`Failed to decode base64: ${e instanceof Error ? e.message : String(e)}`);
  }
  const asn1Mod = await import('asn1js');
  const pkiMod = await import('pkijs');
  const asn1 = asn1Mod.fromBER(der.buffer.slice(der.byteOffset, der.byteOffset + der.byteLength) as ArrayBuffer);
  if (asn1.offset === -1) throw new ValidationError('Failed to parse certificate ASN.1');
  let cert: import('pkijs').Certificate;
  try {
    cert = new pkiMod.Certificate({ schema: asn1.result });
  } catch (e) {
    throw new ValidationError(`Not a valid X.509 certificate: ${e instanceof Error ? e.message : String(e)}`);
  }
  // Subject / Issuer — render the RDN sequence as CN=…, O=…, …
  function rdnToString(rdn: import('pkijs').RelativeDistinguishedNames): string {
    const oidNames: Record<string, string> = {
      '2.5.4.3': 'CN', '2.5.4.6': 'C', '2.5.4.7': 'L', '2.5.4.8': 'ST',
      '2.5.4.10': 'O', '2.5.4.11': 'OU', '1.2.840.113549.1.9.1': 'emailAddress',
    };
    return rdn.typesAndValues.map((tv) => {
      const oid = tv.type;
      const name = oidNames[oid] ?? oid;
      const value = (tv.value as unknown as { valueBlock: { value: string } }).valueBlock.value;
      return `${name}=${value}`;
    }).join(', ');
  }
  const subject = rdnToString(cert.subject);
  const issuer = rdnToString(cert.issuer);
  // Validity
  const notBefore = cert.notBefore.value;
  const notAfter = cert.notAfter.value;
  // Serial
  const serialBytes = new Uint8Array(cert.serialNumber.valueBlock.valueHexView);
  const serial = Array.from(serialBytes).map((b) => b.toString(16).padStart(2, '0')).join(':');
  // SHA-256 fingerprint
  let fingerprintSha256 = '(unavailable)';
  try {
    const digest = await crypto.subtle.digest('SHA-256', der.buffer.slice(der.byteOffset, der.byteOffset + der.byteLength) as ArrayBuffer);
    fingerprintSha256 = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join(':');
  } catch { /* SubtleCrypto unavailable */ }
  // Subject Alternative Names (extension OID 2.5.29.17)
  const sans: string[] = [];
  for (const ext of cert.extensions ?? []) {
    if (ext.extnID === '2.5.29.17') {
      try {
        const parsedSan = ext.parsedValue as { altNames?: Array<{ type: number; value: string }> } | undefined;
        for (const alt of parsedSan?.altNames ?? []) {
          if (alt.type === 2) sans.push(`DNS:${alt.value}`);
          else if (alt.type === 7) sans.push(`IP:${alt.value}`);
          else sans.push(`type${alt.type}:${String(alt.value)}`);
        }
      } catch { /* skip */ }
    }
  }
  // Signature algorithm
  const sigAlg = cert.signatureAlgorithm.algorithmId;
  // Public key info
  const pubKeyAlg = cert.subjectPublicKeyInfo.algorithm.algorithmId;

  const now = new Date();
  const isExpired = now > notAfter;
  const isNotYetValid = now < notBefore;
  const daysToExpiry = Math.round((notAfter.getTime() - now.getTime()) / 86400000);

  return {
    subject,
    issuer,
    serial_number: serial,
    not_before: notBefore.toISOString(),
    not_after: notAfter.toISOString(),
    days_to_expiry: daysToExpiry,
    is_expired: isExpired,
    is_not_yet_valid: isNotYetValid,
    is_valid: !isExpired && !isNotYetValid,
    fingerprint_sha256: fingerprintSha256,
    signature_algorithm: sigAlg,
    public_key_algorithm: pubKeyAlg,
    san_count: sans.length,
    subject_alt_names: sans.slice(0, 50),
    self_signed: subject === issuer,
    version: cert.version + 1,
  };
}

// ──────────────────────────────────────────────────────────────────────
// ssl_cert_format_converter — convert between PEM and DER (base64) forms.
// ──────────────────────────────────────────────────────────────────────
function sslCertFormatConverter(inputs: RunInputs): RunOutputs {
  const raw = requireString(inputs, 'input').trim();
  const target = asString(inputs.to, 'pem').toLowerCase();
  if (target !== 'pem' && target !== 'der') throw new ValidationError(`'to' must be 'pem' or 'der'.`);
  // Detect source: if it has PEM headers, treat as PEM; else as bare base64 DER.
  const pemMatch = raw.match(/-----BEGIN ([A-Z ]+)-----\s*([\s\S]+?)\s*-----END \1-----/);
  let label = 'CERTIFICATE';
  let body: string;
  if (pemMatch) {
    label = pemMatch[1]!;
    body = pemMatch[2]!.replace(/[\s\r\n]+/g, '');
  } else {
    // bare base64
    body = raw.replace(/[\s\r\n]+/g, '');
    // Validate it's base64
    if (!/^[A-Za-z0-9+/=]+$/.test(body)) {
      throw new ValidationError('Input is not PEM or base64 DER.');
    }
  }
  // Verify decode works
  try {
    const bin = typeof atob === 'function' ? atob(body) : Buffer.from(body, 'base64').toString('binary');
    if (bin.length === 0) throw new ValidationError('Empty payload.');
  } catch (e) {
    throw new ValidationError(`Invalid base64: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (target === 'pem') {
    // Re-wrap to 64-char lines
    const wrapped = body.match(/.{1,64}/g)?.join('\n') ?? '';
    const out = `-----BEGIN ${label}-----\n${wrapped}\n-----END ${label}-----\n`;
    return { output: out, format: 'pem', label, byte_size: out.length };
  }
  // DER target: return raw base64 with no wrapping
  return { output: body, format: 'der', label, byte_size: body.length };
}

// ──────────────────────────────────────────────────────────────────────
// Dispatch.
// ──────────────────────────────────────────────────────────────────────

type ToolHandler = (inputs: RunInputs) => RunOutputs | Promise<RunOutputs>;

const HANDLERS: Record<string, ToolHandler> = {
  'networking.url_parser': urlParser,
  'networking.url_builder': urlBuilder,
  'networking.query_string_parser': queryStringParser,
  'networking.url_extractor': urlExtractor,
  'networking.subnet_calculator': subnetCalculator,
  'networking.ipv4_to_ipv6': ipv4ToIpv6,
  'networking.dns_lookup': dnsLookup,
  'networking.whois_lookup': whoisLookup,
  'networking.ip_lookup': ipLookup,
  'networking.email_extractor': emailExtractor,
  'networking.domain_extractor': domainExtractor,
  'networking.href_extractor': hrefExtractor,
  'networking.ip_format_converter': ipFormatConverter,
  'networking.random_mac_generator': randomMacGenerator,
  'networking.url_validator_bulk': urlValidatorBulk,
  'networking.mac_address_lookup': macAddressLookup,
  'networking.ssl_cert_decoder': sslCertDecoder,
  'networking.ssl_cert_format_converter': sslCertFormatConverter,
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

export const networkingRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['networking']),
  run,
};

export default networkingRunner;
