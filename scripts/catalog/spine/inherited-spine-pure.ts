// Column layout, codec, and count tally for data/athyg/inherited-spine.tsv.
// The contract is /docs/catalog-driver.md#3-the-inherited-spine; see README.md.

import { SOL_PROPER_NAME } from '../../../src/catalog-format/record/catalog-pure';
import { starDesignations } from '../../sid/sid-pure';
import { idCell } from '../../util/tsv/table-pure';

export const SPINE_COLUMNS = [
  'tyc', 'hip', 'hd', 'hr', 'gl', 'flam', 'bayer', 'proper', 'gaia_source_id',
  'ra', 'dec', 'dist', 'mag', 'ci', 'spect', 'rv', 'pm_ra', 'pm_dec',
  'pos_src', 'dist_src', 'mag_src', 'rv_src', 'pm_src', 'spect_src',
] as const;
export type SpineColumn = (typeof SPINE_COLUMNS)[number];

/** One emitted row: every cell already in its on-disk string form. */
export type SpineRow = Record<SpineColumn, string>;

export interface SpineIds {
  readonly hip: number | null;
  readonly hd: number | null;
  readonly hr: number | null;
}

/** INHERITED_SPINE's decode has already refused a malformed id cell. */
export function spineIds(row: SpineRow): SpineIds {
  return { hip: idCell(row.hip), hd: idCell(row.hd), hr: idCell(row.hr) };
}

export function isSolRow(row: Pick<SpineRow, 'proper'>): boolean {
  return row.proper === SOL_PROPER_NAME;
}

/** The `starDesignations` set a spine row stands in for — the membership term's
 *  half of SID resolution once AT-HYG leaves the build's input set. `synth:`
 *  is absent by construction: promoted companions are not spine rows. */
export function spineDesignations(row: SpineRow): string[] {
  return starDesignations({
    isSol: isSolRow(row),
    ...spineIds(row),
    // The spine states one value per identifier; the alias lists are the
    // overlay's addition, and the review queue is what accounts for them.
    hdAlt: [], hrAlt: [],
    gl: row.gl === '' ? null : row.gl,
    gaiaSourceId: row.gaia_source_id === '' ? null : row.gaia_source_id,
    syntheticId: null,
  });
}

/** Each Tycho-2 entry a row sits on, to that row's index. */
export function rowIndexByTyc(rows: readonly SpineRow[]): Map<string, number> {
  const byTyc = new Map<string, number>();
  rows.forEach((r, i) => { if (r.tyc !== '') byTyc.set(r.tyc, i); });
  return byTyc;
}

export interface SpineCounts {
  rows: number;
  /** Rows carrying a value, per column — the fill rate a frozen artifact is
   *  pinned on, since it has no regeneration to diff against. */
  nonEmpty: Record<SpineColumn, number>;
}

export function spineCounts(rows: readonly SpineRow[]): SpineCounts {
  const nonEmpty = {} as Record<SpineColumn, number>;
  for (const column of SPINE_COLUMNS) nonEmpty[column] = 0;
  for (const row of rows) {
    for (const column of SPINE_COLUMNS) {
      if (row[column] !== '') nonEmpty[column]++;
    }
  }
  return { rows: rows.length, nonEmpty };
}
