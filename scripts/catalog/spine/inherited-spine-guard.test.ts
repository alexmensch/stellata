// Guard over the committed data/athyg/inherited-spine.tsv. The spine is
// frozen, so nothing regenerates it in CI — these assertions are what keeps
// the artifact honest instead. See README.md#why-a-guard-not-a-rebuild.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

import { compareCountSnapshot } from '../../util/counts/compare-counts-pure';
import { GAIA_ASTROMETRY } from '../sources/gaia-astrometry-source';
import { MAGNITUDE_PULL } from '../membership/magnitude-term/magnitude-pull-source';
import { SIMBAD_VALUES } from '../simbad/simbad-values-source';
import { ASTROMETRY_REQUEST } from '../../refresh/gaia-request/astrometry-request-source';
import { REPO_ROOT, isLfsPointer } from '../../util/paths';
import { isReadable, openDeclared, type Declared } from '../../util/sources/source';
import { readTable } from '../../util/tsv/table-pure';
import {
  SPINE_COLUMNS,
  spineCounts,
  spineDesignations,
  type SpineCounts,
  type SpineRow,
} from './inherited-spine-pure';
import { INHERITED_SPINE } from './inherited-spine-tsv';
import { STALE_GAIA_SOURCE_IDS } from './stale-gaia-source-ids-source';

const SPINE_PATH = resolve(REPO_ROOT, INHERITED_SPINE.file);
const EXPECTED_PATH = resolve(REPO_ROOT, 'scripts/catalog/spine/inherited-spine-expected.json');

function* keyColumn(declared: Declared, column: string): Generator<string> {
  for (const row of readTable({ ...declared, columns: [column] }, openDeclared(declared).text())) {
    yield row.raw(column);
  }
}

/** The frozen artifact's byte identity, pinned in test source rather than in
 *  the count snapshot: `UPDATE_SNAPSHOTS=1` rewrites that snapshot, so a
 *  regeneration would otherwise refresh its own guard. Changing these two
 *  literals is the deliberate act that unfreezes the spine. */
const FROZEN_BYTES = 42_426_957;
const FROZEN_SHA256 = '1036074d24d902ebedc0ff40fc3302821988b9be079adc3f60cfc1a8d8cc1a1a';

const bytes = existsSync(SPINE_PATH) ? readFileSync(SPINE_PATH) : null;
const text = bytes?.toString('utf-8') ?? null;
// The spine rides LFS: a checkout without LFS smudging (the bare CI `test`
// job) sees a pointer stub. This runs for real in the build-catalog job
// (lfs: true) and in any local clone.
const available = text !== null && !isLfsPointer(text);

describe.skipIf(!available)('committed inherited spine', () => {
  // Parsed in beforeAll, not in the describe body: a skipped suite still runs
  // its body to collect tests, so parsing there would hit the pointer stub the
  // skip exists to avoid — and it keeps the 40 MB parse to once per run.
  let rows: SpineRow[];
  beforeAll(() => { rows = INHERITED_SPINE.parse(text!); });

  it('is byte-for-byte the frozen artifact', () => {
    expect(bytes!.byteLength).toBe(FROZEN_BYTES);
    expect(createHash('sha256').update(bytes!).digest('hex')).toBe(FROZEN_SHA256);
  });

  it('matches the pinned row + per-column counts', () => {
    const expected = JSON.parse(readFileSync(EXPECTED_PATH, 'utf-8')) as SpineCounts;
    const { drifted, report } = compareCountSnapshot(expected, spineCounts(rows));
    expect(drifted, report).toBe(false);
  });

  it('gives every row a designation, so no row is keyless for SID resolution', () => {
    const keyless = rows.filter((r) => spineDesignations(r).length === 0);
    expect(keyless).toEqual([]);
  });

  it('holds exactly one Sol record', () => {
    expect(rows.filter((r) => spineDesignations(r).includes('sol:sun'))).toHaveLength(1);
  });

  it('carries no duplicate Gaia source_id', () => {
    const seen = new Set<string>();
    const duplicates: string[] = [];
    for (const r of rows) {
      const id = r.gaia_source_id;
      if (id === '') continue;
      if (seen.has(id)) duplicates.push(id);
      seen.add(id);
    }
    expect(duplicates).toEqual([]);
  });

  it('keeps every cell free of TSV delimiters', () => {
    const offenders = rows.flatMap((r, i) => SPINE_COLUMNS
      .filter((c) => /[\t\r]/.test(r[c]))
      .map((c) => `row ${i} ${c}`));
    expect(offenders).toEqual([]);
  });
});

// Why both 5p pulls: README.md#six-source_ids-dr3-does-not-publish.
const staleInputs: readonly Declared[] = [
  INHERITED_SPINE, GAIA_ASTROMETRY, ASTROMETRY_REQUEST, MAGNITUDE_PULL, SIMBAD_VALUES,
];

describe.skipIf(!staleInputs.every(isReadable))(
  'spine source_ids Gaia DR3 publishes no row for',
  () => {
    let queue: Record<string, string>[];
    let published: Set<string>;
    let reachedOids: Set<string>;

    beforeAll(() => {
      queue = STALE_GAIA_SOURCE_IDS.read();
      published = new Set([
        ...keyColumn(GAIA_ASTROMETRY, 'source_id'),
        ...keyColumn(MAGNITUDE_PULL, 'source_id'),
      ]);
      reachedOids = new Set(keyColumn(SIMBAD_VALUES, 'simbad_oid'));
    });

    it('enumerates every spine source_id with no row in either 5p pull, but those neither was asked for', () => {
      const asked = new Set(ASTROMETRY_REQUEST.read());
      const queued = new Set(queue.map((r) => r.gaia_source_id));
      const unpublished = INHERITED_SPINE.parse(text!)
        .map((r) => r.gaia_source_id)
        .filter((id) => id !== '' && !published.has(id));
      expect(new Set(unpublished.filter((id) => queued.has(id)))).toEqual(queued);
      expect(unpublished.filter((id) => !queued.has(id) && asked.has(BigInt(id)))).toEqual([]);
    });

    it('reaches every one of them through a widened SIMBAD namespace', () => {
      const unreached = queue.filter((r) => !reachedOids.has(r.simbad_oid));
      expect(unreached).toEqual([]);
    });

    // A successor id that were also a spine cell would put two records on one
    // SIMBAD row, which the values parser rejects as a duplicate key rather
    // than arbitrating. Kept as a stated invariant, not an observation.
    it('names no successor id the spine already carries', () => {
      const spineIds = new Set(INHERITED_SPINE.parse(text!).map((r) => r.gaia_source_id));
      const collisions = queue
        .map((r) => r.simbad_dr3_source_id)
        .filter((id) => id !== '' && spineIds.has(id));
      expect(collisions).toEqual([]);
    });
  },
);
