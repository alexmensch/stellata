import { describe, expect, it } from 'vitest';

import type { Ownership } from '../assignment/star-assignment-pure';
import {
  auditBindingIntegrity, bfsOffset, bindingAuditSourceIds, bindingIntegrityCounts, enforceBindingVerdicts, verdictTouches,
  type BindingCandidate, type BindingVerdict, type Edge,
} from './binding-audit-pure';
import { componentsOf, resolveViaOf } from '../components-pure';
import { astrometryMap, biAstro, biSystem, indices, ids, type BiRow, binderOver } from '../resolve-fixture';
import { inheritedFrom, OWN } from '../../multiples-record-pure';

/** Over no rows: every star undecided, and so admitted. */
const { binder: OPEN, assignment: OPEN_ASSIGNMENT } = binderOver();

describe('bfsOffset', () => {
  const edge = (eastArcsec: number, epoch: number): Edge => ({ eastArcsec, northArcsec: 0, epoch });
  it('composes a multi-hop chain and carries the epoch of the edge reaching the goal', () => {
    const adj = new Map([
      ['A', new Map([['B', edge(5, 2016)]])],
      ['B', new Map([['A', edge(-5, 2016)], ['C', edge(5, 2015)]])],
      ['C', new Map([['B', edge(-5, 2015)]])],
    ]);
    expect(bfsOffset(adj, 'A', 'C')).toEqual({ eastArcsec: 10, northArcsec: 0, epoch: 2015 });
    expect(bfsOffset(new Map([['A', new Map()]]), 'A', 'Z')).toBeNull();
  });
});

const SA = '100';
const SX = '200';
const SC = '300';

function audit(rows: readonly BiRow[], astro: ReturnType<typeof biAstro>[], opts: {
  hipToGaia?: Map<number, string>; assignment?: Parameters<typeof auditBindingIntegrity>[2];
  /** Each secondary on its primary's source is bound as a marked copy of it. */
  blend?: boolean;
} = {}) {
  const pairs = biSystem(rows).map((p) => (opts.blend !== true || p.secondary.gaia === null || p.secondary.gaia.value !== p.primary.gaia?.value ? p : {
    ...p, secondary: { ...p.secondary, gaia: { ...p.secondary.gaia, origin: inheritedFrom(p.primary.component, 'blend') } },
  }));
  const idx = indices({ srcToAstrometry: astrometryMap(astro), hipToGaia: opts.hipToGaia });
  const audited = auditBindingIntegrity(pairs, idx, opts.assignment ?? OPEN_ASSIGNMENT);
  return { verdicts: audited.verdicts, audited, pairs, idx };
}

const ofShape = (verdicts: readonly BindingVerdict[], shape: BindingVerdict['shape']) => verdicts.filter((v) => v.shape === shape);
const sortedUnbind = (v: BindingVerdict) => (v.action?.kind === 'unbind' ? v.action.targets : []).map((u) => `${u.token}:${u.sourceId}`).sort();

describe('auditBindingIntegrity', () => {
  it('keeps the secondary a source sits on and unbinds the other', () => {
    const { verdicts } = audit(
      [['AB', 3.0, 0.0, [SA, null], [SX, null]], ['AC', 10.0, 0.0, [SA, null], [SX, null]]],
      [biAstro(SA, 0, 0), biAstro(SX, 0, 3)],
    );
    const v = ofShape(verdicts, 'source_letters');
    expect(v).toHaveLength(1);
    expect(v[0].verdict).toBe('geometric');
    expect(v[0].winner?.label).toBe('B');
    expect(v[0].action).toEqual({ kind: 'unbind', targets: [{ token: 'C', sourceId: SX }] });
  });

  it('rebinds a letter carrying two sources to the one at its measured position, under that binding\'s tier', () => {
    const SB = '200';
    const { verdicts, audited, idx } = audit(
      [
        ['AB', 0.9, 0.0, [SA, null], [SB, null, 'ccdm_hip']],
        ['AC', 5.0, 0.0, [SA, null], ['300', null]],
        ['BC', 4.1, 0.0, [SA, null, 'orb6_hip'], ['300', null]],
      ],
      [biAstro(SA, 0, 0), biAstro(SB, 0, 0.9), biAstro('300', 0, 5)],
    );
    const v = ofShape(verdicts, 'letter_sources');
    expect(v).toHaveLength(1);
    expect(v[0].verdict).toBe('geometric');
    expect(v[0].winner?.sourceId).toBe(SB);
    expect(v[0].action).toEqual({ kind: 'rebind', letter: 'B', sourceId: SB, via: 'ccdm_hip' });
    const bs = componentsOf(enforceBindingVerdicts(audited, idx, OPEN, new Set())).filter((c) => c.component === 'B');
    expect(bs.map((c) => [c.gaia?.value, resolveViaOf(c)])).toEqual([[SB, 'ccdm_hip'], [SB, 'ccdm_hip']]);
  });

  it('rebinds under the strongest tier among the letter\'s instances holding the source', () => {
    const SB = '200';
    const { verdicts } = audit(
      [
        ['AB', 0.9, 0.0, [SA, null], [SB, null, 'ccdm_hip']],
        ['AD', 0.9, 0.0, [SA, null], ['400', null]],
        ['BC', 4.1, 0.0, [SB, null, 'orb6_hip'], ['300', null]],
        ['BE', 4.1, 0.0, ['600', null], ['500', null]],
      ],
      [biAstro(SA, 0, 0), biAstro(SB, 0, 0.9), biAstro('300', 0, 5), biAstro('400', 0.9, 0), biAstro('500', 0, 5), biAstro('600', 9, 9)],
    );
    expect(verdicts).toHaveLength(1);
    expect(ofShape(verdicts, 'letter_sources')[0].action).toEqual({ kind: 'rebind', letter: 'B', sourceId: SB, via: 'orb6_hip' });
  });

  it('finds no conflict in a source bound along one ancestry', () => {
    const { verdicts } = audit(
      [
        ['AB', 3.0, 0.0, [SX, null], ['401', null]],
        ['Aa,Ab', 0.5, 0.0, [SX, null], ['402', null]],
        ['Aa1,Aa2', 0.2, 0.0, [SX, null], ['403', null]],
      ],
      [biAstro(SX, 0, 0), biAstro('401', 0, 3), biAstro('402', 0, 0.5), biAstro('403', 0, 0.2)],
    );
    expect(ofShape(verdicts, 'source_letters')).toEqual([]);
  });

  it('finds no conflict in a source bound to a compound and a letter it contains', () => {
    const { verdicts } = audit(
      [['AB,C', 3.0, 0.0, [SX, null], ['401', null]], ['A,D', 3.0, 90.0, [SX, null], ['402', null]]],
      [biAstro(SX, 0, 0), biAstro('401', 0, 3), biAstro('402', 3, 0)],
    );
    expect(ofShape(verdicts, 'source_letters')).toEqual([]);
  });

  it('exempts the two sides of a ρ = 0 blend', () => {
    const { verdicts } = audit([['AB', 0.0, 0.0, [SX, null], [SX, null]]], [biAstro(SX, 0, 0)]);
    expect(verdicts).toEqual([]);
  });

  it('calls two letters at a measured separation on one source a conflict', () => {
    const { verdicts } = audit(
      [['AB', 1.0, 0.0, [SX, null], [SX, null]], ['AC', 10.0, 0.0, [SX, null], [SC, null]]],
      [biAstro(SX, 0, 0), biAstro(SC, 0, 10)],
    );
    expect(ofShape(verdicts, 'source_letters')).toHaveLength(1);
  });

  it('unbinds every side when no candidate is decisive', () => {
    const { verdicts } = audit(
      [['AB', 3.0, 0.0, [SA, null], [SX, null]], ['AC', 5.0, 0.0, [SA, null], [SX, null]]],
      [biAstro(SA, 0, 0), biAstro(SX, 0, 4)],
    );
    const v = ofShape(verdicts, 'source_letters');
    expect(v).toHaveLength(1);
    expect(v[0].verdict).toBe('unbound_ambiguous');
    expect(sortedUnbind(v[0])).toEqual([`B:${SX}`, `C:${SX}`]);
  });

  const blendRows: BiRow[] = [['AB', 5.0, 0.0, [SX, null], [SX, null]], ['AC', 10.0, 0.0, [SX, null], [SC, null]]];

  it('skips a measured blend whose source sits between the components (Castor)', () => {
    const { verdicts } = audit(blendRows, [biAstro(SX, 0, -6.5), biAstro(SC, 0, 0)], { blend: true });
    const v = ofShape(verdicts, 'source_letters');
    expect(v).toHaveLength(1);
    expect(v[0].verdict).toBe('skipped_photocentre_blend');
    expect(v[0].action).toBeNull();
  });

  it('skips an ambiguous source both ends of a close pair are marked owner of (18253+4846 A/B)', () => {
    const { verdicts } = audit(
      [['AB', 0.2, 197, [SX, null], [SX, null]], ['AC', 1.0, 26, [SX, null], [SC, null]]],
      [biAstro(SX, 0, -0.8), biAstro(SC, 0, 0)],
    );
    expect(ofShape(verdicts, 'source_letters').map((v) => [v.verdict, v.action])).toEqual([['skipped_photocentre_blend', null]]);
  });

  it('unbinds a measured blend whose source sits on one component', () => {
    const { verdicts } = audit(blendRows, [biAstro(SX, 0, -9.7), biAstro(SC, 0, 0)], { blend: true });
    const v = ofShape(verdicts, 'source_letters');
    expect(v).toHaveLength(1);
    expect(v[0].verdict).toBe('geometric');
    expect(v[0].winner?.label).toBe('A');
    expect(v[0].action).toEqual({ kind: 'unbind', targets: [{ token: 'B', sourceId: SX }] });
  });

  it('skips, never unbinds, an ambiguous blend', () => {
    const { verdicts } = audit(blendRows, [biAstro(SX, 0, -7.5), biAstro(SC, 0, 0)], { blend: true });
    const v = ofShape(verdicts, 'source_letters');
    expect(v).toHaveLength(1);
    expect(v[0].verdict).toBe('skipped_photocentre_blend');
    expect(v[0].action).toBeNull();
  });

  const ownedBy = (sources: Record<string, string>) => ({
    sourceOwner: (_: string, source: string): Ownership => (source in sources
      ? { kind: 'owned', owner: { letter: sources[source], rank: 'simbad', confirmed: true } } : { kind: 'undecided' }),
  });

  it('never weighs a source the assignment decided, whatever geometry says (01443+5732)', () => {
    const { verdicts } = audit(blendRows, [biAstro(SX, 0, -9.7), biAstro(SC, 0, 0)], { assignment: ownedBy({ [SX]: 'B' }) });
    expect(ofShape(verdicts, 'source_letters')).toEqual([]);
  });

  it('leaves a letter on another letter\'s decided star to geometry', () => {
    const { verdicts } = audit(
      [['AB', 0.9, 0.0, [SA, null], [SX, null, 'ccdm_hip']], ['BC', 4.1, 0.0, [SC, null], ['400', null]]],
      [biAstro(SA, 0, 0), biAstro(SX, 0, 0.9), biAstro(SC, 0, 9), biAstro('400', 0, 5)], { assignment: ownedBy({ [SC]: 'D' }) },
    );
    expect(ofShape(verdicts, 'letter_sources').map((v) => [v.verdict, v.winner?.sourceId])).toEqual([['geometric', SX]]);
  });

  it('gives a letter on two sources the one the assignment decided', () => {
    const { verdicts, audited, idx } = audit(
      [['AB', 0.9, 0.0, [SA, null], [SX, null, 'ccdm_hip']], ['BC', 4.1, 0.0, [SC, null], ['400', null]]],
      [biAstro(SA, 0, 0), biAstro(SX, 0, 0.9), biAstro(SC, 0, 9), biAstro('400', 0, 5)], { assignment: ownedBy({ [SC]: 'B' }) },
    );
    const assigned = ofShape(verdicts, 'letter_sources');
    expect(assigned.map((v) => [v.verdict, v.winner?.sourceId, v.candidates])).toEqual([['assigned', SC, []]]);
    expect(bindingAuditSourceIds(assigned)).toEqual(new Set([SX, SC]));
    const bs = componentsOf(enforceBindingVerdicts(audited, idx, OPEN, new Set())).filter((c) => c.component === 'B');
    expect(bs.map((c) => c.gaia?.value)).toEqual([SC, SC]);
  });

  it('holds a wide pair to the flat floor', () => {
    const { verdicts } = audit(
      [['AB', 60.0, 0.0, [SA, null], [SX, null]], ['AC', 80.0, 0.0, [SA, null], [SX, null]]],
      [biAstro(SA, 0, 0), biAstro(SX, 0, 62.5)],
    );
    const v = ofShape(verdicts, 'source_letters');
    expect(v).toHaveLength(1);
    expect(v[0].verdict).toBe('unbound_ambiguous');
  });

  it('elects the one unreachable home when geometry refutes every reachable one', () => {
    const { verdicts } = audit(
      [
        ['AB', 0.0, 0.0, [SX, null], [SX, null]],
        ['CF', 0.1, 0.0, [SC, null], [SX, null]],
        ['CG', 5.0, 90.0, [SC, null], [SX, null]],
      ],
      [biAstro(SX, 0, 20), biAstro(SC, 0, 0)],
    );
    const v = ofShape(verdicts, 'source_letters');
    expect(v).toHaveLength(1);
    expect(v[0].verdict).toBe('geometric');
    expect(new Set(v[0].winner!.tokens)).toEqual(new Set(['A', 'B']));
    expect(sortedUnbind(v[0])).toEqual([`F:${SX}`, `G:${SX}`]);
  });

  it('skips a system with no uncontested astrometric anchor', () => {
    const { verdicts } = audit(
      [['AB', 3.0, 0.0, [SX, null], [SX, null]], ['CD', 3.0, 0.0, [SX, null], [SX, null]]],
      [biAstro(SX, 0, 0)],
    );
    expect(verdicts.length).toBeGreaterThan(0);
    expect(verdicts.every((v) => v.verdict === 'skipped_no_reference')).toBe(true);
  });

  it('leaves its input as it was', () => {
    const pairs = biSystem([['AB', 3.0, 0.0, [SA, null], [SX, null]], ['AC', 10.0, 0.0, [SA, null], [SX, null]]]);
    const before = componentsOf(pairs).map((c) => [c.gaia, c.hip]);
    const idx = indices({ srcToAstrometry: astrometryMap([biAstro(SA, 0, 0), biAstro(SX, 0, 3)]) });
    expect(auditBindingIntegrity(pairs, idx, OPEN_ASSIGNMENT).verdicts).toHaveLength(1);
    expect(componentsOf(pairs).map((c) => [c.gaia, c.hip])).toEqual(before);
  });
});

describe('enforceBindingVerdicts', () => {
  const rows = (cHip: number | null, bHip: number | null): BiRow[] => [
    ['AB', 3.0, 0.0, [SA, null], [SX, bHip]], ['AC', 10.0, 0.0, [SA, null], [SX, cHip]],
  ];

  it('clears the loser\'s gaia, and its HIP when that cross-walks to the contested source', () => {
    const { audited, idx } = audit(
      rows(55, 55), [biAstro(SA, 0, 0), biAstro(SX, 0, 3)], { hipToGaia: new Map([[55, SX]]) },
    );
    const after = componentsOf(enforceBindingVerdicts(audited, idx, OPEN, new Set()));
    expect(ids(after.find((c) => c.component === 'C'))).toMatchObject({ gaiaSourceId: null, hip: null, resolveVia: 'unresolved' });
    expect(after.find((c) => c.component === 'B')?.gaia?.value).toBe(SX);
  });

  it('keeps a loser\'s independently distinct HIP for Stage 3', () => {
    const { audited, idx } = audit(rows(99, null), [biAstro(SA, 0, 0), biAstro(SX, 0, 3)]);
    const after = componentsOf(enforceBindingVerdicts(audited, idx, OPEN, new Set()));
    const c = after.find((x) => x.component === 'C');
    expect(c?.gaia).toBeNull();
    expect(c?.hip).toEqual({ value: 99, origin: OWN });
  });
});

describe('verdictTouches', () => {
  const touched = (rows: readonly BiRow[], astro: ReturnType<typeof biAstro>[], blend = false) =>
    verdictTouches(audit(rows, astro, { blend }).audited).map((t) => `${t.verdict.shape} ${t.verdict.verdict} ${t.pair.components}/${t.component} ${t.sourceId} ${t.part}`);

  it('marks the winner\'s instances won and the loser\'s refused', () => {
    expect(touched(
      [['AB', 3.0, 0.0, [SA, null], [SX, null]], ['AC', 10.0, 0.0, [SA, null], [SX, null]]],
      [biAstro(SA, 0, 0), biAstro(SX, 0, 3)],
    )).toEqual([`source_letters geometric AB/B ${SX} won`, `source_letters geometric AC/C ${SX} refused`]);
  });

  it('refuses a rebound letter\'s other sources at each instance holding one', () => {
    const SB = '200';
    expect(touched(
      [
        ['AB', 0.9, 0.0, [SA, null], [SB, null, 'ccdm_hip']],
        ['AC', 5.0, 0.0, [SA, null], ['300', null]],
        ['BC', 4.1, 0.0, [SA, null, 'orb6_hip'], ['300', null]],
      ],
      [biAstro(SA, 0, 0), biAstro(SB, 0, 0.9), biAstro('300', 0, 5)],
    ).filter((t) => t.startsWith('letter_sources'))).toEqual([
      `letter_sources geometric BC/B ${SA} refused`, `letter_sources geometric AB/B ${SB} won`,
    ]);
  });

  it('refuses every instance an ambiguous verdict unbinds', () => {
    expect(touched(
      [['AB', 3.0, 0.0, [SA, null], [SX, null]], ['AC', 5.0, 0.0, [SA, null], [SX, null]]],
      [biAstro(SA, 0, 0), biAstro(SX, 0, 4)],
    )).toEqual([`source_letters unbound_ambiguous AB/B ${SX} refused`, `source_letters unbound_ambiguous AC/C ${SX} refused`]);
  });

  it('marks every instance of a skipped verdict skipped (Castor)', () => {
    expect(touched(blendRowsForTouches, [biAstro(SX, 0, -6.5), biAstro(SC, 0, 0)], true)).toEqual([
      `source_letters skipped_photocentre_blend AB/A ${SX} skipped`, `source_letters skipped_photocentre_blend AC/A ${SX} skipped`,
      `source_letters skipped_photocentre_blend AB/B ${SX} skipped`,
    ]);
  });

  it('refuses a weighed token with no instance, and a verdict no component holds a binding of', () => {
    const { audited } = audit(
      [['AB', 3.0, 0.0, [SA, null], [SX, null]], ['AC', 10.0, 0.0, [SA, null], [SX, null]]],
      [biAstro(SA, 0, 0), biAstro(SX, 0, 3)],
    );
    const weighing = (weighed: BindingVerdict['weighed']) =>
      ({ ...audited, verdicts: audited.verdicts.map((v) => ({ ...v, weighed })) });
    expect(() => verdictTouches(weighing([{ token: 'Z', sourceId: SX }]))).toThrow(/weighed token Z has no component instance/);
    expect(() => verdictTouches(weighing([{ token: 'B', sourceId: '999' }]))).toThrow(/no component holds a binding it weighed/);
  });
});

const blendRowsForTouches: BiRow[] = [['AB', 5.0, 0.0, [SX, null], [SX, null]], ['AC', 10.0, 0.0, [SX, null], [SC, null]]];

describe('bindingIntegrityCounts', () => {
  it('counts each shape and each outcome', () => {
    const counts = bindingIntegrityCounts([
      { shape: 'source_letters', verdict: 'geometric' }, { shape: 'source_letters', verdict: 'unbound_ambiguous' },
      { shape: 'letter_sources', verdict: 'skipped_no_reference' }, { shape: 'source_letters', verdict: 'skipped_photocentre_blend' },
    ]);
    expect(counts).toEqual({
      binding_conflicts_source_letters: 3,
      binding_conflicts_letter_sources: 1,
      arbitrated_geometric: 1,
      arbitrated_assigned: 0,
      arbitrated_unbound_ambiguous: 1,
      arbitration_skipped_no_reference: 1,
      arbitration_skipped_photocentre_blend: 1,
    });
  });
});

describe('bindingAuditSourceIds', () => {
  const cand = (src: string): BindingCandidate => ({ label: src, tokens: ['A'], sourceId: src, errArcsec: Infinity, predictedSepArcsec: 0 });

  it('covers every candidate, kept or unbound', () => {
    const verdicts: BindingVerdict[] = [
      {
        wdsId: 'X', shape: 'letter_sources', verdict: 'unbound_ambiguous', contested: 'A', weighed: ['444', '555'].map((sourceId) => ({ token: 'A', sourceId })), reference: null, winner: null,
        candidates: [cand('444'), cand('555')],
        action: { kind: 'unbind', targets: [{ token: 'A', sourceId: '444' }, { token: 'A', sourceId: '555' }] },
      },
      {
        wdsId: 'Y', shape: 'source_letters', verdict: 'geometric', contested: '666', weighed: [{ token: 'B', sourceId: '666' }], reference: { token: 'A', sourceId: '777' },
        winner: cand('666'), candidates: [cand('666')], action: { kind: 'unbind', targets: [] },
      },
    ];
    expect(bindingAuditSourceIds(verdicts)).toEqual(new Set(['444', '555', '666']));
  });
});
