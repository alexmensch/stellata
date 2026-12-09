// Parser and per-record lookup for data/gliese/gliese_v70a.tsv — the printed
// first-order tier under Tycho-2 in the V cascade of
// /docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers.

import type { Declared } from '../util/sources/source';
import { sourceRowRef, type RowKeyed, type OneRowRef } from '../util/sources/row-ref-pure';
import { readTable } from '../util/tsv/table-pure';
import { normaliseGjKey } from './simbad/simbad-namespace-ladder-pure';
import type { MeasuredParallax } from './cited-parallax';

export const GLIESE_COLUMNS = [
  'name', 'comp', 'vmag', 'bv', 'sp', 'plx_mas', 'e_plx_mas', 'n_plx', 'hd',
  'ra_b1950_deg', 'de_b1950_deg', 'pm_arcsec_yr', 'pm_pa_deg',
] as const;

/** V/70A's resulting parallax, carrying which KIND of parallax it is.
 *
 *  `trigonometric` is `n_plx` blank — the catalogue stating that its resulting
 *  parallax is the trigonometric one. Every code the column carries (`r` `w`
 *  `s` `o` `p`) names a photometric or spectroscopic estimate instead, and the
 *  split is close to even over the catalogue. The flag travels with the value
 *  because the two are separate tiers of the parallax cascade sitting on either
 *  side of SIMBAD, so a consumer that ignored it would silently invert an
 *  estimate as though it were a measurement — see
 *  `/data/gliese/README.md#the-parallax-is-half-the-column-and-the-other-half-is-not-astrometry`. */
export interface GlieseParallax extends MeasuredParallax {
  trigonometric: boolean;
}

/** /data/gliese/README.md#the-astrometry-and-cross-name-columns. */
export interface V70aAstrometry {
  raB1950Deg: number;
  decB1950Deg: number;
  pmArcsecYr: number;
  pmPaDeg: number;
}

export interface GlieseRow {
  /** The catalogue entry's own name, prefix included (`Gl 559`, `NN 3417`). */
  name: string;
  /** Component letters this entry covers: `A`, `AB`, or empty. */
  comp: string;
  vMag: number | null;
  bMinusV: number | null;
  spectral: string | null;
  parallax: GlieseParallax | null;
  /** V/70A's own `HD` column — the GJ↔HD link the association audit joins on. */
  hd: number | null;
  /** Null where any of the four cells is blank. */
  astrometryB1950: V70aAstrometry | null;
  ref: OneRowRef<string>;
}

export interface GlieseIndex {
  byKey: Map<string, GlieseRow>;
  rowCount: number;
}

export function emptyGlieseIndex(): GlieseIndex {
  return { byKey: new Map(), rowCount: 0 };
}

/** V/70A numbers its entries under four prefixes — `Gl` (1,745), `NN` (1,388),
 *  `GJ` (384) and `Wo` (285) — where a record's own `gl` cell carries only the
 *  `Gl` / `GJ` pair. The GJ 3xxx and 4xxx numbers this tier exists for are
 *  printed `NN nnnn`, so keying on the prefix would miss every one of them and
 *  the bare number is what the two sides can agree on. `normaliseGjKey` is the
 *  record side of the same reduction. */
function catalogueKey(name: string, comp: string): string | null {
  const bare = name.trim().replace(/^(Gl|GJ|NN|Wo)\s+/i, '').replace(/\s+/g, '');
  if (!bare) return null;
  return `${bare}${comp.trim().replace(/\s+/g, '')}`.toUpperCase();
}

function v70aAstrometry(
  raB1950Deg: number | null, decB1950Deg: number | null,
  pmArcsecYr: number | null, pmPaDeg: number | null,
): V70aAstrometry | null {
  if (raB1950Deg === null || decB1950Deg === null || pmArcsecYr === null || pmPaDeg === null) return null;
  return { raB1950Deg, decB1950Deg, pmArcsecYr, pmPaDeg };
}

/** Index V/70A on bare number + component. Exact `number+comp` keys are laid
 *  down first and a repeat throws — two rows claiming one component is an
 *  upstream change, not a binding to arbitrate silently. Only then do the
 *  derived keys fill in around them: a blend row's per-letter aliases (`Gl 165`
 *  `AB` answers to `165A`) and the bare number. Derived keys never displace an
 *  exact one, so `Gl 559 A` keeps `559A` even though a hypothetical `AB` row
 *  would alias onto it. */
export function parseGlieseTsv(text: string, from: Declared & RowKeyed<string>): GlieseIndex {
  const index = emptyGlieseIndex();
  const parsed: Array<{ key: string; row: GlieseRow }> = [];

  for (const row of readTable({ ...from, columns: GLIESE_COLUMNS }, text)) {
    const name = row.text('name') ?? '';
    const comp = row.text('comp') ?? '';
    const key = catalogueKey(name, comp);
    if (key === null) continue;
    const plxMas = row.float('plx_mas');
    const entry: GlieseRow = {
      name,
      comp,
      vMag: row.float('vmag'),
      bMinusV: row.float('bv'),
      spectral: row.text('sp'),
      parallax: plxMas === null ? null : {
        mas: plxMas,
        errMas: row.float('e_plx_mas'),
        // A blank `n_plx` is V/70A stating that its resulting parallax IS the
        // trigonometric one; every code the column carries names a photometric
        // or spectroscopic estimate.
        trigonometric: row.text('n_plx') === null,
      },
      hd: row.int('hd'),
      astrometryB1950: v70aAstrometry(
        row.float('ra_b1950_deg'), row.float('de_b1950_deg'),
        row.float('pm_arcsec_yr'), row.float('pm_pa_deg'),
      ),
      ref: sourceRowRef(from, key),
    };
    if (index.byKey.has(key)) row.fail(`two rows keyed ${key}`);
    index.byKey.set(key, entry);
    parsed.push({ key, row: entry });
    index.rowCount++;
  }

  for (const { row } of parsed) {
    const bare = catalogueKey(row.name, '');
    if (bare === null) continue;
    for (const letter of row.comp.trim()) {
      const alias = `${bare}${letter}`.toUpperCase();
      if (!index.byKey.has(alias)) index.byKey.set(alias, row);
    }
    if (!index.byKey.has(bare)) index.byKey.set(bare, row);
  }

  return index;
}

/** The record's V/70A entry, keyed on its own `gl` cell; the fallback for a
 *  letter V/70A has no row for is /data/gliese/README.md#the-join-key. A V
 *  tier reading it must treat the value as a system blend (`vTierIsSystemBlend`). */
export function lookupGliese(index: GlieseIndex, gl: string | null): GlieseRow | null {
  return lookupByKey(index, normaliseGjKey(gl));
}

/** See /scripts/binaries/astrometry/README.md#the-gliese-route. */
export function lookupGlieseOwnRow(index: GlieseIndex, gl: string | null): GlieseRow | null {
  const key = normaliseGjKey(gl);
  const row = lookupByKey(index, key);
  if (row === null || key === null) return null;
  const letters = /[A-Z]+$/.exec(key)?.[0] ?? '';
  const comp = row.comp.replace(/\s+/g, '').toUpperCase();
  const covers = comp === '' ? letters === '' : letters !== '' && [...letters].every((l) => comp.includes(l));
  return covers ? row : null;
}

function lookupByKey(index: GlieseIndex, key: string | null): GlieseRow | null {
  if (key === null) return null;
  const exact = index.byKey.get(key);
  if (exact !== undefined) return exact;
  const bare = key.replace(/[A-Z]+$/, '');
  return bare === key ? null : index.byKey.get(bare) ?? null;
}
