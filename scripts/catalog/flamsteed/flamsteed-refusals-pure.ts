// The numbers the Flamsteed rule refuses on a catalogue star, as ledger rows. See README.md#the-refused-numbers.

import { type FlamsteedIndex, type FlamsteedRefusalReason, type FlamsteedSource } from './flamsteed-pure';
import { flamsteedText } from './flamsteed-text-pure';

export interface FlamsteedRefusalRow {
  readonly source: FlamsteedSource;
  /** Null for a printed catalogue's row. */
  readonly simbadOid: number | null;
  readonly hip: string;
  readonly hd: string;
  readonly designation: string;
  readonly reason: FlamsteedRefusalReason;
  readonly evidence: string;
}

export interface CatalogueKeys {
  readonly hips: ReadonlySet<number>;
  readonly hds: ReadonlySet<number>;
}

/** Each refused number on a star whose HIP or HD names a catalogue record. */
export function refusalRows({ refused }: Pick<FlamsteedIndex, 'refused'>, keys: CatalogueKeys): FlamsteedRefusalRow[] {
  return refused
    .filter(({ claim }) => claim.hips.some((h) => keys.hips.has(h)) || claim.hds.some((h) => keys.hds.has(h)))
    .map(({ claim, reason, evidence }) => ({
      source: claim.source,
      simbadOid: claim.oid,
      hip: claim.hips.join('|'),
      hd: claim.hds.join('|'),
      designation: flamsteedText(claim.flamsteed),
      reason,
      evidence,
    }));
}
