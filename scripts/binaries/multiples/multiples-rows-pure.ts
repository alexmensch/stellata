// One multiples.tsv record per component: a kept pair's two, and a SIMBAD-known component's standalone one. See README.md.

import type { UnitVector } from '../../../src/astro-core/equatorial-basis';
import { jdOfJulianYear } from '../../../src/astro-core/precession';
import type { BailerJonesIndex } from '../../catalog/distance/refinement/distance-overrides-pure';
import { dustDimmedAt } from '../../catalog/parse/gcvs/gcvs-index';
import { resolveSpect, type ResolvedSpect } from '../components/component-spect-pure';
import { componentHd } from '../components/component-hd-pure';
import { canonicalCompLetter, componentKey } from '../component-tokens-pure';
import { componentHip, routeAstrometry, sceneDirection, type ComponentAstrometry, type PairAstrometry, type RoutedIdentifiers } from '../astrometry/routes-pure';
import { measuredParallax } from '../astrometry/parallax-pure';
import type { LitIndices } from '../components/component-light';
import type { SimbadWdsXid } from '../load/simbad-pure';
import { pairSystemId } from '../multiples-row-key-pure';
import { massOf, spectralMass, type SpectralMass } from '../masses/mass-estimate-pure';
import { resolveMassRatio, type PairMassEvidence } from '../masses/mass-ratio-pure';
import { mscMassEvidence } from '../masses/msc-mass-evidence-pure';
import { ORBIT_VIA_PROPERTIES, OWN, gaiaFields, hipFields, type AstrometryVia, type GaiaFields, type HipFields, type MultiplesRecord, type MultiplesRecordFields } from '../multiples-record-pure';
import { measuredAu } from '../orbits/nss-elements-pure';
import { keplerSemimajorAxisAu, type PairOrbit } from '../orbits/select-orbit-pure';
import { standalonePlacement, type ComponentPlacement, type PairSides, type SystemPlacement } from '../placement/placement-pure';
import { ownGaia, type DecomposedPair, type ResolvedComponent, type SourceLetters } from '../resolve/components-pure';
import type { AnchorOffsets } from './anchor-offsets-pure';
import type { componentIdentifierStars } from '../identifier-stars/identifier-stars-pure';
import { pairSourceOf } from './pair-source-pure';
import { componentPhotometry, ownPhotometryKeys, photometryKeys, type PhotometryKeys } from './component-photometry-pure';
import { pairMagnitudes, wdsDmag, type PairMagnitudes } from './pair-photometry-pure';

/** An unresolved spectroscopic companion at half the primary's mass:
 *  q = M₂ / (M₁ + M₂) = 1/3, near the SB1 mass-ratio mode. */
export const UNKNOWN_COMPANION_MASS_RATIO_Q = 1.0 / 3.0;
/** The Kepler estimate's primary mass when its type gives none; a ∝ M^⅓,
 *  so a factor-2 error moves it ~26%. */
export const DEFAULT_PRIMARY_MASS_MSUN = 1.0;
/** e = 0 publishes no ω; π/2 puts conjunction at T₀, the eclipser minimum-epoch convention. */
export const CIRCULAR_ORBIT_OMEGA_RAD = Math.PI / 2.0;

export interface ScenePosition {
  readonly xPc: number;
  readonly yPc: number;
  readonly zPc: number;
  readonly distPc: number;
}

function positionAt(u: UnitVector, distPc: number): ScenePosition {
  return { xPc: u.x * distPc, yPc: u.y * distPc, zPc: u.z * distPc, distPc };
}

/** WDS `date_last`, a year, as the JD its start falls on. */
export function wdsYearToJd(year: number | null): number | null {
  return year === null ? null : jdOfJulianYear(year);
}

interface PlacedPosition {
  readonly position: ScenePosition | null;
  readonly astrometryVia: AstrometryVia;
}

/** README.md#where-a-component-is-drawn: along its own direction where it measured a parallax, else its group's primary's. */
export function place(a: ComponentAstrometry, placement: Pick<ComponentPlacement, 'distPc' | 'direction'> | null): PlacedPosition {
  if (placement === null) return { position: null, astrometryVia: a.astrometryVia };
  if (a.astrometryVia !== 'unresolved' && measuredParallax(a) !== null) return { position: positionAt(sceneDirection(a), placement.distPc), astrometryVia: a.astrometryVia };
  return { position: positionAt(placement.direction, placement.distPc), astrometryVia: 'system_inherited' };
}

function positionFields(p: ScenePosition | null): Pick<MultiplesRecord, 'x_pc' | 'y_pc' | 'z_pc' | 'distPc'> {
  return { x_pc: p?.xPc ?? null, y_pc: p?.yPc ?? null, z_pc: p?.zPc ?? null, distPc: p?.distPc ?? null };
}

/** One side of a pair, its lookups made once. */
interface PairSide {
  readonly c: ResolvedComponent;
  readonly placed: PlacedPosition;
  readonly keys: PhotometryKeys;
  readonly spectral: ResolvedSpect;
}

function pairSide(c: ResolvedComponent, astrometry: ComponentAstrometry, placement: ComponentPlacement | null, { indices, letters }: PairRowsContext): PairSide {
  return { c, placed: place(astrometry, placement), keys: photometryKeys(c, indices), spectral: resolveSpect(c, letters, indices) };
}

type ComponentFields = Pick<
  MultiplesRecordFields,
  'comp' | 'hd' | 'x_pc' | 'y_pc' | 'z_pc' | 'distPc' | 'absmag' | 'ci' | 'spect'
  | 'astrometryVia' | 'spectVia' | 'photometryVia'
> & GaiaFields & HipFields;

/** `ownKeys` is null on the primary's own row. */
function componentFields(
  side: PairSide, ownKeys: PhotometryKeys | null, { indices }: PairRowsContext,
): ComponentFields {
  const { c, placed: { position, astrometryVia } } = side;
  const { spect, spectVia } = side.spectral;
  return {
    comp: c.component, ...hipFields(c.hip), ...gaiaFields(c.gaia), hd: componentHd(c, indices), ...positionFields(position),
    ...componentPhotometry(side.keys, ownKeys, position?.distPc ?? null, indices),
    spect, astrometryVia, spectVia,
  };
}

type OrbitFields = Pick<MultiplesRecord, 'pDays' | 'tJd' | 'e' | 'aAU' | 'iRad' | 'omegaRad' | 'OmegaRad' | 'q' | 'qVia' | 'aVia'>;

const NO_ORBIT_FIELDS: OrbitFields = {
  pDays: null, tJd: null, e: null, aAU: null, iRad: null, omegaRad: null, OmegaRad: null, q: null, qVia: 'none', aVia: 'none',
};

/** A component's spectral-type mass as Stage 6 read it, and what became of it. */
export interface MassRead {
  readonly mass: SpectralMass;
  /** The type it was read off; empty for none. */
  readonly spect: string;
  /** Read for q: `fed` when q came from the two types, null when a source ranked ahead of them answered. */
  readonly q: 'fed' | 'unfed' | null;
  /** Read for a Kepler a that was written: null when q's own source gave the primary's mass, `default` when nothing did. */
  readonly a: 'fed' | 'default' | null;
}

/** Each side's mass as Stage 6 read it; null where it read none. */
export interface PairMassReads {
  readonly primary: MassRead | null;
  readonly secondary: MassRead | null;
}

const NO_MASS_READS: PairMassReads = { primary: null, secondary: null };

export interface PairOrbitFields {
  readonly fields: OrbitFields;
  readonly masses: PairMassReads;
}

/** The orbit's elements, q from `resolveMassRatio`, then — on the
 *  estimated-element routes only — a circular ω backstopped, and a Kepler a
 *  there or where Stage 4 withheld an overweight one:
 *  README.md#what-each-column-carries */
export function orbitFields(orbit: PairOrbit, evidence: PairMassEvidence): PairOrbitFields {
  if (orbit.orbitVia === 'none') return { fields: NO_ORBIT_FIELDS, masses: NO_MASS_READS };
  const el = orbit.elements;
  const estimated = ORBIT_VIA_PROPERTIES[orbit.orbitVia].estimatedElements;
  const primaryMass = spectralMass(evidence.primaryType.spect);
  const ratio = resolveMassRatio(el.q, evidence, estimated ? UNKNOWN_COMPANION_MASS_RATIO_Q : null);
  const { q } = ratio;
  let aUse: MassRead['a'] = null;
  let omegaRad = el.periastronRad;
  const aWithheld = el.a?.kind === 'withheld_overweight';
  let aAU = measuredAu(el);
  let aVia: MultiplesRecord['aVia'] = aAU === null ? 'none' : 'catalog';
  if (estimated && omegaRad === null && el.e === 0) omegaRad = CIRCULAR_ORBIT_OMEGA_RAD;
  if ((estimated || aWithheld) && aAU === null && el.pDays !== null && q !== null) {
    const typeMsun = ratio.primaryMsun === null ? massOf(primaryMass) : null;
    const kepler = keplerSemimajorAxisAu(el.pDays, (ratio.primaryMsun ?? typeMsun ?? DEFAULT_PRIMARY_MASS_MSUN) / (1.0 - q));
    if (kepler !== null) {
      aAU = kepler;
      aVia = 'kepler_mass_estimate';
      if (ratio.types === 'fed' || typeMsun !== null) aUse = 'fed';
      else if (ratio.primaryMsun === null) aUse = 'default';
    }
  }
  const read = (mass: SpectralMass, spect: string, uses: Pick<MassRead, 'q' | 'a'>): MassRead | null =>
    (uses.q === null && uses.a === null ? null : { mass, spect, ...uses });
  return {
    fields: { pDays: el.pDays, tJd: el.tJd, e: el.e, aAU, iRad: el.iRad, omegaRad, OmegaRad: el.nodeRad, q, qVia: ratio.via, aVia },
    masses: {
      primary: read(primaryMass, evidence.primaryType.spect, { q: ratio.types, a: aUse }),
      secondary: read(spectralMass(evidence.secondaryType.spect), evidence.secondaryType.spect, { q: ratio.types, a: null }),
    },
  };
}

function geometryFields(p: DecomposedPair, mags: PairMagnitudes): Pick<
  MultiplesRecord, 'sepArcsec' | 'paDeg' | 'sepPaEpochJd' | 'dmag' | 'magPri' | 'magSec'
> {
  return {
    sepArcsec: p.pair.rhoLast, paDeg: p.pair.thetaLast, sepPaEpochJd: wdsYearToJd(p.pair.dateLast),
    dmag: wdsDmag(mags.magPri, mags.magSec), magPri: mags.magPri, magSec: mags.magSec,
  };
}

function anchorFields(
  wdsId: string, tok: string, anchors: AnchorOffsets,
): Pick<MultiplesRecord, 'anchorSepArcsec' | 'anchorPaDeg' | 'anchorComp'> {
  const offset = anchors.offsets.get(componentKey(wdsId, tok));
  return {
    anchorSepArcsec: offset?.sepArcsec ?? null, anchorPaDeg: offset?.paDeg ?? null, anchorComp: anchors.choices.get(wdsId)?.pair.primary.component ?? null,
  };
}

export interface PairRowsContext {
  readonly indices: LitIndices;
  readonly anchors: AnchorOffsets;
  /** Each system's Gaia sources and the components holding them. */
  readonly letters: SourceLetters;
}

export interface StandaloneContext extends PairRowsContext {
  readonly closestCompanion: ReadonlyMap<string, number>;
  readonly placement: SystemPlacement;
  readonly bailerJones: BailerJonesIndex;
}

export interface PairRows {
  readonly rows: readonly [MultiplesRecord, MultiplesRecord];
  /** The pair's magnitudes came from the MSC: WDS printed none. */
  readonly mscMags: boolean;
  readonly masses: PairMassReads;
}

export interface PairContext extends PairRowsContext {
  /** Whose star each side's identifiers name. */
  readonly starsOf: ReturnType<typeof componentIdentifierStars>;
}

/** A kept pair's two records; null when neither side is placed. */
export function pairRows(
  p: DecomposedPair, astrometry: PairAstrometry, orbit: PairOrbit,
  at: PairSides, ctx: PairContext,
): PairRows | null {
  const { indices, anchors, starsOf } = ctx;
  const ps = pairSide(p.primary, astrometry.primary, at.primary, ctx);
  const ss = pairSide(p.secondary, astrometry.secondary, at.secondary, ctx);
  if (ps.placed.position === null && ss.placed.position === null) return null;
  const { wdsId } = p.pair;
  const pri = componentFields(ps, null, ctx);
  const identified = (c: ResolvedComponent) => ({ c, stars: starsOf(c, p) });
  const sec = componentFields(ss, ownPhotometryKeys(identified(p.secondary), identified(p.primary), indices), ctx);
  const sTok = canonicalCompLetter(p.primary.component, p.secondary.component);
  const mags = pairMagnitudes(p.pair, p.primary.component, sTok, indices.msc);
  const { fields, masses } = orbitFields(orbit, {
    primaryType: ps.spectral.massType, secondaryType: ss.spectral.massType, distPc: pri.distPc, mags,
    ...mscMassEvidence(indices.msc.massesBySystem.get(wdsId), {
      primary: p.primary.component, secondary: sTok, pDays: orbit.orbitVia === 'none' ? null : orbit.elements.pDays,
    }),
  });
  const shared = {
    systemId: pairSystemId(p.pair),
    pairSource: pairSourceOf(p.pair),
    regime: ORBIT_VIA_PROPERTIES[orbit.orbitVia].regime,
    orbitVia: orbit.orbitVia,
    gaiaSolution: orbit.orbitVia === 'gaia_nss' ? orbit.gaiaSolution : null,
    ...fields,
    ...geometryFields(p, mags),
  };
  return {
    rows: [
      { ...shared, ...pri, orbitRole: 'primary', ...anchorFields(wdsId, p.primary.component, anchors) },
      { ...shared, ...sec, orbitRole: 'secondary', ...anchorFields(wdsId, sTok, anchors) },
    ],
    mscMags: mags.source === 'msc',
    masses,
  };
}

/** A SIMBAD-known component no kept pair emitted: `-_<comp>` system id, no orbit, no pair geometry. */
export function standaloneRow(
  xid: SimbadWdsXid, { indices, anchors, letters, closestCompanion, placement, bailerJones }: StandaloneContext,
): MultiplesRecord {
  const ids: RoutedIdentifiers = {
    gaia: xid.gaiaSourceId === null ? null : ownGaia(xid.gaiaSourceId, 'simbad_xid'),
    hip: xid.hip === null ? null : { value: xid.hip, origin: OWN },
  };
  const astrometry = routeAstrometry(ids, xid.gaiaSourceId === null ? null : closestCompanion.get(xid.gaiaSourceId) ?? null, indices);
  const published = dustDimmedAt(indices.dustDimmed, xid.gaiaSourceId, componentHip(ids, indices))?.published.dist_pc ?? null;
  const { position, astrometryVia } = place(astrometry, standalonePlacement(placement, xid, astrometry, { published, bailerJones }));
  const { spect, spectVia } = resolveSpect({ ...ids, wdsId: xid.wdsId, component: xid.component }, letters, indices);
  return {
    systemId: `${xid.wdsId}-_${xid.component}`, comp: xid.component, hd: componentHd(ids, indices),
    ...hipFields(ids.hip),
    ...gaiaFields(ids.gaia),
    ...positionFields(position), absmag: null, ci: null, spect, regime: 0,
    astrometryVia, orbitVia: 'none', gaiaSolution: null, spectVia, photometryVia: 'none', orbitRole: 'standalone', pairSource: null,
    ...NO_ORBIT_FIELDS,
    sepArcsec: null, paDeg: null, sepPaEpochJd: null, dmag: null, magPri: null, magSec: null,
    ...anchorFields(xid.wdsId, xid.component, anchors),
  };
}
