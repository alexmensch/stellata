// Each Gaia source's closest companion, the separation the direction cascade's gate reads. See README.md#the-close-companion-gate.

export interface MeasuredSeparation {
  readonly gaiaSourceId: string | null;
  readonly sepArcsec: number | null;
}

/** The smallest separation over the pair rows naming each source; a source no row measures is absent. */
export function closestCompanionBySource(rows: Iterable<MeasuredSeparation>): ReadonlyMap<string, number> {
  const out = new Map<string, number>();
  for (const { gaiaSourceId, sepArcsec } of rows) {
    if (gaiaSourceId === null || sepArcsec === null) continue;
    out.set(gaiaSourceId, Math.min(out.get(gaiaSourceId) ?? Infinity, sepArcsec));
  }
  return out;
}
