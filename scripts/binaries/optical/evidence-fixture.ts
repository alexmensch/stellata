// Test-only: one pair's PairEvidence from the facts a test names.

import { hip2AstrometryRow } from '../../catalog/sources/hip2-fixture';
import type { GaiaAstrometryRow } from '../../catalog/sources/gaia-astrometry-source';
import { wdsPair } from '../../wds/wds-fixture';
import type { WdsPair } from '../../wds/wds-pure';
import { UNRESOLVED_ASTROMETRY, type ComponentAstrometry } from '../astrometry/routes-pure';
import type { Parallax } from '../astrometry/parallax-pure';
import { gaia5pRow } from '../load/load-fixture';
import { UNKNOWN_COMPONENT_MASS_MSUN } from '../masses/pair-masses';
import type { OrbitViaOnFile } from '../multiples-record-pure';
import { measuredA, type OrbitElements } from '../orbits/nss-elements-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import { posteriors } from '../placement/posterior-fixture';
import { starMeasurements } from '../placement/star-measurements-pure';
import type { ResolvedComponent } from '../resolve/components-pure';
import { NO_ORBIT } from '../orbits/select-orbit-pure';
import { nssRow } from '../orbits/nss-fixture';
import { astrometryMap, decomposed, indices, sourced } from '../resolve/resolve-fixture';
import type { StatedProperMotion } from '../../../src/astro-core/equatorial-basis';
import { componentIdentifierStars, isApartFrom } from '../identifier-stars/identifier-stars-pure';
import type { IdOrigin } from '../multiples-record-pure';
import { primaryMotionOf } from './baseline-motion-pure';
import type { PairEvidence } from './evidence-pure';
import type { WideBinaries } from './wide-binary-pure';
import { isRejectedVia, type Judgement, type OpticalVia, type WitnessName } from './witnesses-pure';
import { orbitOn } from '../orbits/orbit-fixture';

export const DEFAULT_TOTAL_MASS = 2 * UNKNOWN_COMPONENT_MASS_MSUN;
export const plx = (parallaxMas: number, parallaxErrorMas: number | null): Parallax => ({ parallaxMas, parallaxErrorMas });
export const gaiaRow = (sourceId: string, over: Partial<GaiaAstrometryRow>): GaiaAstrometryRow => gaia5pRow({ sourceId, ...over });

/** A catalogue listing only these pairs. */
export const wideBinariesOf = (...listed: readonly (readonly [a: string, b: string, ratio: number])[]): WideBinaries => ({
  ratio: (a, b) => listed.find(([x, y]) => (x === a && y === b) || (x === b && y === a))?.[2],
});

export interface Case {
  notes?: string;
  primaryGaia?: string | null;
  secondaryGaia?: string | null;
  primaryHip?: number | null;
  secondaryHip?: number | null;
  rows?: readonly GaiaAstrometryRow[];
  hip2?: readonly (readonly [hip: number, plxMas: number, plxErrorMas?: number])[];
  magPri?: number | null;
  magSec?: number | null;
  orbitVia?: OrbitViaOnFile;
  orbitPeriodDays?: number;
  rhoLast?: number | null;
  pair?: WdsPair;
  systemParallax?: Parallax | null;
  lent?: Parallax | null;
  lentBasis?: 'sound' | 'unsound';
  totalMassMsun?: number;
  budget?: number;
  fastBudget?: number;
  primaryAst?: ComponentAstrometry;
  secondaryAst?: ComponentAstrometry;
  systemPm?: StatedProperMotion | null;
  curatedRejection?: boolean;
  nss?: readonly string[];
  wideBinaries?: PairEvidence['wideBinaries'];
  /** The secondary's own when unset. */
  secondaryGaiaOrigin?: IdOrigin;
}

const ELEMENTS: OrbitElements = {
  pDays: null, tJd: null, e: null, a: measuredA(null), iRad: null, periastronRad: null, nodeRad: null, q: null,
};

const readingOf = (c: ResolvedComponent, a: ComponentAstrometry, ix: IdentifierIndices) => (a.astrometryVia === 'unresolved' ? null : starMeasurements(c, a, ix, posteriors()).best);

export function evidence(c: Case = {}): PairEvidence {
  const pair = c.pair ?? wdsPair({ notes: c.notes ?? '    ', magPri: c.magPri ?? null, magSec: c.magSec ?? null, rhoLast: c.rhoLast === undefined ? 5.0 : c.rhoLast });
  const side = (gaia: string | null | undefined, hip: number | null | undefined) => ({
    ...sourced(gaia ?? null), hip: hip ?? null,
  });
  const p = decomposed(pair, { primary: side(c.primaryGaia, c.primaryHip), secondary: { ...side(c.secondaryGaia, c.secondaryHip), gaiaOrigin: c.secondaryGaiaOrigin } });
  const starsOf = componentIdentifierStars([p]);
  const astrometry = { primary: c.primaryAst ?? UNRESOLVED_ASTROMETRY, secondary: c.secondaryAst ?? UNRESOLVED_ASTROMETRY };
  const ix = indices({
    srcToAstrometry: astrometryMap(c.rows ?? []),
    hip2: new Map((c.hip2 ?? []).map(([hip, plxMas, plxErrorMas]) => [hip, hip2AstrometryRow({ plxMas, plxErrorMas: plxErrorMas ?? null })])),
    srcToNss: new Map((c.nss ?? []).map((id) => [id, nssRow({ sourceId: id })])),
  });
  return {
    pair: p,
    readings: { primary: readingOf(p.primary, astrometry.primary, ix), secondary: readingOf(p.secondary, astrometry.secondary, ix) },
    orbit: c.orbitVia === undefined ? NO_ORBIT : orbitOn(c.orbitVia, { ...ELEMENTS, pDays: c.orbitPeriodDays ?? null }),
    astrometry,
    systemParallax: c.systemParallax ?? null,
    lent: c.lent == null ? null : { parallax: c.lent, basis: c.lentBasis ?? 'sound' },
    primaryMotion: primaryMotionOf(astrometry.primary, c.systemPm ?? null),
    secondaryOnOwnSource: isApartFrom(starsOf(p.secondary, p).gaia, starsOf(p.primary, p).gaia),
    totalMassMsun: c.totalMassMsun ?? DEFAULT_TOTAL_MASS,
    subPairMotion: { slowKmS: c.budget ?? 0, fastKmS: c.fastBudget ?? 0 },
    curatedRejection: c.curatedRejection ?? false,
    wideBinaries: c.wideBinaries ?? wideBinariesOf(),
    indices: ix,
  };
}

/** 61 Cyg, whose primary moves 5.2″/yr, measured a century apart. */
export const sixtyOneCyg = (over: Partial<WdsPair> = {}) => wdsPair({
  dateFirst: 1900, thetaFirst: 90.0, rhoFirst: 5.0, dateLast: 2000, thetaLast: 90.0, rhoLast: 5.0, magPri: 4.0, magSec: 6.0, ...over,
});

/** The judgement of a pair one witness decided and no other was heard on, from its tag. */
export function judged(via: OpticalVia): Judgement {
  return { decider: { witness: via.replace(/_(kept|rejected)$/, '') as WitnessName, answer: isRejectedVia(via) ? 'optical' : 'physical' }, heard: [] };
}
