// One multiples.tsv record per component: a kept pair's two, and a SIMBAD-known component's standalone one. See README.md.

import { CATALOG_SCENE_EPOCH } from '../../../src/catalog-format/record/catalog-pure';
import { directionAtEpoch } from '../../../src/astro-core/equatorial-basis';
import { jdOfJulianYear } from '../../../src/astro-core/precession';
import { athygRowFor, resolveSpect } from '../components/component-spect-pure';
import { componentHd } from '../components/component-hd-pure';
import { canonicalCompLetter, componentKey } from '../component-tokens-pure';
import { routeAstrometry, type ComponentAstrometry, type PairAstrometry, type RoutedIdentifiers } from '../astrometry/routes-pure';
import { positiveParallaxMas } from '../astrometry/system-anchors-pure';
import type { AthygRow } from '../load/athyg-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import type { SimbadWdsXid } from '../load/simbad-pure';
import { pairSystemId } from '../multiples-row-key-pure';
import { massOf, massRatio, spectralMass, type SpectralMass } from '../masses/mass-estimate-pure';
import { ORBIT_VIA_PROPERTIES, OWN, gaiaFields, hipFields, type AstrometryVia, type GaiaFields, type HipFields, type MultiplesRecord, type MultiplesRecordFields, type PhotometryVia } from '../multiples-record-pure';
import { measuredAu } from '../orbits/nss-elements-pure';
import { keplerSemimajorAxisAu, type PairOrbit } from '../orbits/select-orbit-pure';
import { ownGaia, valueOf, type DecomposedPair, type ResolvedComponent } from '../resolve/components-pure';
import type { AnchorOffsets } from './anchor-offsets-pure';
import type { ComponentSources } from '../components/component-sources';
import { gaiaPhotometryAbsmagCi } from './gaia-photometry-pure';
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

/** The position at the scene epoch; null without a measured position and a positive parallax. */
export function positionPc(a: ComponentAstrometry): ScenePosition | null {
  const plxMas = positiveParallaxMas(a);
  if (plxMas === null || a.astrometryVia === 'unresolved') return null;
  const u = directionAtEpoch(
    { raDeg: a.raDeg, decDeg: a.decDeg }, { pmRaMasyr: a.pmraMasyr, pmDecMasyr: a.pmdecMasyr }, a.refEpoch, CATALOG_SCENE_EPOCH,
  );
  const distPc = 1000.0 / plxMas;
  return { xPc: u.x * distPc, yPc: u.y * distPc, zPc: u.z * distPc, distPc };
}

/** WDS `date_last`, a year, as the JD its start falls on. */
export function wdsYearToJd(year: number | null): number | null {
  return year === null ? null : jdOfJulianYear(year);
}

interface Placement {
  readonly position: ScenePosition | null;
  readonly astrometryVia: AstrometryVia;
}

/** The component's own position, else its system's: README.md#system-inherited-positions */
function place(own: ScenePosition | null, ownVia: AstrometryVia, systemAnchor: ScenePosition | null): Placement {
  if (own !== null) return { position: own, astrometryVia: ownVia };
  if (systemAnchor !== null) return { position: systemAnchor, astrometryVia: 'system_inherited' };
  return { position: null, astrometryVia: ownVia };
}

function positionFields(p: ScenePosition | null): Pick<MultiplesRecord, 'x_pc' | 'y_pc' | 'z_pc' | 'distPc'> {
  return { x_pc: p?.xPc ?? null, y_pc: p?.yPc ?? null, z_pc: p?.zPc ?? null, distPc: p?.distPc ?? null };
}

/** The pair partner's binding, which gates the Gaia-photometry path: README.md#gaia-photometry */
interface Partner {
  readonly gaiaSourceId: string | null;
  readonly hasAthyg: boolean;
}

/** One side of a pair, its lookups made once. */
interface PairSide {
  readonly c: ResolvedComponent;
  readonly astrometry: ComponentAstrometry;
  readonly own: ScenePosition | null;
  readonly athyg: AthygRow | null;
}

function pairSide(c: ResolvedComponent, astrometry: ComponentAstrometry, indices: IdentifierIndices): PairSide {
  return { c, astrometry, own: positionPc(astrometry), athyg: athygRowFor(c, indices) };
}

type ComponentFields = Pick<
  MultiplesRecordFields,
  'comp' | 'hd' | 'x_pc' | 'y_pc' | 'z_pc' | 'distPc' | 'absmag' | 'ci' | 'spect' | 'name'
  | 'source' | 'astrometryVia' | 'spectVia' | 'photometryVia'
> & GaiaFields & HipFields;

/** `primaryAthyg` is null on the primary's own row. */
function componentFields(
  wdsId: string, { c, astrometry, own, athyg }: PairSide, systemAnchor: ScenePosition | null,
  primaryAthyg: AthygRow | null, isPrimary: boolean, partner: Partner, { indices, sources }: Omit<PairRowsContext, 'anchors'>,
): ComponentFields {
  const { position, astrometryVia } = place(own, astrometry.astrometryVia, systemAnchor);
  const { spect, spectVia } = resolveSpect(wdsId, c, indices, sources);
  let absmag = athyg?.absmag ?? null;
  let ci = athyg?.ci ?? null;
  let photometryVia: PhotometryVia = athyg === null ? 'none'
    : isPrimary || athyg !== primaryAthyg ? 'athyg_own' : 'athyg_system_inherited';
  const gaiaSourceId = valueOf(c.gaia);
  const sharesAthygPartnerSource = partner.hasAthyg && partner.gaiaSourceId !== null && partner.gaiaSourceId === gaiaSourceId;
  if (athyg === null && astrometryVia === 'gaia_5p' && gaiaSourceId !== null && !sharesAthygPartnerSource) {
    const gaia = indices.srcToAstrometry.get(gaiaSourceId);
    const derived = gaia === undefined ? null : gaiaPhotometryAbsmagCi(gaia);
    if (derived !== null) {
      ({ absmag, ci } = derived);
      photometryVia = 'gaia_photometry';
    }
  }
  return {
    comp: c.component, ...hipFields(c.hip), ...gaiaFields(c.gaia), hd: componentHd(c, indices), ...positionFields(position),
    absmag, ci, spect, name: athyg?.proper ?? '', source: athyg === null ? 'wds' : 'athyg',
    astrometryVia, spectVia, photometryVia,
  };
}

type OrbitFields = Pick<MultiplesRecord, 'pDays' | 'tJd' | 'e' | 'aAU' | 'iRad' | 'omegaRad' | 'OmegaRad' | 'q' | 'aVia'>;

const NO_ORBIT_FIELDS: OrbitFields = {
  pDays: null, tJd: null, e: null, aAU: null, iRad: null, omegaRad: null, OmegaRad: null, q: null, aVia: 'none',
};

/** A component's spectral-type mass as Stage 6 read it, and what became of it. */
export interface MassRead {
  readonly mass: SpectralMass;
  /** Read for the q backfill: `fed` when both sides had a mass, so q came from them. */
  readonly q: 'fed' | 'unfed' | null;
  /** Read for a Kepler a that was written: `default` when the primary mass default stood in. */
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

/** The orbit's elements, q backfilled from both spectral types, then — on
 *  the estimated-element routes only — q and a circular ω backstopped, and a
 *  Kepler a there or where Stage 4 withheld an overweight one:
 *  README.md#what-each-column-carries */
export function orbitFields(orbit: PairOrbit, primarySpect: string, secondarySpect: string): PairOrbitFields {
  if (orbit.orbitVia === 'none') return { fields: NO_ORBIT_FIELDS, masses: NO_MASS_READS };
  const el = orbit.elements;
  const estimated = ORBIT_VIA_PROPERTIES[orbit.orbitVia].estimatedElements;
  const primaryMass = spectralMass(primarySpect);
  const secondaryMass = spectralMass(secondarySpect);
  let qUse: MassRead['q'] = null;
  let aUse: MassRead['a'] = null;
  let q = el.q;
  if (q === null) {
    q = massRatio(primaryMass, secondaryMass);
    qUse = q === null ? 'unfed' : 'fed';
  }
  let omegaRad = el.periastronRad;
  const aWithheld = el.a?.kind === 'withheld_overweight';
  let aAU = measuredAu(el);
  let aVia: MultiplesRecord['aVia'] = aAU === null ? 'none' : 'catalog';
  if (estimated) {
    q ??= UNKNOWN_COMPANION_MASS_RATIO_Q;
    if (omegaRad === null && el.e === 0) omegaRad = CIRCULAR_ORBIT_OMEGA_RAD;
  }
  if ((estimated || aWithheld) && aAU === null && el.pDays !== null && q !== null) {
    const own = massOf(primaryMass);
    const kepler = keplerSemimajorAxisAu(el.pDays, (own ?? DEFAULT_PRIMARY_MASS_MSUN) / (1.0 - q));
    if (kepler !== null) {
      aAU = kepler;
      aVia = 'kepler_mass_estimate';
      aUse = own === null ? 'default' : 'fed';
    }
  }
  const read = (mass: SpectralMass, uses: Pick<MassRead, 'q' | 'a'>): MassRead | null =>
    (uses.q === null && uses.a === null ? null : { mass, ...uses });
  return {
    fields: { pDays: el.pDays, tJd: el.tJd, e: el.e, aAU, iRad: el.iRad, omegaRad, OmegaRad: el.nodeRad, q, aVia },
    masses: { primary: read(primaryMass, { q: qUse, a: aUse }), secondary: read(secondaryMass, { q: qUse, a: null }) },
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
  readonly indices: IdentifierIndices;
  readonly sources: ComponentSources;
  readonly anchors: AnchorOffsets;
}

export interface PairRows {
  readonly rows: readonly [MultiplesRecord, MultiplesRecord];
  /** The pair's magnitudes came from the MSC: WDS printed none. */
  readonly mscMags: boolean;
  readonly masses: PairMassReads;
}

/** A kept pair's two records; null when neither side nor the system has a position. */
export function pairRows(
  p: DecomposedPair, astrometry: PairAstrometry, orbit: PairOrbit, systemAnchor: ScenePosition | null, ctx: PairRowsContext,
): PairRows | null {
  const { indices, anchors } = ctx;
  const ps = pairSide(p.primary, astrometry.primary, indices);
  const ss = pairSide(p.secondary, astrometry.secondary, indices);
  if (systemAnchor === null && ps.own === null && ss.own === null) return null;
  const { wdsId } = p.pair;
  const pri = componentFields(wdsId, ps, systemAnchor, null, true, {
    gaiaSourceId: valueOf(p.secondary.gaia), hasAthyg: ss.athyg !== null,
  }, ctx);
  const sec = componentFields(wdsId, ss, systemAnchor, ps.athyg, false, {
    gaiaSourceId: valueOf(p.primary.gaia), hasAthyg: ps.athyg !== null,
  }, ctx);
  const sTok = canonicalCompLetter(p.primary.component, p.secondary.component);
  const mags = pairMagnitudes(p.pair, p.primary.component, sTok, indices.msc);
  const { fields, masses } = orbitFields(orbit, pri.spect, sec.spect);
  const shared = {
    systemId: pairSystemId(p.pair),
    regime: ORBIT_VIA_PROPERTIES[orbit.orbitVia].regime,
    orbitVia: orbit.orbitVia,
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
  xid: SimbadWdsXid, systemAnchor: ScenePosition | null, { indices, sources, anchors }: PairRowsContext,
): MultiplesRecord {
  const ids: RoutedIdentifiers = {
    gaia: xid.gaiaSourceId === null ? null : ownGaia(xid.gaiaSourceId, 'simbad_xid'),
    hip: xid.hip === null ? null : { value: xid.hip, origin: OWN },
  };
  const astrometry = routeAstrometry(ids, null, indices);
  const { position, astrometryVia } = place(positionPc(astrometry), astrometry.astrometryVia, systemAnchor);
  const { spect, spectVia } = resolveSpect(xid.wdsId, { component: xid.component, ...ids }, indices, sources);
  return {
    systemId: `${xid.wdsId}-_${xid.component}`, comp: xid.component, hd: componentHd(ids, indices),
    ...hipFields(ids.hip),
    ...gaiaFields(ids.gaia),
    ...positionFields(position), absmag: null, ci: null, spect, name: xid.simbadMainId, source: 'simbad', regime: 0,
    astrometryVia, orbitVia: 'none', spectVia, photometryVia: 'none', orbitRole: 'standalone',
    ...NO_ORBIT_FIELDS,
    sepArcsec: null, paDeg: null, sepPaEpochJd: null, dmag: null, magPri: null, magSec: null,
    ...anchorFields(xid.wdsId, xid.component, anchors),
  };
}
