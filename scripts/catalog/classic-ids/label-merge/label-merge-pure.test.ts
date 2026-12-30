import { describe, it, expect } from 'vitest';

import { NO_CONSTELLATION_INDEX } from '../../../../src/catalog-format/record/catalog-pure';
import { CON_INDEX } from '../../parse/constellations/constellations';
import type {
  ClassicIdOverlay,
  OverlayEntry,
} from '../classic-id-overlay-pure';
import {
  buildDesignationConIndex,
  resolveDesignationConIndex,
} from '../designation-constellation/designation-constellation-pure';
import { fold } from '../../../util/counts/tally-pure';
import {
  ALIAS_FIELDS,
  aliasValues,
  LABEL_DISPOSITIONS,
  LABEL_FIELD_SPECS,
  LABEL_FIELDS,
  labelFlipDesignationDelta,
  mergeClassicIdLabels,
  parseLabelOverridesTsv,
  spineDesignationsRemovedBy,
  withAliasValues,
  type ClosePairRule,
  type LabelDisposition,
  type LabelField,
  type LabelFlip,
  type LabelMergeRecord,
} from './label-merge-pure';
import {
  LABEL_FLIPS,
} from './label-flips-tsv';

const OVERRIDES_FROM = { file: 'classic_id_overrides.tsv', hint: 'h' };
const SRC_A = '4911306239828325632';
const SRC_B = '4911306239828325760';

function entry(over: Partial<OverlayEntry> = {}): OverlayEntry {
  return { hd: [], hr: [], hip: [], gj: [], bayer: [], flamsteed: [], ...over };
}

function record(over: Partial<LabelMergeRecord> = {}): LabelMergeRecord {
  return {
    tyc: null, gaiaSourceId: SRC_A, hip: null, hd: null, hr: null, gl: null, flam: null,
    hdAlt: [], hrAlt: [],
    ...over,
  };
}

const NO_WITNESSES: ClosePairRule = {
  witnesses: { iv25Hds: () => undefined, simbadTycHd: new Map(), simbadObjectOf: () => undefined },
  hdHr: new Map(),
};

function merge(
  records: LabelMergeRecord[],
  overlay: ClassicIdOverlay,
  overrides = new Map<string, string | null>(),
  siblingRenderedSourceIds: ReadonlySet<string> = new Set<string>(),
  hipsHeldElsewhere: ReadonlySet<number> = new Set<number>(),
  closePair: ClosePairRule = NO_WITNESSES,
) {
  const result = mergeClassicIdLabels({
    records,
    labels: records.map((_, i) => `record ${i}`),
    overlay,
    overrides,
    closePair,
    siblingRenderedSourceIds,
    hipsHeldElsewhere,
  });
  const routed = Object.fromEntries(LABEL_DISPOSITIONS.map((d) => [d, fold(
    LABEL_FIELDS, result.flips.filter((f) => f.disposition === d), (f) => f.field,
  )])) as Record<LabelDisposition, Record<LabelField, number>>;
  return { ...result, routed };
}

describe('ALIAS_FIELDS', () => {
  it('names exactly the fields whose spec carries an alias list', () => {
    expect(LABEL_FIELD_SPECS.filter((spec) => spec.writeAlt !== null).map((spec) => spec.field)).toEqual([...ALIAS_FIELDS]);
  });
});

describe('mergeClassicIdLabels', () => {
  it('adds an identifier the spine lacks', () => {
    const records = [record()];
    const { routed } = merge(records, new Map([[SRC_A, entry({ hd: [172167] })]]));
    expect(records[0].hd).toBe(172167);
    expect(routed.added.hd).toBe(1);
    expect(routed['overlay-wins'].hd).toBe(0);
  });

  it('keeps the spine spelling where the overlay confirms the value', () => {
    const records = [record({ gl: 'Gl 559A' })];
    const { counts, flips } = merge(
      records, new Map([[SRC_A, entry({ gj: ['559A'] })]]),
    );
    expect(records[0].gl).toBe('Gl 559A');
    expect(counts.labelAgree.gl).toBe(1);
    expect(flips).toEqual([]);
  });

  it('collapses CNS5\'s trailing .0 rather than reading it as a disagreement', () => {
    const records = [record({ gl: 'Gl 18' })];
    const { counts } = merge(records, new Map([[SRC_A, entry({ gj: ['18.0'] })]]));
    expect(records[0].gl).toBe('Gl 18');
    expect(counts.labelAgree.gl).toBe(1);
  });

  // Gl 563.2 A/B: CNS5, SIMBAD and the HIP letter HIP 72509 as B where AT-HYG
  // letters it A. Both sides name exactly one component, so the letters are a
  // real disagreement and the HD-route precedence (/docs/catalog-driver.md#4-how-hd-reaches-gaia) has to reach it.
  it('reads a swapped GJ component letter as a disagreement', () => {
    const records = [record({ gl: 'Gl 563.2A' })];
    const { routed } = merge(records, new Map([[SRC_A, entry({ gj: ['563.2B'] })]]));
    expect(records[0].gl).toBe('GJ 563.2B');
    expect(routed['overlay-wins'].gl).toBe(1);
  });

  // CNS5's gj_comp states a system's letters COMBINED — Gl 423 is one entry
  // reading ABCD — so it makes no claim about which component the record is,
  // and a strict letter comparison would replace the component cell with the
  // system's spelling.
  it('reads a combined-letter candidate as no claim on the component', () => {
    const records = [record({ gl: 'Gl 423A' })];
    const { counts, flips } = merge(
      records, new Map([[SRC_A, entry({ gj: ['423ABCD'] })]]),
    );
    expect(records[0].gl).toBe('Gl 423A');
    expect(counts.labelAgree.gl).toBe(1);
    expect(flips).toEqual([]);
  });

  it('reads a bare-number candidate as no claim on the component', () => {
    const records = [record({ gl: 'Gl 354A' })];
    const { counts } = merge(records, new Map([[SRC_A, entry({ gj: ['354'] })]]));
    expect(records[0].gl).toBe('Gl 354A');
    expect(counts.labelAgree.gl).toBe(1);
  });

  // The other side of the same rule: the record names the system, so a
  // lettered candidate contradicts nothing and the bare cell stands.
  it('keeps a bare spine cell against a lettered candidate', () => {
    const records = [record({ gl: 'Gl 354' })];
    const { counts, flips } = merge(records, new Map([[SRC_A, entry({ gj: ['354B'] })]]));
    expect(records[0].gl).toBe('Gl 354');
    expect(counts.labelAgree.gl).toBe(1);
    expect(flips).toEqual([]);
  });

  // GJ 9490's shape one letter over: HIP 71904 flips A -> C beside a sibling
  // holding B, and CNS5 lettering it B instead is a collision the guard has to
  // see. Weighed on the bare number it cannot — the pair already shares that.
  it('withholds a component flip onto a spelling its sibling displays', () => {
    const records = [
      record({ hip: 71904, gl: 'GJ 9490A' }),
      record({ gaiaSourceId: SRC_B, hip: 71914, gl: 'GJ 9490B' }),
    ];
    const { flips, routed } = merge(
      records, new Map([[SRC_A, entry({ gj: ['9490B'] })]]),
    );
    expect([records[0].gl, records[1].gl]).toEqual(['GJ 9490A', 'GJ 9490B']);
    expect(routed['suppressed-collision'].gl).toBe(1);
    expect(flips.map((f) => f.disposition)).toEqual(['suppressed-collision']);
  });

  // The four A<->B swaps: both sides move, so neither spelling gains an owner
  // and the fixpoint has to let them through.
  it('allows a mutual component swap', () => {
    const records = [
      record({ gl: 'Gl 421A' }),
      record({ gaiaSourceId: SRC_B, gl: 'Gl 421B' }),
    ];
    const { routed } = merge(records, new Map([
      [SRC_A, entry({ gj: ['421B'] })],
      [SRC_B, entry({ gj: ['421A'] })],
    ]));
    expect([records[0].gl, records[1].gl]).toEqual(['GJ 421B', 'GJ 421A']);
    expect(routed['overlay-wins'].gl).toBe(2);
    expect(routed['suppressed-collision'].gl).toBe(0);
  });

  it('lets the overlay win on disagreement and enumerates the flip', () => {
    const records = [record({ hr: 5505 })];
    const { flips, routed } = merge(
      records, new Map([[SRC_A, entry({ hr: [5506] })]]),
    );
    expect(records[0].hr).toBe(5506);
    expect(routed['overlay-wins'].hr).toBe(1);
    expect(flips).toEqual([{
      sourceId: SRC_A, label: 'record 0', field: 'hr',
      spine: '5505', overlay: '5506', applied: '5506', disposition: 'overlay-wins',
    }]);
  });

  it('keeps the spine value where the overlay asserts none', () => {
    const records = [record({ hd: 10360 })];
    const { counts } = merge(records, new Map([[SRC_A, entry({ hip: [7751] })]]));
    expect(records[0].hd).toBe(10360);
    expect(counts.labelSpineOnly.hd).toBe(1);
  });

  it('counts a record with no overlay row as spine-only per identifier', () => {
    const records = [record({ gaiaSourceId: null, hd: 10360, hip: 7751 })];
    const { counts } = merge(records, new Map());
    expect(counts.labelNoOverlayEntry).toBe(1);
    expect(counts.labelSpineOnly.hd).toBe(1);
    expect(counts.labelSpineOnly.hip).toBe(1);
  });

  it('aliases the values a single-valued field cannot display', () => {
    const records = [record({ hd: 172167 })];
    const { flips, routed } = merge(
      records, new Map([[SRC_A, entry({ hd: [172167, 172168] })]]),
    );
    expect(records[0].hd).toBe(172167);
    expect(records[0].hdAlt).toEqual([172168]);
    expect(routed['extra-alias'].hd).toBe(1);
    expect(routed['extra-dropped'].hd).toBe(0);
    expect(flips.map((f) => [f.applied, f.disposition]))
      .toEqual([['172168', 'extra-alias']]);
  });

  it('aliases every extra value, not just the first', () => {
    const records = [record({ hr: 7001 })];
    const { routed } = merge(
      records, new Map([[SRC_A, entry({ hr: [7001, 7002, 7003] })]]),
    );
    expect(records[0].hr).toBe(7001);
    expect(records[0].hrAlt).toEqual([7002, 7003]);
    expect(routed['extra-alias'].hr).toBe(2);
  });

  // gl has no alias list, so its extras stay labels the record will not answer
  // to — the disposition split is what keeps the two outcomes distinguishable.
  it('drops an extra the field has nowhere to carry', () => {
    const records = [record({ gl: 'GJ 559' })];
    const { flips, routed } = merge(
      records, new Map([[SRC_A, entry({ gj: ['559', '560'] })]]),
    );
    expect(routed['extra-alias'].gl).toBe(0);
    expect(routed['extra-dropped'].gl).toBe(1);
    expect(flips.map((f) => [f.applied, f.disposition]))
      .toEqual([['GJ 560', 'extra-dropped']]);
  });

  // The 14 Lyn shape: HD numbered both components of a 0.3" pair Tycho-2 sees
  // as one entry, and stellata renders the secondary as its own record. Letting
  // the primary answer to 49619 would point that number at a star we draw
  // separately, so it is withheld rather than aliased.
  it('withholds an extra whose pair component is a record of its own', () => {
    const records = [record({ hd: 49618 })];
    const { flips, routed } = merge(
      records, new Map([[SRC_A, entry({ hd: [49618, 49619] })]]),
      undefined, new Set([SRC_A]),
    );
    expect(records[0].hd).toBe(49618);
    expect(records[0].hdAlt).toEqual([]);
    expect(routed['extra-sibling-rendered'].hd).toBe(1);
    expect(routed['extra-alias'].hd).toBe(0);
    expect(flips.map((f) => [f.applied, f.disposition]))
      .toEqual([['49619', 'extra-sibling-rendered']]);
  });

  // The same overlay cell on a record whose pair is unresolved: one record
  // carries both components' light, so it answers to both numbers.
  it('aliases the extra where no sibling component is rendered', () => {
    const records = [record({ hd: 49618 })];
    const { routed } = merge(
      records, new Map([[SRC_A, entry({ hd: [49618, 49619] })]]),
      undefined, new Set(['some-other-source']),
    );
    expect(records[0].hdAlt).toEqual([49619]);
    expect(routed['extra-alias'].hd).toBe(1);
    expect(routed['extra-sibling-rendered'].hd).toBe(0);
  });

  // An alias becomes an hd: designation, so a value another record DISPLAYS
  // would go ambiguous and cost both records the key — the collision guard's
  // own rule, on a path its tally cannot see.
  it('withholds an alias a different record already displays', () => {
    const records = [record({ hd: 49618 }), record({ gaiaSourceId: SRC_B, hd: 49619 })];
    const { flips, routed } = merge(
      records, new Map([[SRC_A, entry({ hd: [49618, 49619] })]]),
    );
    expect(records[0].hdAlt).toEqual([]);
    expect(records[1].hd).toBe(49619);
    expect(routed['extra-dropped'].hd).toBe(1);
    expect(routed['extra-alias'].hd).toBe(0);
    expect(flips.map((f) => [f.applied, f.disposition]))
      .toEqual([['49619', 'extra-dropped']]);
  });

  // Two records aliasing one value make it ambiguous just as surely, and
  // neither displays it, so neither may claim it.
  it('withholds an alias two records would both claim', () => {
    const records = [record({ hd: 49618 }), record({ gaiaSourceId: SRC_B, hd: 49620 })];
    const { routed } = merge(records, new Map([
      [SRC_A, entry({ hd: [49618, 49619] })],
      [SRC_B, entry({ hd: [49620, 49619] })],
    ]));
    expect(records[0].hdAlt).toEqual([]);
    expect(records[1].hdAlt).toEqual([]);
    expect(routed['extra-dropped'].hd).toBe(2);
  });

  // An overlay cell repeating a value must not propose it twice, which would
  // read as two records claiming it and withhold a legitimate alias.
  it('deduplicates a repeated overlay value before scoring it', () => {
    const records = [record({ hd: 172167 })];
    const { routed } = merge(
      records, new Map([[SRC_A, entry({ hd: [172167, 172168, 172168] })]]),
    );
    expect(records[0].hdAlt).toEqual([172168]);
    expect(routed['extra-alias'].hd).toBe(1);
    expect(routed['extra-dropped'].hd).toBe(0);
  });

  // An alias adds a designation without displacing the spine's, which is the
  // one place the delta's two questions part company.
  it('an aliased extra adds a designation and removes none', () => {
    const records = [record({ hd: 172167 })];
    const { flips } = merge(
      records, new Map([[SRC_A, entry({ hd: [172167, 172168] })]]),
    );
    expect([...labelFlipDesignationDelta(flips)]).toEqual([['hd:172168', 1]]);
    expect(spineDesignationsRemovedBy(flips)).toEqual([]);
  });

  // The p Eridani / Gl 277A shape: HIP 7751 already keys record A off the
  // spine, so attaching it to B would make it ambiguous and cost BOTH records
  // their SID key (/docs/sid.md#41-same-as-equivalence-graph).
  it('withholds an addition that would make another record\'s key ambiguous', () => {
    const records = [record({ hip: 7751, hd: 10360 }), record({
      gaiaSourceId: SRC_B, hd: 10361,
    })];
    const { flips, routed } = merge(records, new Map([
      [SRC_A, entry({ hd: [10360] })],
      [SRC_B, entry({ hd: [10361], hip: [7751] })],
    ]));
    expect(records[0].hip).toBe(7751);
    expect(records[1].hip).toBeNull();
    expect(routed['suppressed-collision'].hip).toBe(1);
    expect(flips.map((f) => f.disposition)).toEqual(['suppressed-collision']);
  });

  it('withholds a HIP a pair disposition gave to an addition, which no spine record yet carries', () => {
    const records = [record({ hd: 155886 })];
    const overlay = new Map([[SRC_A, entry({ hip: [84405] })]]);
    const { flips, routed } = merge(records, overlay, new Map(), new Set(), new Set([84405]));
    expect(records[0].hip).toBeNull();
    expect(routed['suppressed-collision'].hip).toBe(1);
    expect(flips.map((f) => f.disposition)).toEqual(['suppressed-collision']);
    const unheld = [record({ hd: 155886 })];
    merge(unheld, overlay);
    expect(unheld[0].hip).toBe(84405);
  });

  it('allows a mutual swap, where neither value gains an owner', () => {
    const records = [record({ hd: 4082 }), record({ gaiaSourceId: SRC_B, hd: 4083 })];
    const { routed } = merge(records, new Map([
      [SRC_A, entry({ hd: [4083] })],
      [SRC_B, entry({ hd: [4082] })],
    ]));
    expect([records[0].hd, records[1].hd]).toEqual([4083, 4082]);
    expect(routed['overlay-wins'].hd).toBe(2);
    expect(routed['suppressed-collision'].hd).toBe(0);
  });

  it('attaches a value the spine already made ambiguous, the policy owning it', () => {
    const records = [
      record({ hd: 205811 }),
      record({ gaiaSourceId: SRC_B, hd: 205811 }),
      record({ gaiaSourceId: '3', hd: null }),
    ];
    const { routed } = merge(records, new Map([['3', entry({ hd: [205811] })]]));
    expect(records[2].hd).toBe(205811);
    expect(routed['suppressed-collision'].hd).toBe(0);
    expect(routed.added.hd).toBe(1);
  });

  it('honours a curated override, both as a value and as keep-the-spine', () => {
    const records = [record({ hd: 4082 }), record({ gaiaSourceId: SRC_B, hr: 5505 })];
    const overrides = parseLabelOverridesTsv(
      'gaia_source_id\tfield\tvalue\n'
      + `${SRC_A}\thd\t99999\n`
      + `${SRC_B}\thr\t\n`, OVERRIDES_FROM,
    );
    const { flips, routed } = merge(records, new Map([
      [SRC_A, entry({ hd: [4083] })],
      [SRC_B, entry({ hr: [5506] })],
    ]), overrides);
    expect(records[0].hd).toBe(99999);
    expect(records[1].hr).toBe(5505);
    expect((routed['override-spine'].hd + routed['override-value'].hd)).toBe(1);
    expect((routed['override-spine'].hr + routed['override-value'].hr)).toBe(1);
    expect(flips.map((f) => f.disposition).sort())
      .toEqual(['override-spine', 'override-value']);
  });

  it('refuses a row missing its source or its field, and skips only a comment', () => {
    const header = 'gaia_source_id\tfield\tvalue\n';
    for (const row of [`\thd\t5\n`, `${SRC_A}\t\t5\n`]) {
      expect(() => parseLabelOverridesTsv(header + row, OVERRIDES_FROM))
        .toThrow(/classic_id_overrides\.tsv:2: states no gaia_source_id \/ field pair/);
    }
    expect(parseLabelOverridesTsv(`${header}# ${SRC_A}\thd\t5\n`, OVERRIDES_FROM).size).toBe(0);
  });

  it('rejects an override naming an identifier the merge does not own', () => {
    expect(() => parseLabelOverridesTsv(
      `gaia_source_id\tfield\tvalue\n${SRC_A}\tbayer\talf\n`, OVERRIDES_FROM,
    )).toThrow(/classic_id_overrides\.tsv:2: field: "bayer" is not one of hip \| hd \| hr \| gl \| flam/);
  });
});

describe('the close-pair rule', () => {
  /** Every witness puts `hd` on `tyc`, whose SIMBAD object is the source's. */
  function rule(entries: readonly { tyc: string; sourceId: string; hd: number }[], hdHr: [number, number][]): ClosePairRule {
    const byTyc = new Map(entries.map((e, i) => [e.tyc, { ...e, oid: i + 1 }]));
    const oidOf = new Map([...byTyc.values()].map((e) => [e.sourceId, e.oid]));
    return {
      witnesses: {
        iv25Hds: (tyc) => (byTyc.has(tyc) ? new Set([byTyc.get(tyc)!.hd]) : undefined),
        simbadTycHd: new Map([...byTyc].map(([tyc, e]) => [tyc, { hdIdents: [String(e.hd)], simbadOid: e.oid, mainId: null }])),
        simbadObjectOf: (s) => oidOf.get(s),
      },
      hdHr: new Map(hdHr),
    };
  }
  const run = (
    records: LabelMergeRecord[], overlay: ClassicIdOverlay, closePair: ClosePairRule, overrides = new Map<string, string | null>(),
  ) => merge(records, overlay, overrides, new Set(), new Set(), closePair);
  const own = [{ tyc: '1-1-1', sourceId: SRC_A, hd: 20 }];

  it('moves HD to the witnessed number and HR to the one V/50 pairs with it', () => {
    const records = [record({ tyc: '1-1-1', hd: 10, hr: 1 })];
    const { flips } = run(records, new Map(), rule(own, [[10, 1], [20, 2]]));
    expect(records[0]).toMatchObject({ hd: 20, hr: 2 });
    expect(flips.map((f) => [f.field, f.spine, f.applied, f.disposition])).toEqual([
      ['hd', '10', '20', 'close-pair'], ['hr', '1', '2', 'close-pair'],
    ]);
  });

  it('moves a mutual swap both ways, past the collision guard, one side the overlay\'s', () => {
    const records = [record({ tyc: '1-1-1', hd: 10 }), record({ tyc: '1-1-2', gaiaSourceId: SRC_B, hd: 20 })];
    const { flips } = run(
      records, new Map([[SRC_A, entry({ hd: [20] })]]), rule([...own, { tyc: '1-1-2', sourceId: SRC_B, hd: 10 }], []),
    );
    expect(records.map((r) => r.hd)).toEqual([20, 10]);
    expect(flips.map((f) => f.disposition)).toEqual(['overlay-wins', 'close-pair']);
  });

  it('throws where the move lands on a number another record keeps, HD or HR', () => {
    const keeps = (over: Partial<LabelMergeRecord>) => () => run(
      [record({ tyc: '1-1-1', hd: 10, hr: 1 }), record({ gaiaSourceId: SRC_B, ...over })], new Map(), rule(own, [[10, 1], [20, 2]]),
    );
    const hold = `hold it with an empty hd row for ${SRC_A}`;
    expect(keeps({ hd: 20 })).toThrow(`record 0 moves to hd 20, which record 1 ships: ${hold}`);
    expect(keeps({ hr: 2 })).toThrow(`record 0 moves to hr 2, which record 1 ships: ${hold}`);
  });

  it('throws where the guard withholds the HD the rule names, leaving the neighbour\'s', () => {
    const records = [record({ tyc: '1-1-1', hd: 10 }), record({ gaiaSourceId: SRC_B, hd: 20 })];
    expect(() => run(records, new Map([[SRC_A, entry({ hd: [20] })]]), rule(own, [])))
      .toThrow(`record 0 moves to hd 20, which the collision guard withheld: hold it with an empty hd row for ${SRC_A}`);
  });

  it('settles on the spine\'s own value where the overlay names the neighbour, changing no designation', () => {
    const records = [record({ tyc: '1-1-1', hd: 20, hr: 2 })];
    const { flips } = run(records, new Map([[SRC_A, entry({ hd: [10] })]]), rule(own, [[20, 2]]));
    expect(records[0]).toMatchObject({ hd: 20, hr: 2 });
    expect(flips).toMatchObject([{ field: 'hd', spine: '20', overlay: '10', applied: '20', disposition: 'close-pair' }]);
    expect(spineDesignationsRemovedBy(flips)).toEqual([]);
    expect([...labelFlipDesignationDelta(flips)]).toEqual([]);
  });

  it('leaves a held record as the spine has it, HR included', () => {
    const records = [record({ tyc: '1-1-1', hd: 10, hr: 1 })];
    const { flips } = run(records, new Map(), rule(own, [[10, 1], [20, 2]]), new Map([[`${SRC_A}\thd`, null]]));
    expect(records[0]).toMatchObject({ hd: 10, hr: 1 });
    expect(flips.map((f) => f.disposition)).toEqual(['override-spine']);
  });

  it('leaves a record that would ship no HD to the derived-only cells', () => {
    const records = [record({ tyc: '1-1-1' })];
    expect(run(records, new Map(), rule(own, [])).flips).toEqual([]);
  });

  it('throws where the move would strand an HR V/50 pairs with another HD', () => {
    expect(() => run([record({ tyc: '1-1-1', hd: 10, hr: 1 })], new Map(), rule(own, [[10, 1]])))
      .toThrow(`moves to HD 20, which V/50 pairs with no HR, and would ship HR 1: hold it with an empty hd row for ${SRC_A}`);
  });
});

describe('labelFlipsTsv', () => {
  it('writes one row per review item, field-major', () => {
    const records = [record({ hr: 5505, hd: 4082 })];
    const { flips } = merge(records, new Map([
      [SRC_A, entry({ hd: [4083], hr: [5506] })],
    ]));
    const lines = LABEL_FLIPS.serialize(flips).trimEnd().split('\n');
    expect(lines[0]).toBe(
      'gaia_source_id\tlabel\tfield\tspine\toverlay\tapplied\tdisposition',
    );
    expect(lines.map((l) => l.split('\t')[2])).toEqual(['field', 'hd', 'hr']);
  });
});

describe('spineDesignationsRemovedBy', () => {
  function flip(over: Partial<LabelFlip>): LabelFlip {
    return {
      sourceId: SRC_A, label: 'record 0', field: 'hr',
      spine: '5505', overlay: '5506', applied: '5506',
      disposition: 'overlay-wins', ...over,
    };
  }

  it('reports the spine value of every disposition that writes over it', () => {
    expect(spineDesignationsRemovedBy([
      flip({}),
      flip({ field: 'hd', spine: '10360', applied: '10361', disposition: 'override-value' }),
    ])).toEqual(['hr:5505', 'hd:10360']);
  });

  it('reports nothing where the record keeps the spine value', () => {
    expect(spineDesignationsRemovedBy([
      flip({ applied: '5505', disposition: 'override-spine' }),
      flip({ applied: '5505', disposition: 'suppressed-collision' }),
      flip({ applied: '5507', disposition: 'extra-dropped' }),
      flip({ spine: '', disposition: 'added' }),
      flip({ field: 'flam', spine: '24', applied: '25' }),
    ])).toEqual([]);
  });

  // What separates this from the delta: a designation the merge moves from one
  // record to another still leaves the first record's same-as class, so a
  // ledger row keyed on it needs a bridge — the net-zero delta cannot say so.
  it('reports a designation the delta nets away', () => {
    const moved = [
      flip({ spine: '5505', applied: '5506' }),
      flip({ sourceId: SRC_B, spine: '5506', applied: '5505' }),
    ];
    expect(labelFlipDesignationDelta(moved)).toEqual(new Map([['hr:5506', 0], ['hr:5505', 0]]));
    expect(spineDesignationsRemovedBy(moved)).toEqual(['hr:5505', 'hr:5506']);
  });
});

describe('designation constellation from IV/27A', () => {
  const rows = [
    { hd: 216956, hip: 113368, bayer: 'alf', flamsteed: 24, cst: 'PsA' },
    { hd: 192425, hip: 99742, bayer: 'rho', flamsteed: 67, cst: 'Aql' },
  ];

  it('resolves by HD, then by HIP', () => {
    const index = buildDesignationConIndex(rows);
    // ρ Aql crossed into Delphinus in 1992 and keeps its Aquila designation.
    expect(resolveDesignationConIndex(index, 192425, null))
      .toBe(CON_INDEX.get('aql'));
    expect(resolveDesignationConIndex(index, null, 113368))
      .toBe(CON_INDEX.get('psa'));
  });

  it('answers NO_CONSTELLATION_INDEX where IV/27A has no row', () => {
    const index = buildDesignationConIndex(rows);
    expect(resolveDesignationConIndex(index, 1, 2)).toBe(NO_CONSTELLATION_INDEX);
  });

  it('refuses a cst naming no IAU-88 constellation, naming the row, instead of guessing', () => {
    expect(() => buildDesignationConIndex([{ hd: 1, hip: 1, bayer: 'alf', flamsteed: null, cst: 'Xyz' }]))
      .toThrow(/HD 1 names cst "Xyz", which is no IAU-88 constellation/);
  });
});

describe('alias fields', () => {
  const cells = { hd: 10, hdAlt: [11, 12], hr: null, hrAlt: [7] };

  it('reads every value a field answers to, the displayed one first', () => {
    expect(aliasValues(cells, 'hd')).toEqual([10, 11, 12]);
    expect(aliasValues(cells, 'hr')).toEqual([7]);
  });

  it('writes the first value to the display cell and the rest as aliases, leaving the other field', () => {
    expect(withAliasValues(cells, 'hd', [12])).toEqual({ ...cells, hd: 12, hdAlt: [] });
    expect(withAliasValues(cells, 'hr', [])).toEqual({ ...cells, hr: null, hrAlt: [] });
  });
});
