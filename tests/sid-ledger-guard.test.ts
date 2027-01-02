// Append-only CI guard for the SID registry (/docs/sid.md#45-ci-guard):
// structural validity of every partition, head-snapshot integrity, and the
// frozen-prefix check against the git merge-base. There is deliberately
// no UPDATE_* escape hatch — a prefix rewrite requires editing this test
// in the same PR with explicit user sign-off.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { REASON_CODES } from '../scripts/catalog/lineage/reason-codes/reason-codes-tsv';
import { fileAtMergeBase } from '../scripts/util/git-provenance';
import { REPO_ROOT } from '../scripts/util/paths';
import { artifactText, isReadable, readArtifact } from '../scripts/util/sources/source';
import { retiredSids, sidSuccessorPairs } from '../scripts/sid/events-pure';
import { EVENTS, eventsFile } from '../scripts/sid/events-tsv';
import { LEDGERS, ledgerFile } from '../scripts/sid/ledger-tsv';
import { SHELL_OBJECTS, SOL_OBJECTS } from '../scripts/sid/object-mints-source';
import { registryAppendOnly, validateRegistry } from '../scripts/sid/registry-pure';
import { SAMEAS_BRIDGES } from '../scripts/sid/sameas-bridges-source';
import { SAMEAS_OVERRIDES } from '../scripts/sid/sameas-source';
import { computeLedgerHead, type LedgerHead } from '../scripts/sid/sid-pure';
import {
  registryPaths, CATALOG_PARTITION, REGISTRY_PARTITIONS, type RegistryPartition,
} from '../src/catalog-format/pipeline-outputs/data-files';

const available = isReadable(LEDGERS[CATALOG_PARTITION]);

function baseHead(partition: RegistryPartition): LedgerHead | null {
  const base = fileAtMergeBase(registryPaths(partition).head);
  return base.kind === 'present' ? JSON.parse(base.text) as LedgerHead : null;
}

describe.skipIf(!available)('sid ledger guard', () => {
  const files = () => REGISTRY_PARTITIONS.map((partition) => ({
    partition,
    ledger: ledgerFile(partition, artifactText(LEDGERS[partition])),
    events: eventsFile(partition, artifactText(EVENTS[partition])),
  }));
  const allEvents = () => files().flatMap((f) => f.events.rows);

  it('every partition is structurally valid, and together they are one dense SID sequence', () => {
    const codes = new Set(readArtifact(REASON_CODES).map((e) => e.code));
    const parts = files().map((f) => ({ partition: f.partition, ledger: f.ledger.rows, events: f.events.rows }));
    expect(validateRegistry(parts, (code) => codes.has(code))).toEqual([]);
  });

  it('every event code declares the effect its event has', () => {
    const effect = new Map(readArtifact(REASON_CODES).map((e) => [e.code, e.effect]));
    const want = { mint: 'none', reinstate: 'none', retire: 'retire', merge: 'merge' } as const;
    const wrong = allEvents().filter((e) => effect.get(e.code) !== want[e.event]);
    expect(wrong.map((e) => `${e.event} of sid ${e.sid}: ${e.code}`)).toEqual([]);
  });

  it('retired state carries over from the migrated retirement files, plus the pair rule\'s 48 merges, the identity witness\'s 18, the position moves\' 27, HD 83232\'s 1, the position witness\'s 84, the manifest-bound Stage 2\'s 805 (464 merges, 394 retirements, 53 reinstated), the disposed pair moves\' 3 merges, the HIP-only dispositions\' 3 merges and 2 reinstated, the Hipparcos-placed HIPs\' 1 reinstated, the star-to-letter assignment\'s 307 (302 merges, 45 retirements, 40 reinstated), the HIP2-first pair rule and measured-star gate\'s 61 merges and 2 reinstated, the refused-parallax deferrals\' 2 merges, the shared source orders\' 29 retirements and 12 reinstated, the mass-ratio order\'s 7 reinstated, the AT-HYG types\' 29 retirements, the unlit companions\' 10 reinstated, the ranked witnesses\' 195 retirements, 1 merge and 11 reinstated, the system distances\' 8 retirements, 3 merges and 55 reinstated, drawing the catalogue at them 1 retirement, the copied-id companions\' 6 reinstated, the position-placed HIPs\' 75 merges and 14 reinstated, the carried positions\' 3 merges, the measured-place rule\'s 5 retirements, the measured HD corrections\' 3 merges, the companion odds\' 55 retirements, 29 merges and 4 reinstated, the twice-entered companions\' 6 merges, the short-written letter\'s 1 merge, the V/70A cohort\'s 4 merges and 1 retirement, one path for every primaries record\'s 18 merges, and the HD SIMBAD names on XZ Her\'s 1 merge', () => {
    const rows = allEvents();
    expect(retiredSids(rows).size).toBe(5535);
    expect(sidSuccessorPairs(rows).length).toBe(4683);
    expect(new Set(rows.filter((e) => e.event === 'reinstate').map((e) => e.sid)).size).toBe(235);
  });

  it('stored same-as edges and the mint lists parse under the designation grammar', () => {
    SAMEAS_OVERRIDES.read();
    SAMEAS_BRIDGES.read();
    SOL_OBJECTS.read();
    SHELL_OBJECTS.read();
  });

  it('each partition head exactly matches a recomputation over its working files', () => {
    for (const p of REGISTRY_PARTITIONS) {
      const head = JSON.parse(readFileSync(resolve(REPO_ROOT, registryPaths(p).head), 'utf-8')) as LedgerHead;
      expect(head, p).toEqual(computeLedgerHead(artifactText(LEDGERS[p]), artifactText(EVENTS[p])));
    }
  });

  it('the frozen prefix is append-only against the merge-base heads', ({ skip }) => {
    const verdict = registryAppendOnly(
      new Map(REGISTRY_PARTITIONS.map((p) => [p, baseHead(p)])),
      files().map((f) => ({ partition: f.partition, ledger: f.ledger.lines, events: f.events.lines })),
    );
    if (verdict.kind === 'unchecked') {
      skip('no merge-base ledger-head.json (first PR, shallow clone, or no origin/main)');
      return;
    }
    expect(verdict.errors).toEqual([]);
  });
});
