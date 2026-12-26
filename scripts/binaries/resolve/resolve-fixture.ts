// Test-only builders for Stage 2's inputs and records.

import type { GlieseMeasurement, ManifestHds } from '../load/manifest-stars-pure';
import type { AthygRow } from '../load/athyg-pure';
import type { NssOrbitRow } from '../load/gaia-pure';
import { HIP2, type Hip2AstrometryRow } from '../../catalog/sources/hip2-source';
import { hip2AstrometryRow } from '../../catalog/sources/hip2-fixture';
import { sourceRowRef } from '../../util/sources/row-ref-pure';
import type { ManifestStar } from '../load/manifest-stars-pure';
import { unitVectorFromRaDec } from '../../../src/astro-core/equatorial-basis';
import { buildIndices, type CcdmIndex, type IdentifierIndices } from '../load/indices-pure';
import { wdsPair } from '../../wds/wds-fixture';
import { athygRow, gaia5pRow } from '../load/load-fixture';
import type { MscPairKey, MscPairMags } from '../load/msc-pure';
import type { SimbadWdsXid } from '../load/simbad-pure';
import { splitComponents, type Orb6Entry, type WdsPair } from '../../wds/wds-pure';
import { stage2Binder } from './resolve-pairs';
import { componentsOf, resolveViaOf, valueOf, type Bound, type DecomposedPair, type GaiaBinding, type ResolvedComponent } from './components-pure';
import { OWN, type GaiaVia, type IdOrigin } from '../multiples-record-pure';
import { ARCSEC_PER_DEG } from '../../../src/astro-core/astronomy-constants';
import { pushTo } from '../../util/map-buckets-pure';
import type { ComponentKey } from '../component-tokens-pure';
import type { GaiaAstrometryRow } from '../../catalog/sources/gaia-astrometry-source';
import { calibrateGaiaRows, type CalibratedGaiaRow } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import type { ReferenceComponent } from '../../catalog/photometry/hip-photometry-parse-pure';

export function ccdmIndex(rows: readonly { hip: number; ccdm: string }[]): CcdmIndex {
  const hipToCcdm = new Map<number, string>();
  const ccdmToHips = new Map<string, number[]>();
  for (const { hip, ccdm } of rows) {
    hipToCcdm.set(hip, ccdm);
    pushTo(ccdmToHips, ccdm, hip);
  }
  return { hipToCcdm, ccdmToHips, rows: rows.length };
}

export function indices(over: {
  athyg?: readonly AthygRow[];
  hipToGaia?: ReadonlyMap<number, string>;
  hipMatchArcsec?: ReadonlyMap<number, number>;
  /** A bare letter is an entry printing no ρ / θ. */
  hipReferenceComponent?: ReadonlyMap<number, string | ReferenceComponent>;
  hipToManifestGaia?: ReadonlyMap<number, string>;
  manifestHds?: Partial<ManifestHds>;
  hipToGliese?: ReadonlyMap<number, GlieseMeasurement>;
  srcToGliese?: ReadonlyMap<string, GlieseMeasurement>;
  srcToAstrometry?: ReadonlyMap<string, CalibratedGaiaRow>;
  ccdm?: readonly { hip: number; ccdm: string }[];
  hip2?: ReadonlyMap<number, Hip2AstrometryRow>;
  srcToNss?: ReadonlyMap<string, NssOrbitRow>;
  simbadWdsSpectra?: ReadonlyMap<ComponentKey, string>;
  componentSptypeOverrides?: ReadonlyMap<ComponentKey, string>;
  mscSpectByComp?: ReadonlyMap<ComponentKey, string>;
  mscPairMags?: ReadonlyMap<MscPairKey, MscPairMags>;
} = {}): IdentifierIndices {
  return buildIndices({
    athyg: over.athyg ?? [],
    hip2: over.hip2 ?? new Map(),
    hipToGaia: over.hipToGaia ?? new Map(),
    hipMatchArcsec: over.hipMatchArcsec ?? new Map(),
    hipReferenceComponent: new Map([...(over.hipReferenceComponent ?? [])].map(([hip, r]) => [hip, typeof r === 'string' ? { letter: r, offset: null } : r])),
    hipToManifestGaia: over.hipToManifestGaia ?? new Map(),
    manifestHds: { bySource: over.manifestHds?.bySource ?? new Map(), bySourcelessHip: over.manifestHds?.bySourcelessHip ?? new Map() },
    hipToGliese: over.hipToGliese ?? new Map(),
    srcToGliese: over.srcToGliese ?? new Map(),
    tycToGaia: new Map(),
    srcToNss: over.srcToNss ?? new Map(),
    srcToAstrometry: over.srcToAstrometry ?? new Map(),
    ccdm: ccdmIndex(over.ccdm ?? []),
    simbadWdsSpectra: over.simbadWdsSpectra ?? new Map(),
    componentSptypeOverrides: over.componentSptypeOverrides ?? new Map(),
    athygGaiaMagRejected: [],
    msc: { orbitsByPair: new Map(), pairMags: over.mscPairMags ?? new Map(), spectByComp: over.mscSpectByComp ?? new Map(), nOrbitsUnmapped: 0 },
  });
}

/** A component with its identifiers read bare, for matching against a `Side`. */
export function ids(c: ResolvedComponent | undefined): Side | undefined {
  if (c === undefined) return undefined;
  const { gaia, hip, athyg, ...rest } = c;
  return { ...rest, gaiaSourceId: valueOf(gaia), resolveVia: resolveViaOf(c), hip: valueOf(hip), athygRow: valueOf(athyg) };
}

const FIXTURE_GAIA_VIA: GaiaVia = 'simbad_xid';

/** A component's fields, its identifiers given bare; each binds under its
 *  `*Origin`, else as the component's own, a Gaia source by FIXTURE_GAIA_VIA. */
export type Side = Partial<Omit<ResolvedComponent, 'gaia' | 'hip' | 'athyg'>> & {
  gaiaSourceId?: string | null;
  resolveVia?: GaiaVia | 'unresolved';
  hip?: number | null;
  athygRow?: AthygRow | null;
  gaiaOrigin?: IdOrigin;
  hipOrigin?: IdOrigin;
  athygOrigin?: IdOrigin;
};

function bindGaia(id: string | null | undefined, via: GaiaVia | 'unresolved' | undefined, origin: IdOrigin | undefined): GaiaBinding | null {
  if (id === null || id === undefined) {
    if (via !== undefined && via !== 'unresolved') throw new Error(`fixture: tier ${via} without a Gaia source`);
    return null;
  }
  if (via === 'unresolved') throw new Error(`fixture: Gaia source ${id} tagged unresolved`);
  return { value: id, origin: origin ?? OWN, via: via ?? FIXTURE_GAIA_VIA };
}

function bind<T>(value: T | null | undefined, origin: IdOrigin | undefined): Bound<T> | null {
  return value === null || value === undefined ? null : { value, origin: origin ?? OWN };
}

/** A side bound to `gaiaSourceId` by `via`, or to nothing. */
export function sourced(gaiaSourceId: string | null, via: GaiaVia = FIXTURE_GAIA_VIA): Side {
  return gaiaSourceId === null ? { gaiaSourceId } : { gaiaSourceId, resolveVia: via };
}

export function resolved(over: Side = {}): ResolvedComponent {
  const { gaiaSourceId, resolveVia, hip, athygRow, gaiaOrigin, hipOrigin, athygOrigin, ...rest } = over;
  return {
    wdsId: 'WDS-1', discoverer: 'TST   1', component: 'A', isPrimary: true,
    ...rest,
    gaia: bindGaia(gaiaSourceId, resolveVia, gaiaOrigin), hip: bind(hip, hipOrigin), athyg: bind(athygRow, athygOrigin),
  };
}

/** A pair at a precise coord (none without `ra`/`dec`), no date or photometry. */
export function pairAt(over: Partial<WdsPair> & { ra?: number; dec?: number }): WdsPair {
  const { ra, dec, ...rest } = over;
  return wdsPair({
    wdsId: '14296-6241', components: 'Ca,Cb', dateLast: null, rhoLast: null, thetaLast: null,
    magPri: null, magSec: null, precise: ra === undefined || dec === undefined ? null : { raDeg: ra, decDeg: dec },
    ...rest,
  });
}

export function athygAt(over: Partial<AthygRow> & { ra: number; dec: number }): AthygRow {
  const { ra, dec, ...rest } = over;
  return athygRow({ raDeg: ra, decDeg: dec, ...rest });
}

/** HIP2 rows at their J1991.25 positions, each keyed on its HIP. */
export function hip2At(...rows: readonly (Partial<Hip2AstrometryRow> & { hip: number; ra: number; dec: number })[]): Map<number, Hip2AstrometryRow> {
  return new Map(rows.map(({ hip, ra, dec, ...over }) => [hip, hip2AstrometryRow({ raDeg: ra, decDeg: dec, ref: sourceRowRef(HIP2, hip), ...over })]));
}

/** A manifest star already at the WDS epoch, with a proper motion unless `hasPm` says not. */
export function starAt(over: Partial<Omit<ManifestStar, 'raDeg' | 'decDeg' | 'readings'>> & { ra: number; dec: number }): ManifestStar {
  const { ra, dec, ...rest } = over;
  return { raDeg: ra, decDeg: dec, readings: [unitVectorFromRaDec(ra, dec)], hip: null, gaia: null, hasPm: true, ...rest };
}

export function xid(wdsId: string, component: string, gaiaSourceId: string | null, hip: number | null = null): SimbadWdsXid {
  return { wdsId, component, simbadOid: 1, simbadMainId: '* tst', gaiaSourceId, hip };
}

export const BI_WDS = '10000+0000';

/** Bound to a source no test asks about, so the cascade passes skip it. */
export const BYSTANDER_SOURCE = '0';

/** `pair` with its split tokens; a side not given is a bound bystander. */
export function decomposed(pair: WdsPair, sides: { primary?: Side; secondary?: Side } = {}): DecomposedPair {
  const tokens = splitComponents(pair.components)!;
  const side = (i: 0 | 1, over: Side | undefined): ResolvedComponent => resolved({
    wdsId: pair.wdsId, discoverer: pair.discoverer, component: tokens[i], isPrimary: i === 0,
    ...(over ?? { gaiaSourceId: BYSTANDER_SOURCE, resolveVia: 'orb6_hip' }),
  });
  return { pair, tokens, primary: side(0, sides.primary), secondary: side(1, sides.secondary) };
}

/** One component on a pair row of its own, partnered by a bound bystander `Q`. */
export function alone(c: ResolvedComponent): DecomposedPair {
  const pair = wdsPair({ wdsId: c.wdsId, discoverer: c.discoverer, components: c.isPrimary ? `${c.component},Q` : `Q,${c.component}` });
  const p = decomposed(pair);
  return c.isPrimary ? { ...p, primary: c } : { ...p, secondary: c };
}

/** The components `alone` wrapped, without their bystanders. */
export function lone(pairs: readonly DecomposedPair[]): ResolvedComponent[] {
  return componentsOf(pairs).filter((c) => c.component !== 'Q');
}

export function biPair(wdsId: string, components: string, rho: number | null, theta: number | null, date = 2016): WdsPair {
  return wdsPair({
    wdsId, discoverer: 'X 1', components, dateLast: date, rhoLast: rho, thetaLast: theta,
    magPri: null, magSec: null, precise: null,
  });
}

function biSide([gaia, hip, via]: BiSide): Side {
  return { gaiaSourceId: gaia, resolveVia: via, hip };
}

/** A Gaia row (E, N) arcsec from RA 180°, Dec 0°. */
export function biAstro(sourceId: string, eArcsec: number, nArcsec: number): GaiaAstrometryRow {
  return gaia5pRow({
    sourceId, raDeg: 180 + eArcsec / ARCSEC_PER_DEG, decDeg: nArcsec / ARCSEC_PER_DEG, parallaxErrorMas: 0.1, gMag: 5, bpMag: 5, rpMag: 5,
  });
}

/** A side's Gaia source, HIP, and the source's tier. */
type BiSide = readonly [gaia: string | null, hip: number | null, via?: GaiaVia | 'unresolved'];

export type BiRow = readonly [
  components: string, rho: number | null, theta: number | null, primary: BiSide, secondary: BiSide,
];

/** One WDS system's pairs, each side bound as the row gives it. */
export function biSystem(rows: readonly BiRow[], wdsId = BI_WDS): DecomposedPair[] {
  return rows.map(([comps, rho, theta, p, s]) =>
    decomposed(biPair(wdsId, comps, rho, theta), { primary: biSide(p), secondary: biSide(s) }));
}

export function astrometryMap(rows: readonly GaiaAstrometryRow[]): Map<string, CalibratedGaiaRow> {
  return calibrateGaiaRows(rows.map((r) => [r.ref.row, r] as const));
}

/** A Stage 2 binder over these rows and indices, and the refusals it records; no rows, no geometry: every star undecided and admitted. */
export function binderOver(
  pairs: readonly WdsPair[] = [], idx: IdentifierIndices = indices(),
  xids: ReadonlyMap<ComponentKey, SimbadWdsXid> = new Map(), orb6: readonly Orb6Entry[] = [],
) {
  return stage2Binder({ pairs, orb6, indices: idx, simbadWdsXids: xids });
}
