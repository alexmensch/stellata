// Runs one manual step by hand and writes its committed record. See README.md#recording-a-manual-step--recordts.

import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';

import { ANSWERED_BY_ENV, readAnsweredBy, reuseEnv, type Reuse } from '../util/answered-by';
import {
  fileHashes, ignoredPaths, inputHashes, listingHashes, recordedInputs, type FileHashes, type RecordedReads,
} from '../util/build-stamp';
import { CODE_FILE } from '../util/import-closure-pure';
import {
  describeChange, manualDescription, manualFreshness, mayOwe, pullQueryHash, readManualRecord, requestHash, reusableServices, stampedOutputs, writeManualRecord,
  type Description, type ManualRecord,
} from './freshness';
import type { Rerun } from './record-args-pure';
import type { LoadedTable } from './step-table/load-table';
import { holdStepLocks, LOCKS_LOST, type HeldLocks } from './locks/locks';
import { pipelineTree, type PipelineTree } from './pipeline-tree';
import { runRecorded, runTs, type RecordedRun, type RunRecord } from './processes';
import {
  claims, isBuild,
  type ManualStep, type ResolvedStep,
} from './step-table/step-table-pure';

export interface RecordOptions {
  readonly root: string;
  readonly step: string;
  readonly rerun: Rerun;
  readonly args: readonly string[];
  readonly deriveInputs: (entry: string) => Promise<readonly string[]>;
  readonly log: (line: string) => void;
}

export type RecordOutcome =
  | { readonly kind: 'fresh' }
  | { readonly kind: 'settled' }
  /** `moved`: the declared outputs, repo-relative, the run changed on disk. */
  | { readonly kind: 'recorded'; readonly record: ManualRecord; readonly moved: readonly string[] }
  | { readonly kind: 'partial' }
  | { readonly kind: 'failed'; readonly reason: string };


function inputFilter(resolved: Pick<ResolvedStep, 'step' | 'outputs'>, described: Description | null, skip: ReadonlySet<string>, tree: PipelineTree) {
  const projected = new Set((described?.requestFrom ?? []).map(tree.abs));
  return (path: string): boolean => !claims(resolved.outputs, path) && !projected.has(path) && !skip.has(path)
    && !(resolved.step.kind === 'pull' && CODE_FILE.test(path));
}

interface Reads {
  readonly inputs: FileHashes;
  readonly recorded?: RecordedReads;
  readonly services: readonly string[];
}

function pick<V>(byPath: Readonly<Record<string, V>>, keep: (path: string) => boolean): Record<string, V> {
  return Object.fromEntries(Object.entries(byPath).filter(([p]) => keep(p)));
}

function recordedReads(run: RunRecord, keep: (path: string) => boolean, tree: PipelineTree): Reads {
  const listings = pick(run.listings, keep);
  const probes = pick(run.probes, keep);
  const any = Object.keys(listings).length + Object.keys(probes).length > 0;
  return {
    inputs: recordedInputs(tree.rekey(pick(run.reads, keep)), tree.root),
    recorded: any ? { listings: tree.rekey(listingHashes(listings, tree.root)), probes: tree.rekey(probes) } : undefined,
    services: run.services,
  };
}

function manualRecord(step: ManualStep, described: Description | null, reads: Reads, outputs: FileHashes): ManualRecord {
  const projected = {
    stamp: { inputs: reads.inputs, outputs },
    recorded: reads.recorded,
    request: described?.request ? requestHash(described.request) : undefined,
    requestFrom: described?.requestFrom ?? [],
  };
  if (step.kind === 'bake') return { kind: 'bake', ...projected };
  if (described?.kind !== 'pull') throw new Error(`${step.name} is a pull, so it must describe itself`);
  return { kind: 'pull', query: pullQueryHash(described), answeredBy: reads.services, release: described.release, ...projected };
}

/** The files a TypeScript step's record holds as its inputs, absolute: derived, so known without running it. */
export async function derivedInputs(
  resolved: Pick<ResolvedStep, 'step' | 'outputs'>, described: Description | null, deriveInputs: RecordOptions['deriveInputs'], tree: PipelineTree,
): Promise<string[]> {
  const derived = await deriveInputs(tree.abs(resolved.step.entry));
  return derived.filter(inputFilter(resolved, described, ignoredPaths(derived, tree.root), tree));
}

/** What a Python step's record holds of a finished run, or why it may hold nothing. */
export function pythonReads(
  resolved: Pick<ResolvedStep, 'step' | 'outputs'>, described: Description | null, recorded: RecordedRun, tree: PipelineTree,
): Reads | string {
  if (recorded.kind === 'exited') return `exited ${recorded.code}`;
  const { run } = recorded;
  const touched = [...Object.keys(run.reads), ...Object.keys(run.probes), ...run.writes];
  const scratch = ignoredPaths(touched, tree.root);
  const undeclared = run.writes.filter((p) => !scratch.has(p) && !claims(resolved.outputs, p));
  if (undeclared.length > 0) return undeclared.map((p) => `${resolved.step.name} wrote ${p}, which it does not declare`).join('; ');
  return recordedReads(run, inputFilter(resolved, described, scratch, tree), tree);
}

async function runAndRead(
  resolved: ResolvedStep & { readonly step: ManualStep }, described: Description | null, reuse: Reuse | null, options: RecordOptions, tree: PipelineTree,
): Promise<Reads | string> {
  const { step } = resolved;
  const entry = tree.abs(step.entry);
  if (step.language === 'ts') {
    const inputs = inputHashes(await derivedInputs(resolved, described, options.deriveInputs, tree), tree.root);
    const answeredBy = tree.answeredBy(step.name);
    mkdirSync(dirname(answeredBy), { recursive: true });
    rmSync(answeredBy, { force: true });
    try {
      const code = await runTs(tree, step.name, entry, options.args, inputs, { ...process.env, ...reuseEnv(reuse), [ANSWERED_BY_ENV]: answeredBy });
      return code === 0 ? { inputs, services: readAnsweredBy(answeredBy) } : `exited ${code}`;
    } finally {
      rmSync(answeredBy, { force: true });
    }
  }
  return pythonReads(resolved, described, await runRecorded(tree, step.name, entry, options.args, process.env), tree);
}

const movedBetween = (before: FileHashes, after: FileHashes): string[] =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((p) => before[p] !== after[p]).sort();

interface HeldStep {
  readonly resolved: ResolvedStep & { readonly step: ManualStep };
  readonly tree: PipelineTree;
  /** Described under the locks: the answer before them only names the files to lock. */
  readonly described: Description | null;
  readonly stillHeld: HeldLocks['stillHeld'];
  /** Writes the step's record, unless the locks died with their holder. */
  readonly land: (record: ManualRecord) => Promise<{ readonly kind: 'landed' } | { readonly kind: 'failed'; readonly reason: string }>;
}

/** Runs `body` on a manual step, described and held under its locks. */
async function withHeldStep<T>(
  loaded: LoadedTable, { root, step: name, log }: Pick<RecordOptions, 'root' | 'step' | 'log'>, body: (held: HeldStep) => T | Promise<T>,
): Promise<T> {
  const resolved = loaded.steps.get(name);
  if (!resolved) throw new Error(`no step named ${name}`);
  const { step } = resolved;
  if (isBuild(step)) throw new Error(`${step.name} is a build step: run it with run.ts`);
  const tree = pipelineTree(root);
  const projects = (manualDescription(step, tree)?.requestFrom ?? []).map(tree.abs);
  const held = await holdStepLocks(tree.locks, loaded, step.name, true, log, projects);
  try {
    return await body({
      resolved: { ...resolved, step },
      tree,
      described: manualDescription(step, tree),
      stillHeld: held.stillHeld,
      land: async (record) => {
        if (!await held.stillHeld()) return LOCKS_LOST;
        writeManualRecord(tree.manualStamp(step.name), record);
        return { kind: 'landed' };
      },
    });
  } finally {
    await held.release();
  }
}

export type OweOutcome =
  | { readonly kind: 'owed' }
  | { readonly kind: 'refused'; readonly reason: string };

/** Marks a pull's record as owing a re-pull for the request it would send now. Runs no step. */
export async function owePull(loaded: LoadedTable, options: Pick<RecordOptions, 'root' | 'step' | 'log'> & { readonly bead: string }): Promise<OweOutcome> {
  return withHeldStep(loaded, options, async ({ resolved: { step, outputs }, tree, described: now, land }): Promise<OweOutcome> => {
    if (!mayOwe(step) || now?.request === undefined) return { kind: 'refused', reason: 'the step table does not mark it owable' };
    const read = readManualRecord(step, tree.manualStamp(step.name));
    if (read.kind !== 'read' || read.record.kind !== 'pull') return { kind: 'refused', reason: 'it has no readable record of a pull' };
    const { owed } = read.record;
    if (owed !== undefined && owed.bead !== options.bead) return { kind: 'refused', reason: `${owed.bead} already owes its re-pull: use that bead` };
    const freshness = manualFreshness(step, outputs, tree, now);
    const changed = freshness.kind === 'stale' ? freshness.changed : [];
    const beyond = changed.filter((c) => c.kind !== 'request');
    if (beyond.length > 0) return { kind: 'refused', reason: `its record is stale beyond its request: ${beyond.map(describeChange).join(', ')}` };
    if (freshness.kind === 'fresh') return { kind: 'refused', reason: 'it is fresh, so nothing is owed' };
    const landed = await land({ ...read.record, owed: { request: requestHash(now.request), bead: options.bead } });
    return landed.kind === 'failed' ? { kind: 'refused', reason: landed.reason } : { kind: 'owed' };
  });
}

export async function recordStep(loaded: LoadedTable, options: RecordOptions): Promise<RecordOutcome> {
  return withHeldStep(loaded, options, async ({ resolved, tree, described, stillHeld, land }): Promise<RecordOutcome> => {
    const { step } = resolved;
    const partial = options.args.length > 0;
    if (!partial && options.rerun === 'stale') {
      const freshness = manualFreshness(step, resolved.outputs, tree, described);
      if (freshness.kind === 'fresh') return await stillHeld() ? { kind: 'fresh' } : LOCKS_LOST;
      const settled = freshness.kind === 'stale' && freshness.changed.every((c) => c.kind === 'not-owed')
        ? readManualRecord(step, tree.manualStamp(step.name)) : null;
      if (settled?.kind === 'read' && settled.record.kind === 'pull') {
        const { owed: _, ...pulled } = settled.record;
        const landed = await land(pulled);
        return landed.kind === 'failed' ? landed : { kind: 'settled' };
      }
    }
    if (options.rerun === 'empty' && !(described?.kind === 'pull' && described.incremental)) {
      return { kind: 'failed', reason: 'it keeps no list of the ids that had no row, so --reask-empty has none to ask again' };
    }
    const services = options.rerun === 'all' ? null : reusableServices(step, resolved.outputs, tree, described);
    if (services === null && options.rerun === 'empty') return { kind: 'failed', reason: 'its last run left nothing it may keep: re-run it whole with --force' };
    const reuse = services && { services, reaskEmpty: options.rerun === 'empty' };
    const before = fileHashes(stampedOutputs(resolved.outputs), tree.root);
    const reads = await runAndRead(resolved, described, reuse, options, tree);
    if (typeof reads === 'string') return { kind: 'failed', reason: reads };
    if (partial) return { kind: 'partial' };
    const files = stampedOutputs(resolved.outputs);
    const missing = files.filter((p) => !existsSync(p));
    if (missing.length > 0) return { kind: 'failed', reason: `declared outputs not written: ${missing.map(tree.rel).join(', ')}` };
    const after = fileHashes(files, tree.root);
    const record = manualRecord(step, described, reads, after);
    const landed = await land(record);
    return landed.kind === 'failed' ? landed : { kind: 'recorded', record, moved: movedBetween(before, after) };
  });
}
