import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { applyTyc2HdCorrections, type Tyc2HdCorrection } from '../../catalog/classic-ids/crossed-hd/crossed-hd-pure';
import { TYC2_HD_CORRECTIONS } from '../../catalog/classic-ids/crossed-hd/tyc2-hd-corrections-source';
import { TYC2_HD } from '../../catalog/classic-ids/tyc2-hd-source';
import { MEMBERSHIP_MANIFEST } from '../../catalog/membership/membership-manifest-tsv';
import { TYCHO2 } from '../../catalog/tycho2-source';
import { manualFreshness, pullQueryHash, requestHash, writeManualRecord, type Description } from '../../pipeline/freshness';
import { pipelineTree } from '../../pipeline/pipeline-tree';
import type { ManualStep } from '../../pipeline/step-table/step-table-pure';
import { declareOutputs } from '../../util/emit-artifacts';
import { REPO_ROOT, lfsContentReadable } from '../../util/paths';
import { describePhasedPull } from '../pull/pull';
import { tycHdPull } from '../simbad-tyc-hd/simbad-tyc-hd-pure';
import { readTycho2Inputs, tycInputs } from './tyc-request';
import { tycho2Pull, type Tycho2Inputs } from './tycho2-pure';

const IV25 = [{ tyc: '1-1-1', hd: 10, nHd: 1, nTyc: 1, statedBy: 'iv25' as const }, { tyc: '1-1-2', hd: 11, nHd: 1, nTyc: 1, statedBy: 'iv25' as const }];
const SWAP: Tyc2HdCorrection[] = [{ tyc: '1-1-1', hd: 11, op: 'exchange', authority: 'simbad', printed: null }, { tyc: '1-1-2', hd: 10, op: 'exchange', authority: 'simbad', printed: null }];
const NEW_ENTRY: Tyc2HdCorrection = { tyc: '2-2-1', hd: 12, op: 'add', authority: 'hd_extension', printed: '1 2 1895.5' };
const inputsUnder = (corrections: readonly Tyc2HdCorrection[]): Tycho2Inputs => tycInputs(
  [{ tyc: '1-1-1' }], applyTyc2HdCorrections(IV25, corrections, TYC2_HD_CORRECTIONS).map((r) => r.tyc), [TYCHO2],
);

const PULLS = {
  'refresh:tycho2': (inputs: Tycho2Inputs) => describePhasedPull(
    tycho2Pull(declareOutputs({ main: 'main.tsv', suppl1: 'suppl1.tsv' }), { ...inputs, hips: new Set() }),
  ),
  'refresh:simbad-tyc-hd': (inputs: Tycho2Inputs) => describePhasedPull(tycHdPull(declareOutputs({ tycHd: 'tyc-hd.tsv' }), inputs)),
};

let root: string;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'tyc-request-')); });
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

describe.each(Object.entries(PULLS))('%s and the Tycho-2 HD corrections', (name, describeUnder) => {
  const step: ManualStep = { name, kind: 'pull', inputs: [], language: 'python', entry: 'x.py', outputs: [] };
  const described = (corrections: readonly Tyc2HdCorrection[]): Description & { kind: 'pull' } => {
    const { requestFrom = [], ...rest } = describeUnder(inputsUnder(corrections));
    return { kind: 'pull', ...rest, requestFrom };
  };
  const verdictAfter = (corrections: readonly Tyc2HdCorrection[]): string => {
    const tree = pipelineTree(root);
    const recorded = described([]);
    mkdirSync(dirname(tree.manualStamp(name)), { recursive: true });
    writeManualRecord(tree.manualStamp(name), {
      kind: 'pull', stamp: { inputs: {}, outputs: {} }, query: pullQueryHash(recorded), answeredBy: [recorded.services[0]], release: recorded.release,
      request: requestHash(recorded.request!), requestFrom: recorded.requestFrom,
    });
    return manualFreshness(step, { files: [], families: [] }, tree, described(corrections)).kind;
  };

  it('names every file IV/25 and Tycho-2 are read through as a request source', () => {
    expect(described([]).requestFrom).toEqual(expect.arrayContaining([TYC2_HD.file, TYC2_HD_CORRECTIONS.file, TYCHO2.file]));
  });

  it('stays fresh when a correction changes only HDs, and goes stale when one adds an entry', () => {
    expect(verdictAfter(SWAP)).toBe('fresh');
    expect(verdictAfter([NEW_ENTRY])).toBe('stale');
  });
});

describe.skipIf(![MEMBERSHIP_MANIFEST.file, TYC2_HD.file].every((file) => lfsContentReadable(resolve(REPO_ROOT, file))))('the Tycho-2 pull over the committed inputs', () => {
  it('asks for the entry IV/25 prints each re-keyed HD on', () => {
    const printedOn = TYC2_HD_CORRECTIONS.read().flatMap((c) => (c.op === 'rekey' ? [c.printedOn] : []));
    const { mentioned } = readTycho2Inputs().request;
    expect(printedOn.length).toBeGreaterThan(0);
    expect(printedOn.filter((tyc) => !mentioned.has(tyc))).toEqual([]);
  });
});
