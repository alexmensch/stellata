// Stage 4's per-pair orbit cascade, in ORBIT_VIA's priority order. See README.md.

import { DAYS_PER_JULIAN_YEAR } from '../../../src/astro-core/astronomy-constants';
import type { Orb6Entry } from '../../wds/wds-pure';
import { isPlausibleT0Jd } from '../epochs-pure';
import { isGaiaSolution, type NssOrbitRow } from '../load/gaia-pure';
import type { MscOrbitRow } from '../load/msc-pure';
import { ORBIT_VIA_ON_FILE, type GaiaSolution, type OrbitViaOnFile } from '../multiples-record-pure';
import type { DecomposedPair } from '../resolve/components-pure';
import type { AnySourceRowRef } from '../../util/sources/row-ref-pure';
import {
  ORB6_SPECTROSCOPIC_GRADES, ORB6_VISUAL_GRADES, mscToCanonicalElements, orb6ToCanonicalElements, pickBestMsc, pickBestOrb6,
} from './catalog-elements-pure';
import { nssInRegime, nssToCanonicalElements, type OrbitElements } from './nss-elements-pure';

export type PairOrbit =
  | { readonly orbitVia: 'none' }
  | { readonly orbitVia: 'gaia_nss'; readonly gaiaSolution: GaiaSolution; readonly elements: OrbitElements }
  | { readonly orbitVia: Exclude<OrbitViaOnFile, 'gaia_nss'>; readonly elements: OrbitElements };

type DrawnOrbit = Exclude<PairOrbit, { readonly orbitVia: 'none' }>;

export const NO_ORBIT: PairOrbit = Object.freeze({ orbitVia: 'none' });

/** No plausible system is heavier; SEPARATION_SANITY_RATIO is how far past
 *  its Kepler a a bound orbit's projected separation may reach. */
export const MAX_SYSTEM_MASS_MSUN = 150.0;
export const SEPARATION_SANITY_RATIO = 3.0;

/** a³ = M·P², solar units; null for a non-positive input. */
export function keplerSemimajorAxisAu(pDays: number, mTotalMsun: number): number | null {
  if (pDays <= 0 || mTotalMsun <= 0) return null;
  const pYr = pDays / DAYS_PER_JULIAN_YEAR;
  return (mTotalMsun * pYr * pYr) ** (1 / 3);
}

/** False only when ρ, the distance and the period are all known and ρ outruns
 *  the bound: README.md#what-each-route-decides */
export function separationFitsPeriod(pDays: number | null, rhoArcsec: number | null, distPc: number | null): boolean {
  if (rhoArcsec === null || rhoArcsec <= 0) return true;
  if (distPc === null) return true;
  if (pDays === null) return true;
  const aMaxAu = keplerSemimajorAxisAu(pDays, MAX_SYSTEM_MASS_MSUN);
  if (aMaxAu === null) return true;
  return rhoArcsec * distPc <= SEPARATION_SANITY_RATIO * aMaxAu;
}

/** One pair's orbit rows on file, and the distance it is placed at. */
export interface OrbitCandidates {
  readonly orb6: readonly Orb6Entry[];
  readonly msc: readonly MscOrbitRow[];
  /** README.md#the-shape-of-a-result */
  readonly distPc: number | null;
}

/** Each route's own gates, in the order they run. */
const ROUTE_GATES = {
  orb6: [],
  gaia_nss: ['partner_distinct_source', 'out_of_regime', 'separation_inconsistent'],
  orb6_spectroscopic: [],
  msc: ['measured_separation'],
} as const satisfies Readonly<Record<OrbitViaOnFile, readonly string[]>>;

type GateRule<R extends OrbitViaOnFile> = (typeof ROUTE_GATES)[R][number];
export type OrbitPassRule<R extends OrbitViaOnFile> = GateRule<R> | 'unreadable' | 'outranked';
export type AnyOrbitPassRule = OrbitPassRule<OrbitViaOnFile>;

/** Why the cascade can pass over one of `route`'s candidates, in the order it checks. */
export function orbitPassRules<R extends OrbitViaOnFile>(route: R): readonly OrbitPassRule<R>[] {
  return [...ROUTE_GATES[route], 'unreadable', 'outranked'];
}

/** One orbit row the cascade weighed for a pair: the one it chose, or why it passed it over. */
export type OrbitCandidate = {
  [R in OrbitViaOnFile]: { readonly route: R; readonly from: AnySourceRowRef; readonly verdict: 'chosen' | OrbitPassRule<R> }
}[OrbitViaOnFile];

/** The one place a route is paired with its verdict: the union cannot be built from a generic route without it. */
function orbitCandidate<R extends OrbitViaOnFile>(route: R, from: AnySourceRowRef, verdict: 'chosen' | OrbitPassRule<R>): OrbitCandidate {
  return { route, from, verdict } as OrbitCandidate;
}

export interface OrbitDecision {
  readonly orbit: PairOrbit;
  /** In the cascade's order; exactly one is `chosen` unless the orbit is `none`. */
  readonly candidates: readonly OrbitCandidate[];
}

type Weighed<R extends OrbitViaOnFile> =
  | { readonly kind: 'orbit'; readonly orbit: DrawnOrbit }
  | { readonly kind: 'passed'; readonly rule: Exclude<OrbitPassRule<R>, 'outranked'> };

interface RouteCandidate<R extends OrbitViaOnFile> {
  readonly from: AnySourceRowRef;
  readonly weigh: () => Weighed<R>;
}

const passed = <R extends OrbitViaOnFile>(rule: Exclude<OrbitPassRule<R>, 'outranked'>): Weighed<R> => ({ kind: 'passed', rule });

function readable<R extends Exclude<OrbitViaOnFile, 'gaia_nss'>>(orbitVia: R, elements: OrbitElements | null): Weighed<R> {
  return elements === null ? passed<R>('unreadable') : { kind: 'orbit', orbit: { orbitVia, elements } };
}

function orb6Candidates<R extends 'orb6' | 'orb6_spectroscopic'>(
  route: R, entries: readonly Orb6Entry[], grades: ReadonlySet<number>, distPc: number | null,
): RouteCandidate<R>[] {
  const band = entries.filter((e) => grades.has(e.grade));
  if (band.length === 0) return [];
  const best = pickBestOrb6(band);
  return [{ from: best.origin, weigh: () => readable(route, orb6ToCanonicalElements(best, distPc)) }];
}

/** An NSS orbit is its source's own; a partner that is a different source
 *  means the orbit is interior to this side (../astrometry/'s NSS inner pairs). */
function nssCandidates(
  p: DecomposedPair, distPc: number | null, srcToNss: ReadonlyMap<string, NssOrbitRow>,
): RouteCandidate<'gaia_nss'>[] {
  const out: RouteCandidate<'gaia_nss'>[] = [];
  const seen = new Set<string>();
  for (const [side, other] of [[p.primary, p.secondary], [p.secondary, p.primary]] as const) {
    if (side.gaia === null) continue;
    const source = side.gaia.value;
    const row = srcToNss.get(source);
    if (row === undefined || seen.has(source)) continue;
    seen.add(source);
    out.push({
      from: row.origin,
      weigh: () => {
        if (other.gaia !== null && other.gaia.value !== source) return passed('partner_distinct_source');
        if (!nssInRegime(row)) return passed('out_of_regime');
        if (!separationFitsPeriod(row.period, p.pair.rhoLast, distPc)) return passed('separation_inconsistent');
        const elements = nssToCanonicalElements(row);
        const { solutionType } = row;
        if (elements === null || !isGaiaSolution(solutionType)) return passed('unreadable');
        return { kind: 'orbit', orbit: { orbitVia: 'gaia_nss', gaiaSolution: solutionType, elements } };
      },
    });
  }
  return out;
}

const subResolution = (rho: number | null): boolean => rho === null || rho <= 0;

/** The elements, their a withheld when heavier than any plausible system at its period: README.md#the-shape-of-a-result */
function withholdOverweightA(e: OrbitElements): OrbitElements {
  if (e.a?.kind !== 'measured' || e.pDays === null) return e;
  const bound = keplerSemimajorAxisAu(e.pDays, MAX_SYSTEM_MASS_MSUN);
  return bound !== null && e.a.au > bound ? { ...e, a: { kind: 'withheld_overweight', au: e.a.au } } : e;
}

function mscCandidates(p: DecomposedPair, rows: readonly MscOrbitRow[], distPc: number | null): RouteCandidate<'msc'>[] {
  if (rows.length === 0) return [];
  const best = pickBestMsc(rows);
  return [{
    from: best.origin,
    weigh: () => (subResolution(p.pair.rhoLast) ? readable('msc', mscToCanonicalElements(best, distPc)) : passed('measured_separation')),
  }];
}

/** README.md#what-each-route-decides. Throws on an
 *  emitted epoch outside the plausible window: README.md#the-shape-of-a-result */
export function selectOrbit(
  p: DecomposedPair, candidates: OrbitCandidates, srcToNss: ReadonlyMap<string, NssOrbitRow>,
): OrbitDecision {
  const { distPc } = candidates;
  const routes: { readonly [R in OrbitViaOnFile]: () => readonly RouteCandidate<R>[] } = {
    orb6: () => orb6Candidates('orb6', candidates.orb6, ORB6_VISUAL_GRADES, distPc),
    gaia_nss: () => nssCandidates(p, distPc, srcToNss),
    orb6_spectroscopic: () => orb6Candidates('orb6_spectroscopic', candidates.orb6, ORB6_SPECTROSCOPIC_GRADES, distPc),
    msc: () => mscCandidates(p, candidates.msc, distPc),
  };
  let orbit: PairOrbit = NO_ORBIT;
  const weighed: OrbitCandidate[] = [];
  const weighRoute = <R extends OrbitViaOnFile>(route: R): void => {
    for (const c of routes[route]()) {
      if (orbit !== NO_ORBIT) {
        weighed.push(orbitCandidate(route, c.from, 'outranked'));
        continue;
      }
      const w = c.weigh();
      if (w.kind === 'passed') {
        weighed.push(orbitCandidate(route, c.from, w.rule));
        continue;
      }
      const { elements } = w.orbit;
      if (elements.pDays !== null && elements.tJd !== null && !isPlausibleT0Jd(elements.tJd)) {
        throw new Error(`Stage 4 periastron epoch out of range for ${p.pair.wdsId}/${p.pair.components} via ${route}: T_jd=${elements.tJd}`);
      }
      orbit = { ...w.orbit, elements: withholdOverweightA(elements) };
      weighed.push(orbitCandidate(route, c.from, 'chosen'));
    }
  };
  for (const route of ORBIT_VIA_ON_FILE) weighRoute(route);
  return { orbit, candidates: weighed };
}
