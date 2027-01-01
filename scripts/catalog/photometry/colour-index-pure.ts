// Johnson B−V resolution from Gaia DR3 photometry, the catalogue's printed
// cell, and the intrinsic spectral-class tiers. See README.md#the-ci-cascade.

import {
  calibratedPhotometry,
  polynomial,
  type GaiaPhotometry,
  type GatedValue,
  type PhotometryRefusal,
} from './gaia-photometry/gaia-photometry-pure';
import type { CascadeResult, CascadeRefusal, CitedValue, UniformValues } from '../cascade-result';
import { starColour, type StarColour } from './gaia-photometry/star-colour-pure';
import type { GspcColour } from './gspc-parse';
import type { PrintedHipValue } from './hip-photometry-parse-pure';
import { RIELLO_BP_RP_MIN, rielloGMinusV, type CitedPhotometry } from './v-magnitude-pure';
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

/** Johnson B−V transformed from a Gaia photometry row, or the gate that
 *  refused it: a band missing or non-finite, or G below the saturation bound
 *  (`uncalibrated`), or the colour outside the range both relations hold over.
 *
 *  `B − V = (G − V) − (G − B)`. G cancels, so the transform is a function of
 *  colour alone — the saturation gate stays because it marks the regime the
 *  relations were fitted in, not because G enters the algebra. */
export function gaiaBMinusV(photometry: GaiaPhotometry): GatedValue {
  return relationBMinusV(calibratedPhotometry(photometry));
}

function relationBMinusV(star: Pick<StarColour, 'bpMinusRp'> | null): GatedValue {
  if (star === null) return { kind: 'refused', reason: 'uncalibrated' };
  const { bpMinusRp } = star;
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

const CI_VIA_VALUES = [
  'gaia_relation',
  'printed_hip_bv',
  'gspc',
  'spectral_derived',
  'none',
] as const;

export type CiVia = (typeof CI_VIA_VALUES)[number];

/** Whether a B−V from this tier is observed-convention — reddened by the real
 *  Sol→star extinction, so build-time de-extinction must subtract `A_V / R_V`
 *  from it. The three measured tiers are; the spectral-class colour and the
 *  solar default `none` takes are intrinsic already. `companionCiIsObserved`
 *  gates on the same contract; getting it wrong double-counts extinction. */
export function ciIsObserved(via: CiVia): boolean {
  return via === 'gaia_relation' || via === 'printed_hip_bv' || via === 'gspc';
}

/** A candidate colour a tier did not take. `apsis_teff_renders` is the derived
 *  tier standing down for a star whose colour the shader takes from its Apsis
 *  Teff instead; that refusal cites the Apsis row. */
export type ColourIndexRefusal = CascadeRefusal<
  Exclude<CiVia, 'none'>,
  PhotometryRefusal | 'non_finite' | 'apsis_teff_renders'
>;

interface ColourIndex { readonly bMinusV: number }

type ColourIndexValues = UniformValues<Exclude<CiVia, 'gaia_relation'>, ColourIndex> & {
  readonly gaia_relation: ColourIndex & Pick<StarColour, 'colourFrom'>;
};

/** B−V. `none` is a row no tier colours; the record takes `SOLAR_BV_FALLBACK`. */
export type ColourIndexResolution = CascadeResult<ColourIndexValues, ColourIndexRefusal>;

/** One row's candidate colours, one per tier below the relation. Named rather
 *  than positional because three of them are nullable and a swap would
 *  silently reorder the cascade while still typechecking. */
export interface ColourIndexSources {
  photometry: CitedPhotometry | null;
  /** `separatedColour` of the star's own Tycho-2 entry. */
  tycho2Colour: CitedValue<number> | null;
  /** Gaia synthetic photometry for this source, or null where the pull has
   *  no row for it (9% of the request set) or only one band. */
  gspc: GspcColour | null;
  /** Printed `I/239` B−V keyed on the record's own HIP. */
  printedHipBv: PrintedHipValue | null;
  /** Non-null suppresses the derived tier — see below. */
  apsisTeff: CitedValue<number> | null;
  /** `spectralClassCi`, or null where the class yields no real colour, with
   *  the rows the spectral class rests on. */
  spectralCi: { readonly value: number; readonly evidence: readonly AnySourceRowRef[] } | null;
}

/** B−V through the cascade: the Gaia relation, else printed `I/239` B−V, else
 *  Gaia's synthetic photometry, else — only where no Apsis Teff will override
 *  the colour downstream — the intrinsic spectral-class value, else `none`.
 *  `/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers`.
 *
 *  **Printed sits above synthetic**, which inverts the order that contract
 *  states, because the synthetic tier now runs outside the standardisation
 *  that ties it to the ground system — README.md#why-the-gspc-tier-does-not-gate-on-the-flag.
 * Every corpus row carrying both prefers printed.
 *
 *  The derived tier is gated on `apsisTeff === null` because the shader reads
 *  `iTeffApsis > 0 ? Ballesteros(iTeffApsis) : iCi`: deriving a colour an
 *  Apsis star will never render is work whose only effect would be to move the
 *  routing counts. */
export function resolveColourIndex(
  { photometry, tycho2Colour, gspc, printedHipBv, apsisTeff, spectralCi }: ColourIndexSources,
): ColourIndexResolution {
  const refusals: ColourIndexRefusal[] = [];
  const hit = (
    via: Exclude<CiVia, 'none' | 'gaia_relation'>, bMinusV: number, evidence: readonly AnySourceRowRef[],
  ): ColourIndexResolution => ({ via, value: { bMinusV }, evidence, refusals });

  if (photometry !== null) {
    const star = starColour(photometry, tycho2Colour);
    const transformed = relationBMinusV(star);
    if (star !== null && transformed.kind === 'value') {
      const { colourFrom, colourRef } = star;
      return { via: 'gaia_relation', value: { bMinusV: transformed.value, colourFrom }, evidence: [colourRef], refusals };
    }
    if (transformed.kind === 'refused') refusals.push({ tier: 'gaia_relation', reason: transformed.reason, ref: photometry.ref });
  }
  if (printedHipBv !== null) {
    if (Number.isFinite(printedHipBv.value)) return hit('printed_hip_bv', printedHipBv.value, [printedHipBv.ref]);
    refusals.push({ tier: 'printed_hip_bv', reason: 'non_finite', ref: printedHipBv.ref });
  }
  if (gspc !== null) {
    const synthetic = gspcBMinusV(photometry, gspc);
    if (synthetic.kind === 'value') return hit('gspc', synthetic.value, [gspc.ref]);
    refusals.push({ tier: 'gspc', reason: synthetic.reason, ref: gspc.ref });
  }
  if (spectralCi !== null) {
    if (apsisTeff === null) return hit('spectral_derived', spectralCi.value, spectralCi.evidence);
    refusals.push({ tier: 'spectral_derived', reason: 'apsis_teff_renders', ref: apsisTeff.ref });
  }
  return { via: 'none', refusals };
}
