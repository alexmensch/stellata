import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { fileHashes, type FileHashes } from '../../util/build-stamp';
import { declareOutputs, emitArtifacts, EmissionRefused } from '../../util/emit-artifacts';
import { inputHashesAt, onDiskHashes } from '../../util/input-hashes-at';
import { headCommit } from '../../util/git-provenance';
import { REPO_ROOT } from '../../util/paths';
import { judgeBaseline, type BaselineContext, type StageProvenance } from './baseline/lineage-header-pure';
import { baselineMembers, readLineage, readStageHeader, stageEmission } from './lineage-io';
import { lineageInvariant, NO_EXCEPTIONS } from './invariants/lineage-invariant-pure';
import { paramsText, stageLineageLine, stageLineageText } from './lineage-row-pure';
import { countedStageLineage, inputsAtFrom, stageLineage, upstreamFilesAt } from './stage-lineage';
import { outcomeCode, stageCodes } from './reason-codes/reason-codes-pure';
import {
  lineageLayout, stageFamilies, stageFile, stageOutputFiles, type LineageLayout, type StageLineageSpec,
} from '../../../src/catalog-format/pipeline-outputs/lineage-files';

const SPEC = { stage: 'demo', files: ['demo', 'identity'] as const };
const CODES = stageCodes('demo', { kept: outcomeCode('2026-01-01', 'kept') });

let dir: string;
let layout: LineageLayout;

const header = (commit: string): StageProvenance => ({
  stage: 'demo', commit, inputs: { 'demo.in': 'h' },
});
const BASE: BaselineContext = {
  base: { kind: 'fixed', commit: 'base', paths: () => [] },
  inputsAt: (_commit, paths) => ({ kind: 'hashed', hashes: Object.fromEntries(paths().map((p) => [p, 'h'])) }),
};

function text(source: string): Uint8Array {
  return stageLineageText(CODES, [stageLineageLine(CODES, {
    stage: 'demo', key: 'i259:2', role: 'outcome', code: 'demo.kept', params: paramsText({ source }), evidence: [],
  })]);
}

function run(source: string, opts: { fail?: boolean; diff?: Uint8Array | null; rotate?: boolean } = {}): void {
  const outputs = declareOutputs(stageOutputFiles(layout, SPEC), stageFamilies(layout, SPEC));
  const { files, members } = stageEmission(
    layout, SPEC, { demo: text(source), identity: text(`id-${source}`) }, header(source), opts.diff ?? null,
    opts.rotate ?? true,
  );
  emitArtifacts({
    outputs, files, members,
    checks: opts.fail ? [{ kind: 'fail', message: 'demo check failed' }] : [],
  });
}

function snapshot(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const sub of ['lineage', 'lineage.previous', 'lineage-diff']) {
    let names: string[] = [];
    try {
      names = readdirSync(join(dir, sub));
    } catch {
      continue;
    }
    for (const name of names) out[`${sub}/${name}`] = readFileSync(join(dir, sub, name)).toString('base64');
  }
  return out;
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lineage-rotation-'));
  layout = lineageLayout(dir);
  for (const d of [layout.current, layout.previous]) {
    mkdirSync(d, { recursive: true });
    writeFileSync(resolve(d, 'placement.tsv.gz'), `other stage, ${d}`);
    writeFileSync(resolve(d, 'placement.header.json'), '{}');
  }
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('stage rotation', () => {
  it('moves the last build into the baseline in the same emission, and nothing else', () => {
    run('one');
    expect(readdirSync(layout.previous).sort()).toEqual(['placement.header.json', 'placement.tsv.gz']);
    const first = readFileSync(stageFile(layout.current, 'demo'));
    run('two', { diff: Buffer.from('change\n') });
    expect(readFileSync(stageFile(layout.previous, 'demo'))).toEqual(first);
    expect(readLineage(stageFile(layout.current, 'demo'))[0].params).toBe('{"source":"two"}');
    expect(readFileSync(resolve(layout.previous, 'demo.header.json'), 'utf8')).toMatch(/"commit": "one"/);
    expect(readFileSync(resolve(layout.diff, 'demo.tsv'), 'utf8')).toBe('change\n');
    for (const d of [layout.current, layout.previous]) {
      expect(readFileSync(resolve(d, 'placement.tsv.gz'), 'utf8')).toBe(`other stage, ${d}`);
    }
  });

  it('keeps a pinned merge-base baseline across branch builds that do not rotate', () => {
    run('base');
    run('branch-1');
    const pinned = readFileSync(stageFile(layout.previous, 'demo'));
    run('branch-2', { rotate: false });
    run('branch-3', { rotate: false });
    expect(readFileSync(stageFile(layout.previous, 'demo'))).toEqual(pinned);
    expect(readFileSync(resolve(layout.previous, 'demo.header.json'), 'utf8')).toMatch(/"commit": "base"/);
    expect(readLineage(stageFile(layout.current, 'demo'))[0].params).toBe('{"source":"branch-3"}');
  });

  it('a header seeded beside another build\'s stage file is refused as a baseline', () => {
    run('one');
    const theirs = readFileSync(stageFile(layout.current, 'demo'));
    run('base');
    expect(judgeBaseline({ kind: 'checkout', header: readStageHeader(layout.current, SPEC) }, BASE, false))
      .toEqual({ kind: 'diff', why: 'matched' });
    writeFileSync(stageFile(layout.current, 'demo'), theirs);
    const verdict = judgeBaseline({ kind: 'checkout', header: readStageHeader(layout.current, SPEC) }, BASE, false);
    expect(verdict.kind === 'refused' && verdict.message)
      .toMatch(/whose demo\.tsv\.gz is not the file its header \(built at base\) recorded/);
  });

  it('a run with no diff deletes the stale one', () => {
    run('one', { diff: Buffer.from('change\n') });
    run('two');
    expect(readdirSync(layout.diff)).toEqual([]);
  });

  it('a failed build leaves the baseline and the current files byte-identical', () => {
    run('one');
    run('two');
    const before = snapshot();
    expect(() => run('three', { fail: true })).toThrow(EmissionRefused);
    expect(snapshot()).toEqual(before);
  });

  it('a broken invariant fails the stage\'s emission, so nothing lands', async () => {
    run('one');
    const before = snapshot();
    const line = stageLineageLine(CODES, {
      stage: 'demo', key: 'i259:9', role: 'outcome', code: 'demo.kept', params: '', evidence: [],
    });
    const emission = stageLineage({
      layout, spec: SPEC, inputs: {}, diffed: 'demo', lines: () => [line],
      render: (sorted) => ({ demo: stageLineageText(CODES, sorted), identity: stageLineageText(CODES, sorted) }),
      joins: () => [],
      budget: { gzipBytes: 1e9, writeMs: 1e9 },
      invariants: [lineageInvariant(CODES, 'kept', 'nothing is kept', NO_EXCEPTIONS)],
      argv: [],
    });
    const failed = emission.checks.filter((c) => c.kind === 'fail');
    expect(failed.map((c) => c.kind === 'fail' && c.message.split('\n')[1])).toEqual(['  i259:9\tdemo.kept\t']);
    const outputs = declareOutputs(stageOutputFiles(layout, SPEC), stageFamilies(layout, SPEC));
    expect(() => emitArtifacts({ outputs, files: emission.files, members: emission.members, checks: emission.checks }))
      .toThrow(EmissionRefused);
    expect(snapshot()).toEqual(before);
  });

  it.each([
    { over: 'neither limit', budget: { gzipBytes: 1e9, writeMs: 1e9 }, kind: 'pass', warns: false },
    { over: 'the write-time limit', budget: { gzipBytes: 1e9, writeMs: 0 }, kind: 'pass', warns: true },
    { over: 'the size limit', budget: { gzipBytes: 0, writeMs: 1e9 }, kind: 'fail', warns: false },
    { over: 'both limits', budget: { gzipBytes: 0, writeMs: 0 }, kind: 'fail', warns: true },
  ])('a stage over $over: $kind, slow-write warning $warns', ({ budget, kind, warns }) => {
    const { checks } = stageLineage({
      layout, spec: SPEC, inputs: {}, diffed: 'demo', lines: () => [],
      render: () => ({ demo: text('one'), identity: text('id-one') }),
      joins: () => [], budget, invariants: [], argv: [],
    });
    expect(checks.map((c) => c.kind)).toEqual([kind]);
    const reported = checks.flatMap((c) => (c.kind === 'refresh' ? [] : [c.report ?? ''])).join('\n').split('\n');
    const warnings = reported.filter((line) => line.startsWith('::warning::demo lineage took '));
    expect(warnings.map((w) => w.includes('over its write-time limit of 0 ms'))).toEqual(warns ? [true] : []);
    const failures = checks.flatMap((c) => (c.kind === 'fail' ? [c.message] : []));
    expect(failures.map((m) => m.endsWith('over its size limit of 0'))).toEqual(kind === 'fail' ? [true] : []);
  });

  it('a counted stage hands back its count block, folded from the lines it wrote', () => {
    const line = stageLineageLine(CODES, {
      stage: 'demo', key: 'i259:9', role: 'outcome', code: 'demo.kept', params: '', evidence: [],
    });
    const emission = countedStageLineage({
      layout, spec: SPEC, inputs: {}, diffed: 'demo', lines: () => [line, line],
      render: (sorted) => ({ demo: stageLineageText(CODES, sorted), identity: stageLineageText(CODES, sorted) }),
      joins: () => [],
      budget: { gzipBytes: 1e9, writeMs: 1e9 },
      invariants: [],
      argv: [],
    }, CODES);
    expect(emission.counts).toEqual({ 'demo.kept': 2 });
    expect(emission.checks.every((c) => c.kind === 'pass')).toBe(true);
  });

  it('a build that never emits moves nothing: reading the rotation writes no file', () => {
    run('one');
    run('two');
    const before = snapshot();
    baselineMembers(layout, SPEC, true);
    baselineMembers(layout, SPEC, false);
    expect(snapshot()).toEqual(before);
  });

  it('a git failure while hashing the merge-base\'s inputs refuses the baseline, once, and fails nothing', () => {
    run('old');
    let calls = 0;
    const failing: BaselineContext = {
      base: BASE.base,
      inputsAt: inputsAtFrom({}, () => {
        calls += 1;
        throw new Error('git exited 128');
      }),
    };
    const source = { kind: 'checkout' as const, header: readStageHeader(layout.current, SPEC) };
    for (let i = 0; i < 2; i++) {
      const verdict = judgeBaseline(source, failing, false);
      expect(verdict.kind === 'refused' && verdict.message).toMatch(/hashing them failed: git exited 128/);
    }
    expect(calls).toBe(1);
  });

  it('a git failure while listing the branch\'s paths refuses the baseline, and fails nothing', () => {
    run('old');
    const failing: BaselineContext = {
      base: { kind: 'fixed', commit: 'base', paths: () => { throw new Error('git diff exited 128'); } },
      inputsAt: inputsAtFrom({}, () => ({})),
    };
    const source = { kind: 'checkout' as const, header: readStageHeader(layout.current, SPEC) };
    const verdict = judgeBaseline(source, failing, false);
    expect(verdict.kind === 'refused' && verdict.message).toMatch(/hashing them failed: git diff exited 128/);
  });

  describe('a git-ignored input another stage wrote', () => {
    const UP = { stage: 'up', files: ['up', 'up.identity'] as const };
    const MID = { stage: 'mid', files: ['mid'] as const };
    const head = headCommit();
    const fromHead = inputHashesAt(head, onDiskHashes(['package.json'], {}));
    const atHead = fromHead.kind === 'hashed' ? fromHead.hashes : {};
    const pathOf = (stem: string) => relative(REPO_ROOT, stageFile(layout.current, stem));
    const emit = <F extends string>(spec: StageLineageSpec<F>, inputs: FileHashes, { rotate = false, says = 'x' } = {}) => {
      const texts = Object.fromEntries(spec.files.map((stem) => [stem, text(`${stem}-${says}`)])) as Record<F, Uint8Array>;
      const { files, members } = stageEmission(layout, spec, texts, { stage: spec.stage, commit: 'any', inputs }, null, rotate);
      emitArtifacts({ outputs: declareOutputs(stageOutputFiles(layout, spec), stageFamilies(layout, spec)), files, members, checks: [] });
    };
    const onDisk = (...stems: string[]) => fileHashes(stems.map((stem) => stageFile(layout.current, stem)));

    // git judges what it ignores, so these files sit in the repo's own build/.
    beforeEach(() => {
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(resolve(REPO_ROOT, 'build'), { recursive: true });
      dir = mkdtempSync(resolve(REPO_ROOT, 'build/lineage-rotation-'));
      layout = lineageLayout(dir);
    });

    const recorded = (hashes: FileHashes) =>
      Object.fromEntries(Object.entries(hashes).map(([path, hash]) => [path, { kind: 'hash', hash }]));

    it('has the hash its writer\'s header recorded, whichever stage that is, when that header\'s inputs are the commit\'s', () => {
      emit(UP, atHead);
      emit(MID, atHead);
      expect(upstreamFilesAt(layout, {})(head, [pathOf('up.identity'), pathOf('mid'), 'package.json']))
        .toEqual(recorded(onDisk('up.identity', 'mid')));
    });

    it('is not recorded when no stage wrote it', () => {
      emit(UP, atHead);
      expect(upstreamFilesAt(layout, {})(head, [pathOf('mid'), 'build/other.json'])).toEqual({});
    });

    it('names its writer and the input that differs when the writer read something else, and so does the refusal', () => {
      emit(UP, { 'package.json': 'not what HEAD holds' });
      const reason = `up has a baseline built at any, whose inputs differ from the merge-base ${head}'s: package.json`;
      expect(upstreamFilesAt(layout, {})(head, [pathOf('up')])).toEqual({ [pathOf('up')]: { kind: 'unknown', reason } });
      expect(inputsAtFrom({}, upstreamFilesAt(layout, {}))(head, () => [pathOf('up')]))
        .toEqual({ kind: 'unknown', reason: `${pathOf('up')}: ${reason}` });
    });

    it('has the pinned baseline\'s hash once its writer was rebuilt from other inputs', () => {
      emit(UP, atHead, { says: 'base' });
      const base = onDisk('up');
      emit(UP, { 'package.json': 'an edit' }, { rotate: true, says: 'branch' });
      expect(onDisk('up')).not.toEqual(base);
      expect(upstreamFilesAt(layout, {})(head, [pathOf('up')])).toEqual(recorded(base));
    });

    it('is followed through a writer that itself read another stage\'s file', () => {
      const midAfter = (inputs: FileHashes) => {
        emit(UP, inputs);
        emit(MID, { ...atHead, ...onDisk('up') });
        return upstreamFilesAt(layout, {})(head, [pathOf('mid')]);
      };
      expect(midAfter(atHead)).toEqual(recorded(onDisk('mid')));
      expect(midAfter({ 'package.json': 'an edit' })[pathOf('mid')].kind).toBe('unknown');
    });
  });
});
