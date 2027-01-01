import { describe, expect, it } from 'vitest';

import { ARCSEC_PER_DEG } from '../../../../src/astro-core/astronomy-constants';
import { componentKey } from '../../component-tokens-pure';
import { orb6Entry, wdsPair } from '../../../wds/wds-fixture';
import type { WdsPair } from '../../../wds/wds-pure';
import { astrometryMap, biAstro, hip2At, indices, xid } from '../resolve-fixture';
import { holdsAsOwn, primaryLetter } from './letters-pure';
import { buildStarAssignment, type AssignmentInputs } from './star-assignment-pure';

const WDS = '12000+0000';
const AT = { raDeg: 180, decDeg: 0 };

function row(components: string, rho: number | null, theta: number | null, over: Partial<WdsPair> = {}): WdsPair {
  return wdsPair({
    wdsId: WDS, discoverer: 'X 1', components, dateLast: 2016, rhoLast: rho, thetaLast: theta,
    magPri: null, magSec: null, precise: AT, ...over,
  });
}

/** A HIP2 row (E, N) arcsec from the anchor, no proper motion. */
const hip2 = (hip: number, e: number, n: number) => ({ hip, ra: 180 + e / ARCSEC_PER_DEG, dec: n / ARCSEC_PER_DEG });

function assignment(over: Partial<AssignmentInputs> & { idx?: Parameters<typeof indices>[0] } = {}) {
  return buildStarAssignment({
    pairs: over.pairs ?? [row('AB', 5, 90)],
    orb6: over.orb6 ?? [],
    indices: indices(over.idx ?? {}),
    simbadWdsXids: over.simbadWdsXids ?? new Map(),
  });
}

const owner = (o: ReturnType<ReturnType<typeof assignment>['hipOwner']>) => (o.kind === 'owned' ? o.owner : null);

describe('holdsAsOwn', () => {
  it('holds a star along its primary line, never on a sibling branch, a compound read as its primary\'s letter', () => {
    expect(holdsAsOwn('A', 'Aa')).toBe(true);
    expect(holdsAsOwn('Aa1', 'A')).toBe(true);
    expect(['AB', 'Aa', 'BC'].map(primaryLetter)).toEqual(['A', 'Aa', 'B']);
    expect(holdsAsOwn('Ab', 'A')).toBe(false);
    expect(holdsAsOwn('B', 'A')).toBe(false);
  });
});

describe('sourceOwner', () => {
  it('gives a source to the letter its position decides', () => {
    const a = assignment({ idx: { srcToAstrometry: astrometryMap([biAstro('1', 0.1, 0), biAstro('2', 5.1, 0)]) } });
    expect(owner(a.sourceOwner(WDS, '1'))).toEqual({ letter: 'A', rank: 'position', confirmed: true });
    expect(owner(a.sourceOwner(WDS, '2'))).toEqual({ letter: 'B', rank: 'position', confirmed: true });
  });

  it('places a row\'s primary at the row\'s own coordinate over a chained prediction (07097+6045 B)', () => {
    const bAt = { raDeg: 180 + 3 / ARCSEC_PER_DEG, decDeg: 0 };
    const pairs = [row('AB', 180, 90), row('BC', 6, 90, { precise: bAt })];
    const a = assignment({ pairs, idx: { srcToAstrometry: astrometryMap([biAstro('1', 3, 0), biAstro('2', 9, 0)]) } });
    expect(owner(a.sourceOwner(WDS, '1'))).toEqual({ letter: 'B', rank: 'position', confirmed: true });
    expect(owner(a.sourceOwner(WDS, '2'))).toEqual({ letter: 'C', rank: 'position', confirmed: true });
  });

  it('ignores a row\'s coordinate that repeats another letter\'s (Rigel\'s BC row on A)', () => {
    const pairs = [row('AB', 9.4, 180), row('BC', 0.1, 30)];
    const a = assignment({ pairs, idx: { srcToAstrometry: astrometryMap([biAstro('1', 0, -9.4)]) } });
    expect(owner(a.sourceOwner(WDS, '1'))?.letter).toBe('B');
  });

  it('places a letter only a compound row names from the compound\'s primary (AB,C)', () => {
    const a = assignment({ pairs: [row('AB', 0.3, 10), row('AB,C', 9.5, 90)], idx: { srcToAstrometry: astrometryMap([biAstro('1', 9.5, 0)]) } });
    expect(owner(a.sourceOwner(WDS, '1'))).toEqual({ letter: 'C', rank: 'position', confirmed: true });
  });

  it('gives a source over a pair Gaia cannot split to the pair\'s primary', () => {
    const a = assignment({ pairs: [row('AB', 0.5, 90)], idx: { srcToAstrometry: astrometryMap([biAstro('1', 0.25, 0)]) } });
    expect(owner(a.sourceOwner(WDS, '1'))).toEqual({ letter: 'A', rank: 'blend_primary', confirmed: true });
  });

  it('falls back to SIMBAD on one primary line, and is undecided where it names unrelated letters', () => {
    const one = assignment({ pairs: [row('AB', 5, 90, { precise: null })], simbadWdsXids: new Map([[componentKey(WDS, 'B'), xid(WDS, 'B', '9')]]) });
    expect(owner(one.sourceOwner(WDS, '9'))).toEqual({ letter: 'B', rank: 'simbad', confirmed: true });
    const two = assignment({
      pairs: [row('AB', 5, 90, { precise: null })],
      simbadWdsXids: new Map([[componentKey(WDS, 'A'), xid(WDS, 'A', '9')], [componentKey(WDS, 'B'), xid(WDS, 'B', '9')]]),
    });
    expect(two.sourceOwner(WDS, '9')).toEqual({ kind: 'undecided' });
  });
});

describe('where Gaia splits a pair', () => {
  const xids = (a: string, b: string) => new Map([[componentKey(WDS, 'A'), xid(WDS, 'A', a)], [componentKey(WDS, 'B'), xid(WDS, 'B', b)]]);
  const letters = (a: ReturnType<typeof assignment>, ...sources: string[]) => sources.map((s) => owner(a.sourceOwner(WDS, s)));

  it('seats both stars by their own offset where the row\'s coordinate sits on the secondary (ε Boo)', () => {
    const a = assignment({
      pairs: [row('AB', 3, 90)], simbadWdsXids: xids('1', '2'),
      idx: { srcToAstrometry: astrometryMap([biAstro('1', -3, 0), biAstro('2', 0, 0)]), hip2: hip2At(hip2(7, -3, 0)) },
    });
    expect(letters(a, '1', '2')).toEqual([
      { letter: 'A', rank: 'position', confirmed: true }, { letter: 'B', rank: 'position', confirmed: true },
    ]);
    expect(owner(a.hipOwner(WDS, 7))).toEqual({ letter: 'A', rank: 'position', confirmed: true });
  });

  it('reads the letters off θ where the coordinate falls between the stars, whatever SIMBAD says (22130+3426 BC)', () => {
    const a = assignment({
      pairs: [row('AB', 2.3, 90)], simbadWdsXids: xids('1', '2'),
      idx: { srcToAstrometry: astrometryMap([biAstro('1', 1.2, 0), biAstro('2', -1.1, 0)]) },
    });
    expect(letters(a, '1', '2').map((o) => o?.letter)).toEqual(['B', 'A']);
  });

  it('chains the system\'s other letters from the seats, a sub-letter\'s own coordinate giving way', () => {
    const a = assignment({
      pairs: [row('AB', 3, 90), row('Aa,Ab', null, null), row('AC', 20, 0, { precise: null })], simbadWdsXids: xids('1', '2'),
      idx: { srcToAstrometry: astrometryMap([biAstro('1', -3, 0), biAstro('2', 0, 0), biAstro('3', -3, 20)]) },
    });
    expect(letters(a, '1', '2', '3').map((o) => o?.letter)).toEqual(['A', 'B', 'C']);
  });

  it('gives each letter of a pair under 2″ its own star, a Hipparcos entry over both staying the primary\'s', () => {
    const a = assignment({
      pairs: [row('AB', 1.5, 90)],
      idx: { srcToAstrometry: astrometryMap([biAstro('1', 0, 0), biAstro('2', 1.5, 0)]), hip2: hip2At(hip2(7, 0.7, 0)) },
    });
    expect(a.admit(WDS, 'A', { gaia: '1', hip: 7 })).toEqual({ kind: 'own' });
    expect(a.admit(WDS, 'B', { gaia: '2', hip: null })).toEqual({ kind: 'own' });
    expect(a.admit(WDS, 'B', { gaia: '1', hip: null })).toMatchObject({ kind: 'refused', owner: { letter: 'A' } });
    expect(a.admit(WDS, 'B', { gaia: '2', hip: 7 })).toMatchObject({ kind: 'own_source_only', owner: { letter: 'A', rank: 'blend_primary' } });
  });

  it('gives a single Hipparcos entry nearest the secondary of a pair only Gaia splits to the primary', () => {
    const a = assignment({
      pairs: [row('AB', 1.5, 90)],
      idx: { srcToAstrometry: astrometryMap([biAstro('1', 0, 0), biAstro('2', 1.5, 0)]), hip2: hip2At(hip2(7, 1.4, 0)) },
    });
    expect(owner(a.hipOwner(WDS, 7))).toMatchObject({ letter: 'A', rank: 'blend_primary' });
  });

  it('splits a companion off an unsplit pair written as a compound (AB,C)', () => {
    const a = assignment({
      pairs: [row('AB', 0.2, 10), row('AB,C', 1.6, 180)],
      idx: { srcToAstrometry: astrometryMap([biAstro('1', 0, 0), biAstro('2', 0, -1.6)]) },
    });
    expect(letters(a, '1', '2').map((o) => o?.letter)).toEqual(['A', 'C']);
    expect(a.admit(WDS, 'B', { gaia: '1', hip: null })).toEqual({ kind: 'blend_copy', from: 'A' });
  });

  it('leaves two stars over one unsplit pair undecided where no offset tells them apart and SIMBAD is silent', () => {
    const over = { pairs: [row('AB', 0.5, 90)], idx: { srcToAstrometry: astrometryMap([biAstro('1', 0, 0), biAstro('2', 0, 0.8)]) } };
    expect(assignment(over).sourceOwner(WDS, '2')).toEqual({ kind: 'undecided' });
    expect(letters(assignment({ ...over, simbadWdsXids: xids('1', '2') }), '1', '2').map((o) => [o?.letter, o?.rank]))
      .toEqual([['A', 'simbad'], ['B', 'simbad']]);
  });

  it('gives one star over an unsplit pair to its primary, or to the member SIMBAD names', () => {
    const over = { pairs: [row('AB', 0.8, 90)], idx: { srcToAstrometry: astrometryMap([biAstro('1', 0.8, 0)]) } };
    expect(owner(assignment(over).sourceOwner(WDS, '1'))).toMatchObject({ letter: 'A', rank: 'blend_primary' });
    const named = assignment({ ...over, simbadWdsXids: new Map([[componentKey(WDS, 'B'), xid(WDS, 'B', '1')]]) });
    expect(owner(named.sourceOwner(WDS, '1'))).toMatchObject({ letter: 'B', rank: 'simbad' });
  });

  it('reads a compound SIMBAD lists over one unsplit star as its primary (γ And BC)', () => {
    const a = assignment({
      pairs: [row('A,BC', 9.5, 63, { precise: null }), row('BC', 0.4, 117, { precise: null })],
      simbadWdsXids: new Map([[componentKey(WDS, 'BC'), xid(WDS, 'BC', '5')]]),
    });
    expect(owner(a.sourceOwner(WDS, '5'))).toMatchObject({ letter: 'B', rank: 'simbad' });
    expect([a.starOf(WDS, 'B'), a.starOf(WDS, 'C')]).toEqual([{ source: '5', rank: 'simbad' }, null]);
  });

  it('never blends a pair WDS prints as wider than its ρ column (θ, no ρ)', () => {
    const a = assignment({ pairs: [row('AC', null, 208)], idx: { srcToAstrometry: astrometryMap([biAstro('1', 0, 0)]) } });
    expect(a.admit(WDS, 'C', { gaia: '1', hip: null })).toMatchObject({ kind: 'refused', owner: { letter: 'A' } });
  });

  it('leaves a system alone where each letter already has a star', () => {
    const a = assignment({
      pairs: [row('AB', 3, 270)], simbadWdsXids: xids('1', '2'),
      idx: { srcToAstrometry: astrometryMap([biAstro('1', 0, 0), biAstro('2', 3, 0)]) },
    });
    expect(letters(a, '1', '2').map((o) => o?.letter)).toEqual(['A', 'B']);
  });
});

describe('where the Gliese catalogue letters a pair', () => {
  /** Gl 65: WDS's last measure, 0.5″ near periastron, fits no offset between the stars, and its coordinate is nearer B. */
  const over = (rho: number, gls: readonly [string, string], simbadWdsXids: AssignmentInputs['simbadWdsXids'] = new Map()) => assignment({
    pairs: [row('AB', rho, 208)], simbadWdsXids,
    idx: {
      srcToAstrometry: astrometryMap([biAstro('1', 2.5, 0), biAstro('2', 0, 1.6)]),
      manifestDesignations: { bySource: new Map([['1', { tyc: null, gl: gls[0] }], ['2', { tyc: null, gl: gls[1] }]]), byHip: new Map() },
    },
  });
  const letters = (a: ReturnType<typeof assignment>) => ['A', 'B'].map((l) => a.starOf(WDS, l));

  it('gives each letter the star its number letters, where no measurement tells them apart', () => {
    const a = over(0.5, ['Gl 65A', 'Gl 65B']);
    expect(letters(a)).toEqual([{ source: '1', rank: 'gliese_letter' }, { source: '2', rank: 'gliese_letter' }]);
    expect(a.admit(WDS, 'A', { gaia: '2', hip: null }).kind).toBe('refused');
  });

  it('reads no letters off two numbers, a pair wider than Gaia\'s blend, or a star SIMBAD letters', () => {
    expect(letters(over(0.5, ['Gl 65A', 'Gl 66B']))).toEqual([null, null]);
    expect(letters(over(46, ['Gl 65A', 'Gl 65B']))).toEqual([null, null]);
    const listed = over(0.5, ['Gl 65A', 'Gl 65B'], new Map([[componentKey(WDS, 'H'), xid(WDS, 'H', '1')]]));
    expect(letters(listed).map((k) => k?.rank ?? null)).not.toContain('gliese_letter');
  });
});

describe('hipOwner', () => {
  it('confirms Hipparcos\'s reference letter where its tight cross-match lands on that letter', () => {
    const a = assignment({
      idx: {
        hipToGaia: new Map([[7, '1']]), hipMatchArcsec: new Map([[7, 0.01]]), hipReferenceComponent: new Map([[7, 'A']]),
        srcToAstrometry: astrometryMap([biAstro('1', 0.05, 0)]),
      },
    });
    expect(owner(a.hipOwner(WDS, 7))).toEqual({ letter: 'A', rank: 'hipparcos_reference', confirmed: true });
  });

  it('lets the position decide where it lands on another letter than Hipparcos printed', () => {
    const a = assignment({ idx: { hipReferenceComponent: new Map([[7, 'B']]), hip2: hip2At(hip2(7, 0, 0.1)) } });
    expect(owner(a.hipOwner(WDS, 7))).toEqual({ letter: 'A', rank: 'position', confirmed: true });
  });

  it('lets a position on another letter\'s unsplit star overrule the printed letter (θ¹ Ori A, HIP 26220)', () => {
    const a = assignment({
      pairs: [row('Aa,Ab', 0.2, 13), row('AB', 8.8, 32)],
      idx: { hipReferenceComponent: new Map([[7, 'B']]), hip2: hip2At(hip2(7, 0.03, 0.1)) },
    });
    expect(owner(a.hipOwner(WDS, 7))).toMatchObject({ letter: 'A', rank: 'position' });
  });

  it('reads the reference letter off the WDS pair Hipparcos\'s ρ / θ match, straight or reversed', () => {
    const pairs = [row('AB', 5, 90, { precise: null }), row('AC', 30, 10, { precise: null })];
    const straight = assignment({ pairs, idx: { hipReferenceComponent: new Map([[7, { letter: 'A', offset: { rhoArcsec: 5.1, thetaDeg: 95 } }]]) } });
    expect(owner(straight.hipOwner(WDS, 7))).toEqual({ letter: 'A', rank: 'hipparcos_geometry', confirmed: true });
    const reversed = assignment({ pairs, idx: { hipReferenceComponent: new Map([[7, { letter: 'A', offset: { rhoArcsec: 5, thetaDeg: 270 } }]]) } });
    expect(owner(reversed.hipOwner(WDS, 7))).toEqual({ letter: 'B', rank: 'hipparcos_geometry', confirmed: true });
  });

  it('predicts the pair at Hipparcos\'s epoch from its visual ORB6 orbit', () => {
    const orbit = orb6Entry({
      wdsId: WDS, components: 'AB', pVal: 100, pUnit: 'y', aVal: 1, aUnit: 'a', e: 0, iDeg: 0,
      nodeDeg: 0, periastronDeg: 0, t0Val: 1991.25, t0Unit: 'y', grade: 2,
    });
    const a = assignment({
      pairs: [row('AB', 1, 90, { precise: null })], orb6: [orbit],
      idx: { hipReferenceComponent: new Map([[7, { letter: 'A', offset: { rhoArcsec: 1, thetaDeg: 0 } }]]) },
    });
    expect(owner(a.hipOwner(WDS, 7))).toEqual({ letter: 'A', rank: 'hipparcos_geometry', confirmed: true });
  });

  it('keeps the printed letter, unconfirmed, where no measurement speaks', () => {
    const a = assignment({ pairs: [row('AB', 5, 90, { precise: null })], idx: { hipReferenceComponent: new Map([[7, 'B']]) } });
    expect(owner(a.hipOwner(WDS, 7))).toEqual({ letter: 'B', rank: 'hipparcos_letter', confirmed: false });
  });

  it('places a single-star entry by its position, and over an unsplit pair on the pair\'s primary', () => {
    expect(owner(assignment({ idx: { hip2: hip2At(hip2(7, 5, 0)) } }).hipOwner(WDS, 7)))
      .toEqual({ letter: 'B', rank: 'position', confirmed: true });
    expect(owner(assignment({ pairs: [row('AB', 0.4, 90)], idx: { hip2: hip2At(hip2(7, 0.2, 0)) } }).hipOwner(WDS, 7)))
      .toEqual({ letter: 'A', rank: 'blend_primary', confirmed: true });
  });

  it('gives each of two Hipparcos entries on one close pair the letter SIMBAD names (11398-6329)', () => {
    const a = assignment({
      pairs: [row('AB', 1.8, 82)],
      simbadWdsXids: new Map([[componentKey(WDS, 'A'), xid(WDS, 'A', null, 7)], [componentKey(WDS, 'B'), xid(WDS, 'B', null, 8)]]),
      idx: { hip2: hip2At(hip2(7, 0, 0), hip2(8, 1.7, 0.2)) },
    });
    expect([7, 8].map((hip) => owner(a.hipOwner(WDS, hip))?.letter)).toEqual(['A', 'B']);
  });

  it('is undecided with no witness', () => {
    expect(assignment().hipOwner(WDS, 7)).toEqual({ kind: 'undecided' });
  });
});

describe('admit', () => {
  const srcs = astrometryMap([biAstro('1', 0, 0), biAstro('2', 5, 0)]);

  it('gives the companion of an unsplit pair only a copy of a star no witness decides (00155-1608 B)', () => {
    const a = assignment({ pairs: [row('AB', 0.2, 90, { precise: null })], idx: { hipReferenceComponent: new Map([[7, 'A']]) } });
    expect(a.sourceOwner(WDS, '99')).toEqual({ kind: 'undecided' });
    expect(a.admit(WDS, 'A', { gaia: '99', hip: 7 })).toEqual({ kind: 'own' });
    expect(a.admit(WDS, 'B', { gaia: '99', hip: 7 })).toEqual({ kind: 'blend_copy', from: 'A' });
    expect(a.admit(WDS, 'B', { gaia: '99', hip: null })).toEqual({ kind: 'blend_copy', from: 'A' });
  });

  it('admits a letter\'s own star, and an undecided one', () => {
    const a = assignment({ idx: { srcToAstrometry: srcs } });
    expect(a.admit(WDS, 'A', { gaia: '1', hip: null })).toEqual({ kind: 'own' });
    expect(a.admit(WDS, 'Aa', { gaia: '1', hip: null })).toEqual({ kind: 'own' });
    expect(a.admit(WDS, 'B', { gaia: '99', hip: null })).toEqual({ kind: 'own' });
  });

  it('gives a compound its primary\'s star and refuses its other member\'s once Gaia splits them (00033+5332 AB,C)', () => {
    const a = assignment({ pairs: [row('AB', 5, 90), row('AB,C', 60, 0)], idx: { srcToAstrometry: srcs } });
    expect(a.admit(WDS, 'AB', { gaia: '1', hip: null })).toEqual({ kind: 'own' });
    expect(a.admit(WDS, 'AB', { gaia: '2', hip: null })).toMatchObject({ kind: 'refused', owner: { letter: 'B' } });
  });

  it('refuses another resolved letter\'s star, naming the owner', () => {
    const a = assignment({ idx: { srcToAstrometry: srcs } });
    expect(a.admit(WDS, 'B', { gaia: '1', hip: null }))
      .toEqual({ kind: 'refused', owner: { letter: 'A', rank: 'position', confirmed: true }, id: 'gaia' });
  });

  it('gives a companion inside the primary\'s unsplit star only a copy of it', () => {
    const a = assignment({ pairs: [row('AB', 0.5, 90), row('Aa,Ab', null, null)], idx: { srcToAstrometry: astrometryMap([biAstro('1', 0, 0)]) } });
    expect(a.admit(WDS, 'B', { gaia: '1', hip: null })).toEqual({ kind: 'blend_copy', from: 'A' });
    expect(a.admit(WDS, 'Ab', { gaia: '1', hip: null })).toEqual({ kind: 'blend_copy', from: 'A' });
  });

  it('keeps a letter\'s own source when only the HIP beside it is another letter\'s', () => {
    const a = assignment({ idx: { srcToAstrometry: srcs, hip2: hip2At(hip2(7, 0, 0)) } });
    expect(a.admit(WDS, 'B', { gaia: '2', hip: 7 }))
      .toEqual({ kind: 'own_source_only', owner: { letter: 'A', rank: 'position', confirmed: true } });
  });

  it('keeps the HIP on the one Gaia star over an unsplit pair, whichever member Hipparcos names (23191+4855 Aa)', () => {
    const a = assignment({
      pairs: [row('AB', 0.5, 90)],
      idx: { srcToAstrometry: astrometryMap([biAstro('1', 0, 0)]), hip2: hip2At(hip2(7, 0.5, 0)), hipReferenceComponent: new Map([[7, 'B']]) },
    });
    expect(owner(a.hipOwner(WDS, 7))?.letter).toBe('B');
    expect(a.admit(WDS, 'A', { gaia: '1', hip: 7 })).toEqual({ kind: 'own' });
    expect(a.sourceOwner(WDS, '99')).toEqual({ kind: 'undecided' });
    expect(a.admit(WDS, 'A', { gaia: '99', hip: 7 })).toEqual({ kind: 'own' });
    expect(a.admit(WDS, 'B', { gaia: '99', hip: 7 })).toEqual({ kind: 'blend_copy', from: 'A' });
  });

  it('keeps a HIP off the companion where SIMBAD, not an offset, tells two stars of one group apart (53 Aqr B)', () => {
    const a = assignment({
      pairs: [row('AB', 1.3, 90)], simbadWdsXids: new Map([[componentKey(WDS, 'A'), xid(WDS, 'A', '1')], [componentKey(WDS, 'B'), xid(WDS, 'B', '2')]]),
      idx: { srcToAstrometry: astrometryMap([biAstro('1', 0, 0), biAstro('2', 0, 1.3)]), hip2: hip2At(hip2(7, 0, 0)), hipReferenceComponent: new Map([[7, 'A']]) },
    });
    expect(a.admit(WDS, 'B', { gaia: '2', hip: 7 })).toMatchObject({ kind: 'own_source_only', owner: { letter: 'A' } });
    expect(a.admit(WDS, 'A', { gaia: '1', hip: 7 })).toEqual({ kind: 'own' });
  });

  it('refuses a sub-letter its neighbour\'s star where its own line\'s is known (TV Crt Ba)', () => {
    const a = assignment({
      pairs: [row('AB', 0.3, 9), row('Ba,Bb', 0, 281)],
      simbadWdsXids: new Map([[componentKey(WDS, 'A'), xid(WDS, 'A', '1')], [componentKey(WDS, 'B'), xid(WDS, 'B', '2')]]),
      idx: { srcToAstrometry: astrometryMap([biAstro('1', 0, 0), biAstro('2', 0.6, 0)]) },
    });
    expect([a.starOf(WDS, 'B'), a.starOf(WDS, 'Ba')]).toEqual([{ source: '2', rank: 'simbad' }, null]);
    expect(a.admit(WDS, 'Ba', { gaia: '1', hip: null })).toMatchObject({ kind: 'refused', owner: { letter: 'A' } });
    expect(a.admit(WDS, 'Bb', { gaia: '2', hip: null })).toEqual({ kind: 'blend_copy', from: 'B' });
    expect(a.admit(WDS, 'Ab', { gaia: '2', hip: null })).toMatchObject({ kind: 'refused', owner: { letter: 'B' } });
  });

  it('refuses the whole star where the source is another letter\'s, or no one\'s beside a foreign HIP', () => {
    const a = assignment({ idx: { srcToAstrometry: srcs, hip2: hip2At(hip2(7, 0, 0)) } });
    expect(a.admit(WDS, 'B', { gaia: '1', hip: 7 })).toMatchObject({ kind: 'refused', id: 'gaia' });
    expect(a.admit(WDS, 'B', { gaia: '99', hip: 7 })).toMatchObject({ kind: 'refused', id: 'hip' });
  });
});
