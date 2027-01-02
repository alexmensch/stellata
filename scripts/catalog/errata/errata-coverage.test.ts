// Every hand-kept or corrections-type table under data/ feeds the register or is exempt with a reason. See README.md#the-feeds.

import { relative, resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

import { walkFiles } from '../../../tests/walk-files';
import { loadedRepoTable } from '../../pipeline/step-table/repo-table';
import { REPO_ROOT } from '../../util/paths';
import { readArtifact } from '../../util/sources/source';
import { describeCommittedRoundTrip } from '../../util/tsv/committed-round-trip';
import { ERRATA_REGISTER } from './errata-tsv';
import { OBSERVED_ERRATA } from './observed-source';
import { FEEDS } from './read-register';
import { ERRATA_VERDICTS } from './verdicts-source';

const DATA_DIR = resolve(REPO_ROOT, ERRATA_REGISTER.file, '../..');
const underData = (file: string): string => relative(DATA_DIR, resolve(REPO_ROOT, file));

/** A step's output that refuses or overrules something a catalogue prints, by its name. */
const CORRECTIONS_TYPE = /(correction|override|disposition|reject|refusal|exclusion|drop|review)[^/]*$/;

const EXEMPT: Readonly<Record<string, readonly string[]>> = {
  'generated: bindings our magnitude gate refuses, which mostly test our own matching': ['classic-ids/rejected_bindings.tsv'],
  'generated queues, ruled on in the *-review-dispositions.tsv files': ['membership/binding-review.tsv', 'membership/pair-review.tsv'],
  'verdicts on two of our own join routes, none of them an identity event': ['classic-ids/hd_hip_route_disagreements_review.tsv'],
  "the last release's own manifest, kept to compare with": ['membership/release-manifest.tsv'],
  'labels and names we stopped showing, not cells a catalogue prints wrong': ['naming/bayer_drops.tsv', 'naming/name_drops.tsv'],
  'a published table as its author released it': [
    'distance-validation/vaidman-2025-supergiants.tsv', 'eclipse-canon/lunar-eclipse-canon.tsv', 'eclipse-canon/solar-eclipse-canon.tsv',
    'gcvs/crossid.txt', 'gcvs/gcvs5.txt', 'hipparcos/hip_ccdm.tsv', 'local-group/lvdb-snapshot.csv', 'molecular-clouds/zucker2020-tablea1.tsv',
    'wds/orb6_orbits.txt', 'wds/wds_notes.txt', 'wds/wds_refs.txt', 'wds/wds_summ.txt',
  ],
  'a paper transcribed as printed; its errors are in wagman1987_corrections.tsv': ['flamsteed/wagman1987_counts.tsv', 'flamsteed/wagman1987_stars.tsv'],
  "AT-HYG's cells, frozen; no build takes a value from them": [
    'athyg/athyg_33_classic_ids.csv', 'athyg/inherited-spine.tsv', 'athyg/stale_gaia_source_ids.tsv',
  ],
  'values our tests check the model against': [
    'binaries/spot_check_ground_truth.tsv', 'horizons/earth-orientation-truth.tsv', 'horizons/moon-radec-truth.tsv', 'horizons/moon-vector-truth.tsv',
    'horizons/planet-radec-truth.tsv', 'horizons/planet-vector-truth.tsv', 'horizons/sub-observer-truth.tsv',
  ],
  'our own lists, overruling no catalogue': [
    'gaia/gaia_dr2_neighbourhood_request.tsv', 'local-group/aliases.tsv', 'membership/sibling-rendered.tsv', 'membership/sibling-unrendered.tsv',
    'naming/eponyms.tsv', 'naming/simbad_short_forms.tsv', 'sid/shell-objects.tsv', 'sid/sol-objects.tsv',
  ],
  "the register's own hand-kept tables": [OBSERVED_ERRATA.file, ERRATA_VERDICTS.file].map(underData),
};

/** Reviewed per Gaia release, and the private paper copies. */
const OUTSIDE = ['bridges', 'pdf'];

const named = [...FEEDS.map((f) => underData(f.file)), ...Object.values(EXEMPT).flat()];
const tables = [...walkFiles(DATA_DIR, {
  include: (p) => /\.(tsv|csv|txt)$/.test(p), skipDir: (name) => OUTSIDE.includes(name),
})].map(underData);

describe('errata feeds', () => {
  let isWritten: (file: string) => boolean;

  beforeAll(async () => {
    const outputs = [...(await loadedRepoTable()).steps.values()].map((s) => s.outputs);
    const files = new Set(outputs.flatMap((o) => o.files.map(underData)));
    const folders = outputs.flatMap((o) => o.families.map((f) => `${underData(f.dir)}/`));
    isWritten = (file) => files.has(file) || folders.some((dir) => file.startsWith(dir));
  }, 60_000);

  const uncovered = (files: readonly string[]): string[] => (
    files.filter((f) => (!isWritten(f) || CORRECTIONS_TYPE.test(f)) && !named.includes(f)));

  it('cover every hand-kept and corrections-type table under data/', () => {
    expect(uncovered(tables)).toEqual([]);
  });

  it('miss a planted one, whatever it is called', () => {
    expect(uncovered(['wds/one_star_corrections.tsv', 'binaries/some_list.tsv', underData(ERRATA_REGISTER.file)]))
      .toEqual(['wds/one_star_corrections.tsv', 'binaries/some_list.tsv']);
  });

  it('name only tables on disk, each once', () => {
    expect(named.filter((f) => !tables.includes(f))).toEqual([]);
    expect(new Set(named).size).toBe(named.length);
  });
});

describe('the committed register', () => {
  it('holds 47 Oph as one error IV/27A and SIMBAD carry, and the IAU list does not', () => {
    expect(readArtifact(ERRATA_REGISTER).filter((r) => r.error === '47 Oph').map((r) => r.id))
      .toEqual(['iv27a/HD 157950/Designation', 'simbad/HD 157950/Designation']);
  });
});

describeCommittedRoundTrip(ERRATA_REGISTER);
