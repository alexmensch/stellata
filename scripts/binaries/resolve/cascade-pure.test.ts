import { describe, expect, it } from 'vitest';

import { componentKey, pairRowKey } from '../component-tokens-pure';
import { orb6Entry, wdsPair } from '../../wds/wds-fixture';
import type { Orb6Entry, WdsPair } from '../../wds/wds-pure';
import { groupOrb6ByPair } from '../orbits/catalog-elements-pure';
import {
  resolveViaCcdm, resolveViaOrb6, resolveViaPosition, resolveViaSimbad,
} from './cascade-pure';
import { componentsOf, resolveViaOf, unresolvedComponent, type DecomposedPair } from './components-pure';
import { alone, astrometryMap, binderOver, decomposed, hip2At, indices, lone, pairAt, ids, resolved, starAt, xid } from './resolve-fixture';
import type { KnownStar } from './assignment/star-assignment-pure';
import { gaia5pRow } from '../load/load-fixture';
import { OWN, inheritedFrom } from '../multiples-record-pure';

const orb6 = (wdsId: string, components: string, hip: number | null): Orb6Entry =>
  orb6Entry({ wdsId, components, hip, grade: 5 });

describe('resolveViaOrb6', () => {
  const unbound = (pair: WdsPair): DecomposedPair => {
    const [p, q] = pair.components.includes(',') ? pair.components.split(',') : [pair.components[0], pair.components.slice(1)];
    return { pair, tokens: [p, q], primary: unresolvedComponent(pair, p, true), secondary: unresolvedComponent(pair, q, false) };
  };
  const run = (
    pair: WdsPair, entries: Orb6Entry[], idx: ReturnType<typeof indices>,
    xids: Parameters<typeof binderOver>[2] = new Map(),
  ) => {
    const { binder, refusals } = binderOver([pair], idx, xids);
    const r = resolveViaOrb6([unbound(pair)], groupOrb6ByPair(entries), idx, binder);
    return { primary: r.pairs[0].primary, secondary: r.pairs[0].secondary, refused: r.refused, refusals };
  };

  it('binds the primary through ORB6\'s HIP and the Gaia cross-walk', () => {
    const pair = wdsPair({ wdsId: '06451-1643', components: 'AB' });
    const { primary } = run(pair, [orb6('06451-1643', 'AB', 32349)], indices({ hipToGaia: new Map([[32349, '2947050466531873024']]) }));
    expect(resolveViaOf(primary)).toBe('orb6_hip');
    expect(primary.gaia?.value).toBe('2947050466531873024');
  });

  it('never fires orb6_hip for a secondary', () => {
    const pair = wdsPair({ components: 'AB' });
    const { secondary } = run(pair, [orb6(pair.wdsId, 'AB', 100)], indices({ hipToGaia: new Map([[100, '999']]) }));
    expect(resolveViaOf(secondary)).toBe('unresolved');
  });

  it('falls to the manifest\'s derived source when the cross-walk misses the ORB6 HIP', () => {
    const pair = wdsPair({ components: 'AB' });
    const { primary } = run(pair, [orb6(pair.wdsId, 'AB', 42)], indices({ hipToManifestGaia: new Map([[42, '12345']]) }));
    expect(resolveViaOf(primary)).toBe('manifest_hip');
    expect(primary.gaia?.value).toBe('12345');
  });

  it('refuses a source the assignment gives another letter, keeping the HIP it does not (53 Aqr)', () => {
    const pair = wdsPair({ wdsId: '22266-1645', components: 'AB', precise: null });
    const idx = indices({ hipToManifestGaia: new Map([[110778, '2595463996992115840']]) });
    const xids = new Map([[componentKey('22266-1645', 'B'), xid('22266-1645', 'B', '2595463996992115840')]]);
    const { primary, refusals } = run(pair, [orb6(pair.wdsId, 'AB', 110778)], idx, xids);
    expect(resolveViaOf(primary)).toBe('unresolved');
    expect(primary.hip?.value).toBe(110778);
    expect(refusals).toEqual([{
      gate: 'star_of_other_letter', pair, component: 'A', gaia: '2595463996992115840', hip: 110778,
      owner: { letter: 'B', rank: 'simbad', confirmed: true }, route: 'manifest_hip',
    }]);
  });

  it('is unresolved with no HIP signal', () => {
    const { primary } = run(wdsPair({ components: 'AB' }), [], indices({ hipToGaia: new Map([[1, '1']]) }));
    expect([resolveViaOf(primary), primary.gaia]).toEqual(['unresolved', null]);
  });

  it('drops an ORB6 HIP whose position is far off the pair coord, HIP and all, refusing it once (ε Equ)', () => {
    const pair = wdsPair({ wdsId: '20591+0418', components: 'Aa,Ab', precise: { raDeg: 315.0, decDeg: 4.3 } });
    const idx = indices({
      hipToGaia: new Map([[103579, '2018523585846555648']]),
      hip2: hip2At({ hip: 103579, ra: 315.4, dec: 44.1 }),
    });
    const twice = [orb6(pair.wdsId, 'Aa,Ab', 103579), orb6(pair.wdsId, 'Aa,Ab', 103579)];
    const { primary, refused } = run(pair, twice, idx);
    expect([primary.gaia, primary.hip]).toEqual([null, null]);
    expect(refused).toEqual([{ gate: 'orb6_hip_off_coord', pair, component: 'Aa', hip: 103579 }]);
  });

  const sirius = indices({
    hipToGaia: new Map([[32349, '2947050466531873024']]),
    hip2: hip2At({ hip: 32349, ra: 101.3, dec: -16.7 }),
  });

  it.each([
    ['sitting on the pair coord', { raDeg: 101.3, decDeg: -16.7 }, sirius],
    ['when the pair has no precise coord', null, sirius],
    ['whose position is unknown', { raDeg: 101.3, decDeg: -16.7 }, indices({ hipToGaia: new Map([[32349, '2947050466531873024']]) })],
  ])('trusts an ORB6 HIP %s', (_case, precise, idx) => {
    const pair = wdsPair({ wdsId: '06451-1643', components: 'AB', precise });
    expect(resolveViaOf(run(pair, [orb6(pair.wdsId, 'AB', 32349)], idx).primary)).toBe('orb6_hip');
  });

  it('prefers the cross-walk to a disagreeing manifest source', () => {
    const pair = wdsPair({ components: 'AB' });
    const { primary } = run(pair, [orb6(pair.wdsId, 'AB', 10)], indices({ hipToGaia: new Map([[10, '100']]), hipToManifestGaia: new Map([[10, '999']]) }));
    expect(ids(primary)).toMatchObject({ resolveVia: 'orb6_hip', gaiaSourceId: '100', hip: 10 });
  });

  it('keeps an unresolved primary\'s ORB6 HIP for Stage 3', () => {
    const pair = wdsPair({ wdsId: '06451-1643', components: 'AB' });
    const { primary } = run(pair, [orb6Entry({ wdsId: pair.wdsId, components: 'AB', hip: 32349, grade: 5 })], indices());
    expect([resolveViaOf(primary), primary.hip?.value]).toEqual(['unresolved', 32349]);
  });
});

describe('groupOrb6ByPair', () => {
  it('keys strictly on the components field', () => {
    const ab = orb6('X', 'AB', 1);
    const ac = orb6('X', 'AC', 2);
    const sys = orb6('X', '', 3);
    const grouped = groupOrb6ByPair([ab, ac, sys]);
    expect(grouped.get(pairRowKey('X', 'AB'))).toEqual([ab]);
    expect(grouped.get(pairRowKey('X', 'AC'))).toEqual([ac]);
    expect(grouped.get(pairRowKey('X', ''))).toEqual([sys]);
  });
});

describe('resolveViaSimbad', () => {
  const one = (wdsId: string, comp: string, x: ReturnType<typeof xid>) => new Map([[componentKey(wdsId, comp), x]]);
  const run = (c: ReturnType<typeof resolved>, xids: ReturnType<typeof one> | Map<never, never>) => lone(resolveViaSimbad([alone(c)], xids, binderOver().binder))[0];

  it('binds gaia and HIP when SIMBAD carries both', () => {
    const r = run(resolved({ wdsId: '00491+5749', discoverer: 'STF   60' }), one('00491+5749', 'A', xid('00491+5749', 'A', '425040000962559616', 3821)));
    expect(ids(r)).toMatchObject({ resolveVia: 'simbad_xid', gaiaSourceId: '425040000962559616', hip: 3821 });
    expect([r.gaia?.origin, r.hip?.origin]).toEqual([OWN, OWN]);
  });

  it('binds the HIP alone when SIMBAD has no DR3 source (α Cen A)', () => {
    const r = run(resolved({ wdsId: '14396-6050', discoverer: 'RHD   1' }), one('14396-6050', 'A', xid('14396-6050', 'A', null, 71683)));
    expect(ids(r)).toMatchObject({ resolveVia: 'unresolved', gaiaSourceId: null, hip: 71683 });
  });

  it('leaves an already-bound component alone', () => {
    const r = run(resolved({ wdsId: 'X', discoverer: 'D', gaiaSourceId: '42', resolveVia: 'orb6_hip', hip: 99 }), one('X', 'A', xid('X', 'A', '999', 999)));
    expect(ids(r)).toMatchObject({ resolveVia: 'orb6_hip', gaiaSourceId: '42', hip: 99 });
  });

  it('does not override a HIP already carried', () => {
    const r = run(resolved({ wdsId: 'X', discoverer: 'D', hip: 32349 }), one('X', 'A', xid('X', 'A', null, 99)));
    expect(ids(r)).toMatchObject({ resolveVia: 'unresolved', hip: 32349 });
  });

  it('skips a component SIMBAD does not list', () => {
    expect(ids(run(resolved({ wdsId: 'X', discoverer: 'D' }), new Map()))).toMatchObject({ resolveVia: 'unresolved', gaiaSourceId: null, hip: null });
  });

  it('returns new records and leaves its input as it was', () => {
    const input = [alone(resolved({ wdsId: 'X' }))];
    expect(lone(resolveViaSimbad(input, one('X', 'A', xid('X', 'A', '7')), binderOver().binder))[0].gaia?.value).toBe('7');
    expect(input[0].primary.gaia).toBeNull();
  });
});

/** Runs `pass` over the pairs with a binder whose assignment reads the same rows and indices. */
function through<R>(
  pairs: readonly DecomposedPair[], idx: ReturnType<typeof indices>,
  pass: (binder: ReturnType<typeof binderOver>['binder']) => R, xids: Parameters<typeof binderOver>[2] = new Map(),
) {
  const { binder, refusals } = binderOver(pairs.map((p) => p.pair), idx, xids);
  return { pairs: pass(binder), refusals };
}

describe('resolveViaCcdm', () => {
  const ccdm = (pairs: DecomposedPair[], idx: ReturnType<typeof indices>, xids: Parameters<typeof binderOver>[2] = new Map()) =>
    through(pairs, idx, (b) => resolveViaCcdm(pairs, idx, b) as DecomposedPair[], xids);

  it('binds the secondary to the CCDM sibling at its predicted position (α Cen)', () => {
    const pair = pairAt({ wdsId: '14396-6050', components: 'AB', ra: 100, dec: 0, rhoLast: 10, thetaLast: 0 });
    const idx = indices({
      hip2: hip2At({ hip: 71681, ra: 100, dec: 10 / 3600 }),
      hipToManifestGaia: new Map([[71681, '5877748442128924544']]),
      ccdm: [{ hip: 71683, ccdm: '14396-6050' }, { hip: 71681, ccdm: '14396-6050' }],
    });
    const { pairs: [r] } = ccdm([decomposed(pair, { primary: { hip: 71683 }, secondary: {} })], idx);
    expect(ids(r.secondary)).toMatchObject({ hip: 71681, gaiaSourceId: '5877748442128924544', resolveVia: 'ccdm_hip' });
    expect([r.primary.hip?.value, r.primary.gaia]).toEqual([71683, null]);
  });

  it('binds the primary to the one sibling near the pair coord', () => {
    const pair = pairAt({ wdsId: '00000+0000', components: 'AB', ra: 10, dec: 20 });
    const idx = indices({ hip2: hip2At({ hip: 42, ra: 10, dec: 20 }), ccdm: [{ hip: 42, ccdm: '00000+0000' }], hipToGaia: new Map([[42, '5000']]) });
    const { pairs: [r] } = ccdm([decomposed(pair, { primary: {} })], idx);
    expect(ids(r.primary)).toMatchObject({ hip: 42, gaiaSourceId: '5000', resolveVia: 'ccdm_hip' });
  });

  it('binds no secondary of a pair whose ρ overflowed', () => {
    const pair = pairAt({ wdsId: '14396-6050', components: 'AC', ra: 219.9021, dec: -60.834, rhoLast: null, thetaLast: 225 });
    const idx = indices({
      hip2: hip2At({ hip: 71681, ra: 219.9141, dec: -60.83948 }),
      hipToManifestGaia: new Map([[71681, '999']]),
      ccdm: [{ hip: 71683, ccdm: '14396-6050' }, { hip: 71681, ccdm: '14396-6050' }],
    });
    const { pairs: [r] } = ccdm([decomposed(pair, { secondary: {} })], idx);
    expect(ids(r.secondary)).toMatchObject({ gaiaSourceId: null, hip: null });
  });

  it('refuses a HIP whose position decides another letter, for both sides (Rigel)', () => {
    const ab = pairAt({ wdsId: '05145-0812', components: 'AB', ra: 100, dec: 0, rhoLast: 9.4, thetaLast: 180 });
    const bc = pairAt({ wdsId: '05145-0812', components: 'BC', ra: 100, dec: 0, rhoLast: 0.1, thetaLast: 30 });
    const idx = indices({ hip2: hip2At({ hip: 24436, ra: 100, dec: 0 }), ccdm: [{ hip: 24436, ccdm: '05145-0812' }], hipToGaia: new Map([[24436, '7777']]) });
    const { pairs: r, refusals } = ccdm([decomposed(ab), decomposed(bc, { primary: {}, secondary: {} })], idx);
    expect(ids(r[1].primary)).toMatchObject({ hip: null, gaiaSourceId: null, resolveVia: 'unresolved' });
    expect(ids(r[1].secondary)).toMatchObject({ hip: null, gaiaSourceId: null });
    expect(refusals.map((x) => [x.gate, x.component, x.hip, x.gate === 'star_of_other_letter' && x.owner.letter])).toEqual([
      ['star_of_other_letter', 'B', 24436, 'A'], ['star_of_other_letter', 'C', 24436, 'A'],
    ]);
  });

  it('gives a companion inside its primary\'s unsplit star only a copy of it (σ Ori)', () => {
    const pair = pairAt({ wdsId: '00000+0000', components: 'AB', ra: 100, dec: 0, rhoLast: 2, thetaLast: 180 });
    const idx = indices({ hip2: hip2At({ hip: 99, ra: 100, dec: -1.2 / 3600 }), ccdm: [{ hip: 99, ccdm: '00000+0000' }] });
    const { pairs: [r], refusals } = ccdm([decomposed(pair, { secondary: {} })], idx);
    expect(r.secondary.hip).toEqual({ value: 99, origin: inheritedFrom('A', 'blend') });
    expect(refusals).toHaveLength(0);
  });

  it('lets a HIP no measurement places stand', () => {
    const ab = pairAt({ wdsId: '00000+0000', components: 'AB', ra: 100, dec: 0, rhoLast: 2, thetaLast: 180 });
    const ac = pairAt({ wdsId: '00000+0000', components: 'AC', ra: 100, dec: 0, rhoLast: 2.4, thetaLast: 180 });
    const idx = indices({ hip2: hip2At({ hip: 99, ra: 100, dec: -2.2 / 3600 }), ccdm: [{ hip: 99, ccdm: '00000+0000' }] });
    const { pairs: r, refusals } = ccdm([decomposed(ab), decomposed(ac, { secondary: {} })], idx);
    expect(r[1].secondary.hip?.value).toBe(99);
    expect(refusals).toHaveLength(0);
  });

  it('skips a system with no CCDM candidates', () => {
    const pair = pairAt({ wdsId: 'UNKNOWN', components: 'AB', ra: 0, dec: 0 });
    const { pairs: [r] } = ccdm([decomposed(pair, { primary: {} })], indices());
    expect(ids(r.primary)).toMatchObject({ resolveVia: 'unresolved', gaiaSourceId: null });
  });

  it('PM-propagates a high-PM sibling\'s HIP2 position before matching', () => {
    const pair = pairAt({ wdsId: '00000+0000', components: 'AB', ra: 100, dec: 0 });
    const idx = indices({
      hip2: hip2At({ hip: 42, ra: 100 + 30 / 3600, dec: 0, pmRaMasyr: -3428.6, pmDeMasyr: 0 }),
      ccdm: [{ hip: 42, ccdm: '00000+0000' }],
      hipToGaia: new Map([[42, '5000']]),
    });
    const { pairs: [r] } = ccdm([decomposed(pair, { primary: {} })], idx);
    expect(ids(r.primary)).toMatchObject({ hip: 42, gaiaSourceId: '5000', resolveVia: 'ccdm_hip' });
  });

  it('prefers a carried HIP among the candidates over a position match', () => {
    const pair = pairAt({ wdsId: '00000+0000', components: 'AB', ra: 100, dec: 0 });
    const idx = indices({
      hip2: hip2At({ hip: 8, ra: 100, dec: 0 }, { hip: 9, ra: 100, dec: 0 }),
      hipToManifestGaia: new Map([[8, '8000'], [9, '9000']]),
      ccdm: [{ hip: 8, ccdm: '00000+0000' }, { hip: 9, ccdm: '00000+0000' }],
    });
    const { pairs: [r] } = ccdm([decomposed(pair, { primary: { hip: 9 } })], idx);
    expect(ids(r.primary)).toMatchObject({ hip: 9, gaiaSourceId: '9000', resolveVia: 'ccdm_hip' });
  });

  describe('a source SIMBAD gives another letter, where no position speaks (11221-2447 Ba)', () => {
    const wdsId = '11221-2447';
    const pair = pairAt({ wdsId, components: 'AB', ra: 100, dec: 0, rhoLast: 10, thetaLast: 0 });
    const aOwns = new Map([[componentKey(wdsId, 'A'), xid(wdsId, 'A', '1111')]]);
    const ccdmRows = [{ hip: 10, ccdm: wdsId }, { hip: 20, ccdm: wdsId }];
    const atB = (hip: number, dArcsec = 0) => ({ hip, ra: 100, dec: (10 + dArcsec) / 3600 });

    it('is refused, through the manifest or the cross-walk alike', () => {
      for (const source of ['hipToManifestGaia', 'hipToGaia'] as const) {
        const idx = indices({ hip2: hip2At(atB(20)), [source]: new Map([[20, '1111']]), ccdm: ccdmRows });
        const { pairs: [r], refusals } = ccdm([decomposed(pair, { secondary: {} })], idx, aOwns);
        expect(ids(r.secondary)).toMatchObject({ hip: null, gaiaSourceId: null, resolveVia: 'unresolved' });
        expect(refusals.map((x) => [x.component, x.hip])).toEqual([['B', 20]]);
      }
    });

    it('takes the next-nearest candidate instead', () => {
      const idx = indices({ hip2: hip2At(atB(20), atB(10, 3)), hipToManifestGaia: new Map([[20, '1111'], [10, '2222']]), ccdm: ccdmRows });
      const { pairs: [r] } = ccdm([decomposed(pair, { secondary: {} })], idx, aOwns);
      expect(ids(r.secondary)).toMatchObject({ hip: 10, gaiaSourceId: '2222', resolveVia: 'ccdm_hip' });
    });

    it('keeps a carried HIP but binds no source through it', () => {
      const idx = indices({ hip2: hip2At(atB(20)), hipToManifestGaia: new Map([[20, '1111']]), ccdm: ccdmRows });
      const { pairs: [r], refusals } = ccdm([decomposed(pair, { secondary: { hip: 20 } })], idx, aOwns);
      expect(ids(r.secondary)).toMatchObject({ hip: 20, gaiaSourceId: null, resolveVia: 'unresolved' });
      expect(refusals).toHaveLength(1);
    });
  });
});

describe('resolveViaPosition', () => {
  const position = (pairs: DecomposedPair[], stars: ReturnType<typeof starAt>[], idx = indices(), xids: Parameters<typeof binderOver>[2] = new Map()) =>
    through(pairs, idx, (b) => resolveViaPosition(pairs, stars, idx, b, { starOf: () => null }) as DecomposedPair[], xids);

  it('binds a primary to the manifest star at its coord', () => {
    const pair = pairAt({ components: 'Ca,Cb', ra: 217.4296, dec: -62.6795 });
    const { pairs: [r] } = position([decomposed(pair, { primary: {} })], [starAt({ ra: 217.4296, dec: -62.6795, gaia: '5853498713190525696' })]);
    expect(ids(r.primary)).toMatchObject({ resolveVia: 'position_pm', gaiaSourceId: '5853498713190525696' });
    expect(r.primary.gaia?.origin).toEqual(OWN);
  });

  it('tags a star held where it was measured position_nopm', () => {
    const pair = pairAt({ components: 'AB', ra: 100, dec: 0 });
    const { pairs: [r] } = position([decomposed(pair, { primary: {} })], [starAt({ ra: 100, dec: 0, gaia: '7', placedBy: 'held_where_measured' })]);
    expect(ids(r.primary)).toMatchObject({ resolveVia: 'position_nopm', gaiaSourceId: '7' });
  });

  it('binds a secondary at its predicted position', () => {
    const pair = pairAt({ components: 'AB', ra: 100, dec: 0, rhoLast: 360, thetaLast: 0 });
    const stars = [starAt({ ra: 100, dec: 0, gaia: '111' }), starAt({ ra: 100, dec: 0.1, gaia: '222' })];
    const { pairs: [r] } = position([decomposed(pair, { primary: {}, secondary: {} })], stars);
    expect(r.primary.gaia?.value).toBe('111');
    expect(ids(r.secondary)).toMatchObject({ gaiaSourceId: '222', resolveVia: 'position_pm' });
  });

  it('proposes no star it has just found for the primary, on any row naming that primary (10455-2502)', () => {
    const at = (components: string) => pairAt({ wdsId: '10455-2502', discoverer: 'I 502', components, ra: 100, dec: 0, rhoLast: 0.4, thetaLast: 0, dateLast: 2000 });
    const { pairs } = position(['AB', 'AC'].map((c) => decomposed(at(c), { primary: {}, secondary: {} })), [starAt({ ra: 100, dec: 0, gaia: '7' })],
      indices({ srcToAstrometry: astrometryMap([gaia5pRow({ sourceId: '7', raDeg: 100, decDeg: 0, pmraMasyr: 0, pmdecMasyr: 0 })]) }));
    expect(pairs.map((p) => [p.primary.gaia?.value, p.secondary.gaia])).toEqual([['7', null], ['7', null]]);
  });

  it('proposes the primary\'s star where the match found another, which the assignment refused (02039+4220 BC)', () => {
    const pair = pairAt({ wdsId: '02039+4220', components: 'BC', ra: 100, dec: 0, rhoLast: 0.4, thetaLast: 0, dateLast: 2000, magSec: 14 });
    const xids = new Map([[componentKey('02039+4220', 'A'), xid('02039+4220', 'A', '111')]]);
    const [aDeg, bDeg] = [-1.5 / 3600, 1.9 / 3600];
    const stars = [starAt({ ra: 100, dec: aDeg, gaia: '111', gMag: 2 }), starAt({ ra: 100, dec: bDeg, gaia: '8' })];
    const idx = indices({ srcToAstrometry: astrometryMap([gaia5pRow({ sourceId: '8', raDeg: 100, decDeg: bDeg, pmraMasyr: 0, pmdecMasyr: 0 })]) });
    const { pairs: [r], refusals } = through([decomposed(pair, { primary: {}, secondary: {} })], idx, (b) =>
      resolveViaPosition([decomposed(pair, { primary: {}, secondary: {} })], stars, idx, b, { starOf: () => ({ source: '8', rank: 'position' }) }) as DecomposedPair[], xids);
    expect(refusals.map((x) => x.component)).toEqual(['B']);
    expect(r.secondary.gaia?.value).toBe('8');
  });

  it('looks for a companion off the star its primary holds on another row, or the assignment gives it (06579-4417)', () => {
    const at = (components: string, over = {}) => pairAt({ wdsId: '06579-4417', components, ra: 100, dec: 0, ...over });
    const bc = decomposed(at('BC', { ra: 100, dec: 0, rhoLast: 30, thetaLast: 0, dateLast: 2000 }), { primary: {}, secondary: {} });
    const b = astrometryMap([gaia5pRow({ sourceId: '7', raDeg: 100, decDeg: 1, pmraMasyr: 0, pmdecMasyr: 0 })]);
    const stars = [starAt({ ra: 100, dec: 1 + 30 / 3600, gaia: '8' })];
    const run = (pairs: DecomposedPair[], starOf: () => KnownStar | null) => through(pairs, indices({ srcToAstrometry: b }), (binder) =>
      resolveViaPosition(pairs, stars, indices({ srcToAstrometry: b }), binder, { starOf }) as DecomposedPair[]).pairs.at(-1)!.secondary.gaia?.value;
    const ab = decomposed(at('AB'), { secondary: { gaiaSourceId: '7' } });
    expect([run([ab, bc], () => null), run([bc], () => ({ source: '7', rank: 'position' })), run([bc], () => null)]).toEqual(['8', '8', undefined]);
  });

  it('binds no ρ = 0 secondary to its primary\'s star: the primary\'s source would bind to it too', () => {
    const pair = pairAt({ components: 'AB', ra: 100, dec: 0, rhoLast: 0, thetaLast: 0 });
    const { pairs: [r] } = position([decomposed(pair, { primary: {}, secondary: {} })], [starAt({ ra: 100, dec: 0, gaia: '111' })]);
    expect(r.primary.gaia?.value).toBe('111');
    expect([r.secondary.gaia, r.secondary.hip]).toEqual([null, null]);
  });

  it('refuses a secondary\'s match onto a source the assignment gives its primary (00030+0723 C)', () => {
    const pair = pairAt({ wdsId: '00030+0723', components: 'AC', ra: 100, dec: 0, rhoLast: 83.5, thetaLast: 0 });
    const xids = new Map([[componentKey('00030+0723', 'A'), xid('00030+0723', 'A', '111')]]);
    const { pairs: [r], refusals } = position([decomposed(pair, { secondary: {} })], [starAt({ ra: 100, dec: 83.5 / 3600, gaia: '111' })], indices(), xids);
    expect(r.secondary.gaia).toBeNull();
    expect(refusals.map((x) => [x.component, x.gate === 'star_of_other_letter' && x.owner.letter])).toEqual([['C', 'A']]);
  });

  it('leaves a bound component alone', () => {
    const pair = pairAt({ components: 'AB', ra: 100, dec: 0 });
    const { pairs: [r] } = position([decomposed(pair, { primary: { gaiaSourceId: '100', resolveVia: 'orb6_hip' } })], [starAt({ ra: 100, dec: 0, gaia: '999' })]);
    expect(ids(r.primary)).toMatchObject({ resolveVia: 'orb6_hip', gaiaSourceId: '100' });
  });

  it('binds only the HIP when the matched star has no Gaia source', () => {
    const pair = pairAt({ components: 'AB', ra: 100, dec: 0 });
    const { pairs: [r] } = position([decomposed(pair, { primary: {} })], [starAt({ ra: 100, dec: 0, hip: 5 })]);
    expect(ids(r.primary)).toMatchObject({ resolveVia: 'unresolved', gaiaSourceId: null, hip: 5 });
  });

  it('refuses a star whose position decides another letter (Rigel\'s BC row on A\'s coordinate)', () => {
    const ad = pairAt({ wdsId: '05145-0812', components: 'AD', ra: 100, dec: 0, rhoLast: 30, thetaLast: 90 });
    const bc = pairAt({ wdsId: '05145-0812', components: 'BC', ra: 100, dec: 0, rhoLast: 0.1, thetaLast: 30 });
    const idx = indices({ hip2: hip2At({ hip: 24436, ra: 100, dec: 0 }) });
    const { pairs: r, refusals } = position([decomposed(ad), decomposed(bc, { primary: {} })], [starAt({ ra: 100, dec: 0, hip: 24436 })], idx);
    expect(ids(r[1].primary)).toMatchObject({ hip: null, gaiaSourceId: null, resolveVia: 'unresolved' });
    expect(refusals.map((x) => [x.component, x.hip])).toEqual([['B', 24436]]);
  });

  it('predicts no secondary position when ρ overflowed', () => {
    const pair = pairAt({ wdsId: 'X', components: 'AC', ra: 100, dec: 0, rhoLast: null, thetaLast: 225 });
    const { pairs: [r] } = position([decomposed(pair, { secondary: {} })], [starAt({ ra: 99.96, dec: -0.04, gaia: '777' })]);
    expect(ids(r.secondary)).toMatchObject({ resolveVia: 'unresolved', gaiaSourceId: null });
  });

  it('records the matched star\'s HIP', () => {
    const pair = pairAt({ components: 'AB', ra: 100, dec: 0 });
    const { pairs } = position([decomposed(pair, { primary: {} })], [starAt({ ra: 100, dec: 0, hip: 99, gaia: '42' })]);
    expect(ids(componentsOf(pairs)[0])).toMatchObject({ gaiaSourceId: '42', hip: 99 });
  });
});
