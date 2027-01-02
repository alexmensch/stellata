// @reads-build
import { beforeAll, describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';

import { loadStoredEdges } from '../../../sid/stored-edges';
import { syntheticGaiaBridges } from '../../../sid/sid-pure';

import { makeStar as makeStarWithDefaults } from '../../parse/star-fixture';
import type { Star } from '../../parse/stars-parse';
import type { MultiplesTsvRow } from '../multiples-row';
import { inheritedFrom } from '../../../binaries/multiples-record-pure';
import { multiplesRow } from '../multiples-fixture';
import { systemLookup, systemRows } from '../identity/system-members-pure';
import {
  buildCatalogRowIndexMap,
  buildComponentDesignations,
  renderableOrbitRelations,
  resolvedMemberIndices,
  renderableCompanionClaims,
} from './record-index';
import { claimedRecords } from '../../multiplicity/binary-flags-pure';
import { pairsFromRows } from '../../../binaries/pairs-pure';
import { resolvePairs } from './pair-resolution-pure';
import type { CatalogRowIndexMap } from './catalog-row-index-map-pure';
import { REPO_ROOT, publicFile } from '../../../util/paths';
import { PUBLIC_FILES } from '../../../../src/catalog-format/public-artifacts/public-artifacts';
import { BUILD_FILES } from '../../../../src/catalog-format/pipeline-outputs/build-files';
import { resolve } from 'node:path';
import { enterPhase } from '../../record/record-phase';

const resolved = (rows: MultiplesTsvRow[], stars: Star[]) =>
  resolvePairs(pairsFromRows(rows), buildCatalogRowIndexMap(enterPhase('sorted', stars)));

function makeStar(overrides: Partial<Star> = {}): Star {
  return makeStarWithDefaults({
    absmag: 5.0, ci: 0.65, spectral: { kind: 'mk', letter: 4, subclass: null, lumClass: 2 }, ...overrides,
  });
}

describe('buildCatalogRowIndexMap', () => {
  it('addresses a bridged component under its synth key', () => {
    const stars = [makeStar({ gaiaSourceId: 'g9' })];
    const map = buildCatalogRowIndexMap(
      enterPhase('sorted', stars), new Map([['synth-W1-B', 'g9']]),
    );
    expect(map.bySynth['synth-W1-B']).toBe(0);
    // Addressing only -- the record's own designations are untouched.
    expect(stars[0].syntheticId).toBeNull();
  });

  it('never lets a bridge shadow a record that owns the synth key', () => {
    const stars = [
      makeStar({ gaiaSourceId: 'g9' }),
      makeStar({ syntheticId: 'synth-W1-B' }),
    ];
    const map = buildCatalogRowIndexMap(
      enterPhase('sorted', stars), new Map([['synth-W1-B', 'g9']]),
    );
    expect(map.bySynth['synth-W1-B']).toBe(1);
  });

  it('indexes by gaia and hip, first occurrence wins on collision', () => {
    const stars: Star[] = [
      makeStar({ gaiaSourceId: 'g1', hip: 100 }),
      makeStar({ gaiaSourceId: 'g2', hip: 100 }),  // hip collision
      makeStar({ gaiaSourceId: null, hip: 101 }),
    ];
    const map = buildCatalogRowIndexMap(enterPhase('sorted', stars));
    expect(map.byGaia.g1).toBe(0);
    expect(map.byGaia.g2).toBe(1);
    expect(map.byHip['100']).toBe(0);  // first occurrence
    expect(map.byHip['101']).toBe(2);
  });

  it('omits records with no gaia and no hip', () => {
    const stars: Star[] = [makeStar(), makeStar({ gaiaSourceId: 'g1' })];
    const map = buildCatalogRowIndexMap(enterPhase('sorted', stars));
    expect(Object.keys(map.byGaia)).toEqual(['g1']);
    expect(Object.keys(map.byHip)).toHaveLength(0);
    expect(Object.keys(map.bySynth)).toHaveLength(0);
  });

  it('indexes synthetic-ID records into bySynth', () => {
    const stars: Star[] = [
      makeStar({ gaiaSourceId: 'g1', hip: 100 }),
      makeStar({ syntheticId: 'synth-03082+4057-Ab' }),
      makeStar({ syntheticId: 'synth-03082+4057-Aa2' }),
    ];
    const map = buildCatalogRowIndexMap(enterPhase('sorted', stars));
    expect(map.bySynth['synth-03082+4057-Ab']).toBe(1);
    expect(map.bySynth['synth-03082+4057-Aa2']).toBe(2);
    // Synthetic-only records carry no gaia/hip key.
    expect(Object.keys(map.byGaia)).toEqual(['g1']);
    expect(Object.keys(map.byHip)).toEqual(['100']);
  });
});

describe('renderableCompanionClaims', () => {
  let winged: Star[] = [];
  /** `earlier`: the records an earlier claimant took. */
  const wing = (rows: MultiplesTsvRow[], stars: Star[], earlier: Star[] = []) => {
    const claims = claimedRecords(renderableCompanionClaims(
      resolved(rows, stars), enterPhase('sorted', stars), new Set(earlier.map((s) => stars.indexOf(s))),
    ));
    winged = [...earlier, ...claims.map((i) => stars[i])];
    return claims.length;
  };
  const isWinged = (s: Star) => winged.includes(s);

  it('wings the brightest member of a physical pair with a distinct companion', () => {
    const a = makeStar({ hip: 100, absmag: 1.0 });
    const b = makeStar({ hip: 200, absmag: 4.0 });
    const rows = [
      multiplesRow({ systemId: 'W1-AB', comp: 'A', hip: 100, orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W1-AB', comp: 'B', hip: 200, orbitRole: 'secondary' }),
    ];
    expect(wing(rows, [a, b])).toBe(1);
    expect(isWinged(a)).toBe(true);
    expect(isWinged(b)).toBe(false);
  });

  it('adds exactly one glyph per hierarchical system, on its brightest drawn-pair end', () => {
    const a = makeStar({ hip: 100, absmag: 1.0 });
    const b = makeStar({ hip: 200, absmag: 4.0 });
    const c = makeStar({ hip: 300, absmag: 3.0 });
    const rows = [
      multiplesRow({ systemId: 'W1-AB', comp: 'A', hip: 100, orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W1-AB', comp: 'B', hip: 200, orbitRole: 'secondary' }),
      multiplesRow({ systemId: 'W1-AC', comp: 'A', hip: 100, orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W1-AC', comp: 'C', hip: 300, orbitRole: 'secondary' }),
    ];
    expect(wing(rows, [a, b, c])).toBe(1);
    expect(isWinged(a)).toBe(true);
    expect(isWinged(b)).toBe(false);
    expect(isWinged(c)).toBe(false);
  });

  it('skips a system an earlier claimant already took on a drawn-pair end', () => {
    const a = makeStar({ hip: 100, absmag: 1.0 });
    const b = makeStar({ hip: 200, absmag: 4.0 });
    const rows = [
      multiplesRow({ systemId: 'W1-AB', comp: 'A', hip: 100, orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W1-AB', comp: 'B', hip: 200, orbitRole: 'secondary' }),
    ];
    expect(wing(rows, [a, b], [b])).toBe(0);
    expect(isWinged(a)).toBe(false);
  });

  it('puts the glyph only on an end of a drawn pair, never on a brighter undrawn member', () => {
    // A,BC: the compound BC resolves to no record, so binaries.bin draws only
    // B against C.
    const a = makeStar({ hip: 100, absmag: 1.0 });
    const b = makeStar({ hip: 200, absmag: 4.0 });
    const c = makeStar({ hip: 300, absmag: 6.0 });
    const rows = [
      multiplesRow({ systemId: 'W1-A,BC', comp: 'A', hip: 100, orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W1-A,BC', comp: 'BC', orbitRole: 'secondary' }),
      multiplesRow({ systemId: 'W1-BC', comp: 'B', hip: 200, orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W1-BC', comp: 'C', hip: 300, orbitRole: 'secondary' }),
    ];
    expect(wing(rows, [a, b, c])).toBe(1);
    expect([a, b, c].map(isWinged)).toEqual([false, true, false]);
  });

  it('still wings the drawn pair when an earlier claimant took only a member with no drawn companion', () => {
    const a = makeStar({ hip: 100, absmag: 1.0 });
    const b = makeStar({ hip: 200, absmag: 4.0 });
    const c = makeStar({ hip: 300, absmag: 6.0 });
    const rows = [
      multiplesRow({ systemId: 'W1-A,BC', comp: 'A', hip: 100, orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W1-A,BC', comp: 'BC', orbitRole: 'secondary' }),
      multiplesRow({ systemId: 'W1-BC', comp: 'B', hip: 200, orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W1-BC', comp: 'C', hip: 300, orbitRole: 'secondary' }),
    ];
    expect(wing(rows, [a, b, c], [a])).toBe(1);
    expect([a, b, c].map(isWinged)).toEqual([true, true, false]);
  });

  it('wings no system that draws no pair', () => {
    const a = makeStar({ hip: 100, absmag: 1.0 });
    const rows = [
      multiplesRow({ systemId: 'W1-A,BC', comp: 'A', hip: 100, orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W1-A,BC', comp: 'BC', orbitRole: 'secondary' }),
    ];
    expect(wing(rows, [a])).toBe(0);
    expect(isWinged(a)).toBe(false);
  });

  it('re-homes a pair primary carrying no identifier onto its PARENT component', () => {
    // WDS 02536-6420 (README.md#the-parent-re-home); BC is Ba,Bb's parent pair.
    const b = makeStar({ hip: 200, absmag: 4.0 });
    const bb = makeStar({ syntheticId: 'synth-W1-Bb', absmag: 9.0 });
    const rows = [
      multiplesRow({ systemId: 'W1-BC', comp: 'B', hip: 200, orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W1-BC', comp: 'C', orbitRole: 'secondary' }),
      multiplesRow({ systemId: 'W1-Ba,Bb', comp: 'Ba', orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W1-Ba,Bb', comp: 'Bb', orbitRole: 'secondary' }),
    ];
    expect(wing(rows, [b, bb])).toBe(1);
    expect(isWinged(b)).toBe(true);
    expect(isWinged(bb)).toBe(false);
  });

  it('resolves a blended secondary through its synth slot (id-first collides on the primary)', () => {
    // Aa and Ab share the primary's Gaia source; promotion minted a synth
    // record for Ab. id-first resolve lands on Aa, the synth retry recovers
    // the distinct companion.
    const aa = makeStar({ hip: 100, gaiaSourceId: 'g5', absmag: 1.0 });
    const ab = makeStar({ syntheticId: 'synth-W1-Ab', absmag: 12.0 });
    const rows = [
      multiplesRow({ systemId: 'W1-Aa,Ab', comp: 'Aa', hip: 100, gaiaSourceId: 'g5', orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W1-Aa,Ab', comp: 'Ab', hip: 100, gaiaSourceId: 'g5', orbitRole: 'secondary' }),
    ];
    expect(wing(rows, [aa, ab])).toBe(1);
    expect(isWinged(aa)).toBe(true);
    expect(isWinged(ab)).toBe(false);
  });

  it('canonicalises a WDS-truncated digit secondary to its synth slot', () => {
    // Stage 6 emits comp="2" for the secondary side of an "Aa1,2" pair;
    // the synth key is minted from the canonical "Aa2".
    const aa1 = makeStar({ hip: 100, absmag: 1.0 });
    const aa2 = makeStar({ syntheticId: 'synth-W1-Aa2', absmag: 8.0 });
    const rows = [
      multiplesRow({ systemId: 'W1-Aa1,2', comp: 'Aa1', hip: 100, orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W1-Aa1,2', comp: '2', hip: 100, orbitRole: 'secondary' }),
    ];
    expect(wing(rows, [aa1, aa2])).toBe(1);
    expect(isWinged(aa1)).toBe(true);
  });

  it('re-homes a blended non-anchor primary through its synth slot (secondary stays on the anchor)', () => {
    // Castor BC pattern: the pair's primary (Ca) carries the system anchor's
    // gaia, so its id-first resolve lands on the anchor; its own synth slot is
    // the true companion end. The secondary (Cb) blends onto the anchor too but
    // was never promoted (no synth). Without the primary synth retry the pair
    // reads pri == sec == anchor and the system is wrongly left unwinged.
    const BLEND_OF_A = inheritedFrom('A', 'blend');
    const anchor = makeStar({ hip: 100, gaiaSourceId: 'g5', absmag: 1.0 });
    const caSynth = makeStar({ syntheticId: 'synth-W1-Ca', absmag: 5.0 });
    const rows = [
      multiplesRow({ systemId: 'W1-Ca,Cb', comp: 'Ca', hip: 100, hipOrigin: BLEND_OF_A, gaiaSourceId: 'g5', gaiaOrigin: BLEND_OF_A, orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W1-Ca,Cb', comp: 'Cb', hip: 100, gaiaSourceId: 'g5', orbitRole: 'secondary' }),
    ];
    expect(wing(rows, [anchor, caSynth])).toBe(1);
    expect(isWinged(anchor)).toBe(true);
    expect(isWinged(caSynth)).toBe(false);
  });

  it('leaves a degenerate pair (secondary collapses onto the primary, no synth slot) unwinged', () => {
    const aa = makeStar({ hip: 100, gaiaSourceId: 'g5', absmag: 1.0 });
    const rows = [
      multiplesRow({ systemId: 'W1-Aa,Ab', comp: 'Aa', hip: 100, gaiaSourceId: 'g5', orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W1-Aa,Ab', comp: 'Ab', hip: 100, gaiaSourceId: 'g5', orbitRole: 'secondary' }),
    ];
    expect(wing(rows, [aa])).toBe(0);
    expect(isWinged(aa)).toBe(false);
  });

  it('ignores standalone rows (not a side of a rendered pair)', () => {
    const a = makeStar({ hip: 100, absmag: 1.0 });
    const rows = [
      multiplesRow({ systemId: 'W1-_A', comp: 'A', hip: 100, orbitRole: 'standalone' }),
    ];
    expect(wing(rows, [a])).toBe(0);
    expect(isWinged(a)).toBe(false);
  });
});

describe('renderableOrbitRelations', () => {
  const ORBIT = { pDays: 276.4, tJd: 2451545.0, e: 0.277, aAU: 0.97, omegaRad: 0.5, q: 0.5 };

  it('pairs a sub-letter orbit through the parent record its primary resolves to', () => {
    // 02291+2252: Ba carries B's Gaia source, so it resolves onto the B record;
    // Bb is the synth slot. binaries.bin animates B against Bb.
    const a = makeStar({ gaiaSourceId: 'gA' });
    const b = makeStar({ gaiaSourceId: 'gB', hip: 11572 });
    const bb = makeStar({ syntheticId: 'synth-02291+2252-Bb' });
    const rows = [
      multiplesRow({ systemId: '02291+2252-AB', comp: 'A', gaiaSourceId: 'gA', orbitRole: 'primary' }),
      multiplesRow({ systemId: '02291+2252-AB', comp: 'B', gaiaSourceId: 'gB', hip: 11572 }),
      multiplesRow({
        systemId: '02291+2252-Ba,Bb', comp: 'Ba', gaiaSourceId: 'gB', hip: 11572,
        orbitRole: 'primary', ...ORBIT,
      }),
      multiplesRow({
        systemId: '02291+2252-Ba,Bb', comp: 'Bb', gaiaSourceId: 'gB', hip: 11572, ...ORBIT,
      }),
    ];
    expect(renderableOrbitRelations(resolved(rows, [a, b, bb])))
      .toEqual([[1, 2]]);
  });

  it('leaves out a rendered pair with no renderable orbit', () => {
    const a = makeStar({ hip: 100 });
    const b = makeStar({ hip: 200 });
    const rows = [
      multiplesRow({ systemId: 'W1-AB', comp: 'A', hip: 100, orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W1-AB', comp: 'B', hip: 200 }),
    ];
    expect(renderableOrbitRelations(resolved(rows, [a, b]))).toEqual([]);
  });
});

describe('resolvedMemberIndices', () => {
  it('collects both own ends of every pair whose primary resolves, and nothing else', () => {
    const a = makeStar({ hip: 100 });
    const ab = makeStar({ syntheticId: 'synth-W1-Ab' });
    const c = makeStar({ hip: 300 });
    const rows = [
      multiplesRow({ systemId: 'W1-Aa,Ab', comp: 'Aa', hip: 100, orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W1-Aa,Ab', comp: 'Ab', hip: 100, orbitRole: 'secondary' }),
      multiplesRow({ systemId: 'W2-AB', comp: 'A', hip: 999, orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W2-AB', comp: 'B', hip: 300, orbitRole: 'secondary' }),
    ];
    expect([...resolvedMemberIndices(resolved(rows, [a, ab, c]))].sort()).toEqual([0, 1]);
  });

  it('counts a blended primary whose secondary collapses onto it', () => {
    const aa = makeStar({ hip: 100, gaiaSourceId: 'g5' });
    const rows = [
      multiplesRow({ systemId: 'W1-Aa,Ab', comp: 'Aa', hip: 100, gaiaSourceId: 'g5', orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W1-Aa,Ab', comp: 'Ab', hip: 100, gaiaSourceId: 'g5', orbitRole: 'secondary' }),
    ];
    expect([...resolvedMemberIndices(resolved(rows, [aa]))]).toEqual([0]);
  });
});

describe('buildComponentDesignations', () => {
  const designate = (rows: MultiplesTsvRow[], stars: Star[]) =>
    buildComponentDesignations(resolved(rows, stars), systemLookup(systemRows(rows))).designations;

  it('maps every component (including the primary) to the primary as base', () => {
    // α Cen shape: A (the Bayer-bearing primary) + B resolve by HIP, C by
    // Gaia; A recurs across the AB and AC rows and dedups to one designation.
    const a = makeStar({ hip: 71683 });
    const b = makeStar({ hip: 71681 });
    const c = makeStar({ hip: 70890, gaiaSourceId: '5853498713190525696' });
    const rows = [
      multiplesRow({ systemId: 'W-AB', comp: 'A', hip: 71683, orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W-AB', comp: 'B', hip: 71681, orbitRole: 'secondary' }),
      multiplesRow({ systemId: 'W-AC', comp: 'A', hip: 71683, orbitRole: 'primary' }),
      multiplesRow({
        systemId: 'W-AC', comp: 'C', hip: 70890,
        gaiaSourceId: '5853498713190525696', orbitRole: 'secondary',
      }),
    ];
    const m = designate(rows, [a, b, c]);
    expect(m.get(0)).toEqual({ comp: 'A', primaryIdx: 0, inSystem: true });
    expect(m.get(1)).toEqual({ comp: 'B', primaryIdx: 0, inSystem: true });
    expect(m.get(2)).toEqual({ comp: 'C', primaryIdx: 0, inSystem: true });
  });

  it.each([
    ['whose primary nothing measures (02193-0259 C, HD 14411)', null, false],
    ['whose primary measures its own distance (12392-0800 D, HIP 61721)', 746, false],
    ['placed at the anchor\'s distance', 91.7, true],
  ])('marks a letter by whether its pair is of the anchor\'s system: one %s', (_, bDistPc, inSystem) => {
    const rows = [
      multiplesRow({ systemId: 'W-Aa,Ab', comp: 'Aa', hip: 10826, orbitRole: 'primary', distPc: 91.7 }),
      multiplesRow({ systemId: 'W-Aa,Ab', comp: 'Ab', orbitRole: 'secondary', distPc: 91.7 }),
      multiplesRow({ systemId: 'W-BC', comp: 'B', hip: 5, orbitRole: 'primary', distPc: bDistPc }),
      multiplesRow({ systemId: 'W-BC', comp: 'C', gaiaSourceId: '7', orbitRole: 'secondary', distPc: 746 }),
    ];
    const held = [makeStar({ hip: 10826 }), makeStar({ gaiaSourceId: '7' })];
    const c = { comp: 'C', primaryIdx: 0, inSystem };
    expect(designate(rows, held).get(1)).toEqual(c);
    expect(designate(rows, [...held, makeStar({ hip: 5 })]).get(1)).toEqual(c);
  });

  it('letters a star from its own system before a root that only lists it', () => {
    const rows = [
      multiplesRow({ systemId: 'V-AB', comp: 'A', hip: 1, orbitRole: 'primary', distPc: 90 }),
      multiplesRow({ systemId: 'V-AB', comp: 'B', orbitRole: 'secondary', distPc: 90 }),
      multiplesRow({ systemId: 'V-DE', comp: 'D', hip: 3, orbitRole: 'primary', distPc: 400 }),
      multiplesRow({ systemId: 'V-DE', comp: 'E', orbitRole: 'secondary', distPc: 400 }),
      multiplesRow({ systemId: 'W-AB', comp: 'A', hip: 2, orbitRole: 'primary', distPc: 400 }),
      multiplesRow({ systemId: 'W-AB', comp: 'B', hip: 3, orbitRole: 'secondary', distPc: 400 }),
    ];
    const m = designate(rows, [makeStar({ hip: 1 }), makeStar({ hip: 2 }), makeStar({ hip: 3 })]);
    expect(m.get(2)).toEqual({ comp: 'B', primaryIdx: 1, inSystem: true });
  });

  it('letters a star by its own token before a compound naming it (μ Her B)', () => {
    const rows = [
      multiplesRow({ systemId: 'W-A,BC', comp: 'A', hip: 1, orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W-A,BC', comp: 'BC', gaiaSourceId: 'gb', orbitRole: 'secondary' }),
      multiplesRow({ systemId: 'W-BC', comp: 'B', gaiaSourceId: 'gb', orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W-BC', comp: 'C', gaiaSourceId: 'gc', orbitRole: 'secondary' }),
    ];
    const m = designate(rows, [makeStar({ hip: 1 }), makeStar({ gaiaSourceId: 'gb' }), makeStar({ gaiaSourceId: 'gc' })]);
    expect([0, 1, 2].map((i) => m.get(i)?.comp)).toEqual(['A', 'B', 'C']);
  });

  it('resolves a blended secondary through its synth slot', () => {
    const aa = makeStar({ hip: 100, gaiaSourceId: 'g5' });
    const ab = makeStar({ syntheticId: 'synth-W1-Ab' });
    const rows = [
      multiplesRow({ systemId: 'W1-Aa,Ab', comp: 'Aa', hip: 100, gaiaSourceId: 'g5', orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W1-Aa,Ab', comp: 'Ab', hip: 100, gaiaSourceId: 'g5', orbitRole: 'secondary' }),
    ];
    const m = designate(rows, [aa, ab]);
    expect(m.get(1)).toEqual({ comp: 'Ab', primaryIdx: 0, inSystem: true });
  });

  it('omits a secondary that collapses onto the primary (no distinct record)', () => {
    const aa = makeStar({ hip: 100, gaiaSourceId: 'g5' });
    const rows = [
      multiplesRow({ systemId: 'W1-Aa,Ab', comp: 'Aa', hip: 100, gaiaSourceId: 'g5', orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W1-Aa,Ab', comp: 'Ab', hip: 100, gaiaSourceId: 'g5', orbitRole: 'secondary' }),
    ];
    const m = designate(rows, [aa]);
    expect(m.get(0)).toEqual({ comp: 'Aa', primaryIdx: 0, inSystem: true });
    expect(m.size).toBe(1);
  });

  it('skips a system whose primary does not resolve', () => {
    const b = makeStar({ hip: 200 });
    const rows = [
      multiplesRow({ systemId: 'W1-AB', comp: 'A', hip: 100, orbitRole: 'primary' }),
      multiplesRow({ systemId: 'W1-AB', comp: 'B', hip: 200, orbitRole: 'secondary' }),
    ];
    expect(designate(rows, [b]).size).toBe(0);
  });
});

// A same-as edge is the only witness that a Gaia source the catalogue admitted
// IS a WDS component the build otherwise mints under a synth key. When the two
// keys disagree, one physical star ships twice. Gaia DR4 admits another tranche
// of sources against these same standing edges, so this guard has to outlive
// the fix that prompted it.
//
// The other half of the class -- a refused mint that leaves the star drawn once
// but UNNAMED -- is not stateable here, because an edge whose row the promotion
// legitimately dropped (unresolved compound, refused parallax) is
// indistinguishable from one it silently failed to key. That half is guarded by
// the promotion unit tests and by the `componentDesignations` /
// `naming.name.unlabelled` build counts, which is why their snapshot diff is read
// rather than refreshed.
const BRIDGE_FIXTURES_READY = existsSync(resolve(REPO_ROOT, BUILD_FILES.catalogRowIndexMap));
if (!BRIDGE_FIXTURES_READY) {
  // eslint-disable-next-line no-console
  console.warn(
    '[record-index] skipping the same-as bridge invariant — '
    + 'build/catalog-row-index-map.json missing. Run `pnpm run build:catalog`.',
  );
}

/** README.md#the-lettered-twins */
const TWINS_AWAITING_BINDING_REVIEW = ['Gl 894.2B'];

describe.skipIf(!BRIDGE_FIXTURES_READY)('the same-as bridge, over the built catalogue', () => {
  let map: CatalogRowIndexMap;
  let bridges: ReturnType<typeof syntheticGaiaBridges>;
  beforeAll(() => {
    map = JSON.parse(readFileSync(resolve(REPO_ROOT, BUILD_FILES.catalogRowIndexMap), 'utf-8')) as CatalogRowIndexMap;
    bridges = syntheticGaiaBridges(loadStoredEdges());
  });

  it('reaches at least one source this catalogue admits', () => {
    const admitted = [...bridges].filter(([, g]) => map.byGaia[g] !== undefined);
    expect(admitted.length).toBeGreaterThan(0);
  });

  it('draws no lettered Gliese star beside the companion of its letter', () => {
    interface Entry { i: number; gl?: string; cl?: string; cp?: number }
    const entries = JSON.parse(readFileSync(publicFile(PUBLIC_FILES.searchIndex), 'utf-8')) as Entry[];
    const companion = new Map<string, number>(entries.flatMap((e) => (e.cl !== undefined && e.cp !== undefined ? [[`${e.cp} ${e.cl}`, e.i] as const] : [])));
    const primary = new Map(entries.flatMap((e) => (e.gl?.endsWith('A') === true ? [[e.gl.slice(0, -1), e.i] as const] : [])));
    const twinned = entries.flatMap(({ i, gl, cl }) => {
      const [, number, letter] = /^(.*\d)([B-Z])$/.exec(gl ?? '') ?? [];
      const other = letter === undefined ? undefined : companion.get(`${primary.get(number)} ${letter}`);
      return cl !== undefined || other === undefined || other === i ? [] : [gl];
    });
    expect(twinned).toEqual(TWINS_AWAITING_BINDING_REVIEW);
  });

  it('never leaves one physical star on two records', () => {
    const twinned: string[] = [];
    for (const [synthKey, gaiaId] of bridges) {
      const byGaia = map.byGaia[gaiaId];
      const bySynth = map.bySynth[synthKey];
      if (byGaia === undefined || bySynth === undefined) continue;
      if (bySynth !== byGaia) twinned.push(synthKey);
    }
    expect(twinned).toEqual([]);
  });
});
