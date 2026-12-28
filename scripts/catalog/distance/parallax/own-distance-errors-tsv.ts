// build/own-distance-errors.tsv: every shipped record's own parallax-derived distance error, by SID. See README.md#a-records-own-parallax.

import { defineArtifact } from '../../../util/tsv/artifact-pure';
import { BUILD_FILES } from '../../../../src/catalog-format/pipeline-outputs/build-files';

const NO_PARALLAX = 'none';

/** `sigmaPc` null: the record has no parallax of its own. */
export interface OwnDistanceError {
  readonly sid: number;
  readonly sigmaPc: number | null;
}

export const OWN_DISTANCE_ERRORS = defineArtifact({
  file: BUILD_FILES.ownDistanceErrors,
  columns: ['sid', 'sigma_pc'] as const,
  hint: 'Re-run `pnpm run build:catalog`.',
  order: 'by-line',
  decode: (row): OwnDistanceError => ({
    sid: row.requiredId('sid'),
    sigmaPc: row.raw('sigma_pc') === NO_PARALLAX ? null : row.requiredFloat('sigma_pc'),
  }),
  encode: (r: OwnDistanceError) => ({ sid: String(r.sid), sigma_pc: r.sigmaPc === null ? NO_PARALLAX : String(r.sigmaPc) }),
});

/** The file's rows: `errors` in record order beside the SIDs allocated to the same records. */
export function ownDistanceErrorRows(sids: readonly number[], errors: readonly (number | null)[]): OwnDistanceError[] {
  if (sids.length !== errors.length) throw new Error(`own distance errors: ${errors.length} for ${sids.length} records`);
  return sids.map((sid, i) => ({ sid, sigmaPc: errors[i] }));
}
