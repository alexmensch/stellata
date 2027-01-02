// One stage's lineage for its emitArtifacts call: render, header, baseline verdict, diff, budget. See README.md#run-to-run-diff.

import { existsSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';

import type { FileHashes } from '../../util/build-stamp';
import type { ArtifactContents, Check } from '../../util/emit-artifacts';
import { headCommit, inHeadHistory, mergeBaseWithMain, onMainBranch } from '../../util/git-provenance';
import { REPO_ROOT } from '../../util/paths';
import { diffLineage, stageDiff, type DiffJoin, type KeyChangeTally } from './lineage-diff-pure';
import { inputHashesAt, onDiskHashes, type HashesAt, type RecordedAt, type RecordedHashes } from '../../util/input-hashes-at';
import {
  ACCEPT_ANY_BASELINE_FLAG, AGAINST_FLAG, acceptedFiles, baseAt, planBaseline, type BaselineContext, type BaselineSource,
  type AcceptedFiles, type InputsAt,
} from './baseline/lineage-header-pure';
import {
  readHeader, readStageHeader, recordedStages, stageEmission, stageProvenance, streamLineage, type RecordedStage,
} from './lineage-io';
import { invariantCheck, invariantViolations, type LineageInvariant } from './invariants/lineage-invariant-pure';
import { phaseClock } from './storage/phase-clock-pure';
import { LINEAGE_LAYOUT } from './storage/lineage-layout-pure';
import { foldStageLines, sortLineageLines, stageLineageText, type LineageLine } from './lineage-row-pure';
import type { StageCodes, StageCounts } from './reason-codes/reason-codes-pure';
import {
  stageFile, type LineageLayout, type StageLineageSpec, type StageOutputKey,
} from '../../../src/catalog-format/pipeline-outputs/lineage-files';

/** The stage's measured cost, pinned so lineage cannot quietly grow. See storage/README.md#format-and-budgets. */
export interface LineageBudget {
  /** Over it, the emission fails. */
  readonly gzipBytes: number;
  /** Over it, the build warns and carries on. */
  readonly writeMs: number;
}

export interface StageLineageRun<F extends string, S extends string> {
  readonly layout: LineageLayout;
  readonly spec: StageLineageSpec<F, S>;
  /** The step's input hashes as the runner handed them (`stepInputHashes`). */
  readonly inputs: FileHashes;
  /** The stage's own file: the one its diff reads. */
  readonly diffed: F;
  /** Each row's `stageLineageLine`, in any order; called once, inside the timed window. */
  readonly lines: () => readonly LineageLine[];
  /** Handed `lines` in lineage order. */
  readonly render: (sorted: readonly LineageLine[]) => Readonly<Record<F, string | Uint8Array>>;
  /** Built only when a diff runs, from the baseline directory it reads. */
  readonly joins: (baselineDir: string) => readonly DiffJoin[];
  readonly budget: LineageBudget;
  /** Checked over `lines`; a violation fails the emission. */
  readonly invariants: readonly LineageInvariant[];
  readonly argv: readonly string[];
}

export interface StageLineageEmission<F extends string, S extends string> {
  readonly files: Record<StageOutputKey<F, S>, ArtifactContents>;
  readonly members: Map<string, ArtifactContents>;
  readonly checks: Check[];
  /** Null when no diff ran. A tally, never the lines: README.md#run-to-run-diff. */
  readonly changes: KeyChangeTally | null;
}

type EmissionFile<T> = T extends { readonly files: Record<infer K extends string, ArtifactContents> } ? K : never;

/** Several stages' emissions as one emitArtifacts part: every stage's files, members and checks. */
export function mergedEmissions<const T extends readonly StageLineageEmission<string, string>[]>(emissions: T): {
  readonly files: Record<EmissionFile<T[number]>, ArtifactContents>;
  readonly members: Map<string, ArtifactContents>;
  readonly checks: Check[];
} {
  return {
    files: Object.assign({}, ...emissions.map((e) => e.files)),
    members: new Map(emissions.flatMap((e) => [...e.members])),
    checks: emissions.flatMap((e) => e.checks),
  };
}

function baselineSource<F extends string, S extends string>(run: StageLineageRun<F, S>): BaselineSource {
  const at = run.argv.indexOf(AGAINST_FLAG);
  if (at >= 0) {
    const dir = run.argv[at + 1];
    if (dir === undefined) throw new Error(`${AGAINST_FLAG} needs a directory`);
    return { kind: 'against', dir };
  }
  if (!existsSync(stageFile(run.layout.current, run.diffed))) return { kind: 'absent' };
  return { kind: 'checkout', header: readStageHeader(run.layout.current, run.spec) };
}

/** Each `(commit, paths)` hashed once; a failure to hash is a refusal, never a failed build. `recorded`: what is recorded of the git-ignored paths at a commit. */
export function inputsAtFrom(
  handed: FileHashes, recorded: (commit: string, paths: readonly string[]) => RecordedHashes,
): InputsAt {
  const memo = new Map<string, HashesAt>();
  return (commit, paths) => {
    let key = commit;
    try {
      const listed = paths();
      key = `${commit}\0${listed.join('\0')}`;
      const held = memo.get(key);
      if (held !== undefined) return held;
      const at = inputHashesAt(commit, onDiskHashes(listed, handed), REPO_ROOT, recorded(commit, listed));
      memo.set(key, at);
      return at;
    } catch (err) {
      const at: HashesAt = { kind: 'unknown', reason: `hashing them failed: ${err instanceof Error ? err.message : String(err)}` };
      memo.set(key, at);
      return at;
    }
  };
}

/** Which of `paths` a lineage stage wrote, each as its headers record it at `commit`. See baseline/README.md#the-verdict--one-map-comparison. */
export function upstreamFilesAt(
  layout: LineageLayout, handed: FileHashes,
): (commit: string, paths: readonly string[]) => RecordedHashes {
  const stages = recordedStages(layout.current);
  const memo = new Map<string, AcceptedFiles>();
  const inputsAt = inputsAtFrom(handed, filesAt);

  function acceptedAt(commit: string, { stage, files, inputs }: RecordedStage): AcceptedFiles {
    const key = `${commit}\0${stage}`;
    const held = memo.get(key);
    if (held !== undefined) return held;
    const headers = [layout.previous, layout.current].map((dir) => readHeader(dir, stage, files));
    const accepted = acceptedFiles(headers, { base: { kind: 'fixed', commit, paths: () => Object.keys(inputs) }, inputsAt });
    memo.set(key, accepted);
    return accepted;
  }

  function filesAt(commit: string, paths: readonly string[]): RecordedHashes {
    const asked = new Set(paths);
    const at: Record<string, RecordedAt> = {};
    for (const stage of stages) {
      for (const name of stage.files) {
        const path = relative(REPO_ROOT, resolve(layout.current, name));
        if (!asked.has(path) || at[path]?.kind === 'hash') continue;
        const accepted = acceptedAt(commit, stage);
        at[path] = accepted.kind === 'accepted'
          ? { kind: 'hash', hash: accepted.files[name] }
          : { kind: 'unknown', reason: `${stage.stage} has ${accepted.reason}` };
      }
    }
    return at;
  }
  return filesAt;
}

/** A step hands every stage one input map, so its stages share one memo. */
const stepInputsAt = new WeakMap<FileHashes, { readonly layout: LineageLayout; readonly inputsAt: InputsAt }>();

function inputsAtFor({ layout, inputs }: { readonly layout: LineageLayout; readonly inputs: FileHashes }): InputsAt {
  const held = stepInputsAt.get(inputs);
  if (held?.layout === layout) return held.inputsAt;
  const inputsAt = inputsAtFrom(inputs, upstreamFilesAt(layout, inputs));
  stepInputsAt.set(inputs, { layout, inputsAt });
  return inputsAt;
}

function baselineContext<F extends string, S extends string>(run: StageLineageRun<F, S>): BaselineContext | null {
  const mergeBase = mergeBaseWithMain();
  if (mergeBase === null) return null;
  return {
    base: baseAt(
      { onMainBranch: onMainBranch(), commit: headCommit() }, mergeBase, inHeadHistory,
      () => Object.keys(run.inputs),
    ),
    inputsAt: inputsAtFor(run),
  };
}

/** A stage whose lines file is named for it, diffed on that file, plus any sibling file its spec declares. */
export type NamedStage<F extends string, S extends F, C extends StageCodes<string, S>> = {
  readonly spec: StageLineageSpec<F, S>;
  readonly codes: C;
  readonly lines: () => readonly LineageLine[];
  readonly budget: LineageBudget;
  readonly invariants: readonly LineageInvariant[];
  readonly inputs: FileHashes;
} & ([Exclude<F, S>] extends [never]
  ? { readonly siblings?: never }
  : { readonly siblings: () => Readonly<Record<Exclude<F, S>, string | Uint8Array>> });

export function namedStageRun<F extends string, S extends F, C extends StageCodes<string, S>>(
  stage: NamedStage<F, S, C>,
): StageLineageRun<F, S> {
  const { spec, codes, siblings } = stage;
  return {
    layout: LINEAGE_LAYOUT,
    spec,
    inputs: stage.inputs,
    diffed: spec.stage,
    lines: stage.lines,
    render: (sorted) => ({ [spec.stage]: stageLineageText(codes, sorted), ...siblings?.() }) as Record<F, string | Uint8Array>,
    joins: () => [],
    budget: stage.budget,
    invariants: stage.invariants,
    argv: process.argv.slice(2),
  };
}

export function stageLineage<F extends string, S extends string>(
  run: StageLineageRun<F, S>,
): StageLineageEmission<F, S> {
  const clock = phaseClock(() => performance.now());
  const { source, plan } = clock.lap('baseline', () => {
    const source = baselineSource(run);
    const previous = readStageHeader(run.layout.previous, run.spec);
    return { source, plan: planBaseline(previous, source, baselineContext(run), run.argv.includes(ACCEPT_ANY_BASELINE_FLAG)) };
  });
  const lines = clock.lap('lines', run.lines);
  const sorted = clock.lap('sort', () => sortLineageLines(lines));
  let changes: KeyChangeTally | null = null;
  let diff: Uint8Array | null = null;
  if (plan.kind === 'diff') {
    const dir = source.kind === 'against' ? source.dir : run.layout[plan.from === 'previous' ? 'previous' : 'current'];
    const file = stageFile(dir, run.diffed);
    ({ text: diff, tally: changes } = clock.lap('diff', () => stageDiff(diffLineage(streamLineage(file), sorted), run.joins(dir))));
  } else if (plan.kind === 'refused') {
    console.log(plan.message);
  } else {
    console.log(`lineage: no ${run.spec.stage} baseline in this checkout, so no diff`);
  }

  const texts = clock.lap('render', () => run.render(sorted));
  const { files, members } = clock.lap('gzip and baseline copy', () => stageEmission(
    run.layout, run.spec, texts, stageProvenance(run.spec, run.inputs), diff, plan.rotate,
  ));
  const invariantChecks = clock.lap('invariants', () => invariantViolations(run.invariants, sorted).map(invariantCheck));
  const writeMs = clock.totalMs();
  const gzipBytes = run.spec.files.reduce(
    (n, f) => n + (files[`lineage:${f}` as StageOutputKey<F, S>] as Uint8Array).byteLength, 0,
  );
  const measured = `${run.spec.stage} lineage: ${gzipBytes} bytes gzipped; header, diff, write and invariants took ${writeMs.toFixed(0)} ms (${clock.report()})`;
  const report = writeMs > run.budget.writeMs
    ? `${measured}\n::warning::${run.spec.stage} lineage took ${writeMs.toFixed(0)} ms, over its write-time limit of ${run.budget.writeMs} ms (${clock.report()})`
    : measured;
  const checks: Check[] = [gzipBytes > run.budget.gzipBytes
    ? { kind: 'fail', report, message: `${run.spec.stage} lineage: ${gzipBytes} bytes gzipped, over its size limit of ${run.budget.gzipBytes}` }
    : { kind: 'pass', report },
    ...invariantChecks];
  return { files, members, checks, changes };
}

/** stageLineage, plus `fold` over the same lines inside the timed window. See README.md#counts-fold-from-lineage. */
export function foldedStageLineage<F extends string, S extends string, T>(
  run: StageLineageRun<F, S>, fold: (lines: readonly LineageLine[]) => T,
): StageLineageEmission<F, S> & { readonly counts: T } {
  let counts: { readonly value: T } | undefined;
  const emission = stageLineage({
    ...run,
    lines: () => {
      const lines = run.lines();
      counts = { value: fold(lines) };
      return lines;
    },
  });
  if (counts === undefined) throw new Error(`lineage: ${run.spec.stage}'s lines were never produced, so nothing was counted`);
  return { ...emission, counts: counts.value };
}

/** foldedStageLineage over the stage's codes: its count block. */
export function countedStageLineage<F extends string, S extends string, B extends string, L extends B>(
  run: StageLineageRun<F, S>, codes: StageCodes<B, S, L>,
): StageLineageEmission<F, S> & { readonly counts: StageCounts<StageCodes<B, S, L>> } {
  return foldedStageLineage(run, (lines) => foldStageLines(codes, lines));
}
