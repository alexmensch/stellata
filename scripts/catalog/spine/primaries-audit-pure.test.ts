import { describe, expect, it } from 'vitest';

import { bareGjKey, cns5RowFor, glAliasesFromEdges, indexCns5 } from './primaries-audit-pure';

const ALIASES = glAliasesFromEdges([
  { a: 'gl:Gl_157.1', b: 'gl:GJ_9140' },
  { a: 'synth:00047+3416-Db', b: 'gaia_dr3:2875176250406193920' },
]);

describe('bareGjKey', () => {
  it('drops a trailing component letter and leaves a fractional number alone', () => {
    expect(bareGjKey('551A')).toBe('551');
    expect(bareGjKey('551AB')).toBe('551');
    expect(bareGjKey('157.1')).toBe('157.1');
  });

  it('leaves the V/70A supplement spellings glieseNumber refuses', () => {
    expect(bareGjKey('NN3001')).toBe('NN3001');
  });
});

describe('glAliasesFromEdges', () => {
  it('keeps only gl ↔ gl bridges, as normalised keys both ways', () => {
    expect(ALIASES).toEqual(new Map([['157.1', ['9140']], ['9140', ['157.1']]]));
  });
});

describe('cns5RowFor', () => {
  it('reads a renumbered GJ through its stored bridge', () => {
    const { cns5ByOwnKey } = indexCns5([
      { cns5: 3, gj: '9140', gjComp: null, gaiaSourceId: '9140000', hip: null, astrometry: null },
    ]);
    expect(cns5RowFor('Gl 157.1', cns5ByOwnKey, ALIASES)?.cns5).toBe(3);
    expect(cns5RowFor('Gl 158', cns5ByOwnKey, ALIASES)).toBeUndefined();
    expect(cns5RowFor(null, cns5ByOwnKey, ALIASES)).toBeUndefined();
  });
});
