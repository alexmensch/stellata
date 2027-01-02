// One sync backend for Gaia, VizieR and SIMBAD: TAP over POST /sync, or VizieR's ASU over GET; overflow refused by row count. See README.md#the-tap-backend.

import { parse } from 'csv-parse/sync';

import { DATA_FILES } from '../../../../src/catalog-format/pipeline-outputs/data-files';
import { readFitsTable } from '../fits/fits-pure';
import {
  QUEUE_FULL_DELAYS_MS, TOO_MANY_REQUESTS, TapOverflow, TapQueueFull, TapRefused, TapTimedOut, TapTransient, errorText, fatal, withRetry,
  type AskedWait, type RetryDeps,
} from '../retry/retry-pure';

/** A working mirror whose copy is older than the committed data: no pull asks it, an ad-hoc probe does. */
export interface Refused {
  /** ADQL answering one row: the highest object number the copy holds, and the date of its newest record. */
  readonly newest: string;
  /** The committed tables the archive's pulls write, and their object-number column: the number the copy must reach. */
  readonly committed: { readonly files: readonly string[]; readonly column: string };
}

export interface TapMirror {
  readonly name: string;
  readonly url: string;
  /** `asu`: VizieR's ASU interface, for a mirror that serves no TAP. */
  readonly protocol: 'tap' | 'asu';
  /** What README.md#the-tap-backend asks of a mirror before it is `verified`; a committed record any other mirror answered fails the suite. */
  readonly standing: 'verified' | 'unmeasured' | Refused;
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
    { name: 'ESA-sync', protocol: 'tap', standing: 'verified', url: 'https://gea.esac.esa.int/tap-server/tap' },
    {
      name: 'ARI-sync', protocol: 'tap', standing: 'verified', url: 'https://gaia.ari.uni-heidelberg.de/dr3_tap',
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

/** FITS, so a double reaches the TSV as stored: CDS's CSV and ASU's text each round it their own way (../fits/README.md#fits-replies). */
export const VIZIER: TapArchive = {
  mirrors: [
    { name: 'CDS', protocol: 'tap', standing: 'unmeasured', url: 'https://tapvizier.u-strasbg.fr/TAPVizieR/tap' },
    { name: 'CfA', protocol: 'asu', standing: 'verified', url: 'https://vizier.cfa.harvard.edu/viz-bin' },
    { name: 'IDIA', protocol: 'asu', standing: 'verified', url: 'https://vizier.idia.ac.za/viz-bin' },
    { name: 'China-VO', protocol: 'asu', standing: 'verified', url: 'https://vizier.china-vo.org/viz-bin' },
  ],
  format: 'fits',
  retryDelaysMs: [1_000, 2_000, 4_000],
  quote: (identifier) => `"${identifier}"`,
};

/** Integer oids per `IN (…)` batch: SIMBAD's TAP accepts about a 64 KB POST body, and 1,000 integer ids are about 20 KB. */
export const SIMBAD_OID_BATCH_SIZE = 1_000;

export const SIMBAD: TapArchive = {
  mirrors: [
    { name: 'SIMBAD-CDS', protocol: 'tap', standing: 'unmeasured', url: 'https://simbad.cds.unistra.fr/simbad/sim-tap' },
    { name: 'SIMBAD-Harvard', protocol: 'tap', standing: 'verified', url: 'https://simbad.cfa.harvard.edu/simbad/sim-tap' },
    {
      name: 'SIMBAD-IDIA', protocol: 'tap', url: 'https://simbad.idia.ac.za/simbad/sim-tap',
      standing: {
        newest: 'SELECT MAX(oid) AS newest_oid, MAX(update_date) AS newest_date FROM basic',
        committed: { files: Object.values(DATA_FILES).filter((file) => file.includes('/simbad/')), column: 'simbad_oid' },
      },
    },
  ],
  format: 'csv',
  retryDelaysMs: [1_000, 2_000, 4_000],
  queueFullDelaysMs: QUEUE_FULL_DELAYS_MS,
  quote: bare,
};

export const isRefused = (mirror: TapMirror): mirror is Omit<TapMirror, 'standing'> & { readonly standing: Refused } => typeof mirror.standing === 'object';

/** The archive as a pull asks it: without its refused mirrors. */
export function pullArchive(archive: TapArchive): TapArchive {
  const [first, ...rest] = archive.mirrors.filter((m) => !isRefused(m));
  if (first === undefined) throw new Error('every mirror of the archive is refused, so no pull can ask it');
  return { ...archive, mirrors: [first, ...rest] };
}

export interface HttpReply {
  readonly status: number;
  readonly contentType: string;
  readonly body: Uint8Array;
  /** What its `Retry-After` header asks; absent when it asks for no wait. */
  readonly askedWait?: AskedWait;
}

export const textReply = (status: number, contentType: string, text: string): HttpReply =>
  ({ status, contentType, body: new TextEncoder().encode(text) });

const replyText = (reply: HttpReply): string => new TextDecoder().decode(reply.body);

/** A GET without `form`, a POST with it; a network failure throws, and no whole reply within `timeoutMs` throws a `TimeoutError`. */
export type Transport = (url: string, form: URLSearchParams | undefined, timeoutMs: number) => Promise<HttpReply>;

export const QUERY_TIMEOUT_MS = 300_000;
/** A mirror's first request of a run asks for its `/capabilities` or one row, so a mirror silent this long is passed over: README.md#the-tap-backend. */
export const PROBE_TIMEOUT_MS = 60_000;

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

/** A FITS reply's table, `limit` rows or fewer; a reply cut short, or a file with no table, is transient. */
function readFits(reply: HttpReply, stored: readonly string[], limit: number, label: string): FloatsTable {
  const table = readFitsTable(reply.body, new Set(stored));
  if (table.kind === 'incomplete') throw new TapTransient(`${label}: FITS reply cut short (${table.reason})`);
  if (table.kind === 'no-table') throw new TapTransient(`${label}: a FITS reply with no table`);
  return { ...withinLimit({ columns: table.columns, rows: table.rows }, limit, label), floats: table.floats };
}

const ASU_ERROR = /^#\s*(?:INFO\s+)?Error\b/i;
const ASU_UNAVAILABLE = /not currently reachable|no connection|postgres connect error/i;

/** An `asu-tsv` reply: a header, a units line and a dashes line before the rows, a blank line after them; a blank cell is null, every cell trimmed. One with no rows is transient: README.md#the-tap-backend. */
export function readAsuTsv(text: string, limit: number, label: string): TapResult {
  const error = text.split('\n').find((line) => ASU_ERROR.test(line));
  if (error !== undefined) {
    const report = `${label}: ${error.replace(/\s+/g, ' ').trim()}`;
    throw ASU_UNAVAILABLE.test(error) ? new TapTransient(report) : new TapRefused(report);
  }
  const lines = text.split('\n').filter((line) => line !== '' && !line.startsWith('#'));
  if (lines.length === 0) throw new TapTransient(`${label}: a TSV reply with no rows`);
  if (!text.endsWith('\n\n')) throw new TapTransient(`${label}: TSV reply cut short (no blank line after its rows)`);
  const [header, , dashes, ...data] = lines;
  if (dashes === undefined || !/^[-\t]+$/.test(dashes)) throw new TapRefused(`${label}: an asu-tsv reply without its dashes line`);
  const cells = (line: string): (string | null)[] => line.split('\t').map((cell) => cell.trim() || null);
  return withinLimit({ columns: header.split('\t').map((c) => c.trim()), rows: data.map(cells) }, limit, label);
}

/** How ASU's FITS writer spells a VizieR column name in TTYPE: `RA(ICRS)` answers as `RA_ICRS_`, while `B-V` keeps its hyphen. */
export const asuFitsName = (archive: string): string => archive.replace(/[()]/g, '_');

/** A reply's leading columns must be the asked ones, in order: ASU silently drops a column it does not know, and appends link columns of its own. */
function askedColumns(result: TapResult, asked: readonly string[], label: string): TapResult {
  if (asked.some((name, i) => result.columns[i] !== name)) {
    throw new TapRefused(`${label}: ASU answered columns [${result.columns.join(', ')}] for the asked [${asked.join(', ')}]`);
  }
  return { columns: asked, rows: result.rows.map((row) => row.slice(0, asked.length)) };
}

/**
 * An ASU mirror's two replies to one query as one: floats from its FITS, at their declared precision, every other
 * cell from its TSV, whose blanks are the catalogue's nulls where its binary writers put a 0 or a type minimum. A cell
 * both report with a value must agree, or the two replies are not of the same rows.
 */
export function joinAsu(query: AsuQuery, tsv: TapResult, fits: FloatsTable, label: string): TapResult {
  const names = query.columns.map((c) => c.name);
  const text = askedColumns(tsv, query.columns.map((c) => c.archive), label);
  const binary = askedColumns(fits, query.columns.map((c) => asuFitsName(c.archive)), label);
  if (text.rows.length !== binary.rows.length) {
    throw new TapTransient(`${label}: ASU answered ${text.rows.length} TSV rows and ${binary.rows.length} FITS rows to one query`);
  }
  const { floats } = fits;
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
const GATEWAY_TIMEOUT = 504;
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
  const Refusal = queueFull ? TapQueueFull : reply.status === GATEWAY_TIMEOUT ? TapTimedOut : TapTransient;
  return new Refusal(report, reply.askedWait);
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

export interface TapClientDeps extends RetryDeps {
  readonly transport: Transport;
  readonly report: (service: string) => void;
}

export interface TapClient {
  readonly services: readonly string[];
  /**
   * The rows of `query`, at most `limit` of them, from the first mirror that can hold `limit + 1` and answers. Where
   * none does and one timed out on it, the error is that `TapTimedOut`, retried first unless the query is `splittable`.
   */
  query(query: ArchiveQuery, limit: number, splittable?: boolean): Promise<TapAnswer>;
}

const timedOut = (err: unknown): boolean => err instanceof Error && err.name === 'TimeoutError';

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

  const tsvText = async (mirror: TapMirror, query: AsuQuery, limit: number, timeoutMs: number): Promise<string> => {
    const reply = await deps.transport(asuUrl(mirror, 'asu-tsv', query, limit), undefined, timeoutMs);
    if (!answers(reply, 'text')) throw replyError(reply, mirror.name);
    return replyText(reply);
  };

  /** A mirror's first request of a run, short and not retried on a timeout, so a silent mirror is passed over: its hard row limit. */
  const probe = async (mirror: TapMirror, { asu }: ArchiveQuery): Promise<number | null> => {
    if (mirror.protocol === 'tap') {
      const reply = await deps.transport(`${mirror.url}/capabilities`, undefined, PROBE_TIMEOUT_MS);
      if (reply.status !== 200) throw transientError(reply, `${mirror.name} /capabilities`);
      return hardRowLimit(replyText(reply));
    }
    if (asu !== undefined) readAsuTsv(await tsvText(mirror, asu, 0, PROBE_TIMEOUT_MS), Infinity, mirror.name);
    return null;
  };

  const capOf = (mirror: TapMirror, query: ArchiveQuery): Promise<number | null> => {
    let cap = caps.get(mirror.name);
    if (cap === undefined) {
      cap = withRetry(
        () => whenAllowed(mirror, () => probe(mirror, query)), (err) => delaysOf(mirror, err), deps, (err) => fatal(err) || timedOut(err),
      );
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
    return answered(mirror, sent, { columns: result.columns, rows: result.rows });
  };

  const askAsu = async (mirror: TapMirror, { adql, stored = [] }: ArchiveQuery, query: AsuQuery, limit: number): Promise<TapAnswer> => {
    const text = readAsuTsv(await tsvText(mirror, query, limit, QUERY_TIMEOUT_MS), limit, mirror.name);
    const fits = await deps.transport(asuUrl(mirror, 'asu-binfits', query, limit), undefined, QUERY_TIMEOUT_MS);
    if (!answers(fits, 'fits')) throw replyError(fits, mirror.name);
    const storedFits = query.columns.filter((c) => stored.includes(c.name)).map((c) => asuFitsName(c.archive));
    return answered(mirror, adql, joinAsu(query, text, readFits(fits, storedFits, limit, mirror.name), mirror.name));
  };

  const ask = (mirror: TapMirror, query: ArchiveQuery, limit: number): Promise<TapAnswer> => {
    if (mirror.protocol === 'tap') return askTap(mirror, query, limit);
    if (query.asu === undefined) throw new TapRefused(`${mirror.name} answers ASU only, and the query has no ASU form: ${query.adql}`);
    return askAsu(mirror, query, query.asu, limit);
  };

  const askPatiently = (mirror: TapMirror, query: ArchiveQuery, limit: number, splittable: boolean): Promise<TapAnswer> => withRetry(
    () => whenAllowed(mirror, () => ask(mirror, query, limit)),
    (err) => delaysOf(mirror, err),
    deps,
    (err) => fatal(err) || (splittable && err instanceof TapTimedOut),
  );

  return {
    services: archive.mirrors.map((m) => m.name),
    async query(query, limit, splittable = false) {
      const tooSmall: string[] = [];
      let lastTransient: unknown = null;
      for (const mirror of [...order]) {
        try {
          const cap = await capOf(mirror, query);
          if (cap !== null && cap < limit + 1) {
            tooSmall.push(`${mirror.name} (${cap})`);
            continue;
          }
          const answer = await askPatiently(mirror, query, limit, splittable);
          order.splice(order.indexOf(mirror), 1);
          order.unshift(mirror);
          deps.report(mirror.name);
          return answer;
        } catch (err) {
          if (fatal(err)) throw err;
          deps.log(`  ${mirror.name} unavailable: ${errorText(err)}`);
          if (!(lastTransient instanceof TapTimedOut)) lastTransient = err;
        }
      }
      if (lastTransient !== null) throw lastTransient;
      throw new TapOverflow(`no mirror returns ${limit + 1} rows from one query (hard limits: ${tooSmall.join(', ')}); batch the query`);
    },
  };
}

const UNVERIFIED = new Set([GAIA, VIZIER, SIMBAD].flatMap((a) => a.mirrors).filter((m) => m.standing !== 'verified').map((m) => m.name));

/** The mirrors in a record's `answeredBy` that are not `verified`. */
export function unverifiedAnswers(answeredBy: readonly string[]): string[] {
  return answeredBy.filter((name) => UNVERIFIED.has(name));
}
