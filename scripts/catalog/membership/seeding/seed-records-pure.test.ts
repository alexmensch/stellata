import { describe, expect, it } from 'vitest';

import type { PairDisposition } from '../pair-review-dispositions-pure';
import { A, B, links, ON_B, SEPARATIONS } from '../merge-derivation/merge-links-fixture';
import { placeHips, type HipPlacement } from './hip-placement-pure';
import { glieseRow, glieseTsv } from '../../gliese-fixture';
import { v70aPositionAt } from '../../gliese-astrometry-pure';
import { tycho2Row } from '../../tycho2-fixture';
import { parseGlieseTsv } from '../../gliese-parse-pure';
import { GLIESE } from '../../gliese-source';
import type { PrimaryTables } from '../../spine/primaries-audit-pure';
import type { CellDisposition } from '../merge-derivation/cell-dispositions-pure';
import {
  printedGl, rosterSeeds, seedGls, seedHds, seedPlaces, seedRulings, type SeedLinks, type SeedPlace,
} from './seed-records-pure';
import type { SpineRoster } from './spine-roster-pure';

const pairLinks = (position = ON_B as typeof ON_B | null) => ({
  links: links({}), hipEntries: new Map([[10, [A, B]], [20, ['2-2-2']]]), positionWitness: () => position,
});
const seedLinks = (): SeedLinks => ({
  ...pairLinks(), hdHr: new Map(), cns5ByHip: new Map(), v70aByHd: new Map(), cns5BySource: new Map(),
});
const BINDS = () => true;
const NONE: ReadonlyMap<number, string> = new Map();
const disposition = (keepEntry: string, entries: readonly string[] = [A, B]) =>
  ({ hip: 10, entries, keepEntry, basis: 'hip2_position', evidence: 'x' }) as unknown as PairDisposition;
const roster = (tycs: Record<string, number>, hips: Record<number, number>): Pick<SpineRoster, 'lineOfTyc' | 'lineOfHip'> => ({
  lineOfTyc: (tyc) => tycs[tyc] ?? null, lineOfHip: (hip) => hips[hip] ?? null,
});

describe('placeHips', () => {
  it('takes the only entry, the witnessed one of a pair, and no entry for a HIP Tycho-2 lacks', () => {
    const placed = placeHips([10, 20, 30], pairLinks(), new Map(), NONE, BINDS);
    expect(placed.get(10)).toEqual({ kind: 'witnessed', entry: B, witness: { by: 'position', separations: SEPARATIONS } });
    expect(placed.get(20)).toEqual({ kind: 'sole', entry: '2-2-2' });
    expect(placed.get(30)).toEqual({ kind: 'no-entry' });
  });

  it('queues a pair nothing decides, on no entry', () => {
    const queued = placeHips([10], pairLinks(null), new Map(), NONE, BINDS).get(10)!;
    expect(queued.kind).toBe('queued');
    expect(seedPlaces([], new Map([[10, queued]]))).toEqual([{ tyc: null, hip: 10 }]);
  });

  it('queues a pair only Gaia decides where the entry would not bind the source it named', () => {
    const byGaia = { ...pairLinks(null), links: links({ [B]: 'S1' }) };
    const place = (binds: boolean) => placeHips([10], byGaia, new Map(), NONE, (tyc, hip, source) => binds && tyc === B && hip === 10 && source === 'S1').get(10);
    expect(place(true)).toEqual({ kind: 'witnessed', entry: B, witness: { by: 'gaia', sourceId: 'S1' } });
    expect(place(false)).toEqual({ kind: 'queued', entries: [A, B], queued: { reason: 'gate_refused' } });
  });

  it('lets a disposition decide over the witness, and refuses one restating another pair', () => {
    expect(placeHips([10], pairLinks(), new Map([[10, disposition(A)]]), NONE, BINDS).get(10)).toMatchObject({ kind: 'disposed', entry: A });
    expect(() => placeHips([10], pairLinks(), new Map([[10, disposition(A, [A, '9-9-9'])]]), NONE, BINDS)).toThrow(/review it again/);
  });

  it('puts a HIP Tycho-2 names nowhere on the entry a cell disposition gives it', () => {
    expect(placeHips([30], pairLinks(), new Map(), new Map([[30, '8-8-8']]), BINDS).get(30)).toEqual({ kind: 'ruled', entry: '8-8-8' });
  });

  it('refuses two HIPs on one entry, and a disposition for a HIP that is not listed', () => {
    const shared = { ...pairLinks(), hipEntries: new Map([[20, ['2-2-2']], [21, ['2-2-2']]]) };
    expect(() => placeHips([20, 21], shared, new Map(), NONE, BINDS)).toThrow(/HIP 20 and HIP 21 both sit on Tycho-2 entry 2-2-2/);
    expect(() => placeHips([20], pairLinks(), new Map([[10, disposition(A)]]), NONE, BINDS)).toThrow(/does not list: 10/);
  });
});

describe('rosterSeeds', () => {
  const seedsOf = (placed: Map<number, HipPlacement>, r: Pick<SpineRoster, 'lineOfTyc' | 'lineOfHip'>) =>
    rosterSeeds(seedPlaces([A, B], placed), r, placed, new Map([[A, new Set([1])], [B, new Set([2])]]));

  it('carries a line with its HIP onto the other entry of the pair', () => {
    const placed = placeHips([10], pairLinks(), new Map(), NONE, BINDS);
    expect([...seedsOf(placed, roster({ [A]: 0 }, { 10: 0 }))]).toEqual([[0, { tyc: B, hip: 10 }]]);
  });

  it('leaves a line on its own entry where a disposition gives the HIP to a star of its own', () => {
    const placed = placeHips([10], pairLinks(), new Map([[10, disposition(B)]]), NONE, BINDS);
    expect([...seedsOf(placed, roster({ [A]: 0 }, { 10: 0 }))]).toEqual([[0, { tyc: A, hip: null }]]);
  });

  it('keeps two lines on their own entries when the HIP moves between them', () => {
    const placed = placeHips([10], pairLinks(), new Map(), NONE, BINDS);
    expect([...seedsOf(placed, roster({ [A]: 0, [B]: 1 }, { 10: 0 }))])
      .toEqual(expect.arrayContaining([[0, { tyc: A, hip: null }], [1, { tyc: B, hip: 10 }]]));
  });
});

const noAnswer = { simbadTycHd: new Map() };
const NO_RULINGS = seedRulings([]);
const at = (tyc: string, rest: object) => ({ tyc, evidence: 'x', ...rest }) as unknown as CellDisposition;

describe('a seed\'s HD', () => {
  const hds = (place: SeedPlace, held: number[] = [], rulings = NO_RULINGS) =>
    seedHds(place, seedLinks(), noAnswer, (hd) => (held.includes(hd) ? '9-9-9' : null), rulings.hd).hds;
  const why = (place: SeedPlace, held: number[] = [], rulings = NO_RULINGS) =>
    seedHds(place, seedLinks(), noAnswer, (hd) => (held.includes(hd) ? '9-9-9' : null), rulings.hd).reasons;

  it('takes IV/25\'s for the entry, and the HIP\'s where IV/25 has none', () => {
    expect(hds({ tyc: '2-2-2', hip: 10 })).toEqual([300]);
    expect(hds({ tyc: A, hip: 10 })).toEqual([100]);
  });

  it('leaves out a HIP\'s HD that an entry with no HIP holds', () => {
    expect(hds({ tyc: A, hip: 10 }, [100])).toEqual([]);
  });

  it('shows the HIP\'s HD where SIMBAD names it for the entry, over IV/25\'s', () => {
    const answer = { simbadTycHd: new Map([['2-2-2', { hdIdents: ['100A'], simbadOid: 1, mainId: null }]]) } as unknown as Parameters<typeof seedHds>[2];
    expect(seedHds({ tyc: '2-2-2', hip: 10 }, seedLinks(), answer, () => null, NO_RULINGS.hd).hds[0]).toBe(100);
  });

  it('follows a disposition: the ruled HD shown, a moved one gone from the entry it leaves, an undecided one not taken', () => {
    const ruled = seedRulings([
      at('2-2-2', { divergence: 'differs', cell: 'hd', from: 'hip', ships: '301', derived: ['300'], basis: 'undecided' }),
      at('9-9-9', { divergence: 'derived_only', cell: 'hd', value: '100', basis: 'issuer_record', move: { leaves: B } }),
      at(A, { divergence: 'derived_only', cell: 'hd', value: '100', basis: 'undecided' }),
    ]);
    expect(hds({ tyc: '2-2-2', hip: null }, [], ruled)[0]).toBe(301);
    expect(hds({ tyc: B, hip: 10 }, [], ruled)).toEqual([]);
    expect(hds({ tyc: A, hip: 10 }, [], ruled)).toEqual([]);
    expect(why({ tyc: '2-2-2', hip: null }, [], ruled)).toEqual([{ why: 'undecided-shown', hd: 301, holder: null }]);
    expect(why({ tyc: B, hip: 10 }, [], ruled)).toEqual([{ why: 'refused', hd: 100, holder: null }]);
    expect(why({ tyc: A, hip: 10 }, [], ruled)).toEqual([{ why: 'undecided-refused', hd: 100, holder: null }]);
  });

  it('says where an HD came from unless it is IV/25\'s, and which entry holds one it leaves out', () => {
    expect(why({ tyc: '2-2-2', hip: 10 })).toEqual([]);
    expect(why({ tyc: A, hip: 10 })).toEqual([{ why: 'of-hip', hd: 100, holder: null }]);
    expect(why({ tyc: A, hip: 10 }, [100])).toEqual([{ why: 'withheld', hd: 100, holder: '9-9-9' }]);
  });
});

describe('a seed\'s GJ', () => {
  const gliese = parseGlieseTsv(glieseTsv('Gl 165\tAB\t9.0\t\t\t\t\t\t300', 'Gl 170\tA\t9.0\t\t\t\t\t\t100', 'Gl 170\tB\t9.5\t\t\t\t\t\t100'), GLIESE);
  const tables = { gliese, tycho2: new Map(), simbadBySourceId: new Map(), simbadSourceless: [] } as unknown as PrimaryTables;
  const gls = (places: Record<string, SeedPlace & { hds: number[] }>, extra: Partial<SeedLinks> = {}, rulings = NO_RULINGS) => Object.fromEntries(
    [...seedGls(new Map(Object.entries(places).map(([k, { hds, ...place }]) => [k, { place, hds }])), tables,
      { ...seedLinks(), v70aByHd: new Map([[300, ['GJ 165AB']], [100, ['GJ 170A', 'GJ 170B']]]), ...extra }, rulings.gl)].map(([k, v]) => [k, v.gl]));

  it('spells V/70A\'s entry with its own prefix and first component', () => {
    expect(printedGl({ name: 'NN 3417', comp: '' })).toBe('GJ 3417');
    expect(printedGl({ name: 'Wo 9722', comp: 'B' })).toBe('GJ 9722B');
    expect(gls({ x: { tyc: '2-2-2', hip: null, hds: [300] } })).toEqual({ x: 'Gl 165A' });
  });

  it('takes CNS5\'s number over V/70A\'s where they name different stars', () => {
    const cns5ByHip = new Map([[20, [{ gl: 'GJ 999', sourceId: null }]]]);
    expect(gls({ x: { tyc: '2-2-2', hip: 20, hds: [300] } }, { cns5ByHip })).toEqual({ x: 'GJ 999' });
  });

  it('gives a pair printed under one HD its first component, and the next seed the other', () => {
    expect(gls({ x: { tyc: A, hip: null, hds: [100] }, y: { tyc: B, hip: null, hds: [100] } })).toEqual({ x: 'Gl 170A', y: 'Gl 170B' });
  });

  it('gives a number two seeds claim by one rung to neither', () => {
    expect(gls({ x: { tyc: A, hip: null, hds: [300] }, y: { tyc: B, hip: null, hds: [300] } })).toEqual({});
  });

  it.each([[89.3, 40], [-89.6, 200], [10, 359.99], [0, 0.001]])('finds the entry on V/70A\'s place at declination %d', (decB1950Deg, raB1950Deg) => {
    const astrometryB1950 = { raB1950Deg, decB1950Deg, pmArcsecYr: 0, pmPaDeg: 0 };
    const near = tycho2Row('7-7-7', v70aPositionAt(astrometryB1950, 2000));
    const placed = {
      gliese: { byKey: new Map([['9', glieseRow('9', { astrometryB1950 })]]) }, tycho2: new Map([['7-7-7', near]]), simbadBySourceId: new Map(), simbadSourceless: [],
    } as unknown as PrimaryTables;
    const seeds = new Map([['x', { place: { tyc: '7-7-7', hip: null }, hds: [] }]]);
    expect(seedGls(seeds, placed, seedLinks(), NO_RULINGS.gl).get('x')).toEqual({ gl: 'Gl 9', by: 'v70a-position' });
  });

  it('moves a number a disposition calls another star\'s onto the entry it names', () => {
    const ruled = seedRulings([at('2-2-2', { divergence: 'unlinked', cell: 'gl', ships: 'Gl 165A', basis: 'other_star', onto: '8-8-8' })]);
    expect(gls({ x: { tyc: '2-2-2', hip: null, hds: [300] }, y: { tyc: '8-8-8', hip: null, hds: [] } }, {}, ruled)).toEqual({ y: 'Gl 165A' });
  });
});
