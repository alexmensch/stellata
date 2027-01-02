// COLOUR_ERRORS estimated again from every star both catalogues measured apart, and held to what those stars show. See README.md#each-colours-error.

import { beforeAll, describe, expect, it } from 'vitest';

import { isReadable } from '../../../util/sources/source';
import { MAGNITUDE_PULL } from '../../membership/magnitude-term/magnitude-pull-source';
import { readMagnitudeTermAstrometry } from '../../membership/magnitude-term/magnitude-term';
import { GAIA_TYC_XMATCH } from '../../parse/gaia-tyc-xmatch-source';
import { GAIA_ASTROMETRY } from '../../sources/gaia-astrometry-source';
import { TYCHO2 } from '../../tycho2-source';
import { calibratedPhotometry, RIELLO_BP_RP_MAX, RIELLO_BP_RP_MIN } from './gaia-photometry-pure';
import { COLOUR_ERRORS, colourPair, matchedEntries, neighbourCases, separatedColour, separatedEntries, type ColourErrors, type ColourPair } from './star-colour-pure';

const NAMES = ['entryScatter', 'perGMiss', 'near', 'far', 'farShare'] as const;
const FIRST_STEP: ColourErrors = { entryScatter: 0.01, perGMiss: 0.2, near: 0.03, far: 0.1, farShare: 0.1 };
const START: ColourErrors = { entryScatter: 0.05, perGMiss: 1, near: 0.1, far: 0.5, farShare: 0.5 };
const LAST_STEP_SHARE = 0.01;

const minusLogLikelihood = (pairs: readonly ColourPair[], errors: ColourErrors): number =>
  -pairs.reduce((sum, pair) => sum + Math.log(neighbourCases(pair, errors).reduce((s, c) => s + c.likelihood, Number.MIN_VALUE)), 0);

/** The errors under which the differences seen are likeliest, by coordinate steps halved until they no longer help. */
function estimate(pairs: readonly ColourPair[]): ColourErrors {
  let best = START;
  let cost = minusLogLikelihood(pairs, best);
  for (let share = 1; share > LAST_STEP_SHARE;) {
    let moved = false;
    for (const name of NAMES) {
      for (const sign of [1, -1]) {
        const next = { ...best, [name]: best[name] + sign * share * FIRST_STEP[name] };
        if (next[name] <= 0 || next.farShare >= 1) continue;
        const nextCost = minusLogLikelihood(pairs, next);
        if (nextCost < cost) [best, cost, moved] = [next, nextCost, true];
      }
    }
    if (!moved) share /= 2;
  }
  return best;
}

function erf(x: number): number {
  const t = 1 / (1 + 0.3275911 * x);
  return 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
}

/** The chance, by the stated errors, of a difference no larger than the one seen. */
function chanceWithin(pair: ColourPair): number {
  const shares = [1 - COLOUR_ERRORS.farShare, COLOUR_ERRORS.farShare];
  return neighbourCases(pair, COLOUR_ERRORS).reduce((sum, { variance }, i) => sum + shares[i] * erf(Math.abs(pair.difference) / Math.sqrt(2 * variance)), 0);
}

describe.skipIf(![TYCHO2, GAIA_TYC_XMATCH, GAIA_ASTROMETRY, MAGNITUDE_PULL].every(isReadable))('COLOUR_ERRORS', () => {
  let pairs: readonly ColourPair[];

  beforeAll(async () => {
    const tycho2 = TYCHO2.read();
    const separated = separatedEntries(tycho2);
    const matched = matchedEntries(separated, [], await GAIA_TYC_XMATCH.read(separated), GAIA_TYC_XMATCH);
    const pulled = new Map(GAIA_ASTROMETRY.read());
    const deep = await readMagnitudeTermAstrometry(new Set(matched.keys()));
    pairs = [...matched].flatMap(([source, { tyc }]) => {
      const star = calibratedPhotometry(pulled.get(source) ?? deep.get(source) ?? null);
      if (star === null || star.bpMinusRp < RIELLO_BP_RP_MIN || star.bpMinusRp > RIELLO_BP_RP_MAX) return [];
      return [colourPair(star, separatedColour(tycho2.get(tyc))!)];
    });
  });

  it('is what the stars give, and what either half of them gives', () => {
    expect(pairs).toHaveLength(7113);
    const estimated = estimate(pairs);
    for (const name of NAMES) expect(estimated[name], name).toBeCloseTo(COLOUR_ERRORS[name], 2);
    for (const half of [0, 1]) {
      const byHalf = estimate(pairs.filter((_, i) => i % 2 === half));
      for (const name of NAMES) expect(Math.abs(byHalf[name] / COLOUR_ERRORS[name] - 1), name).toBeLessThan(0.1);
    }
  });

  // Pinned, so an error that grows or shrinks past what the stars show fails alike. A normal error covers 0.683 and 0.954.
  it('covers the differences seen, whatever range Gaia\'s excess light leaves', () => {
    const covered = (chances: readonly number[], of: number): number => chances.filter((c) => c <= of).length / chances.length;
    const row = (chances: readonly number[]) => [chances.length, covered(chances, 0.6827).toFixed(2), covered(chances, 0.9545).toFixed(2)];
    const between = (from: number, to: number) => pairs.filter(({ range }) => range >= from && range < to).map(chanceWithin);
    expect(row(pairs.map(chanceWithin))).toEqual([7113, '0.69', '0.95']);
    expect([[0, Number.MIN_VALUE], [Number.MIN_VALUE, 0.05], [0.05, 0.1], [0.1, 0.2], [0.2, 0.4], [0.4, 0.8], [0.8, Infinity]].map(([a, b]) => row(between(a, b)))).toEqual([
      [161, '0.68', '0.95'], [2314, '0.72', '0.96'], [845, '0.66', '0.94'], [887, '0.62', '0.91'], [1064, '0.68', '0.93'], [1185, '0.71', '0.97'], [657, '0.70', '0.98'],
    ]);
  });
});
