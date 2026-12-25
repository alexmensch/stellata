import { describe, expect, it } from 'vitest';

import { UnionFind } from './union-find-pure';

describe('UnionFind', () => {
  it('names a merged set by the first argument\'s root, or by the caller\'s order', () => {
    const plain = new UnionFind();
    plain.union('b', 'a');
    plain.union('b', 'c');
    expect(['a', 'b', 'c'].map((x) => plain.find(x))).toEqual(['b', 'b', 'b']);
    const ordered = new UnionFind((a, b) => a < b);
    ordered.union('c', 'b');
    ordered.union('b', 'a');
    expect(['a', 'b', 'c'].map((x) => ordered.find(x))).toEqual(['a', 'a', 'a']);
  });

  it('knows every member united or added, and leaves an unknown one its own root', () => {
    const uf = new UnionFind();
    uf.add('x');
    uf.union('y', 'z');
    expect([...uf.nodes()]).toEqual(['x', 'y', 'z']);
    expect([uf.has('w'), uf.find('w')]).toEqual([false, 'w']);
  });
});
