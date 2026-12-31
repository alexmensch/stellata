// The build's half of the composer: which tier reaches the name table, and
// the curated override's join.

import { describe, expect, it } from 'vitest';

import { NO_CONSTELLATION_INDEX } from '../../../src/catalog-format/record/catalog-pure';
import type { ComponentDesignation } from '../companions/record-index/record-index';
import { NO_DESIGNATION_CON } from '../classic-ids/designation-constellation/designation-constellation-pure';
import { assignDisplayNames, yieldStatedLetters, type DisplayNameResult, type DisplayNameSource } from './display-names';
import { allocatedSids, enterPhase } from '../record/record-phase';

const CONSTELLATIONS = [{ code: 'Ori' }, { code: 'Cep' }, { code: 'CMa' }];
const ORI = 0;
const CMA = 2;

function star(over: Partial<DisplayNameSource> = {}): DisplayNameSource {
  return {
    iauName: null,
    eponym: null,
    bayer: null,
    bayerSup: null,
    bayerComponent: null,
    flam: null,
    gould: null,
    gouldHalf: null,
    gcvsName: null,
    hip: null,
    hd: null,
    hr: null,
    hdAlt: [],
    hrAlt: [],
    gl: null,
    conIndex: NO_CONSTELLATION_INDEX,
    desigCon: NO_DESIGNATION_CON,
    ...over,
  };
}

const noComponents = new Map<number, ComponentDesignation>();

function labelOf(out: DisplayNameResult, i: number): string | undefined {
  const { name } = out.records[i];
  return name.kind === 'unlabelled' ? undefined : name.label;
}

describe('yieldStatedLetters', () => {
  const system = (letters: [number, string][]) => new Map(letters.map(([i, comp]): [number, ComponentDesignation] => [i, { comp, primaryIdx: 0, inSystem: true }]));

  it('takes an authority\'s letter from a record where WDS gives it to another of the system, minted or adopted alike (f Pup, ξ Sco)', () => {
    const stars = enterPhase('sorted', [star({ bayer: 'f', bayerComponent: 'C' }), star({}), star({ bayer: 'p', bayerComponent: 'B' })]);
    expect([...yieldStatedLetters(stars, system([[0, 'A'], [1, 'C']]))]).toEqual([[0, { comp: 'C', to: 1 }]]);
    expect(stars.map((s) => s.bayerComponent)).toEqual([null, null, 'B']);
  });

  it('keeps a letter WDS gives the same record, or no record', () => {
    const stars = enterPhase('sorted', [star({ bayerComponent: 'A' }), star({ bayerComponent: 'D' })]);
    expect(yieldStatedLetters(stars, system([[0, 'A'], [1, 'B']])).size).toBe(0);
  });
});

describe('assignDisplayNames', () => {
  it('hands only the NAME tiers to the name table', () => {
    // catalog.bin's name table carries the authority tiers alone so first
    // paint has names; a record displaying a DESIGNATION carries none and
    // the runtime composes it off the search index.
    const stars = [
      star({ iauName: 'Sirius', hip: 32349 }),
      star({ bayer: 'θ', bayerSup: 1, desigCon: { via: 'iv27a', index: ORI } }),
      star({ hip: 11767 }),
    ];
    const out = assignDisplayNames(enterPhase('sorted', stars), noComponents, CONSTELLATIONS, new Map(), allocatedSids([1, 2, 3]));

    expect(out.displayNames).toEqual(['Sirius', null, null]);
    expect(out.records.map(({ name }) => (name.kind === 'unlabelled' ? null : name.tier))).toEqual(['iau', 'bayer', 'catalogue']);
    expect(labelOf(out, 1)).toBe('θ¹ Ori');
  });

  it('labels a record with several HD or HR numbers by the lowest', () => {
    const stars = [star({ hd: 281098, hdAlt: [35908] }), star({ hr: 7002, hrAlt: [7001] })];
    const out = assignDisplayNames(enterPhase('sorted', stars), noComponents, CONSTELLATIONS, new Map(), allocatedSids([1, 2]));
    expect([labelOf(out, 0), labelOf(out, 1)]).toEqual(['HD 35908', 'HR 7001']);
  });

  it('renders a designation against dc, never the positional constellation', () => {
    // ρ Aql sits in Delphinus and is ρ Aquilae permanently; the positional
    // index would rename it (/docs/star-naming.md#6-rendering--glyphs-everywhere-no-fallback-path).
    const stars = [star({ bayer: 'δ', conIndex: CMA, desigCon: { via: 'iv27a', index: 1 } })];
    assignDisplayNames(enterPhase('sorted', stars), noComponents, CONSTELLATIONS, new Map(), allocatedSids([1]));
    expect(
      labelOf(assignDisplayNames(enterPhase('sorted', stars), noComponents, CONSTELLATIONS, new Map(), allocatedSids([1])), 0),
    ).toBe('δ Cep');
  });

  it('falls back to the positional constellation where no dc is stated', () => {
    const stars = [star({ bayer: 'δ', conIndex: CMA })];
    const out = assignDisplayNames(enterPhase('sorted', stars), noComponents, CONSTELLATIONS, new Map(), allocatedSids([1]));
    expect(labelOf(out, 0)).toBe('δ CMa');
    expect(out.records[0].dc).toEqual({ from: 'positional', index: CMA });
  });

  it('leaves a record with nothing to display unlabelled', () => {
    const stars = [star()];
    const out = assignDisplayNames(enterPhase('sorted', stars), noComponents, CONSTELLATIONS, new Map(), allocatedSids([1]));
    expect(out.displayNames).toEqual([null]);
    expect(out.records[0].name).toEqual({ kind: 'unlabelled' });
  });

  it('applies a curated override above the authority name, keyed on SID', () => {
    const stars = [star({ iauName: 'Sirius', hip: 32349 })];
    const out = assignDisplayNames(
      enterPhase('sorted', stars), noComponents, CONSTELLATIONS, new Map([[77, 'Overridden']]), allocatedSids([77]),
    );
    expect(out.displayNames).toEqual(['Overridden']);
    expect(out.records[0].name).toMatchObject({ kind: 'own', tier: 'override' });
    expect(out.counts.namingOverrides).toBe(1);
  });

  it('fails the build on an override SID no record carries', () => {
    // The one tier no published source can be re-read to check, so an
    // unmatched row must not count as applied and display nothing.
    const stars = [star({ hip: 32349 })];
    expect(() => assignDisplayNames(
      enterPhase('sorted', stars), noComponents, CONSTELLATIONS, new Map([[404, 'Ghost']]), allocatedSids([77]),
    )).toThrow(/SID\(s\) no record carries: 404/);
  });

  it('reports every label two records both compose', () => {
    // Injective given (naming anchor, component letter), so a survivor is
    // two catalogue entries claiming one designation — a data finding.
    const stars = [
      star({ gcvsName: 'NSV 01117' }),
      star({ gcvsName: 'NSV 01117' }),
      star({ hip: 1 }),
    ];
    const out = assignDisplayNames(enterPhase('sorted', stars), noComponents, CONSTELLATIONS, new Map(), allocatedSids([1, 2, 3]));
    expect([...out.duplicates]).toEqual([['NSV 01117', [0, 1]]]);
    expect(out.counts.namingDuplicateLabels).toBe(1);
    expect(out.counts.namingDuplicateRecords).toBe(2);
  });

  it('borrows the anchor base for a component with nothing of its own', () => {
    const stars = [star({ iauName: 'Sirius', hip: 32349 }), star()];
    const components = new Map<number, ComponentDesignation>([
      [0, { comp: 'A', primaryIdx: 0, inSystem: true }],
      [1, { comp: 'B', primaryIdx: 0, inSystem: true }],
    ]);
    const out = assignDisplayNames(enterPhase('sorted', stars), components, CONSTELLATIONS, new Map(), allocatedSids([1, 2]));
    expect(labelOf(out, 1)).toBe('Sirius B');
    expect(out.records[1].name).toMatchObject({ kind: 'borrowed', tier: 'iau' });
    // A borrowed label carries the ANCHOR's tier, so a component borrowing
    // an approved name reaches the name table too — which is why the table
    // holds more records than the authority names outright.
    expect(out.displayNames).toEqual(['Sirius', 'Sirius B']);
  });

  it('keeps a borrowed DESIGNATION base out of the name table', () => {
    // The same borrow off a Bayer anchor composes at runtime instead: only
    // the NAME tiers reach catalog.bin.
    const stars = [star({ bayer: 'θ', bayerSup: 1, desigCon: { via: 'iv27a', index: ORI } }), star()];
    const components = new Map<number, ComponentDesignation>([
      [1, { comp: 'C', primaryIdx: 0, inSystem: true }],
    ]);
    const out = assignDisplayNames(enterPhase('sorted', stars), components, CONSTELLATIONS, new Map(), allocatedSids([1, 2]));
    expect(labelOf(out, 1)).toBe('θ¹ Ori C');
    expect(out.displayNames).toEqual([null, null]);
  });
});
