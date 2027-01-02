import { describe, it, expect } from 'vitest';
import {
  FLAG_NO_LIGHT,
} from '../../../src/catalog-format/record/catalog-pure';
import {
  binaryPrimaries,
  claimedRecords,
  geometricClaims,
  pairVariableClaims,
  PRIMARY_CLAIMANTS,
  type PrimaryClaimant,
  type PrimaryVerdict,
  type RecordGroup,
  groupPrimaryClaims,
  inferBinaries,
  mutualPairs,
  pickBrightest,
  resolveGroups,
  hasGaiaQualityDistance,
  isOpticalDoubleMember,
  OPTICAL_DOUBLE_MIN_SEP_PC,
  type OpticalDoubleStar,
  type OpticalDoubleContext,
  buildHipToIndex,
  BINARY_MAX_SEP_PC,
  type BinaryStar,
} from './binary-flags-pure';
import { enterPhase } from '../record/record-phase';

describe('binary-flags-pure / inferBinaries', () => {
  function makeStar(opts: Omit<BinaryStar, 'flags'>): BinaryStar {
    return { ...opts, flags: 0 };
  }
  const brighterOfEachPair = (stars: BinaryStar[]) =>
    claimedRecords(geometricClaims(stars, inferBinaries(enterPhase('sorted', stars)).mutual, new Set()));

  it('flags a single close pair as a binary', () => {
    // Two stars at 0.001 pc apart — well under BINARY_MAX_SEP_PC (0.005 pc).
    const stars: BinaryStar[] = [
      makeStar({ x: 0, y: 0, z: 0, absmag: 4 }),
      makeStar({ x: 0.001, y: 0, z: 0, absmag: 6 }),
    ];
    const { counts: stats, nearest } = inferBinaries(enterPhase('sorted', stars));
    expect(stats.binaryPairs).toBe(2); // both record the other as companion
    expect(stats.binaryMutualPairs).toBe(1);
    expect(nearest[0]).toBe(1);
    expect(nearest[1]).toBe(0);
  });

  it('claims the brighter (lower absmag) star as the primary', () => {
    const stars: BinaryStar[] = [
      makeStar({ x: 0, y: 0, z: 0, absmag: 6 }),       // dimmer
      makeStar({ x: 0.001, y: 0, z: 0, absmag: 4 }),   // brighter
    ];
    expect(brighterOfEachPair(stars)).toEqual([1]);
  });

  it('does not pair stars that are further apart than BINARY_MAX_SEP_PC', () => {
    const stars: BinaryStar[] = [
      makeStar({ x: 0, y: 0, z: 0, absmag: 4 }),
      makeStar({ x: BINARY_MAX_SEP_PC * 2, y: 0, z: 0, absmag: 6 }),
    ];
    const { counts: stats, nearest } = inferBinaries(enterPhase('sorted', stars));
    expect(stats.binaryPairs).toBe(0);
    expect(nearest[0]).toBe(-1);
    expect(nearest[1]).toBe(-1);
  });

  it('ignores stars exactly at the cutoff (strict less-than)', () => {
    const stars: BinaryStar[] = [
      makeStar({ x: 0, y: 0, z: 0, absmag: 4 }),
      makeStar({ x: BINARY_MAX_SEP_PC, y: 0, z: 0, absmag: 6 }),
    ];
    const { nearest } = inferBinaries(enterPhase('sorted', stars));
    expect(nearest[0]).toBe(-1);
  });

  it('picks the nearest neighbour when several are within range', () => {
    const stars: BinaryStar[] = [
      makeStar({ x: 0,      y: 0, z: 0, absmag: 4 }),
      makeStar({ x: 0.0008, y: 0, z: 0, absmag: 6 }),
      makeStar({ x: 0.003,  y: 0, z: 0, absmag: 5 }),
    ];
    const { nearest } = inferBinaries(enterPhase('sorted', stars));
    expect(nearest[0]).toBe(1); // nearest, not brightest
  });

  it('does not pair a star with itself', () => {
    const stars: BinaryStar[] = [
      makeStar({ x: 0, y: 0, z: 0, absmag: 4 }),
    ];
    const { counts: stats, nearest } = inferBinaries(enterPhase('sorted', stars));
    expect(stats.binaryPairs).toBe(0);
    expect(nearest[0]).toBe(-1);
  });

  it('handles a triple system by pairing each member with its nearest', () => {
    const stars: BinaryStar[] = [
      makeStar({ x: 0,      y: 0, z: 0, absmag: 4 }),    // A — brightest
      makeStar({ x: 0.001,  y: 0, z: 0, absmag: 5 }),    // B
      makeStar({ x: 0.0009, y: 0, z: 0, absmag: 6 }),    // C
    ];
    const { counts, mutual, nearest } = inferBinaries(enterPhase('sorted', stars));
    // Distances: A-B=0.001, A-C=0.0009, B-C=0.0001.
    //   A's nearest is C (0.0009). C's nearest is B (0.0001). B's nearest is C.
    // Only B↔C is mutual; A→C is one-way (C points back to B).
    expect(nearest[0]).toBe(2);
    expect(nearest[1]).toBe(2);
    expect(nearest[2]).toBe(1);
    expect(counts.binaryMutualPairs).toBe(1);
    // Primary = brighter of mutual pair B↔C → B (absmag=5 < C's 6). A is in no
    // mutual pair, so it is NOT claimed even though it is the brightest.
    expect(claimedRecords(geometricClaims(stars, mutual, new Set()))).toEqual([1]);
  });

  it('does not claim stars in non-mutual chains', () => {
    // 1D chain A-B-C-D where the inner B-C gap is the tightest, so
    // A→B and D→C (the outer stars point inward) but neither A nor D
    // is the nearest of anyone — they're chain ends. Only B↔C is
    // mutual.
    //   A=0, B=0.0030, C=0.0040, D=0.0070
    //   distances: A-B=0.0030, B-C=0.0010, C-D=0.0030,
    //              A-C=0.0040, A-D=0.0070 (above cutoff), B-D=0.0040.
    //   A→B (closer than C), B→C (0.0010 beats A's 0.0030),
    //   C→B (0.0010 beats D's 0.0030), D→C (closer than B).
    const stars: BinaryStar[] = [
      makeStar({ x: 0,      y: 0, z: 0, absmag: 3 }),
      makeStar({ x: 0.0030, y: 0, z: 0, absmag: 4 }),
      makeStar({ x: 0.0040, y: 0, z: 0, absmag: 5 }),
      makeStar({ x: 0.0070, y: 0, z: 0, absmag: 6 }),
    ];
    const { counts, mutual, nearest } = inferBinaries(enterPhase('sorted', stars));
    expect(nearest[0]).toBe(1);
    expect(nearest[1]).toBe(2);
    expect(nearest[2]).toBe(1);
    expect(nearest[3]).toBe(2);
    expect(counts.binaryMutualPairs).toBe(1);
    expect(claimedRecords(geometricClaims(stars, mutual, new Set()))).toEqual([1]);
  });

  it('claims one primary per mutual pair when there are several', () => {
    // Two well-separated mutual pairs.
    const stars: BinaryStar[] = [
      makeStar({ x: 0,         y: 0, z: 0, absmag: 4 }),  // pair 1
      makeStar({ x: 0.001,     y: 0, z: 0, absmag: 5 }),
      makeStar({ x: 100,       y: 0, z: 0, absmag: 3 }),  // pair 2 (brightest in catalog)
      makeStar({ x: 100.001,   y: 0, z: 0, absmag: 6 }),
    ];
    expect(brighterOfEachPair(stars)).toEqual([0, 2]);
  });

  it('returns zero counts for an empty input', () => {
    expect(inferBinaries(enterPhase('sorted', [])).counts).toEqual({ binaryPairs: 0, binaryMutualPairs: 0 });
  });

  it('uses 3D distance, not 2D', () => {
    // Two stars separated only along z; would be 0 in xy projection.
    const stars: BinaryStar[] = [
      makeStar({ x: 0, y: 0, z: 0,     absmag: 4 }),
      makeStar({ x: 0, y: 0, z: 0.001, absmag: 6 }),
    ];
    const { nearest } = inferBinaries(enterPhase('sorted', stars));
    expect(nearest[0]).toBe(1);
  });
});

describe('binary-flags-pure / binaryPrimaries', () => {
  const claim = (...records: number[]): PrimaryVerdict[] =>
    records.map((record) => ({ kind: 'claimed', record, group: { id: null, members: [record] } }));
  const nobody: PrimaryClaimant = () => [];

  it('hands each claimant every earlier claim, in PRIMARY_CLAIMANTS order whatever the order they are given in', () => {
    const seen: [string, number[]][] = [];
    const taking = (name: string, ...records: number[]): PrimaryClaimant => (claimed) => {
      seen.push([name, [...claimed]]);
      return claim(...records);
    };
    const { primaries, verdicts } = binaryPrimaries({
      'renderable-companion': taking('renderable-companion'),
      'pair-variable': taking('pair-variable', 7),
      ccdm: taking('ccdm', 1, 4),
      geometric: taking('geometric', 3),
    });
    expect(seen).toEqual([['geometric', []], ['ccdm', [3]], ['pair-variable', [3, 1, 4]], ['renderable-companion', [3, 1, 4, 7]]]);
    expect(seen.map(([name]) => name)).toEqual([...PRIMARY_CLAIMANTS]);
    expect([...primaries].sort()).toEqual([1, 3, 4, 7]);
    expect(verdicts.map((v) => [v.claimant, v.record])).toEqual([['geometric', 3], ['ccdm', 1], ['ccdm', 4], ['pair-variable', 7]]);
  });

  it('a verdict that is no claim sets no bit', () => {
    const group: RecordGroup = { id: null, members: [0, 1] };
    const { primaries } = binaryPrimaries({
      geometric: () => claim(1), ccdm: () => [{ kind: 'group-claimed', record: 0, group, holder: 1 }, { kind: 'optical', record: 2, group }],
      'pair-variable': nobody, 'renderable-companion': nobody,
    });
    expect([...primaries]).toEqual([1]);
  });
});

describe('binary-flags-pure / buildHipToIndex', () => {
  it('maps positive HIPs to their record index and skips null / non-positive', () => {
    const m = buildHipToIndex(enterPhase('sorted', [
      { hip: 100 },
      { hip: null },
      { hip: 0 },
      { hip: 200 },
    ]));
    expect(m.size).toBe(2);
    expect(m.get(100)).toBe(0);
    expect(m.get(200)).toBe(3);
  });

  it('keeps the FIRST occurrence on duplicate HIPs (brightest under absmag-sorted input)', () => {
    const m = buildHipToIndex(enterPhase('sorted', [
      { hip: 100 },
      { hip: 100 },
      { hip: 100 },
    ]));
    expect(m.get(100)).toBe(0);
  });
});

describe('binary-flags-pure / groupPrimaryClaims', () => {
  type Slim = { absmag: number; flags: number; hip: number | null };
  const s = (absmag: number, hip: number | null): Slim => ({ absmag, flags: 0, hip });
  const none = new Set<number>();
  const groups = (stars: Slim[], hips: number[][]) =>
    resolveGroups(hips.map((g) => [null, g] as const), buildHipToIndex(enterPhase('sorted', stars)));
  const kinds = (r: readonly PrimaryVerdict[]) => r.map((v) => [v.kind, v.record]);

  it('claims the brightest in-catalog member of each group', () => {
    const stars = [s(4, 100), s(2, 200), s(6, 300)];
    const r = groupPrimaryClaims(stars, groups(stars, [[100, 200, 300]]), none);
    expect(kinds(r)).toEqual([['claimed', 1]]);
  });

  it('silently drops groups whose HIPs are all missing from the catalog', () => {
    const stars = [s(4, 100), s(5, 200)];
    const r = groupPrimaryClaims(stars, groups(stars, [[999, 1000]]), none);
    expect(r).toEqual([]);
  });

  it('passes its pick over, naming the holder, when an earlier claimant took a member', () => {
    const stars = [s(2, 100), s(5, 200)];
    const r = groupPrimaryClaims(stars, groups(stars, [[100, 200]]), new Set([1]));
    expect(r).toEqual([{ kind: 'group-claimed', record: 0, holder: 1, group: { id: null, members: [0, 1] } }]);
  });

  it('defers to its own earlier group, as to an earlier claimant', () => {
    const stars = [s(2, 100), s(5, 200), s(1, 300)];
    const r = groupPrimaryClaims(stars, groups(stars, [[100, 200], [100, 300]]), none);
    expect(r.map((v) => [v.kind, v.record, v.kind === 'group-claimed' ? v.holder : null])).toEqual([['claimed', 0, null], ['group-claimed', 2, 0]]);
  });

  it('claims one primary per group across multiple groups', () => {
    const stars = [
      s(2, 100), s(3, 101), // group A — 100 brightest
      s(5, 200), s(4, 201), // group B — 201 brightest
    ];
    const r = groupPrimaryClaims(stars, groups(stars, [[100, 101], [200, 201]]), none);
    expect(claimedRecords(r)).toEqual([0, 3]);
  });

  it('skips HIP=0 / null records when building the lookup', () => {
    const stars = [s(2, null), s(4, 0), s(3, 100)];
    expect(claimedRecords(groupPrimaryClaims(stars, groups(stars, [[100]]), none))).toEqual([2]);
  });

  it('breaks ties on the first-encountered index', () => {
    const stars = [s(4, 100), s(4, 200)];
    expect(claimedRecords(groupPrimaryClaims(stars, groups(stars, [[100, 200]]), none))).toEqual([0]);
  });

  it('vetoes the pick the optical gate refuses', () => {
    const stars = [s(2, 100), s(5, 200)];
    const r = groupPrimaryClaims(stars, groups(stars, [[100, 200]]), none, (primaryIdx) => primaryIdx === 0);
    expect(kinds(r)).toEqual([['optical', 0]]);
  });

  it('never runs the optical gate on a group with a claimed member', () => {
    const stars = [s(2, 100), s(5, 200)];
    let called = false;
    const r = groupPrimaryClaims(stars, groups(stars, [[100, 200]]), new Set([1]), () => {
      called = true;
      return true;
    });
    expect(called).toBe(false);
    expect(kinds(r)).toEqual([['group-claimed', 0]]);
  });
});

describe('binary-flags-pure / pickBrightest', () => {
  const s = (absmag: number, flags = 0) => ({ absmag, flags });
  it('returns the lowest-absmag index', () => {
    expect(pickBrightest([s(4), s(2), s(6)], [0, 1, 2])).toBe(1);
  });
  it('never picks a no-light record, whose absmag is no measurement', () => {
    expect(pickBrightest([s(4), s(Number.NaN, FLAG_NO_LIGHT), s(-9, FLAG_NO_LIGHT)], [0, 1, 2])).toBe(0);
    expect(pickBrightest([s(Number.NaN, FLAG_NO_LIGHT)], [0])).toBe(-1);
  });
  it('returns -1 for an empty index list', () => {
    expect(pickBrightest([s(4)], [])).toBe(-1);
  });
});

describe('binary-flags-pure / hasGaiaQualityDistance', () => {
  it('accepts the two tiers that rest on a Gaia parallax', () => {
    expect(hasGaiaQualityDistance('gaia_dr3_inversion')).toBe(true);
    expect(hasGaiaQualityDistance('bailer_jones')).toBe(true);
  });
  it('rejects every tier resting on someone else\'s measurement', () => {
    for (const via of [
      'hip2_parallax', 'cns5_plx', 'gliese_plx', 'simbad_plx',
      'pair_member_parallax', 'lmc_kinematic', 'curated',
    ] as const) {
      expect(hasGaiaQualityDistance(via), via).toBe(false);
    }
  });
});

describe('binary-flags-pure / isOpticalDoubleMember', () => {
  // Two components 3 pc apart on the x-axis, both Gaia-quality, no physical
  // evidence — the canonical optical double.
  function make(overrides: Partial<OpticalDoubleStar>[] = []): OpticalDoubleStar[] {
    const base: OpticalDoubleStar = {
      absmag: 0, flags: 0, x: 0, y: 0, z: 0, hip: null, gaiaSourceId: null,
      distVia: 'bailer_jones', pairComponent: false,
    };
    const stars: OpticalDoubleStar[] = [
      { ...base, hip: 100 },
      { ...base, hip: 200, x: 3 },
    ];
    overrides.forEach((o, i) => Object.assign(stars[i], o));
    return stars;
  }
  const ctx = (over: Partial<OpticalDoubleContext> = {}): OpticalDoubleContext => ({
    physicalHips: new Set(), physicalGaia: new Set(),
    minSepPc: OPTICAL_DOUBLE_MIN_SEP_PC, ...over,
  });

  it('suppresses when the nearest Gaia-quality sibling is beyond the limit', () => {
    expect(isOpticalDoubleMember(0, [0, 1], make(), ctx())).toBe(true);
  });
  it('keeps when the nearest sibling is within the limit', () => {
    const stars = make([{}, { x: 0.5 }]); // 0.5 pc apart
    expect(isOpticalDoubleMember(0, [0, 1], stars, ctx())).toBe(false);
  });
  it('keeps when the primary is a component of a physical pair (by HIP)', () => {
    expect(isOpticalDoubleMember(0, [0, 1], make(), ctx({ physicalHips: new Set([100]) }))).toBe(false);
  });
  it('keeps when the primary is a physical-pair member by Gaia source_id', () => {
    const stars = make([{ gaiaSourceId: 'g1' }]);
    expect(isOpticalDoubleMember(0, [0, 1], stars, ctx({ physicalGaia: new Set(['g1']) }))).toBe(false);
  });
  it('keeps close-pair variables (extrinsic wings earned)', () => {
    const stars = make([{ pairComponent: true }]);
    expect(isOpticalDoubleMember(0, [0, 1], stars, ctx())).toBe(false);
  });
  it('keeps when the primary lacks a Gaia-quality distance', () => {
    const stars = make([{ distVia: 'hip2_parallax' }]);
    expect(isOpticalDoubleMember(0, [0, 1], stars, ctx())).toBe(false);
  });
  it('keeps when no sibling has a Gaia-quality distance to measure against', () => {
    const stars = make([{}, { x: 3, distVia: 'hip2_parallax' }]);
    expect(isOpticalDoubleMember(0, [0, 1], stars, ctx())).toBe(false);
  });
  it('measures the NEAREST sibling — a near Gaia-quality partner keeps the wings even beside a far one', () => {
    const stars: OpticalDoubleStar[] = [
      { absmag: 0, flags: 0, x: 0, y: 0, z: 0, hip: 100, gaiaSourceId: null, distVia: 'bailer_jones', pairComponent: false },
      { absmag: 1, flags: 0, x: 0.3, y: 0, z: 0, hip: 200, gaiaSourceId: null, distVia: 'bailer_jones', pairComponent: false }, // bound
      { absmag: 2, flags: 0, x: 900, y: 0, z: 0, hip: 300, gaiaSourceId: null, distVia: 'bailer_jones', pairComponent: false }, // background
    ];
    expect(isOpticalDoubleMember(0, [0, 1, 2], stars, ctx())).toBe(false);
  });
});

describe('binary-flags-pure / pairVariableClaims', () => {
  const s = (pairComponent: boolean, flags = 0) => ({ pairComponent, flags, absmag: 4 });
  it('claims each close-pair record no earlier claimant took, and passes over one it did', () => {
    const verdicts = pairVariableClaims(enterPhase('sorted', [s(true), s(true), s(false), s(true)]), new Set([1]));
    expect(claimedRecords(verdicts)).toEqual([0, 3]);
    expect(verdicts.filter((v) => v.kind !== 'claimed')).toEqual([{ kind: 'group-claimed', record: 1, holder: 1, group: { id: null, members: [1] } }]);
  });
  it('never claims a no-light record, which is not drawn', () => {
    expect(pairVariableClaims(enterPhase('sorted', [s(true, FLAG_NO_LIGHT)]), new Set())).toEqual([]);
  });
});

describe('binary-flags-pure / mutualPairs', () => {
  it('lists each pair whose members chose each other once, lower index first; one-way choices are not pairs', () => {
    expect(mutualPairs([3, 2, 1, 0, 3, -1])).toEqual([[0, 3], [1, 2]]);
  });
});
