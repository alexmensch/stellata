// The motion a pair's components carry from the tighter sub-pairs they host, slow and fast apart. See README.md#the-motion-of-tighter-pairs.

import { measuredAu } from '../orbits/nss-elements-pure';
import { keplerSemimajorAxisAu, type PairOrbit } from '../orbits/select-orbit-pure';
import { compoundContains, pairComponentTokens, relatedHier } from '../component-tokens-pure';
import type { DecomposedPair } from '../resolve/components-pure';
import { CIRCULAR_KM_S_1AU_1MSUN } from './escape-velocity-pure';

/** Twice Gaia DR3's 1,034-day baseline: a sub-pair this fast averages out of the 5p proper motion. */
export const ESCAPE_GATE_PM_AVERAGING_PERIOD_DAYS = 2.0 * 1034.0;
/** Caps a slow sub-pair's share when it states no separation (v_circ → ∞ as r → 0). */
export const ESCAPE_GATE_SUBSYSTEM_FLOOR_SEP_AU = 10.0;

export interface SubPairMotion {
  /** From sub-pairs a proper motion carries. */
  readonly slowKmS: number;
  /** From sub-pairs fast enough to average out of a proper motion, though not out of a radial velocity. */
  readonly fastKmS: number;
}

const NO_MOTION: SubPairMotion = { slowKmS: 0.0, fastKmS: 0.0 };

const circularSpeedKmS = (mTotalMsun: number, rAu: number): number => CIRCULAR_KM_S_1AU_1MSUN * Math.sqrt(mTotalMsun / rAu);

/** `x` moves with sub-pair (u, v): a side of it, a hierarchy relative of a side, or inside a compound side. */
function participates(x: string, u: string, v: string): boolean {
  return [u, v].some((t) => relatedHier(x, t) || compoundContains(x, t));
}

/** `systemPairs` is the pair's whole WDS system, in pair order, `p` among them. */
export function subPairMotion(
  p: DecomposedPair,
  systemPairs: readonly DecomposedPair[],
  orbitOf: (q: DecomposedPair) => PairOrbit,
  masses: ReadonlyMap<DecomposedPair, number>,
  anchorParallaxMas: number | null,
): SubPairMotion {
  const tokens = pairComponentTokens(p.pair.components);
  const rhoP = p.pair.rhoLast ?? 0.0;
  if (tokens === null || rhoP <= 0.0) return NO_MOTION;
  const dPc = anchorParallaxMas ? 1000.0 / anchorParallaxMas : null;
  let slowKmS = 0.0;
  let fastKmS = 0.0;
  for (const q of systemPairs) {
    if (q === p) continue;
    const rhoQ = q.pair.rhoLast ?? 0.0;
    if (rhoQ >= rhoP) continue;
    const qTokens = pairComponentTokens(q.pair.components);
    if (qTokens === null || !tokens.some((x) => participates(x, qTokens[0], qTokens[1]))) continue;
    const orbit = orbitOf(q);
    const elements = orbit.orbitVia === 'none' ? null : orbit.elements;
    const mass = masses.get(q)!;
    const statedAu = elements === null ? null : measuredAu(elements);
    const orbitAu = statedAu !== null && statedAu > 0.0 ? statedAu : null;
    const pDays = elements?.pDays ?? null;
    if (pDays !== null && pDays < ESCAPE_GATE_PM_AVERAGING_PERIOD_DAYS) {
      const rAu = orbitAu ?? keplerSemimajorAxisAu(pDays, mass);
      if (rAu !== null) fastKmS += circularSpeedKmS(mass, rAu);
      continue;
    }
    const rAu = orbitAu ?? (rhoQ > 0.0 && dPc !== null ? rhoQ * dPc : ESCAPE_GATE_SUBSYSTEM_FLOOR_SEP_AU);
    slowKmS += circularSpeedKmS(mass, Math.max(rAu, ESCAPE_GATE_SUBSYSTEM_FLOOR_SEP_AU));
  }
  return { slowKmS, fastKmS };
}
