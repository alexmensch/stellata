// Which components of one WDS system belong together, off Stage 5's verdicts. See README.md#groups.

import { addTo } from '../../util/map-buckets-pure';
import { compareAnchorRank, isComponentToken, parentComponentToken, relatedHier, tokenLetters } from '../component-tokens-pure';
import type { DecomposedPair } from '../resolve/components-pure';
import { pairTokens } from './placement-pure';

/** Most canonical first: the first is the group's primary. */
export type Tokens = readonly [string, ...string[]];
export type Links = ReadonlyMap<string, ReadonlySet<string>>;

/** The component whose light a token names or leads: a compound's first letter, else the nearest named ancestor. */
function containerOf(token: string, present: ReadonlySet<string>): string | null {
  const [first, ...others] = [...tokenLetters(token)].sort();
  if (others.length > 0) return present.has(first) ? first : null;
  if (!isComponentToken(token)) return null;
  for (let cur = parentComponentToken(token); cur !== null; cur = parentComponentToken(cur)) if (present.has(cur)) return cur;
  return null;
}

/** README.md#groups: each kept pair, each compound to its first letter, each letter to the first of its parts, and what no pair row ties to the primary where nothing measures it. */
export function systemLinks(
  pairs: readonly DecomposedPair[], keeps: (p: DecomposedPair) => boolean, measured: (token: string) => boolean,
): Links {
  const links = pairLinks(pairs, keeps);
  const [primary] = links.keys();
  for (const group of linkedGroups(links.keys(), pairLinks(pairs, () => true))) {
    if (group.includes(primary) || group.some(measured)) continue;
    link(links, primary, group[0]);
  }
  return links;
}

function link(links: Map<string, Set<string>>, a: string, b: string): void {
  addTo(links, a, b);
  addTo(links, b, a);
}

function pairLinks(pairs: readonly DecomposedPair[], keeps: (p: DecomposedPair) => boolean): Map<string, Set<string>> {
  const tokens = [...new Set(pairs.flatMap(pairTokens))].sort(compareAnchorRank);
  const present = new Set(tokens);
  const links = new Map(tokens.map((t) => [t, new Set<string>()]));
  const divided = new Set<string>();
  for (const t of tokens) {
    const container = containerOf(t, present);
    if (container === null) continue;
    if (isComponentToken(t)) {
      if (divided.has(container)) continue;
      divided.add(container);
    }
    link(links, t, container);
  }
  for (const p of pairs) if (keeps(p)) link(links, ...pairTokens(p));
  return links;
}

/** Everything the links reach from `from`, walking only `within`. */
export function reached(from: Iterable<string>, links: Links, within: ReadonlySet<string>): ReadonlySet<string> {
  const seen = new Set<string>(from);
  for (const t of seen) for (const next of links.get(t) ?? []) if (within.has(next)) seen.add(next);
  return seen;
}

/** The linked groups `tokens` fall into, each most canonical first. */
export function linkedGroups(tokens: Iterable<string>, links: Links): readonly Tokens[] {
  const left = new Set([...tokens].sort(compareAnchorRank));
  const groups: Tokens[] = [];
  for (const first of left) {
    const group = reached([first], links, left);
    for (const t of group) left.delete(t);
    groups.push([...group].sort(compareAnchorRank) as [string, ...string[]]);
  }
  return groups;
}

/** The group's primary star: its first component, that component's parts, and a blend it leads. */
export function primaryTokens([head, ...rest]: Tokens): readonly string[] {
  return [head, ...rest.filter((t) => relatedHier(t, head) || (tokenLetters(t).size > 1 && t.startsWith(head)))];
}
