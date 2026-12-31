// One sync backend for Gaia, VizieR and SIMBAD: TAP over POST /sync, or VizieR's ASU over GET; overflow refused by row count. See README.md#the-tap-backend.

import { parse } from 'csv-parse/sync';

import { readFitsTable } from './fits/fits-pure';

export interface TapMirror {
  readonly name: string;
  readonly url: string;
  /** `asu`: VizieR's ASU interface, asked for FITS, for a mirror that serves no TAP. */
  readonly protocol: 'tap' | 'asu';
  /** False until the live checks in README.md#the-tap-backend pass against it; a committed record it answered fails the suite. */
  readonly verified: boolean;
  /** Each table this mirror hosts under another name, keyed by its archive's name for it: the name a query is written in. */
  readonly tables?: Readonly<Record<string, string>>;
  /** The delays this mirror is retried on, a `TapQueueFull` included, instead of its archive's. */
  readonly retryDelaysMs?: readonly number[];
}

export interface TapArchive {
  readonly mirrors: readonly [TapMirror, ...TapMirror[]];
  /** What a TAP mirror is asked to answer in: `fits` where a text reply would round a stored double. */
  readonly format: 'csv' | 'fits';
  readonly retryDelaysMs: readonly number[];
  /** The delays a `TapQueueFull` is retried on instead of `retryDelaysMs`; an archive without them retries it as any other failure. */
  readonly queueFullDelaysMs?: readonly number[];
  readonly quote: (identifier: string) => string;
}

/** A query as an ASU mirror asks it: each archive column under the name it answers as, and `column=value` constraints. */
export interface AsuQuery {
  readonly source: string;
  readonly columns: readonly { readonly archive: string; readonly name: string }[];
  readonly constraints: Readonly<Record<string, string>>;
}

/** A query every mirror of its archive can send: ADQL for TAP, and the ASU form where the archive has an ASU mirror. */
export interface ArchiveQuery {
  readonly adql: string;
  readonly asu?: AsuQuery;
  /** The answered columns a FITS reply is read at their stored value. */
  readonly stored?: readonly string[];
}

const QUEUE_FULL_DELAYS_MS: readonly number[] = [2_000, 4_000, 8_000, 16_000, 32_000, 60_000, ...Array<number>(4).fill(120_000)];

const bare = (identifier: string): string => identifier;

export const GAIA_DR3_RELEASE = 'Gaia DR3';

/** The most rows a sliced Gaia pull puts in one slice: at LIMIT_HEADROOM 2 a slice asks 48,001 rows, inside ESA's hard output limit of 50,000. */
export const GAIA_SLICE_ROWS = 24_000;

/** An archive whose rows never change under a fixed id: what an incremental pull may ask. */
export interface FixedArchive extends TapArchive {
  readonly fixedRows: true;
}

export const GAIA: FixedArchive = {
  fixedRows: true,
  mirrors: [
    { name: 'ESA-sync', protocol: 'tap', verified: true, url: 'https://gea.esac.esa.int/tap-server/tap' },
    {
      name: 'ARI-sync', protocol: 'tap', verified: true, url: 'https://gaia.ari.uni-heidelberg.de/tap',
      tables: { 'external.gaiaedr3_distance': 'gaiaedr3_complements.distances' },
      retryDelaysMs: [30_000],
    },
  ],
  format: 'csv',
  retryDelaysMs: [2_000, 4_000, 8_000, 16_000],
  queueFullDelaysMs: QUEUE_FULL_DELAYS_MS,
  quote: bare,
};

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The ADQL as `mirror` is sent it: every table it hosts under another name renamed, wherever the query names it. */
export function mirrorAdql(mirror: TapMirror, adql: string): string {
  return Object.entries(mirror.tables ?? {}).reduce(
    (text, [archive, own]) => text.replace(new RegExp(`(?<![\\w."])${escapeRegExp(archive)}(?![\\w"])`, 'g'), own),
    adql,
  );
}

/** Each mirror's form of `adql` that differs from the archive's, by mirror name. */
export function mirrorForms(archive: TapArchive, adql: string): Record<string, string> {
  return Object.fromEntries(archive.mirrors.map((m) => [m.name, mirrorAdql(m, adql)]).filter(([, text]) => text !== adql));
}

/** FITS, so a double reaches the TSV as stored: CDS's CSV and CfA's ASU text each round it their own way (fits/README.md#fits-replies). */
export const VIZIER: TapArchive = {
  mirrors: [
    { name: 'CDS', protocol: 'tap', verified: false, url: 'https://tapvizier.u-strasbg.fr/TAPVizieR/tap' },
    { name: 'CfA', protocol: 'asu', verified: true, url: 'https://vizier.cfa.harvard.edu/viz-bin' },
  ],
  format: 'fits',
  retryDelaysMs: [1_000, 2_000, 4_000],
  quote: (identifier) => `"${identifier}"`,
};

/** Integer oids per `IN (…)` batch: SIMBAD's TAP accepts about a 64 KB POST body, and 1,000 integer ids are about 20 KB. */
export const SIMBAD_OID_BATCH_SIZE = 1_000;

export const SIMBAD: TapArchive = {
  mirrors: [
    { name: 'SIMBAD-CDS', protocol: 'tap', verified: false, url: 'https://simbad.cds.unistra.fr/simbad/sim-tap' },
    { name: 'SIMBAD-Harvard', protocol: 'tap', verified: true, url: 'https://simbad.cfa.harvard.edu/simbad/sim-tap' },
    { name: 'SIMBAD-IDIA', protocol: 'tap', verified: false, url: 'https://simbad.idia.ac.za/simbad/sim-tap' },
  ],
  format: 'csv',
  retryDelaysMs: [1_000, 2_000, 4_000],
  queueFullDelaysMs: QUEUE_FULL_DELAYS_MS,
  quote: bare,
};

export interface HttpReply {
  readonly status: number;
  readonly contentType: string;
  readonly body: Uint8Array;
  /** What its `Retry-After` header asks; absent when it asks for no wait. */
  readonly askedWait?: AskedWait;
}

/** A wait a service asked for. */
export interface AskedWait {
  readonly forMs: number;
  /** When it ends, on `TapClientDeps.now`'s clock. */
  readonly untilMs: number;
}

export const askedWait = (forMs: number, nowMs: number): AskedWait => ({ forMs, untilMs: nowMs + forMs });

export const textReply = (status: number, contentType: string, text: string): HttpReply =>
  ({ status, contentType, body: new TextEncoder().encode(text) });

const replyText = (reply: HttpReply): string => new TextDecoder().decode(reply.body);

/** A GET without `form`, a POST with it; a network failure throws, and no whole reply within `timeoutMs` throws a `TimeoutError`. */
export type Transport = (url: string, form: URLSearchParams | undefined, timeoutMs: number) => Promise<HttpReply>;

export const QUERY_TIMEOUT_MS = 300_000;
/** `/capabilities` runs no query, so a mirror silent this long is passed over: README.md#the-tap-backend. */
export const CAPABILITIES_TIMEOUT_MS = 60_000;

/** More rows than the query's limit: permanent, since every mirror truncates the same query alike. */
export class TapOverflow extends Error {
  override name = 'TapOverflow';
}

/** The archive refused the query itself, or the reply is not one a retry can change. */
export class TapRefused extends Error {
  override name = 'TapRefused';
}

export class TapTransient extends Error {
  override name = 'TapTransient';
  readonly askedWait: AskedWait | undefined;

  constructor(private readonly refusal: string, askedWait?: AskedWait) {
    super(askedWait === undefined ? refusal : `${refusal} (asks for no request for ${Math.ceil(askedWait.forMs / 1_000)} s)`);
    this.askedWait = askedWait;
  }

  /** This refusal, of its own class, stating what is left of its wait; `undefined` once the wait is over. */
  stillAsking(nowMs: number): TapTransient | undefined {
    const leftMs = this.askedWait === undefined ? 0 : this.askedWait.untilMs - nowMs;
    return leftMs > 0 ? new (this.constructor as typeof TapTransient)(this.refusal, askedWait(leftMs, nowMs)) : undefined;
  }
}

export class TapQueueFull extends TapTransient {
  override name = 'TapQueueFull';
}

const TOO_MANY_REQUESTS = 429;

/** A plain file's reply unless it is a 200: a 5xx or a 429 is transient, any other status refused. */
export function assertFileAnswered(url: string, { status, askedWait }: Pick<HttpReply, 'status' | 'askedWait'>): void {
  if (status === 200) return;
  const report = `${url}: HTTP ${status}`;
  if (status >= 500 || status === TOO_MANY_REQUESTS) throw new TapTransient(report, askedWait);
  throw new TapRefused(report);
}

export interface TapResult {
  readonly columns: readonly string[];
  /** An empty cell, the archives' masked value, reads `null`. */
  readonly rows: readonly (readonly (string | null)[])[];
}

/** `result` when it holds `limit` rows or fewer, else `TapOverflow`: the query asks for limit + 1, so more means truncated. */
function withinLimit(result: TapResult, limit: number, label: string): TapResult {
  if (result.rows.length > limit) {
    throw new TapOverflow(`${label}: more than ${limit} rows; the result is truncated, so raise the limit or batch the query`);
  }
  return result;
}

export function readCsv(body: string, limit: number, label: string): TapResult {
  const [columns, ...cells] = parse(body, { bom: true }) as string[][];
  if (columns === undefined) throw new TapRefused(`${label}: the reply has no CSV header`);
  return withinLimit({ columns, rows: cells.map((row) => row.map((cell) => (cell === '' ? null : cell))) }, limit, label);
}

const csvCell = (cell: string | null): string => (cell === null ? '' : /[",\n\r]/.test(cell) || cell === '' ? `"${cell.replace(/"/g, '""')}"` : cell);

/** The CSV `readCsv` reads back to the same columns and cells, a null as the empty cell. */
export function csvText(columns: readonly string[], rows: readonly (readonly (string | null)[])[]): string {
  return [columns, ...rows].map((row) => row.map(csvCell).join(',')).join('\n') + '\n';
}

type FloatsTable = TapResult & { readonly floats: readonly boolean[] };

/** A FITS reply's table, `limit` rows or fewer, `null` for a file with none; a reply cut short is transient. */
function readFits(reply: HttpReply, stored: readonly string[], limit: number, label: string): FloatsTable | null {
  const table = readFitsTable(reply.body, new Set(stored));
  if (table.kind === 'incomplete') throw new TapTransient(`${label}: FITS reply cut short (${table.reason})`);
  if (table.kind === 'no-table') return null;
  return { ...withinLimit({ columns: table.columns, rows: table.rows }, limit, label), floats: table.floats };
}

const ASU_ERROR = /^#\s*(?:INFO\s+)?Error\b/i;
const ASU_UNAVAILABLE = /not currently reachable|no connection|postgres connect error/i;

/** An `asu-tsv` reply: a header, a units line and a dashes line before the rows; a blank cell is null, every cell trimmed. */
export function readAsuTsv(text: string, limit: number, label: string): TapResult {
  const error = text.split('\n').find((line) => ASU_ERROR.test(line));
  if (error !== undefined) {
    const report = `${label}: ${error.replace(/\s+/g, ' ').trim()}`;
    throw ASU_UNAVAILABLE.test(error) ? new TapTransient(report) : new TapRefused(report);
  }
  const lines = text.split('\n').filter((line) => line !== '' && !line.startsWith('#'));
  if (lines.length === 0) return { columns: [], rows: [] };
  const [header, , dashes, ...data] = lines;
  if (dashes === undefined || !/^[-\t]+$/.test(dashes)) throw new TapRefused(`${label}: an asu-tsv reply without its dashes line`);
  const cells = (line: string): (string | null)[] => line.split('\t').map((cell) => cell.trim() || null);
  return withinLimit({ columns: header.split('\t').map((c) => c.trim()), rows: data.map(cells) }, limit, label);
}

/** How ASU's FITS writer spells a VizieR column name in TTYPE: `RA(ICRS)` answers as `RA_ICRS_`, while `B-V` keeps its hyphen. */
export const asuFitsName = (archive: string): string => archive.replace(/[()]/g, '_');

/** A reply's leading columns must be the asked ones, in order: ASU silently drops a column it does not know, and appends link columns of its own. */
function askedColumns(result: TapResult, asked: readonly string[], label: string): TapResult {
  if (result.rows.length > 0 && asked.some((name, i) => result.columns[i] !== name)) {
    throw new TapRefused(`${label}: ASU answered columns [${result.columns.join(', ')}] for the asked [${asked.join(', ')}]`);
  }
  return { columns: asked, rows: result.rows.map((row) => row.slice(0, asked.length)) };
}

/**
 * The CfA mirror's two replies to one query as one: floats from its FITS, at their declared precision, every other
 * cell from its TSV, whose blanks are the catalogue's nulls where its binary writers put a 0 or a type minimum. A cell
 * both report with a value must agree, or the two replies are not of the same rows.
 */
export function joinAsu(query: AsuQuery, tsv: TapResult, fits: FloatsTable | null, label: string): TapResult {
  const names = query.columns.map((c) => c.name);
  const text = askedColumns(tsv, query.columns.map((c) => c.archive), label);
  const binary = fits === null ? { columns: [], rows: [] } : askedColumns(fits, query.columns.map((c) => asuFitsName(c.archive)), label);
  if (text.rows.length !== binary.rows.length) {
    throw new TapTransient(`${label}: ASU answered ${text.rows.length} TSV rows and ${binary.rows.length} FITS rows to one query`);
  }
  const floats = fits?.floats ?? [];
  const rows = text.rows.map((row, r) => row.map((cell, i) => {
    const exact = binary.rows[r][i];
    const disagree = floats[i] ? (cell === null) !== (exact === null) : cell !== null && exact !== null && cell !== exact;
    if (disagree) throw new TapRefused(`${label}: row ${r + 1} ${names[i]} is "${cell ?? ''}" in ASU's TSV and "${exact ?? ''}" in its FITS`);
    return floats[i] ? exact : cell;
  }));
  return { columns: names, rows };
}

const QUERY_STATUS = /<INFO\b[^>]*\bname="QUERY_STATUS"[^>]*\bvalue="([^"]*)"[^>]*?(?:\/>|>([\s\S]*?)<\/INFO>)/;
const PERMANENT_FAULT = /unknown column|not found|syntax|invalid|encountered|parse error|unresolved/i;
const DETAIL_CHARS = 400;

/** The VOTable QUERY_STATUS an archive answers a failed query with, whatever FORMAT asked for. */
export function queryStatus(body: string): { readonly value: string; readonly message: string } | null {
  const match = QUERY_STATUS.exec(body);
  return match ? { value: match[1], message: (match[2] ?? '').replace(/\s+/g, ' ').trim() } : null;
}

const SERVICE_UNAVAILABLE = 503;
const SYNC_QUEUE_FULL = /maximum number of synchronous queued jobs|TAP service too busy/i;

function failureText(reply: HttpReply, label: string) {
  const body = replyText(reply);
  const status = queryStatus(body);
  const text = body.replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ');
  const message = status ? `${status.value}: ${status.message}` : text.replace(/\s+/g, ' ').trim();
  return { status, message, report: `${label}: HTTP ${reply.status}, ${message.slice(0, DETAIL_CHARS)}` };
}

/** A reply that says nothing against the query, as the transient error it carries. */
function transientError(reply: HttpReply, label: string): TapTransient {
  const { message, report } = failureText(reply, label);
  const queueFull = reply.status === SERVICE_UNAVAILABLE && SYNC_QUEUE_FULL.test(message);
  return new (queueFull ? TapQueueFull : TapTransient)(report, reply.askedWait);
}

/** A reply that is not CSV, as the error it carries: refused when the archive's own message names a query fault or comes with a 4xx other than 429. */
export function replyError(reply: HttpReply, label: string): TapRefused | TapTransient {
  const { status, report } = failureText(reply, label);
  const clientError = reply.status >= 400 && reply.status < 500 && reply.status !== TOO_MANY_REQUESTS;
  const refused = status !== null && (clientError || PERMANENT_FAULT.test(status.message));
  return refused ? new TapRefused(report) : transientError(reply, label);
}

/** The most rows a mirror returns from one sync query, from its `/capabilities`; `null` when it declares none. */
export function hardRowLimit(capabilities: string): number | null {
  const block = /<outputLimit>([\s\S]*?)<\/outputLimit>/.exec(capabilities);
  const hard = block && /<hard\b[^>]*unit="row"[^>]*>\s*(\d+)\s*<\/hard>/.exec(block[1]);
  return hard ? Number(hard[1]) : null;
}

export function syncForm(adql: string, limit: number, format: TapArchive['format']): URLSearchParams {
  return new URLSearchParams({ REQUEST: 'doQuery', LANG: 'ADQL', FORMAT: format, MAXREC: String(limit + 1), QUERY: adql });
}

/** The ASU URL for `query` in one of its two outputs, asking `-out.max` = limit + 1 so a truncated reply shows as one row too many. */
export function asuUrl(mirror: TapMirror, output: 'asu-tsv' | 'asu-binfits', query: AsuQuery, limit: number): string {
  const params = new URLSearchParams({
    '-source': query.source, '-out': query.columns.map((c) => c.archive).join(','), ...query.constraints, '-out.max': String(limit + 1),
  });
  return `${mirror.url}/${output}?${params}`;
}

const CONTENT_TYPE: Readonly<Record<TapArchive['format'] | 'text', RegExp>> = {
  csv: /^text\/csv\b/i, fits: /^application\/fits\b/i, text: /^text\/tab-separated-values\b/i,
};

const answers = (reply: HttpReply, format: keyof typeof CONTENT_TYPE): boolean =>
  reply.status >= 200 && reply.status < 300 && CONTENT_TYPE[format].test(reply.contentType);

export interface TapAnswer {
  /** The answer as CSV, whatever the mirror sent: what the checkpoint keeps and `readCsv` replays. */
  readonly body: string;
  readonly result: TapResult;
  /** The mirror that answered. */
  readonly service: string;
  /** The query's ADQL as that mirror was sent it: what the checkpoint keys the answer on. */
  readonly sent: string;
}

export interface TapClientDeps {
  readonly transport: Transport;
  readonly sleep: (ms: number) => Promise<void>;
  /** Elapsed milliseconds, off a clock that never runs back and states no date. */
  readonly now: () => number;
  readonly report: (service: string) => void;
  readonly log: (line: string) => void;
}

export interface TapClient {
  readonly services: readonly string[];
  /** The rows of `query`, at most `limit` of them, from the first mirror that can hold `limit + 1` and answers. */
  query(query: ArchiveQuery, limit: number): Promise<TapAnswer>;
}

const fatal = (err: unknown): boolean => err instanceof TapRefused || err instanceof TapOverflow;
const totalMs = (delaysMs: readonly number[]): number => delaysMs.reduce((total, ms) => total + ms, 0);
const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err));
const timedOut = (err: unknown): boolean => err instanceof Error && err.name === 'TimeoutError';

/** The most a wait is lengthened by, as a share of it: README.md#how-often-a-service-is-asked. */
export const RETRY_SPREAD = 0.2;

/** `ms` lengthened by `random` (0 to 1) of the spread; never shortened, so no service is asked sooner than it said. */
export const spreadWait = (ms: number, random: number): number => ms * (1 + RETRY_SPREAD * random);

/** The longest a service's `Retry-After` stretches one call's waits to in all: README.md#how-often-a-service-is-asked. */
export const LONGEST_ASKED_WAIT_MS = 600_000;
/** A schedule adding up to this or more is announced in the log when its first wait starts. */
const LONG_SCHEDULE_MS = 60_000;

/**
 * `run`, again until it answers, after the next delay of the schedule `delaysFor` its error or the longer wait the
 * service asked for. Each schedule counts its own tries, under one limit on the call's waits. An error `final`
 * accepts is thrown at once.
 */
export async function withRetry<T>(
  run: () => Promise<T>, delaysFor: (err: unknown) => readonly number[], { sleep, now, log }: Pick<TapClientDeps, 'sleep' | 'now' | 'log'>,
  final: (err: unknown) => boolean = fatal,
): Promise<T> {
  const tries = new Map<readonly number[], number>();
  let waitedMs = 0;
  for (;;) {
    try {
      return await run();
    } catch (err) {
      if (final(err)) throw err;
      const delaysMs = delaysFor(err);
      const tried = tries.get(delaysMs) ?? 0;
      if (tried >= delaysMs.length) throw err;
      tries.set(delaysMs, tried + 1);
      const askedMs = err instanceof TapTransient && err.askedWait !== undefined ? err.askedWait.untilMs - now() : 0;
      const waitMs = Math.max(delaysMs[tried], askedMs);
      waitedMs += waitMs;
      if (waitedMs > Math.max(LONGEST_ASKED_WAIT_MS, totalMs([...tries.keys()].flat()))) throw err;
      const longestMs = spreadWait(totalMs(delaysMs), 1);
      if (tried === 0 && longestMs >= LONG_SCHEDULE_MS) log(`  ${errorText(err)}: retrying for up to ${Math.round(longestMs / 60_000)} minutes`);
      if (waitMs > delaysMs[tried]) log(`  ${errorText(err)}: waiting ${Math.ceil(waitMs / 1_000)} s, as it asks`);
      await sleep(waitMs);
    }
  }
}

/** The answering mirror moves to the front, so a mirror that is down costs its retries once per run. */
export function tapClient(archive: TapArchive, deps: TapClientDeps): TapClient {
  const order = [...archive.mirrors];
  const caps = new Map<string, Promise<number | null>>();

  const refusals = new Map<string, TapTransient>();

  /** `request`, or the mirror's last refusal again while the time it asked not to be asked before is still to come. */
  const whenAllowed = async <T>(mirror: TapMirror, request: () => Promise<T>): Promise<T> => {
    const refusal = refusals.get(mirror.name)?.stillAsking(deps.now());
    if (refusal !== undefined) throw refusal;
    try {
      return await request();
    } catch (err) {
      if (err instanceof TapTransient) refusals.set(mirror.name, err);
      throw err;
    }
  };

  const delaysOf = (mirror: TapMirror, err: unknown): readonly number[] =>
    mirror.retryDelaysMs ?? (err instanceof TapQueueFull ? archive.queueFullDelaysMs : undefined) ?? archive.retryDelaysMs;

  const capOf = (mirror: TapMirror): Promise<number | null> => {
    if (mirror.protocol === 'asu') return Promise.resolve(null);
    let cap = caps.get(mirror.name);
    if (cap === undefined) {
      cap = withRetry(() => whenAllowed(mirror, async () => {
        const reply = await deps.transport(`${mirror.url}/capabilities`, undefined, CAPABILITIES_TIMEOUT_MS);
        if (reply.status !== 200) throw transientError(reply, `${mirror.name} /capabilities`);
        return hardRowLimit(replyText(reply));
      }), (err) => delaysOf(mirror, err), deps, (err) => fatal(err) || timedOut(err));
      cap.catch(() => caps.delete(mirror.name));
      caps.set(mirror.name, cap);
    }
    return cap;
  };

  const answered = (mirror: TapMirror, sent: string, result: TapResult): TapAnswer =>
    ({ body: csvText(result.columns, result.rows), result, service: mirror.name, sent });

  const askTap = async (mirror: TapMirror, { adql, stored = [] }: ArchiveQuery, limit: number): Promise<TapAnswer> => {
    const sent = mirrorAdql(mirror, adql);
    const reply = await deps.transport(`${mirror.url}/sync`, syncForm(sent, limit, archive.format), QUERY_TIMEOUT_MS);
    if (!answers(reply, archive.format)) throw replyError(reply, mirror.name);
    if (archive.format === 'csv') {
      const body = replyText(reply);
      return { body, result: readCsv(body, limit, mirror.name), service: mirror.name, sent };
    }
    const result = readFits(reply, stored, limit, mirror.name);
    if (result === null) throw new TapTransient(`${mirror.name}: a TAP FITS reply with no table`);
    return answered(mirror, sent, { columns: result.columns, rows: result.rows });
  };

  const askAsu = async (mirror: TapMirror, { adql, stored = [] }: ArchiveQuery, query: AsuQuery, limit: number): Promise<TapAnswer> => {
    const tsv = await deps.transport(asuUrl(mirror, 'asu-tsv', query, limit), undefined, QUERY_TIMEOUT_MS);
    if (!answers(tsv, 'text')) throw replyError(tsv, mirror.name);
    const fits = await deps.transport(asuUrl(mirror, 'asu-binfits', query, limit), undefined, QUERY_TIMEOUT_MS);
    if (!answers(fits, 'fits')) throw replyError(fits, mirror.name);
    const text = readAsuTsv(replyText(tsv), limit, mirror.name);
    const storedFits = query.columns.filter((c) => stored.includes(c.name)).map((c) => asuFitsName(c.archive));
    return answered(mirror, adql, joinAsu(query, text, readFits(fits, storedFits, limit, mirror.name), mirror.name));
  };

  const ask = (mirror: TapMirror, query: ArchiveQuery, limit: number): Promise<TapAnswer> => {
    if (mirror.protocol === 'tap') return askTap(mirror, query, limit);
    if (query.asu === undefined) throw new TapRefused(`${mirror.name} answers ASU only, and the query has no ASU form: ${query.adql}`);
    return askAsu(mirror, query, query.asu, limit);
  };

  const askPatiently = (mirror: TapMirror, query: ArchiveQuery, limit: number): Promise<TapAnswer> => withRetry(
    () => whenAllowed(mirror, () => ask(mirror, query, limit)),
    (err) => delaysOf(mirror, err),
    deps,
  );

  return {
    services: archive.mirrors.map((m) => m.name),
    async query(query, limit) {
      const tooSmall: string[] = [];
      let lastTransient: unknown = null;
      for (const mirror of [...order]) {
        try {
          const cap = await capOf(mirror);
          if (cap !== null && cap < limit + 1) {
            tooSmall.push(`${mirror.name} (${cap})`);
            continue;
          }
          const answer = await askPatiently(mirror, query, limit);
          order.splice(order.indexOf(mirror), 1);
          order.unshift(mirror);
          deps.report(mirror.name);
          return answer;
        } catch (err) {
          if (fatal(err)) throw err;
          deps.log(`  ${mirror.name} unavailable: ${errorText(err)}`);
          lastTransient = err;
        }
      }
      if (lastTransient !== null) throw lastTransient;
      throw new TapOverflow(`no mirror returns ${limit + 1} rows from one query (hard limits: ${tooSmall.join(', ')}); batch the query`);
    },
  };
}

const UNVERIFIED = new Set([GAIA, VIZIER, SIMBAD].flatMap((a) => a.mirrors).filter((m) => !m.verified).map((m) => m.name));

/** The mirrors in a record's `answeredBy` that have not passed their live checks. */
export function unverifiedAnswers(answeredBy: readonly string[]): string[] {
  return answeredBy.filter((name) => UNVERIFIED.has(name));
}
