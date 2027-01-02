// Tokovinin's Multiple Star Catalogue: its three tables, the label → WDS token map, and the lookups Stages 2/4/6 join on.

import { DAYS_PER_JULIAN_YEAR } from '../../../src/astro-core/astronomy-constants';
import { plausibleTruncatedJd, yearElseTruncatedJd } from '../epochs-pure';
import { positivePair, velocityAmplitudes, type VelocityAmplitudes } from './velocity-amplitudes-pure';
import { applyCellSets, evidenceOf } from '../../util/tsv/cell-corrections-pure';
import { readTable } from '../../util/tsv/table-pure';
import type { Declared } from '../../util/sources/source';
import { withGroupOrigins, type GroupRowRef, type LinedRow, type RowKeyed } from '../../util/sources/row-ref-pure';
import {
  childComponentTokens, componentKey, isComponentToken, tokenLetters, type ComponentKey,
} from '../component-tokens-pure';

export interface MscSystemRow {
  readonly wdsId: string;
  readonly prim: string;
  readonly sec: string;
  readonly parent: string;
  readonly periodDays: number | null;
  readonly obsType: string;
  readonly vmag1: number | null;
  readonly spt1: string;
  readonly vmag2: number | null;
  readonly spt2: string;
  readonly masses: MscPairMasses | null;
}

/** Both positive, neither a lower limit: /data/msc/README.md#mass-codes */
export interface MscPairMasses {
  readonly priMsun: number;
  readonly secMsun: number;
}

/** What one MSC row states of a pair's masses, and which orbit it says it of. */
export interface MscMassRow<T> {
  /** The pair's sides as WDS tokens, or the MSC's own label where it maps to none. */
  readonly sides: readonly [primary: string, secondary: string];
  readonly periodDays: number | null;
  readonly states: T;
}

export interface MscSystemMasses {
  readonly velocities: readonly MscMassRow<MscOrbitRow & { readonly velocities: VelocityAmplitudes }>[];
  readonly masses: readonly MscMassRow<MscPairMasses>[];
}

/** One MSC orbit. `t0` carries no unit flag: a Besselian year (read as
 *  Julian, ../orbits/README.md#year-form-epochs) for visual
 *  orbits, JD − 2,400,000 for spectroscopic ones (`mscT0Jd` tells them apart). */
export interface MscOrbitRow {
  /** Every row of the file sharing this row's wds_id and syst. */
  readonly origin: GroupRowRef<MscOrbitKey>;
  readonly wdsId: string;
  /** The pair label, `"Aa,Ab"`. */
  readonly syst: string;
  readonly per: number | null;
  readonly perUnit: string;
  readonly t0: number | null;
  readonly e: number | null;
  readonly a: MscSemimajorAxis | null;
  readonly nodeDeg: number | null;
  readonly longpDeg: number | null;
  readonly inclDeg: number | null;
  readonly velocities: VelocityAmplitudes | null;
  readonly note: string;
}

/** A row whose note opens `DR3 ` or `NSS ` restates a Gaia DR3 two-body
 *  solution, so its a is the photocentre's a0, never the relative orbit's:
 *  ../orbits/README.md#what-each-route-decides */
export interface MscSemimajorAxis {
  readonly arcsec: number;
  readonly of: 'relative' | 'photocentre';
}

const GAIA_DR3_NOTE_PREFIXES = ['DR3 ', 'NSS '] as const;

export function mscSemimajorAxis(arcsec: number | null, note: string): MscSemimajorAxis | null {
  if (arcsec === null) return null;
  return { arcsec, of: GAIA_DR3_NOTE_PREFIXES.some((p) => note.startsWith(p)) ? 'photocentre' : 'relative' };
}

export type MscOrbitKey = Pick<MscOrbitRow, 'wdsId' | 'syst'>;

/** One per-component row; its top-level labels already follow WDS. */
export interface MscComponentRow {
  readonly wdsId: string;
  readonly comp: string;
  readonly spt: string;
  readonly vmag: number | null;
}

/** An MSC orbit set keyed by the WDS tokens of its pair, in the pair's own
 *  (primary, secondary) order. */
export interface MscPairOrbits {
  readonly wdsId: string;
  readonly primary: string;
  readonly secondary: string;
  /** Every edition of the pair's orbit, in file order. */
  readonly rows: readonly MscOrbitRow[];
}

export interface MscPairMags {
  readonly vmagPri: number | null;
  readonly vmagSec: number | null;
}

export interface MscLookup {
  readonly orbitsByPair: ReadonlyMap<MscPairKey, MscPairOrbits>;
  readonly pairMags: ReadonlyMap<MscPairKey, MscPairMags>;
  /** By WDS id: every row stating velocities or masses, its labels mapped or not. */
  readonly massesBySystem: ReadonlyMap<string, MscSystemMasses>;
  /** The MK type of one component. */
  readonly spectByComp: ReadonlyMap<ComponentKey, string>;
  readonly nOrbitsUnmapped: number;
}

/** A `parent` with no enclosing component: `*` is the system root; `t` and
 *  `X` mark ties whose sides carry WDS-consistent labels directly. */
export const MSC_ROOT_PARENT_LABELS: ReadonlySet<string> = new Set(['*', 't', 'X', '']);

/** A year reading is at most this; a larger `t0` can only be a truncated JD. */
export const MSC_T0_YEAR_MAX = 3000.0;
/** `Mass2` of a single-lined binary is only the least it can be. */
export const MSC_MINIMUM_MASS_CODE = 'm';
declare const MSC_PAIR: unique symbol;
/** An MSC pair by the WDS tokens of its sides, in order. */
export type MscPairKey = string & { readonly [MSC_PAIR]: true };

export function mscPairKey(wdsId: string, primary: string, secondary: string): MscPairKey {
  return `${wdsId}\t${primary}\t${secondary}` as MscPairKey;
}

function orEmpty(v: string | null): string {
  return v ?? '';
}

export function parseMscSystems(text: string, from: Declared): MscSystemRow[] {
  const out: MscSystemRow[] = [];
  const columns = ['wds_id', 'prim', 'sec', 'parent', 'obs_type', 'vmag1', 'spt1', 'vmag2', 'spt2', 'per', 'per_unit', 'mass1_msun', 'mass1_code', 'mass2_msun', 'mass2_code'] as const;
  for (const row of readTable({ ...from, columns }, text)) {
    const wdsId = row.text('wds_id');
    const prim = row.text('prim');
    const sec = row.text('sec');
    if (wdsId === null || prim === null || sec === null) continue;
    const lowerLimit = [row.text('mass1_code'), row.text('mass2_code')].includes(MSC_MINIMUM_MASS_CODE);
    const masses = lowerLimit ? null : positivePair(row.float('mass1_msun'), row.float('mass2_msun'));
    out.push({
      wdsId, prim, sec,
      parent: orEmpty(row.text('parent')),
      periodDays: daysOf(row.float('per'), orEmpty(row.text('per_unit'))),
      obsType: orEmpty(row.text('obs_type')),
      vmag1: row.float('vmag1'),
      spt1: orEmpty(row.text('spt1')),
      vmag2: row.float('vmag2'),
      spt2: orEmpty(row.text('spt2')),
      masses: masses && { priMsun: masses[0], secMsun: masses[1] },
    });
  }
  return out;
}

export function parseMscOrbits(text: string, from: Declared & RowKeyed<MscOrbitKey, 'group'>): MscOrbitRow[] {
  const out: LinedRow<Omit<MscOrbitRow, 'origin'>, MscOrbitKey>[] = [];
  const columns = [
    'wds_id', 'syst', 'per', 'per_unit', 't0', 'e', 'a_arcsec', 'node_deg', 'longp_deg', 'incl_deg', 'k1_kms', 'k2_kms', 'note',
  ] as const;
  for (const row of readTable({ ...from, columns }, text)) {
    const wdsId = row.text('wds_id');
    const syst = row.text('syst');
    if (wdsId === null || syst === null) continue;
    const note = orEmpty(row.text('note'));
    out.push({ line: row.line, key: { wdsId, syst }, row: {
      wdsId, syst,
      per: row.float('per'),
      perUnit: orEmpty(row.text('per_unit')),
      t0: row.float('t0'),
      e: row.float('e'),
      a: mscSemimajorAxis(row.float('a_arcsec'), note),
      nodeDeg: row.float('node_deg'),
      longpDeg: row.float('longp_deg'),
      inclDeg: row.float('incl_deg'),
      velocities: velocityAmplitudes(row.float('k1_kms'), row.float('k2_kms')),
      note,
    } });
  }
  return withGroupOrigins(from, out);
}

export interface MscVelocityCorrection {
  /** The corrected row, as `velocityRowKey` keys it. */
  readonly key: string;
  readonly printed: VelocityAmplitudes;
  readonly velocities: VelocityAmplitudes;
}

/** One printed orbit: a pair's editions differ in period. */
function velocityRowKey(wdsId: string, syst: string, per: number | null): string {
  return `${wdsId}/${syst}/${per ?? ''}`;
}

export function parseMscVelocityCorrections(text: string, from: Declared): MscVelocityCorrection[] {
  const out: MscVelocityCorrection[] = [];
  for (const row of readTable({ ...from, columns: ['wds_id', 'syst', 'per', 'printed_k1_kms', 'printed_k2_kms', 'k1_kms', 'k2_kms', 'evidence'] as const, comments: true }, text)) {
    const key = velocityRowKey(row.requiredText('wds_id'), row.requiredText('syst'), row.float('per'));
    evidenceOf(row, 'evidence', key);
    const pair = (k1: 'k1_kms' | 'printed_k1_kms', k2: 'k2_kms' | 'printed_k2_kms'): VelocityAmplitudes => (
      velocityAmplitudes(row.float(k1), row.float(k2)) ?? row.fail(`row ${key} states no pair of positive velocities`));
    out.push({ key, printed: pair('printed_k1_kms', 'printed_k2_kms'), velocities: pair('k1_kms', 'k2_kms') });
  }
  return out;
}

const VELOCITY_CELLS = { k1_kms: 'k1Kms', k2_kms: 'k2Kms' } as const satisfies Record<string, keyof VelocityAmplitudes>;

/** /scripts/util/tsv/README.md#cell-corrections */
export function applyMscVelocityCorrections(
  rows: readonly MscOrbitRow[], corrections: readonly MscVelocityCorrection[], { file }: Declared,
): MscOrbitRow[] {
  const stated = (r: MscOrbitRow): VelocityAmplitudes => {
    if (r.velocities === null) throw new Error(`${file}: row ${velocityRowKey(r.wdsId, r.syst, r.per)} corrects an orbit stating no velocities`);
    return r.velocities;
  };
  const cells = Object.keys(VELOCITY_CELLS) as (keyof typeof VELOCITY_CELLS)[];
  return applyCellSets(
    rows,
    corrections.flatMap(({ key, printed, velocities }) => cells.map((cell) => ({
      key, cell, was: String(printed[VELOCITY_CELLS[cell]]), value: String(velocities[VELOCITY_CELLS[cell]]),
    }))),
    {
      file, target: 'MSC orbit',
      keyOf: (r) => velocityRowKey(r.wdsId, r.syst, r.per),
      get: (r, cell) => String(stated(r)[VELOCITY_CELLS[cell]]),
      with: (r, cell, value) => ({ ...r, velocities: { ...stated(r), [VELOCITY_CELLS[cell]]: Number(value) } }),
    },
  );
}

export function parseMscComponents(text: string, from: Declared): MscComponentRow[] {
  const out: MscComponentRow[] = [];
  for (const row of readTable({ ...from, columns: ['wds_id', 'comp', 'spt', 'vmag'] as const }, text)) {
    const wdsId = row.text('wds_id');
    const comp = row.text('comp');
    if (wdsId === null || comp === null) continue;
    out.push({ wdsId, comp, spt: orEmpty(row.text('spt')), vmag: row.float('vmag') });
  }
  return out;
}

/** A label that is a valid WDS token as written: one component (`A`, `Aa`,
 *  `Aa1`) or an all-caps compound (`AB`). A union label like `Aab` is not. */
function isWdsShaped(label: string): boolean {
  return label !== '' && (isComponentToken(label) || (label.length >= 2 && /^[A-Z]+$/.test(label)));
}

function isSubset(inner: ReadonlySet<string>, outer: ReadonlySet<string>): boolean {
  for (const l of inner) if (!outer.has(l)) return false;
  return true;
}

/** One system's MSC label → WDS token map, walked top-down. Root sides map to
 *  themselves; a pair subdividing a mapped component takes that component's
 *  WDS child tokens positionally (`Aab,Ac` under `A` → Aa, Ab); a pair
 *  subdividing a compound keeps sides that are the compound's own letters.
 *  A side no rule fits stays unmapped, and its subtree with it. */
export function mapMscLabels(pairRows: readonly MscSystemRow[]): Map<string, string> {
  const mapping = new Map<string, string>();
  const setDefault = (label: string, token: string): void => {
    if (!mapping.has(label)) mapping.set(label, token);
  };
  let pending = [...pairRows];
  while (pending.length > 0) {
    const remaining: MscSystemRow[] = [];
    let progressed = false;
    for (const row of pending) {
      const base = mapping.get(row.parent);
      if (MSC_ROOT_PARENT_LABELS.has(row.parent)) {
        for (const side of [row.prim, row.sec]) if (isWdsShaped(side)) setDefault(side, side);
      } else if (base !== undefined) {
        if (isComponentToken(base)) {
          const children = childComponentTokens(base);
          if (children !== null) {
            setDefault(row.prim, children[0]);
            setDefault(row.sec, children[1]);
          }
        } else {
          const baseLetters = tokenLetters(base);
          for (const side of [row.prim, row.sec]) {
            if (isWdsShaped(side) && isSubset(tokenLetters(side), baseLetters)) setDefault(side, side);
          }
        }
      } else {
        remaining.push(row);
        continue;
      }
      progressed = true;
    }
    if (!progressed) break;
    pending = remaining;
  }
  return mapping;
}

function massesBySystem(
  systems: readonly MscSystemRow[], orbits: readonly MscOrbitRow[], tokenOf: (wdsId: string, label: string) => string | undefined,
): Map<string, MscSystemMasses> {
  const out = new Map<string, { velocities: MscSystemMasses['velocities'][number][]; masses: MscMassRow<MscPairMasses>[] }>();
  const of = (wdsId: string) => {
    const entry = out.get(wdsId) ?? { velocities: [], masses: [] };
    out.set(wdsId, entry);
    return entry;
  };
  const sidesOf = (wdsId: string, primary: string, secondary: string) =>
    [tokenOf(wdsId, primary) ?? primary, tokenOf(wdsId, secondary) ?? secondary] as const;
  for (const { wdsId, prim, sec, periodDays, masses } of systems) {
    if (masses !== null) of(wdsId).masses.push({ sides: sidesOf(wdsId, prim, sec), periodDays, states: masses });
  }
  for (const row of orbits) {
    const { velocities } = row;
    const [primary, secondary, ...rest] = row.syst.split(',').map((l) => l.trim());
    if (velocities === null || secondary === undefined || rest.length > 0) continue;
    of(row.wdsId).velocities.push({ sides: sidesOf(row.wdsId, primary, secondary), periodDays: mscPeriodDays(row), states: { ...row, velocities } });
  }
  return out;
}

export function buildMscLookup(
  systems: readonly MscSystemRow[],
  orbits: readonly MscOrbitRow[],
  components: readonly MscComponentRow[],
): MscLookup {
  const systemsByWds = new Map<string, MscSystemRow[]>();
  for (const row of systems) {
    const list = systemsByWds.get(row.wdsId);
    if (list) list.push(row);
    else systemsByWds.set(row.wdsId, [row]);
  }
  const labelMaps = new Map<string, Map<string, string>>();
  for (const [wdsId, rows] of systemsByWds) labelMaps.set(wdsId, mapMscLabels(rows));
  const tokenOf = (wdsId: string, label: string): string | undefined => labelMaps.get(wdsId)?.get(label);

  const orbitsByPair = new Map<MscPairKey, { wdsId: string; primary: string; secondary: string; rows: MscOrbitRow[] }>();
  let nOrbitsUnmapped = 0;
  for (const row of orbits) {
    const parts = row.syst.split(',');
    const primary = parts.length === 2 ? tokenOf(row.wdsId, parts[0].trim()) : undefined;
    const secondary = parts.length === 2 ? tokenOf(row.wdsId, parts[1].trim()) : undefined;
    if (primary === undefined || secondary === undefined || primary === secondary) {
      nOrbitsUnmapped++;
      continue;
    }
    const key = mscPairKey(row.wdsId, primary, secondary);
    const entry = orbitsByPair.get(key);
    if (entry) entry.rows.push(row);
    else orbitsByPair.set(key, { wdsId: row.wdsId, primary, secondary, rows: [row] });
  }

  const pairMags = new Map<MscPairKey, MscPairMags>();
  const spectByComp = new Map<ComponentKey, string>();
  for (const row of systems) {
    const primary = tokenOf(row.wdsId, row.prim);
    const secondary = tokenOf(row.wdsId, row.sec);
    if (primary === undefined || secondary === undefined) continue;
    const key = mscPairKey(row.wdsId, primary, secondary);
    if ((row.vmag1 !== null || row.vmag2 !== null) && !pairMags.has(key)) {
      pairMags.set(key, { vmagPri: row.vmag1, vmagSec: row.vmag2 });
    }
    for (const [token, spt] of [[primary, row.spt1], [secondary, row.spt2]] as const) {
      const compKey = componentKey(row.wdsId, token);
      if (spt && isComponentToken(token) && !spectByComp.has(compKey)) spectByComp.set(compKey, spt);
    }
  }
  for (const row of components) {
    if (row.spt && isComponentToken(row.comp)) spectByComp.set(componentKey(row.wdsId, row.comp), row.spt);
  }
  return { orbitsByPair, pairMags, massesBySystem: massesBySystem(systems, orbits, tokenOf), spectByComp, nOrbitsUnmapped };
}

/** `per` in days; null for an unknown unit or a non-positive period — no
 *  orbit beats one at the wrong time scale. */
export function mscPeriodDays(row: MscOrbitRow): number | null {
  return daysOf(row.per, row.perUnit);
}

/** The MSC's four period units (/data/msc/README.md). */
const DAYS_PER_UNIT = new Map([
  ['d', 1], ['y', DAYS_PER_JULIAN_YEAR], ['k', 1e3 * DAYS_PER_JULIAN_YEAR], ['M', 1e6 * DAYS_PER_JULIAN_YEAR],
]);

function daysOf(per: number | null, unit: string): number | null {
  const days = DAYS_PER_UNIT.get(unit);
  return per === null || per <= 0.0 || days === undefined ? null : per * days;
}

/** MSC's periastron epoch as an absolute JD: a plausible year through the
 *  J2000 anchor, otherwise a truncated JD; null when neither reading is. */
export function mscT0Jd(t0: number | null): number | null {
  if (t0 === null) return null;
  return t0 <= MSC_T0_YEAR_MAX ? yearElseTruncatedJd(t0) : plausibleTruncatedJd(t0);
}

/** P, T and e present, and ω unless the fit is exactly circular — the
 *  elements an orbit needs to animate (Stage 6 supplies a circular ω). */
export function mscRenderable(row: MscOrbitRow): boolean {
  return mscPeriodDays(row) !== null
    && mscT0Jd(row.t0) !== null
    && row.e !== null
    && (row.longpDeg !== null || row.e === 0.0);
}
