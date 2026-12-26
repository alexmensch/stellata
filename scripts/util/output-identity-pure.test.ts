import { describe, expect, it } from 'vitest';

import type { StageHeader } from '../catalog/lineage/baseline/lineage-header-pure';
import {
  comparableHeaderText, diffOutputHashes, formatDifference, isIdentical, withComparableHeaders,
} from './output-identity-pure';

const header: StageHeader = {
  stage: 'naming',
  version: '1.2.3',
  commit: 'aaa',
  inputs: { 'scripts/naming/naming.ts': 'c1', 'scripts/bake.py': 'c2', 'build/wgsn.tsv': 'd1', 'build/gone.tsv': null },
  files: { 'naming.tsv.gz': 'f1' },
};

describe('comparableHeaderText', () => {
  const same = (other: StageHeader) => comparableHeaderText(other) === comparableHeaderText(header);

  it('ignores the commit and every code-file input, keys included', () => {
    expect(same({
      ...header,
      commit: 'bbb',
      inputs: { 'scripts/naming/moved.mts': 'c9', 'build/wgsn.tsv': 'd1', 'build/gone.tsv': null },
    })).toBe(true);
  });

  it('ignores key order', () => {
    expect(same({ ...header, inputs: Object.fromEntries(Object.entries(header.inputs).reverse()) })).toBe(true);
  });

  it('reports a changed data-file input, a data file read or no longer read, a stage file, or the version', () => {
    expect(same({ ...header, inputs: { ...header.inputs, 'build/wgsn.tsv': 'd2' } })).toBe(false);
    expect(same({ ...header, inputs: { ...header.inputs, 'build/new.tsv': 'd3' } })).toBe(false);
    expect(same({ ...header, inputs: { ...header.inputs, 'build/gone.tsv': 'd4' } })).toBe(false);
    expect(same({ ...header, files: { 'naming.tsv.gz': 'f2' } })).toBe(false);
    expect(same({ ...header, version: '1.2.4' })).toBe(false);
  });
});

describe('withComparableHeaders', () => {
  const headers = new Set(['build/lineage/naming.header.json', 'build/lineage/absent.header.json']);
  const read = (path: string) => {
    if (path !== 'build/lineage/naming.header.json') throw new Error(`read ${path}`);
    return JSON.stringify(header);
  };
  const hashed = withComparableHeaders(
    { 'build/lineage/naming.header.json': 'raw', 'build/lineage/absent.header.json': null, 'public/x.bin': 'x' },
    headers, read, (text) => `h(${text})`,
  );

  it('hashes a present stage header by its comparable text', () => {
    expect(hashed['build/lineage/naming.header.json']).toBe(`h(${comparableHeaderText(header)})`);
  });

  it('passes an absent header and any other output through unread', () => {
    expect(hashed['build/lineage/absent.header.json']).toBe(null);
    expect(hashed['public/x.bin']).toBe('x');
  });
});

describe('diffOutputHashes', () => {
  it('reports identical hash sets as identical', () => {
    const d = diffOutputHashes({ a: '1', b: '2' }, { b: '2', a: '1' });
    expect(isIdentical(d)).toBe(true);
  });

  it('names each changed, appeared and vanished output', () => {
    const d = diffOutputHashes(
      { same: '1', edited: '2', gone: '3', 'was-absent': null },
      { same: '1', edited: '9', 'was-absent': '4', fresh: '5' },
    );
    expect(d).toEqual({
      changed: ['edited'],
      appeared: ['fresh', 'was-absent'],
      vanished: ['gone'],
    });
    expect(isIdentical(d)).toBe(false);
    expect(formatDifference(d)).toEqual([
      'changed   edited',
      'appeared  fresh',
      'appeared  was-absent',
      'vanished  gone',
    ]);
  });

  it('treats an output absent on both sides as unchanged', () => {
    expect(isIdentical(diffOutputHashes({ x: null }, {}))).toBe(true);
  });
});
