// Which Flamsteed number each star carries: one rule over the IAU list, IV/27A and SIMBAD. See README.md.

import type { Flamsteed } from '../../../src/catalog-format/record/catalog-pure';
import { ascending } from '../../../src/astro-core/order-pure';
import { pushTo } from '../../util/map-buckets-pure';
import type { CrossIndexRow } from '../classic-ids/classic-ids-parse';
import type { DesignationRow } from '../naming/wgsn-tables-pure';
import { CON_INDEX, CONSTELLATIONS } from '../parse/constellations/constellations';

/** One object of data/simbad/simbad_idents.tsv. */
export interface SimbadIdentsObject {
  readonly oid: number;
  readonly hips: readonly number[];
  readonly hds: readonly number[];
  readonly sourceIds: readonly string[];
  readonly idents: readonly string[];
}

/** In the order a star's number is taken from them. */
export const FLAMSTEED_SOURCES = ['wgsn', 'iv27a', 'simbad'] as const;
export type FlamsteedSource = (typeof FLAMSTEED_SOURCES)[number];

/** see README.md#the-unbroken-run */
export const MAX_RUN_GAP = 9;

export const FLAMSTEED_REFUSALS = ['beyond_run', 'another_star'] as const;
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

export interface StarKeys { readonly hd: number | null; readonly hip: number | null }
export interface SourcedFlamsteed { readonly flamsteed: Flamsteed; readonly by: FlamsteedSource }

export interface FlamsteedIndex {
  of: (star: StarKeys) => SourcedFlamsteed | null;
  readonly refused: readonly FlamsteedRefusal[];
}

/** `37 Psc`, the form the manifest and the ledger carry. */
export const flamsteedText = (f: Flamsteed): string => `${f.number} ${CONSTELLATIONS[f.conIndex].code}`;

function conIndexOf(con: string, of: string): number {
  const conIndex = CON_INDEX.get(con.toLowerCase());
  if (conIndex === undefined) throw new Error(`Flamsteed designation ${JSON.stringify(of)} names no IAU-88 constellation`);
  return conIndex;
}

/** The inverse of `flamsteedText`, or null for a string of another form. */
export function parseFlamsteed(text: string): Flamsteed | null {
  const m = /^(\d+) ([A-Z][A-Za-z]{2})$/.exec(text);
  return m === null ? null : { number: Number(m[1]), conIndex: conIndexOf(m[2], text) };
}

/** A SIMBAD `* NN Con` ident, or null for any other ident. */
export const numberedIdent = (ident: string): Flamsteed | null => (ident.startsWith('* ') ? parseFlamsteed(ident.slice(2)) : null);

const present = (n: number | null): number[] => (n === null ? [] : [n]);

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

/** The last number each constellation's run reaches, by constellation index: README.md#the-unbroken-run */
export function flamsteedRuns(claims: Iterable<Pick<FlamsteedClaim, 'flamsteed'>>, maxGap = MAX_RUN_GAP): Map<number, number> {
  const numbers = new Map<number, number[]>();
  for (const { flamsteed } of claims) pushTo(numbers, flamsteed.conIndex, flamsteed.number);
  return new Map([...numbers].map(([con, all]) => {
    let last = 0;
    for (const n of all.sort(ascending)) {
      if (n - last > maxGap) break;
      last = n;
    }
    return [con, last];
  }));
}

/** The IAU list's and IV/27A's statements, which set the runs. */
export const printedClaims = (wgsn: Iterable<DesignationRow>, iv27a: Iterable<CrossIndexRow>): FlamsteedClaim[] => (
  [...wgsnClaims(wgsn), ...iv27aClaims(iv27a)]);

const sameStar = (a: FlamsteedClaim, b: FlamsteedClaim): boolean => a.hds.some((hd) => b.hds.includes(hd)) || a.hips.some((hip) => b.hips.includes(hip));
const starText = ({ hds, hips }: FlamsteedClaim): string => (hds.length > 0 ? `HD ${hds[0]}` : `HIP ${hips[0]}`);
const SOURCE_NAMES = { wgsn: 'the IAU list', iv27a: 'IV/27A', simbad: 'SIMBAD' } as const satisfies Record<FlamsteedSource, string>;

/** Why a claim supplies no number, null where it does: README.md#the-rule */
function refusalOf(claim: FlamsteedClaim, text: string, above: readonly FlamsteedClaim[], run: number): FlamsteedRefusal | null {
  if (claim.source === 'wgsn') return null;
  if (claim.source === 'simbad' && above.length > 0) {
    return { claim, reason: 'another_star', evidence: `${SOURCE_NAMES[above[0].source]} gives ${text} to ${starText(above[0])}` };
  }
  if (claim.flamsteed.number <= run) return null;
  const con = CONSTELLATIONS[claim.flamsteed.conIndex].code;
  return { claim, reason: 'beyond_run', evidence: run === 0 ? `${con} has no unbroken run` : `the unbroken run in ${con} ends at ${run}` };
}

export function flamsteedIndex(
  wgsn: Iterable<DesignationRow>, iv27a: Iterable<CrossIndexRow>, simbad: Iterable<SimbadIdentsObject>,
): FlamsteedIndex {
  const printed = printedClaims(wgsn, iv27a);
  const runs = flamsteedRuns(printed);
  const holders = new Map<string, FlamsteedClaim[]>();
  for (const c of printed) pushTo(holders, flamsteedText(c.flamsteed), c);
  const refused: FlamsteedRefusal[] = [];
  const bySource = { wgsn: emptyKeyed(), iv27a: emptyKeyed(), simbad: emptyKeyed() } satisfies Record<FlamsteedSource, KeyedClaims>;

  for (const claim of [...printed, ...simbadClaims(simbad)]) {
    const text = flamsteedText(claim.flamsteed);
    const above = (holders.get(text) ?? []).filter((h) => FLAMSTEED_SOURCES.indexOf(h.source) < FLAMSTEED_SOURCES.indexOf(claim.source));
    const refusal = refusalOf(claim, text, above, runs.get(claim.flamsteed.conIndex) ?? 0);
    if (refusal !== null) {
      if (!above.some((h) => sameStar(h, claim))) refused.push(refusal);
      continue;
    }
    for (const hd of claim.hds) pushTo(bySource[claim.source].byHd, hd, claim);
    for (const hip of claim.hips) pushTo(bySource[claim.source].byHip, hip, claim);
  }

  return {
    refused,
    of: (star) => {
      for (const by of FLAMSTEED_SOURCES) {
        const flamsteed = soleFlamsteed(claimsOn(bySource[by], star), by, star);
        if (flamsteed !== null) return { flamsteed, by };
      }
      return null;
    },
  };
}

interface KeyedClaims { readonly byHd: Map<number, FlamsteedClaim[]>; readonly byHip: Map<number, FlamsteedClaim[]> }
const emptyKeyed = (): KeyedClaims => ({ byHd: new Map(), byHip: new Map() });

/** see README.md#matching-a-star */
function claimsOn({ byHd, byHip }: KeyedClaims, { hd, hip }: StarKeys): readonly FlamsteedClaim[] {
  const named = hd === null ? undefined : byHd.get(hd);
  if (named !== undefined) return named;
  return hip === null ? [] : (byHip.get(hip) ?? []).filter((c) => hd === null || c.hds.length === 0);
}

function soleFlamsteed(claims: readonly FlamsteedClaim[], by: FlamsteedSource, { hd, hip }: StarKeys): Flamsteed | null {
  const texts = new Set(claims.map((c) => flamsteedText(c.flamsteed)));
  if (texts.size > 1) throw new Error(`${SOURCE_NAMES[by]} gives HD ${hd} / HIP ${hip} several Flamsteed numbers and no source above it decides: ${[...texts].join(', ')}`);
  return claims[0]?.flamsteed ?? null;
}
