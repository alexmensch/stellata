// A step that writes a committed file reads neither the release version nor the date. See ../scripts/pipeline/README.md#committed-files-depend-only-on-the-tree.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import { loadDeclaredOutputs } from '../scripts/pipeline/step-table/load-table';
import { NON_STEP_WRITERS } from '../scripts/pipeline/step-table/non-step-writers';
import { claims, claimsOf, isBuild, type OutputsRef } from '../scripts/pipeline/step-table/step-table-pure';
import { STEPS } from '../scripts/pipeline/step-table/steps';
import { pipelineTree } from '../scripts/pipeline/pipeline-tree';
import { gitFiles } from '../scripts/util/git-files';
import { entryClosure, packageScripts } from '../scripts/util/import-closure';
import { tsxEntries } from '../scripts/util/import-closure-pure';
import { REPO_ROOT } from '../scripts/util/paths';

type Read = 'release version' | 'date';

const VERSION_READERS = new Set(['releaseAt', 'releaseOn', 'releaseCommitAt']);

const PERF = 'scripts/perf/';

const EXCEPTIONS: readonly { readonly modules: string; readonly reads: readonly Read[]; readonly why: string }[] = [
  { modules: PERF, reads: ['release version', 'date'], why: 'a perf record describes a run made on that version, that day' },
  { modules: 'scripts/sid/registry-io.ts', reads: ['date'], why: 'a SID event states its day, as does the ledger row its mint adds' },
];

function importedVersionReader(node: ts.Node): boolean {
  if (!ts.isImportDeclaration(node) || !ts.isStringLiteral(node.moduleSpecifier)) return false;
  if (!/(^|\/)release-version(\.ts)?$/.test(node.moduleSpecifier.text)) return false;
  const bindings = node.importClause?.namedBindings;
  return bindings !== undefined && (ts.isNamespaceImport(bindings)
    || bindings.elements.some((e) => VERSION_READERS.has((e.propertyName ?? e.name).text)));
}

const isDate = (node: ts.Node): boolean => ts.isIdentifier(node) && node.text === 'Date';

const readsClock = (node: ts.Node): boolean => (ts.isNewExpression(node) && isDate(node.expression) && !node.arguments?.length)
  || (ts.isCallExpression(node) && isDate(node.expression))
  || (ts.isPropertyAccessExpression(node) && isDate(node.expression) && node.name.text === 'now');

/** What the text reads that its tree does not hold. */
function readsOf(text: string): Read[] {
  const reads = new Set<Read>();
  const visit = (node: ts.Node): void => {
    if (importedVersionReader(node)) reads.add('release version');
    if (readsClock(node)) reads.add('date');
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile('module.ts', text, ts.ScriptTarget.Latest, false));
  return [...reads].sort();
}

const moduleReads = new Map<string, readonly Read[]>();
function readsOfModule(module: string): readonly Read[] {
  let reads = moduleReads.get(module);
  if (reads === undefined) {
    reads = /\.m?ts$/.test(module) ? readsOf(readFileSync(resolve(REPO_ROOT, module), 'utf8')) : [];
    moduleReads.set(module, reads);
  }
  return reads;
}

interface Found {
  readonly module: string;
  readonly read: Read;
}

const foundIn = async (entries: readonly string[]): Promise<Found[]> => [...await entryClosure(entries)].sort()
  .flatMap((module) => readsOfModule(module).map((read) => ({ module, read })));

const covers = (e: (typeof EXCEPTIONS)[number], { module, read }: Found): boolean =>
  (e.modules.endsWith('/') ? module.startsWith(e.modules) : module === e.modules) && e.reads.includes(read);

const TREE = pipelineTree(REPO_ROOT);
const TRACKED = gitFiles(REPO_ROOT).map(TREE.abs);

async function writesCommitted(ref: OutputsRef): Promise<boolean> {
  const outputs = claimsOf(await loadDeclaredOutputs(ref, TREE));
  return TRACKED.some((path) => claims(outputs, path));
}

const scripts = packageScripts();
const CANDIDATES: readonly { readonly name: string; readonly entries: readonly string[]; readonly outputs: readonly OutputsRef[] }[] = [
  ...STEPS.steps.filter(isBuild).map((s) => ({ name: s.name, entries: [s.entry], outputs: [s.outputs] })),
  ...Object.entries(NON_STEP_WRITERS).flatMap(([name, w]) => ('outputs' in w ? [{ name, entries: tsxEntries(scripts, name), outputs: w.outputs }] : [])),
];

const WRITERS: readonly (readonly [string, readonly string[]])[] = [
  ...(await Promise.all(CANDIDATES.map(async (c) => ((await Promise.all(c.outputs.map(writesCommitted))).some(Boolean)
    ? [[c.name, c.entries] as const] : [])))).flat(),
  ...Object.keys(scripts).map((name) => [name, tsxEntries(scripts, name)] as const)
    .filter(([, entries]) => entries.some((entry) => entry.startsWith(PERF))),
];

describe('a step that writes a committed file', () => {
  it('is found among the build steps, the hand-run writers and the perf instruments', () => {
    expect(WRITERS.map(([name]) => name)).toEqual(expect.arrayContaining(['lineage:codes', 'build:catalog', 'build:local-group', 'perf', 'perf:pin']));
  });

  it.each(WRITERS)('%s reads neither the release version nor the date', async (_name, entries) => {
    const offenders = (await foundIn(entries)).filter((found) => !EXCEPTIONS.some((e) => covers(e, found)));
    expect(offenders.map(({ module, read }) => `${module} reads the ${read}`)).toEqual([]);
  }, 60_000);

  it('uses every exception it names', async () => {
    const found = (await Promise.all(WRITERS.map(([, entries]) => foundIn(entries)))).flat();
    const unused = EXCEPTIONS.flatMap((e) => e.reads.filter((read) => !found.some((f) => f.read === read && covers(e, f)))
      .map((read) => `${e.modules}: ${read}`));
    expect(unused).toEqual([]);
  }, 60_000);
});

describe('readsOf', () => {
  it('sees each way to read the version or the clock', () => {
    expect(readsOf("import { releaseAt } from '../../util/release-version';\nconst v = releaseAt();")).toEqual(['release version']);
    expect(readsOf("import { releaseOn as r } from '../util/release-version.ts';")).toEqual(['release version']);
    expect(readsOf("import * as v from './release-version';")).toEqual(['release version']);
    for (const text of ['new Date()', 'new Date', 'Date()', 'Date.now()', 'const now = Date.now;']) expect(readsOf(text), text).toEqual(['date']);
  });

  it('passes the version grammar, a stated date, an elapsed time and a comment', () => {
    for (const text of [
      "import { parseVersion } from './release-version';", 'new Date(ms)', "new Date('2026-12-29')", 'Date.UTC(2026, 0, 1)',
      'performance.now()', '// new Date()',
    ]) expect(readsOf(text), text).toEqual([]);
  });
});
