// Walks the selected steps in order: lock, check, run or skip, stamp. See README.md#the-runner--runts.

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

import { clearStamp, inputHashes, landStamp, stampOf, type FileHashes } from '../util/build-stamp';
import { nodeRuntime } from '../util/heap-budget/heap-budget';
import { HEAP_BUDGET_MIB, HEAP_CAP_NOTE, heapCappedEnv, heapRuntimeVerdict } from '../util/heap-budget/heap-budget-pure';
import { PIPELINE_STEP_ENV, UPDATE_SNAPSHOTS_ENV } from '../util/snapshot-check';
import { stampedInputMap } from '../util/step-input-hashes';
import { rerunCommand } from '../util/step-command-pure';
import { buildFreshness, describeChange, manualDescription, manualFreshness, stampedOutputs, type Change } from './freshness';
import type { LoadedTable } from './step-table/load-table';
import { holdStepLocks, LOCKS_LOST, type HeldLocks } from './locks/locks';
import { pipelineTree, type PipelineTree } from './pipeline-tree';
import { runTs } from './processes';
import { recordStep, type RecordOptions } from './record-step';
import {
  claims, isBuild, isRerunBake, selectSteps,
  type BuildStep, type OutputClaims, type ResolvedStep, type StepGraph,
} from './step-table/step-table-pure';

export type Verdict =
  | { readonly kind: 'fresh' }
  | { readonly kind: 'built' }
  /** A bake run because it was stale; `moved` is its committed outputs that now differ from HEAD. */
  | { readonly kind: 'rebaked'; readonly moved: readonly string[] }
  | { readonly kind: 'owed'; readonly bead: string }
  | { readonly kind: 'stale'; readonly changed: readonly Change[] }
  | { readonly kind: 'failed'; readonly reason: string }
  | { readonly kind: 'skipped'; readonly behind: string };

export interface RunOptions {
  readonly root: string;
  readonly targets: readonly string[];
  readonly force: boolean;
  readonly updateSnapshots: boolean;
  readonly verifyCommitted: boolean;
  /** A TypeScript bake's input files, absolute, from its entry: what its record holds if the runner runs it. */
  readonly deriveInputs: RecordOptions['deriveInputs'];
  readonly log: (line: string) => void;
}


const blocks = (v: Verdict): boolean => v.kind === 'stale' || v.kind === 'failed' || v.kind === 'skipped';

const thrown = (err: unknown): Verdict => ({ kind: 'failed', reason: err instanceof Error ? err.message : String(err) });

function rehashed(inputs: FileHashes, paths: readonly string[] | 'all', tree: PipelineTree): FileHashes {
  const keys = paths === 'all' ? Object.keys(inputs) : paths.map(tree.rel).filter((k) => k in inputs);
  return stampedInputMap(inputs, inputHashes(keys.map(tree.abs), tree.root));
}

class Run {
  private readonly tree: PipelineTree;
  private readonly verdicts = new Map<string, Verdict>();

  constructor(private readonly loaded: LoadedTable, private readonly options: RunOptions) {
    this.tree = pipelineTree(options.root);
  }

  private get graph(): StepGraph { return this.loaded.graph; }

  private forced(name: string): boolean {
    return this.options.force || (this.options.updateSnapshots && this.options.targets.includes(name));
  }

  private blocker(name: string): string | null {
    const upstream = this.graph.edges.filter((e) => e.to === name).map((e) => e.from);
    return upstream.find((u) => { const v = this.verdicts.get(u); return v !== undefined && blocks(v); }) ?? null;
  }

  async walk(): Promise<ReadonlyMap<string, Verdict>> {
    for (const name of selectSteps(this.graph, this.options.targets)) {
      const behind = this.blocker(name);
      const resolved = this.loaded.steps.get(name)!;
      const verdict: Verdict = behind !== null ? { kind: 'skipped', behind } : await this.settle(resolved);
      this.verdicts.set(name, verdict);
      this.options.log(describeVerdict(name, verdict, resolved, this.tree));
    }
    return this.verdicts;
  }

  private async settle(resolved: ResolvedStep): Promise<Verdict> {
    const verdict = await this.visit(resolved);
    return verdict.kind === 'stale' && isRerunBake(resolved.step) && !this.options.verifyCommitted
      ? this.rebake(resolved)
      : verdict;
  }

  /** Takes the bake's own locks, so `visit`'s are released first, and judges it again under them. */
  private async rebake({ step: { name }, outputs }: ResolvedStep): Promise<Verdict> {
    const { root, deriveInputs, log } = this.options;
    try {
      const outcome = await recordStep(this.loaded, { root, step: name, rerun: 'stale', args: [], deriveInputs, log });
      switch (outcome.kind) {
        case 'fresh':
        case 'failed': return outcome;
        case 'recorded': return { kind: 'rebaked', moved: movedCommittedOutputs(this.tree, outputs, 'HEAD') };
        case 'settled':
        case 'partial': throw new Error(`a bake run whole came back ${outcome.kind}`);
      }
    } catch (err) {
      return thrown(err);
    }
  }

  private async visit(resolved: ResolvedStep): Promise<Verdict> {
    const { step } = resolved;
    const held = await holdStepLocks(this.tree.locks, this.loaded, step.name, isBuild(step), this.options.log);
    try {
      const verdict = isBuild(step)
        ? await this.buildVerified(resolved, step, held)
        : manualFreshness(step, resolved.outputs, this.tree, manualDescription(step, this.tree));
      return verdict.kind === 'failed' || await held.stillHeld() ? verdict : LOCKS_LOST;
    } catch (err) {
      return thrown(err);
    } finally {
      await held.release();
    }
  }

  private async buildVerified(resolved: ResolvedStep, step: BuildStep, held: HeldLocks): Promise<Verdict> {
    const verdict = await this.build(resolved, step, held);
    return this.options.verifyCommitted && !blocks(verdict) ? this.verifyCommitted(step.name, resolved.outputs, verdict) : verdict;
  }

  private async build(resolved: ResolvedStep, step: BuildStep, held: HeldLocks): Promise<Verdict> {
    const { tree } = this;
    const stampFile = tree.buildStamp(step.name);
    const judged = buildFreshness(step, resolved, tree);
    if (judged.freshness.kind === 'fresh' && !this.forced(step.name)) return judged.freshness;
    const capped = step.heap === 'ci-budget';
    if (capped) {
      const runtime = heapRuntimeVerdict(nodeRuntime());
      if (runtime.kind === 'other') return { kind: 'failed', reason: runtime.reason };
    }

    clearStamp(stampFile);
    const env: NodeJS.ProcessEnv = { ...process.env, [PIPELINE_STEP_ENV]: step.name };
    if (this.options.updateSnapshots) env[UPDATE_SNAPSHOTS_ENV] = '1';
    else delete env[UPDATE_SNAPSHOTS_ENV];
    const { inputs } = judged;
    const code = await runTs(tree, step.name, tree.abs(step.entry), [], inputs, capped ? heapCappedEnv(env, HEAP_BUDGET_MIB) : env);
    if (code !== 0) return { kind: 'failed', reason: `exited ${code}${capped ? HEAP_CAP_NOTE : ''}` };
    return this.land(held, stampFile, resolved, rehashed(inputs, this.options.updateSnapshots ? 'all' : resolved.outputs.files, tree));
  }

  private verifyCommitted(name: string, outputs: OutputClaims, verdict: Verdict): Verdict {
    const moved = movedCommittedOutputs(this.tree, outputs, 'index');
    return moved.length === 0 ? verdict : {
      kind: 'failed',
      reason: `its committed outputs differ from this build (${moved.join(', ')}): run ${rerunCommand(name)} and commit them`,
    };
  }

  private async land(held: HeldLocks, stampFile: string, resolved: ResolvedStep, inputs: FileHashes): Promise<Verdict> {
    const missing = resolved.outputs.files.filter((p) => !existsSync(p));
    if (missing.length > 0) return { kind: 'failed', reason: `declared outputs not written: ${missing.map(this.tree.rel).join(', ')}` };
    const stamp = stampOf(inputs, stampedOutputs(resolved.outputs), this.tree.root);
    if (!await held.stillHeld()) return LOCKS_LOST;
    landStamp(stampFile, stamp);
    return { kind: 'built' };
  }
}

/** Repo-relative: the declared outputs git tracks whose working copy differs from `against`. */
function movedCommittedOutputs(tree: PipelineTree, outputs: OutputClaims, against: 'index' | 'HEAD'): string[] {
  const paths = [...outputs.files, ...outputs.families.map((f) => f.dir)].map(tree.rel);
  if (paths.length === 0) return [];
  const diff = execFileSync('git', ['diff', '--name-only', '-z', ...(against === 'HEAD' ? ['HEAD'] : []), '--', ...paths], { cwd: tree.root, encoding: 'utf8' });
  return diff.split('\0').filter((p) => p !== '' && claims(outputs, tree.abs(p)));
}


function describeVerdict(name: string, verdict: Verdict, { outputs }: ResolvedStep, tree: PipelineTree): string {
  switch (verdict.kind) {
    case 'fresh': return `· ${name} fresh`;
    case 'built': return `✓ ${name} built`;
    case 'rebaked': return verdict.moved.length === 0
      ? `✓ ${name} re-recorded: ${stampedOutputs(outputs).map(tree.rel).join(', ')} unchanged; commit its record`
      : `✓ ${name} re-recorded: ${verdict.moved.join(', ')} moved; re-pin the tests and figures that read it, and commit it with its record`;
    case 'owed': return `! ${name} owed: built on its last answers, though its request has moved since; re-pull owed in ${verdict.bead}`;
    case 'stale': return `✗ ${name} stale (${verdict.changed.map(describeChange).join(', ')}): run ${rerunCommand(name)}`;
    case 'failed': return `✗ ${name} failed: ${verdict.reason}`;
    case 'skipped': return `– ${name} skipped behind ${verdict.behind}`;
  }
}

function keptLoopLines(graph: StepGraph, tree: PipelineTree): string[] {
  return graph.keptLoops.map((e) => `kept loop: ${e.from} → ${e.to} through ${e.files.map(tree.rel).join(', ')}`);
}

export async function runSteps(loaded: LoadedTable, options: RunOptions): Promise<{ verdicts: ReadonlyMap<string, Verdict>; status: number }> {
  const unknown = options.targets.filter((t) => !loaded.steps.has(t));
  if (unknown.length > 0) throw new Error(`no step named ${unknown.join(', ')}`);
  for (const line of keptLoopLines(loaded.graph, pipelineTree(options.root))) options.log(line);
  const verdicts = await new Run(loaded, options).walk();
  const status = [...verdicts.values()].some((v) => v.kind === 'stale' || v.kind === 'failed') ? 1 : 0;
  return { verdicts, status };
}
