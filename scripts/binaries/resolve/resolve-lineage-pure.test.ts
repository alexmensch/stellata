import { describe, expect, it } from 'vitest';

import { componentKey } from '../component-tokens-pure';
import { invariantViolations } from '../../catalog/lineage/invariants/lineage-invariant-pure';
import { sortLineageLines, stageLineageText } from '../../catalog/lineage/lineage-row-pure';
import { auditBindingIntegrity, bindingIntegrityCounts, enforceBindingVerdicts, verdictTouches } from './binding-audit/binding-audit-pure';
import type { Stage2Refusal } from './components-pure';
import { BI_WDS, astrometryMap, biAstro, biSystem, binderOver, indices, type BiRow, xid } from './resolve-fixture';
import type { UnconfirmedHip } from './resolve-pairs';
import {
  RESOLVE_CODES, RESOLVE_INVARIANTS, resolveCounts, resolveLineageLines, resolveLineageRows,
} from './resolve-lineage-pure';

const SA = '100';
const SX = '200';
const SC = '300';

function stage2(
  rows: readonly BiRow[], astro: ReturnType<typeof biAstro>[], refusals: Stage2Refusal[] = [], unconfirmedHips: UnconfirmedHip[] = [],
) {
  const idx = indices({ srcToAstrometry: astrometryMap(astro) });
  const run = binderOver();
  const audit = auditBindingIntegrity(biSystem(rows), idx, run.assignment);
  return {
    pairs: enforceBindingVerdicts(audit, idx, run.binder, new Set()), refusals, touches: verdictTouches(audit),
    verdicts: audit.verdicts, unconfirmedHips, heldSources: new Set<string>(), splitCopies: [], simbad: { displaced: [], xids: new Map() },
  };
}

const geometric = (refusals: Stage2Refusal[] = [], unconfirmedHips: UnconfirmedHip[] = []) => stage2(
  [['AB', 3.0, 0.0, [SA, null], [SX, null]], ['AC', 10.0, 0.0, [SA, null], [SX, null]]],
  [biAstro(SA, 0, 0), biAstro(SX, 0, 3)], refusals, unconfirmedHips,
);

const refusedAs = (letter: string) => ({ letter, rank: 'position', confirmed: true }) as const;

const castor = () => stage2(
  [['AB', 5.0, 0.0, [SX, null], [SX, null]], ['AC', 10.0, 0.0, [SX, null], [SC, null]]],
  [biAstro(SX, 0, -6.5), biAstro(SC, 0, 0)],
);

describe('resolveLineageRows', () => {
  it('names each component whose source no catalogue moves', () => {
    const rows = [...resolveLineageRows({ ...castor(), heldSources: new Set([SC]) })].filter((r) => r.code === 'resolve.position.held-where-measured');
    expect(rows.map((r) => [r.key, r.params])).toEqual([[`multiples:${BI_WDS}-AC/C`, `{"gaia":"${SC}"}`]]);
  });

  it('writes each component\'s tier, each refusal, each unconfirmed HIP and its part in each verdict under its multiples.tsv row', () => {
    const ac = biSystem([['AC', 10.0, 0.0, [SA, null], [SX, null]]])[0].pair;
    const r = geometric(
      [{ gate: 'star_of_other_letter', pair: ac, component: 'C', gaia: null, hip: 7, owner: refusedAs('A'), route: 'ccdm_hip' }],
      [{ pair: ac, component: 'A', hip: 8, letter: 'A' }],
    );
    const verdict = `"wds":"${BI_WDS}","contested":"${SX}:B/C","gaia":"${SX}","reference":"A","reference_gaia":"${SA}","winner":"B"`;
    expect([...resolveLineageRows(r)].map((row) => [row.key, row.role, row.code, row.params])).toEqual([
      [`multiples:${BI_WDS}-AB/A`, 'outcome', 'resolve.tier.simbad-xid', `{"gaia":"${SA}"}`],
      [`multiples:${BI_WDS}-AB/B`, 'outcome', 'resolve.tier.simbad-xid', `{"gaia":"${SX}"}`],
      [`multiples:${BI_WDS}-AC/A`, 'outcome', 'resolve.tier.simbad-xid', `{"gaia":"${SA}"}`],
      [`multiples:${BI_WDS}-AC/C`, 'outcome', 'resolve.tier.unresolved', ''],
      [`multiples:${BI_WDS}-AC/C`, 'refused', 'resolve.refused.star-of-other-letter', '{"hip":"hip:7","owner":"A","rank":"position","route":"ccdm_hip"}'],
      [`multiples:${BI_WDS}-AC/A`, 'outcome', 'resolve.hip.hipparcos-letter-unconfirmed', '{"hip":"hip:8","letter":"A"}'],
      [`multiples:${BI_WDS}-AB/B`, 'outcome', 'resolve.audit.source-letters.geometric.won', `{${verdict}}`],
      [`multiples:${BI_WDS}-AC/C`, 'refused', 'resolve.audit.source-letters.geometric.refused', `{${verdict}}`],
    ]);
  });

  it('cites a refused Gaia source bare, as the tier rows do', () => {
    const ab = biSystem([['AB', 3.0, 0.0, [SA, null], [SX, null]]])[0].pair;
    const r = geometric([{ gate: 'star_of_other_letter', pair: ab, component: 'B', gaia: SA, hip: null, owner: refusedAs('A'), route: 'position_pm' }]);
    expect([...resolveLineageRows(r)].filter((row) => row.role === 'refused' && row.code.startsWith('resolve.refused.'))
      .map((row) => [row.key, row.code, row.params]))
      .toEqual([[`multiples:${BI_WDS}-AB/B`, 'resolve.refused.star-of-other-letter', `{"gaia":"${SA}","owner":"A","rank":"position","route":"position_pm"}`]]);
  });

  it('codes a SIMBAD object whose star no component binds, displaced or on a pair row, never one a standalone row carries', () => {
    const r = { ...geometric(), simbad: { displaced: [xid(BI_WDS, 'D', SX), xid(BI_WDS, 'E', '900', 7)], xids: new Map([[componentKey(BI_WDS, 'B'), xid(BI_WDS, 'B', '901')], [componentKey(BI_WDS, 'Z'), xid(BI_WDS, 'Z', '902')]]) } };
    expect([...resolveLineageRows(r)].filter((row) => row.code.startsWith('resolve.simbad.')).map((row) => [row.key, row.code, row.params])).toEqual([
      [`multiples:${BI_WDS}-_D/D`, 'resolve.simbad.displaced', `{"gaia":"${SX}"}`],
      [`multiples:${BI_WDS}-_E/E`, 'resolve.simbad.unheld', '{"gaia":"900","hip":"hip:7"}'],
      [`multiples:${BI_WDS}-_B/B`, 'resolve.simbad.unheld', '{"gaia":"901"}'],
    ]);
  });

  it('writes lines the stage writer accepts', () => {
    expect(() => stageLineageText(RESOLVE_CODES, sortLineageLines(resolveLineageLines(castor())))).not.toThrow();
  });
});

describe('resolveCounts', () => {
  it('counts each verdict once however many components it weighed, each refusal and each unconfirmed HIP', () => {
    const ab = biSystem([['AB', 3.0, 0.0, [SA, null], [SX, null]]])[0].pair;
    const r = geometric([
      { gate: 'star_of_other_letter', pair: ab, component: 'B', gaia: null, hip: 7, owner: refusedAs('A'), route: 'ccdm_hip' },
      { gate: 'orb6_hip_off_coord', pair: ab, component: 'A', hip: 8 },
      { gate: 'star_of_other_letter', pair: ab, component: 'B', gaia: SA, hip: null, owner: refusedAs('A'), route: 'position_pm' },
    ], [{ pair: ab, component: 'A', hip: 9, letter: 'A' }]);
    const c = castor();
    expect(c.touches).toHaveLength(3);
    expect(resolveCounts([...resolveLineageLines(r), ...resolveLineageLines(c)])).toEqual({
      star_of_other_letter_rejected: 2,
      position_held_where_measured: 0,
      hip_hipparcos_letter_unconfirmed: 1,
      ...bindingIntegrityCounts([...r.verdicts, ...c.verdicts]),
    });
  });
});

describe('RESOLVE_INVARIANTS', () => {
  it('fails an ambiguous unbinding it does not name, and names every listed row no line carries', () => {
    const ambiguous = stage2(
      [['AB', 3.0, 0.0, [SA, null], [SX, null]], ['AC', 5.0, 0.0, [SA, null], [SX, null]]],
      [biAstro(SA, 0, 0), biAstro(SX, 0, 4)],
    );
    const [, , sources] = invariantViolations(RESOLVE_INVARIANTS, sortLineageLines(resolveLineageLines(ambiguous)));
    expect(sources.rows.map((row) => row.key)).toEqual([`multiples:${BI_WDS}-AB/B`, `multiples:${BI_WDS}-AC/C`]);
    expect(sources.stale).toHaveLength(4);
  });
});
