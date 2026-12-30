// See /tests/README.md#pipeline-viewer-boundary.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { walkFiles } from './walk-files';
import {
  importSpecifiers, isRelativeSpecifier, isTest, isTypeScript, resolveImportTarget,
} from './import-specifiers';
import { BROWSER_TREES, INTERFACE_ENTRIES, TREE_ROOTS, treeOf, type Tree } from '../scripts/util/source-trees';

const ROOT = resolve(__dirname, '..');

const MAY_IMPORT: Record<Tree, ReadonlySet<Tree> | 'anything'> = {
  'astro-core': new Set(['astro-core']),
  'catalog-format': new Set(['catalog-format', 'astro-core']),
  'catalogue-interface': new Set(['catalogue-interface']),
  viewer: new Set(['viewer', 'catalogue-interface', 'catalog-format', 'astro-core', 'other']),
  pipeline: new Set(['pipeline', 'catalogue-interface', 'catalog-format', 'astro-core', 'other']),
  tooling: 'anything',
  integration: 'anything',
  other: 'anything',
};

function relativeSpecifiers(src: string): string[] {
  return importSpecifiers(src).map((i) => i.spec).filter(isRelativeSpecifier);
}

function importTargets(repoPath: string, src: string): string[] {
  return relativeSpecifiers(src).map((spec) => resolveImportTarget(ROOT, repoPath, spec));
}

function violations(repoPath: string, src: string): string[] {
  const from = treeOf(repoPath);
  const allowed = MAY_IMPORT[from];
  if (allowed === 'anything') return [];
  return importTargets(repoPath, src)
    .filter((target) => !allowed.has(treeOf(target)))
    .map((target) => `${repoPath} (${from}) imports ${target} (${treeOf(target)})`);
}

/** Imports reaching past the interface's entries, or, from the interface, a package. */
function interfaceViolations(repoPath: string, src: string): string[] {
  const from = treeOf(repoPath);
  if (from === 'catalogue-interface') {
    return importSpecifiers(src).map((i) => i.spec)
      .filter((spec) => !isRelativeSpecifier(spec) && !spec.startsWith('node:') && !(isTest(repoPath) && spec === 'vitest'))
      .map((spec) => `${repoPath} imports the package ${spec}`);
  }
  const { declarations, reader } = INTERFACE_ENTRIES;
  const entries: readonly string[] = BROWSER_TREES.has(from) ? [declarations] : [declarations, reader];
  return importTargets(repoPath, src)
    .filter((target) => treeOf(target) === 'catalogue-interface' && !entries.includes(target.replace(/(\.ts)?$/, '.ts')))
    .map((target) => `${repoPath} (${from}) imports ${target}, not an entry it may use`);
}

const scanned = (dir: string) =>
  [...walkFiles(join(ROOT, dir), { include: isTypeScript, skipDir: (n) => n === 'node_modules' })]
    .map((p) => relative(ROOT, p));

describe('pipeline/viewer boundary', () => {
  const files = [...scanned('src'), ...scanned('scripts')];
  const reachesTree = (p: string, tree: Tree) =>
    importTargets(p, readFileSync(join(ROOT, p), 'utf8')).some((t) => treeOf(t) === tree);

  it('every import crosses only in an allowed direction', () => {
    const offenders = files.flatMap((p) => violations(p, readFileSync(join(ROOT, p), 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('the interface is reached through its entries alone, a browser tree through the declarations', () => {
    const offenders = files.flatMap((p) => interfaceViolations(p, readFileSync(join(ROOT, p), 'utf8')));
    expect(offenders).toEqual([]);
  });

  // An exemption nothing uses would let a pipeline module slip into the
  // tooling roots unnoticed; each must still be reaching into the viewer.
  it('each tooling root still imports the viewer', () => {
    for (const root of TREE_ROOTS.filter(([, t]) => t === 'tooling').map(([r]) => r)) {
      expect(files.some((p) => p.startsWith(root) && reachesTree(p, 'viewer')), root).toBe(true);
    }
  });

  it('both sides read the shared trees, so the scan is not vacuous', () => {
    const importers = (tree: Tree, of: Tree) => files.some((p) => treeOf(p) === tree && reachesTree(p, of));
    for (const side of ['viewer', 'pipeline'] as const) {
      expect(importers(side, 'catalog-format'), `${side} → catalog-format`).toBe(true);
      expect(importers(side, 'astro-core'), `${side} → astro-core`).toBe(true);
    }
  });
});

describe('the detector itself', () => {
  it('places each tree by its longest root', () => {
    expect(treeOf('src/astro-core/angles.ts')).toBe('astro-core');
    expect(treeOf('src/catalog-format/record/catalog-pure.ts')).toBe('catalog-format');
    expect(treeOf('src/catalogue-interface/reader.ts')).toBe('catalogue-interface');
    expect(treeOf('src/client/stellata.ts')).toBe('viewer');
    expect(treeOf('scripts/catalog/build-catalog.ts')).toBe('pipeline');
    expect(treeOf('scripts/perf/run.ts')).toBe('tooling');
    expect(treeOf('tests/integration/milkyway.test.ts')).toBe('integration');
    expect(treeOf('src/worker.ts')).toBe('other');
  });

  it('catches every import form, type-only included', () => {
    const v = (from: string, src: string) => violations(from, src).length;
    expect(v('scripts/x/a.ts', "import { A } from '../../src/client/b';")).toBe(1);
    expect(v('scripts/x/a.ts', "import type { A } from '../../src/client/b';")).toBe(1);
    expect(v('scripts/x/a.ts', "export { A } from '../../src/client/b';")).toBe(1);
    expect(v('scripts/x/a.ts', "await import('../../src/client/b');")).toBe(1);
    expect(v('scripts/x/a.ts', "import '../../src/client/b';")).toBe(1);
    expect(v('src/client/a.ts', "import { A } from '../../scripts/b';")).toBe(1);
    expect(v('src/catalog-format/a.ts', "import { A } from '../client/b';")).toBe(1);
    expect(v('src/astro-core/a.ts', "import { A } from '../catalog-format/b';")).toBe(1);
    expect(v('src/client/a.test.ts', "import { A } from '../../scripts/b';")).toBe(1);
    expect(v('src/client/a.test.ts', "import { A } from '../../tests/integration/b-fixture';")).toBe(1);
  });

  it('holds the interface to itself and Node, and each side to the entries it may use', () => {
    const v = (from: string, src: string) => violations(from, src).length + interfaceViolations(from, src).length;
    const entry = (name: string) => `import { A } from '../catalogue-interface/${name}';`;
    expect(v('src/client/a.ts', entry('declarations'))).toBe(0);
    expect(v('src/client/a.ts', entry('declarations.ts'))).toBe(0);
    expect(v('src/client/a.ts', entry('reader'))).toBe(1);
    expect(v('src/client/a.ts', entry('schema/kinds'))).toBe(1);
    expect(v('scripts/a.ts', "import { A } from '../src/catalogue-interface/reader';")).toBe(0);
    expect(v('scripts/a.ts', "import { A } from '../src/catalogue-interface/store/open-tables';")).toBe(1);
    expect(v('src/catalogue-interface/a.ts', "import { A } from '../astro-core/b';")).toBe(1);
    expect(v('src/catalogue-interface/a.ts', "import { A } from '../../scripts/b';")).toBe(1);
    expect(v('src/catalogue-interface/a.ts', "import * as THREE from 'three';")).toBe(1);
    expect(v('src/catalogue-interface/a.ts', "import { DatabaseSync } from 'node:sqlite';")).toBe(0);
  });

  it('leaves the allowed directions and npm packages alone', () => {
    const v = (from: string, src: string) => violations(from, src).length;
    expect(v('src/client/a.ts', "import { A } from '../catalog-format/b';")).toBe(0);
    expect(v('src/client/a.ts', "import { A } from '../astro-core/b';")).toBe(0);
    expect(v('scripts/x/a.ts', "import { A } from '../../src/catalog-format/b';")).toBe(0);
    expect(v('src/catalog-format/a.ts', "import { A } from '../astro-core/b';")).toBe(0);
    expect(v('src/astro-core/a.ts', "import * as THREE from 'three';")).toBe(0);
    expect(v('scripts/perf/a.ts', "import { A } from '../../src/client/b';")).toBe(0);
    expect(v('tests/integration/a.test.ts', "import { A } from '../../scripts/b';")).toBe(0);
  });
});
