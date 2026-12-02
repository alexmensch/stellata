import { describe, expect, it } from 'vitest';

import { wdsPair } from '../../wds/wds-fixture';
import { OWN, RESOLVE_VIA } from '../multiples-record-pure';
import {
  RESOLVE_VIA_PRIORITY, componentSides, componentSourceLetters, componentsOf, decompose, freezePairs, unresolvedComponent,
} from './components-pure';

describe('RESOLVE_VIA_PRIORITY', () => {
  it('ranks ccdm_hip after simbad_xid and before the position tiers', () => {
    expect(RESOLVE_VIA_PRIORITY.get('simbad_xid')!).toBeLessThan(RESOLVE_VIA_PRIORITY.get('ccdm_hip')!);
    expect(RESOLVE_VIA_PRIORITY.get('ccdm_hip')!).toBeLessThan(RESOLVE_VIA_PRIORITY.get('position_pm')!);
  });

  it('is the tag list\'s own order', () => {
    expect([...RESOLVE_VIA_PRIORITY]).toEqual(RESOLVE_VIA.map((tag, i) => [tag, i]));
  });
});

describe('decompose', () => {
  it('keeps only the rows that split, binding primary then secondary', () => {
    const calls: string[] = [];
    const pairs = decompose(
      [wdsPair({ wdsId: 'W1', components: 'AB' }), wdsPair({ wdsId: 'W2', components: 'ABC' }), wdsPair({ wdsId: 'W3', components: '' })],
      (pair, token, isPrimary) => {
        calls.push(`${pair.wdsId}:${token}:${isPrimary}`);
        return unresolvedComponent(pair, token, isPrimary);
      },
    );
    expect(pairs.map((p) => p.pair.wdsId)).toEqual(['W1']);
    expect(calls).toEqual(['W1:A:true', 'W1:B:false']);
    expect(componentsOf(pairs).map((c) => c.component)).toEqual(['A', 'B']);
  });

  it('keeps the tokens as the components field writes them', () => {
    const [p] = decompose([wdsPair({ wdsId: 'W1', components: 'Aa1,2' })], unresolvedComponent);
    expect(p.tokens).toEqual(['Aa1', '2']);
    expect(p.secondary.component).toBe('2');
  });
});

describe('componentSides', () => {
  it('pairs each component with the row that produced it, in componentsOf order', () => {
    const rows = [wdsPair({ wdsId: 'W1', components: 'AB' }), wdsPair({ wdsId: 'W2', components: 'Aa,Ab' })];
    const pairs = decompose(rows, unresolvedComponent);
    const sides = componentSides(pairs);
    expect(sides.map((s) => `${s.row.wdsId}/${s.component.component}`)).toEqual(['W1/A', 'W1/B', 'W2/Aa', 'W2/Ab']);
    expect(sides.map((s) => s.component)).toEqual(componentsOf(pairs));
  });
});

describe('componentSourceLetters', () => {
  it('lists each system\'s sources with every component holding one, in component order', () => {
    const rows = [wdsPair({ wdsId: 'W1', components: 'AB' }), wdsPair({ wdsId: 'W1', components: 'AC' })];
    const pairs = decompose(rows, (pair, token, isPrimary) => ({
      ...unresolvedComponent(pair, token, isPrimary),
      gaia: token === 'C' ? null : { value: token === 'B' ? '2' : '1', origin: OWN, via: 'simbad_xid' as const },
    }));
    const letters = componentSourceLetters(pairs);
    expect([...letters.get('W1')!]).toEqual([['1', ['A', 'A']], ['2', ['B']]]);
  });
});

describe('freezePairs', () => {
  it('freezes each pair and its two components', () => {
    const [p] = freezePairs(decompose([wdsPair({ components: 'AB' })], unresolvedComponent));
    expect(Object.isFrozen(p)).toBe(true);
    expect(Object.isFrozen(p.primary)).toBe(true);
    expect(Object.isFrozen(p.secondary)).toBe(true);
  });
});
