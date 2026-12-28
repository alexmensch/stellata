// Gaia DR3 best-neighbour cross-walks (HIP, TYC) bridging classical catalog
// IDs onto gaia_source_id anchors. Many-to-one collisions keep the
// nearest match.
import type { Declared, SourceInput } from '../../util/sources/source';
import { tableLineReader, type TableRow } from '../../util/tsv/table-pure';

const GAIA_COL = 'gaia_source_id';
const ANG_COL = 'angular_distance';

/** `parseKey` returning null drops the row. */
interface BestNeighbourSpec<K> {
  readonly keyColumn: string;
  readonly parseKey: (raw: string) => K | null;
}

const HIP_SPEC: BestNeighbourSpec<number> = {
  keyColumn: 'hip',
  parseKey: (raw) => {
    if (!/^\d+$/.test(raw)) return null;
    const hip = Number.parseInt(raw, 10);
    return hip > 0 ? hip : null;
  },
};

// Tycho ids stay opaque strings ("1000-1006-1"): the binaries pipeline's
// Stage 1 reads this table too, and narrowing here would drop rows it
// resolves.
const TYC_SPEC: BestNeighbourSpec<string> = {
  keyColumn: 'tyc',
  parseKey: (raw) => (raw.length > 0 ? raw : null),
};

/** Line-fed accumulator so the whole-text parser and the streaming reader
 *  share one implementation. `keep`, when given, admits only those keys —
 *  the TYC table is 2.5 M rows read for a ~350 k-row join. */
function bestNeighbourAccumulator<K>(
  spec: BestNeighbourSpec<K>,
  from: Declared,
  keep?: ReadonlySet<K>,
) {
  const best = new Map<K, { ang: number | null; src: string }>();

  const fold = (row: TableRow<string>): void => {
    const keyRaw = row.raw(spec.keyColumn);
    const src = row.sourceId(GAIA_COL);
    if (!keyRaw || src === null || src === '0') return;
    const key = spec.parseKey(keyRaw);
    if (key === null) return;
    if (keep && !keep.has(key)) return;
    const ang = row.float(ANG_COL);
    const prev = best.get(key);
    if (!prev || (ang ?? Number.POSITIVE_INFINITY) < (prev.ang ?? Number.POSITIVE_INFINITY)) best.set(key, { ang, src });
  };

  const read = tableLineReader(
    { ...from, columns: [spec.keyColumn, GAIA_COL], optional: [ANG_COL] },
    fold,
  );

  return {
    line: read,
    result(): Map<K, string> {
      read.finish();
      const out = new Map<K, string>();
      for (const [key, { src }] of best) out.set(key, src);
      return out;
    },
    /** Each key's chosen match's `angular_distance`, where the table states one. */
    arcsec(): Map<K, number> {
      read.finish();
      const out = new Map<K, number>();
      for (const [key, { ang }] of best) if (ang !== null) out.set(key, ang);
      return out;
    },
  };
}

function foldBestNeighbourTsv<K>(
  text: string,
  spec: BestNeighbourSpec<K>,
  from: Declared,
  keep?: ReadonlySet<K>,
) {
  const acc = bestNeighbourAccumulator(spec, from, keep);
  for (const line of text.split(/\r?\n/)) acc.line(line);
  return acc;
}

export interface HipCrossMatch {
  readonly sources: Map<number, string>;
  /** HIP → the chosen match's angular distance in arcsec, where the table states one. */
  readonly arcsec: Map<number, number>;
}

export function parseGaiaHipXmatchTsv(text: string, from: Declared): HipCrossMatch {
  const acc = foldBestNeighbourTsv(text, HIP_SPEC, from);
  return { sources: acc.result(), arcsec: acc.arcsec() };
}

export function parseGaiaTycXmatchTsv(
  text: string,
  from: Declared,
  keep?: ReadonlySet<string>,
): Map<string, string> {
  return foldBestNeighbourTsv(text, TYC_SPEC, from, keep).result();
}

/** Gaia's source per TYC; undefined is Gaia matching the entry to none. */
export type TycSources = Pick<ReadonlyMap<string, string>, 'get' | 'size'>;

/** `sources` read for `keep` alone: a TYC outside it was never looked up, so it throws rather than read as unmatched. */
export function keptTycSources(sources: TycSources, keep: ReadonlySet<string>): TycSources {
  return {
    size: sources.size,
    get: (tyc) => {
      if (!keep.has(tyc)) throw new Error(`Gaia TYC cross-match: ${tyc} is outside the keep set it was read for`);
      return sources.get(tyc);
    },
  };
}

/** Streamed because gaia_dr3_tyc_xmatch.tsv is ~106 MB — reading it as one
 *  string peaks near a gigabyte alongside the join's own maps. */
export async function streamGaiaTycXmatch(
  input: SourceInput,
  keep?: ReadonlySet<string>,
): Promise<TycSources> {
  const acc = bestNeighbourAccumulator(TYC_SPEC, input, keep);
  await input.lines(acc.line);
  return keep === undefined ? acc.result() : keptTycSources(acc.result(), keep);
}
