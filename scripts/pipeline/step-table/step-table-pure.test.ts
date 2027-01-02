import { describe, expect, it } from 'vitest';

import {
  ALL_RUN_STEPS, deriveGraph, expandTargets, selectSteps, writersOf,
  type Derived, type RerunAfter, type ResolvedStep, type StepGraph,
} from './step-table-pure';

function ts(name: string, outputs: string[], reads: string[] = []): ResolvedStep {
  return {
    step: { name, kind: 'build', language: 'ts', entry: `/r/${name}.ts`, outputs: { module: `/r/${name}-outputs.ts`, name: 'OUT' } },
    outputs: { files: outputs, families: [] },
    reads,
  };
}

function pull(name: string, outputs: string[], reads: string[]): ResolvedStep {
  return {
    step: { name, kind: 'pull', inputs: [], language: 'python', entry: `/r/${name}.py`, outputs },
    outputs: { files: outputs, families: [] },
    reads,
  };
}

function rerunBake(name: string, outputs: string[], reads: RerunAfter): ResolvedStep {
  return {
    step: { name, kind: 'bake', describes: true, rerunAfter: reads, language: 'python', entry: `/r/${name}.py`, outputs },
    outputs: { files: outputs, families: [] },
    reads,
  };
}

function ordered(d: Derived): StepGraph {
  if (d.kind !== 'ordered') throw new Error(`rejected: ${d.problems.join('; ')}`);
  return d.graph;
}

function problems(d: Derived): readonly string[] {
  if (d.kind !== 'rejected') throw new Error('expected the table to be rejected');
  return d.problems;
}

describe('deriveGraph', () => {
  it('orders a reader after the step that declares the file it reads, whatever the table order', () => {
    const g = ordered(deriveGraph([ts('b', ['/r/b.out'], ['/r/a.out']), ts('a', ['/r/a.out'])], []));
    expect(g.order).toEqual(['a', 'b']);
    expect(g.edges).toEqual([{ from: 'a', to: 'b', files: ['/r/a.out'] }]);
  });

  it('keeps table order between steps with no edge between them', () => {
    expect(ordered(deriveGraph([ts('z', ['/r/z']), ts('a', ['/r/a'])], [])).order).toEqual(['z', 'a']);
  });

  it('matches a read against a declared output family', () => {
    const a: ResolvedStep = { ...ts('a', []), outputs: { files: [], families: [{ dir: '/r/pub', member: /^chunk-\d+$/, stamped: true }] } };
    const g = ordered(deriveGraph([ts('b', ['/r/b'], ['/r/pub/chunk-3']), a], []));
    expect(g.order).toEqual(['a', 'b']);
  });

  it('rejects two steps declaring one output path', () => {
    expect(problems(deriveGraph([ts('a', ['/r/x']), ts('b', ['/r/x'])], [])))
      .toEqual(['/r/x is declared by both a and b']);
  });

  it('rejects a file one step declares inside another step\'s output family', () => {
    const a: ResolvedStep = { ...ts('a', []), outputs: { files: [], families: [{ dir: '/r/pub', member: /^c\.\d$/, stamped: true }] } };
    expect(problems(deriveGraph([a, ts('b', ['/r/pub/c.1'])], [])))
      .toEqual(['/r/pub/c.1 is declared by both a and b']);
  });

  const family = (name: string, member: RegExp | readonly string[]): ResolvedStep => (
    { ...ts(name, []), outputs: { files: [], families: [{ dir: '/r/base', member, stamped: false }] } }
  );

  it('accepts two name-list families in one folder whose names are disjoint', () => {
    expect(deriveGraph([family('a', ['a.tsv.gz']), family('b', ['b.tsv.gz'])], []).kind).toBe('ordered');
  });

  it.each([
    ['two name lists sharing a name', ['x', 'a.tsv.gz'], ['a.tsv.gz']],
    ['a name list and a pattern that matches one of its names', ['a.tsv.gz'], /\.tsv\.gz$/],
    ['two patterns in one folder', /^a/, /^b/],
  ])('rejects %s', (_, left, right) => {
    expect(problems(deriveGraph([family('a', left), family('b', right)], [])))
      .toEqual(['/r/base/* is declared by both a and b']);
  });

  it('rejects a cycle among build steps, naming it', () => {
    const d = deriveGraph([ts('a', ['/r/a'], ['/r/b']), ts('b', ['/r/b'], ['/r/a'])], []);
    expect(problems(d)).toEqual(['the steps the runner runs form a cycle: a → b → a']);
  });

  it('rejects two steps whose names give one stamp and lock file', () => {
    expect(problems(deriveGraph([ts('a:b', ['/r/x']), ts('a-b', ['/r/y'])], [])))
      .toEqual(['a-b shares its stamp and lock file a-b with an earlier step']);
  });

  it('drops exactly the registry edges between allocating steps, and no other edge of the loop', () => {
    const cat = ts('build:catalog', ['/r/sid/ledger.tsv', '/r/catalog.bin'], ['/r/sid/ledger.tsv', '/r/sid/cloud-ledger.tsv']);
    const clouds = ts('build:clouds', ['/r/sid/cloud-ledger.tsv', '/r/clouds.json'], ['/r/sid/ledger.tsv', '/r/sid/cloud-ledger.tsv']);
    const g = ordered(deriveGraph([cat, clouds], ['/r/sid/ledger.tsv', '/r/sid/cloud-ledger.tsv']));
    expect(g.registryEdges).toEqual([
      { from: 'build:clouds', to: 'build:catalog', files: ['/r/sid/cloud-ledger.tsv'] },
      { from: 'build:catalog', to: 'build:clouds', files: ['/r/sid/ledger.tsv'] },
    ]);
    expect(g.edges).toEqual([]);
  });

  it('still rejects a loop through a file outside the registry', () => {
    const cat = ts('build:catalog', ['/r/sid/ledger.tsv', '/r/catalog.bin'], ['/r/clouds.json']);
    const clouds = ts('build:clouds', ['/r/clouds.json'], ['/r/catalog.bin']);
    expect(problems(deriveGraph([cat, clouds], ['/r/sid/ledger.tsv']))[0]).toMatch(/cycle/);
  });

  it('orders a pull after the build that writes its request, and its reader after the pull', () => {
    const req = ts('request', ['/r/req.tsv']);
    const p = pull('astrometry', ['/r/astro.tsv'], ['/r/req.tsv']);
    const reader = ts('reader', ['/r/out'], ['/r/astro.tsv']);
    const g = ordered(deriveGraph([reader, p, req], []));
    expect(g.order).toEqual(['request', 'astrometry', 'reader']);
    expect(g.keptLoops).toEqual([]);
  });

  it('drops a pull\'s edge that would close a loop and lists it as kept, ordering the reader first', () => {
    const membership = ts('build:membership', ['/r/manifest.json'], ['/r/sptype.tsv']);
    const p = pull('simbad-sptype', ['/r/sptype.tsv'], ['/r/manifest.json']);
    const g = ordered(deriveGraph([p, membership], []));
    expect(g.keptLoops).toEqual([{ from: 'simbad-sptype', to: 'build:membership', files: ['/r/sptype.tsv'] }]);
    expect(g.order).toEqual(['build:membership', 'simbad-sptype']);
  });
});

describe('a bake the runner runs', () => {
  it('rejects a loop through its output, which would leave the reader built on the last one', () => {
    const catalog = ts('catalog', ['/r/catalog.bin'], ['/r/table.ts']);
    expect(problems(deriveGraph([catalog, rerunBake('measure', ['/r/table.ts'], ['/r/catalog.bin'])], [])))
      .toEqual(['the steps the runner runs form a cycle: catalog → measure → catalog']);
  });
});

describe('expandTargets', () => {
  it('reads the whole-table target as every build step and every bake the runner runs, never a pull', () => {
    const steps = [ts('a', ['/r/a']), rerunBake('bake', ['/r/t'], ['/r/a']), pull('p', ['/r/p'], [])].map((s) => s.step);
    expect(expandTargets(steps, [ALL_RUN_STEPS])).toEqual(['a', 'bake']);
  });

  it('keeps table order and names a target once', () => {
    const steps = [ts('a', ['/r/a']), ts('b', ['/r/b'])].map((s) => s.step);
    expect(expandTargets(steps, [ALL_RUN_STEPS, 'b'])).toEqual(['a', 'b']);
    expect(expandTargets(steps, ['b'])).toEqual(['b']);
  });
});

describe('selectSteps', () => {
  const chain = ordered(deriveGraph([
    ts('a', ['/r/a']), ts('b', ['/r/b'], ['/r/a']), ts('c', ['/r/c'], ['/r/b']), ts('d', ['/r/d']),
  ], []));

  it('selects a target and everything upstream of it, in run order', () => {
    expect(selectSteps(chain, ['b'])).toEqual(['a', 'b']);
    expect(selectSteps(chain, ['c', 'd'])).toEqual(['a', 'b', 'c', 'd']);
  });

  it('reaches a pull through a kept loop, so the reader\'s run checks it', () => {
    const membership = ts('build:membership', ['/r/manifest.json'], ['/r/sptype.tsv']);
    const p = pull('simbad-sptype', ['/r/sptype.tsv'], ['/r/manifest.json']);
    expect(selectSteps(ordered(deriveGraph([p, membership], [])), ['build:membership']))
      .toEqual(['build:membership', 'simbad-sptype']);
  });
});

describe('writersOf', () => {
  it('names each step whose output a step reads, registry partners included', () => {
    const cat = ts('build:catalog', ['/r/sid/ledger.tsv'], ['/r/sid/cloud-ledger.tsv', '/r/m.tsv']);
    const clouds = ts('build:clouds', ['/r/sid/cloud-ledger.tsv'], ['/r/sid/ledger.tsv']);
    const bin = ts('build:binaries', ['/r/m.tsv']);
    const g = ordered(deriveGraph([cat, clouds, bin], ['/r/sid/ledger.tsv', '/r/sid/cloud-ledger.tsv']));
    expect(writersOf(g, 'build:catalog').sort()).toEqual(['build:binaries', 'build:clouds']);
  });
});
