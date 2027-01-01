// The committed baseline against git's release tags, and the SID keys that left the manifest since it. See README.md#the-gate.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

import { CATALOG_PARTITION, DATA_FILES } from '../../../../src/catalog-format/pipeline-outputs/data-files';
import { retiredSids } from '../../../sid/events-pure';
import { EVENTS } from '../../../sid/events-tsv';
import { LEDGERS } from '../../../sid/ledger-tsv';
import { SAMEAS_OVERRIDES } from '../../../sid/sameas-source';
import { headCommit, mergeBaseWithMain } from '../../../util/git-provenance';
import { lfsPointerOid } from '../../../util/input-hashes-at';
import { REPO_ROOT } from '../../../util/paths';
import { artifactRows, isReadable, readArtifact } from '../../../util/sources/source';
import { manifestDesignations, MEMBERSHIP_MANIFEST } from '../membership-manifest-tsv';
import { designationsOf } from './release-changes-pure';
import { baselineProblems, type ReleaseHead } from './release-head-pure';
import { RELEASE_MANIFEST } from './release-manifest-source';
import { RELEASE_REKEYS } from './release-rekeys-tsv';
import { manifestOfRelease, newestReleaseManifest } from './release-manifests';

/** An LFS file's object id, whether or not its content is pulled. */
function oidOnDisk(file: string): string {
  const bytes = readFileSync(resolve(REPO_ROOT, file));
  return lfsPointerOid(bytes) ?? createHash('sha256').update(bytes).digest('hex');
}

function oidAtRelease(release: string): string | null {
  try {
    return manifestOfRelease(release).sha256;
  } catch {
    return null;
  }
}

describe('the release baseline', () => {
  it('is the newest release\'s own manifest', ({ skip }) => {
    const base = mergeBaseWithMain();
    if (base === null) {
      skip('no merge-base with origin/main (shallow clone, or origin/main not fetched)');
      return;
    }
    const head = JSON.parse(readFileSync(resolve(REPO_ROOT, DATA_FILES.releaseManifestHead), 'utf8')) as ReleaseHead;
    expect(baselineProblems({
      head,
      tagged: oidAtRelease(head.release),
      copy: oidOnDisk(RELEASE_MANIFEST.file),
      manifest: oidOnDisk(MEMBERSHIP_MANIFEST.file),
      newest: base === headCommit() ? null : newestReleaseManifest(),
    })).toEqual([]);
  });
});

const readable = [RELEASE_MANIFEST, MEMBERSHIP_MANIFEST, RELEASE_REKEYS, LEDGERS[CATALOG_PARTITION]].every(isReadable);

const CLASSICAL = /^(hip|hd|hr):/;

describe.skipIf(!readable)('the designations a record has lost since the last release', () => {
  /** Ledger keys no record answers to any more, and ones another record now ships. */
  let orphaned: string[];
  let reOwned: string[];
  let retired: Set<string>;
  /** HIP, HD and HR numbers a record shipped and none does now, ledger key or not. */
  let unshipped: string[];

  beforeAll(() => {
    const ledger = readArtifact(LEDGERS[CATALOG_PARTITION]);
    const out = retiredSids(readArtifact(EVENTS[CATALOG_PARTITION]));
    retired = new Set(ledger.filter((r) => out.has(r.sid)).map((r) => r.canonicalKey));
    const canonical = new Set(ledger.map((r) => r.canonicalKey));
    const was = new Map<string, string>();
    for (const cells of RELEASE_MANIFEST.read().rows) {
      for (const d of designationsOf(cells)) if (canonical.has(d) || CLASSICAL.test(d)) was.set(d, `${was.get(d) ?? ''} ${cells.origin_key}`);
    }
    const now = new Map<string, string>();
    for (const record of artifactRows(MEMBERSHIP_MANIFEST)) {
      for (const d of manifestDesignations(record)) if (was.has(d)) now.set(d, `${now.get(d) ?? ''} ${record.originKey}`);
    }
    const gone = [...was.keys()].filter((d) => !now.has(d));
    orphaned = gone.filter((d) => canonical.has(d));
    unshipped = gone.filter((d) => CLASSICAL.test(d));
    const rekeyed = new Map(readArtifact(RELEASE_REKEYS).map((r) => [r.was, r.now]));
    const nowKeys = (held: string) => held.split(' ').map((key) => rekeyed.get(key) ?? key).sort().join(' ');
    reOwned = [...was].filter(([d, held]) => canonical.has(d) && now.has(d) && nowKeys(held) !== now.get(d)!.split(' ').sort().join(' ')).map(([d]) => d);
  }, 180_000);

  it('resolves each orphaned one by a stored same-as edge or a retirement', () => {
    const bridged = new Set(SAMEAS_OVERRIDES.read().flatMap((e) => [e.a, e.b]));
    expect(orphaned.filter((d) => !bridged.has(d) && !retired.has(d))).toEqual([]);
  });

  // Each resolves nowhere since: ../../classic-ids/label-merge/README.md#what-a-freed-number-costs.
  it('pins the HIP, HD and HR numbers no record ships any more', () => {
    expect(unshipped.sort()).toEqual([]);
  });

  // Bridging a key another record ships would declare two stars one object.
  it('bridges none that moved to another record, and pins which moved', () => {
    const bridged = new Set(SAMEAS_OVERRIDES.read().flatMap((e) => [e.a, e.b]));
    expect(reOwned.filter((d) => bridged.has(d))).toEqual([]);
    expect(reOwned.sort()).toEqual([]);
  });
});
