// The sibling-identity guards: a HIP another, hierarchy-disjoint letter of the system binds, or whose star it holds, is not ours. See README.md.

import { componentKey, compoundContains, relatedHier, tokenLetters, type ComponentKey } from '../component-tokens-pure';
import { sourceForHip, type IdentifierIndices } from '../load/indices-pure';
import type { SimbadWdsXid } from '../load/simbad-pure';
import { groupBy } from '../../util/map-buckets-pure';
import { splitComponents, type Orb6Entry } from '../../wds/wds-pure';
import {
  componentSourceHoldings, componentSourceLetters, componentsOf, dropHip, own, sourceLetters, working,
  type DecomposedPair, type HipRefusal, type ResolvedComponent, type SourceHolding, type SourceLetters,
} from './components-pure';

/** wds_id → HIP → the letter tokens bound to it. */
export type HipClaims = Map<string, Map<number, Set<string>>>;

/** Equal, hierarchy-related or compound-contained: tokens that may share one identity. */
export function tokensShareIdentity(a: string, b: string): boolean {
  return relatedHier(a, b) || compoundContains(a, b);
}

/** A token with no capital (WDS's prefix-truncated digit form) carries no lineage and claims nothing. */
export function claimHip(claims: HipClaims, wdsId: string, hip: number, token: string): void {
  if (tokenLetters(token).size === 0) return;
  let byHip = claims.get(wdsId);
  if (!byHip) claims.set(wdsId, (byHip = new Map()));
  let tokens = byHip.get(hip);
  if (!tokens) byHip.set(hip, (tokens = new Set()));
  tokens.add(token);
}

export function buildSystemHipClaims(components: readonly ResolvedComponent[]): HipClaims {
  const claims: HipClaims = new Map();
  for (const c of components) if (c.hip !== null) claimHip(claims, c.wdsId, c.hip.value, c.component);
  return claims;
}

export function hipClaimedByDisjointLetter(
  claims: HipClaims, wdsId: string, hip: number, token: string, partnerToken: string | null,
): boolean {
  const claimants = claims.get(wdsId)?.get(hip);
  if (!claimants || claimants.size === 0) return false;
  for (const tok of claimants) {
    if (tokensShareIdentity(tok, token)) return false;
    if (partnerToken !== null && tokensShareIdentity(tok, partnerToken)) return false;
  }
  return true;
}

/** The letter tokens SIMBAD's WDS cross-IDs give each source. */
export type SimbadSourceLetters = SourceLetters;

function simbadSourceHoldings(xids: Iterable<SimbadWdsXid>): readonly SourceHolding[] {
  return [...xids].flatMap((x) => (
    x.gaiaSourceId === null ? [] : [{ wdsId: x.wdsId, source: x.gaiaSourceId, token: x.component }]
  ));
}

export function simbadSourceLetters(xids: ReadonlyMap<ComponentKey, SimbadWdsXid>): SimbadSourceLetters {
  return sourceLetters(simbadSourceHoldings(xids.values()));
}

/** SIMBAD gives the source only to letters hierarchy-disjoint from `token`; a token with no capital is never refused. */
export function sourceClaimedByDisjointLetter(
  letters: SimbadSourceLetters, wdsId: string, source: string, token: string,
): boolean {
  if (tokenLetters(token).size === 0) return false;
  const claimants = letters.get(wdsId)?.get(source) ?? [];
  return claimants.length > 0 && !claimants.some((t) => tokensShareIdentity(t, token));
}

interface HipAttestation {
  readonly wdsId: string;
  readonly token: string;
  readonly hip: number;
}

function hipAttestations(
  xids: ReadonlyMap<ComponentKey, SimbadWdsXid>, orb6: readonly Orb6Entry[],
): ReadonlyMap<string, readonly HipAttestation[]> {
  const simbad: HipAttestation[] = [];
  for (const x of xids.values()) if (x.hip !== null) simbad.push({ wdsId: x.wdsId, token: x.component, hip: x.hip });
  const simbadBySystem = groupBy(simbad, (a) => a.wdsId);
  const witnesses = simbad.filter((a) => !simbadBySystem.get(a.wdsId)!.some(
    (b) => b.hip === a.hip && !tokensShareIdentity(a.token, b.token),
  ));
  const simbadWitnessBySystem = groupBy(witnesses, (a) => a.wdsId);
  const all = [...witnesses];
  for (const e of orb6) {
    if (e.hip === null) continue;
    const tokens = splitComponents(e.components);
    if (tokens === null) continue;
    const orb6Attestation = { wdsId: e.wdsId, token: tokens[0], hip: e.hip };
    const simbadPlacesElsewhere = (simbadWitnessBySystem.get(e.wdsId) ?? []).some(
      (s) => s.hip === e.hip && !tokensShareIdentity(s.token, orb6Attestation.token),
    );
    if (!simbadPlacesElsewhere) all.push(orb6Attestation);
  }
  return groupBy(all, (a) => a.wdsId);
}

/** README.md#a-hip-follows-its-star: a letter a pair row names holds what its rows bind; any other, what SIMBAD gives it. */
function sourceHolders(
  pairs: readonly DecomposedPair[], xids: ReadonlyMap<ComponentKey, SimbadWdsXid>,
): SourceLetters {
  const named = new Set(componentsOf(pairs).map((c) => componentKey(c.wdsId, c.component)));
  const unnamed = [...xids].flatMap(([k, x]) => (named.has(k) ? [] : [x]));
  return sourceLetters([...componentSourceHoldings(pairs), ...simbadSourceHoldings(unnamed)]);
}

/** Runs after the audit's enforcement: README.md#a-hip-follows-its-star */
export function refuseHipsOfDisjointStars(
  pairs: readonly DecomposedPair[], indices: Pick<IdentifierIndices, 'hipToGaia' | 'hipToManifestGaia'>,
  xids: ReadonlyMap<ComponentKey, SimbadWdsXid>, orb6: readonly Orb6Entry[],
): { pairs: readonly DecomposedPair[]; refused: readonly HipRefusal[] } {
  const holders = sourceHolders(pairs, xids);
  const attested = hipAttestations(xids, orb6);
  const w = working(pairs);
  const refused: HipRefusal[] = [];
  for (const p of w.pairs) {
    for (const c of [p.primary, p.secondary]) {
      if (c.hip === null || c.gaia === null) continue;
      const hip = c.hip.value;
      const source = sourceForHip(hip, indices);
      if (source === null || source === c.gaia.value) continue;
      const holderTokens = holders.get(c.wdsId)?.get(source) ?? [];
      if (!holderTokens.some((t) => !tokensShareIdentity(t, c.component))) continue;
      if ((attested.get(c.wdsId) ?? []).some((a) => a.hip === hip && relatedHier(a.token, c.component))) continue;
      dropHip(c);
      refused.push({ gate: 'hip_of_disjoint_star', pair: p.pair, component: c.component, hip });
    }
  }
  return { pairs: w.pairs, refused };
}

/** README.md#a-hip-follows-its-star: the manifest's binding of a HIP outranks the CCDM route's cross-walk. */
export function refuseCrosswalkHipsTheManifestPlaces(
  pairs: readonly DecomposedPair[], indices: Pick<IdentifierIndices, 'hipToGaia' | 'hipToManifestGaia'>,
): { pairs: readonly DecomposedPair[]; refused: readonly HipRefusal[] } {
  const held = componentSourceLetters(pairs);
  const w = working(pairs);
  const refused: HipRefusal[] = [];
  for (const p of w.pairs) {
    for (const c of [p.primary, p.secondary]) {
      if (c.hip === null || c.gaia === null || c.gaia.via !== 'ccdm_hip') continue;
      const hip = c.hip.value;
      const manifest = indices.hipToManifestGaia.get(hip);
      if (manifest === undefined || manifest === c.gaia.value || indices.hipToGaia.get(hip) !== c.gaia.value) continue;
      if (!held.get(c.wdsId)?.has(manifest)) continue;
      dropHip(c);
      refused.push({ gate: 'hip_manifest_elsewhere', pair: p.pair, component: c.component, hip });
    }
  }
  return { pairs: w.pairs, refused };
}

export const HIPPARCOS_REFERENCE_MATCH_ARCSEC = 0.1;

/** README.md#a-hip-follows-its-star: where Hipparcos's reference component, a tight Gaia match and the only letter holding that source agree, the HIP is that star's. */
export function placeHipsOnHipparcosReference(
  pairs: readonly DecomposedPair[], indices: Pick<IdentifierIndices, 'hipparcosReference'>,
): { pairs: readonly DecomposedPair[]; refused: readonly HipRefusal[] } {
  const held = componentSourceLetters(pairs);
  const w = working(pairs);
  const refused: HipRefusal[] = [];
  const arriving = new Map<string, { hip: number; hd: number | null }>();
  for (const p of w.pairs) {
    for (const c of [p.primary, p.secondary]) {
      if (c.hip === null) continue;
      const hip = c.hip.value;
      const ref = indices.hipparcosReference.get(hip);
      if (ref?.match == null || ref.match.arcsec >= HIPPARCOS_REFERENCE_MATCH_ARCSEC) continue;
      const source = ref.match.source;
      const holders = held.get(c.wdsId)?.get(source) ?? [];
      if (holders.length === 0 || !holders.every((t) => relatedHier(t, ref.letter))) continue;
      if (tokensShareIdentity(c.component, ref.letter)) continue;
      const key = `${c.wdsId}\t${source}`;
      const prior = arriving.get(key);
      if (prior === undefined || prior.hd === null) arriving.set(key, { hip, hd: c.hd });
      dropHip(c);
      refused.push({ gate: 'hip_not_hipparcos_reference', pair: p.pair, component: c.component, hip });
    }
  }
  for (const c of w.components) {
    if (c.gaia === null) continue;
    const arrival = arriving.get(`${c.wdsId}\t${c.gaia.value}`);
    if (arrival === undefined) continue;
    if (c.hip !== null) {
      if (c.hip.value === arrival.hip) continue;
      throw new Error(`${c.wdsId} ${c.component}: HIP ${arrival.hip} arrives on a component holding HIP ${c.hip.value}`);
    }
    c.hip = own(arrival.hip);
    c.hd = arrival.hd;
  }
  return { pairs: w.pairs, refused };
}
