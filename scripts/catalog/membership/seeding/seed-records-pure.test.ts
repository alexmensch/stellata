import { describe, expect, it } from 'vitest';

import type { PairDisposition } from '../pair-review-dispositions-pure';
import { A, B, links, ON_B, SEPARATIONS } from '../merge-derivation/merge-links-fixture';
import { joinBySource, placeHips, type HipPlacement } from './hip-placement-pure';
import { glieseRow, glieseTsv } from '../../gliese-fixture';
import { v70aPositionAt } from '../../gliese-astrometry-pure';
import { tycho2Row } from '../../tycho2-fixture';
import { parseGlieseTsv } from '../../gliese-parse-pure';
import { GLIESE } from '../../gliese-source';
import type { PrimaryTables } from '../../primaries/primaries-index-pure';
import type { CellDisposition } from '../merge-derivation/cell-dispositions-pure';
import {
  hdHolders, printedGl, seedGls, seedHds, seedPlaces, seedRulings, splitComponents,
  type EntryRank, type SeededHd, type SeedLinks, type SeedPlace,
} from './seed-records-pure';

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

describe('joinBySource', () => {
  const loose = (...hips: number[]) => new Map<number, HipPlacement>([[10, { kind: 'sole', entry: A }], ...hips.map((hip) => [hip, { kind: 'no-entry' }] as const)]);
  const join = (placed: Map<number, HipPlacement>, near: string[], bound: Record<string, string>) => joinBySource(
    placed, () => near, { hip: (hip) => (hip === 99 ? null : 'S1'), entry: (tyc) => bound[tyc] ?? null },
  );

  it('puts a HIP on no entry on the one that binds its source', () => {
    expect(join(loose(30), [B, '8-8-8'], { [B]: 'S1' }).get(30)).toEqual({ kind: 'same-source', entry: B, sourceId: 'S1' });
  });

  it('leaves it on none where the entry has a HIP, two entries or two HIPs share the source, or it binds none', () => {
    const none = { kind: 'no-entry' };
    expect(join(loose(30), [A], { [A]: 'S1' }).get(30)).toEqual(none);
    expect(join(loose(30), [B, '8-8-8'], { [B]: 'S1', '8-8-8': 'S1' }).get(30)).toEqual(none);
    expect([...join(loose(30, 31), [B], { [B]: 'S1' }).values()].slice(1)).toEqual([none, none]);
    expect(join(loose(99), [B], { [B]: 'S1' }).get(99)).toEqual(none);
  });
});

describe('splitComponents', () => {
  const seed = (tyc: string | null, hip: number | null, ...hds: number[]) => ({ place: { tyc, hip }, hds, reasons: [] as SeededHd[] });
  const ranks = (of: Record<string, 0 | 1 | 2>): EntryRank => (tyc) => of[tyc] ?? 2;
  const split = (seeds: ReturnType<typeof seed>[], of: Record<string, 0 | 1 | 2> = {}) => {
    const r = splitComponents(seeds, ranks(of));
    return { kept: r.seeds.map((s) => [s.place.tyc ?? s.place.hip, s.hds]), components: r.components.map((c) => [c.place.tyc, c.of.tyc ?? c.of.hip]) };
  };

  it('makes an entry a component of the record with a HIP that holds its every HD, whichever binds better', () => {
    expect(split([seed(B, null, 100), seed(A, 10, 100)], { [B]: 0 })).toEqual({ kept: [[A, [100]]], components: [[B, A]] });
  });

  it('gives an HD two entries share to the one whose source has a parallax, then to the lower number', () => {
    const pair = [seed(A, null, 100), seed(B, null, 100)];
    expect(split(pair, { [A]: 1, [B]: 0 })).toEqual({ kept: [[B, [100]]], components: [[A, B]] });
    expect(split(pair, { [A]: 0, [B]: 0 })).toEqual({ kept: [[A, [100]]], components: [[B, A]] });
  });

  it('keeps an entry with an HD of its own, without the one another record holds', () => {
    const { seeds, components } = splitComponents([seed(B, null, 100, 101), seed(null, 10, 100)], ranks({}));
    expect(components).toEqual([]);
    expect(seeds[0]).toMatchObject({ hds: [101], reasons: [{ why: 'held-elsewhere', hd: 100, holder: 'HIP 10' }] });
  });

  it('leaves an HD two HIPs print on both', () => {
    expect(split([seed(A, 10, 100), seed(B, 11, 100)])).toEqual({ kept: [[A, [100]], [B, [100]]], components: [] });
  });
});

describe('hdHolders', () => {
  const printedOn = { ...seedLinks(), links: { ...links({}), tycHd: new Map([[B, new Set([100])]]) } };
  const named = (hd: string) => ({ simbadTycHd: new Map([[A, { hdIdents: [hd], simbadOid: 1, mainId: null }]]) }) as unknown as Parameters<typeof hdHolders>[2];
  const holder = (simbad: Parameters<typeof hdHolders>[2], place: SeedPlace) =>
    hdHolders([{ tyc: A, hip: 10 }, { tyc: B, hip: null }], printedOn, simbad)(100, place);

  it('leaves an HD printed beside a HIP to the entry IV/25 gives it, unless SIMBAD names it on the HIP\'s own', () => {
    expect(holder(named('999'), { tyc: A, hip: 10 })).toEqual({ entry: B, asked: true });
    expect(holder(named('100A'), { tyc: A, hip: 10 })).toBeNull();
    expect(holder(named('999'), { tyc: null, hip: 10 })).toEqual({ entry: B, asked: true });
  });

  it('says so where SIMBAD was never asked about the HIP\'s own entry, and not where it gives that entry no HD', () => {
    expect(holder({ simbadTycHd: new Map() }, { tyc: A, hip: 10 })).toEqual({ entry: B, asked: false });
    expect(holder({ simbadTycHd: new Map([[A, 'no-hd']]) }, { tyc: A, hip: 10 })).toEqual({ entry: B, asked: true });
  });
});

const noHd = { simbadTycHd: new Map([A, B, '2-2-2'].map((tyc) => [tyc, 'no-hd' as const])) };
const neverAsked = { simbadTycHd: new Map() };
const NO_RULINGS = seedRulings([]);
const at = (tyc: string, rest: object) => ({ tyc, evidence: 'x', ...rest }) as unknown as CellDisposition;

describe('a seed\'s HD', () => {
  const asked = true;
  const hds = (place: SeedPlace, held: number[] = [], rulings = NO_RULINGS) =>
    seedHds(place, seedLinks(), noHd, (hd) => (held.includes(hd) ? { entry: '9-9-9', asked } : null), rulings.hd).hds;
  const why = (place: SeedPlace, held: number[] = [], rulings = NO_RULINGS) =>
    seedHds(place, seedLinks(), noHd, (hd) => (held.includes(hd) ? { entry: '9-9-9', asked } : null), rulings.hd).reasons;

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

  it('shows IV/25\'s where SIMBAD names both for the entry, and takes no other', () => {
    const answer = { simbadTycHd: new Map([['2-2-2', { hdIdents: ['100J', '300'], simbadOid: 1, mainId: null }]]) } as unknown as Parameters<typeof seedHds>[2];
    expect(seedHds({ tyc: '2-2-2', hip: 10 }, seedLinks(), answer, () => null, NO_RULINGS.hd).hds).toEqual([300]);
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

  it('leaves an HD SIMBAD was never asked about off the record, as waiting for it', () => {
    const unasked = (place: SeedPlace, holder: string | null) =>
      seedHds(place, seedLinks(), neverAsked, () => (holder === null ? null : { entry: holder, asked: false }), NO_RULINGS.hd);
    expect(unasked({ tyc: A, hip: 10 }, '9-9-9')).toEqual({ hds: [], reasons: [{ why: 'unasked', hd: 100, holder: '9-9-9' }] });
    expect(unasked({ tyc: '2-2-2', hip: 10 }, null)).toEqual({ hds: [300], reasons: [{ why: 'unasked', hd: 100, holder: null }] });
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
