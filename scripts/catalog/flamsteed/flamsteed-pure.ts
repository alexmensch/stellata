// Which Flamsteed number each star carries: one rule over Wagman 1987, the IAU list, IV/27A and SIMBAD. See README.md.

import type { Flamsteed } from '../../../src/catalog-format/record/catalog-pure';
import { pushTo } from '../../util/map-buckets-pure';
import type { CrossIndexRow } from '../classic-ids/classic-ids-parse';
import type { DesignationRow } from '../naming/wgsn-tables-pure';
import { CONSTELLATIONS } from '../parse/constellations/constellations';
import type { SimbadIdentsObject } from '../simbad/simbad-idents-parse';
import { conIndexOf, flamsteedText, numberedIdent } from './flamsteed-text-pure';
import type { FlamsteedCatalogue, FlamsteedObject } from './wagman-pure';

/** In the order a star's number is taken from them. */
export const FLAMSTEED_SOURCES = ['wagman', 'wgsn', 'iv27a', 'simbad'] as const;
export type FlamsteedSource = (typeof FLAMSTEED_SOURCES)[number];

/** see README.md#the-refused-numbers */
export const FLAMSTEED_REFUSALS = ['past_count', 'no_star', 'another_star', 'second_number', 'outranked'] as const;
export type FlamsteedRefusalReason = (typeof FLAMSTEED_REFUSALS)[number];

/** One source's statement that a star carries a number. */
export interface FlamsteedClaim {
  readonly source: FlamsteedSource;
  readonly flamsteed: Flamsteed;
  readonly hds: readonly number[];
  readonly hips: readonly number[];
  readonly oid: number | null;
}

export interface FlamsteedRefusal {
  readonly claim: FlamsteedClaim;
  readonly reason: FlamsteedRefusalReason;
  readonly evidence: string;
}

/** Every HD the record answers to, an alias included, and its HIP. */
export interface StarKeys { readonly hds: readonly number[]; readonly hip: number | null }
export interface SourcedFlamsteed { readonly flamsteed: Flamsteed; readonly by: FlamsteedSource }

export interface FlamsteedInputs {
  readonly catalogue: FlamsteedCatalogue;
  readonly wgsn: Iterable<DesignationRow>;
  readonly iv27a: Iterable<CrossIndexRow>;
  readonly simbad: Iterable<SimbadIdentsObject>;
}

export interface FlamsteedIndex {
  of: (star: StarKeys) => SourcedFlamsteed | null;
  readonly refused: readonly FlamsteedRefusal[];
}

const present = (n: number | null): number[] => (n === null ? [] : [n]);

/** A star he numbered twice is claimed for the number it goes by. */
function wagmanClaims({ numbers }: FlamsteedCatalogue): FlamsteedClaim[] {
  return numbers.flatMap((n) => (n.object !== 'star' ? [] : [{ source: 'wagman', flamsteed: n.secondOf ?? n.flamsteed, hds: n.hds, hips: [], oid: null }]));
}

function wgsnClaims(rows: Iterable<DesignationRow>): FlamsteedClaim[] {
  return [...rows].flatMap((r) => (r.kind !== 'flamsteed' || r.num === null ? [] : [{
    source: 'wgsn', flamsteed: { number: r.num, conIndex: conIndexOf(r.dc, `${r.num} ${r.dc}`) }, hds: present(r.hd), hips: present(r.hip), oid: null,
  }]));
}

function iv27aClaims(rows: Iterable<CrossIndexRow>): FlamsteedClaim[] {
  return [...rows].flatMap((r) => (r.flamsteed === null || r.cst === null ? [] : [{
    source: 'iv27a', flamsteed: { number: r.flamsteed, conIndex: conIndexOf(r.cst, `${r.flamsteed} ${r.cst}`) }, hds: [r.hd], hips: present(r.hip), oid: null,
  }]));
}

function simbadClaims(objects: Iterable<SimbadIdentsObject>): FlamsteedClaim[] {
  return [...objects].flatMap((o) => o.idents.flatMap((ident): FlamsteedClaim[] => {
    const flamsteed = numberedIdent(ident);
    return flamsteed === null ? [] : [{ source: 'simbad', flamsteed, hds: o.hds, hips: o.hips, oid: o.oid }];
  }));
}

const sameStar = (a: FlamsteedClaim, b: FlamsteedClaim): boolean => a.hds.some((hd) => b.hds.includes(hd)) || a.hips.some((hip) => b.hips.includes(hip));
const starText = ({ hds, hips }: FlamsteedClaim): string => (hds.length > 0 ? `HD ${hds[0]}` : `HIP ${hips[0]}`);
const SOURCE_NAMES = { wagman: 'Wagman 1987', wgsn: 'the IAU list', iv27a: 'IV/27A', simbad: 'SIMBAD' } as const satisfies Record<FlamsteedSource, string>;
const NO_STAR = {
  nebula: 'is a nebula', planet: 'is a planet', nova: 'is a nova since faded', none: 'is no star at the place Flamsteed gave',
} as const satisfies Record<Exclude<FlamsteedObject, 'star'>, string>;

/** What Flamsteed's own catalogue says against a number, whoever prints it, by the number's text. */
function catalogueRefusals({ counts, numbers }: FlamsteedCatalogue): (f: Flamsteed) => Omit<FlamsteedRefusal, 'claim'> | null {
  const noStar = new Map(numbers.flatMap(({ flamsteed, object }) => (object === 'star' ? [] : [[flamsteedText(flamsteed), NO_STAR[object]]])));
  return (f) => {
    const count = counts.get(f.conIndex) ?? 0;
    if (f.number > count) return { reason: 'past_count', evidence: `Flamsteed numbered ${count === 0 ? 'no' : count} stars in ${CONSTELLATIONS[f.conIndex].code}` };
    const object = noStar.get(flamsteedText(f));
    return object === undefined ? null : { reason: 'no_star', evidence: `${flamsteedText(f)} ${object}` };
  };
}

/** The claims one source's rows make good, by the keys a star is found under. */
class KeyedClaims {
  private readonly byHd = new Map<number, FlamsteedClaim[]>();
  private readonly byHip = new Map<number, FlamsteedClaim[]>();

  add(claim: FlamsteedClaim): void {
    for (const hd of claim.hds) pushTo(this.byHd, hd, claim);
    for (const hip of claim.hips) pushTo(this.byHip, hip, claim);
  }

  on({ hds, hips }: Pick<FlamsteedClaim, 'hds' | 'hips'>): FlamsteedClaim[] {
    return [...hds.flatMap((hd) => this.byHd.get(hd) ?? []), ...hips.flatMap((hip) => this.byHip.get(hip) ?? [])];
  }
}

export function flamsteedIndex({ catalogue, wgsn, iv27a, simbad }: FlamsteedInputs): FlamsteedIndex {
  const against = catalogueRefusals(catalogue);
  const claims = { wagman: wagmanClaims(catalogue), wgsn: wgsnClaims(wgsn), iv27a: iv27aClaims(iv27a), simbad: simbadClaims(simbad) };
  const seconds = new Map<string, FlamsteedClaim>();
  const refused: FlamsteedRefusal[] = [];
  for (const { flamsteed, hds, secondOf } of catalogue.numbers) {
    if (secondOf === null) continue;
    const claim: FlamsteedClaim = { source: 'wagman', flamsteed, hds, hips: [], oid: null };
    seconds.set(flamsteedText(flamsteed), claim);
    refused.push({ claim, reason: 'second_number', evidence: `the star goes by ${flamsteedText(secondOf)}` });
  }

  const holders = new Map<string, FlamsteedClaim[]>([...seconds].map(([text, claim]) => [text, [claim]]));
  const kept: Record<FlamsteedSource, KeyedClaims> = { wagman: new KeyedClaims(), wgsn: new KeyedClaims(), iv27a: new KeyedClaims(), simbad: new KeyedClaims() };

  /** Why a claim supplies its star no number, null where it may: README.md#the-rule.
   *  `alike` is every claim its source makes of the number. */
  const refusalOf = (claim: FlamsteedClaim, text: string, alike: readonly FlamsteedClaim[]): Omit<FlamsteedRefusal, 'claim'> | null => {
    const catalogued = against(claim.flamsteed);
    if (catalogued !== null) return catalogued;
    const above = (holders.get(text) ?? []).filter((h) => h.source !== claim.source);
    if (above.length > 0 && !above.some((h) => alike.some((a) => sameStar(h, a)))) {
      return { reason: 'another_star', evidence: `${SOURCE_NAMES[above[0].source]} gives ${text} to ${starText(above[0])}` };
    }
    for (const by of FLAMSTEED_SOURCES.slice(0, FLAMSTEED_SOURCES.indexOf(claim.source))) {
      const higher = kept[by].on(claim).find((c) => flamsteedText(c.flamsteed) !== text);
      if (higher !== undefined) return { reason: 'outranked', evidence: `${SOURCE_NAMES[by]} gives the star ${flamsteedText(higher.flamsteed)}` };
    }
    return null;
  };

  for (const source of FLAMSTEED_SOURCES) {
    const byText = new Map<string, FlamsteedClaim[]>();
    for (const claim of claims[source]) pushTo(byText, flamsteedText(claim.flamsteed), claim);
    for (const claim of claims[source]) {
      const text = flamsteedText(claim.flamsteed);
      const refusal = refusalOf(claim, text, byText.get(text)!);
      if (refusal === null) {
        pushTo(holders, text, claim);
        kept[source].add(claim);
      } else if (!(seconds.has(text) && sameStar(seconds.get(text)!, claim))) {
        refused.push({ claim, ...refusal });
      }
    }
  }

  return {
    refused,
    of: (star) => {
      const keys = { hds: star.hds, hips: present(star.hip) };
      for (const by of FLAMSTEED_SOURCES) {
        const flamsteed = soleFlamsteed(kept[by].on(keys), by, star);
        if (flamsteed !== null) return { flamsteed, by };
      }
      return null;
    },
  };
}

function soleFlamsteed(claims: readonly FlamsteedClaim[], by: FlamsteedSource, { hds, hip }: StarKeys): Flamsteed | null {
  const texts = new Set(claims.map((c) => flamsteedText(c.flamsteed)));
  if (texts.size > 1) throw new Error(`${SOURCE_NAMES[by]} gives HD ${hds.join(', ') || 'none'} / HIP ${hip ?? 'none'} several Flamsteed numbers and no source above it decides: ${[...texts].join(', ')}`);
  return claims[0]?.flamsteed ?? null;
}
