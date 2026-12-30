// The system index promotion walks: pair cursors per system, and the records the catalogue already holds. See README.md#the-system-index.

import { canonicalCompLetter, componentKey, isMoreCanonicalAnchor, parentComponentToken, wdsRootOf, type ComponentKey } from '../../../binaries/component-tokens-pure';
import type { NamedStar } from '../../parse/stars-parse';
import type { MultiplesTsvRow } from '../multiples-row';
import { measuredPlace, type FrameStar, type ProjectionAnchor } from '../placement/placement';
import { HeldRecords, type OwnRecord } from './held-records-pure';
import { systemLookup, systemRows, type SystemOf, type SystemRow } from './system-members-pure';

export interface PairCursor {
  primary: MultiplesTsvRow | null;
  secondaries: MultiplesTsvRow[];
}

/** The WDS root's canonical primary, among those a record already holds. */
export interface SystemAnchor {
  star: NamedStar;
  primaryRow: MultiplesTsvRow;
  catalogIdx: number;
}

/** The pairs in file order, but each after every pair whose secondary its primary stands on: README.md#the-system-index. */
function primariesFirst(groups: ReadonlyMap<string, PairCursor>): Map<string, PairCursor> {
  const naming = new Map<ComponentKey, string[]>();
  for (const [systemId, { primary, secondaries }] of groups) {
    const root = wdsRootOf(systemId);
    if (root === null || primary === null) continue;
    for (const { comp } of secondaries) {
      const key = componentKey(root, canonicalCompLetter(primary.comp, comp));
      naming.set(key, [...(naming.get(key) ?? []), systemId]);
    }
  }
  const ordered = new Map<string, PairCursor>();
  const seen = new Set<string>();
  const visit = (systemId: string, cursor: PairCursor): void => {
    if (seen.has(systemId)) return;
    seen.add(systemId);
    const root = wdsRootOf(systemId);
    if (root !== null && cursor.primary !== null) {
      for (const comp of [parentComponentToken(cursor.primary.comp), cursor.primary.comp]) {
        for (const id of comp === null ? [] : naming.get(componentKey(root, comp)) ?? []) visit(id, groups.get(id)!);
      }
    }
    ordered.set(systemId, cursor);
  };
  for (const [systemId, cursor] of groups) visit(systemId, cursor);
  return ordered;
}

/** README.md#the-system-index. */
export class SystemIndex {
  readonly groups: ReadonlyMap<string, PairCursor>;
  readonly members: readonly SystemRow[];
  /** README.md#system-members. */
  readonly systemOf: SystemOf;
  private readonly held: HeldRecords;
  private readonly rootAnchors = new Map<string, SystemAnchor>();
  private readonly measuredFrames = new Map<number, FrameStar>();
  private readonly componentPlaces = new Map<ComponentKey, ProjectionAnchor>();
  private readonly singleLettersByRoot = new Map<string, Set<string>>();

  constructor(rows: readonly MultiplesTsvRow[], stars: readonly NamedStar[]) {
    this.held = new HeldRecords(stars);
    this.members = systemRows(rows);
    this.systemOf = systemLookup(this.members);
    const groups = new Map<string, PairCursor>();
    for (const r of rows) {
      let cursor = groups.get(r.systemId);
      if (!cursor) {
        cursor = { primary: null, secondaries: [] };
        groups.set(r.systemId, cursor);
      }
      if (r.orbitRole === 'primary') cursor.primary = r;
      else cursor.secondaries.push(r);
    }
    this.groups = primariesFirst(groups);
    for (const row of rows) {
      const root = wdsRootOf(row.systemId);
      if (root === null) continue;
      const measured = measuredPlace(row);
      const own = this.findOwn(row);
      const component = componentKey(root, row.comp);
      if (own !== null) this.componentPlaces.set(component, stars[own.idx]);
      else if (measured !== null && !this.componentPlaces.has(component)) this.componentPlaces.set(component, measured);
      const at = row.anchorOffset.kind === 'unreached' ? null : measured;
      if (at === null) continue;
      const system = this.systemOf(row.systemId);
      const incumbent = this.measuredFrames.get(system);
      if (!incumbent || isMoreCanonicalAnchor(row.comp, incumbent.row.comp)) this.measuredFrames.set(system, { row, at });
    }
    for (const [sysId, cursor] of groups) {
      const root = wdsRootOf(sysId);
      if (root === null) continue;
      let letters = this.singleLettersByRoot.get(root);
      if (!letters) this.singleLettersByRoot.set(root, (letters = new Set()));
      if (cursor.primary !== null && cursor.primary.comp.length === 1) letters.add(cursor.primary.comp);
      for (const sec of cursor.secondaries) if (sec.comp.length === 1) letters.add(sec.comp);
    }
    for (const cursor of groups.values()) {
      if (cursor.primary === null) continue;
      const root = wdsRootOf(cursor.primary.systemId);
      if (root === null) continue;
      const idx = this.findExistingPrimary(cursor.primary);
      if (idx === null) continue;
      const incumbent = this.rootAnchors.get(root);
      if (!incumbent || isMoreCanonicalAnchor(cursor.primary.comp, incumbent.primaryRow.comp)) {
        this.rootAnchors.set(root, { star: stars[idx], primaryRow: cursor.primary, catalogIdx: idx });
      }
    }
  }

  existingOnGaia(sourceId: string): number | undefined {
    return this.held.onGaia(sourceId);
  }

  existingOnHip(hip: number): number | undefined {
    return this.held.onHip(hip);
  }

  findOwn(row: MultiplesTsvRow): OwnRecord | null {
    return this.held.ownOf(row);
  }

  findExistingPrimary(row: MultiplesTsvRow): number | null {
    return this.held.named(row);
  }

  private rootAnchorOf({ systemId }: Pick<MultiplesTsvRow, 'systemId'>): SystemAnchor | undefined {
    const root = wdsRootOf(systemId);
    return root === null ? undefined : this.rootAnchors.get(root);
  }

  /** Whether the row's WDS root has an anchor, of the row's system or not. */
  rootIsAnchored(row: Pick<MultiplesTsvRow, 'systemId'>): boolean {
    return this.rootAnchorOf(row) !== undefined;
  }

  /** The WDS root's anchor, for a row of its system: ../placement/README.md#outside-the-anchors-system. */
  anchorOf(row: Pick<MultiplesTsvRow, 'systemId'>): SystemAnchor | undefined {
    const anchor = this.rootAnchorOf(row);
    return anchor !== undefined && this.systemOf(anchor.primaryRow.systemId) === this.systemOf(row.systemId) ? anchor : undefined;
  }

  /** Where a component was measured, by any row of the root naming it: its held record, else its own place. */
  componentPlace(root: string | null, comp: string | null): ProjectionAnchor | null {
    return root === null || comp === null ? null : this.componentPlaces.get(componentKey(root, comp)) ?? null;
  }

  /** The star a row's Stage 6 offset is re-based onto: the root's anchor record, else its own system's most canonical measured row. */
  frameStar(row: Pick<MultiplesTsvRow, 'systemId'>): FrameStar | null {
    const anchor = this.anchorOf(row);
    if (anchor !== undefined) return { row: anchor.primaryRow, at: anchor.star };
    return this.measuredFrames.get(this.systemOf(row.systemId)) ?? null;
  }

  isUnresolvedCompound(comp: string, root: string): boolean {
    if (comp.length < 2) return false;
    const singleLetters = this.singleLettersByRoot.get(root);
    if (!singleLetters) return false;
    for (let i = 0; i < comp.length; i++) {
      if (!singleLetters.has(comp[i])) return false;
    }
    return true;
  }
}
