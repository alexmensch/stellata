// Parses public/binaries.bin into a typed record-set the runtime
// reads per frame. See /src/client/binaries/README.md#format-contract.

import {
  MAGIC, VERSION, decodeBinaries, type DecodedBinaryRecord,
} from '../../catalog-format/binaries/binaries-format';

/** One pair, an absent element NaN. `parentRelation` indexes
 *  `BinariesData.relations`. */
export type BinaryRelation = DecodedBinaryRecord;

export interface BinariesData {
  /** Format version field from the header. */
  version: number;
  /** All emitted pair relations, walked in topological (outer-before-
   *  inner) order — index `parentRelation` is always less than the
   *  child's index in this array. */
  relations: BinaryRelation[];
  /** Primary catalog row index → indices into `relations` where that
   *  row is the primary side of a pair. A primary can host several
   *  relations (Castor / α Cen multi-pair systems). */
  primaryIdxToRelations: Map<number, number[]>;
  /** Secondary catalog row index → its `relations` indices. One-to-many:
   *  HD 108250 = α Cru C is the measured secondary of both A and B. */
  secondaryIdxToRelations: Map<number, number[]>;
}

export function parseBinaries(buf: ArrayBuffer): BinariesData {
  const relations: BinaryRelation[] = decodeBinaries(buf);
  const primaryIdxToRelations = new Map<number, number[]>();
  const secondaryIdxToRelations = new Map<number, number[]>();
  for (let i = 0; i < relations.length; i++) {
    const r = relations[i];
    const arr = primaryIdxToRelations.get(r.primaryIdx);
    if (arr) arr.push(i);
    else primaryIdxToRelations.set(r.primaryIdx, [i]);
    const sArr = secondaryIdxToRelations.get(r.secondaryIdx);
    if (sArr) sArr.push(i);
    else secondaryIdxToRelations.set(r.secondaryIdx, [i]);
  }

  return { version: VERSION, relations, primaryIdxToRelations, secondaryIdxToRelations };
}

/**
 * Fetch binaries.bin and parse it. Returns null when the file is
 * absent (404 or network error) or is some other payload (the magic-byte
 * mismatch) so the renderer can fall through
 * to a "no orbital animation, static placements only" path. Throws
 * `BinariesParseError` only on a present-but-malformed payload whose
 * header magic IS `BIN1` — version mismatch or truncated tail — since
 * those are the signals of a real data-pipeline bug.
 */
export async function loadBinaries(url: string): Promise<BinariesData | null> {
  let res: Response;
  try {
    res = await fetch(url);
  } catch {
    return null;
  }
  if (!res.ok) return null;
  const buf = await res.arrayBuffer();
  if (buf.byteLength < 4) return null;
  const magic = new TextDecoder('ascii').decode(new Uint8Array(buf, 0, 4));
  if (magic !== MAGIC) return null;
  return parseBinaries(buf);
}
