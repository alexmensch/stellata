// The committed baseline against git's release tags, and the SID keys that left the manifest since it. See README.md#the-gate.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

import { CATALOG_PARTITION, DATA_FILES } from '../../../../src/catalog-format/pipeline-outputs/data-files';
import { retiredSids } from '../../../sid/events-pure';
import { EVENTS } from '../../../sid/events-tsv';
import { LEDGERS } from '../../../sid/ledger-tsv';
import { SAMEAS_OVERRIDES } from '../../../sid/sameas-source';
import { sameAsClasses, type SameasEdge } from '../../../sid/sid-pure';
import { mergeBaseWithMain } from '../../../util/git-provenance';
import { lfsOidOf } from '../../../util/input-hashes-at';
import { pushTo } from '../../../util/map-buckets-pure';
import { REPO_ROOT } from '../../../util/paths';
import { artifactRows, isReadable, readArtifact } from '../../../util/sources/source';
import { recordIdentifiersOf, recordKey } from '../../lineage/identity/identity-pure';
import { ADDITIONS_LEDGER } from '../additions-ledger-tsv';
import { COMPONENT_REASON_PREFIX } from '../ledger-rows-pure';
import { ORIGIN_KEYS } from '../origin-keys';
import { manifestDesignations, MEMBERSHIP_MANIFEST } from '../membership-manifest-tsv';
import type { ReleaseChange, ReleaseChangeKind } from './release-changes-pure';
import { RELEASE_CHANGE_LIST } from './release-changes-tsv';
import { baselineProblems, parseHead } from './release-head-pure';
import { RELEASE_MANIFEST } from './release-manifest-source';
import { manifestAt, manifestOfRelease, newestReleaseManifest } from './release-manifests';

/** The designations a row's five identifier cells state, and the one it is about. */
function designationsNamed(c: ReleaseChange): string[] {
  const { hip, hd, gl, gaiaSourceId } = recordIdentifiersOf(c);
  const stated = manifestDesignations({ hip, hd, hdAlt: [], hr: null, hrAlt: [], gl, gaiaSourceId, term: 'primaries' });
  return c.change === 'designation-gone' ? [...stated, c.cell] : stated;
}

const oidOnDisk = (file: string): string => lfsOidOf(readFileSync(resolve(REPO_ROOT, file)));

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
    const head = parseHead(readFileSync(resolve(REPO_ROOT, DATA_FILES.releaseManifestHead), 'utf8'));
    expect(baselineProblems({
      head,
      tagged: oidAtRelease(head.release),
      copy: oidOnDisk(RELEASE_MANIFEST.file),
      manifest: oidOnDisk(MEMBERSHIP_MANIFEST.file),
      manifestAtBase: manifestAt(base).sha256,
      newest: newestReleaseManifest(),
    })).toEqual([]);
  });
});

const readable = [MEMBERSHIP_MANIFEST, LEDGERS[CATALOG_PARTITION], ADDITIONS_LEDGER].every(isReadable);

describe.skipIf(!readable)('the designations and records that left since the last release', () => {
  let changes: ReleaseChange[];
  /** The ledger keys whose SID is in service. */
  let inService: Set<string>;
  let retired: Set<string>;
  let shipped: Set<string>;
  let bridges: readonly SameasEdge[];

  beforeAll(() => {
    changes = readArtifact(RELEASE_CHANGE_LIST);
    const ledger = readArtifact(LEDGERS[CATALOG_PARTITION]);
    const out = retiredSids(readArtifact(EVENTS[CATALOG_PARTITION]));
    inService = new Set(ledger.filter((r) => !out.has(r.sid)).map((r) => r.canonicalKey));
    retired = new Set(ledger.filter((r) => out.has(r.sid)).map((r) => r.canonicalKey));
    bridges = SAMEAS_OVERRIDES.read();
    const asked = new Set([...changes.flatMap(designationsNamed), ...bridges.flatMap((e) => [e.a, e.b])]);
    shipped = new Set();
    for (const record of artifactRows(MEMBERSHIP_MANIFEST)) {
      for (const d of manifestDesignations(record)) if (asked.has(d)) shipped.add(d);
    }
  }, 180_000);

  const named = (kind: ReleaseChangeKind) => changes.filter((c) => c.change === kind);

  it('leaves no SID in service on designations no record ships', () => {
    const { classes } = sameAsClasses([], bridges);
    const byClass = new Map<string, string[]>();
    for (const d of new Set(bridges.flatMap((e) => [e.a, e.b]))) pushTo(byClass, classes.find(d), d);
    const orphaned = named('designation-gone').map((c) => c.cell).filter((d) => {
      const sameStar = classes.has(d) ? byClass.get(classes.find(d))! : [d];
      return sameStar.some((m) => inService.has(m)) && !sameStar.some((m) => shipped.has(m));
    });
    expect(orphaned).toEqual([]);
  });

  // Bridging a key another record ships would declare two stars one object.
  it('bridges no SID key that moved to another record', () => {
    const bridged = new Set(bridges.flatMap((e) => [e.a, e.b]));
    expect(named('designation-moved').map((c) => c.cell).filter((d) => inService.has(d) && bridged.has(d))).toEqual([]);
  });

  // A magnitude-term record's one reason is the floor: ../magnitude-term/README.md#the-column-is-the-ledger.
  it('gives every dropped primaries record a survivor, a retirement or a component row', () => {
    const components = new Set(readArtifact(ADDITIONS_LEDGER).filter((l) => l.reason.startsWith(COMPONENT_REASON_PREFIX)).map(recordKey));
    const unexplained = named('dropped').filter((c) => c.origin_key !== ORIGIN_KEYS.gaia(c.gaia_source_id)
      && !designationsNamed(c).some((d) => shipped.has(d) || retired.has(d)) && !components.has(recordKey(recordIdentifiersOf(c))));
    expect(unexplained).toEqual([]);
  });
});
