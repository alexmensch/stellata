// Test-only: one WDS system's pairs from the parallaxes, places and verdicts a test names.

import { ARCSEC_PER_DEG } from '../../../src/astro-core/astronomy-constants';
import type { GaiaAstrometryRow } from '../../catalog/sources/gaia-astrometry-source';
import { GAIA_ASTROMETRY } from '../../catalog/sources/gaia-astrometry-source';
import { sourceRowRef } from '../../util/sources/row-ref-pure';
import { wdsPair } from '../../wds/wds-fixture';
import type { Stage3Result } from '../astrometry/attach-astrometry';
import { measured } from '../astrometry/astrometry-fixture';
import { UNRESOLVED_ASTROMETRY, type ComponentAstrometry } from '../astrometry/routes-pure';
import { gaia5pRow } from '../load/load-fixture';
import type { DecomposedPair } from '../resolve/components-pure';
import { astrometryMap, decomposed, indices, sourced } from '../resolve/resolve-fixture';
import { posteriors } from './posterior-fixture';
import { pairTokens } from './placement-pure';
import { systemStars, type SystemStars } from './place-systems-pure';

export const WDS = 'PX-1';

/** A star's Gaia fit; `eastArcsec` places it on the sky, and one with no `mas` states a motion alone. */
export interface FixtureStar {
  readonly mas?: number;
  readonly error?: number;
  readonly disturbed?: boolean;
  readonly borrowed?: boolean;
  /** The component whose row this one's measurement is. */
  readonly rowOf?: string;
  readonly eastArcsec?: number;
  readonly pmra?: number;
  readonly pmError?: number;
  /** Its Bailer-Jones posterior; the inverse of `mas` when unnamed. */
  readonly posteriorPc?: number;
  /** What the zero-point and the inflation read; `mas` and `error` are then the published pair. */
  readonly calibratedOn?: Pick<GaiaAstrometryRow, 'gMag' | 'eclLatDeg'>;
}

export interface FixtureSystem {
  readonly pairs: readonly DecomposedPair[];
  readonly stage3: Pick<Stage3Result, 'pairs' | 'astrometry'>;
  readonly systems: ReadonlyMap<string, SystemStars>;
}

/** `rows` are `components` fields, or one with its ρ; `stars` the components that measure anything, by token. */
export function system(rows: readonly (string | readonly [components: string, rhoArcsec: number])[], stars: Readonly<Record<string, FixtureStar>>, wdsId = WDS): FixtureSystem {
  const pairs = rows.map((row) => {
    const [components, rhoLast] = typeof row === 'string' ? [row, null] : row;
    const p = decomposed(wdsPair({ wdsId, components, rhoLast }));
    const [primary, secondary] = pairTokens(p).map((t) => sourced(t in stars && !stars[t].borrowed ? stars[t].rowOf ?? t : null));
    return decomposed(p.pair, { primary, secondary });
  });
  const rows5p = astrometryMap(Object.entries(stars).map(([sourceId, s]): GaiaAstrometryRow => gaia5pRow({
    sourceId, parallaxMas: s.mas ?? null, parallaxErrorMas: s.mas === undefined ? null : s.error ?? 0.05, ruwe: s.disturbed ? 3 : 1,
    pmraMasyr: s.pmra ?? 0, pmdecMasyr: 0, pmraErrorMasyr: s.pmError ?? 0.05, pmdecErrorMasyr: 0, ...s.calibratedOn,
  })));
  const chosen = (token: string, s: FixtureStar) => {
    const { parallaxMas, parallaxErrorMas } = s.calibratedOn === undefined ? { parallaxMas: s.mas!, parallaxErrorMas: s.error ?? 0.05 } : rows5p.get(token)!;
    return { parallaxMas, parallaxErrorMas };
  };
  const place = (token: string): ComponentAstrometry => {
    const s = stars[token];
    return s === undefined ? UNRESOLVED_ASTROMETRY : measured({
      raDeg: (s.eastArcsec ?? 0) / ARCSEC_PER_DEG, decDeg: 0, pmraMasyr: s.pmra ?? 0, pmdecMasyr: 0,
      identifiedBy: s.borrowed ? 'position_match' : 'own_identifiers',
      ...(s.mas === undefined ? { parallaxMas: null, parallaxErrorMas: null, parallaxVia: null, parallaxFrom: null }
        : { ...chosen(token, s), parallaxFrom: sourceRowRef(GAIA_ASTROMETRY, s.rowOf ?? token) }),
    });
  };
  const posteriorsOf = posteriors(Object.fromEntries(Object.entries(stars).flatMap(([token, s]) => (s.mas === undefined ? [] : [[s.rowOf ?? token, s.posteriorPc ?? 1000 / s.mas]]))));
  const astrometry = new Map(pairs.map((p) => {
    const [primary, secondary] = pairTokens(p);
    return [p, { primary: place(primary), secondary: place(secondary) }];
  }));
  return { pairs, stage3: { pairs, astrometry }, systems: systemStars({ pairs, astrometry }, indices({ srcToAstrometry: rows5p }), posteriorsOf) };
}

/** Keeps every pair but those whose `components` field is named. */
export const allBut = (...rejected: readonly string[]) => (p: DecomposedPair): boolean => !rejected.includes(p.pair.components);
