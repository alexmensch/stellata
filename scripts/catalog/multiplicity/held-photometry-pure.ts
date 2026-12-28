// What a record's intrinsic magnitude and colour become when it moves along its sightline: the catalogue measured one V and one B−V, whatever the distance. See README.md#brightness-invariance.

import { R_V } from '../../../src/astro-core/extinction/dust-raymarch-pure';
import { absoluteMagnitude, apparentMagnitude } from '../../../src/astro-core/perceptual-magnitude';
import type { WalkedStar } from '../parse/stars-parse';

/** A distance and the Sol-to-star A_V there. */
export interface SightlinePoint {
  readonly pc: number;
  readonly av: number;
}

export interface HeldPhotometry {
  readonly absmag: number;
  readonly ci: number;
  /** R ∝ √L at fixed Teff. */
  readonly radiusFactor: number;
}

export function heldPhotometry(
  star: Pick<WalkedStar, 'absmag' | 'ci' | 'ciObserved'>, from: SightlinePoint, to: SightlinePoint,
): HeldPhotometry {
  const absmag = absoluteMagnitude(apparentMagnitude(star.absmag, from.pc) + from.av - to.av, to.pc);
  return {
    absmag,
    ci: star.ciObserved ? star.ci + (from.av - to.av) / R_V : star.ci,
    radiusFactor: Math.pow(10, (star.absmag - absmag) / 5),
  };
}
