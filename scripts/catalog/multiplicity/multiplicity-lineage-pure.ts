// Which claimant won each record's wings bit, and where each record sits in its system's tree, as the `multiplicity` lineage stage. See README.md#multiplicity-lineage.

import { rowKeyText } from '../../util/sources/row-ref-pure';
import { stageLines, stageRow, type LineageLine, type LineageRow } from '../lineage/lineage-row-pure';
import { enumParam, optional, textParam } from '../lineage/reason-codes/code-params-pure';
import {
  outcomeCode, refusalCode, stageCodes, withParams, type CodeParams, type StageCounts,
} from '../lineage/reason-codes/reason-codes-pure';
import type { Sorted } from '../record/record-phase';
import type { SystemRefusal, SystemRoute } from '../system-membership/system-membership-pure';
import { MULTIPLICITY_LINEAGE } from '../../../src/catalog-format/pipeline-outputs/lineage-files';
import {
  nodeRecords, type MembershipSystem, type SystemNode,
} from '../../../src/catalog-format/system-membership/system-membership-format';
import { WDS_IDENTITY_MAX_ARCMIN } from '../system-membership/wds-trees-pure';
import {
  BINARY_MAX_SEP_PC, OPTICAL_DOUBLE_MIN_SEP_PC, PRIMARY_CLAIMANTS, type ClaimVerdict, type PrimaryClaimantName, type RecordGroup,
} from './binary-flags-pure';
import { HIP_CCDM_ROW_KEY } from './hip-ccdm-row-key-pure';

export const MULTIPLICITY_LINEAGE_BUDGET = { gzipBytes: 10_200_000, writeMs: 18_000 };

const ADDED = '2027-01-02';
const TEXT = textParam();
/** Absent for a curated KNOWN_VISUAL_DOUBLES system, which has no CCDM id. */
const CCDM_ID = optional(TEXT);
const PLACE = { system: TEXT, position: TEXT };

export const MULTIPLICITY_CODES = stageCodes(MULTIPLICITY_LINEAGE.stage, {
  'primary.geometric': withParams(outcomeCode(ADDED, `The record carries the binary-primary flag: it is the brighter of a mutual nearest pair within ${BINARY_MAX_SEP_PC} pc, the other cited.`), {}),
  'primary.ccdm': withParams(outcomeCode(ADDED, 'The record carries the binary-primary flag: it is the brightest lit member of a CCDM or curated double no earlier claimant reached, the rest cited.'), { ccdm_id: CCDM_ID }),
  'primary.pair-variable': withParams(outcomeCode(ADDED, 'The record carries the binary-primary flag: its GCVS type names a close pair, and no earlier claimant took it.'), { gcvs: TEXT }),
  'primary.renderable-companion': withParams(outcomeCode(ADDED, 'The record carries the binary-primary flag: it is the brightest end of its WDS system\'s drawn pairs, the other ends cited, and no earlier claimant took one.'), { wds_id: TEXT }),
  'primary.none': withParams(outcomeCode(ADDED, 'The record carries no binary-primary flag: no claimant took it, though it is in a system or evidence weighed for one names it.'), {}),
  'primary.group-claimed': withParams(refusalCode(ADDED, 'A claimant\'s pick, passed over because its group already holds the primary params.holder names: the pick itself, or another member. The group is cited.'), {
    claimant: enumParam(PRIMARY_CLAIMANTS), holder: TEXT, ccdm_id: CCDM_ID, wds_id: optional(TEXT),
  }),
  'primary.optical': withParams(refusalCode(ADDED, `The CCDM claimant's pick, refused because its nearest group member lies over ${OPTICAL_DOUBLE_MIN_SEP_PC} pc from it at Gaia-quality distances.`), { ccdm_id: CCDM_ID }),
  'system.wds': withParams(outcomeCode(ADDED, 'The record sits where its WDS system\'s component tree puts it, at params.component or, with none, at the tree\'s root; the founding rows of the pairs naming it are cited.'), {
    ...PLACE, wds_id: TEXT, component: optional(TEXT),
  }),
  'system.geometric': withParams(outcomeCode(ADDED, `The record joins its system beside the mutual nearest neighbour cited, within ${BINARY_MAX_SEP_PC} pc; no WDS tree places it.`), PLACE),
  'system.ccdm': withParams(outcomeCode(ADDED, 'The record joins its system at the root through a CCDM or curated double; no WDS tree or geometric pair places it.'), { ...PLACE, ccdm_id: CCDM_ID }),
  'system.none': withParams(outcomeCode(ADDED, 'The record is in no system, though a claimant weighed it or evidence naming it was set aside.'), {}),
  'system.wds-identity': withParams(refusalCode(ADDED, `A WDS id set aside: several ids claim the record, and this one's coordinates lie over ${WDS_IDENTITY_MAX_ARCMIN} arcminutes from it. The pairs naming it there are cited.`), { wds_id: TEXT }),
  'system.wds-ambiguous': withParams(refusalCode(ADDED, `A WDS id set aside: it is one of several within ${WDS_IDENTITY_MAX_ARCMIN} arcminutes that claim the record, so none places it. The pairs naming it there are cited.`), { wds_id: TEXT }),
  'system.wds-token-conflict': withParams(refusalCode(ADDED, 'A component token set aside: one WDS system reaches the record under this token and under the unrelated one it sits at. The pairs naming it there are cited.'), { wds_id: TEXT, component: TEXT }),
  'system.ccdm-optical': withParams(refusalCode(ADDED, `A CCDM group the record leaves: its nearest member lies over ${OPTICAL_DOUBLE_MIN_SEP_PC} pc from it at Gaia-quality distances.`), { ccdm_id: CCDM_ID }),
  'system.wds-alone': withParams(refusalCode(ADDED, 'A WDS id that places the record in no system: no other catalogue record is left in it. The pairs naming the record are cited.'), { wds_id: TEXT }),
  'system.ccdm-alone': withParams(refusalCode(ADDED, 'A CCDM or curated double that places the record in no system: the catalogue holds no other member, or the optical gate left none.'), { ccdm_id: CCDM_ID }),
  'system.geometric-lent': withParams(refusalCode(ADDED, `A mutual nearest pair within ${BINARY_MAX_SEP_PC} pc set aside because at least one of the two stands at a distance taken from another record; the other is cited.`), {}),
  'not-applicable': withParams(outcomeCode(ADDED, 'No claimant weighs the record, and no double-star evidence names it.'), {}),
});

type Branch = Parameters<typeof MULTIPLICITY_CODES.liveCode>[0];

/** The multiplicity count block: its lines folded per live code. */
export type MultiplicityCounts = StageCounts<typeof MULTIPLICITY_CODES>;

export interface MultiplicityDecisions {
  readonly claims: readonly ClaimVerdict[];
  readonly systems: readonly MembershipSystem[];
  readonly routes: ReadonlyMap<number, SystemRoute>;
  readonly refusals: readonly SystemRefusal[];
}

type LineageRecords = Sorted<{ readonly originKey: string; readonly hip: number | null; readonly gcvsName: string | null }>;

interface Place {
  readonly system: string;
  readonly position: string;
}

const ROOT = 'root';

/** Each system record's place: its system's lowest-index record, and the groups from the root down to it. README.md#multiplicity-lineage. */
function places(systems: readonly MembershipSystem[], keyOf: (record: number) => string): Map<number, Place> {
  const out = new Map<number, Place>();
  const firstKey = (node: SystemNode): string => keyOf(nodeRecords(node).reduce((a, b) => Math.min(a, b)));
  for (const { root } of systems) {
    const system = firstKey(root);
    const walk = (node: SystemNode, position: string): void => {
      if (node.kind === 'record') { out.set(node.record, { system, position }); return; }
      for (const child of node.children) {
        walk(child, child.kind === 'record' ? position : `${position} > ${child.component ?? `[${firstKey(child)}]`}`);
      }
    };
    walk(root, ROOT);
  }
  return out;
}

/** A group id as its param: absent where the evidence lists the group under none. */
const idParam = <K extends string>(name: K, { id }: RecordGroup): { readonly [P in K]?: string } =>
  (id === null ? {} : { [name]: id }) as { readonly [P in K]?: string };

/** Every record's rows: one `primary` and one `system` outcome beside what each set aside, or `not-applicable` alone. */
export function* multiplicityLineageRows(
  { claims, systems, routes, refusals }: MultiplicityDecisions, records: LineageRecords,
): Generator<LineageRow> {
  const keyOf = (i: number): string => records[i].originKey;
  const row = <B extends Branch>(i: number, branch: B, params: CodeParams<typeof MULTIPLICITY_CODES, B>, evidence: readonly string[] = []): LineageRow =>
    stageRow(MULTIPLICITY_CODES, keyOf(i), branch, params, evidence);
  const required = <T>(value: T | null, i: number, what: string): T => {
    if (value === null) throw new Error(`multiplicity lineage: ${keyOf(i)} has no ${what}`);
    return value;
  };
  /** The members, and the cross-reference row of each where the group is CCDM's own. */
  const ccdmEvidence = ({ id, members }: RecordGroup): string[] => [
    ...members.map(keyOf),
    ...(id === null ? [] : members.map((i) => rowKeyText(HIP_CCDM_ROW_KEY, required(records[i].hip, i, 'HIP, though a CCDM group lists it')))),
  ];

  /** A claimant's group as its rows name it: the id under its own namespace, and the members cited. */
  const listed = (claimant: PrimaryClaimantName, group: RecordGroup): { ids: { ccdm_id?: string; wds_id?: string }; evidence: string[] } => {
    switch (claimant) {
      case 'ccdm': return { ids: idParam('ccdm_id', group), evidence: ccdmEvidence(group) };
      case 'renderable-companion': return { ids: idParam('wds_id', group), evidence: group.members.map(keyOf) };
      case 'geometric':
      case 'pair-variable': return { ids: {}, evidence: group.members.map(keyOf) };
    }
  };

  const claimRow = (v: ClaimVerdict): LineageRow => {
    const { record, group } = v;
    const { ids, evidence } = listed(v.claimant, group);
    switch (v.kind) {
      case 'group-claimed':
        return row(record, 'primary.group-claimed', { claimant: v.claimant, holder: keyOf(v.holder), ...ids }, evidence);
      case 'optical':
        return row(record, 'primary.optical', idParam('ccdm_id', group), evidence);
      case 'claimed':
        switch (v.claimant) {
          case 'geometric': return row(record, 'primary.geometric', {}, evidence);
          case 'ccdm': return row(record, 'primary.ccdm', idParam('ccdm_id', group), evidence);
          case 'pair-variable': return row(record, 'primary.pair-variable', { gcvs: required(records[record].gcvsName, record, 'GCVS name') });
          case 'renderable-companion':
            return row(record, 'primary.renderable-companion', { wds_id: required(group.id, record, 'WDS id on its drawn group') }, evidence);
        }
    }
  };
  const placeOf = places(systems, keyOf);
  const routeRow = (i: number, route: SystemRoute): LineageRow => {
    const place = placeOf.get(i);
    if (place === undefined) throw new Error(`multiplicity lineage: ${keyOf(i)} has a route into no system`);
    switch (route.kind) {
      case 'wds':
        return row(i, 'system.wds', {
          ...place, wds_id: route.wdsId, ...(route.component === null ? {} : { component: route.component }),
        }, route.pairs);
      case 'geometric': return row(i, 'system.geometric', place, [keyOf(route.partner)]);
      case 'ccdm': return row(i, 'system.ccdm', { ...place, ...idParam('ccdm_id', route.group) }, ccdmEvidence(route.group));
    }
  };
  const refusalRow = (r: SystemRefusal): LineageRow => {
    switch (r.kind) {
      case 'wds-identity': return row(r.record, 'system.wds-identity', { wds_id: r.wdsId }, r.pairs);
      case 'wds-ambiguous': return row(r.record, 'system.wds-ambiguous', { wds_id: r.wdsId }, r.pairs);
      case 'wds-token-conflict': return row(r.record, 'system.wds-token-conflict', { wds_id: r.wdsId, component: r.component }, r.pairs);
      case 'ccdm-optical': return row(r.record, 'system.ccdm-optical', idParam('ccdm_id', r.group), ccdmEvidence(r.group));
      case 'wds-alone': return row(r.record, 'system.wds-alone', { wds_id: r.wdsId }, r.pairs);
      case 'ccdm-alone': return row(r.record, 'system.ccdm-alone', idParam('ccdm_id', r.group), ccdmEvidence(r.group));
      case 'geometric-lent': return row(r.record, 'system.geometric-lent', {}, [keyOf(r.partner)]);
    }
  };

  const weighed = new Set([...claims, ...refusals].map((d) => d.record));
  const primaries = new Set(claims.filter((v) => v.kind === 'claimed').map((v) => v.record));
  for (const v of claims) yield claimRow(v);
  for (const r of refusals) yield refusalRow(r);
  for (let i = 0; i < records.length; i++) {
    const route = routes.get(i);
    if (placeOf.has(i) && route === undefined) throw new Error(`multiplicity lineage: ${keyOf(i)} is in a system by no route`);
    if (route === undefined && !weighed.has(i)) {
      yield row(i, 'not-applicable', {});
      continue;
    }
    if (!primaries.has(i)) yield row(i, 'primary.none', {});
    yield route === undefined ? row(i, 'system.none', {}) : routeRow(i, route);
  }
}

/** Lines, never rows: the stage covers every record, so its rows are not held as objects. */
export function multiplicityLineageLines(decisions: MultiplicityDecisions, records: LineageRecords): LineageLine[] {
  return stageLines(MULTIPLICITY_CODES, multiplicityLineageRows(decisions, records));
}
