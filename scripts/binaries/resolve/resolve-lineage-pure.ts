// Stage 2's decisions per WDS component as the resolve lineage stage: its tier, each candidate a Stage 2 gate refused, its part in each audit verdict. See README.md#resolve-lineage.

import { OWNER_RANKS } from './assignment/star-assignment-pure';
import {
  foldStageLines, lineageLineCode, lineageLineParams, parseParams, stageLines, stageRow,
  type LineageLine, type LineageParams, type LineageRow,
} from '../../catalog/lineage/lineage-row-pure';
import {
  kebab, outcomeCode, refusalCode, retired, stageCodes, taggedCodes, withParams, type CodeDeclaration, type Kebab,
} from '../../catalog/lineage/reason-codes/reason-codes-pure';
import { enumParam, optional, textParam } from '../../catalog/lineage/reason-codes/code-params-pure';
import { namedExceptionsInvariant, type LineageInvariant } from '../../catalog/lineage/lineage-invariant-pure';
import { hipDesignation } from '../../sid/sid-pure';
import { RESOLVE_VIA } from '../multiples-record-pure';
import { componentRowKey as rowKey } from '../multiples-row-key-pure';
import {
  BINDING_SHAPES, BINDING_VERDICTS, VERDICT_PARTS, bindingIntegrityCounts,
  type BindingShape, type BindingVerdictKind, type VerdictPart, type VerdictTouch,
} from './binding-audit/binding-audit-pure';
import type { Stage2Gate } from './components-pure';
import { componentSides, resolveViaOf, valueOf, type ResolvedComponent } from './components-pure';
import type { Stage2Result } from './resolve-pairs';
import { RESOLVE_LINEAGE } from '../../../src/catalog-format/pipeline-outputs/lineage-files';

export const RESOLVE_LINEAGE_BUDGET = { gzipBytes: 1_200_000, writeMs: 2_000 };

type BoundTier = ReturnType<typeof resolveViaOf>;

const TIER_DESCRIPTIONS: Record<BoundTier, string> = {
  orb6_hip: 'The component\'s Gaia source came through its pair\'s ORB6 HIP and Gaia\'s HIP cross-walk.',
  manifest_hip: 'The component\'s Gaia source is the membership manifest\'s derived source for its pair\'s ORB6 HIP, which Gaia\'s HIP cross-walk misses.',
  simbad_xid: 'The component\'s Gaia source is SIMBAD\'s per-component cross-ID for it.',
  ccdm_hip: 'The component\'s Gaia source came through a CCDM sibling HIP near its WDS position.',
  position_pm: 'The component\'s WDS position matched a membership manifest star placed by an owned source stating a proper motion, propagated to the WDS epoch.',
  position_nopm: 'The component\'s WDS position matched a membership manifest star placed by an owned source stating no proper motion.',
  position_reassigned: 'The component\'s Gaia source is one another route found for a different letter of the system, which the star-to-letter assignment places on this component by a measured position.',
  unresolved: 'The component has no Gaia source: every tier missed, or the audit unbound it.',
};

const GATE_DESCRIPTIONS: Record<Stage2Gate, string> = {
  orb6_hip_off_coord: 'An ORB6 HIP refused before any tier: its position sits over 5′ from the pair\'s WDS coordinate.',
  star_of_other_letter: 'A star a Stage 2 route or propagation found for the component refused whole: the star-to-letter assignment gives its Gaia source or HIP to another letter of the system, outside the component\'s line and its blend group.',
};

/** Stage 2's per-route sibling gates, replaced by the star-to-letter assignment. */
const RETIRED_GATES = {
  'refused.manifest-hip-sibling-claimed': 'A manifest HIP route refused: SIMBAD\'s WDS cross-IDs give the manifest\'s source for the HIP to a hierarchy-disjoint letter of the system.',
  'refused.ccdm-sibling-owned': 'A CCDM sibling HIP refused: another hierarchy-disjoint, non-partner letter of the system owns it, by geometry or by binding.',
  'refused.position-match-sibling-claimed': 'A manifest position match refused: another hierarchy-disjoint, non-partner letter of the system already binds its HIP.',
  'refused.hip-of-disjoint-star': 'A HIP refused after the audit: the component holds a Gaia source of its own, a hierarchy-disjoint letter of the system holds the HIP\'s source, and neither ORB6 nor SIMBAD (giving it to that letter line alone) names the HIP on the component\'s letter, its parent or a sub-letter.',
  'refused.hip-manifest-elsewhere': 'A HIP refused after the audit: the CCDM route bound the component through Gaia\'s HIP cross-walk, while the membership manifest binds the HIP to a different source another component of the system holds.',
  'refused.position-match-primary-source': 'A manifest position match refused: the component is the secondary of a pair wider than the 2″ match tolerance, and the matched star carries the Gaia source its pair primary already holds.',
} as const;

const SHAPE_TEXT: Record<BindingShape, string> = {
  source_letters: 'One Gaia source bound to hierarchy-disjoint letters',
  letter_sources: 'One letter bound to different Gaia sources on different rows',
};

const VERDICT_TEXT: Record<BindingVerdictKind, string> = {
  geometric: 'arbitrated by WDS pair geometry',
  identity_refuted: 'settled by SIMBAD\'s per-component cross-IDs',
  unbound_ambiguous: 'with no decisive candidate',
  skipped_no_reference: 'left as bound: no uncontested astrometric reference letter',
  skipped_photocentre_blend: 'left as bound: a photocentre blend',
};

const PART_TEXT: Record<VerdictPart, string> = {
  won: 'this component keeps its source.',
  refused: 'this component\'s binding to the source is refused.',
  skipped: 'this component keeps its source unchanged.',
};

type AuditBranch = `audit.${Kebab<BindingShape>}.${Kebab<BindingVerdictKind>}.${VerdictPart}`;

function auditBranch(shape: BindingShape, verdict: BindingVerdictKind, part: VerdictPart): AuditBranch {
  return `audit.${kebab(shape)}.${kebab(verdict)}.${part}`;
}

interface AuditCode {
  readonly shape: BindingShape;
  readonly verdict: BindingVerdictKind;
}

const AUDIT_CODES: ReadonlyMap<AuditBranch, AuditCode> = new Map(BINDING_SHAPES.flatMap((shape) => {
  const parts: Partial<Record<BindingVerdictKind, readonly VerdictPart[]>> = VERDICT_PARTS[shape];
  return BINDING_VERDICTS.flatMap((verdict) => (parts[verdict] ?? []).map(
    (part): [AuditBranch, AuditCode] => [auditBranch(shape, verdict, part), { shape, verdict }],
  ));
}));

function auditDeclaration(branch: AuditBranch): CodeDeclaration {
  const { shape, verdict } = AUDIT_CODES.get(branch)!;
  const part = branch.slice(branch.lastIndexOf('.') + 1) as VerdictPart;
  const description = `${SHAPE_TEXT[shape]}, ${VERDICT_TEXT[verdict]}; ${PART_TEXT[part]}`;
  return part === 'refused' ? refusalCode(description) : outcomeCode(description);
}

const RETIRED_7_2_10 = retired('7.2.10');
const RETIRED_7_3_8 = retired('7.3.8');

export const RESOLVE_CODES = stageCodes(RESOLVE_LINEAGE.stage, {
  ...taggedCodes('tier.', RESOLVE_VIA, (tier) => outcomeCode(TIER_DESCRIPTIONS[tier])),
  'refused.orb6-hip-off-coord': refusalCode(GATE_DESCRIPTIONS.orb6_hip_off_coord),
  'refused.star-of-other-letter': withParams(refusalCode(GATE_DESCRIPTIONS.star_of_other_letter), {
    gaia: optional(textParam()), hip: optional(textParam()), owner: textParam(), rank: enumParam(OWNER_RANKS),
    route: textParam(),
  }),
  'hip.hipparcos-letter-unconfirmed': withParams(outcomeCode(
    'The component\'s HIP is Hipparcos\'s reference component as its CCDM letter printed it: no position or Hipparcos separation and angle translated that letter into WDS\'s.',
  ), { hip: textParam(), letter: textParam() }),
  ...Object.fromEntries(Object.entries(RETIRED_GATES).map(([b, d]) => [b, refusalCode(d, RETIRED_7_3_8)])) as Record<keyof typeof RETIRED_GATES, CodeDeclaration>,
  'refused.hip-not-hipparcos-reference': withParams(refusalCode(
    'A HIP refused after the audit: Hipparcos\'s own record names another letter as the component its astrometry refers to, Gaia\'s HIP cross-match lands on that letter\'s source within 0.1″, and no other letter holds the source; the HIP and its HD move to the letter holding it.',
    RETIRED_7_3_8,
  ), { hip: textParam() }),
  ...Object.fromEntries([...AUDIT_CODES.keys()].map((b) => [b, auditDeclaration(b)])) as Record<AuditBranch, CodeDeclaration>,
  'tier.athyg-gaia-native': outcomeCode('The component\'s Gaia source is an AT-HYG row\'s own gaia cell, reached through a HIP or a position match.', 'none', RETIRED_7_2_10),
  'refused.athyg-match-sibling-claimed': refusalCode('An AT-HYG position match refused: another hierarchy-disjoint, non-partner letter of the system already binds its HIP.', RETIRED_7_2_10),
});

function tierBranch(via: BoundTier): `tier.${Kebab<BoundTier>}` {
  return `tier.${kebab(via)}`;
}

function touchParams({ verdict, sourceId }: VerdictTouch): LineageParams {
  return {
    wds: verdict.wdsId,
    contested: verdict.contested,
    gaia: sourceId,
    ...(verdict.reference === null ? {} : { reference: verdict.reference.token, reference_gaia: verdict.reference.sourceId }),
    ...(verdict.winner === null ? {} : { winner: verdict.winner.label }),
  };
}

/** A Gaia source bare and a HIP as `hip:`, where bound: the forms trace matches a query on. */
export function idParams(gaia: string | null, hip: number | null): LineageParams {
  return {
    ...(gaia === null ? {} : { gaia }),
    ...(hip === null ? {} : { hip: hipDesignation(hip) }),
  };
}

export function componentIdParams(c: Pick<ResolvedComponent, 'gaia' | 'hip'>): LineageParams {
  return idParams(valueOf(c.gaia), valueOf(c.hip));
}

export function* resolveLineageRows(result: Pick<Stage2Result, 'pairs' | 'refusals' | 'touches' | 'unconfirmedHips'>): Generator<LineageRow> {
  for (const { row, component: c } of componentSides(result.pairs)) {
    yield stageRow(RESOLVE_CODES, rowKey(row, c.component), tierBranch(resolveViaOf(c)), componentIdParams(c), []);
  }
  for (const r of result.refusals) {
    const key = rowKey(r.pair, r.component);
    if (r.gate === 'orb6_hip_off_coord') {
      yield stageRow(RESOLVE_CODES, key, 'refused.orb6-hip-off-coord', idParams(null, r.hip), []);
      continue;
    }
    yield stageRow(RESOLVE_CODES, key, 'refused.star-of-other-letter', {
      ...idParams(r.gaia, r.hip), owner: r.owner.letter, rank: r.owner.rank, route: r.route,
    }, []);
  }
  for (const u of result.unconfirmedHips) {
    yield stageRow(RESOLVE_CODES, rowKey(u.pair, u.component), 'hip.hipparcos-letter-unconfirmed', {
      hip: hipDesignation(u.hip), letter: u.letter,
    }, []);
  }
  for (const t of result.touches) {
    const branch = auditBranch(t.verdict.shape, t.verdict.verdict, t.part);
    yield stageRow(RESOLVE_CODES, rowKey(t.pair, t.component), branch, touchParams(t), []);
  }
}

export function resolveLineageLines(result: Pick<Stage2Result, 'pairs' | 'refusals' | 'touches' | 'unconfirmedHips'>): LineageLine[] {
  return stageLines(RESOLVE_CODES, resolveLineageRows(result));
}

const AUDIT_BY_CODE: ReadonlyMap<string, AuditCode> = new Map(
  [...AUDIT_CODES].map(([branch, code]) => [RESOLVE_CODES.code(branch), code]),
);

/** The count-snapshot keys Stage 2's code alone produces, from the stage's lines: an audit verdict once, however many components it weighed. */
export function resolveCounts(lines: readonly LineageLine[]) {
  const perCode = foldStageLines(RESOLVE_CODES, lines);
  const verdicts = new Map<string, AuditCode>();
  for (const line of lines) {
    const audit = AUDIT_BY_CODE.get(lineageLineCode(line));
    if (audit === undefined) continue;
    const { wds, contested } = parseParams(lineageLineParams(line));
    verdicts.set(`${wds}\t${audit.shape}\t${contested}`, audit);
  }
  return {
    star_of_other_letter_rejected: perCode[RESOLVE_CODES.liveCode('refused.star-of-other-letter')],
    hip_hipparcos_letter_unconfirmed: perCode[RESOLVE_CODES.liveCode('hip.hipparcos-letter-unconfirmed')],
    ...bindingIntegrityCounts([...verdicts.values()]),
  };
}

export type ResolveCounts = ReturnType<typeof resolveCounts>;

function conflictRows(wds: string, what: string, rows: readonly (readonly [string, string])[]): [string, string][] {
  return rows.map(([components, comp]) => [rowKey({ wdsId: wds, components }, comp), what]);
}

const AMBIGUOUS_LETTER_SOURCES = new Map([
  ...conflictRows('10444-6000', 'Aa on two Gaia sources, neither decisive against its offset from A', [
    'Aa,Ab', 'Aa,Ac', 'Aa,Ad', 'Aa,E', 'Aa,F', 'Aa,G', 'Aa,H', 'Aa,I', 'Aa,J', 'Aa,K',
    'Aa,L', 'Aa,M', 'Aa,N', 'Aa,O', 'Aa,P', 'Aa,Q', 'Aa,R', 'Aa,S', 'Aa,T', 'Aa,U',
  ].map((components) => [components, 'Aa'] as const)),
  ...conflictRows('06156+6609', 'BC on two Gaia sources, neither decisive against its offset from A', [['A,BC', 'BC'], ['BC,D', 'BC']]),
]);

const AMBIGUOUS_SOURCE_LETTERS = new Map([
  ...conflictRows('04551-0033', 'A and B on one Gaia source, neither decisive against its offset from AB', [['AB', 'A'], ['BC', 'B']]),
  ...conflictRows('10444-6000', 'Aa, Ab and Ad on one Gaia source, neither decisive against its offset from A', [
    ['Aa,Ab', 'Ab'], ['Aa,Ac', 'Aa'], ['Aa,Ac', 'Ac'], ['Aa,Ad', 'Ad'],
    ['Aa1,Aa2', 'Aa1'], ['Aa1,Aa2', 'Aa2'], ['Ab1,Ab2', 'Ab1'], ['Ab1,Ab2', 'Ab2'],
  ]),
  ...conflictRows('01516+8022', 'B and C on one Gaia source, neither decisive against its offset from A', [['AB', 'B'], ['AC', 'C']]),
  ...conflictRows('07366-1429', 'O and T on one Gaia source, neither decisive against its offset from A', [['AT', 'T'], ['GO', 'O']]),
  ...conflictRows('20401-2852', 'B and C on one Gaia source, neither decisive against its offset from A', [['AB', 'B'], ['BC', 'C']]),
]);

const AMBIGUOUS_HOLDS = 'no component loses its Gaia source to an ambiguous binding-integrity verdict but the rows named';

export const RESOLVE_INVARIANTS: readonly LineageInvariant[] = [
  namedExceptionsInvariant(RESOLVE_CODES, 'audit.letter-sources.unbound-ambiguous.refused', AMBIGUOUS_HOLDS, AMBIGUOUS_LETTER_SOURCES),
  namedExceptionsInvariant(RESOLVE_CODES, 'audit.source-letters.unbound-ambiguous.refused', AMBIGUOUS_HOLDS, AMBIGUOUS_SOURCE_LETTERS),
];
