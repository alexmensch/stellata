// Binary inference and the wings-bit claimants. See README.md.

import {
  recordHasLight,
  type DistVia,
} from '../../../src/catalog-format/record/catalog-pure';
import { ascending } from '../../../src/astro-core/order-pure';
import type { MultiplicityDerivedCounts } from './multiplicity-stage-pure';
import type { Sorted } from '../record/record-phase';

// Pairs within this 3D distance are flagged as a physical binary/multiple
// system. 0.005 pc ≈ 1030 AU — wide-binary territory. Gaia resolves most
// bound pairs wider than ~0.5 arcsec so this captures the visually-
// renderable cases.
export const BINARY_MAX_SEP_PC = 0.005;

/** The fields `inferBinaries` and the claimants read. */
export interface BinaryStar {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly absmag: number;
  readonly flags: number;
}

// Index of the brightest (lowest absmag) lit star in `indices`, or -1 when
// none is. Single point of truth for the "primary = brightest of group"
// convention every claimant of FLAG_BINARY_PRIMARY shares.
export function pickBrightest(
  stars: readonly Pick<BinaryStar, 'absmag' | 'flags'>[],
  indices: readonly number[],
): number {
  let bestIdx = -1;
  let bestMag = Infinity;
  for (const i of indices) {
    if (!recordHasLight(stars[i].flags)) continue;
    const m = stars[i].absmag;
    if (m < bestMag) {
      bestMag = m;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/** What may set FLAG_BINARY_PRIMARY, in precedence order. README.md#binary-primary-claims. */
export const PRIMARY_CLAIMANTS = ['geometric', 'ccdm', 'pair-variable', 'renderable-companion'] as const;
export type PrimaryClaimantName = (typeof PRIMARY_CLAIMANTS)[number];

/** Records some evidence lists together; `id` is the key the evidence lists them under, null where it has none. */
export interface RecordGroup {
  readonly id: string | null;
  readonly members: readonly number[];
}

/** One claimant's answer for one group: `record` is the member it picks. */
export type PrimaryVerdict = { readonly record: number; readonly group: RecordGroup } & (
  | { readonly kind: 'claimed' }
  /** The group already holds a primary, `holder`. */
  | { readonly kind: 'group-claimed'; readonly holder: number }
  | { readonly kind: 'optical' }
);

/** A claimant, handed every record an earlier claimant took. Holds no reference to it past the call. */
export type PrimaryClaimant = (claimed: ReadonlySet<number>) => readonly PrimaryVerdict[];

export type ClaimVerdict = PrimaryVerdict & { readonly claimant: PrimaryClaimantName };

export function claimedRecords(verdicts: readonly PrimaryVerdict[]): number[] {
  return verdicts.filter((v) => v.kind === 'claimed').map((v) => v.record);
}

/** README.md#binary-primary-claims. */
export function binaryPrimaries(
  claimants: Readonly<Record<PrimaryClaimantName, PrimaryClaimant>>,
): { readonly primaries: ReadonlySet<number>; readonly verdicts: readonly ClaimVerdict[] } {
  const primaries = new Set<number>();
  const verdicts: ClaimVerdict[] = [];
  for (const claimant of PRIMARY_CLAIMANTS) {
    const answered = claimants[claimant](primaries);
    for (const record of claimedRecords(answered)) primaries.add(record);
    for (const v of answered) verdicts.push({ ...v, claimant });
  }
  return { primaries, verdicts };
}

// Vetoes a freshly-picked primary before it is claimed — the CCDM
// optical-double gate (see isOpticalDoubleMember).
export type OpticalPredicate = (
  primaryIdx: number,
  memberIndices: readonly number[],
) => boolean;

/** README.md#ccdm-double-star-cross-match. A group with no lit member gets no verdict. */
export function groupPrimaryClaims(
  stars: readonly Pick<BinaryStar, 'absmag' | 'flags'>[],
  groups: readonly RecordGroup[],
  claimed: ReadonlySet<number>,
  isOptical?: OpticalPredicate,
): PrimaryVerdict[] {
  const verdicts: PrimaryVerdict[] = [];
  const mine = new Set<number>();
  for (const group of groups) {
    const record = pickBrightest(stars, group.members);
    if (record === -1) continue;
    const holders = group.members.filter((i) => claimed.has(i) || mine.has(i));
    if (holders.length > 0) {
      verdicts.push({ kind: 'group-claimed', record, group, holder: pickBrightest(stars, holders) });
    } else if (isOptical?.(record, group.members)) {
      verdicts.push({ kind: 'optical', record, group });
    } else {
      verdicts.push({ kind: 'claimed', record, group });
      mine.add(record);
    }
  }
  return verdicts;
}

// When the same HIP appears on multiple rows (rare; binary companions sharing
// an identifier) the FIRST occurrence wins, so against the apparent-V-sorted
// records the value is the apparently brightest row. Shared
// between the stick-figure resolver and the CCDM doubles pass so the two never
// disagree on a duplicate.
export function buildHipToIndex(
  stars: Sorted<{ readonly hip: number | null }>,
): Map<number, number> {
  const m = new Map<number, number>();
  for (let i = 0; i < stars.length; i++) {
    const h = stars[i].hip;
    if (h !== null && h > 0 && !m.has(h)) m.set(h, i);
  }
  return m;
}

/** Each HIP group's in-catalogue records, ascending and deduplicated, under its id; a group with none is dropped. */
export function resolveGroups(
  groups: Iterable<readonly [id: string | null, hips: Iterable<number>]>,
  hipToIndex: ReadonlyMap<number, number>,
): RecordGroup[] {
  const out: RecordGroup[] = [];
  for (const [id, hips] of groups) {
    const members = [...new Set([...hips].flatMap((h) => hipToIndex.get(h) ?? []))].sort(ascending);
    if (members.length > 0) out.push({ id, members });
  }
  return out;
}

// ---- CCDM optical-double suppression ------------------------------------

// Bound stellar pairs sit within the Galactic tidal-disruption limit for
// field binaries (~1 pc); a wider 3D split is a line-of-sight optical
// double. Mirrors the binaries pipeline's Stage-5 SEPARATION_LIMIT_PC.
export const OPTICAL_DOUBLE_MIN_SEP_PC = 1.0;

/** Whether a record's distance rests on a Gaia parallax, raw or through the
 *  Bailer-Jones 2021 (/data/papers/index.md#bailerjones2021) posterior
 *  over it. The optical-double suppression needs it
 *  because a separation is only trustworthy when both stars' distances are: a
 *  Hipparcos or courier parallax carries error bars wide enough to put a bound
 *  pair kiloparsecs apart, which reads as an optical double. */
export function hasGaiaQualityDistance(distVia: DistVia | null): boolean {
  return distVia === 'gaia_dr3_inversion' || distVia === 'bailer_jones';
}

export interface OpticalDoubleStar {
  absmag: number;
  flags: number;
  x: number;
  y: number;
  z: number;
  hip: number | null;
  gaiaSourceId: string | null;
  /** The tier this record's own distance came from — see `hasGaiaQualityDistance`. */
  distVia: DistVia | null;
  pairComponent: boolean;
}

export interface OpticalDoubleContext {
  // HIPs / Gaia source_ids that are a component of a kept physical pair in
  // data/binaries/multiples.tsv (Stage 5 classified them bound), unioned
  // with the curated KNOWN_VISUAL_DOUBLES. A primary in either set has
  // independent physical evidence — its wings stand regardless of CCDM
  // group geometry.
  physicalHips: ReadonlySet<number>;
  physicalGaia: ReadonlySet<string>;
  minSepPc: number;
}

// True when a CCDM group member is a line-of-sight optical double with no
// independent physical evidence: the wings pass vetoes its picked primary on
// it, and system membership drops each member it holds for. See
// /scripts/catalog/multiplicity/README.md#ccdm-double-star-cross-match.
//
// Fires only on positive evidence the asserted pair is optical — the nearest
// same-group sibling with a Gaia-quality distance sits farther than
// ctx.minSepPc in 3D. It never fires on mere absence of physical evidence, so
// a noisy parallax can't strip a real pair. Returns false when any holds:
//  - the member is a component of a kept physical pair, or a pair variable — the
//    geometric claim is honoured upstream, by groupPrimaryClaims skipping a
//    group with a claimed member;
//  - the member lacks a Gaia-quality distance (separation untrustworthy);
//  - no same-group sibling with a Gaia-quality distance exists to measure.
export function isOpticalDoubleMember(
  memberIdx: number,
  memberIndices: readonly number[],
  stars: readonly OpticalDoubleStar[],
  ctx: OpticalDoubleContext,
): boolean {
  const p = stars[memberIdx];
  if (p.pairComponent) return false;
  if (p.hip !== null && ctx.physicalHips.has(p.hip)) return false;
  if (p.gaiaSourceId !== null && ctx.physicalGaia.has(p.gaiaSourceId)) return false;
  if (!hasGaiaQualityDistance(p.distVia)) return false;

  let nearestSq = Infinity;
  for (const j of memberIndices) {
    if (j === memberIdx) continue;
    const q = stars[j];
    if (!hasGaiaQualityDistance(q.distVia)) continue;
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const dz = q.z - p.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < nearestSq) nearestSq = d2;
  }
  if (nearestSq === Infinity) return false;
  return nearestSq > ctx.minSepPc * ctx.minSepPc;
}

/** README.md#geometric-binary-inference; `nearest` is -1 where no neighbour lies within BINARY_MAX_SEP_PC. */
export function inferBinaries(
  stars: Sorted<BinaryStar>,
): {
  nearest: Int32Array;
  counts: Pick<MultiplicityDerivedCounts, 'binaryPairs' | 'binaryMutualPairs'>;
  mutual: (readonly [number, number])[];
} {
  const cell = BINARY_MAX_SEP_PC;
  const cellInv = 1 / cell;
  const grid = new Map<number, number[]>();
  const n = stars.length;

  const hashKey = (ix: number, iy: number, iz: number): number =>
    ix * 73856093 + iy * 19349663 + iz * 83492791;

  for (let i = 0; i < n; i++) {
    const s = stars[i];
    const ix = Math.floor(s.x * cellInv);
    const iy = Math.floor(s.y * cellInv);
    const iz = Math.floor(s.z * cellInv);
    const key = hashKey(ix, iy, iz);
    const bucket = grid.get(key);
    if (bucket) bucket.push(i);
    else grid.set(key, [i]);
  }

  const sepSq = BINARY_MAX_SEP_PC * BINARY_MAX_SEP_PC;
  const nearest = new Int32Array(n).fill(-1);
  let pairs = 0;

  for (let i = 0; i < n; i++) {
    const s = stars[i];
    const ix = Math.floor(s.x * cellInv);
    const iy = Math.floor(s.y * cellInv);
    const iz = Math.floor(s.z * cellInv);
    let bestIdx = -1;
    let bestSq = sepSq;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const bucket = grid.get(hashKey(ix + dx, iy + dy, iz + dz));
          if (!bucket) continue;
          for (const j of bucket) {
            if (j === i) continue;
            const t = stars[j];
            const dxv = t.x - s.x;
            const dyv = t.y - s.y;
            const dzv = t.z - s.z;
            const d2 = dxv * dxv + dyv * dyv + dzv * dzv;
            if (d2 < bestSq) {
              bestSq = d2;
              bestIdx = j;
            }
          }
        }
      }
    }
    if (bestIdx !== -1) {
      nearest[i] = bestIdx;
      pairs++;
    }
  }

  const mutual = mutualPairs(nearest);
  return { nearest, counts: { binaryPairs: pairs, binaryMutualPairs: mutual.length }, mutual };
}

/** Each A↔B where each is the other's directed nearest, once, as [lower index, higher]. */
export function mutualPairs(nearest: ArrayLike<number>): (readonly [number, number])[] {
  const out: (readonly [number, number])[] = [];
  for (let i = 0; i < nearest.length; i++) {
    const j = nearest[i];
    if (j > i && nearest[j] === i) out.push([i, j]);
  }
  return out;
}

/** The brighter of each mutual pair. README.md#geometric-binary-inference. */
export function geometricClaims(
  stars: readonly Pick<BinaryStar, 'absmag' | 'flags'>[],
  mutual: readonly (readonly [number, number])[],
  claimed: ReadonlySet<number>,
): PrimaryVerdict[] {
  return groupPrimaryClaims(stars, mutual.map((members) => ({ id: null, members })), claimed);
}

/** Each pair variable, as a group of its own. README.md#binary-primary-claims. */
export function pairVariableClaims(
  stars: Sorted<Pick<BinaryStar, 'absmag' | 'flags'> & { readonly pairComponent: boolean }>,
  claimed: ReadonlySet<number>,
): PrimaryVerdict[] {
  const alone = stars.flatMap((s, i): RecordGroup[] => (s.pairComponent ? [{ id: null, members: [i] }] : []));
  return groupPrimaryClaims(stars, alone, claimed);
}
