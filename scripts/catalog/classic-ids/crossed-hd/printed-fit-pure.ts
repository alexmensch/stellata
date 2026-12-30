// Whether the value the HD catalogue prints for a number fits one Tycho-2 entry of a pair better than the other. See README.md#a-number-on-the-wrong-entry.

import type { Tycho2Row } from '../../tycho2-parse';

/** ε² Lyr's stars, the closest pair decided, are 0.137 apart. */
export const MIN_VT_GAP = 0.13;
export const MIN_COLOUR_GAP = 0.25;

/** Whether a star of the type is the redder of a pair: A0 is colour zero, and the carbon class N is redder than any M star. */
const SPECTRAL_TYPE_IS_REDDER: Readonly<Record<string, boolean>> = { A0: false, Nb: true };

export const PRINTED_FIT_AUTHORITIES = ['hd_magnitude', 'hd_spectral_type', 'hd_combined_light'] as const;
export type PrintedFitAuthority = (typeof PRINTED_FIT_AUTHORITIES)[number];

export interface PrintedFit {
  readonly authority: PrintedFitAuthority;
  readonly printed: string;
  /** The entry the number goes to, and the one it leaves. */
  readonly to: string;
  readonly off: string;
}

export interface PairEvidence {
  readonly tycho2: ReadonlyMap<string, Tycho2Row>;
  /** The HIPs SIMBAD letters WDS component A. */
  readonly wdsPrimaryHips: ReadonlySet<number>;
}

/** What the printed value holds against the entry `to`; null where it fits. */
export function printedMisfit({ authority, printed, to, off }: PrintedFit, { tycho2, wdsPrimaryHips }: PairEvidence): string | null {
  const vt = (tyc: string): number => tycho2.get(tyc)?.vtMag ?? NaN;
  const colour = (tyc: string): number => (tycho2.get(tyc)?.btMag ?? NaN) - vt(tyc);
  const miss = (mag: number): number => Math.abs(mag - Number(printed));
  switch (authority) {
    case 'hd_magnitude':
      if (!(vt(off) - vt(to) >= MIN_VT_GAP)) return `VT ${vt(to)} is not ${MIN_VT_GAP} brighter than ${vt(off)}`;
      return miss(vt(to)) < miss(vt(off)) ? null : `V ${printed} is nearer VT ${vt(off)}`;
    case 'hd_spectral_type': {
      const redder = SPECTRAL_TYPE_IS_REDDER[printed];
      if (redder === undefined) return `type ${printed} has no side`;
      return (colour(to) - colour(off)) * (redder ? 1 : -1) >= MIN_COLOUR_GAP ? null : `BT-VT ${colour(to)} against ${colour(off)} does not suit ${printed}`;
    }
    case 'hd_combined_light': {
      const combined = -2.5 * Math.log10(10 ** (-0.4 * vt(to)) + 10 ** (-0.4 * vt(off)));
      if (!(miss(combined) < Math.min(miss(vt(to)), miss(vt(off))))) return `V ${printed} is not the pair's combined ${combined}`;
      const hip = tycho2.get(to)?.hip ?? null;
      return hip !== null && wdsPrimaryHips.has(hip) ? null : `HIP ${hip} is not WDS A`;
    }
  }
}
