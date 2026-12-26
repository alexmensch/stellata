import { describe, expect, it } from 'vitest';

import { allBut, system } from './placement-fixture';
import { linkedGroups, primaryTokens, reached, systemLinks } from './system-groups-pure';

const groups = (rows: readonly string[], ...rejected: readonly string[]) => {
  const links = systemLinks(system(rows, {}).pairs, allBut(...rejected), () => true);
  return linkedGroups(links.keys(), links).map((g) => g.join('/'));
};

describe('linkedGroups', () => {
  it('joins what the kept pairs join, most canonical first', () => {
    expect(groups(['BC', 'AB', 'AD'])).toEqual(['A/B/C/D']);
    expect(groups(['AB', 'AC', 'BC'], 'AB', 'AC')).toEqual(['A', 'B/C']);
  });

  it('holds a letter to the first of its parts, and leaves a part its pair rejected out', () => {
    expect(groups(['AB', 'Aa,Ab'])).toEqual(['A/Aa/Ab/B']);
    expect(groups(['AB', 'Aa,Ab'], 'Aa,Ab')).toEqual(['A/Aa/B', 'Ab']);
  });

  it('holds a compound to its first letter alone', () => {
    expect(groups(['AB', 'AB,C'], 'AB')).toEqual(['A/AB/C', 'B']);
    expect(groups(['A,BC', 'BC'])).toEqual(['A/B/BC/C']);
  });

  it('re-anchors a truncated secondary', () => {
    expect(groups(['Aa1,2'])).toEqual(['Aa1/Aa2']);
  });
});

describe('primaryTokens', () => {
  it('is the first component, its parts, and a blend it leads', () => {
    expect(primaryTokens(['A', 'Aa', 'AB', 'B', 'BC'])).toEqual(['A', 'Aa', 'AB']);
    expect(primaryTokens(['B', 'C'])).toEqual(['B']);
  });
});

describe('reached', () => {
  it('stops at a component it may not walk through', () => {
    const links = systemLinks(system(['AB', 'BC', 'AD'], {}).pairs, allBut(), () => true);
    expect([...reached(['A'], links, new Set(['A', 'C', 'D']))]).toEqual(['A', 'D']);
  });
});
