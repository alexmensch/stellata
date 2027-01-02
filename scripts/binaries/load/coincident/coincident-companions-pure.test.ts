import { describe, expect, it } from 'vitest';

import { wdsPair } from '../../../wds/wds-fixture';
import type { WdsPair } from '../../../wds/wds-pure';
import { componentKey } from '../../component-tokens-pure';
import { FIXTURE, mscLookup } from '../load-fixture';
import { mscPairKey } from '../msc-pure';
import type { SimbadWdsXid } from '../simbad-pure';
import {
  atOnePlace, coincidenceCheck, companionEntry, coincidences, mergeOneStarEntries, parseCoincidentCompanions, xidsOnKeptLetters, type CuratedCoincidence,
} from './coincident-companions-pure';

const WDS = '08480+0308';
const entry = (components: string, over: Partial<WdsPair> = {}): WdsPair => (
  wdsPair({ wdsId: WDS, components, rhoLast: 4.0, thetaLast: 204, magPri: 9.3, magSec: 10.8, ...over })
);
const ab = entry('AB', { discoverer: 'BAL2347' });
const ac = entry('AC', { discoverer: 'DAM1485', magSec: 12.3 });
const elsewhere = entry('AD', { rhoLast: 9 });
const oneStar: CuratedCoincidence = { wdsId: WDS, first: companionEntry('AB')!, second: companionEntry('AC')!, verdict: 'one-star', magnitudesFrom: 'second', reason: 'why' };
const twoStars: CuratedCoincidence = { wdsId: WDS, first: companionEntry('AB')!, second: companionEntry('AC')!, verdict: 'two-stars', reason: 'why' };
const NO_MSC = mscLookup();
const MSC_BC = mscLookup({ pairMags: new Map([[mscPairKey(WDS, 'C', 'B'), { vmagPri: null, vmagSec: 14 }]]) });

const HEADER = 'wds_id\tfirst\tsecond\tverdict\tmagnitudes_from\treason';
const parse = (...rows: readonly string[]) => parseCoincidentCompanions(`${[HEADER, ...rows].join('\n')}\n`, FIXTURE);

describe('companionEntry', () => {
  it('carries the canonical letter beside the one multiples.tsv writes', () => {
    expect(companionEntry('Aa1,2')).toEqual({ components: 'Aa1,2', letter: 'Aa2', comp: '2' });
    expect(companionEntry('')).toBeNull();
  });
});

describe('parseCoincidentCompanions', () => {
  it('reads each verdict, a one-star row naming the entry its magnitudes come from', () => {
    expect(parse(`${WDS}\tAB\tAC\tone-star\tAC\twhy`, `${WDS}\tAE\tAF\tundecided\t\twhy`)).toEqual([
      oneStar, { wdsId: WDS, first: companionEntry('AE'), second: companionEntry('AF'), verdict: 'undecided', reason: 'why' },
    ]);
  });

  it.each([
    ['the later letter first', `${WDS}\tAC\tAB\ttwo-stars\t\twhy`, 'earlier companion letter'],
    ['magnitudes from neither entry', `${WDS}\tAB\tAC\tone-star\tAD\twhy`, 'names neither entry'],
    ['a one-star row with no magnitudes', `${WDS}\tAB\tAC\tone-star\t\twhy`, 'names neither entry'],
    ['magnitudes on a two-stars row', `${WDS}\tAB\tAC\ttwo-stars\tAB\twhy`, 'only a one-star row'],
    ['an unknown verdict', `${WDS}\tAB\tAC\tsame\t\twhy`, 'not one of'],
    ['no reason', `${WDS}\tAB\tAC\ttwo-stars\t\t`, 'reason'],
  ])('refuses %s', (_, row, message) => {
    expect(() => parse(row)).toThrow(message);
  });

  it.each([
    ['two rows merging into one entry', 'AB\tAD\tone-star\tAD'],
    ['a row merging into an entry another row drops', 'AC\tAD\tone-star\tAD'],
  ])('refuses %s', (_, second) => {
    expect(() => parse(`${WDS}\tAB\tAC\tone-star\tAC\twhy`, `${WDS}\t${second}\twhy`)).toThrow('another one-star row already merges');
  });

  it('refuses a pair listed twice', () => {
    const row = `${WDS}\tAB\tAC\ttwo-stars\t\twhy`;
    expect(() => parse(row, row)).toThrow('listed twice');
  });
});

describe('atOnePlace', () => {
  it('holds one printed step apart in separation or angle, and no farther', () => {
    expect(atOnePlace(ab, entry('AC', { rhoLast: 4.1 }))).toBe(true);
    expect(atOnePlace(ab, entry('AC', { thetaLast: 205 }))).toBe(true);
    expect(atOnePlace(ab, entry('AC', { rhoLast: 4.2 }))).toBe(false);
    expect(atOnePlace(ab, entry('AC', { thetaLast: 206 }))).toBe(false);
  });

  it('is a distance on the sky, so a close pair may differ by several degrees (03459+2552 B and C)', () => {
    const close = (components: string, thetaLast: number) => entry(components, { rhoLast: 1.6, thetaLast });
    expect(atOnePlace(close('AB', 274), close('AC', 277))).toBe(true);
    expect(atOnePlace(close('AB', 274), close('AC', 278))).toBe(false);
  });

  it('holds across north', () => {
    expect(atOnePlace(entry('AB', { thetaLast: 0 }), entry('AC', { thetaLast: 359 }))).toBe(true);
  });

  it('never holds for an entry with no measured place', () => {
    expect(atOnePlace(ab, entry('AC', { thetaLast: null }))).toBe(false);
    expect(atOnePlace(entry('AB', { rhoLast: null }), entry('AC', { rhoLast: null }))).toBe(false);
  });
});

describe('mergeOneStarEntries', () => {
  it('drops the later letter and ships the earlier on the magnitudes the verdict names', () => {
    const { pairs, merged } = mergeOneStarEntries([ab, elsewhere, ac], [oneStar], []);
    expect(pairs).toEqual([{ ...ab, magSec: 12.3 }, elsewhere]);
    expect(merged).toEqual([{ verdict: oneStar, dropped: ac, kept: { ...ab, magSec: 12.3 } }]);
    expect(mergeOneStarEntries([ab, ac], [{ ...oneStar, magnitudesFrom: 'first' }], []).pairs).toEqual([ab]);
  });

  it('leaves two stars and an undecided pair as they are', () => {
    expect(mergeOneStarEntries([ab, ac], [twoStars, { ...twoStars, verdict: 'undecided' }], [])).toEqual({ pairs: [ab, ac], merged: [] });
  });

  it('throws on a verdict the catalogues no longer bear out', () => {
    expect(() => mergeOneStarEntries([ab], [oneStar], [])).toThrow('0 AC entries');
    expect(() => mergeOneStarEntries([ab, entry('AC', { rhoLast: 9 })], [oneStar], [])).toThrow('no longer puts both entries at one place');
    expect(() => mergeOneStarEntries([ab, ac, entry('BC')], [oneStar], [])).toThrow('C is also named by WDS BC');
  });

  it.each(['AC', 'CD', 'C', 'Ca,Cb', 'BC,D', 'ABC'])('throws where another source files something under the dropped letter: %s', (components) => {
    expect(() => mergeOneStarEntries([ab, ac], [oneStar], [{ source: 'ORB6', wdsId: WDS, components }])).toThrow(`C is also named by ORB6 ${components}`);
  });

  it('passes over other letters and other systems', () => {
    const filed = [{ source: 'ORB6', wdsId: WDS, components: 'AB' }, { source: 'ORB6', wdsId: '00000+0000', components: 'AC' }];
    expect(mergeOneStarEntries([ab, ac], [oneStar], filed).merged).toHaveLength(1);
  });
});

describe('xidsOnKeptLetters', () => {
  const { merged } = mergeOneStarEntries([ab, ac], [oneStar], []);
  const xid = (component: string): SimbadWdsXid => ({ wdsId: WDS, component, simbadOid: 1, simbadMainId: 'X', gaiaSourceId: '5', hip: null });
  const keyed = (...xids: readonly SimbadWdsXid[]) => new Map(xids.map((x) => [componentKey(x.wdsId, x.component), x]));

  it('moves SIMBAD\'s object from the dropped letter to the kept one', () => {
    expect(xidsOnKeptLetters(keyed(xid('A'), xid('C')), merged)).toEqual(keyed(xid('A'), xid('B')));
    expect(xidsOnKeptLetters(keyed(xid('B')), merged)).toEqual(keyed(xid('B')));
  });

  it('throws where SIMBAD holds an object under each letter', () => {
    expect(() => xidsOnKeptLetters(keyed(xid('B'), xid('C')), merged)).toThrow('SIMBAD holds an object for each');
  });
});

describe('coincidences', () => {
  const LABEL = `${WDS} AB / AC`;

  it('names two companions at one place that nothing measures apart, whatever their order', () => {
    expect(coincidences([ac, elsewhere, ab], [ab, ac, elsewhere], [], NO_MSC)).toEqual({ unaccounted: [LABEL], stale: [] });
  });

  it('accepts a WDS row or an MSC pair between the two, or a listed verdict', () => {
    const none = { unaccounted: [], stale: [] };
    expect(coincidences([ab, ac], [ab, ac, entry('BC')], [], NO_MSC)).toEqual(none);
    expect(coincidences([ab, ac], [ab, ac], [], MSC_BC)).toEqual(none);
    expect(coincidences([ab, ac], [ab, ac], [twoStars], NO_MSC)).toEqual(none);
  });

  it('names a listed pair that needs no verdict', () => {
    expect(coincidences([ab], [ab, ac], [twoStars], NO_MSC)).toEqual({ unaccounted: [], stale: [LABEL] });
    expect(coincidences([ab, ac], [ab, ac, entry('BC')], [twoStars], NO_MSC).stale).toEqual([LABEL]);
  });

  it('passes over one companion at two levels of its own hierarchy, and companions of different primaries', () => {
    expect(coincidences([ab, entry('A,BC'), entry('A,Ba')], [], [], NO_MSC).unaccounted).toEqual([]);
    expect(coincidences([ab, entry('DC')], [], [], NO_MSC).unaccounted).toEqual([]);
  });

  it('fails the build naming each pair either way', () => {
    expect(coincidenceCheck({ unaccounted: [], stale: [] }, FIXTURE)).toEqual({ kind: 'pass' });
    const check = coincidenceCheck({ unaccounted: [LABEL], stale: ['x AB / AC'] }, FIXTURE);
    expect(check.kind === 'fail' && check.message).toMatch(new RegExp(`${LABEL.replace('+', '\\+')}: two companions[^]*x AB / AC: listed`));
  });
});
