// One distance and one motion per group of stars that belong together, real measured depth kept. See README.md#one-distance.

import { ARCSEC_TO_RAD } from '../../../src/astro-core/astronomy-constants';
import type { StatedProperMotion, UnitVector } from '../../../src/astro-core/equatorial-basis';
import { parallaxSignalToNoise } from '../../catalog/cited-parallax';
import type { BailerJonesIndex } from '../../catalog/distance/refinement/distance-overrides-pure';
import { addTo, groupBy } from '../../util/map-buckets-pure';
import { comparedParallaxes } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import type { Stage3Result } from '../astrometry/attach-astrometry';
import type { Parallax } from '../astrometry/parallax-pure';
import { compareAnchorRank, componentKey, type ComponentKey } from '../component-tokens-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import { UNKNOWN_COMPONENT_MASS_MSUN } from '../masses/pair-masses';
import { boundSpeedLimitKmS, properMotionMasyr } from '../optical/escape-velocity-pure';
import { RADIAL_SEPARATION_SIGMA, sigmaApart } from '../optical/separation-pure';
import type { DecomposedPair } from '../resolve/components-pure';
import { unitChordSq } from '../sky-geometry-pure';
import { agreeingSet, compareReadings, weightedMean } from './agreement-pure';
import { pairTokens, PRIMARY_PARALLAX_SN_MIN, REAL_DEPTH_RATIO_MAX, START_DISTANCE_RATIO_MAX, type ComponentPlacement, type PairReadings, type PairSides, type PlacedGroup, type RefusedMeasurement, type SystemPlacement } from './placement-pure';
import { inverted, type PlacedDistance } from './distance-alone-pure';
import { starMeasurements, type MotionReading, type ParallaxReading, type StarMeasurements } from './star-measurements-pure';
import { linkedGroups, primaryTokens, reached, systemLinks, type Links, type Tokens } from './system-groups-pure';

type MeasuredSystem = ReadonlyMap<string, StarMeasurements>;

/** Each system's pairs, and what the catalogues measure of each component any of its rows places. */
export interface SystemStars {
  readonly pairs: readonly DecomposedPair[];
  readonly measured: MeasuredSystem;
}

export function systemStars({ pairs, astrometry }: Pick<Stage3Result, 'pairs' | 'astrometry'>, indices: IdentifierIndices, bailerJones: BailerJonesIndex): ReadonlyMap<string, SystemStars> {
  return new Map([...groupBy(pairs, (p) => p.pair.wdsId)].map(([wdsId, own]) => {
    const measured = new Map<string, StarMeasurements>();
    for (const p of own) {
      const { primary, secondary } = astrometry.get(p)!;
      const [pTok, sTok] = pairTokens(p);
      for (const [token, component, a] of [[pTok, p.primary, primary], [sTok, p.secondary, secondary]] as const) {
        if (a.astrometryVia === 'unresolved' || measured.get(token)?.best != null) continue;
        const star = starMeasurements(component, a, indices, bailerJones);
        if (star.best !== null || !measured.has(token)) measured.set(token, star);
      }
    }
    return [wdsId, { pairs: own, measured }];
  }));
}

/** One object per measurement, by its key, in its best standing. */
function sharedReadings(stars: readonly StarMeasurements[]): (r: ParallaxReading) => ParallaxReading {
  const byKey = new Map<string, ParallaxReading>();
  for (const r of stars.flatMap((s) => s.parallaxes).sort(compareReadings)) if (!byKey.has(r.key)) byKey.set(r.key, r);
  return (r) => byKey.get(r.key)!;
}

const agree = (a: ParallaxReading, b: ParallaxReading): boolean => sigmaApart(...comparedParallaxes(a.value, a.gaia, b.value, b.gaia)) < RADIAL_SEPARATION_SIGMA;

const skyRad = (a: UnitVector, b: UnitVector): number => Math.sqrt(unitChordSq(a, b));

/** README.md#real-depth */
function depthIsReal(star: ParallaxReading, at: UnitVector, system: Parallax, systemAt: UnitVector): boolean {
  if (star.error === null || system.parallaxErrorMas === null) return false;
  if (sigmaApart(star.value, system) < RADIAL_SEPARATION_SIGMA) return false;
  const systemPc = 1000.0 / system.parallaxMas;
  return Math.abs(1000.0 / star.value.parallaxMas - systemPc) <= REAL_DEPTH_RATIO_MAX * skyRad(at, systemAt) * systemPc;
}

function motionsAgree(a: MotionReading, b: MotionReading, parallax: Parallax): boolean {
  const apart = Math.hypot(a.value.pmraMasyr - b.value.pmraMasyr, a.value.pmdecMasyr - b.value.pmdecMasyr);
  const bound = boundSpeedLimitKmS(2 * UNKNOWN_COMPONENT_MASS_MSUN, skyRad(a.direction, b.direction) / ARCSEC_TO_RAD, parallax.parallaxMas);
  const orbital = bound === null ? 0 : properMotionMasyr(bound, 1000.0 / parallax.parallaxMas);
  return apart < RADIAL_SEPARATION_SIGMA * Math.hypot(a.error!, b.error!) + orbital;
}

function groupMotion(tokens: readonly string[], measured: MeasuredSystem, parallax: Parallax): StatedProperMotion | null {
  const stars = tokens.flatMap((t) => measured.get(t) ?? []);
  const readings = [...new Map(stars.flatMap((s) => s.motions).filter((m) => m.error !== null).map((m) => [m.ref, m])).values()].sort(compareReadings);
  if (readings.length === 0) return stars.find((s) => s.statedPm !== null)?.statedPm ?? null;
  const taken = agreeingSet([readings[0]], readings, (a, b) => motionsAgree(a, b, parallax));
  const mean = (of: (pm: StatedProperMotion) => number) => weightedMean(taken.map((r) => ({ value: of(r.value), error: r.error }))).value;
  return { pmraMasyr: mean((pm) => pm.pmraMasyr), pmdecMasyr: mean((pm) => pm.pmdecMasyr) };
}

const bestMeasured = <S extends { readonly best: ParallaxReading }>(stars: readonly S[]): S => stars.reduce((a, b) => (compareReadings(b.best, a.best) < 0 ? b : a));

/** The star whose parallax the group's distance starts from: README.md#one-distance */
function startingStar<S extends { readonly token: string; readonly best: ParallaxReading }>(tokens: Tokens, stars: readonly S[]): S {
  const primary = primaryTokens(tokens);
  const own = stars.filter((s) => primary.includes(s.token));
  if (own.length === 0) return bestMeasured(stars);
  const { parallaxMas, parallaxErrorMas } = bestMeasured(own).best.value;
  const sn = parallaxSignalToNoise(parallaxMas, parallaxErrorMas);
  if (sn === null || sn < PRIMARY_PARALLAX_SN_MIN) return bestMeasured(stars);
  return bestMeasured(stars.filter(({ best: { value } }) => Math.max(value.parallaxMas / parallaxMas, parallaxMas / value.parallaxMas) <= START_DISTANCE_RATIO_MAX));
}

interface Placing {
  readonly wdsId: string;
  readonly measured: MeasuredSystem;
  readonly components: Map<ComponentKey, ComponentPlacement | null>;
  readonly groups: PlacedGroup[];
  /** Whether a group whose primary nothing measures has a distance: none to draw at, but one to judge its pairs at. */
  readonly unmeasuredPrimary: 'unplaced' | 'placed';
}

const basisOf = (readings: readonly ParallaxReading[]): ComponentPlacement['basis'] => (readings.some((r) => r.standing === 'sound') ? 'sound' : 'unsound');

/** README.md#parallax-to-distance */
const distanceOf = (parallax: Parallax, [first, ...others]: readonly [ParallaxReading, ...ParallaxReading[]]): PlacedDistance => (others.length === 0 ? first.alone() : inverted(parallax));

function put({ wdsId, measured, components }: Placing, tokens: readonly string[], parallax: Parallax, { distPc }: PlacedDistance, readings: readonly ParallaxReading[]): void {
  const direction = tokens.flatMap((t) => measured.get(t) ?? [])[0].direction;
  const placement: ComponentPlacement = { parallax, distPc, basis: basisOf(readings), pm: groupMotion(tokens, measured, parallax), direction };
  for (const t of tokens) components.set(componentKey(wdsId, t), placement);
}

/** Places a group that measures a parallax: its agreeing members' mean, and each part real depth sets apart on its own. */
function placeGroup(placing: Placing, tokens: Tokens, links: Links, kind: 'placed' | 'apart'): void {
  const { wdsId, measured, groups } = placing;
  const measuring = tokens.flatMap((token) => {
    const star = measured.get(token);
    return star === undefined || star.best === null ? [] : [{ token, ...star, best: star.best }];
  });
  const shared = sharedReadings(measuring);
  const stars = measuring.map((s) => ({ ...s, best: shared(s.best), parallaxes: s.parallaxes.map(shared) }));
  const start = startingStar(tokens, stars);
  const bests = agreeingSet([start.best], stars.map((s) => s.best), agree);
  const agreed = new Set(bests);
  const members = stars.filter((s) => agreed.has(s.best));
  const taken = agreeingSet(bests, members.flatMap((s) => s.parallaxes), agree);
  const mean = weightedMean(taken.map((r) => ({ value: r.value.parallaxMas, error: r.error })));
  const parallax: Parallax = { parallaxMas: mean.value, parallaxErrorMas: mean.error };

  const refused = stars.filter((s) => !agreed.has(s.best));
  const apart = refused.filter((s) => depthIsReal(s.best, s.direction, parallax, start.direction));
  const apartTokens = new Set(apart.map((s) => s.token));
  const together = new Set(tokens.filter((t) => !apartTokens.has(t)));
  const near = reached([start.token], links, together);
  const nearTokens = tokens.filter((t) => near.has(t));
  const joined = new Map([...links].map(([t, to]) => [t, new Set(to)]));
  for (const a of apart) for (const b of apart) if (a !== b && agree(a.best, b.best)) addTo(joined, a.token, b.token);
  const placeParts = (): void => {
    for (const part of linkedGroups(tokens.filter((t) => !near.has(t)), joined)) placeGroup(placing, part, joined, 'apart');
  };
  if (members.some((s) => !near.has(s.token))) {
    placeGroup(placing, nearTokens as [string, ...string[]], links, kind);
    placeParts();
    return;
  }

  const distance = distanceOf(parallax, taken);
  put(placing, nearTokens, parallax, distance, taken);
  if (tokens.length > 1 || kind === 'apart') {
    const left: RefusedMeasurement[] = refused.filter((s) => near.has(s.token)).map((s) => ({ component: s.token, parallax: s.best.value, ref: s.best.ref }));
    const [first, ...rest] = taken.map((r) => r.ref);
    groups.push({ wdsId, components: nearTokens, outcome: { kind, parallax, distance, from: [first, ...rest], refused: left } });
  }
  if (apart.length > 0) placeParts();
}

const measuresAny = (s: StarMeasurements | undefined): boolean => s !== undefined && (s.best !== null || s.statedPm !== null);

function placeSystem(placing: Placing, pairs: readonly DecomposedPair[], keeps: (p: DecomposedPair) => boolean): void {
  const { wdsId, measured, groups, unmeasuredPrimary } = placing;
  const links = systemLinks(pairs, keeps, (t) => measured.get(t)?.best != null);
  for (const tokens of linkedGroups(links.keys(), links)) {
    const withParallax = tokens.filter((t) => measured.get(t)?.best != null);
    for (const t of withParallax) {
      const own = measured.get(t)!.best!;
      put(placing, [t], own.value, own.alone(), [own]);
    }
    if (tokens.length === 1) continue;
    if (withParallax.length > 0 && (unmeasuredPrimary === 'placed' || primaryTokens(tokens).some((t) => measuresAny(measured.get(t))))) {
      placeGroup(placing, tokens, links, 'placed');
    } else {
      groups.push({ wdsId, components: tokens, outcome: { kind: 'unplaced', reason: withParallax.length > 0 ? 'primary_unmeasured' : 'nothing_measured' } });
    }
  }
}

function systemTokens(pairs: readonly DecomposedPair[]): Tokens {
  return [...new Set(pairs.flatMap(pairTokens))].sort(compareAnchorRank) as [string, ...string[]];
}

export function pairReadings({ measured }: SystemStars, p: DecomposedPair): PairReadings {
  const [primary, secondary] = pairTokens(p).map((t) => measured.get(t)?.best ?? null);
  return { primary, secondary };
}

const rhoOf = (p: DecomposedPair): number => p.pair.rhoLast ?? Infinity;

/** Each side by the kept pairs closer than `p`: README.md#a-star-two-others-claim */
export function closerSides({ pairs, measured }: SystemStars, keeps: (p: DecomposedPair) => boolean, p: DecomposedPair): PairSides {
  const { wdsId } = p.pair;
  const at = pairs.indexOf(p);
  const closer = (q: DecomposedPair, i: number): boolean => rhoOf(q) < rhoOf(p) || (rhoOf(q) === rhoOf(p) && i < at);
  const holding = new Set(pairs.filter((q, i) => closer(q, i) && keeps(q)));
  const components = new Map<ComponentKey, ComponentPlacement | null>();
  placeSystem({ wdsId, measured, components, groups: [], unmeasuredPrimary: 'placed' }, pairs, (q) => holding.has(q));
  const [primary, secondary] = pairTokens(p).map((t) => components.get(componentKey(wdsId, t)) ?? null);
  return { primary, secondary };
}

/** README.md#one-distance */
export function placeSystems(systems: ReadonlyMap<string, SystemStars>, keeps: (p: DecomposedPair) => boolean): SystemPlacement {
  const components = new Map<ComponentKey, ComponentPlacement | null>();
  const primaries = new Map<string, ComponentPlacement>();
  const groups: PlacedGroup[] = [];
  for (const [wdsId, { pairs, measured }] of systems) {
    const tokens = systemTokens(pairs);
    for (const t of tokens) components.set(componentKey(wdsId, t), null);
    placeSystem({ wdsId, measured, components, groups, unmeasuredPrimary: 'unplaced' }, pairs, keeps);
    const primary = components.get(componentKey(wdsId, tokens[0])) ?? null;
    if (primary !== null) primaries.set(wdsId, primary);
  }
  return { components, systems: primaries, groups };
}

/** README.md#settling: every component at its system's primary's own measured distance, before any pair is judged. */
export function primaryPlacement(systems: ReadonlyMap<string, SystemStars>): SystemPlacement {
  const components = new Map<ComponentKey, ComponentPlacement>();
  const primaries = new Map<string, ComponentPlacement>();
  for (const [wdsId, { pairs, measured }] of systems) {
    const tokens = systemTokens(pairs);
    const own = primaryTokens(tokens).flatMap((t) => {
      const star = measured.get(t);
      return star === undefined || star.best === null ? [] : [{ ...star, best: star.best }];
    });
    if (own.length === 0) continue;
    const { best: reading, statedPm, direction } = bestMeasured(own);
    const placement: ComponentPlacement = { parallax: reading.value, distPc: reading.alone().distPc, basis: basisOf([reading]), pm: statedPm, direction };
    primaries.set(wdsId, placement);
    for (const t of tokens) components.set(componentKey(wdsId, t), placement);
  }
  return { components, systems: primaries, groups: [] };
}
