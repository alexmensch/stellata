// SystemMembershipProvider over binaries.bin — the relation-graph walk
// in ../format/star-companion-format.ts wrapped in the kind-generic
// membership contract. See ../system-membership/README.md.

import type { Target } from '../camera/focus/focus-target';
import {
  collapsedClusterIndices,
  systemMemberIndices,
} from '../format/star-companion-format';
import {
  MIN_CLUSTER_MEMBERS,
  type SystemMember,
  type SystemMembershipProvider,
} from '../system-membership/system-membership';
import type { Late } from '../util/late/late';
import type { BinariesData } from './binaries-loader';
import { recordHasLight } from '../../catalog-format/record/catalog-pure';
import type { Catalog } from '../loaders/catalog-loader';

export interface BinarySystemMembershipDeps {
  binaries: Late<BinariesData>;
  /** Live per-star composite-suppress verdict — the orbit walk's own
   *  sub-pixel LOD (BinariesAttachment.isCompositeSuppressed). */
  isCollapsed: (starIdx: number) => boolean;
  /** A no-light star renders nothing, so it collapses with nothing. */
  catalog: Pick<Catalog, 'flags'>;
}

// Star names resolve in the consumer (resolveStarName needs the name
// context this provider deliberately doesn't hold).
function starMember(idx: number): SystemMember {
  return { target: { kind: 'star', idx }, name: null };
}

export function createBinarySystemMembership(
  deps: BinarySystemMembershipDeps,
): SystemMembershipProvider {
  return {
    membersOf(target: Target): SystemMember[] {
      if (target.kind !== 'star') return [];
      const binaries = deps.binaries.state();
      if (binaries.status !== 'ready') return [];
      return systemMemberIndices(binaries.value, target.idx).map(starMember);
    },
    collapsedClusterOf(target: Target): SystemMember[] {
      if (target.kind !== 'star') return [];
      const binaries = deps.binaries.state();
      if (binaries.status !== 'ready') return [];
      const cluster = collapsedClusterIndices(
        binaries.value,
        target.idx,
        (i) => recordHasLight(deps.catalog.flags[i]) && deps.isCollapsed(i),
      );
      // A singleton is "nothing collapsed here" (covers both a star in
      // no relation and a visibly separated member like Proxima).
      return cluster.length < MIN_CLUSTER_MEMBERS ? [] : cluster.map(starMember);
    },
  };
}
