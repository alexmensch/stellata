// The only writes to a Stage 2 draft's star — Gaia source, HIP and the HD riding it — each admitted by the star-to-letter assignment. See README.md#one-star-value.

import { canonicalCompLetter } from '../component-tokens-pure';
import { splitComponents } from '../../wds/wds-pure';
import { OWN, inheritedFrom, type GaiaVia, type IdOrigin, type InheritanceKind } from '../multiples-record-pure';
import type { OwnerRank, StarAssignment } from './assignment/star-assignment-pure';
import {
  inheritAs, type Bound, type Draft, type GaiaBinding, type RefusalSite, type StarRefusal,
} from './components-pure';

type StarFields = { gaia: GaiaBinding | null; hip: Bound<number> | null; hd: number | null };

const write = (c: Draft): StarFields => c as unknown as StarFields;

/** What a route found for a component; a null field binds nothing. */
export type FoundStar = FoundSource & {
  readonly hip: number | null;
  /** ORB6's HD for the HIP, which rides with it. */
  readonly hd?: number | null;
};

/** A source and the tier that found it, or a bare HIP's route. */
type FoundSource = { readonly gaia: string; readonly via: GaiaVia } | { readonly gaia: null; readonly route: StarRoute };

/** What a route holds after looking a source up: found under its tier, or a bare HIP it proposes itself. */
export const foundSource = (gaia: string | null, via: GaiaVia): FoundSource => (gaia === null ? { gaia, route: via } : { gaia, via });

/** The route or propagation that proposed a star, for a refusal's lineage row. */
export type StarRoute = GaiaVia | InheritanceKind | 'hip_of_source' | 'audit';

/** The tier a star the assignment itself supplies is bound under. */
export const viaOfRank = (rank: OwnerRank): GaiaVia => (rank === 'simbad' ? 'simbad_xid' : 'position_reassigned');

export type RefusalSink = (site: RefusalSite, refusal: Omit<StarRefusal, keyof RefusalSite | 'gate'>) => void;

/** README.md#one-star-value */
export interface StarBinder {
  bind(c: Draft, found: FoundStar, site: RefusalSite): boolean;
  inherit(dst: Draft, src: { readonly gaia: GaiaBinding | null; readonly hip: Bound<number> | null }, origin: IdOrigin, site: RefusalSite): boolean;
  rebind(c: Draft, gaia: string, via: GaiaVia, site: RefusalSite): boolean;
  attachHip(c: Draft, hip: number, site: RefusalSite): boolean;
  /** A copy whose named donor holds another source is no copy: the component's own. */
  ownCopiedSource(c: Draft): void;
}

export function dropHip(c: Draft): void {
  write(c).hip = null;
  write(c).hd = null;
}

/** The source alone: a HIP of another star stays. */
export function dropSource(c: Draft): void {
  write(c).gaia = null;
}

/** A secondary as written can be WDS's truncated form (`Aa1,2`): admitted as its full letter. */
function letterOf(c: Draft, site: RefusalSite): string {
  if (c.isPrimary) return c.component;
  const tokens = splitComponents(site.pair.components);
  return tokens === null ? c.component : canonicalCompLetter(tokens[0], c.component);
}

export function starBinder(assignment: StarAssignment, refuse: RefusalSink): StarBinder {
  /** How the parts of a proposed star bind, or null when the assignment refuses it; each refusal is recorded. A source the component already holds decides whether a HIP is its star's. */
  const admit = (
    c: Draft, gaia: string | null, hip: number | null, site: RefusalSite, route: StarRoute,
  ): { origin: IdOrigin; hip: number | null } | null => {
    const verdict = assignment.admit(c.wdsId, letterOf(c, site), { gaia: gaia ?? c.gaia?.value ?? null, hip });
    switch (verdict.kind) {
      case 'own': return { origin: OWN, hip };
      case 'blend_copy': return { origin: inheritedFrom(verdict.from, 'blend'), hip };
      case 'own_source_only':
        refuse(site, { gaia: null, hip, owner: verdict.owner, route });
        return gaia === null ? null : { origin: OWN, hip: null };
      case 'refused':
        refuse(site, { gaia, hip, owner: verdict.owner, route });
        return null;
    }
  };

  /** A HIP held before its source came is re-read beside it: one star, one origin, or not this star's. */
  const settleHeldHip = (c: Draft, gaia: string, hip: number, site: RefusalSite, route: StarRoute): void => {
    const admitted = admit(c, gaia, hip, site, route);
    if (admitted === null) return;
    if (admitted.hip === null) dropHip(c);
    else write(c).hip = { value: hip, origin: admitted.origin };
  };

  return {
    bind(c, found, site) {
      const route = found.gaia === null ? found.route : found.via;
      const source = c.gaia === null && found.gaia !== null ? found : null;
      const gaia = source?.gaia ?? null;
      const hip = c.hip === null ? found.hip : null;
      if (gaia === null && hip === null) return false;
      const admitted = admit(c, gaia, hip, site, route);
      if (admitted === null) return false;
      const { origin } = admitted;
      if (source !== null) write(c).gaia = { value: source.gaia, origin, via: source.via };
      if (admitted.hip !== null) {
        write(c).hip = { value: admitted.hip, origin };
        write(c).hd = found.hd ?? null;
      } else if (gaia !== null && c.hip !== null) {
        settleHeldHip(c, gaia, c.hip.value, site, route);
      }
      return true;
    },
    inherit(dst, src, origin, site) {
      const gaia = dst.gaia === null ? src.gaia : null;
      const hip = dst.hip === null ? src.hip : null;
      if (gaia === null && hip === null) return false;
      const route: StarRoute = origin.kind === 'inherited' ? origin.how : 'audit';
      const admitted = admit(dst, gaia?.value ?? null, hip?.value ?? null, site, route);
      if (admitted === null) return false;
      if (gaia !== null) write(dst).gaia = inheritAs(gaia, origin);
      if (hip !== null && admitted.hip !== null) write(dst).hip = inheritAs(hip, dst.gaia?.origin.kind === 'own' ? OWN : origin);
      return true;
    },
    attachHip(c, hip, site) {
      if (c.hip !== null || c.gaia === null) return false;
      if (admit(c, null, hip, site, 'hip_of_source') === null) return false;
      write(c).hip = { value: hip, origin: c.gaia.origin };
      return true;
    },
    ownCopiedSource(c) {
      if (c.gaia !== null) write(c).gaia = inheritAs(c.gaia, OWN);
    },
    rebind(c, gaia, via, site) {
      const admitted = admit(c, gaia, null, site, 'audit');
      if (admitted === null) return false;
      write(c).gaia = { value: gaia, via, origin: admitted.origin };
      if (c.hip !== null) settleHeldHip(c, gaia, c.hip.value, site, 'audit');
      return true;
    },
  };
}
