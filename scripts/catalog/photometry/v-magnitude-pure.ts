// Johnson V resolution from Gaia DR3 photometry, printed Hipparcos V,
// Tycho-2's BT/VT and Gliese's printed Vmag. See README.md.

import {
  RIELLO_BP_RP_MAX,
  RIELLO_BP_RP_MIN,
  calibratedPhotometry,
  polynomial,
  type GaiaPhotometry,
  type GatedValue,
  type PhotometryRefusal,
} from './gaia-photometry/gaia-photometry-pure';
import type { CascadeResult, CascadeRefusal, UniformValues } from '../cascade-result';
import { lookupGliese, type GlieseIndex } from '../gliese-parse-pure';
import { printedByHip, type PrintedHipValue } from './hip-photometry-parse-pure';
import { throughRelation, type StarColour, type Tycho2Colour } from './gaia-photometry/star-colour-pure';
import type { DustDimmed } from '../parse/gcvs/dust-dimmed-source';
import { middleOf } from '../parse/gcvs/gcvs-parse';
import type { GcvsLight } from '../parse/gcvs/gcvs-light-pure';
import type { Tycho2Row } from '../tycho2-parse';
import type { AnySourceRowRef } from '../../util/sources/row-ref-pure';

/** Riello 2021 (/data/papers/index.md#riello2021) App. C,
 *  Table C.2 — `G − V` as a cubic in `BP − RP`. Ascending powers. The DR3 photometry is unchanged from EDR3, so the EDR3 calibration
 *  is the one that applies. */
export const RIELLO_G_MINUS_V_COEFFS = [
  -0.02704, 0.01424, -0.2156, 0.01426,
] as const;

/** Published residual scatter of the relation above (mag). Not applied — kept
 *  so a consumer weighing transformed against printed V has the published
 *  uncertainty rather than a guess. */
export const RIELLO_G_MINUS_V_SIGMA = 0.03017;

/** ESA 1997 (/data/papers/index.md#esa1997) SP-1200 Sect. 1.3's linear
 *  reduction of Tycho `VT` to Johnson `V`, `V = VT − 0.090·(BT−VT)`, published
 *  over −0.2 < `BT−VT` < 1.8. The MIN/MAX below are wider than that, with no
 *  recorded source (open: README.md#the-tycho-2-tier-runs-outside-its-published-colour-range),
 *  and {@link tycho2VMagnitude} counts rows outside them rather than gating. */
export const TYCHO2_V_FROM_VT_COEFF = 0.090;
export const TYCHO2_BT_MINUS_VT_MIN = -0.25;
export const TYCHO2_BT_MINUS_VT_MAX = 2.0;

/** The cascade's printed tiers, in cascade order — the one statement of that
 *  order. Each publishes one magnitude per catalogue entry, which is why every
 *  one of them is a system blend (`vTierIsSystemBlend`). */
export const PRINTED_V_TIERS = ['printed_hip', 'tycho2', 'gliese'] as const;
export type PrintedVVia = (typeof PRINTED_V_TIERS)[number];

export function isPrintedVVia(via: string | null): via is PrintedVVia {
  return (PRINTED_V_TIERS as readonly (string | null)[]).includes(via);
}

export const V_VIA_VALUES = ['gaia_riello', ...PRINTED_V_TIERS, 'gcvs_max', 'gcvs_middle', 'published', 'curated', 'none'] as const;
export type VVia = (typeof V_VIA_VALUES)[number];

/** The Riello relation refusing the row's Gaia photometry, or a dust-dimmed star's fainter reading. */
export type VMagnitudeRefusal = CascadeRefusal<'gaia_riello', PhotometryRefusal> | CascadeRefusal<DustFreeTier, 'dimmed_by_dust' | 'published_level_stated'>;

/** The readings a dust-dimmed star's V is the brightest of: README.md#dust-dimmed-stars. */
type DustFreeTier = 'gaia_riello' | 'printed_hip' | 'gcvs_max';

interface VMagnitude { readonly vMag: number }

type VMagnitudeValues = UniformValues<Exclude<VVia, 'tycho2' | 'gaia_riello' | 'printed_hip'>, VMagnitude> & {
  readonly gaia_riello: VMagnitude & Pick<StarColour, 'tycho2Weight'>;
  /** Why it answered: a dust-dimmed star's brightest reading, or the Gaia relation not applying. */
  readonly printed_hip: VMagnitude & { readonly brightestOfDustDimmed: boolean };
  readonly tycho2: VMagnitude & Pick<Tycho2VResolution, 'outsideRange'>;
};

/** Johnson V. `none` is a row no tier lights — a /docs/catalog-driver.md#61-record-parity park. */
export type VMagnitudeResolution = CascadeResult<VMagnitudeValues, VMagnitudeRefusal>;

/** A Gaia photometry row with the source row it was read from. */
export type CitedPhotometry = GaiaPhotometry & { readonly ref: AnySourceRowRef };

export interface VMagnitudeSources {
  photometry: CitedPhotometry | null;
  /** `separatedColour` of the star's own Tycho-2 entry. */
  tycho2Colour: Tycho2Colour | null;
  printed: PrintedV | null;
  /** The record's curated V (`../record/curated-records.ts`). */
  curatedV: number | null;
  gcvsLight: GcvsLight | null;
}

/** `G − V` from the Riello cubic — the algebra alone, ungated. Callers want
 *  {@link rielloVMagnitude}, which applies the relation's validity range. */
export function rielloGMinusV(bpMinusRp: number): number {
  return polynomial(RIELLO_G_MINUS_V_COEFFS, bpMinusRp);
}

/** Johnson V transformed from a Gaia photometry row, or the gate that refused
 *  it: a band missing or non-finite, or G below the saturation bound
 *  (`uncalibrated`), or the colour outside the published range. */
export function rielloVMagnitude(photometry: GaiaPhotometry): GatedValue {
  const calibrated = calibratedPhotometry(photometry);
  return calibrated === null ? { kind: 'refused', reason: 'uncalibrated' } : rielloVAtColour(calibrated);
}

function rielloVAtColour({ gMag, bpMinusRp }: Pick<StarColour, 'gMag' | 'bpMinusRp'>): GatedValue {
  if (bpMinusRp < RIELLO_BP_RP_MIN || bpMinusRp > RIELLO_BP_RP_MAX) {
    return { kind: 'refused', reason: 'colour_out_of_range' };
  }
  return { kind: 'value', value: gMag - rielloGMinusV(bpMinusRp) };
}

export interface Tycho2VResolution {
  /** Johnson V, or null where the row carries fewer than both bands. */
  v: number | null;
  /** Whether `BT−VT` sat outside the range ESA 1997
   *  (/data/papers/index.md#esa1997) SP-1200 publishes the reduction
   *  over. The transform runs anyway — nothing below this tier could serve
   *  the row, and V is a membership gate, so gating would cost it its record
   *  (README.md#the-tycho-2-tier-runs-outside-its-published-colour-range).
   *  Its own lineage code, so an upstream shift is reviewed. */
  outsideRange: boolean;
}

/** Johnson V reduced from a Tycho-2 row's `BT`/`VT`, with the colour-range
 *  verdict the count needs — one read of the two bands, not two. */
export function tycho2VMagnitude(
  btMag: number | null,
  vtMag: number | null,
): Tycho2VResolution {
  if (
    btMag === null || vtMag === null
    || !Number.isFinite(btMag) || !Number.isFinite(vtMag)
  ) {
    return { v: null, outsideRange: false };
  }
  const colour = btMag - vtMag;
  return {
    v: vtMag - TYCHO2_V_FROM_VT_COEFF * colour,
    outsideRange:
      colour < TYCHO2_BT_MINUS_VT_MIN || colour > TYCHO2_BT_MINUS_VT_MAX,
  };
}

/** What each printed tier is keyed on: a HIP, a TYC, a GJ cell. */
interface PrintedVKey {
  printed_hip: number;
  tycho2: string;
  gliese: string;
}

/** Every printed tier bound to its parsed table. One bundle covering all three,
 *  because a site supplying only some of them silently narrows a binding gate
 *  to evidence the other side can still see (`/docs/catalog-driver.md#4-how-hd-reaches-gaia`). */
export type PrintedVLookups = {
  readonly [V in PrintedVVia]: (key: PrintedVKey[V]) => PrintedVAnswer[V] | null;
};

/** What a tier answers for one key, citing the row it read. Tycho-2's
 *  reduction also says whether BT − VT sat outside the published range, which
 *  only that tier can know. */
interface PrintedVAnswer {
  printed_hip: { vMag: number; ref: AnySourceRowRef };
  tycho2: { vMag: number; ref: AnySourceRowRef; outsideRange: boolean };
  gliese: { vMag: number; ref: AnySourceRowRef };
}

/** The keys a row offers each printed tier. */
export type PrintedVKeys = { readonly [V in PrintedVVia]: Iterable<PrintedVKey[V]> };

/** The printed V a row resolved to, the tier that supplied it, and the key
 *  that tier answered on. */
export type PrintedV = {
  [V in PrintedVVia]: { vVia: V; key: PrintedVKey[V] } & PrintedVAnswer[V];
}[PrintedVVia];

export function printedVLookups(
  hipVMag: ReadonlyMap<number, PrintedHipValue>,
  tycho2: ReadonlyMap<string, Pick<Tycho2Row, 'btMag' | 'vtMag' | 'ref'>>,
  gliese: GlieseIndex,
): PrintedVLookups {
  return {
    printed_hip: (hip) => {
      const printed = printedByHip(hipVMag, hip);
      return printed === null ? null : { vMag: printed.value, ref: printed.ref };
    },
    tycho2: (tyc) => {
      const row = tycho2.get(tyc);
      if (row === undefined) return null;
      const { v, outsideRange } = tycho2VMagnitude(row.btMag, row.vtMag);
      return v === null ? null : { vMag: v, ref: row.ref, outsideRange };
    },
    gliese: (gj) => {
      const row = lookupGliese(gliese, gj);
      return row === null || row.vMag === null ? null : { vMag: row.vMag, ref: row.ref };
    },
  };
}

function brightestOnTier<V extends PrintedVVia>(
  vVia: V, keys: PrintedVKeys, lookups: PrintedVLookups,
): PrintedV | null {
  let best: (PrintedVAnswer[V] & { key: PrintedVKey[V] }) | null = null;
  for (const key of keys[vVia]) {
    const a = lookups[vVia](key);
    if (a !== null && Number.isFinite(a.vMag) && (best === null || a.vMag < best.vMag)) {
      best = { ...a, key };
    }
  }
  return best === null ? null : ({ vVia, ...best } as PrintedV);
}

/** The first printed tier that answers for any of a row's keys, in
 *  `PRINTED_V_TIERS` order — the V cascade's printed tiers and both binding
 *  gates read a printed V through this alone.
 *
 *  **Lists, not cells.** A record states one key per tier, but an overlay
 *  entry is keyed on a Gaia source that several HIPs or Tycho entries may route
 *  to, and the brightest of them is the one saturation is a property of. */
export function printedV(keys: PrintedVKeys, lookups: PrintedVLookups): PrintedV | null {
  for (const vVia of PRINTED_V_TIERS) {
    const found = brightestOnTier(vVia, keys, lookups);
    if (found !== null) return found;
  }
  return null;
}

function gaiaReading({ photometry, tycho2Colour }: Pick<VMagnitudeSources, 'photometry' | 'tycho2Colour'>) {
  if (photometry === null) return null;
  const transformed = throughRelation(photometry, tycho2Colour, rielloVAtColour);
  if (transformed.kind === 'refused') return { kind: 'refused', reason: transformed.reason, ref: photometry.ref } as const;
  const { value: vMag, tycho2Weight, evidence } = transformed;
  return { kind: 'value', reading: { via: 'gaia_riello', value: { vMag, tycho2Weight }, evidence } } as const;
}

/** Every reading of a dust-dimmed star's own light, the least dimmed first; Gaia's, then Hipparcos's, ahead on a tie. */
function dustDimmedReadings(gaia: ReturnType<typeof gaiaReading>, printed: PrintedV | null, { maxV }: DustDimmed) {
  return [
    ...(gaia?.kind === 'value' ? [gaia.reading] : []),
    ...(printed?.vVia === 'printed_hip' ? [{ via: 'printed_hip', value: { vMag: printed.vMag, brightestOfDustDimmed: true }, evidence: [printed.ref] } as const] : []),
    ...(maxV === null ? [] : [{ via: 'gcvs_max', value: { vMag: maxV.value }, evidence: [maxV.ref] } as const]),
  ].sort((a, b) => a.value.vMag - b.value.vMag);
}

/** The catalogue that read a dust-dimmed star brighter, so through less dust; null for every other star and where neither read it. */
export type ClearerCatalogue = 'gaia' | 'hipparcos';
export function clearerCatalogue({ photometry, tycho2Colour, printed, gcvsLight }: VMagnitudeSources): ClearerCatalogue | null {
  if (gcvsLight?.kind !== 'dust-dimmed') return null;
  for (const { via } of dustDimmedReadings(gaiaReading({ photometry, tycho2Colour }), printed, gcvsLight)) {
    if (via !== 'gcvs_max') return via === 'gaia_riello' ? 'gaia' : 'hipparcos';
  }
  return null;
}

/** V through the cascade: Riello-transformed Gaia photometry, else the
 *  printed V `printedV` resolved, else curated. Tier rationale — why the bright
 *  tier is a condition rather than a magnitude cut, and why there is no SIMBAD
 *  tier — in README.md#the-v-cascade. A dust-dimmed star takes its published
 *  level, else the brightest of its readings, first (README.md#dust-dimmed-stars);
 *  a pulsating one the middle of its GCVS range (README.md#pulsating-stars). */
export function resolveVMagnitude(
  { photometry, tycho2Colour, printed, curatedV, gcvsLight }: VMagnitudeSources,
): VMagnitudeResolution {
  if (gcvsLight?.kind === 'pulsating') {
    const { value: range, ref } = gcvsLight.vRange;
    return { via: 'gcvs_middle', value: { vMag: middleOf(range) }, evidence: [ref], refusals: [] };
  }
  const refusals: VMagnitudeRefusal[] = [];
  const gaia = gaiaReading({ photometry, tycho2Colour });
  if (gaia?.kind === 'refused') refusals.push({ tier: 'gaia_riello', reason: gaia.reason, ref: gaia.ref });
  if (gcvsLight?.kind === 'dust-dimmed') {
    const readings = dustDimmedReadings(gaia, printed, gcvsLight);
    const stated = gcvsLight.published.v_mag;
    if (stated !== undefined) {
      refusals.push(...readings.map(({ via, evidence }) => ({ tier: via, reason: 'published_level_stated', ref: evidence[0] } as const)));
      return { via: 'published', value: { vMag: stated.value }, evidence: [stated.ref], refusals };
    }
    const [brightest, ...dimmer] = readings;
    if (brightest !== undefined) {
      refusals.push(...dimmer.map(({ via, evidence }) => ({ tier: via, reason: 'dimmed_by_dust', ref: evidence[0] } as const)));
      return { ...brightest, refusals };
    }
  }
  if (gaia?.kind === 'value') return { ...gaia.reading, refusals };
  if (printed !== null) {
    const evidence = [printed.ref];
    switch (printed.vVia) {
      case 'printed_hip': return { via: 'printed_hip', value: { vMag: printed.vMag, brightestOfDustDimmed: false }, evidence, refusals };
      case 'tycho2': return { via: 'tycho2', value: { vMag: printed.vMag, outsideRange: printed.outsideRange }, evidence, refusals };
      case 'gliese': return { via: 'gliese', value: { vMag: printed.vMag }, evidence, refusals };
    }
  }
  if (curatedV !== null && Number.isFinite(curatedV)) {
    return { via: 'curated', value: { vMag: curatedV }, evidence: [], refusals };
  }
  return { via: 'none', refusals };
}

/** Whether a V from this tier is the whole SYSTEM's blended magnitude — every
 *  component the source catalogue failed to resolve, summed into one value.
 *  True for the printed tiers, GCVS's and a published level; `null` is a record no cascade ran on (a
 *  minted companion), per-component by construction. Which tiers blend and
 *  why: README.md#which-tiers-give-a-system-blend--vtierissystemblend.
 *
 *  Subtracting a companion's flux from a record double-counts unless gated on
 *  this — ../companions/post-passes/README.md#anchor-flux-conservation. */
export function vTierIsSystemBlend(via: VVia | null): boolean {
  return isPrintedVVia(via) || via === 'gcvs_max' || via === 'gcvs_middle' || via === 'published';
}
