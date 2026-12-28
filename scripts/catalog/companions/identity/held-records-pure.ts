// The records the catalogue holds, by Gaia source and by HIP, and the one a pair row names. See README.md#the-system-index.

import type { MultiplesTsvRow } from '../multiples-row';
import type { WalkedStar } from '../../parse/stars-parse';

type RowIds = Pick<MultiplesTsvRow, 'gaiaSourceId' | 'hip'>;

/** First record wins on both keys. */
export class HeldRecords {
  private readonly byGaia = new Map<string, number>();
  private readonly byHip = new Map<number, number>();

  constructor(stars: readonly Pick<WalkedStar, 'gaiaSourceId' | 'hip'>[]) {
    stars.forEach(({ gaiaSourceId, hip }, i) => {
      if (gaiaSourceId !== null && !this.byGaia.has(gaiaSourceId)) this.byGaia.set(gaiaSourceId, i);
      if (hip !== null && !this.byHip.has(hip)) this.byHip.set(hip, i);
    });
  }

  onGaia(sourceId: string): number | undefined {
    return this.byGaia.get(sourceId);
  }

  onHip(hip: number): number | undefined {
    return this.byHip.get(hip);
  }

  /** Gaia, then HIP even where the row's Gaia source is held by no record. */
  named({ gaiaSourceId, hip }: RowIds): number | null {
    return (gaiaSourceId === null ? undefined : this.onGaia(gaiaSourceId)) ?? (hip === null ? undefined : this.onHip(hip)) ?? null;
  }

  /** Gaia, and HIP only for a row stating no Gaia source, so a companion sharing its primary's HIP is not taken for it. */
  namedAsCompanion({ gaiaSourceId, hip }: RowIds): number | null {
    return gaiaSourceId === null ? this.named({ gaiaSourceId, hip }) : this.onGaia(gaiaSourceId) ?? null;
  }
}
