import { describe, expect, it } from 'vitest';

import { ORBIT, pair } from '../../../binaries/pair-fixture';
import { assignParentRelations, topologicalWalkOrder } from './parent-relations-pure';

describe('assignParentRelations', () => {
  it('a top-level pair has no parent', () => {
    expect(assignParentRelations([pair()])).toEqual([null]);
  });

  it('an inner pair finds the outer pair naming its parent token (Algol)', () => {
    expect(assignParentRelations([pair('03082+4057-Aa,Ab'), pair('03082+4057-Aa1,Aa2')]))
      .toEqual([null, 0]);
  });

  it('nests a WDS-truncated inner pair through its re-anchored tokens', () => {
    expect(assignParentRelations([pair('03082+4057-Aa,Ab'), pair('03082+4057-Aa1,2')]))
      .toEqual([null, 0]);
  });

  it('pairs in different systems are never parents of each other', () => {
    expect(assignParentRelations([pair('00000+0000-AB'), pair('11111+1111-AB')]))
      .toEqual([null, null]);
  });

  it('prefers the bound parent over an element-less wide pair (Castor)', () => {
    // A sits in both the bound AB and the wide AC; Aa,Ab nests under AB. AC
    // comes last so a last-write-wins bucket would pick it.
    const ab = pair('07346+3153-AB', { ...ORBIT, sepArcsec: 5.4 });
    const aaAb = pair('07346+3153-Aa,Ab', { ...ORBIT, sepArcsec: 0 });
    const ac = pair('07346+3153-AC', { sepArcsec: 69.6 });
    expect(assignParentRelations([ab, aaAb, ac])).toEqual([null, 0, null]);
  });
});

describe('topologicalWalkOrder', () => {
  it('roots alone keep input order', () => {
    expect(topologicalWalkOrder([null, null, null])).toEqual([0, 1, 2]);
  });

  it('a parent listed after its child is still emitted first', () => {
    expect(topologicalWalkOrder([1, null])).toEqual([1, 0]);
  });

  it('a dangling parent link falls through as an orphan', () => {
    expect(topologicalWalkOrder([null, 5])).toEqual([0, 1]);
  });

  it('a multi-level chain runs outer to inner', () => {
    expect(topologicalWalkOrder([null, 0, 1])).toEqual([0, 1, 2]);
  });
});
