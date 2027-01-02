// build:classic-ids as a lineage stage: its reason codes, one row per designation it reads, and its two gate queues as views. See README.md#classic-id-lineage.

import { lineageInvariant, NO_EXCEPTIONS, type LineageInvariant } from '../lineage/invariants/lineage-invariant-pure';
import { rowParamsAs, stageRow, type LineageRow } from '../lineage/lineage-row-pure';
import { enumParam, optional, textParam, textParams, type ParamDeclarations } from '../lineage/reason-codes/code-params-pure';
import {
  outcomeCode, refusalCode, retired, stageCodes, withParams, type CodeDeclaration, type CodeParams, type LiveBranchOf, type Retired,
} from '../lineage/reason-codes/reason-codes-pure';
import type { IsoDate } from '../../util/iso-date-pure';
import { hipDesignation } from '../../sid/sid-pure';
import type { GateReason } from '../membership/binding/binding-gate-pure';
import { PRINTED_V_TIERS } from '../photometry/v-magnitude-pure';
import { OVERLAY_VALUE_SEPARATOR, type DesignationReach, type GateRefusal, type RouteCheck } from './classic-id-overlay-pure';
import type { Tyc2HdRowId } from './classic-ids-parse';
import type { RejectedBindingRow } from './rejected-bindings-tsv';
import type { HdHipRouteDisagreement } from './route-disagreements-tsv';
import { CLASSIC_IDS_LINEAGE } from '../../../src/catalog-format/pipeline-outputs/lineage-files';
import { ascending, compareCodeUnits } from '../../../src/astro-core/order-pure';

/** The snapshot's one stage; its `-derived` slot holds the counts no row decides. */
export const CLASSIC_ID_COUNT_STAGES = [CLASSIC_IDS_LINEAGE.stage] as const;

export const CLASSIC_ID_LINEAGE_BUDGET = { gzipBytes: 9_800_000, writeMs: 10_000 };

const KEPT = 'and the binding gate keeps at least one.';
const REFUSED = 'and the binding gate refuses every one.';

type DesignationKind = DesignationReach['kind'];

const TEXT = textParam();
/** Each designation row's own params: the designation in the form trace matches, and the cells its route read. */
const DESIGNATION_PARAMS = {
  hd: { hd: TEXT },
  hip: { hip: TEXT },
  bayer: { bayer: TEXT, hd: TEXT, hip: optional(TEXT) },
  hr: { hr: TEXT, hd: TEXT },
  gj: { gj: TEXT, hip: optional(TEXT) },
} as const satisfies Record<DesignationKind, ParamDeclarations>;
const DESIGNATION_KINDS = Object.keys(DESIGNATION_PARAMS) as readonly DesignationKind[];

/** A designation's params and the sources the gate kept. */
const bound = <P extends ParamDeclarations>(params: P) => ({ ...params, source_ids: TEXT });

/** A source a designation reached, named by that designation: a key can state two (two HDs on one Tycho-2 id). */
const REACHED_PARAMS = { source_id: TEXT, via: TEXT, kind: enumParam(DESIGNATION_KINDS), designation: TEXT };
/** The gate's facts on a refused source: the same on every row refusing it. */
const REFUSED_PARAMS = {
  ...REACHED_PARAMS, hip: optional(TEXT), v_mag: optional(TEXT), v_via: optional(enumParam(PRINTED_V_TIERS)), g_mag: optional(TEXT),
};
const ROUTE_PARAMS = { hd: TEXT, hip: TEXT, hd_route_source_ids: optional(TEXT), hip_route_source_id: TEXT };

/** An IV/27A designation routes through the row's HD, else its HIP. */
type Iv27aKind = 'bayer' | 'flamsteed';
type Iv27aRoute = `${'hd-route' | 'hip-route'}.${'bound' | 'gated'}` | 'no-source';
type Declare<D extends CodeDeclaration> = (added: IsoDate, description: string) => D;

function iv27aCodes<K extends Iv27aKind, B extends CodeDeclaration, D extends CodeDeclaration>(
  kind: K, label: string, added: Readonly<Record<Iv27aRoute, IsoDate>>, declareBound: Declare<B>, declare: Declare<D>,
) {
  const viaHd = `The ${label} designation reaches Gaia sources through its IV/27A HD,`;
  const viaHip = `The ${label} designation's IV/27A HD reaches no Gaia source and its HIP reaches one,`;
  return {
    [`${kind}.hd-route.bound`]: declareBound(added['hd-route.bound'], `${viaHd} ${KEPT}`),
    [`${kind}.hd-route.gated`]: declare(added['hd-route.gated'], `${viaHd} ${REFUSED}`),
    [`${kind}.hip-route.bound`]: declareBound(added['hip-route.bound'], `${viaHip} ${KEPT}`),
    [`${kind}.hip-route.gated`]: declare(added['hip-route.gated'], `${viaHip} ${REFUSED}`),
    [`${kind}.no-source`]: declare(added['no-source'], `Neither the ${label} designation's IV/27A HD nor its HIP reaches a Gaia source.`),
  } as Record<`${K}.${'hd-route' | 'hip-route'}.bound`, B> & Record<`${K}.${'hd-route' | 'hip-route'}.gated` | `${K}.no-source`, D>;
}

const retiredFlamsteed: Declare<CodeDeclaration<Retired>> = (added, description) => (
  outcomeCode(added, description, 'none', retired('2027-01-01'))
);

export const CLASSIC_ID_CODES = stageCodes(CLASSIC_IDS_LINEAGE.stage, {
  'hd.bound': withParams(outcomeCode('2026-11-14', `The HD's IV/25 Tycho-2 entries reach Gaia sources through the Gaia TYC cross-match, ${KEPT}`), bound(DESIGNATION_PARAMS.hd)),
  'hd.gated': withParams(outcomeCode('2026-11-14', `The HD's IV/25 Tycho-2 entries reach Gaia sources through the Gaia TYC cross-match, ${REFUSED}`), DESIGNATION_PARAMS.hd),
  'hd.no-source': withParams(outcomeCode('2026-11-14', 'None of the HD\'s IV/25 Tycho-2 entries is in the Gaia TYC cross-match.'), DESIGNATION_PARAMS.hd),
  'hip.bound': withParams(outcomeCode('2026-11-14', 'The Gaia HIP cross-match pairs the HIP with a source the binding gate keeps.'), bound(DESIGNATION_PARAMS.hip)),
  'hip.gated': withParams(outcomeCode('2026-11-14', 'The Gaia HIP cross-match pairs the HIP with a source the binding gate refuses.'), DESIGNATION_PARAMS.hip),
  ...iv27aCodes('bayer', 'Bayer', {
    'hd-route.bound': '2026-11-14', 'hd-route.gated': '2026-11-14', 'hip-route.bound': '2026-11-14', 'hip-route.gated': '2026-11-14',
    'no-source': '2026-11-14',
  }, (added, d) => withParams(outcomeCode(added, d), bound(DESIGNATION_PARAMS.bayer)), (added, d) => withParams(outcomeCode(added, d), DESIGNATION_PARAMS.bayer)),
  ...iv27aCodes('flamsteed', 'Flamsteed', {
    'hd-route.bound': '2026-11-14', 'hd-route.gated': '2026-11-14', 'hip-route.bound': '2026-11-14', 'hip-route.gated': '2026-11-14',
    'no-source': '2026-11-14',
  }, retiredFlamsteed, retiredFlamsteed),
  'hr.bound': withParams(outcomeCode('2026-11-14', `The HR reaches Gaia sources through its V/50 HD, ${KEPT}`), bound(DESIGNATION_PARAMS.hr)),
  'hr.gated': withParams(outcomeCode('2026-11-14', `The HR reaches Gaia sources through its V/50 HD, ${REFUSED}`), DESIGNATION_PARAMS.hr),
  'hr.no-source': withParams(outcomeCode('2026-11-14', 'The HR\'s V/50 HD reaches no Gaia source.'), DESIGNATION_PARAMS.hr),
  'hr.no-hd': withParams(outcomeCode('2026-11-14', 'V/50 prints no HD for the HR, so no route reaches a Gaia source.'), textParams('hr')),
  'gj.edr3.bound': withParams(outcomeCode('2026-11-14', 'CNS5 states the GJ designation\'s Gaia source, and the binding gate keeps it.'), bound(DESIGNATION_PARAMS.gj)),
  'gj.edr3.gated': withParams(outcomeCode('2026-11-14', 'CNS5 states the GJ designation\'s Gaia source, and the binding gate refuses it.'), DESIGNATION_PARAMS.gj),
  'gj.hip-route.bound': withParams(outcomeCode('2026-11-14', 'CNS5 states no Gaia source for the GJ designation and its HIP reaches one, and the binding gate keeps it.'), bound(DESIGNATION_PARAMS.gj)),
  'gj.hip-route.gated': withParams(outcomeCode('2026-11-14', 'CNS5 states no Gaia source for the GJ designation and its HIP reaches one, and the binding gate refuses it.'), DESIGNATION_PARAMS.gj),
  'gj.no-source': withParams(outcomeCode('2026-11-14', 'CNS5 states no Gaia source for the GJ designation, and no HIP of its reaches one.'), DESIGNATION_PARAMS.gj),
  'route.agree': withParams(outcomeCode('2026-11-14', 'The IV/27A row\'s HD route and HIP route reach the same Gaia source.'), ROUTE_PARAMS),
  'route.disagree': withParams(outcomeCode('2026-11-14', 'The IV/27A row\'s HD route and HIP route reach different Gaia sources; the HD route keeps its designations and the row is queued for review.'), ROUTE_PARAMS),
  'route.hip-only': withParams(outcomeCode('2026-11-14', 'The IV/27A row\'s HD reaches no Gaia source and its HIP reaches one, so the HIP route carries its designations.'), ROUTE_PARAMS),
  'gate-mag': withParams(refusalCode('2026-11-14', 'A Gaia source the designation reached, refused because its G is more than a magnitude fainter than the printed V.'), REFUSED_PARAMS),
  'gate-sibling': withParams(refusalCode('2026-11-14', 'A Gaia source the designation reached, refused because SIMBAD gives it to a different component of the system the HIP names.'), REFUSED_PARAMS),
  'unweighed-no-pulled-row': withParams(outcomeCode('2026-11-14', 'A Gaia source the designation reached, passed unweighed because the astrometry pull holds no row for it.'), REACHED_PARAMS),
});

type Branch = LiveBranchOf<typeof CLASSIC_ID_CODES>;
type GateBranch = `gate-${GateReason}`;
type ReachedParams = CodeParams<typeof CLASSIC_ID_CODES, 'unweighed-no-pulled-row'>;

export const CLASSIC_ID_INVARIANTS: readonly LineageInvariant[] = [
  lineageInvariant(
    CLASSIC_ID_CODES,
    'unweighed-no-pulled-row',
    'every source a designation reaches is weighed on a row the astrometry pull carries (README.md#the-gates-evidence-has-to-be-pulled)',
    NO_EXCEPTIONS,
  ),
];

/** Each source a designation row cites, keyed by its declaration: the build and the unit suite share one. */
export interface ClassicIdKeys {
  readonly tyc2Hd: (row: Tyc2HdRowId) => string;
  readonly hipXmatch: (hip: number) => string;
  readonly iv27a: (hd: number) => string;
  readonly v50: (hr: number) => string;
  readonly cns5: (cns5: number) => string;
}

function row<B extends Branch>(
  key: string, branch: B, params: CodeParams<typeof CLASSIC_ID_CODES, B>, evidence: readonly string[] = [],
): LineageRow {
  return stageRow(CLASSIC_ID_CODES, key, branch, params, evidence);
}

const hdText = (hd: number): string => `hd:${hd}`;
const hrText = (hr: number): string => `hr:${hr}`;
const optionalHip = (hip: number | null): { hip?: string } => (hip === null ? {} : { hip: hipDesignation(hip) });

/** The number in a designation param written by `hdText` / `hipDesignation` / `hrText`. */
function designationNumber(value: string, ns: 'hd' | 'hip' | 'hr'): number {
  const prefix = `${ns}:`;
  const n = Number(value.slice(prefix.length));
  if (!value.startsWith(prefix) || !Number.isInteger(n)) throw new Error(`classic-ids lineage: "${value}" is not a ${ns} designation`);
  return n;
}

interface DesignationRow {
  readonly row: LineageRow;
  readonly via: string;
  readonly sources: readonly string[];
  /** The designation as `params` states it, in the form trace matches. */
  readonly designation: string;
}

/** A reach's row: its outcome against the sources the gate kept, and the route that carried it. */
function designationRow(r: DesignationReach, refused: ReadonlyMap<string, GateRefusal>, keys: ClassicIdKeys): DesignationRow {
  const reached = (
    designation: string, via: string, sources: readonly string[], boundRow: (source_ids: string) => LineageRow, gatedRow: () => LineageRow,
  ): DesignationRow => {
    const kept = sources.filter((s) => !refused.has(s));
    return { row: kept.length > 0 ? boundRow(kept.join(OVERLAY_VALUE_SEPARATOR)) : gatedRow(), via, sources, designation };
  };
  const unreached = (designation: string, unreachedRow: LineageRow): DesignationRow => ({ row: unreachedRow, via: '', sources: [], designation });
  switch (r.kind) {
    case 'hd': {
      const [anchor, ...rest] = [...r.entries].sort((a, b) => compareCodeUnits(a.tyc, b.tyc));
      const hd = hdText(r.hd);
      const key = keys.tyc2Hd(anchor);
      const evidence = rest.map(keys.tyc2Hd);
      if (r.reach.kind === 'unreached') return unreached(hd, row(key, 'hd.no-source', { hd }, evidence));
      return reached(hd, r.reach.route, r.reach.sources,
        (source_ids) => row(key, 'hd.bound', { hd, source_ids }, evidence), () => row(key, 'hd.gated', { hd }, evidence));
    }
    case 'hip': {
      const hip = hipDesignation(r.hip);
      const key = keys.hipXmatch(r.hip);
      return reached(hip, 'xmatch', [r.source], (source_ids) => row(key, 'hip.bound', { hip, source_ids }), () => row(key, 'hip.gated', { hip }));
    }
    case 'bayer': {
      const params = { bayer: r.value, hd: hdText(r.hd), ...optionalHip(r.hip) };
      const key = keys.iv27a(r.hd);
      if (r.reach.kind === 'unreached') return unreached(r.value, row(key, 'bayer.no-source', params));
      const route = `bayer.${r.reach.route}-route` as const;
      return reached(r.value, r.reach.route, r.reach.sources,
        (source_ids) => row(key, `${route}.bound`, { ...params, source_ids }), () => row(key, `${route}.gated`, params));
    }
    case 'hr': {
      const hr = hrText(r.hr);
      const key = keys.v50(r.hr);
      if (r.hd === null) return unreached(hr, row(key, 'hr.no-hd', { hr }));
      const params = { hr, hd: hdText(r.hd) };
      if (r.reach.kind === 'unreached') return unreached(hr, row(key, 'hr.no-source', params));
      return reached(hr, r.reach.route, r.reach.sources,
        (source_ids) => row(key, 'hr.bound', { ...params, source_ids }), () => row(key, 'hr.gated', params));
    }
    case 'gj': {
      const params = { gj: r.gj, ...optionalHip(r.hip) };
      const key = keys.cns5(r.cns5);
      if (r.reach.kind === 'unreached') return unreached(r.gj, row(key, 'gj.no-source', params));
      const route = r.reach.route === 'edr3' ? 'gj.edr3' : 'gj.hip-route';
      return reached(r.gj, r.reach.route, r.reach.sources,
        (source_ids) => row(key, `${route}.bound`, { ...params, source_ids }), () => row(key, `${route}.gated`, params));
    }
    default: {
      const unhandled: never = r;
      throw new Error(`classic-ids lineage: no row mapping for ${JSON.stringify(unhandled)}`);
    }
  }
}

function refusedRow(key: string, reached: ReachedParams, r: GateRefusal): LineageRow {
  return row(key, `gate-${r.reason}`, {
    ...reached,
    ...(r.hip === null ? {} : { hip: String(r.hip) }),
    ...(r.printedV === null ? {} : { v_mag: String(r.printedV.vMag), v_via: r.printedV.vVia }),
    ...(r.gMag === null ? {} : { g_mag: String(r.gMag) }),
  });
}

/** One outcome row per designation the join reads, one per IV/27A route check, and one refused or unweighed row per gated or unpulled source each designation reached. */
export function classicIdLineage(
  { reaches, routeChecks, refused, unpulled }: {
    readonly reaches: readonly DesignationReach[];
    readonly routeChecks: readonly RouteCheck[];
    readonly refused: readonly GateRefusal[];
    readonly unpulled: ReadonlySet<string>;
  },
  keys: ClassicIdKeys,
): LineageRow[] {
  const refusals = new Map(refused.map((r) => [r.sourceId, r]));
  const rows: LineageRow[] = [];
  for (const reach of reaches) {
    const d = designationRow(reach, refusals, keys);
    rows.push(d.row);
    for (const s of d.sources) {
      const reached: ReachedParams = { source_id: s, via: d.via, kind: reach.kind, designation: d.designation };
      const refusal = refusals.get(s);
      if (refusal !== undefined) rows.push(refusedRow(d.row.key, reached, refusal));
      if (unpulled.has(s)) rows.push(row(d.row.key, 'unweighed-no-pulled-row', reached));
    }
  }
  for (const c of routeChecks) {
    rows.push(row(keys.iv27a(c.hd), `route.${c.outcome}`, {
      hd: hdText(c.hd),
      hip: hipDesignation(c.hip),
      ...(c.hdRouteSourceIds.length === 0 ? {} : { hd_route_source_ids: c.hdRouteSourceIds.join(OVERLAY_VALUE_SEPARATOR) }),
      hip_route_source_id: c.hipRouteSourceId,
    }));
  }
  return rows;
}

/** The text `rejected_bindings.tsv` names a source's designations by, in its fixed order. */
function designationSummary(of: ReadonlyMap<DesignationKind, ReadonlySet<string>>): string {
  const values = (k: DesignationKind): string[] => [...of.get(k) ?? []];
  const numbers = (k: 'hd' | 'hr'): number[] => values(k).map((v) => designationNumber(v, k)).sort(ascending);
  const parts: string[] = [];
  const hd = numbers('hd');
  const hr = numbers('hr');
  const gj = values('gj').sort();
  if (hd.length) parts.push(`HD ${hd.join('/')}`);
  if (hr.length) parts.push(`HR ${hr.join('/')}`);
  if (gj.length) parts.push(`GJ ${gj.join('/')}`);
  parts.push(...values('bayer').sort());
  return parts.join(' · ');
}

const GATE_BRANCHES = { 'gate-mag': 'mag', 'gate-sibling': 'sibling' } as const satisfies Record<GateBranch, GateReason>;
const refusalBranchOf = new Map<string, readonly [GateBranch, GateReason]>(
  Object.entries(GATE_BRANCHES).map(([b, reason]) => [CLASSIC_ID_CODES.code(b as GateBranch), [b as GateBranch, reason]]),
);

const floatOf = (v: string | undefined): number | null => (v === undefined ? null : Number(v));

/** `rejected_bindings.tsv`: the refused rows grouped by source, each named by every designation its rows carry. */
export function rejectedBindingsView(rows: readonly LineageRow[]): RejectedBindingRow[] {
  const bySource = new Map<string, {
    row: Omit<RejectedBindingRow, 'designations'>;
    keys: string[];
    named: Map<DesignationKind, Set<string>>;
  }>();
  for (const r of rows) {
    const refusal = refusalBranchOf.get(r.code);
    if (refusal === undefined) continue;
    const p = rowParamsAs(CLASSIC_ID_CODES, r, refusal[0]);
    const facts: Omit<RejectedBindingRow, 'designations'> = {
      sourceId: p.source_id,
      hip: p.hip === undefined ? null : Number(p.hip),
      vMag: floatOf(p.v_mag),
      vVia: p.v_via ?? null,
      gMag: floatOf(p.g_mag),
      reason: refusal[1],
    };
    let held = bySource.get(p.source_id);
    if (held === undefined) bySource.set(p.source_id, held = { row: facts, keys: [], named: new Map() });
    else if (JSON.stringify(held.row) !== JSON.stringify(facts)) {
      throw new Error(`classic-ids lineage: ${p.source_id} is refused on different gate facts under ${held.keys[0]} and ${r.key}`);
    }
    held.keys.push(r.key);
    held.named.set(p.kind, (held.named.get(p.kind) ?? new Set()).add(p.designation));
  }
  return [...bySource.values()].map(({ row: facts, named }) => ({ ...facts, designations: designationSummary(named) }));
}

/** `hd_hip_route_disagreements.tsv`: the IV/27A route checks that disagree. */
export function routeDisagreementsView(rows: readonly LineageRow[]): HdHipRouteDisagreement[] {
  const disagree = CLASSIC_ID_CODES.code('route.disagree');
  return rows.filter((r) => r.code === disagree).map((r) => {
    const p = rowParamsAs(CLASSIC_ID_CODES, r, 'route.disagree');
    if (p.hd_route_source_ids === undefined) throw new Error(`${r.key}: a disagreeing route check names no HD-route source`);
    return {
      hd: designationNumber(p.hd, 'hd'),
      hip: designationNumber(p.hip, 'hip'),
      hdRouteSourceIds: p.hd_route_source_ids.split(OVERLAY_VALUE_SEPARATOR),
      hipRouteSourceId: p.hip_route_source_id,
    };
  });
}
