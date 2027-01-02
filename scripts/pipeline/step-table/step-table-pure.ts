// The step table's types, its load-time rules and the order derived from it. See README.md.

import { stepFileName } from '../../util/stamp-path-pure';
import { isFamilyMember, isMemberName, type DeclaredOutputs, type OutputFamily } from '../../util/emit-artifacts';
import { compareCodeUnits } from '../../../src/astro-core/order-pure';

/** A `declareOutputs` constant, named by module and export so the module can be
 *  checked side-effect-free before it is imported. */
export interface OutputsRef {
  readonly module: string;
  readonly name: string;
}

interface StepBase {
  readonly name: string;
  readonly entry: string;
}

export interface BuildStep extends StepBase {
  readonly kind: 'build';
  readonly language: 'ts';
  readonly outputs: OutputsRef;
  readonly heap?: 'ci-budget';
}

export type RerunAfter = readonly [string, ...string[]];

/** A pull always describes itself; a bake does only when it reads a file
 *  through a projection of it (`--describe` prints the projection). */
export type ManualKind =
  | {
    readonly kind: 'pull';
    /** Every data file its record may hold as an input. See README.md#a-pulls-inputs-are-declared. */
    readonly inputs: readonly string[];
    /** Its readers take a key it never asked as no answer, never as the service's silence, or a build check fails on one. See ../README.md#an-owed-re-pull. */
    readonly owable?: true;
  }
  | { readonly kind: 'bake'; readonly describes: false }
  | {
    readonly kind: 'bake';
    readonly describes: true;
    /** Set when the runner may run the stale bake itself: the files its `--describe` names in `requestFrom`, which order it even when its record cannot be read. See ../README.md#step-kinds. */
    readonly rerunAfter?: RerunAfter;
  };

export type PythonManualStep = StepBase & ManualKind & {
  readonly language: 'python';
  readonly outputs: readonly string[];
  readonly families?: readonly OutputFamily[];
};

export type TsManualStep = StepBase & ManualKind & {
  readonly language: 'ts';
  readonly outputs: OutputsRef;
};

/** Named for its `package.json` script, which runs it through `record.ts`. */
export type ManualStep = PythonManualStep | TsManualStep;

export const describesItself = (step: ManualStep): boolean => step.kind === 'pull' || step.describes;

export type PullStep = Extract<ManualStep, { readonly kind: 'pull' }>;

export type StepEntry = BuildStep | ManualStep;

export interface StepTable {
  readonly steps: readonly StepEntry[];
  readonly registryFiles: readonly string[];
}

export interface OutputClaims {
  readonly files: readonly string[];
  readonly families: readonly OutputFamily[];
}

/** A step with every path absolute: its declared outputs and the files it is
 *  known to read (a build's derived inputs, a manual step's recorded ones). */
export interface ResolvedStep {
  readonly step: StepEntry;
  readonly outputs: OutputClaims;
  readonly reads: readonly string[];
}

/** `to` reads `files`, which `from` declares. */
export interface Edge {
  readonly from: string;
  readonly to: string;
  readonly files: readonly string[];
}

export interface StepGraph {
  /** Step names in run order. */
  readonly order: readonly string[];
  readonly edges: readonly Edge[];
  /** Back edges that would close a loop, each from the output of a step the runner never runs. */
  readonly keptLoops: readonly Edge[];
  readonly registryEdges: readonly Edge[];
}

export type Derived =
  | { readonly kind: 'ordered'; readonly graph: StepGraph }
  | { readonly kind: 'rejected'; readonly problems: readonly string[] };

export const isBuild = (step: StepEntry): step is BuildStep => step.kind === 'build';

/** The files a bake the runner may run follows; null for every other step. */
export const rerunAfter = (step: StepEntry): readonly string[] | null => (step.kind === 'bake' && step.describes ? step.rerunAfter ?? null : null);

export const isRerunBake = (step: StepEntry): boolean => rerunAfter(step) !== null;

/** A step the runner runs when it is stale, rather than stopping on it. */
export const runnerRuns = (step: StepEntry): boolean => isBuild(step) || isRerunBake(step);

export const claimsOf = (declared: DeclaredOutputs): OutputClaims => ({
  files: Object.values<string>(declared.files),
  families: declared.families,
});

export function claims(outputs: OutputClaims, path: string): boolean {
  return outputs.files.includes(path)
    || outputs.families.some((f) => isFamilyMember(f, path));
}

function familiesOverlap(f: OutputFamily, g: OutputFamily): boolean {
  if (f.dir !== g.dir) return false;
  if (!(f.member instanceof RegExp)) return f.member.some((name) => isMemberName(g, name));
  if (!(g.member instanceof RegExp)) return g.member.some((name) => isMemberName(f, name));
  return true;
}

export function outputConflicts(steps: readonly ResolvedStep[]): string[] {
  const problems: string[] = [];
  for (const [i, a] of steps.entries()) {
    for (const b of steps.slice(i + 1)) {
      const shared = [
        ...a.outputs.files.filter((p) => claims(b.outputs, p)),
        ...b.outputs.files.filter((p) => !a.outputs.files.includes(p) && claims(a.outputs, p)),
        ...a.outputs.families.filter((f) => b.outputs.families.some((g) => familiesOverlap(f, g))).map((f) => `${f.dir}/*`),
      ];
      for (const path of shared) {
        problems.push(`${path} is declared by both ${a.step.name} and ${b.step.name}`);
      }
    }
  }
  return problems;
}

function readEdges(steps: readonly ResolvedStep[]): Edge[] {
  const edges: Edge[] = [];
  for (const reader of steps) {
    for (const writer of steps) {
      if (writer === reader) continue;
      const files = reader.reads.filter((p) => claims(writer.outputs, p));
      if (files.length > 0) edges.push({ from: writer.step.name, to: reader.step.name, files });
    }
  }
  return edges;
}

export function reaches(edges: readonly Edge[], from: string, to: string): boolean {
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length > 0) {
    const at = stack.pop()!;
    if (at === to) return true;
    if (seen.has(at)) continue;
    seen.add(at);
    for (const e of edges) if (e.from === at) stack.push(e.to);
  }
  return false;
}

function findCycle(names: readonly string[], edges: readonly Edge[]): string[] | null {
  const state = new Map<string, 'open' | 'done'>();
  const path: string[] = [];
  const visit = (at: string): string[] | null => {
    if (state.get(at) === 'done') return null;
    if (state.get(at) === 'open') return [...path.slice(path.indexOf(at)), at];
    state.set(at, 'open');
    path.push(at);
    for (const e of edges) {
      if (e.from !== at) continue;
      const cycle = visit(e.to);
      if (cycle) return cycle;
    }
    path.pop();
    state.set(at, 'done');
    return null;
  };
  for (const name of names) {
    const cycle = visit(name);
    if (cycle) return cycle;
  }
  return null;
}

/** Kahn's sort, ties broken by table order. */
function topological(names: readonly string[], edges: readonly Edge[]): string[] {
  const indegree = new Map(names.map((n) => [n, 0]));
  for (const e of edges) indegree.set(e.to, indegree.get(e.to)! + 1);
  const order: string[] = [];
  const ready = names.filter((n) => indegree.get(n) === 0);
  while (ready.length > 0) {
    ready.sort((a, b) => names.indexOf(a) - names.indexOf(b));
    const at = ready.shift()!;
    order.push(at);
    for (const e of edges) {
      if (e.from !== at) continue;
      indegree.set(e.to, indegree.get(e.to)! - 1);
      if (indegree.get(e.to) === 0) ready.push(e.to);
    }
  }
  return order;
}

export function deriveGraph(steps: readonly ResolvedStep[], registryFiles: readonly string[]): Derived {
  const names = steps.map((s) => s.step.name);
  const kindOf = new Map(steps.map((s) => [s.step.name, s.step.kind]));
  const files = names.map(stepFileName);
  const duplicates = names.filter((_, i) => files.indexOf(files[i]) !== i);
  const all = readEdges(steps);
  const problems = [
    ...duplicates.map((n) => `${n} shares its stamp and lock file ${stepFileName(n)} with an earlier step`),
    ...outputConflicts(steps),
  ];

  const registry = new Set(registryFiles);
  const isRegistryEdge = (e: Edge): boolean => kindOf.get(e.from) === 'build' && kindOf.get(e.to) === 'build'
    && e.files.every((f) => registry.has(f));
  const registryEdges = all.filter(isRegistryEdge);
  const remaining = all.filter((e) => !isRegistryEdge(e));
  const run = new Set(steps.filter((s) => runnerRuns(s.step)).map((s) => s.step.name));
  const fromManual = (e: Edge): boolean => !run.has(e.from);

  const edges = remaining.filter((e) => !fromManual(e));
  const cycle = findCycle(names, edges);
  if (cycle) problems.push(`the steps the runner runs form a cycle: ${cycle.join(' → ')}`);
  if (problems.length > 0) return { kind: 'rejected', problems };

  const keptLoops: Edge[] = [];
  const manualEdges = remaining.filter(fromManual)
    .sort((a, b) => compareCodeUnits(a.from, b.from) || compareCodeUnits(a.to, b.to));
  for (const e of manualEdges) {
    if (reaches(edges, e.to, e.from)) keptLoops.push(e);
    else edges.push(e);
  }
  return { kind: 'ordered', graph: { order: topological(names, edges), edges, keptLoops, registryEdges } };
}

/** The target naming every step the runner runs. */
export const ALL_RUN_STEPS = 'data';

export function expandTargets(steps: readonly StepEntry[], targets: readonly string[]): string[] {
  return [...new Set(targets.flatMap((t) => (t === ALL_RUN_STEPS ? steps.filter(runnerRuns).map((s) => s.name) : [t])))];
}

export function selectSteps(graph: StepGraph, targets: readonly string[]): string[] {
  const upstream = [...graph.edges, ...graph.keptLoops];
  const selected = new Set<string>();
  const stack = [...targets];
  while (stack.length > 0) {
    const at = stack.pop()!;
    if (selected.has(at)) continue;
    selected.add(at);
    for (const e of upstream) if (e.to === at) stack.push(e.from);
  }
  return graph.order.filter((n) => selected.has(n));
}

export function writersOf(graph: StepGraph, name: string): string[] {
  return [...new Set([...graph.edges, ...graph.registryEdges].filter((e) => e.to === name).map((e) => e.from))];
}
