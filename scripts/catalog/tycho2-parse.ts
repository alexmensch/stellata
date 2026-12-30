// Parser and per-record lookup for data/tycho2/{tycho2_main,tycho2_suppl1}.tsv
// — the first-order tier under HIP2 in the direction, PM and V cascades (/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers).
// See data/tycho2/README.md.

import { HIPPARCOS_EPOCH_JYEAR } from '../../src/astro-core/astronomy-constants';
import type { SkyPosition } from '../../src/astro-core/equatorial-basis';
import type { Declared } from '../util/sources/source';
import { sourceRowRef, type RowKeyed, type OneRowRef } from '../util/sources/row-ref-pure';
import { readTable } from '../util/tsv/table-pure';

/** `pflag='P'` on the main table: the mean solution is an unresolved double's
 *  photocentre rather than one star's place. */
const MAIN_PFLAG_PHOTOCENTRE = 'P';

const MAIN_COLUMNS = [
    'tyc1', 'tyc2', 'tyc3', 'pflag',
    'ra_mdeg', 'de_mdeg', 'pm_ra', 'pm_de', 'e_pm_ra', 'e_pm_de',
    'ra_icrs', 'de_icrs', 'ep_ra_icrs_since_1990', 'ep_de_icrs_since_1990',
    'bt_mag', 'vt_mag', 'hip',
  ] as const;

/** The main table states each observed epoch as years after this. */
const OBSERVED_EPOCH_ORIGIN = 1990;

const SUPPL1_COLUMNS = [
    'tyc1', 'tyc2', 'tyc3',
    'ra_icrs', 'de_icrs', 'pm_ra', 'pm_de', 'e_pm_ra', 'e_pm_de', 'bt_mag', 'vt_mag', 'hip',
  ] as const;

/** The supplement's observed epoch; a main row carries its own
 *  (/data/tycho2/README.md#which-position-to-propagate-from). */
export const TYCHO2_ICRS_EPOCH = HIPPARCOS_EPOCH_JYEAR;

/** The observed cell, each coordinate at the epoch it was measured at. */
export interface ObservedPosition extends SkyPosition {
  raEpoch: number;
  decEpoch: number;
}

/** One Tycho-2 entry. Which position stands for the star is `tycho2Position`'s
 *  choice (measured-position/source-positions-pure.ts). `pmRaMasyr` is μ_α*,
 *  cos δ already applied; never divide by cos δ again. */
export interface Tycho2Row {
  /** The mean solution's position, stated at J2000; null on every supplement row and main's `pflag='X'` set. */
  mean: SkyPosition | null;
  pmRaMasyr: number | null;
  pmDecMasyr: number | null;
  pmRaErrorMasyr: number | null;
  pmDecErrorMasyr: number | null;
  btMag: number | null;
  vtMag: number | null;
  /** True where this row's position and photometry describe the blended
   *  photocentre of a double Tycho-2 did not resolve, not one star. Both
   *  cascades reading the row need it: the direction tier counts it, and a V
   *  from it is a system blend. */
  isPhotocentre: boolean;
  observed: ObservedPosition;
  ref: OneRowRef<string>;
  /** The HIP number Tycho-2 itself names for this entry, its own cross-index
   *  to I/239 rather than a walk's verdict. */
  hip: number | null;
}

export function tycho2Key(tyc1: string, tyc2: string, tyc3: string): string {
  return `${tyc1.trim()}-${tyc2.trim()}-${tyc3.trim()}`;
}

function placeOf(raDeg: number | null, decDeg: number | null): SkyPosition | null {
  return raDeg === null || decDeg === null ? null : { raDeg, decDeg };
}

/** Index both Tycho-2 tables on the full `TYC1-TYC2-TYC3` identifier. The main
 *  table wins where both carry one — /data/tycho2/README.md#the-two-tables-overlap-on-254-tycs.
 * */
export function parseTycho2Tsvs(
  main: { text: string; from: Declared },
  suppl1: { text: string; from: Declared },
  source: RowKeyed<string>,
): Map<string, Tycho2Row> {
  const out = new Map<string, Tycho2Row>();

  for (const row of readTable({ ...main.from, columns: MAIN_COLUMNS }, main.text)) {
    const observed = placeOf(row.float('ra_icrs'), row.float('de_icrs'))
      ?? row.fail('no observed position');
    const raSince = row.float('ep_ra_icrs_since_1990') ?? row.fail('no observed RA epoch');
    const decSince = row.float('ep_de_icrs_since_1990') ?? row.fail('no observed Dec epoch');
    const key = tycho2Key(row.raw('tyc1'), row.raw('tyc2'), row.raw('tyc3'));
    out.set(key, {
      mean: placeOf(row.float('ra_mdeg'), row.float('de_mdeg')),
      observed: {
        ...observed,
        raEpoch: OBSERVED_EPOCH_ORIGIN + raSince, decEpoch: OBSERVED_EPOCH_ORIGIN + decSince,
      },
      pmRaMasyr: row.float('pm_ra'),
      pmDecMasyr: row.float('pm_de'),
      pmRaErrorMasyr: row.float('e_pm_ra'),
      pmDecErrorMasyr: row.float('e_pm_de'),
      btMag: row.float('bt_mag'),
      vtMag: row.float('vt_mag'),
      isPhotocentre: row.text('pflag') === MAIN_PFLAG_PHOTOCENTRE,
      hip: row.int('hip'),
      ref: sourceRowRef(source, key),
    });
  }

  // Supplement 1 carries Tycho-1 and Hipparcos stars at an observed position
  // only, and states no photocentre flag.
  for (const row of readTable({ ...suppl1.from, columns: SUPPL1_COLUMNS }, suppl1.text)) {
    const key = tycho2Key(row.raw('tyc1'), row.raw('tyc2'), row.raw('tyc3'));
    if (out.has(key)) continue;
    const observed = placeOf(row.float('ra_icrs'), row.float('de_icrs'))
      ?? row.fail('no observed position');
    out.set(key, {
      mean: null,
      observed: {
        ...observed,
        raEpoch: TYCHO2_ICRS_EPOCH, decEpoch: TYCHO2_ICRS_EPOCH,
      },
      pmRaMasyr: row.float('pm_ra'),
      pmDecMasyr: row.float('pm_de'),
      pmRaErrorMasyr: row.float('e_pm_ra'),
      pmDecErrorMasyr: row.float('e_pm_de'),
      btMag: row.float('bt_mag'),
      vtMag: row.float('vt_mag'),
      isPhotocentre: false,
      hip: row.int('hip'),
      ref: sourceRowRef(source, key),
    });
  }

  return out;
}
