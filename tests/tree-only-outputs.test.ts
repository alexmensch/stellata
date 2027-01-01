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
import { entryMetafile, packageScripts } from '../scripts/util/import-closure';
import { tsxEntries } from '../scripts/util/import-closure-pure';
import { REPO_ROOT } from '../scripts/util/paths';
import { compareCodeUnits } from '../src/astro-core/order-pure';

type Read = 'release version' | 'date';

const VERSION_MODULE = 'scripts/util/release-version.ts';

/** The clock read that becomes a wait: it hands out a duration, so no date leaves it. */
const WAIT_MODULE = 'scripts/util/retry-after.ts';

const PERF = 'scripts/perf/';

/** `importer` is the module that reads: the one naming the clock, or the one importing the version module. */
const EXCEPTIONS: readonly { readonly importer: string; readonly reads: readonly Read[]; readonly why: string }[] = [
  { importer: PERF, reads: ['release version', 'date'], why: 'a perf record describes a run made on that version, that day' },
  { importer: 'scripts/catalog/membership/release-baseline/release-manifests.ts', reads: ['release version'], why: 'the baseline is a named release\'s manifest, and its head says which' },
  { importer: 'scripts/sid/registry-io.ts', reads: ['date'], why: 'a SID event states its day, as does the ledger row its mint adds' },
  ...['scripts/ephemerides/fetch-planet-elements.ts', 'scripts/probes/fetch-probe-trajectories.ts']
    .map((importer) => ({ importer, reads: ['date'] as const, why: 'a pull records when its outside data was taken' })),
];

const isDate = (node: ts.Node): boolean => (ts.isIdentifier(node) && node.text === 'Date')
  || (ts.isPropertyAccessExpression(node) && node.name.text === 'Date');

const readsClock = (node: ts.Node): boolean => (ts.isNewExpression(node) && isDate(node.expression) && !node.arguments?.length)
  || (ts.isCallExpression(node) && isDate(node.expression))
  || (ts.isPropertyAccessExpression(node) && isDate(node.expression) && node.name.text === 'now')
  || (ts.isPropertyAccessExpression(node) && node.name.text === 'timeOrigin');

function namesClock(text: string): boolean {
  const visit = (node: ts.Node): boolean => readsClock(node) || ts.forEachChild(node, visit) === true;
  return visit(ts.createSourceFile('module.ts', text, ts.ScriptTarget.Latest, false));
}

const clockModules = new Map<string, boolean>();
function isClockModule(module: string): boolean {
  if (module === WAIT_MODULE) return false;
  let named = clockModules.get(module);
  if (named === undefined) {
    named = /\.m?ts$/.test(module) && namesClock(readFileSync(resolve(REPO_ROOT, module), 'utf8'));
    clockModules.set(module, named);
  }
  return named;
}

interface Found {
  readonly module: string;
  readonly read: Read;
}

/** Every import of the version module counts, whatever it takes and however it is spelled. */
async function foundIn(entries: readonly string[]): Promise<Found[]> {
  const { inputs } = await entryMetafile(entries);
  return Object.entries(inputs).sort(([a], [b]) => compareCodeUnits(a, b)).flatMap(([module, { imports }]): Found[] => [
    ...(imports.some(({ path }) => path === VERSION_MODULE) ? [{ module, read: 'release version' as const }] : []),
    ...(isClockModule(module) ? [{ module, read: 'date' as const }] : []),
  ]);
}

const covers = (e: (typeof EXCEPTIONS)[number], { module, read }: Found): boolean =>
  (e.importer.endsWith('/') ? module.startsWith(e.importer) : module === e.importer) && e.reads.includes(read);

const TREE = pipelineTree(REPO_ROOT);
const TRACKED = gitFiles(REPO_ROOT).map(TREE.abs);

async function writesCommitted(ref: OutputsRef): Promise<boolean> {
  const outputs = claimsOf(await loadDeclaredOutputs(ref, TREE));
  return TRACKED.some((path) => claims(outputs, path));
}

const scripts = packageScripts();
const CANDIDATES: readonly { readonly name: string; readonly entries: readonly string[]; readonly outputs: readonly OutputsRef[] }[] = [
  ...STEPS.steps.filter(isBuild).map((s) => ({ name: s.name, entries: [s.entry, ...tsxEntries(scripts, s.name)], outputs: [s.outputs] })),
  ...Object.entries(NON_STEP_WRITERS).flatMap(([name, w]) => ('outputs' in w ? [{ name, entries: tsxEntries(scripts, name), outputs: w.outputs }] : [])),
];

/** Every manual step commits its record in data/stamps/, which the recorder its script runs writes, a Python step's included. */
const MANUAL = STEPS.steps.flatMap((s) => (isBuild(s) ? [] : [[s.name, [...(s.language === 'ts' ? [s.entry] : []), ...tsxEntries(scripts, s.name)]] as const]));

/** Scripts that rewrite a committed file and are neither a step nor shaped like one. */
const REWRITERS = ['docs:figures', 'worktree:include'];

const WRITERS: readonly (readonly [string, readonly string[]])[] = [
  ...(await Promise.all(CANDIDATES.map(async (c) => ((await Promise.all(c.outputs.map(writesCommitted))).some(Boolean)
    ? [[c.name, c.entries] as const] : [])))).flat(),
  ...MANUAL,
  ...REWRITERS.map((name) => [name, tsxEntries(scripts, name)] as const),
  ...Object.keys(scripts).map((name) => [name, tsxEntries(scripts, name)] as const)
    .filter(([, entries]) => entries.some((entry) => entry.startsWith(PERF))),
];

describe('a step that writes a committed file', () => {
  it('is examined with the script that runs it, never as an empty list', () => {
    expect(WRITERS.filter(([, entries]) => entries.length === 0).map(([name]) => name)).toEqual([]);
    expect(MANUAL.filter(([, entries]) => !entries.includes('scripts/pipeline/record.ts')).map(([name]) => name)).toEqual([]);
  });

  it('is found among the build steps, the pulls, the hand-run writers and the perf instruments', () => {
    expect(WRITERS.map(([name]) => name)).toEqual(expect.arrayContaining(['lineage:codes', 'build:catalog', 'build:local-group', 'refresh:gaia-hip', 'fetch:probes', 'perf', 'perf:pin']));
  });

  it.each(WRITERS)('%s reads neither the release version nor the date', async (_name, entries) => {
    const offenders = (await foundIn(entries)).filter((found) => !EXCEPTIONS.some((e) => covers(e, found)));
    expect(offenders.map(({ module, read }) => `${module} reads the ${read}`)).toEqual([]);
  }, 60_000);

  it('uses every exception it names', async () => {
    const found = (await Promise.all(WRITERS.map(([, entries]) => foundIn(entries)))).flat();
    const unused = EXCEPTIONS.flatMap((e) => e.reads.filter((read) => !found.some((f) => f.read === read && covers(e, f)))
      .map((read) => `${e.importer}: ${read}`));
    expect(unused).toEqual([]);
  }, 60_000);
});

describe('namesClock', () => {
  it('sees the wait module\'s read, which the guard passes by name', () => {
    expect(namesClock(readFileSync(resolve(REPO_ROOT, WAIT_MODULE), 'utf8'))).toBe(true);
  });

  it('sees each way to read the clock', () => {
    for (const text of [
      'new Date()', 'new Date', 'Date()', 'Date.now()', 'const now = Date.now;',
      'globalThis.Date.now()', 'new globalThis.Date()', 'performance.timeOrigin + performance.now()',
    ]) expect(namesClock(text), text).toBe(true);
  });

  it('passes a stated date, an elapsed time and a comment', () => {
    for (const text of ['new Date(ms)', "new Date('2026-12-29')", 'Date.UTC(2026, 0, 1)', 'performance.now()', '// new Date()']) {
      expect(namesClock(text), text).toBe(false);
    }
  });
});
