import { describe, expect, it } from 'vitest';

import { resolved } from './resolve-fixture';
import { buildSystemHipClaims, hipClaimedByDisjointLetter, tokensShareIdentity } from './sibling-identity-pure';

describe('tokensShareIdentity', () => {
  it('relates a letter to its line and to a compound naming it, never to a sibling', () => {
    expect(tokensShareIdentity('A', 'Aa')).toBe(true);
    expect(tokensShareIdentity('AB', 'B')).toBe(true);
    expect(tokensShareIdentity('Aa', 'Ab')).toBe(false);
    expect(tokensShareIdentity('A', 'B')).toBe(false);
  });
});

describe('hipClaimedByDisjointLetter', () => {
  const claims = buildSystemHipClaims([resolved({ wdsId: 'W', component: 'A', hip: 7 }), resolved({ wdsId: 'W', component: '2', hip: 8 })]);

  it('is claimed by a disjoint letter, unless the token or its partner shares that letter\'s identity', () => {
    expect(hipClaimedByDisjointLetter(claims, 'W', 7, 'C', null)).toBe(true);
    expect(hipClaimedByDisjointLetter(claims, 'W', 7, 'Aa', null)).toBe(false);
    expect(hipClaimedByDisjointLetter(claims, 'W', 7, 'B', 'A')).toBe(false);
  });

  it('lets a token with no capital claim nothing', () => {
    expect(hipClaimedByDisjointLetter(claims, 'W', 8, 'C', null)).toBe(false);
  });
});
