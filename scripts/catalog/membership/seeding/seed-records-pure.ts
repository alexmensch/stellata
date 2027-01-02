// The records seeded from the primaries' own links: each one's entry, HIP, HD, HR and GJ. See README.md.

import { pyMod } from '../../../../src/astro-core/angles';
import { DEG_TO_RAD, J2000_JYEAR } from '../../../../src/astro-core/astronomy-constants';
import type { SkyPosition } from '../../../../src/astro-core/equatorial-basis';
import { ascending, compareCodeUnits } from '../../../../src/astro-core/order-pure';
import { pushTo } from '../../../util/map-buckets-pure';
import { confirmsLabel, formatGlieseDisplay } from '../../classic-ids/label-merge/label-merge-pure';
import { v70aPositionAt } from '../../gliese-astrometry-pure';
import { lookupGliese, type GlieseIndex, type GlieseRow } from '../../gliese-parse-pure';
import { normaliseGjKey } from '../../simbad/simbad-namespace-ladder-pure';
import { bareGjKey, type PrimaryTables } from '../../primaries/primaries-index-pure';
import type { SimbadXids } from '../../spectral/spectral-resolve';
import type { ClosePairWitnesses } from '../../simbad/close-pair-hd-pure';
import { hdNumbers } from '../../simbad/simbad-tyc-hd-parse';
import type { BindingCells } from '../binding/binding-derivation-pure';
import type { CellDisposition, CellDispositionBasis } from '../merge-derivation/cell-dispositions-pure';
import type { LabelLinks } from './label-links-pure';
import type { PairLinks } from '../merge-derivation/pair-rule/pair-rule-pure';
import { witnessV70a } from '../positional-witness/positional-witness-pure';
import { entryOf, type HipPlacement } from './hip-placement-pure';

/** A record's place in the primaries: a Tycho-2 entry, a HIP, or both. */
export interface SeedPlace { readonly tyc: string | null; readonly hip: number | null }

/** What a place alone binds from. */
export const placeCells = ({ tyc, hip }: SeedPlace): BindingCells => ({ tyc: tyc ?? '', hip: hip === null ? '' : String(hip), gl: '' });

export interface SeedCells extends SeedPlace {
  readonly hd: number | null;
  readonly hr: number | null;
  readonly gl: string | null;
}

export const placeText = ({ tyc, hip }: SeedPlace): string => tyc ?? `HIP ${hip}`;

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

export interface SeedLinks extends PairLinks, LabelLinks {}

/** see README.md#the-gj-of-a-seed */
export function printedGl(g: Pick<GlieseRow, 'name' | 'comp'>): string {
  const [prefix, number] = g.name.trim().split(/\s+/);
  if (number === undefined) throw new Error(`V/70A row "${g.name}" carries no number`);
  const cell = `${number}${g.comp.replace(/[^A-Za-z]/g, '').slice(0, 1).toUpperCase()}`;
  return prefix === 'Gl' ? `Gl ${cell}` : formatGlieseDisplay(cell);
}

const V70A_SUN = 'Sun';

/** V/70A's rows of stars, the Sun's apart, by bare number, each number's in component order. */
export function v70aRowsByNumber(gliese: GlieseIndex): Map<string, GlieseRow[]> {
  const out = new Map<string, GlieseRow[]>();
  const rows = [...new Set(gliese.byKey.values())].filter(({ name }) => name !== V70A_SUN);
  for (const row of rows.sort((a, b) => compareCodeUnits(a.ref.row, b.ref.row))) pushTo(out, bareGjKey(normaliseGjKey(printedGl(row))!), row);
  return out;
}

/** The bare numbers V/70A prints under `Gl`. */
export const glNumbers = (gliese: GlieseIndex): Set<string> => new Set([...gliese.byKey.values()].flatMap(
  (g) => (g.name.startsWith('Gl ') ? [bareGjKey(normaliseGjKey(printedGl(g))!)] : [])));

/** Which catalogue's row founds a record: README.md#the-origin-of-a-seed */
export const SEED_ADMITTERS = ['tycho2', 'i239', 'v70a-cohort', 'cns5', 'sun'] as const;
export type SeedAdmitter = (typeof SEED_ADMITTERS)[number];

export const GL_RUNGS = ['disposition', 'cns5-source', 'cns5-hip', 'v70a-hd', 'v70a-position', 'simbad', 'v70a-cohort', 'cns5-census'] as const;
export type GlRung = (typeof GL_RUNGS)[number];
export interface SeededGl { readonly gl: string; readonly by: GlRung }
/** The numbers each rung names for one seed, in the rungs' order. */
type GlProposal = readonly (readonly [GlRung, readonly string[]])[];

/** A CNS5 number under the prefix V/70A prints it with. */
export function underPrintedPrefix(gl: string, printedAsGl: ReadonlySet<string>): string {
  return printedAsGl.has(bareGjKey(normaliseGjKey(gl)!)) ? gl.replace(/^GJ /, 'Gl ') : gl;
}

/** A CNS5 number as a placed record's cell, with the first of several component letters. */
function cns5Cell(gl: string, printedAsGl: ReadonlySet<string>): string {
  const key = normaliseGjKey(gl)!;
  return underPrintedPrefix(formatGlieseDisplay(key.slice(0, bareGjKey(key).length + 1)), printedAsGl);
}

interface GlIndexes {
  readonly positional: ReadonlyMap<string, readonly GlieseRow[]>;
  readonly printedAsGl: ReadonlySet<string>;
  readonly simbadOfHip: ReadonlyMap<number, readonly SimbadXids[]>;
  readonly simbadSourcesOfHip: ReadonlyMap<number, readonly string[]>;
  readonly simbadSourcesOfTyc: ReadonlyMap<string, readonly string[]>;
  /** V/70A's rows by bare number. */
  readonly componentRows: ReadonlyMap<string, readonly GlieseRow[]>;
}

function glIndexes(tables: PrimaryTables, tycs: Iterable<string>): GlIndexes {
  const simbadOfHip = new Map<number, SimbadXids[]>();
  for (const o of [...tables.simbadBySourceId.values(), ...tables.simbadSourceless]) if (o.hip !== null) pushTo(simbadOfHip, o.hip, o);
  const simbadSourcesOfHip = new Map<number, string[]>();
  const simbadSourcesOfTyc = new Map<string, string[]>();
  for (const [source, { hip, tyc }] of tables.simbadBySourceId) {
    if (hip !== null) pushTo(simbadSourcesOfHip, hip, source);
    if (tyc !== null) pushTo(simbadSourcesOfTyc, tyc, source);
  }
  return { positional: positionalGls(tables, tycs), printedAsGl: glNumbers(tables.gliese), simbadOfHip, simbadSourcesOfHip, simbadSourcesOfTyc, componentRows: v70aRowsByNumber(tables.gliese) };
}

function proposedGls(
  place: SeedPlace, hds: readonly number[], tables: PrimaryTables, links: SeedLinks,
  { positional, printedAsGl, simbadOfHip, simbadSourcesOfHip, simbadSourcesOfTyc, componentRows }: GlIndexes, rulings: GlRulings,
): GlProposal {
  const ruled = place.tyc !== null ? rulings.ships.get(place.tyc) : rulings.shipsOnHip.get(place.hip!);
  if (ruled !== undefined) return [['disposition', [ruled]]];
  const refused = rulings.refused.get(place.tyc ?? '');
  const sources = [
    place.tyc === null ? null : links.links.sourceOf.tyc(place.tyc), place.hip === null ? null : links.links.sourceOf.hip(place.hip),
    ...place.hip === null ? simbadSourcesOfTyc.get(place.tyc!) ?? [] : simbadSourcesOfHip.get(place.hip) ?? [],
  ].filter((s) => s !== null);
  const objects = [...sources.flatMap((s) => tables.simbadBySourceId.get(s) ?? []), ...place.hip === null ? [] : simbadOfHip.get(place.hip) ?? []];
  const cns5 = (gl: string): string => cns5Cell(gl, printedAsGl);
  const ofHip = place.hip === null ? [] : links.cns5ByHip.get(place.hip) ?? [];
  const unsourced = ofHip.filter((r) => r.sourceId === null);
  const proposals: GlProposal = [
    ['cns5-source', sources.flatMap((s) => links.cns5BySource.get(s) ?? []).map(cns5)],
    ['cns5-hip', (unsourced.length > 0 ? unsourced : ofHip).map((r) => cns5(r.gl))],
    ['v70a-hd', hds.flatMap((hd) => (links.v70aByHd.get(hd) ?? []).map((gl) => printedGl(lookupGliese(tables.gliese, gl)!)))],
    ['v70a-position', firstComponents((place.tyc === null ? [] : positional.get(place.tyc) ?? []).map(printedGl))],
    ['simbad', objects.flatMap(({ gj }) => {
      const key = normaliseGjKey(gj);
      const exact = lookupGliese(tables.gliese, gj);
      const rows = exact !== null ? [exact] : key === null ? [] : componentRows.get(bareGjKey(key)) ?? [];
      return rows.some((row) => row.hd !== null && !hds.includes(row.hd)) ? [] : rows.map(printedGl);
    })],
  ];
  return proposals.map(([by, named]) => [by, [...new Set(named)].filter((gl) => refused?.has(normaliseGjKey(gl)!) !== true)] as const);
}

/** Each number once, under the first of the components printed at one place. */
function firstComponents(gls: readonly string[]): string[] {
  const first = new Map<string, string>();
  for (const gl of [...gls].sort(compareCodeUnits)) {
    const number = bareGjKey(normaliseGjKey(gl)!);
    if (!first.has(number)) first.set(number, gl);
  }
  return [...first.values()];
}

const sole = (p: GlProposal, rungs: readonly GlRung[]): SeededGl | null => {
  const hit = p.find(([by, named]) => rungs.includes(by) && named.length === 1);
  return hit === undefined ? null : { gl: hit[1][0], by: hit[0] };
};

/** Each seed's GJ, by its key in `seeds`: README.md#the-gj-of-a-seed */
export function seedGls<K>(
  seeds: ReadonlyMap<K, { readonly place: SeedPlace; readonly hds: readonly number[] }>, tables: PrimaryTables, links: SeedLinks, rulings: GlRulings,
): Map<K, SeededGl> {
  const indexes = glIndexes(tables, [...seeds.values()].flatMap(({ place }) => place.tyc ?? []));
  const proposals = new Map([...seeds].map(([k, { place, hds }]) => [k, proposedGls(place, hds, tables, links, indexes, rulings)]));
  const chosen = new Map<K, SeededGl>();
  for (const [k, p] of proposals) {
    const issued = sole(p, ['disposition', 'cns5-source', 'cns5-hip']);
    const v70a = sole(p, ['v70a-hd', 'v70a-position', 'simbad']);
    const gl = issued !== null && (v70a === null || !confirmsLabel('gl', issued.gl, v70a.gl)) ? issued : v70a;
    if (gl !== null) chosen.set(k, gl);
  }
  const holders = new Map<string, K[]>();
  for (const [k, { gl }] of chosen) pushTo(holders, normaliseGjKey(gl)!, k);
  for (const keys of holders.values()) {
    if (keys.length < 2) continue;
    const best = Math.min(...keys.map((k) => GL_RUNGS.indexOf(chosen.get(k)!.by)));
    const kept = keys.filter((k) => GL_RUNGS.indexOf(chosen.get(k)!.by) === best);
    for (const k of keys) if (kept.length > 1 || k !== kept[0]) chosen.delete(k);
  }
  const held = new Set([...chosen.values()].map(({ gl }) => normaliseGjKey(gl)!));
  for (const [k, p] of proposals) {
    if (chosen.has(k)) continue;
    for (const [by, named] of p) {
      const free = named.filter((gl) => !held.has(normaliseGjKey(gl)!)).sort(compareCodeUnits);
      if (named.length < 2 || free.length === 0 || new Set(free.map((gl) => bareGjKey(normaliseGjKey(gl)!))).size > 1) continue;
      chosen.set(k, { gl: free[0], by });
      held.add(normaliseGjKey(free[0])!);
      break;
    }
  }
  return chosen;
}

/** Past the witness's 15″ and any entry's motion between the epochs compared. */
const SEARCH_RADIUS_DEG = 0.1;
const degreeCell = (ra: number, dec: number): string => `${Math.floor(ra)},${Math.floor(dec)}`;

/** Every 1° cell within the search radius of a place. */
function cellsNear({ raDeg, decDeg }: SkyPosition): string[] {
  const poleward = Math.abs(decDeg) + SEARCH_RADIUS_DEG;
  const raHalf = poleward >= 90 ? 180 : Math.min(180, SEARCH_RADIUS_DEG / Math.cos(poleward * DEG_TO_RAD));
  const cells = new Set<string>();
  for (let dec = Math.floor(decDeg - SEARCH_RADIUS_DEG); dec <= Math.floor(decDeg + SEARCH_RADIUS_DEG); dec++) {
    for (let ra = Math.floor(raDeg - raHalf); ra <= Math.floor(raDeg + raHalf); ra++) cells.add(degreeCell(pyMod(ra, 360), dec));
  }
  return [...cells];
}

/** The V/70A rows with no HD, by the one entry of `tycs` each one's carried position falls on. */
function positionalGls(tables: PrimaryTables, tycs: Iterable<string>): Map<string, GlieseRow[]> {
  const byCell = new Map<string, string[]>();
  for (const tyc of tycs) {
    const entry = tables.tycho2.get(tyc);
    if (entry !== undefined) pushTo(byCell, degreeCell(entry.observed.raDeg, entry.observed.decDeg), tyc);
  }
  const out = new Map<string, GlieseRow[]>();
  for (const g of tables.gliese.byKey.values()) {
    const a = g.astrometryB1950;
    if (a === null || g.hd !== null) continue;
    const near = cellsNear(v70aPositionAt(a, J2000_JYEAR)).flatMap((c) => byCell.get(c) ?? []);
    if (near.length === 0) continue;
    const verdict = witnessV70a(a, near.map((tyc) => tables.tycho2.get(tyc)!));
    if (verdict.kind === 'match') pushTo(out, verdict.tyc, g);
  }
  return out;
}

export const HD_SEED_REASONS = ['disposed', 'refused', 'undecided-shown', 'undecided-refused', 'withheld', 'unasked', 'held-elsewhere', 'of-hip'] as const;
/** Why a seed carries an HD, or lacks one a link prints, where that is not simply IV/25's word for its entry. */
export interface SeededHd {
  readonly why: (typeof HD_SEED_REASONS)[number];
  readonly hd: number;
  /** The entry, or the HIP on none, that holds an HD this one does not take; null where none does, and for every other reason. */
  readonly holder: string | null;
}
/** `hds`: the displayed one first. */
export interface SeedHds { readonly hds: readonly number[]; readonly reasons: readonly SeededHd[] }

/** The entry of the other star an HD printed beside a HIP is, null where it is this seed's; `asked` false where SIMBAD, never asked, could say otherwise: README.md#the-hd-of-a-seed */
export type HolderOf = (hd: number, place: SeedPlace) => { readonly entry: string; readonly asked: boolean } | null;

/** README.md#the-hd-of-a-seed */
export function seedHds(
  place: SeedPlace, links: SeedLinks, witness: Pick<ClosePairWitnesses, 'simbadTycHd'>, holderOf: HolderOf, rulings: HdRulings,
): SeedHds {
  const entry = place.tyc ?? '';
  const refused = rulings.refused.get(entry);
  const linked = [...(place.hip === null ? undefined : links.links.hipHd.get(place.hip)) ?? []];
  const onEntry = [...links.links.tycHd.get(entry) ?? []];
  const reasons: SeededHd[] = [...new Set([...linked, ...onEntry])].flatMap((hd) => {
    const basis = refused?.get(hd);
    return basis === undefined ? [] : [{ why: basis === 'undecided' ? 'undecided-refused' : 'refused', hd, holder: null }];
  });
  const stands = (hd: number): boolean => refused?.has(hd) !== true;
  const ofHip = linked.filter(stands);
  const printed = onEntry.filter(stands);
  if (printed.length === 0) {
    const hds: number[] = [];
    for (const hd of ofHip.sort(ascending)) {
      const holder = holderOf(hd, place);
      if (holder === null) hds.push(hd);
      reasons.push(holder === null ? { why: 'of-hip', hd, holder } : { why: holder.asked ? 'withheld' : 'unasked', hd, holder: holder.entry });
    }
    return { hds, reasons };
  }
  const answer = witness.simbadTycHd.get(entry);
  const simbad = answer === undefined ? [] : hdNumbers(answer);
  const named = new Set([...printed, ...printed.some((hd) => simbad.includes(hd)) ? [] : simbad]);
  const ruled = rulings.ships.get(entry);
  if (ruled !== undefined) reasons.push({ why: ruled.basis === 'undecided' ? 'undecided-shown' : 'disposed', hd: ruled.hd, holder: null });
  else if (answer === undefined) for (const hd of ofHip) if (!named.has(hd)) reasons.push({ why: 'unasked', hd, holder: null });
  const shown = ruled?.hd ?? ofHip.find((hd) => named.has(hd)) ?? printed[0];
  return { hds: [shown, ...printed.filter((hd) => hd !== shown)], reasons };
}

export function hdHolders(
  places: Iterable<SeedPlace>, links: SeedLinks, { simbadTycHd }: Pick<ClosePairWitnesses, 'simbadTycHd'>,
): HolderOf {
  const heldWithoutHip = new Map([...places].flatMap(
    ({ tyc, hip }) => (hip === null && tyc !== null ? [...links.links.tycHd.get(tyc) ?? []].map((hd) => [hd, tyc] as const) : [])));
  return (hd, { tyc }) => {
    const entry = heldWithoutHip.get(hd);
    if (entry === undefined) return null;
    if (tyc === null) return { entry, asked: true };
    const answer = simbadTycHd.get(tyc);
    if (answer === undefined) return { entry, asked: false };
    return hdNumbers(answer).includes(hd) ? null : { entry, asked: true };
  };
}

/** A Tycho-2 entry every HD of which is another record's, and the one that holds the first of them. */
export interface ComponentEntry { readonly place: SeedPlace; readonly hds: readonly number[]; readonly of: SeedPlace }

/** Which entry ships an HD none with a HIP does: 0 binds a source with a Gaia parallax, 1 one without, 2 none. */
export type EntryRank = (tyc: string) => 0 | 1 | 2;

/** see README.md#an-entry-that-is-a-component */
export function splitComponents<S extends { readonly place: SeedPlace } & SeedHds>(
  seeds: readonly S[], rankOf: EntryRank,
): { readonly seeds: S[]; readonly components: ComponentEntry[] } {
  const holder = new Map<number, SeedPlace>();
  const entries = new Map<number, string[]>();
  for (const { place, hds } of seeds) {
    for (const hd of hds) {
      if (place.hip === null) pushTo(entries, hd, place.tyc!);
      else if (!holder.has(hd)) holder.set(hd, place);
    }
  }
  const contested = (hd: number): boolean => holder.has(hd) || (entries.get(hd)?.length ?? 0) > 1;
  const ranked = new Map(seeds.flatMap((s) => (
    s.place.hip === null && s.hds.some(contested) ? [[s, rankOf(s.place.tyc!)] as const] : [])));
  const kept = new Map<S, S>();
  const components: ComponentEntry[] = [];
  for (const [s] of [...ranked].sort(([a, x], [b, y]) => x - y || compareCodeUnits(a.place.tyc!, b.place.tyc!))) {
    const own = s.hds.filter((hd) => !holder.has(hd));
    if (own.length === 0) {
      components.push({ place: s.place, hds: s.hds, of: holder.get(s.hds[0])! });
      continue;
    }
    const lost = s.hds.filter((hd) => holder.has(hd)).map((hd): SeededHd => ({ why: 'held-elsewhere', hd, holder: placeText(holder.get(hd)!) }));
    for (const hd of own) holder.set(hd, s.place);
    kept.set(s, lost.length === 0 ? s : { ...s, hds: own, reasons: [...s.reasons, ...lost] });
  }
  return { seeds: seeds.flatMap((s) => (ranked.has(s) ? kept.get(s) ?? [] : [s])), components };
}

/** What the cell dispositions say of an entry's HD: README.md#the-hd-of-a-seed */
export interface HdRulings {
  readonly ships: ReadonlyMap<string, { readonly hd: number; readonly basis: CellDispositionBasis }>;
  readonly refused: ReadonlyMap<string, ReadonlyMap<number, CellDispositionBasis>>;
}

export interface GlRulings {
  readonly ships: ReadonlyMap<string, string>;
  readonly shipsOnHip: ReadonlyMap<number, string>;
  readonly refused: ReadonlyMap<string, ReadonlySet<string>>;
}

export interface SeedRulings { readonly hd: HdRulings; readonly gl: GlRulings; readonly blends: ReadonlyMap<number, string> }

export function seedRulings(dispositions: Iterable<CellDisposition>): SeedRulings {
  const hd = { ships: new Map<string, { hd: number; basis: CellDispositionBasis }>(), refused: new Map<string, Map<number, CellDispositionBasis>>() };
  const gl = { ships: new Map<string, string>(), shipsOnHip: new Map<number, string>(), refused: new Map<string, Set<string>>() };
  const blends = new Map<number, string>();
  for (const d of dispositions) {
    if (d.divergence === 'differs') hd.ships.set(d.tyc, { hd: Number(d.ships), basis: d.basis });
    else if (d.divergence === 'derived_only') {
      const tyc = d.basis === 'issuer_record' ? d.move.leaves : d.tyc;
      hd.refused.set(tyc, (hd.refused.get(tyc) ?? new Map<number, CellDispositionBasis>()).set(Number(d.value), d.basis));
    } else if (d.cell === 'hip') blends.set(Number(d.ships), d.tyc);
    else if (d.basis !== 'other_star') {
      if (d.tyc === null) gl.shipsOnHip.set(d.hip, d.ships);
      else gl.ships.set(d.tyc, d.ships);
    } else {
      gl.refused.set(d.tyc, (gl.refused.get(d.tyc) ?? new Set<string>()).add(normaliseGjKey(d.ships)!));
      if (d.onto !== null) gl.ships.set(d.onto, d.ships);
    }
  }
  return { hd, gl, blends };
}
