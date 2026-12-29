import { describe, expect, it } from 'vitest';

import { inheritedFrom, OWN, type IdOrigin, type InheritanceKind, type OrbitRole } from '../multiples-record-pure';
import { biPair, decomposed } from '../resolve/resolve-fixture';
import { componentIdentifierStars, isApartFrom, rowIdentifierStars, sharesEntry, type IdentifiedRow } from './identifier-stars-pure';

const row = (systemId: string, comp: string, orbitRole: OrbitRole, gaiaOrigin: IdOrigin | null, source = '7'): IdentifiedRow => ({
  systemId, comp, orbitRole, hip: null, hipOrigin: null,
  ...(gaiaOrigin === null ? { gaiaSourceId: null, gaiaOrigin, resolveVia: 'unresolved' } : { gaiaSourceId: source, gaiaOrigin, resolveVia: 'simbad_xid' }),
});
const gaiaOf = (rows: readonly IdentifiedRow[], i: number) => rowIdentifierStars(rows)(rows[i]).gaia;

describe('rowIdentifierStars', () => {
  it('names the row\'s own star along one line, and another off it', () => {
    const claim = (how: InheritanceKind, from: string, comp: string) => gaiaOf([row('W-X', comp, 'primary', inheritedFrom(from, how))], 0)?.claim;
    expect([claim('letter', 'Ba', 'B'), claim('parent', 'B', 'Ba'), claim('parent', 'Ba', 'Ba1')]).toEqual(['own', 'own', 'own']);
    expect([claim('blend', 'A', 'B'), claim('partner', 'Ba', 'Bb'), claim('parent', 'B', 'Bb')]).toEqual(['copied', 'copied', 'copied']);
  });

  it('follows a copy past its immediate donor: B from Ba, which copied A (00153+4412)', () => {
    const rows = [
      row('W-AB', 'A', 'primary', OWN), row('W-AB', 'B', 'secondary', inheritedFrom('Ba', 'letter')),
      row('W-Ba,Bb', 'Ba', 'primary', inheritedFrom('A', 'blend')),
    ];
    expect(gaiaOf(rows, 1)).toEqual({ owner: 'A', claim: 'copied' });
    expect(gaiaOf([row('W-AB', 'A', 'primary', null), rows[1]], 1)).toEqual({ owner: 'Ba', claim: 'own' });
  });

  it('follows the value, never a donor holding another', () => {
    const rows = [row('W-BC', 'B', 'primary', inheritedFrom('Ba', 'letter')), row('W-Ba,Bb', 'Ba', 'primary', inheritedFrom('A', 'blend'), '8')];
    expect(gaiaOf(rows, 0)).toEqual({ owner: 'Ba', claim: 'own' });
  });

  it('reads a truncated secondary under its full letter', () => {
    const rows = [row('W-Aa1,2', 'Aa1', 'primary', OWN), row('W-Aa1,2', '2', 'secondary', inheritedFrom('Aa', 'parent'))];
    expect(gaiaOf(rows, 1)).toEqual({ owner: 'Aa', claim: 'copied' });
  });

  it('gives a value two stars are marked to own to the more canonical, and never crosses systems', () => {
    const rows = [row('W-AC', 'A', 'primary', OWN), row('W-AC', 'C', 'secondary', OWN), row('V-CD', 'C', 'primary', OWN)];
    expect(rows.map((_, i) => gaiaOf(rows, i))).toEqual([
      { owner: 'A', claim: 'own' }, { owner: 'A', claim: 'contested' }, { owner: 'C', claim: 'own' },
    ]);
  });

  it('is no double claim on one star\'s letters or a compound holding it', () => {
    const rows = [row('W-Aa,Ab', 'Aa', 'primary', OWN), row('W-AB', 'A', 'primary', OWN), row('W-AB,C', 'AB', 'primary', OWN)];
    expect(rows.map((_, i) => gaiaOf(rows, i)?.claim)).toEqual(['own', 'own', 'own']);
  });

  it('throws on a row with no WDS id, and on a secondary with no primary row', () => {
    expect(() => rowIdentifierStars([row('NODASH', 'A', 'primary', OWN)])).toThrow(/no WDS id/);
    expect(() => rowIdentifierStars([row('W-AB', 'B', 'secondary', OWN)])).toThrow(/no primary row/);
  });

  it('throws on copies that lead back to themselves, and is null without the identifier', () => {
    const rows = [row('W-Aa,B', 'Aa', 'primary', inheritedFrom('A', 'parent')), row('W-AB', 'A', 'primary', inheritedFrom('Aa', 'letter'))];
    expect(() => gaiaOf(rows, 0)).toThrow(/lead back/);
    expect(gaiaOf([row('W-AB', 'A', 'primary', null)], 0)).toBeNull();
  });
});

describe('componentIdentifierStars', () => {
  it('reads the second of two marked owners contested', () => {
    const pair = decomposed(biPair('W', 'AB', 1, 0), { primary: { gaiaSourceId: '7' }, secondary: { gaiaSourceId: '7' } });
    expect(componentIdentifierStars([pair])(pair.secondary, pair).gaia).toEqual({ owner: 'A', claim: 'contested' });
  });
});

describe('sharesEntry', () => {
  it('holds for a copy, and for a claim the pair\'s own primary contests, not one a third star does', () => {
    const own = { owner: 'A', claim: 'own' } as const;
    expect(sharesEntry(own, { owner: 'C', claim: 'copied' })).toBe(true);
    expect(sharesEntry(own, { owner: 'A', claim: 'contested' })).toBe(true);
    expect(sharesEntry(own, { owner: 'C', claim: 'contested' })).toBe(false);
    expect(sharesEntry(own, { owner: 'B', claim: 'own' })).toBe(false);
    expect(sharesEntry(null, null)).toBe(false);
  });
});

describe('isApartFrom', () => {
  it('is false for an entry both ends trace to one owner, whichever end owns it', () => {
    const own = { owner: 'C', claim: 'own' } as const;
    expect(isApartFrom(own, { owner: 'B', claim: 'own' })).toBe(true);
    expect(isApartFrom(own, null)).toBe(true);
    expect(isApartFrom(own, { owner: 'C', claim: 'copied' })).toBe(false);
    expect(isApartFrom({ owner: 'A', claim: 'copied' }, null)).toBe(false);
    expect(isApartFrom(null, null)).toBe(false);
  });
});
