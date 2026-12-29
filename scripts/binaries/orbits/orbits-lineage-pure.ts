// Stage 4's decision per pair as the orbits lineage stage: the orbit source chosen, and each candidate row passed over with its rule. See README.md#orbits-lineage.

import { lineageInvariant, namedExceptionsInvariant, NO_EXCEPTIONS, type LineageInvariant } from '../../catalog/lineage/invariants/lineage-invariant-pure';
import { foldStageLines, stageLines, stageRow, type LineageLine, type LineageRow } from '../../catalog/lineage/lineage-row-pure';
import {
  kebab, outcomeCode, refusalCode, stageCodes, taggedCodes, type CodeDeclaration, type Kebab,
} from '../../catalog/lineage/reason-codes/reason-codes-pure';
import { sourceRowRefText } from '../../util/sources/row-ref-pure';
import type { IsoDate } from '../../util/iso-date-pure';
import { ORBIT_VIA, ORBIT_VIA_ON_FILE, type OrbitVia, type OrbitViaOnFile } from '../multiples-record-pure';
import { pairParams } from '../pairs-lineage-pure';
import type { Stage4Result } from './attach-orbits';
import { orbitPassRules, type AnyOrbitPassRule, type OrbitPassRule } from './select-orbit-pure';
import { ORBITS_LINEAGE } from '../../../src/catalog-format/pipeline-outputs/lineage-files';

export const ORBITS_LINEAGE_BUDGET = { gzipBytes: 1_300_000, writeMs: 2_000 };

const SOURCE_TEXT: Record<OrbitVia, string> = {
  orb6: 'The pair\'s orbit is its best ORB6 visual row (grades 1-5).',
  gaia_nss: 'The pair\'s orbit is a Gaia DR3 NSS two-body solution of a source on its sides.',
  orb6_spectroscopic: 'The pair\'s orbit is its best ORB6 non-visual row (grades 7-9).',
  msc: 'The pair\'s orbit is its best MSC row, the pair being sub-resolution.',
  none: 'No orbit row on file for the pair yields elements.',
};

const ROUTE_TEXT: Record<OrbitViaOnFile, string> = {
  orb6: 'An ORB6 visual row',
  gaia_nss: 'A Gaia NSS solution',
  orb6_spectroscopic: 'An ORB6 non-visual row',
  msc: 'An MSC row',
};

const RULE_TEXT: Record<AnyOrbitPassRule, string> = {
  outranked: 'outranked by the orbit a higher route chose',
  unreadable: 'converting to no elements (an unreadable period, unit or solution type)',
  partner_distinct_source: 'interior to its side, the pair\'s other side being a different Gaia source',
  out_of_regime: 'outside Gaia\'s astrometric-detectability regime',
  separation_inconsistent: 'too short a period for the pair\'s WDS separation at the system distance',
  measured_separation: 'off a pair with a measured WDS separation',
};

type PassBranch = { [R in OrbitViaOnFile]: `passed.${Kebab<R>}.${Kebab<OrbitPassRule<R>>}` }[OrbitViaOnFile];

function passBranch(route: OrbitViaOnFile, rule: AnyOrbitPassRule): PassBranch {
  return `passed.${kebab(route)}.${kebab(rule)}` as PassBranch;
}

const PASS_ADDED: Readonly<Record<PassBranch, IsoDate>> = {
  'passed.gaia-nss.out-of-regime': '2026-11-16', 'passed.gaia-nss.outranked': '2026-11-16', 'passed.gaia-nss.partner-distinct-source': '2026-11-16',
  'passed.gaia-nss.separation-inconsistent': '2026-11-16', 'passed.gaia-nss.unreadable': '2026-11-16',
  'passed.msc.measured-separation': '2026-11-16', 'passed.msc.outranked': '2026-11-16', 'passed.msc.unreadable': '2026-11-16',
  'passed.orb6-spectroscopic.outranked': '2026-11-16', 'passed.orb6-spectroscopic.unreadable': '2026-11-16', 'passed.orb6.outranked': '2026-11-16',
  'passed.orb6.unreadable': '2026-11-16',
};

const PASS_CODES = Object.fromEntries(ORBIT_VIA_ON_FILE.flatMap((route) => orbitPassRules(route).map(
  (rule) => {
    const branch = passBranch(route, rule);
    return [branch, refusalCode(PASS_ADDED[branch], `${ROUTE_TEXT[route]} passed over: ${RULE_TEXT[rule]}.`)];
  },
))) as Record<PassBranch, CodeDeclaration>;

export const ORBITS_CODES = stageCodes(ORBITS_LINEAGE.stage, {
  ...taggedCodes('source.', ORBIT_VIA, {
    orb6: '2026-11-16', gaia_nss: '2026-11-16', orb6_spectroscopic: '2026-11-16', msc: '2026-11-16', none: '2026-11-16',
  }, (added, via) => outcomeCode(added, SOURCE_TEXT[via])),
  ...PASS_CODES,
  'a-withheld.overweight': refusalCode(
    '2026-12-01',
    'The chosen orbit\'s a, converted on the pair\'s distance, implies a system heavier than any plausible one at its period; a is withheld.',
  ),
});

export function* orbitsLineageRows(result: Stage4Result): Generator<LineageRow> {
  for (const [p, { orbit, candidates }] of result.decisions) {
    const key = sourceRowRefText(p.pair.origin);
    const params = pairParams(p);
    const chosen = candidates.filter((c) => c.verdict === 'chosen').map((c) => sourceRowRefText(c.from));
    yield stageRow(ORBITS_CODES, key, `source.${kebab(orbit.orbitVia)}`, params, chosen);
    if (orbit.orbitVia !== 'none' && orbit.elements.a?.kind === 'withheld_overweight') {
      yield stageRow(ORBITS_CODES, key, 'a-withheld.overweight', { ...params, a_au: orbit.elements.a.au.toFixed(3) }, chosen);
    }
    for (const c of candidates) {
      if (c.verdict === 'chosen') continue;
      yield stageRow(ORBITS_CODES, key, passBranch(c.route, c.verdict), params, [sourceRowRefText(c.from)]);
    }
  }
}

export function orbitsLineageLines(result: Stage4Result): LineageLine[] {
  return stageLines(ORBITS_CODES, orbitsLineageRows(result));
}

/** The `orbit_*` count-snapshot keys, one per source, from the stage's lines. */
export type OrbitsCounts = Record<`orbit_${OrbitVia}`, number>;

export function orbitsCounts(lines: readonly LineageLine[]): OrbitsCounts {
  const perCode = foldStageLines(ORBITS_CODES, lines);
  return Object.fromEntries(ORBIT_VIA.map((via) => [`orbit_${via}`, perCode[ORBITS_CODES.liveCode(`source.${kebab(via)}`)]])) as OrbitsCounts;
}

const UNREADABLE_HOLDS = 'every orbit row the cascade weighs converts to elements, but the rows named';

export const ORBITS_INVARIANTS: readonly LineageInvariant[] = [
  lineageInvariant(ORBITS_CODES, 'passed.orb6.unreadable', UNREADABLE_HOLDS, NO_EXCEPTIONS),
  lineageInvariant(ORBITS_CODES, 'passed.gaia-nss.unreadable', UNREADABLE_HOLDS, NO_EXCEPTIONS),
  namedExceptionsInvariant(ORBITS_CODES, 'passed.orb6-spectroscopic.unreadable', UNREADABLE_HOLDS, new Map([
    ['wds:02556+2652/STF 326/AB', 'STF 326 AB\'s ORB6 row states no period'],
    ['wds:15567-4219/BIL   5/', 'BIL 5\'s ORB6 row states no period'],
  ])),
  lineageInvariant(ORBITS_CODES, 'passed.msc.unreadable', UNREADABLE_HOLDS, NO_EXCEPTIONS),
];
