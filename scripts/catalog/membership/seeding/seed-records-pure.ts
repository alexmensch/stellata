// The roster's records seeded from the primaries' own links: each one's entry, HIP, HD, HR and GJ. See README.md.

import { pyMod } from '../../../../src/astro-core/angles';
import { ascending } from '../../../../src/astro-core/order-pure';
import { pushTo } from '../../../util/map-buckets-pure';
import { confirmsLabel, formatGlieseDisplay } from '../../classic-ids/label-merge/label-merge-pure';
import { lookupGliese, type GlieseIndex, type GlieseRow } from '../../gliese-parse-pure';
import { normaliseGjKey } from '../../simbad/simbad-namespace-ladder-pure';
import { bareGjKey, type PrimaryTables } from '../../spine/primaries-audit-pure';
import type { LabelLinks } from '../merge-derivation/merge-derivation-pure';
import type { PairLinks } from '../merge-derivation/pair-rule/pair-rule-pure';
import { witnessV70a } from '../positional-witness/positional-witness-pure';
import { entryOf, type HipPlacement } from './hip-placement-pure';

/** A record's place in the primaries: a Tycho-2 entry, a HIP, or both. */
export interface SeedPlace { readonly tyc: string | null; readonly hip: number | null }

export interface SeedCells extends SeedPlace {
  readonly hd: number | null;
  readonly hr: number | null;
  readonly gl: string | null;
}

/** The records AT-HYG carried, by the one identifier each is looked up on; never which two name one star. */
export interface SpineRoster {
  lineOfTyc: (tyc: string) => number | null;
  lineOfHip: (hip: number) => number | null;
}

/** Every place the primaries put a star IV/25 or I/239 lists. */
export function seedPlaces(iv25Tycs: Iterable<string>, placed: ReadonlyMap<number, HipPlacement>): SeedPlace[] {
  const hipOf = new Map<string, number>();
  const loose: number[] = [];
  for (const [hip, p] of placed) {
    const entry = entryOf(p);
    if (entry === null) loose.push(hip);
    else hipOf.set(entry, hip);
  }
  return [
    ...[...new Set([...iv25Tycs, ...hipOf.keys()])].map((tyc) => ({ tyc, hip: hipOf.get(tyc) ?? null })),
    ...loose.map((hip) => ({ tyc: null, hip })),
  ];
}

/** see README.md#which-seed-a-line-takes */
export function rosterSeeds(
  places: readonly SeedPlace[], roster: SpineRoster, placed: ReadonlyMap<number, HipPlacement>,
): Map<number, SeedPlace> {
  const seeds = new Map<number, SeedPlace>();
  const claim = (line: number, place: SeedPlace): void => {
    const other = seeds.get(line);
    if (other !== undefined) {
      throw new Error(`seeding: spine line ${line} is claimed by ${other.tyc} / HIP ${other.hip} and by ${place.tyc} / HIP ${place.hip}`);
    }
    seeds.set(line, place);
  };
  const unclaimed: SeedPlace[] = [];
  for (const place of places) {
    const own = place.tyc === null ? null : roster.lineOfTyc(place.tyc);
    const carried = place.hip === null ? null : roster.lineOfHip(place.hip);
    if (carried === null || (own === null && isOwnStar(placed.get(place.hip!)))) unclaimed.push(place);
    else claim(own ?? carried, place);
  }
  for (const place of unclaimed) {
    const own = place.tyc === null ? null : roster.lineOfTyc(place.tyc);
    if (own !== null && !seeds.has(own)) claim(own, place);
  }
  return seeds;
}

const isOwnStar = (p: HipPlacement | undefined): boolean =>
  p?.kind === 'disposed' && p.disposition.basis === 'hip2_position';

export interface SeedLinks extends PairLinks, LabelLinks {}

/** see README.md#the-gj-of-a-seed */
export function printedGl(g: Pick<GlieseRow, 'name' | 'comp'>): string {
  const [prefix, number] = g.name.trim().split(/\s+/);
  const cell = `${number}${g.comp.replace(/[^A-Za-z]/g, '').slice(0, 1).toUpperCase()}`;
  return prefix === 'Gl' ? `Gl ${cell}` : formatGlieseDisplay(cell);
}

/** A CNS5 number under the prefix V/70A prints for its system. */
function cns5Printed(gl: string, gliese: GlieseIndex): string {
  const key = normaliseGjKey(gl);
  const system = key === null ? null : ['', 'A', 'AB'].map((c) => lookupGliese(gliese, `GJ ${bareGjKey(key)}${c}`)).find((g) => g !== null);
  return system != null && system.name.startsWith('Gl ') ? gl.replace(/^GJ/, 'Gl') : gl;
}

type GlRung = 'cns5-hip' | 'v70a-hd' | 'cns5-source' | 'simbad' | 'v70a-position';

/** see README.md#the-gj-of-a-seed */
export function seedGl(
  place: SeedPlace, hds: readonly number[], tables: PrimaryTables, links: SeedLinks, positional: ReadonlyMap<string, readonly GlieseRow[]>,
): { readonly gl: string; readonly by: GlRung } | null {
  const sources = [
    place.tyc === null ? null : links.links.sourceOf.tyc(place.tyc), place.hip === null ? null : links.links.sourceOf.hip(place.hip),
  ].filter((s) => s !== null);
  const ofHip = place.hip === null ? [] : links.cns5ByHip.get(place.hip) ?? [];
  const unsourced = ofHip.filter((r) => r.sourceId === null);
  const simbad = sources.flatMap((s) => tables.simbadBySourceId.get(s)?.gj ?? []).flatMap((gj) => {
    const row = lookupGliese(tables.gliese, gj);
    return row === null || row.hd !== null ? [] : [printedGl(row)];
  });
  const cns5 = firstSole([
    ['cns5-source', sources.flatMap((s) => links.cns5BySource.get(s) ?? []).map((gl) => cns5Printed(gl, tables.gliese))],
    ['cns5-hip', (unsourced.length > 0 ? unsourced : ofHip).map((r) => cns5Printed(r.gl, tables.gliese))],
  ]);
  const v70a = firstSole([
    ['v70a-hd', hds.flatMap((hd) => (links.v70aByHd.get(hd) ?? []).map((gl) => printedGl(lookupGliese(tables.gliese, gl)!)))],
    ['v70a-position', (place.tyc === null ? [] : positional.get(place.tyc) ?? []).map(printedGl)],
    ['simbad', simbad],
  ]);
  return cns5 !== null && (v70a === null || !confirmsLabel('gl', cns5.gl, v70a.gl)) ? cns5 : v70a;
}

function firstSole(
  rungs: readonly (readonly [GlRung, readonly string[]])[],
): { readonly gl: string; readonly by: GlRung } | null {
  for (const [by, named] of rungs) {
    const distinct = [...new Set(named)];
    if (distinct.length === 1) return { gl: distinct[0], by };
  }
  return null;
}

/** The V/70A rows with no HD whose carried position falls on each entry alone among those within a degree cell. */
export function positionalGls(tables: PrimaryTables, tycs: Iterable<string>): Map<string, GlieseRow[]> {
  const cell = (ra: number, dec: number): string => `${Math.floor(ra)},${Math.floor(dec)}`;
  const byCell = new Map<string, string[]>();
  for (const tyc of tycs) {
    const entry = tables.tycho2.get(tyc);
    if (entry !== undefined) pushTo(byCell, cell(entry.observed.raDeg, entry.observed.decDeg), tyc);
  }
  const out = new Map<string, GlieseRow[]>();
  for (const g of tables.gliese.byKey.values()) {
    const a = g.astrometryB1950;
    if (a === null || g.hd !== null) continue;
    const near: string[] = [];
    for (let dRa = -2; dRa <= 3; dRa++) {
      for (let dDec = -1; dDec <= 1; dDec++) near.push(...byCell.get(cell(pyMod(a.raB1950Deg + dRa, 360), a.decB1950Deg + dDec)) ?? []);
    }
    if (near.length === 0) continue;
    const verdict = witnessV70a(a, [...new Set(near)].map((tyc) => tables.tycho2.get(tyc)!));
    if (verdict.kind === 'match') pushTo(out, verdict.tyc, g);
  }
  return out;
}

/** The HDs of a seed: IV/25's for its entry, else its HIP's own less any an entry with no HIP holds.
 *  see README.md#the-hd-of-a-seed */
export function seedHds(place: SeedPlace, links: SeedLinks, heldWithoutHip: ReadonlySet<number>): number[] {
  const printed = place.tyc === null ? undefined : links.links.tycHd.get(place.tyc);
  if (printed !== undefined && printed.size > 0) return [...printed].sort(ascending);
  const ofHip = place.hip === null ? undefined : links.links.hipHd.get(place.hip);
  return [...ofHip ?? []].filter((hd) => !heldWithoutHip.has(hd)).sort(ascending);
}
