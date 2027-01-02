// Johnson B−V resolution from Gaia DR3 photometry, the catalogue's printed
// cell, and the intrinsic spectral-class tiers. See README.md#the-ci-cascade.

import {
  RIELLO_BP_RP_MIN,
  calibratedPhotometry,
  polynomial,
  type GaiaPhotometry,
  type GatedValue,
  type PhotometryRefusal,
} from './gaia-photometry/gaia-photometry-pure';
import type { CascadeResult, CascadeRefusal, CitedValue, UniformValues } from '../cascade-result';
import { throughRelation, type StarColour, type Tycho2Colour } from './gaia-photometry/star-colour-pure';
import type { GspcColour } from './gspc-parse';
import type { PrintedHipValue } from './hip-photometry-parse-pure';
import { rielloGMinusV, type CitedPhotometry, type ClearerCatalogue } from './v-magnitude-pure';
import { sourceRowRefText, type AnySourceRowRef } from '../../util/sources/row-ref-pure';

/** Gaia DR3 documentation, Carrasco 2022 (/data/papers/index.md#gaiadr3doc) Sect. 5.5.1
 *  Table 5.9 — `G − B` as a quartic in `BP − RP`, ascending powers; a DR3-era
 *  fit Riello 2021 (/data/papers/index.md#riello2021) does not carry. Sibling of the `G − V` cubic in the same table, which is what makes
 *  their difference a published B−V rather than a composed guess. */
export const GAIA_G_MINUS_B_COEFFS = [
  0.01448, -0.6874, -0.3604, 0.06718, -0.006061,
] as const;

/** Published residual scatter of the relation above (mag). */
export const GAIA_G_MINUS_B_SIGMA = 0.0633;

/** Blue end of the `G − B` relation's stated range. It coincides with the
 *  `G − V` cubic's {@link RIELLO_BP_RP_MIN}, which is why the difference has one
 *  blue bound and not two — stated separately so a future table revision that
 *  moves one relation and not the other shows up here rather than silently
 *  widening the other's range. */
export const GAIA_G_MINUS_B_BP_RP_MIN = -0.5;

/** Red end of the `G − B` relation's stated range. Redder than
 *  {@link GAIA_G_MINUS_B_GIANT_ONLY_BP_RP} the table restricts it to M giants,
 *  and the build cannot tell a giant from a dwarf on the no-Apsis population
 *  the tier serves, so that narrower bound is what the transform gates on and
 *  this constant exists only to state what was given up. */
export const GAIA_G_MINUS_B_BP_RP_MAX = 4.0;

/** Table 5.10 note (k): past this colour `G − B = f(BP − RP)` holds for M
 *  giants only. */
export const GAIA_G_MINUS_B_GIANT_ONLY_BP_RP = 1.75;

/** `G − B` from the Table 5.9 quartic — the algebra alone, ungated. */
export function gaiaGMinusB(bpMinusRp: number): number {
  return polynomial(GAIA_G_MINUS_B_COEFFS, bpMinusRp);
}

/** Johnson B−V at a star's colour, or its refusal outside the range both
 *  relations hold over.
 *
 *  `B − V = (G − V) − (G − B)`. G cancels, so the transform is a function of
 *  colour alone — the saturation gate stays because it marks the regime the
 *  relations were fitted in, not because G enters the algebra. */
export function gaiaBMinusV({ bpMinusRp }: Pick<StarColour, 'bpMinusRp'>): GatedValue {
  const blueBound = Math.max(RIELLO_BP_RP_MIN, GAIA_G_MINUS_B_BP_RP_MIN);
  if (bpMinusRp < blueBound || bpMinusRp > GAIA_G_MINUS_B_GIANT_ONLY_BP_RP) {
    return { kind: 'refused', reason: 'colour_out_of_range' };
  }
  return { kind: 'value', value: rielloGMinusV(bpMinusRp) - gaiaGMinusB(bpMinusRp) };
}

/** Red bound on the synthetic-photometry tier, calibrated against printed
 *  `I/239` B−V over the rows carrying both: median |Δ| holds at 0.031–0.043
 *  mag out to here and breaks to 0.135 in the bin above it. The GSPC flag's
 *  own bound is 2.6, but it bounds a standardisation fit rather than the
 *  colour — README.md#why-the-gspc-tier-does-not-gate-on-the-flag.
 *
 *  There is deliberately no blue counterpart: printed reaches every catalogue
 *  row blue of the flag's own −0.5 edge, so the gate would be unreachable and
 *  would cost a measured colour on the day it wasn't (same section). */
export const GSPC_BP_RP_MAX = 3.0;

/** Johnson B−V from Gaia's synthetic photometry, or the gate that refused it.
 *
 *  Shares `calibratedPhotometry` with the relations rather than only reading
 *  the colour: the saturation bound is a statement about Gaia's CCDs, and the
 *  BP/RP spectra these magnitudes are integrated from come off the same
 *  saturated detector. The printed tier below covers all 566 of those rows. */
export function gspcBMinusV(
  photometry: GaiaPhotometry | null,
  gspc: GspcColour,
): GatedValue {
  const calibrated = calibratedPhotometry(photometry);
  if (calibrated === null) return { kind: 'refused', reason: 'uncalibrated' };
  if (calibrated.bpMinusRp > GSPC_BP_RP_MAX) {
    return { kind: 'refused', reason: 'colour_out_of_range' };
  }
  if (gspc.inValidatedRange) {
    throw new Error(
      `gspcBMinusV: ${sourceRowRefText(gspc.ref)} is inside the archive's validated range on a row this tier serves; `
      + 'the flag\'s region and the tier\'s window no longer miss each other, so the flag moved upstream '
      + '(README.md#why-the-gspc-tier-does-not-gate-on-the-flag).',
    );
  }
  return { kind: 'value', value: gspc.bMinusV };
}

export const CI_VIA_VALUES = [
  'gaia_relation',
  'printed_hip_bv',
  'gspc',
  'spectral_derived',
  'none',
] as const;

export type CiVia = (typeof CI_VIA_VALUES)[number];

/** The tiers that measure a colour, in cascade order. */
const MEASURED_CI_TIERS = ['gaia_relation', 'printed_hip_bv', 'gspc'] as const satisfies readonly CiVia[];
type MeasuredCiTier = (typeof MEASURED_CI_TIERS)[number];

/** The same tiers for a dust-dimmed star: the clearer catalogue's colours first (README.md#dust-dimmed-stars). */
const CLEARER_CI_TIERS = {
  gaia: ['gaia_relation', 'gspc', 'printed_hip_bv'],
  hipparcos: ['printed_hip_bv', 'gaia_relation', 'gspc'],
} as const satisfies Record<ClearerCatalogue, readonly MeasuredCiTier[]>;

/** Whether a B−V from this tier is observed-convention — reddened by the real
 *  Sol→star extinction, so build-time de-extinction must subtract `A_V / R_V`
 *  from it. The three measured tiers are; the spectral-class colour and the
 *  solar default `none` takes are intrinsic already. `companionCiIsObserved`
 *  gates on the same contract; getting it wrong double-counts extinction. */
export function ciIsObserved(via: CiVia): boolean {
  return (MEASURED_CI_TIERS as readonly CiVia[]).includes(via);
}

/** A candidate colour a tier did not take. `apsis_teff_renders` is the derived
 *  tier standing down for a star whose colour the shader takes from its Apsis
 *  Teff instead; that refusal cites the Apsis row. */
export type ColourIndexRefusal = CascadeRefusal<
  Exclude<CiVia, 'none'>,
  PhotometryRefusal | 'non_finite' | 'apsis_teff_renders' | 'published_teff_renders' | 'dimmed_by_dust'
>;

interface ColourIndex { readonly bMinusV: number }

type ColourIndexValues = UniformValues<Exclude<CiVia, 'gaia_relation'>, ColourIndex> & {
  readonly gaia_relation: ColourIndex & Pick<StarColour, 'tycho2Weight'>;
};

/** B−V. `none` is a row no tier colours; the record takes `SOLAR_BV_FALLBACK`. */
export type ColourIndexResolution = CascadeResult<ColourIndexValues, ColourIndexRefusal>;

/** One tier's answer before the cascade's refusals ride on it, or its refusal. */
type ColourAttempt = Omit<Extract<ColourIndexResolution, { via: 'gaia_relation' }>, 'refusals'>
  | Omit<Extract<ColourIndexResolution, { via: 'printed_hip_bv' }>, 'refusals'>
  | Omit<Extract<ColourIndexResolution, { via: 'gspc' }>, 'refusals'>
  | ColourIndexRefusal;

const refused = <T extends ColourIndexRefusal['tier'], R extends ColourIndexRefusal['reason']>(tier: T, reason: R, ref: AnySourceRowRef) => ({ tier, reason, ref });

/** One row's candidate colours, one per tier below the relation. Named rather
 *  than positional because three of them are nullable and a swap would
 *  silently reorder the cascade while still typechecking. */
export interface ColourIndexSources {
  photometry: CitedPhotometry | null;
  /** `separatedColour` of the star's own Tycho-2 entry. */
  tycho2Colour: Tycho2Colour | null;
  /** Gaia synthetic photometry for this source, or null where the pull has
   *  no row for it (9% of the request set) or only one band. */
  gspc: GspcColour | null;
  /** Printed `I/239` B−V keyed on the record's own HIP. */
  printedHipBv: PrintedHipValue | null;
  /** Non-null suppresses the derived tier — see below. */
  apsisTeff: CitedValue<number> | null;
  /** A dust-dimmed star's, drawn in place of any Apsis one; non-null suppresses the derived tier too. */
  publishedTeff: CitedValue<number> | null;
  /** `spectralClassCi`, or null where the class yields no real colour, with
   *  the rows the spectral class rests on. */
  spectralCi: { readonly value: number; readonly evidence: readonly AnySourceRowRef[] } | null;
  /** `clearerCatalogue`. */
  clearer: ClearerCatalogue | null;
}

/** B−V through the cascade: the Gaia relation, else printed `I/239` B−V, else
 *  Gaia's synthetic photometry, else — only where no Apsis Teff will override
 *  the colour downstream — the intrinsic spectral-class value, else `none`.
 *  `/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers`.
 *
 *  **Printed sits above synthetic**, which inverts the order that contract
 *  states, because the synthetic tier now runs outside the standardisation
 *  that ties it to the ground system — README.md#why-the-gspc-tier-does-not-gate-on-the-flag.
 * Every corpus row carrying both prefers printed. A dust-dimmed star's order follows `clearer`.
 *
 *  The derived tier is gated on `apsisTeff === null` because the shader reads
 *  `iTeffApsis > 0 ? Ballesteros(iTeffApsis) : iCi`: deriving a colour an
 *  Apsis star will never render is work whose only effect would be to move the
 *  routing counts. */
export function resolveColourIndex(
  { photometry, tycho2Colour, gspc, printedHipBv, apsisTeff, publishedTeff, spectralCi, clearer }: ColourIndexSources,
): ColourIndexResolution {
  const attempts: Record<MeasuredCiTier, () => ColourAttempt | null> = {
    gaia_relation: () => {
      if (photometry === null) return null;
      const transformed = throughRelation(photometry, tycho2Colour, gaiaBMinusV);
      if (transformed.kind === 'refused') return refused('gaia_relation', transformed.reason, photometry.ref);
      const { value: bMinusV, tycho2Weight, evidence } = transformed;
      return { via: 'gaia_relation', value: { bMinusV, tycho2Weight }, evidence };
    },
    printed_hip_bv: () => {
      if (printedHipBv === null) return null;
      return Number.isFinite(printedHipBv.value)
        ? { via: 'printed_hip_bv', value: { bMinusV: printedHipBv.value }, evidence: [printedHipBv.ref] }
        : refused('printed_hip_bv', 'non_finite', printedHipBv.ref);
    },
    gspc: () => {
      if (gspc === null) return null;
      const synthetic = gspcBMinusV(photometry, gspc);
      return synthetic.kind === 'value'
        ? { via: 'gspc', value: { bMinusV: synthetic.value }, evidence: [gspc.ref] }
        : refused('gspc', synthetic.reason, gspc.ref);
    },
  };
  const refusals: ColourIndexRefusal[] = [];
  const order: readonly MeasuredCiTier[] = clearer === null ? MEASURED_CI_TIERS : CLEARER_CI_TIERS[clearer];
  for (const [i, tier] of order.entries()) {
    const attempt = attempts[tier]();
    if (attempt === null) continue;
    if ('via' in attempt) {
      const outranked = MEASURED_CI_TIERS.slice(0, MEASURED_CI_TIERS.indexOf(tier)).filter((t) => order.indexOf(t) > i);
      for (const dusty of outranked.map((t) => attempts[t]())) {
        if (dusty !== null) refusals.push('via' in dusty ? refused(dusty.via, 'dimmed_by_dust', dusty.evidence[0]) : dusty);
      }
      return { ...attempt, refusals };
    }
    refusals.push(attempt);
  }
  if (spectralCi !== null) {
    if (apsisTeff === null && publishedTeff === null) return { via: 'spectral_derived', value: { bMinusV: spectralCi.value }, evidence: spectralCi.evidence, refusals };
    refusals.push(publishedTeff !== null
      ? refused('spectral_derived', 'published_teff_renders', publishedTeff.ref) : refused('spectral_derived', 'apsis_teff_renders', apsisTeff!.ref));
  }
  return { via: 'none', refusals };
}
