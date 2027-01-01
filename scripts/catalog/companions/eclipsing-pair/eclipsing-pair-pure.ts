// Which drawn companion eclipses each eclipsing star: a catalogue's flag, else the nearest period. See README.md.

/** How often an unrelated orbit may pass for the one sought. README.md#the-coincidence-rate */
export const COINCIDENCE_RATE = 0.005;

/** One pair drawn on an orbit. */
export interface DrawnOrbit {
  readonly systemId: string;
  readonly wdsId: string;
  readonly ends: readonly [primary: number, secondary: number];
  readonly periodDays: number;
  /** Its orbit is a Gaia solution fitted to eclipses. */
  readonly gaiaEclipsing: boolean;
}

/** One MSC pair of a WDS system. */
export interface ListedPair {
  readonly periodDays: number;
  readonly eclipsing: boolean;
}

export interface EclipsingStar {
  readonly record: number;
  /** GCVS's, the time between its eclipses. */
  readonly periodDays: number;
}

export interface EclipseVerdict {
  readonly record: number;
  readonly settledBy: 'msc' | 'gaia' | 'period';
  /** Null where no drawn companion is the one that eclipses. */
  readonly orbit: DrawnOrbit | null;
  /** What the period alone answers, whatever settled it: README.md#the-double-check */
  readonly byPeriod: DrawnOrbit | null;
}

interface Timed {
  readonly periodDays: number;
}

const periodGap = (a: number, b: number): number => Math.abs(Math.log(a / b));

function nearest<T extends Timed>(candidates: readonly T[], periodDays: number): T | null {
  return candidates.reduce<T | null>((best, c) =>
    (best === null || periodGap(c.periodDays, periodDays) < periodGap(best.periodDays, periodDays) ? c : best), null);
}

/** The odds that, of `tries` orbits unrelated to `periodDays`, one lies as near it as `orbit`, itself one of `all`. */
export function coincidenceOdds(orbit: Timed, periodDays: number, tries: number, all: readonly Timed[]): number {
  if (all.length < 2) return 1;
  const gap = periodGap(orbit.periodDays, periodDays);
  const asNear = all.filter((o) => periodGap(o.periodDays, periodDays) <= gap).length - 1;
  return 1 - (1 - asNear / (all.length - 1)) ** tries;
}

/** Each listed pair that is a drawn orbit: each the other's nearest in period, beyond coincidence. */
function listedAsDrawn(
  listed: readonly ListedPair[], drawn: readonly DrawnOrbit[], all: readonly DrawnOrbit[],
): ReadonlyMap<ListedPair, DrawnOrbit> {
  const out = new Map<ListedPair, DrawnOrbit>();
  for (const pair of listed) {
    const orbit = nearest(drawn, pair.periodDays);
    if (orbit === null || nearest(listed, orbit.periodDays) !== pair) continue;
    if (coincidenceOdds(orbit, pair.periodDays, drawn.length, all) < COINCIDENCE_RATE) out.set(pair, orbit);
  }
  return out;
}

function groupBy<K, T>(items: readonly T[], keysOf: (item: T) => readonly K[]): Map<K, T[]> {
  const out = new Map<K, T[]>();
  for (const item of items) {
    for (const key of keysOf(item)) {
      const group = out.get(key);
      if (group) group.push(item);
      else out.set(key, [item]);
    }
  }
  return out;
}

/** One verdict per star that is an end of a drawn orbit. */
export function eclipseVerdicts(
  stars: readonly EclipsingStar[], all: readonly DrawnOrbit[], listedOf: (wdsId: string) => readonly ListedPair[],
): EclipseVerdict[] {
  const byRecord = groupBy(all, (o) => o.ends);
  const bySystem = groupBy(all, (o) => [o.wdsId]);
  return stars.flatMap(({ record, periodDays }): EclipseVerdict[] => {
    const own = byRecord.get(record);
    if (own === undefined) return [];
    const systems = [...new Set(own.map((o) => o.wdsId))];
    const matches = systems.map((wdsId) => {
      const listed = listedOf(wdsId);
      return { listed, asDrawn: listedAsDrawn(listed, bySystem.get(wdsId) ?? [], all) };
    });

    const undrawn = matches.flatMap(({ listed, asDrawn }) => listed.filter((p) => !asDrawn.has(p)));
    const closest = nearest<DrawnOrbit | ListedPair>([...own, ...undrawn], periodDays);
    const ownClosest = own.find((o) => o === closest);
    const byPeriod = ownClosest !== undefined
      && coincidenceOdds(ownClosest, periodDays, own.length, all) < COINCIDENCE_RATE ? ownClosest : null;

    const flagged = matches.flatMap(({ listed, asDrawn }) => listed.filter((p) => p.eclipsing).map((p) => asDrawn.get(p) ?? null));
    const ownOf = (orbits: readonly (DrawnOrbit | null)[]) => nearest(own.filter((o) => orbits.includes(o)), periodDays);
    const byMsc = ownOf(flagged);
    if (byMsc !== null) return [{ record, settledBy: 'msc', orbit: byMsc, byPeriod }];
    const byGaia = ownOf(own.filter((o) => o.gaiaEclipsing));
    if (byGaia !== null) return [{ record, settledBy: 'gaia', orbit: byGaia, byPeriod }];
    if (flagged.length > 0) return [{ record, settledBy: 'msc', orbit: null, byPeriod }];
    return [{ record, settledBy: 'period', orbit: byPeriod, byPeriod }];
  });
}
