// Where a promoted component sits, and what measured it there. See README.md#position.

import { pairKeplerParams, relationBaselineOffsetPc } from '../../../../src/catalog-format/binaries/kepler-relation';
import { ARCSEC_TO_RAD } from '../../../../src/astro-core/astronomy-constants';
import { alongBasis, equatorialTangentBasisAt, polarToTangent } from '../../../../src/astro-core/equatorial-basis';
import { OPTICAL_DOUBLE_MIN_SEP_PC } from '../../multiplicity/binary-flags-pure';
import { carriesOthersIdsAlone, carriesOwnId, isApartFrom } from '../../../binaries/identifier-stars/identifier-stars-pure';
import { ORBIT_VIA_PROPERTIES } from '../../../binaries/multiples-record-pure';
import type { MultiplesTsvRow } from '../multiples-row';
import { rebasedAnchorOffset, type AnchorOffsetRow } from './anchor-offset-pure';

// Math.sqrt, not held-record's Math.hypot: the two can differ in the last bit,
// and placements bake into catalog.bin.
function distFromSol(x: number, y: number, z: number): number {
  return Math.sqrt(x * x + y * y + z * z);
}

/** What placed a component: README.md#position. */
export type PlaceWitness = 'own-fit' | 'orbit' | 'wds-pair' | 'root-offset';

interface ScenePlace {
  x: number;
  y: number;
  z: number;
  distPc: number;
}

export interface CompanionPlacement extends ScenePlace {
  witness: PlaceWitness;
}

/** Why a component is not placed: its pair measures no offset, or nothing it is offset from has a place of its own. */
export type Unplaced = 'no-position' | 'no-measured-place';

/** A star's own place, never one lent to it — README.md#position. */
export interface ProjectionAnchor {
  x: number;
  y: number;
  z: number;
}

type PlacedOffsetRow = AnchorOffsetRow & Pick<MultiplesTsvRow, 'distPc'>;

/** Whether the system placement puts a row's component with the system's anchor: README.md#outside-the-anchors-group. */
export function isInAnchorsGroup(row: Pick<MultiplesTsvRow, 'distPc'>, anchorRow: Pick<MultiplesTsvRow, 'distPc'>): boolean {
  return row.distPc !== null || anchorRow.distPc === null;
}

/** A placed star of the system and its row, whose Stage 6 offset re-bases another row's onto it. */
export interface FrameStar {
  row: PlacedOffsetRow;
  at: ProjectionAnchor;
}

/** What a pair's secondary may be placed from. */
export interface PlaceSources {
  /** The pair's primary: its record, its parent component's, or its row's own measured place. */
  pairOrigin: ProjectionAnchor | null;
  frame: FrameStar | null;
}

// θ is WDS position angle, degrees east of north at the primary, on the ICRS
// tangent basis the runtime's sky→ICRS orbit projection also rides.
export function projectFromSepPa(
  primaryX: number,
  primaryY: number,
  primaryZ: number,
  sepArcsec: number,
  paDeg: number,
): ScenePlace | null {
  const at = equatorialTangentBasisAt(primaryX, primaryY, primaryZ);
  if (at === null) return null;
  const { basis, rPc: distPc } = at;
  const offset = polarToTangent(sepArcsec, paDeg);
  const offsetN = offset.northArcsec * ARCSEC_TO_RAD;
  const offsetE = offset.eastArcsec * ARCSEC_TO_RAD;
  // Small-angle: linear in parsecs at the primary's distance.
  const offsetRad = alongBasis(basis, 0, offsetE, offsetN);
  return offsetFrom({ x: primaryX, y: primaryY, z: primaryZ }, {
    x: offsetRad.x * distPc, y: offsetRad.y * distPc, z: offsetRad.z * distPc,
  });
}

function offsetFrom(from: ProjectionAnchor, by: ProjectionAnchor): ScenePlace {
  const x = from.x + by.x;
  const y = from.y + by.y;
  const z = from.z + by.z;
  return { x, y, z, distPc: distFromSol(x, y, z) };
}

/** README.md#projected-separation-tidal-gate. */
export function projectionBeyondTidalLimit(
  anchorX: number,
  anchorY: number,
  anchorZ: number,
  sepArcsec: number,
): boolean {
  return sepArcsec * ARCSEC_TO_RAD * distFromSol(anchorX, anchorY, anchorZ) > OPTICAL_DOUBLE_MIN_SEP_PC;
}

/** README.md#position. */
export function hasIndependentFitRoute(row: MultiplesTsvRow, anchorRow: MultiplesTsvRow | null): boolean {
  switch (row.astrometryVia) {
    case 'gaia_5p': return isApartFrom(row.stars.gaia, anchorRow?.stars.gaia ?? null);
    case 'hip2_long_baseline': return isApartFrom(row.stars.hip, anchorRow?.stars.hip ?? null);
    default: return false;
  }
}

/** The place a row's own star was measured at; null where Stage 6 lent it its system's. */
export function measuredPlace(row: MultiplesTsvRow): ScenePlace | null {
  const { x_pc: x, y_pc: y, z_pc: z, distPc } = row;
  if (x === null || y === null || z === null || distPc === null) return null;
  return row.astrometryVia === 'system_inherited' || carriesOthersIdsAlone(row) ? null : { x, y, z, distPc };
}

// Separate from the route test: the refusal gate asks about the route, and a
// row on one with no xyz places nothing.
export function resolveIndependentAstrometry(row: MultiplesTsvRow, anchorRow: MultiplesTsvRow | null): CompanionPlacement | null {
  const place = hasIndependentFitRoute(row, anchorRow) ? measuredPlace(row) : null;
  return place === null ? null : { ...place, witness: 'own-fit' };
}

function projected(from: ProjectionAnchor, sepArcsec: number, paDeg: number, witness: PlaceWitness): CompanionPlacement | 'beyond-tidal' | null {
  if (projectionBeyondTidalLimit(from.x, from.y, from.z, sepArcsec)) return 'beyond-tidal';
  const place = projectFromSepPa(from.x, from.y, from.z, sepArcsec, paDeg);
  return place === null ? null : { ...place, witness };
}

function resolveFrameOffset(row: PlacedOffsetRow, frame: FrameStar | null): CompanionPlacement | 'beyond-tidal' | null {
  const offset = frame === null || !isInAnchorsGroup(row, frame.row) ? null : rebasedAnchorOffset(row, frame.row);
  return frame === null || offset === null ? null : projected(frame.at, offset.sepArcsec, offset.paDeg, 'root-offset');
}

/** Whether the pair's orbit outranks its WDS separation: README.md#an-orbit-against-a-wds-separation. */
function orbitOutranksWds(row: MultiplesTsvRow): boolean {
  return ORBIT_VIA_PROPERTIES[row.orbitVia].fitsResolvedPositions && row.aVia === 'catalog';
}

/** A secondary's placement, or why it has none. */
export function resolvePosition(
  row: MultiplesTsvRow,
  primary: MultiplesTsvRow | null,
  { pairOrigin, frame }: PlaceSources,
): CompanionPlacement | 'beyond-tidal' | Unplaced {
  const independent = resolveIndependentAstrometry(row, primary);
  if (independent !== null) return independent;
  if (pairOrigin === null) {
    const own = carriesOwnId(row) ? measuredPlace(row) : null;
    return own === null ? resolveFrameOffset(row, frame) ?? 'no-measured-place' : { ...own, witness: 'own-fit' };
  }
  const { sepArcsec, paDeg } = row;
  const wds = sepArcsec === null || sepArcsec === 0 || paDeg === null ? null : { sepArcsec, paDeg };
  const orbit = pairKeplerParams(row);
  if (orbit !== null && (wds === null || orbitOutranksWds(row))) {
    return { ...offsetFrom(pairOrigin, relationBaselineOffsetPc(row, orbit, pairOrigin)), witness: 'orbit' };
  }
  if (wds === null) return 'no-position';
  return projected(pairOrigin, wds.sepArcsec, wds.paDeg, 'wds-pair') ?? 'no-position';
}

/** README.md#position-for-pair-row-primaries. */
export function resolveEscapePosition(primary: MultiplesTsvRow, frame: { row: MultiplesTsvRow; at: ProjectionAnchor }): CompanionPlacement | 'beyond-tidal' | null {
  return resolveIndependentAstrometry(primary, frame.row) ?? resolveFrameOffset(primary, frame);
}
