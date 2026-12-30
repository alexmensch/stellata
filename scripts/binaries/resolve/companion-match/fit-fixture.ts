// Test-only: the maximum-likelihood fits companion-odds-pure.ts's constants are held to, over the companions SIMBAD identifies. See README.md#the-fits.

import { measuredOffset } from '../../../wds/wds-pure';
import type { IdentifierIndices } from '../../load/indices-pure';
import type { DecomposedPair } from '../components-pure';
import { heldStarPosition } from '../identifier-position-pure';
import { missOf, offsetFrame, simbadIdentified } from './companion-match-pure';
import { magnitudeDensity, missDensity, type MagnitudeFit, type Miss, type MissScatter, type OffsetOrigin } from './companion-odds-pure';

/** Before this WDS's last measures are mostly older instruments'. */
const FIRST_YEAR = 1990;

interface MissSample {
  readonly rhoArcsec: number;
  readonly miss: Miss;
}

export interface FitSample {
  readonly misses: Readonly<Record<OffsetOrigin, readonly MissSample[]>>;
  readonly magnitudeDifferences: readonly number[];
}

export function fitSample(pairs: readonly DecomposedPair[], indices: IdentifierIndices): FitSample {
  const misses = { primary_star: [] as MissSample[], wds_coordinate: [] as MissSample[] };
  const magnitudeDifferences: number[] = [];
  for (const p of pairs) {
    const { pair, primary, secondary } = p;
    const offset = measuredOffset(pair);
    if (!simbadIdentified(p) || primary.gaia?.origin.kind !== 'own' || offset === null || pair.dateLast === null || pair.dateLast < FIRST_YEAR) continue;
    const [from, star] = [heldStarPosition(primary, indices), heldStarPosition(secondary, indices)];
    if (from === null || star === null) continue;
    for (const frame of [offsetFrame(pair, { position: from }), offsetFrame(pair, null)]) {
      if (frame !== null) misses[frame.from].push({ rhoArcsec: offset.rhoArcsec, miss: missOf(star, offset, frame) });
    }
    const gMag = indices.srcToAstrometry.get(secondary.gaia!.value)?.gMag ?? null;
    if (gMag !== null && pair.magSec !== null) magnitudeDifferences.push(gMag - pair.magSec);
  }
  return { misses, magnitudeDifferences };
}

const FINEST_STEP = 0.002;

/** Coordinate ascent over positive parameters, each step a ratio. */
function maximise(likelihood: (p: readonly number[]) => number, start: readonly number[]): readonly number[] {
  let at = [...start];
  let best = likelihood(at);
  for (let step = 0.5; step > FINEST_STEP;) {
    let moved = false;
    for (let i = 0; i < at.length; i++) {
      for (const ratio of [1 + step, 1 / (1 + step)]) {
        const next = at.map((v, j) => (j === i ? v * ratio : v));
        const value = likelihood(next);
        if (value > best) [at, best, moved] = [next, value, true];
      }
    }
    if (!moved) step /= 2;
  }
  return at;
}

export function fitMissScatter(samples: readonly MissSample[]): MissScatter {
  const [baseArcsec, perArcsec] = maximise(
    ([base, per]) => samples.reduce((sum, { rhoArcsec, miss }) => sum + Math.log(missDensity(rhoArcsec, miss, { baseArcsec: base, perArcsec: per })), 0),
    [0.02, 0.001],
  );
  return { baseArcsec, perArcsec };
}

export function fitMagnitudeDifference(differences: readonly number[]): MagnitudeFit {
  const [brighter, width] = maximise(([b, w]) => differences.reduce((sum, d) => sum + Math.log(magnitudeDensity(d, { centre: -b, width: w })), 0), [0.1, 0.2]);
  return { centre: -brighter, width };
}
