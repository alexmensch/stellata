// The naming parity ledger's codec and its record-identity key. Pure, so
// the generator and the test read one implementation.
// See README.md#the-parity-ledger.

export interface RowIndexMap {
  byGaia: Record<string, number>;
  byHip: Record<string, number>;
  bySynth: Record<string, number>;
}

/** Record indices reshuffle on every rebuild, so the ledger keys on the
 *  same identifiers the runtime binaries loader resolves records through —
 *  `gaia` first, then `hip`, then the promoted record's synthetic key. */
export function ledgerKeys(map: RowIndexMap): Map<number, string> {
  const out = new Map<number, string>();
  const claim = (idx: number, key: string) => {
    if (!out.has(idx)) out.set(idx, key);
  };
  for (const [id, idx] of Object.entries(map.byGaia)) claim(idx, `gaia:${id}`);
  for (const [id, idx] of Object.entries(map.byHip)) claim(idx, `hip:${id}`);
  for (const [id, idx] of Object.entries(map.bySynth)) claim(idx, `synth:${id}`);
  return out;
}

/** The ledger's spelling of a built label: an unlabelled record's `new` is empty. */
export function ledgerLabel(label: string | null): string {
  return label ?? '';
}

export type ParityRecord =
  | {
    present: true;
    /** The label the ladder composes. Empty where the record now displays
     *  the runtime's `Gaia DR3` / `SID #` last resort. */
    new: string;
    /** Whether `old` still resolves THIS record through the search corpus.
     *  The searchability rule (/docs/star-naming.md#81-searchability-never-regresses) makes that the hard invariant for a string with external
     *  provenance — a published name or a designation the structure
     *  re-derives. A `false` row is only legitimate where the build composed
     *  the string itself, which the alias rule (/docs/star-naming.md#5-aliases--ship-what-cannot-be-derived-derive-what-can) says has no external existence and
     *  disappears with the composition that made it. */
    resolves: boolean;
  }
  | { present: false };

export interface ParityRow {
  key: string;
  /** The label this record displayed before the change that listed it.
   *  FROZEN: it is the string a user could have typed. */
  old: string;
  record: ParityRecord;
}

export const RESOLVES = ['yes', 'no', 'absent'] as const;

export interface LabelResolver {
  fuzzyEntries: readonly { label: string; index: number }[];
  hipMap: ReadonlyMap<number, number>;
  hdMap: ReadonlyMap<number, number>;
  hrMap: ReadonlyMap<number, number>;
  glMap: ReadonlyMap<string, number>;
  flamMap: ReadonlyMap<string, readonly { index: number }[]>;
}

/** Does `label` reach `idx` through the search corpus — fuzzy label, exact
 *  Flamsteed key, or one of the identifier maps? The generator and the gate
 *  both ask through here so the ledger's `resolves` column means exactly
 *  what the test checks. */
export function labelResolvesTo(
  index: LabelResolver,
  byLabel: ReadonlyMap<string, ReadonlySet<number>>,
  normalizeGl: (raw: string) => string,
  label: string,
  idx: number,
): boolean {
  if (byLabel.get(label.toLowerCase())?.has(idx) === true) return true;
  if (index.flamMap.get(label.toLowerCase())?.some((e) => e.index === idx) === true) {
    return true;
  }
  const num = /^(HIP|HD|HR)\s+(\d+)$/i.exec(label);
  if (num !== null) {
    const map = num[1].toUpperCase() === 'HIP' ? index.hipMap
      : num[1].toUpperCase() === 'HD' ? index.hdMap : index.hrMap;
    if (map.get(Number(num[2])) === idx) return true;
  }
  return index.glMap.get(normalizeGl(label)) === idx;
}

export function labelIndexOf(
  index: LabelResolver,
): Map<string, Set<number>> {
  const byLabel = new Map<string, Set<number>>();
  for (const e of index.fuzzyEntries) {
    const bucket = byLabel.get(e.label.toLowerCase());
    if (bucket) bucket.add(e.index);
    else byLabel.set(e.label.toLowerCase(), new Set([e.index]));
  }
  return byLabel;
}

export interface DuplicateRow {
  label: string;
  keys: string[];
}

