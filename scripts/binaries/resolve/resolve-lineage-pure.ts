// Stage 2's decisions per WDS component as the resolve lineage stage: its tier, each candidate a Stage 2 gate refused, its part in each audit verdict. See README.md#resolve-lineage.

import { OWNER_RANKS } from './assignment/star-assignment-pure';
import {
  foldStageLines, lineageLineCode, lineageLineParams, parseParams, stageLines, stageRow,
  type LineageLine, type LineageParams, type LineageRow,
} from '../../catalog/lineage/lineage-row-pure';
import {
  kebab, outcomeCode, refusalCode, retired, stageCodes, taggedCodes, withParams, type CodeDeclaration, type Kebab,
} from '../../catalog/lineage/reason-codes/reason-codes-pure';
import type { IsoDate } from '../../util/iso-date-pure';
import { enumParam, optional, textParam } from '../../catalog/lineage/reason-codes/code-params-pure';
import { NO_EXCEPTIONS, lineageInvariant, namedExceptionsInvariant, type LineageInvariant } from '../../catalog/lineage/invariants/lineage-invariant-pure';
import { hipDesignation } from '../../sid/sid-pure';
import { componentKey } from '../component-tokens-pure';
import type { SimbadWdsXid } from '../load/simbad-pure';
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

export const RESOLVE_LINEAGE_BUDGET = { gzipBytes: 1_200_000, writeMs: 3_000 };

type BoundTier = ReturnType<typeof resolveViaOf>;

const TIER_DESCRIPTIONS: Record<BoundTier, string> = {
  orb6_hip: 'The component\'s Gaia source came through its pair\'s ORB6 HIP and Gaia\'s HIP cross-walk.',
  manifest_hip: 'The component\'s Gaia source is the membership manifest\'s derived source for its pair\'s ORB6 HIP, which Gaia\'s HIP cross-walk misses.',
  simbad_xid: 'The component\'s Gaia source is SIMBAD\'s per-component cross-ID for it.',
  ccdm_hip: 'The component\'s Gaia source came through a CCDM sibling HIP near its WDS position.',
  position_pm: 'The component\'s WDS position matched a membership manifest star placed by an owned source stating a proper motion, propagated to the WDS epoch.',
  position_nopm: 'The component\'s WDS position matched a membership manifest star placed by an owned source stating no proper motion.',
  position_reassigned: 'The component\'s Gaia source is one no route found for it, which the star-to-letter assignment places on this component by a measured position.',
  unresolved: 'The component has no Gaia source: every tier missed, or the audit unbound it.',
};

const GATE_DESCRIPTIONS: Record<Stage2Gate, string> = {
  orb6_hip_off_coord: 'An ORB6 HIP refused before any tier: its position sits over 5′ from the pair\'s WDS coordinate.',
  star_of_other_letter: 'A star, or the HIP beside the component\'s own source, that a Stage 2 route or propagation found for the component refused: the star-to-letter assignment gives it to another letter of the system.',
};

/** Stage 2's per-route sibling gates, replaced by the star-to-letter assignment. */
const RETIRED_GATES = {
  'refused.manifest-hip-sibling-claimed': {
    added: '2026-12-01',
    retired: '2026-12-25',
    description: 'A manifest HIP route refused: SIMBAD\'s WDS cross-IDs give the manifest\'s source for the HIP to a hierarchy-disjoint letter of the system.',
  },
  'refused.ccdm-sibling-owned': {
    added: '2026-11-16',
    retired: '2026-12-25',
    description: 'A CCDM sibling HIP refused: another hierarchy-disjoint, non-partner letter of the system owns it, by geometry or by binding.',
  },
  'refused.position-match-sibling-claimed': {
    added: '2026-12-01',
    retired: '2026-12-25',
    description: 'A manifest position match refused: another hierarchy-disjoint, non-partner letter of the system already binds its HIP.',
  },
  'refused.hip-of-disjoint-star': {
    added: '2026-12-01',
    retired: '2026-12-25',
    description: 'A HIP refused after the audit: the component holds a Gaia source of its own, a hierarchy-disjoint letter of the system holds the HIP\'s source, and neither ORB6 nor SIMBAD (giving it to that letter line alone) names the HIP on the component\'s letter, its parent or a sub-letter.',
  },
  'refused.hip-manifest-elsewhere': {
    added: '2026-12-01',
    retired: '2026-12-25',
    description: 'A HIP refused after the audit: the CCDM route bound the component through Gaia\'s HIP cross-walk, while the membership manifest binds the HIP to a different source another component of the system holds.',
  },
  'refused.position-match-primary-source': {
    added: '2026-12-01',
    retired: '2026-12-25',
    description: 'A manifest position match refused: the component is the secondary of a pair wider than the 2″ match tolerance, and the matched star carries the Gaia source its pair primary already holds.',
  },
} as const;

const SHAPE_TEXT: Record<BindingShape, string> = {
  source_letters: 'One Gaia source bound to hierarchy-disjoint letters',
  letter_sources: 'One letter bound to different Gaia sources on different rows',
};

const VERDICT_TEXT: Record<BindingVerdictKind, string> = {
  geometric: 'arbitrated by WDS pair geometry',
  assigned: 'settled by the star-to-letter assignment, which decided one of them',
  unbound_ambiguous: 'with no decisive candidate',
  skipped_no_reference: 'left as bound: no uncontested astrometric reference letter',
  skipped_photocentre_blend: 'left as bound: a photocentre blend',
};

const PART_TEXT: Record<VerdictPart, string> = {
  won: 'this component keeps its source.',
  refused: 'this component\'s binding to the source is refused.',
  skipped: 'this component keeps its source unchanged.',
};

type VerdictsOf<S extends BindingShape> = (typeof VERDICT_PARTS)[S];
type AuditBranch = {
  [S in BindingShape]: {
    [V in keyof VerdictsOf<S> & BindingVerdictKind]: VerdictsOf<S>[V] extends readonly (infer P extends VerdictPart)[]
      ? `audit.${Kebab<S>}.${Kebab<V>}.${P}` : never;
  }[keyof VerdictsOf<S> & BindingVerdictKind];
}[BindingShape];

function auditBranch(shape: BindingShape, verdict: BindingVerdictKind, part: VerdictPart): AuditBranch {
  return `audit.${kebab(shape)}.${kebab(verdict)}.${part}` as AuditBranch;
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

const AUDIT_ADDED: Readonly<Record<AuditBranch, IsoDate>> = {
  'audit.letter-sources.assigned.refused': '2026-12-25', 'audit.letter-sources.assigned.won': '2026-12-25',
  'audit.letter-sources.geometric.refused': '2026-11-16', 'audit.letter-sources.geometric.won': '2026-11-16',
  'audit.letter-sources.skipped-no-reference.skipped': '2026-11-16', 'audit.letter-sources.skipped-photocentre-blend.skipped': '2026-11-16',
  'audit.letter-sources.unbound-ambiguous.refused': '2026-11-16', 'audit.source-letters.geometric.refused': '2026-11-16',
  'audit.source-letters.geometric.won': '2026-11-16', 'audit.source-letters.skipped-no-reference.skipped': '2026-11-16',
  'audit.source-letters.skipped-photocentre-blend.skipped': '2026-11-16', 'audit.source-letters.unbound-ambiguous.refused': '2026-11-16',
};

function auditDeclaration(branch: AuditBranch): CodeDeclaration {
  const { shape, verdict } = AUDIT_CODES.get(branch)!;
  const part = branch.slice(branch.lastIndexOf('.') + 1) as VerdictPart;
  const description = `${SHAPE_TEXT[shape]}, ${VERDICT_TEXT[verdict]}; ${PART_TEXT[part]}`;
  const added = AUDIT_ADDED[branch];
  const code = part === 'refused' ? refusalCode(added, description) : outcomeCode(added, description);
  return verdict === 'assigned' ? withParams(code, { wds: textParam(), contested: textParam(), gaia: textParam(), winner: textParam() }) : code;
}

/** Every tier but the one whose code declares params. */
const PLAIN_TIERS = RESOLVE_VIA.filter((via) => via !== 'position_reassigned');

export const RESOLVE_CODES = stageCodes(RESOLVE_LINEAGE.stage, {
  ...taggedCodes('tier.', PLAIN_TIERS, {
    orb6_hip: '2026-11-16', manifest_hip: '2026-12-01', simbad_xid: '2026-11-16', ccdm_hip: '2026-11-16', position_pm: '2026-12-01',
    position_nopm: '2026-12-01', unresolved: '2026-11-16',
  }, (added, tier) => outcomeCode(added, TIER_DESCRIPTIONS[tier])),
  'tier.position-reassigned': withParams(outcomeCode('2026-12-25', TIER_DESCRIPTIONS.position_reassigned), { gaia: textParam(), hip: optional(textParam()) }),
  'refused.orb6-hip-off-coord': refusalCode('2026-11-16', GATE_DESCRIPTIONS.orb6_hip_off_coord),
  'refused.star-of-other-letter': withParams(refusalCode('2026-12-25', GATE_DESCRIPTIONS.star_of_other_letter), {
    gaia: optional(textParam()), hip: optional(textParam()), owner: textParam(), rank: enumParam(OWNER_RANKS),
    route: textParam(),
  }),
  'hip.hipparcos-letter-unconfirmed': withParams(outcomeCode(
    '2026-12-25',
    'The component\'s HIP is Hipparcos\'s reference component as its CCDM letter printed it: no position or Hipparcos separation and angle translated that letter into WDS\'s.',
  ), { hip: textParam(), letter: textParam() }),
  'copy.donor-holds-another': withParams(outcomeCode(
    '2026-12-25',
    'The component\'s Gaia source was bound as a copy of the star of a letter that holds a different source: two stars under one blend group, so the source is the component\'s own.',
  ), { gaia: textParam() }),
  'position.held-where-measured': withParams(outcomeCode(
    '2026-12-30',
    'No catalogue states a proper motion for the component\'s Gaia source, so every Stage 2 step that weighed its position read it where Gaia measured it, 16 years from the WDS epoch.',
  ), { gaia: textParam() }),
  'simbad.displaced': withParams(outcomeCode(
    '2026-12-25',
    'A SIMBAD component object the star-to-letter assignment moves to a letter another SIMBAD object keeps: its source is bound to a component all the same, and it has no row of its own.',
  ), { gaia: optional(textParam()), hip: optional(textParam()) }),
  'simbad.unheld': withParams(outcomeCode(
    '2026-12-25',
    'A SIMBAD component object whose Gaia source no component of the system binds, though its letter is on a pair row or another SIMBAD object keeps it.',
  ), { gaia: textParam(), hip: optional(textParam()) }),
  ...Object.fromEntries(Object.entries(RETIRED_GATES).map(([b, d]) => [b, refusalCode(d.added, d.description, retired(d.retired))])) as Record<keyof typeof RETIRED_GATES, CodeDeclaration>,
  'refused.hip-not-hipparcos-reference': withParams(refusalCode(
    '2026-12-13',
    'A HIP refused after the audit: Hipparcos\'s own record names another letter as the component its astrometry refers to, Gaia\'s HIP cross-match lands on that letter\'s source within 0.1″, and no other letter holds the source; the HIP and its HD move to the letter holding it.',
    retired('2026-12-25'),
  ), { hip: textParam() }),
  ...Object.fromEntries([...AUDIT_CODES.keys()].map((b) => [b, auditDeclaration(b)])) as Record<AuditBranch, CodeDeclaration>,
  'audit.source-letters.identity-refuted.won': outcomeCode('2026-11-16', 'One Gaia source bound to hierarchy-disjoint letters, settled by SIMBAD\'s per-component cross-IDs; this component keeps its source.', 'none', retired('2026-12-25')),
  'audit.source-letters.identity-refuted.refused': refusalCode('2026-11-16', 'One Gaia source bound to hierarchy-disjoint letters, settled by SIMBAD\'s per-component cross-IDs; this component\'s binding to the source is refused.', retired('2026-12-25')),
  'tier.athyg-gaia-native': outcomeCode('2026-11-16', 'The component\'s Gaia source is an AT-HYG row\'s own gaia cell, reached through a HIP or a position match.', 'none', retired('2026-12-01')),
  'refused.athyg-match-sibling-claimed': refusalCode('2026-11-16', 'An AT-HYG position match refused: another hierarchy-disjoint, non-partner letter of the system already binds its HIP.', retired('2026-12-01')),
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

type IdParams = { readonly gaia?: string; readonly hip?: string };

/** A Gaia source bare and a HIP as `hip:`, where bound: the forms trace matches a query on. */
export function idParams(gaia: string | null, hip: number | null): IdParams {
  return {
    ...(gaia === null ? {} : { gaia }),
    ...(hip === null ? {} : { hip: hipDesignation(hip) }),
  };
}

export function componentIdParams(c: Pick<ResolvedComponent, 'gaia' | 'hip'>): IdParams {
  return idParams(valueOf(c.gaia), valueOf(c.hip));
}

type ResolveFields = Pick<Stage2Result, 'pairs' | 'refusals' | 'touches' | 'splitCopies' | 'unconfirmedHips' | 'heldSources'>;

/** What the resolve stage writes up, holding no SIMBAD table. */
export interface ResolveDecisions extends ResolveFields {
  /** SIMBAD's objects another one keeps their letter from, and those under a pair row's letter. */
  readonly simbad: { readonly displaced: readonly SimbadWdsXid[]; readonly onPairRows: readonly SimbadWdsXid[] };
}

export function resolveDecisions(
  { pairs, refusals, touches, splitCopies, unconfirmedHips, heldSources, simbad }: ResolveFields & { readonly simbad: Pick<Stage2Result['simbad'], 'displaced' | 'xids'> },
): ResolveDecisions {
  const onPairRows = new Set(componentSides(pairs).map(({ component: c }) => componentKey(c.wdsId, c.component)));
  return {
    pairs, refusals, touches, splitCopies, unconfirmedHips, heldSources,
    simbad: { displaced: simbad.displaced, onPairRows: [...simbad.xids].flatMap(([key, x]) => (onPairRows.has(key) ? [x] : [])) },
  };
}

export function* resolveLineageRows(result: ResolveDecisions): Generator<LineageRow> {
  for (const { row, component: c } of componentSides(result.pairs)) {
    yield stageRow(RESOLVE_CODES, rowKey(row, c.component), tierBranch(resolveViaOf(c)), componentIdParams(c), []);
    if (c.gaia !== null && result.heldSources.has(c.gaia.value)) {
      yield stageRow(RESOLVE_CODES, rowKey(row, c.component), 'position.held-where-measured', { gaia: c.gaia.value }, []);
    }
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
  const bound = new Set(componentSides(result.pairs).flatMap(({ component: c }) => (c.gaia === null ? [] : [`${c.wdsId}\t${c.gaia.value}`])));
  const isBound = (x: SimbadWdsXid) => x.gaiaSourceId === null || bound.has(`${x.wdsId}\t${x.gaiaSourceId}`);
  const simbadRow = (x: SimbadWdsXid, code: 'simbad.unheld' | 'simbad.displaced') => stageRow(
    RESOLVE_CODES, rowKey({ wdsId: x.wdsId, components: `_${x.component}` }, x.component), code, idParams(x.gaiaSourceId, x.hip), [],
  );
  for (const x of result.simbad.displaced) yield simbadRow(x, isBound(x) ? 'simbad.displaced' : 'simbad.unheld');
  for (const x of result.simbad.onPairRows) if (!isBound(x)) yield simbadRow(x, 'simbad.unheld');
  for (const c of result.splitCopies) {
    yield stageRow(RESOLVE_CODES, rowKey(c.pair, c.component), 'copy.donor-holds-another', { gaia: c.gaia }, []);
  }
  for (const t of result.touches) {
    const branch = auditBranch(t.verdict.shape, t.verdict.verdict, t.part);
    yield stageRow(RESOLVE_CODES, rowKey(t.pair, t.component), branch, touchParams(t), []);
  }
}

export function resolveLineageLines(result: ResolveDecisions): LineageLine[] {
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
    position_held_where_measured: perCode[RESOLVE_CODES.liveCode('position.held-where-measured')],
    hip_hipparcos_letter_unconfirmed: perCode[RESOLVE_CODES.liveCode('hip.hipparcos-letter-unconfirmed')],
    ...bindingIntegrityCounts([...verdicts.values()]),
  };
}

export type ResolveCounts = ReturnType<typeof resolveCounts>;

function conflictRows(wds: string, what: string, rows: readonly (readonly [string, string])[]): [string, string][] {
  return rows.map(([components, comp]) => [rowKey({ wdsId: wds, components }, comp), what]);
}

const UNHELD_SIMBAD_STARS = new Map([
  ...conflictRows('18509+2058', 'C\'s source, WDS and SIMBAD lettering A and C opposite ways', [['_C', 'C']]),
  ...conflictRows('03400+6352', 'B\'s source, SIMBAD giving B and BC a source each and the assignment both to B', [['_B', 'B']]),
]);

export const RESOLVE_INVARIANTS: readonly LineageInvariant[] = [
  namedExceptionsInvariant(
    RESOLVE_CODES, 'simbad.unheld', 'every Gaia source SIMBAD lists in a system is bound to a component of it but the rows named', UNHELD_SIMBAD_STARS,
  ),
  lineageInvariant(RESOLVE_CODES, 'audit.letter-sources.unbound-ambiguous.refused', 'no letter loses its Gaia source to an ambiguous binding-integrity verdict over two', NO_EXCEPTIONS),
  lineageInvariant(RESOLVE_CODES, 'audit.source-letters.unbound-ambiguous.refused', 'no component loses its Gaia source to an ambiguous binding-integrity verdict', NO_EXCEPTIONS),
];
