// The catalogue's system membership: WDS trees, CCDM groups and geometric pairs unioned into one tree per
// physical system, plus each record's companions with no record. See README.md.

import type { UnitVector } from '../../../src/astro-core/equatorial-basis';
import { ascending } from '../../../src/astro-core/order-pure';
import {
  FLAG_BINARY_COMPANION_ONLY, MULTIPLICITY_UNRESOLVED,
} from '../../../src/catalog-format/record/catalog-pure';
import {
  EVIDENCE_SOURCES, NO_RECORD_COMPANIONS, nodeRecords,
  type EvidenceSource, type MembershipSystem, type NoRecordCompanion, type SystemMembership, type SystemNode,
} from '../../../src/catalog-format/system-membership/system-membership-format';
import { isOpticalDoubleMember, type OpticalDoubleStar, type RecordGroup } from '../multiplicity/binary-flags-pure';
import type { CoherenceVerdict } from '../multiplicity/system-coherence';
import type { DoublesEvidence } from '../multiplicity/visual-doubles';
import { group, normalized, wdsTrees, type WdsPairEnds, type WdsPlacement, type WdsRefusal, type WdsTree } from './wds-trees-pure';
import type { Sorted, Unsorted } from '../record/record-phase';

export interface MembershipRecord extends OpticalDoubleStar {
  readonly flags: number;
}

export interface SystemMembershipInputs {
  readonly records: Sorted<MembershipRecord>;
  readonly multiplicityStatus: Uint8Array;
  readonly wdsPairs: readonly WdsPairEnds[];
  readonly doubles: DoublesEvidence;
  /** The geometric pass's mutual pairs. */
  readonly geometricPairs: readonly (readonly [number, number])[];
  /** Records whose distance is not their own measurement (README.md#geometric-pairs). */
  readonly lentDistance: ReadonlySet<number>;
}

/** The evidence that put a record at its place in its system's tree: a WDS tree's first, then a geometric pair's, then a CCDM group's. */
export type SystemRoute =
  | { readonly kind: 'wds'; readonly wdsId: string } & WdsPlacement
  | { readonly kind: 'geometric'; readonly partner: number }
  | { readonly kind: 'ccdm'; readonly group: RecordGroup };

/** Evidence naming a record that a gate set aside. */
export type SystemRefusal =
  | WdsRefusal
  /** `ccdm-alone`: the group's only catalogue record, or the only one its optical gate left. */
  | { readonly kind: 'ccdm-optical' | 'ccdm-alone'; readonly record: number; readonly group: RecordGroup }
  | { readonly kind: 'geometric-lent'; readonly record: number; readonly partner: number };

export type SystemMembershipCounts = {
  systems: number;
  /** Systems each source joined at least two records of. */
  systemsWithWds: number;
  systemsWithCcdm: number;
  systemsWithGeometric: number;
  /** Geometric mutual pairs with a lent-distance member that no other evidence puts in one system. */
  systemGeometricLentDropped: number;
  companionEclipsingPartner: number;
  companionSimbadMultiple: number;
  companionCcdm: number;
};

/** The records coherence moved onto their system's distance or promotion re-curated (`recurated`) onto their anchor's; the set survives the sort. */
export function movedRecords<S>(stars: Unsorted<S>, verdicts: readonly CoherenceVerdict[], recurated: Iterable<S>): Set<S> {
  const moved = new Set<S>(recurated);
  for (const v of verdicts) if (v.kind === 'moved') moved.add(stars[v.idx]);
  return moved;
}

/** A record whose distance came from another record: a minted companion, a lent sibling parallax, or a record moved onto its system's. */
export function lentDistanceRecords<S extends { readonly flags: number; readonly distVia: MembershipRecord['distVia'] }>(
  records: Sorted<S>,
  moved: ReadonlySet<S>,
): Set<number> {
  const lent = new Set<number>();
  records.forEach((s, i) => {
    if ((s.flags & FLAG_BINARY_COMPANION_ONLY) !== 0 || s.distVia === 'pair_member_parallax' || moved.has(s)) lent.add(i);
  });
  return lent;
}

class Components {
  private readonly parent = new Map<number, number>();

  find(x: number): number {
    let root = x;
    while (this.parent.has(root) && this.parent.get(root) !== root) root = this.parent.get(root)!;
    this.parent.set(x, root);
    return root;
  }

  link(records: readonly number[]): void {
    for (const r of records.slice(1)) {
      const a = this.find(records[0]);
      const b = this.find(r);
      if (a !== b) this.parent.set(Math.max(a, b), Math.min(a, b));
    }
  }
}

function nestWithPartner(node: SystemNode, record: number, partner: number): SystemNode {
  if (node.kind === 'record') {
    return node.record === record ? group(null, [node, { kind: 'record', record: partner }]) : node;
  }
  return group(node.component, node.children.map((c) => nestWithPartner(c, record, partner)));
}

interface ComponentEvidence {
  trees: WdsTree[];
  ccdm: RecordGroup[];
  geometric: (readonly [number, number])[];
}

/** The component's system, each of its records' routes filed in `routes`. */
function systemOf(e: ComponentEvidence, routes: Map<number, SystemRoute>): MembershipSystem {
  const unlabelledTree = e.trees.length === 1 && e.trees[0].root.component === null;
  let base: SystemNode[] = unlabelledTree ? [...e.trees[0].root.children] : e.trees.map((t) => t.root);
  for (const { wdsId, placements } of e.trees) for (const [r, at] of placements) routes.set(r, { kind: 'wds', wdsId, ...at });
  const extras: SystemNode[] = [];
  for (const [a, b] of e.geometric) {
    const [hasA, hasB] = [routes.has(a), routes.has(b)];
    if (hasA && hasB) continue;
    if (!hasA && !hasB) {
      extras.push(group(null, [{ kind: 'record', record: a }, { kind: 'record', record: b }]));
    } else {
      const [inside, outside] = hasA ? [a, b] : [b, a];
      base = base.map((n) => nestWithPartner(n, inside, outside));
    }
    if (!hasA) routes.set(a, { kind: 'geometric', partner: b });
    if (!hasB) routes.set(b, { kind: 'geometric', partner: a });
  }
  const listed = e.ccdm.flatMap((group) => group.members.map((record) => ({ record, group })));
  for (const { record, group } of listed.sort((a, b) => ascending(a.record, b.record))) {
    if (!routes.has(record)) { extras.push({ kind: 'record', record }); routes.set(record, { kind: 'ccdm', group }); }
  }
  const root = normalized(group(null, [...base, ...extras]));
  if (root?.kind !== 'group') throw new Error(`system membership: a component of ${e.trees.length} WDS trees, ${e.ccdm.length} CCDM groups and ${e.geometric.length} geometric pairs formed no group`);
  const has: Record<EvidenceSource, boolean> = { wds: e.trees.length > 0, ccdm: e.ccdm.length > 0, geometric: e.geometric.length > 0 };
  return { sources: EVIDENCE_SOURCES.filter((s) => has[s]), root };
}

function companionsOf(inputs: SystemMembershipInputs, ccdmSingles: ReadonlySet<number>): Map<number, NoRecordCompanion[]> {
  const out = new Map<number, NoRecordCompanion[]>();
  inputs.records.forEach((s, i) => {
    const has: Record<NoRecordCompanion, boolean> = {
      'eclipsing-partner': s.pairComponent,
      'simbad-multiple': inputs.multiplicityStatus[i] === MULTIPLICITY_UNRESOLVED,
      'ccdm-companion': ccdmSingles.has(i),
    };
    const kinds = NO_RECORD_COMPANIONS.filter((k) => has[k]);
    if (kinds.length > 0) out.set(i, kinds);
  });
  return out;
}

export function buildSystemMembership(inputs: SystemMembershipInputs): {
  membership: SystemMembership;
  /** Every system record's, and no other's. */
  routes: ReadonlyMap<number, SystemRoute>;
  refusals: readonly SystemRefusal[];
  counts: SystemMembershipCounts;
} {
  const direction = (i: number): UnitVector => {
    const s = inputs.records[i];
    const d = Math.hypot(s.x, s.y, s.z);
    return { x: s.x / d, y: s.y / d, z: s.z / d };
  };
  const wds = wdsTrees(inputs.wdsPairs, direction);

  const refusals: SystemRefusal[] = [...wds.refusals];
  const ccdmGroups: RecordGroup[] = [];
  const ccdmSingles = new Set<number>();
  for (const group of inputs.doubles.groups) {
    const { members } = group;
    if (members.length === 1) ccdmSingles.add(members[0]);
    const optical = new Set(members.filter((m) => isOpticalDoubleMember(m, members, inputs.records, inputs.doubles.optical)));
    for (const record of optical) refusals.push({ kind: 'ccdm-optical', record, group });
    const kept = members.filter((m) => !optical.has(m));
    if (kept.length >= 2) ccdmGroups.push({ id: group.id, members: kept });
    else for (const record of kept) refusals.push({ kind: 'ccdm-alone', record, group });
  }

  const geometric = inputs.geometricPairs
    .map(([a, b]) => [Math.min(a, b), Math.max(a, b)] as const)
    .sort((p, q) => ascending(p[0], q[0]) || ascending(p[1], q[1]));
  const lent = ([a, b]: readonly [number, number]) => inputs.lentDistance.has(a) || inputs.lentDistance.has(b);
  const qualified = geometric.filter((p) => !lent(p));
  for (const [a, b] of geometric.filter(lent)) {
    refusals.push({ kind: 'geometric-lent', record: a, partner: b }, { kind: 'geometric-lent', record: b, partner: a });
  }

  const components = new Components();
  for (const t of wds.trees) components.link(nodeRecords(t.root));
  for (const g of ccdmGroups) components.link(g.members);
  for (const p of qualified) components.link(p);

  const evidence = new Map<number, ComponentEvidence>();
  const at = (r: number): ComponentEvidence => {
    const key = components.find(r);
    let e = evidence.get(key);
    if (!e) evidence.set(key, (e = { trees: [], ccdm: [], geometric: [] }));
    return e;
  };
  for (const t of wds.trees) at(nodeRecords(t.root)[0]).trees.push(t);
  for (const g of ccdmGroups) at(g.members[0]).ccdm.push(g);
  for (const p of qualified) at(p[0]).geometric.push(p);

  const routes = new Map<number, SystemRoute>();
  const systems = [...evidence.entries()].sort((a, b) => ascending(a[0], b[0])).map(([, e]) => systemOf(e, routes));
  const companions = companionsOf(inputs, ccdmSingles);
  const withSource = (s: EvidenceSource) => systems.filter((sys) => sys.sources.includes(s)).length;
  const kindCount = (k: NoRecordCompanion) => [...companions.values()].filter((ks) => ks.includes(k)).length;
  return {
    membership: { systems, companions },
    routes,
    refusals,
    counts: {
      systems: systems.length,
      systemsWithWds: withSource('wds'),
      systemsWithCcdm: withSource('ccdm'),
      systemsWithGeometric: withSource('geometric'),
      systemGeometricLentDropped: geometric.filter((p) => lent(p) && components.find(p[0]) !== components.find(p[1])).length,
      companionEclipsingPartner: kindCount('eclipsing-partner'),
      companionSimbadMultiple: kindCount('simbad-multiple'),
      companionCcdm: kindCount('ccdm-companion'),
    },
  };
}
