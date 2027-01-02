// Brightness and colour as a lineage stage: its reason codes and the one serialiser over each walked record's V, spectral class, B−V and de-extinction. See README.md#brightness-colour-lineage.

import {
  stageLines, type LineageLine, type LineageParams, type LineageRow, stageRow,
} from '../lineage/lineage-row-pure';
import { enumParam } from '../lineage/reason-codes/code-params-pure';
import { codeCount, outcomeCode, refusalCode, stageCodes, retired, withParams, type StageCounts } from '../lineage/reason-codes/reason-codes-pure';
import { decimalParam } from '../lineage/reason-codes/code-params-pure';
import { percentOf } from '../../util/counts/tally-pure';
import { sourceRowRefText, type AnySourceRowRef } from '../../util/sources/row-ref-pure';
import type { CascadeRefusal } from '../cascade-result';
import { CI_VIA_VALUES, type ColourIndexResolution, type CiVia } from './colour-index/colour-index-pure';
import type { PhotometryRefusal } from './gaia-photometry/gaia-photometry-pure';
import {
  TYCHO2_BT_MINUS_VT_MAX, TYCHO2_BT_MINUS_VT_MIN, V_VIA_VALUES, type VMagnitudeResolution, type VVia,
} from './v-magnitude-pure';
import type { SpectralRefusal, SpectralResolution, SpectralVia } from '../spectral/spectral-resolve';
import { SIMBAD_NAMESPACE_VALUES, type SimbadNamespace } from '../simbad/simbad-namespace-ladder-pure';
import { BRIGHTNESS_COLOUR_LINEAGE } from '../../../src/catalog-format/pipeline-outputs/lineage-files';

export const BRIGHTNESS_COLOUR_LINEAGE_BUDGET = { gzipBytes: 42_400_000, writeMs: 60_000 };

/** Decimal places of `params.av`: 0.1 mmag, far below any V tier's own error. */
export const AV_PARAM_DECIMALS = 4;

/** A dust row's params, for this stage and every other that de-extincts a record. */
export const dustParams = (av: number): { av: string } => ({ av: av.toFixed(AV_PARAM_DECIMALS) });

export const EDENHOFER_AV_PHRASE = 'The Sol-to-star A_V through the Edenhofer 2024 (/data/papers/index.md#edenhofer2024) dust grid';


type ColourOf = 'gaia' | 'combined';

const V_RIELLO_BRANCHES = {
  gaia: 'v.gaia-riello.gaia-colour',
  combined: 'v.gaia-riello.combined-colour',
} as const satisfies Record<ColourOf, string>;

const CI_RELATION_BRANCHES = {
  gaia: 'ci.gaia-relation.gaia-colour',
  combined: 'ci.gaia-relation.combined-colour',
} as const satisfies Record<ColourOf, string>;

const V_BRANCHES = {
  gliese: 'v.gliese',
  gcvs_max: 'v.gcvs-max',
  gcvs_middle: 'v.gcvs-middle',
  published: 'v.published',
  curated: 'v.curated',
  none: 'v.none',
} as const satisfies Record<Exclude<VVia, 'tycho2' | 'gaia_riello' | 'printed_hip'>, string>;

const V_PRINTED_HIP_BRANCHES = {
  gaia: 'v.printed-hip.gaia-not-applicable',
  dust: 'v.printed-hip.brightest-of-dust-dimmed',
} as const;

const TYCHO2_RANGE_SIDES = ['inside', 'outside'] as const;

const V_TYCHO2_BRANCHES = {
  inside: 'v.tycho2.inside-bt-vt-range',
  outside: 'v.tycho2.outside-bt-vt-range',
} as const satisfies Record<(typeof TYCHO2_RANGE_SIDES)[number], string>;

const PHOTOMETRY_REFUSAL_BRANCHES = {
  v: {
    uncalibrated: 'v.refused.uncalibrated',
    colour_out_of_range: 'v.refused.colour-out-of-range',
    dimmed_by_dust: 'v.refused.dimmed-by-dust',
    published_level_stated: 'v.refused.published-level-stated',
  },
  ci: {
    uncalibrated: 'ci.refused.uncalibrated',
    colour_out_of_range: 'ci.refused.colour-out-of-range',
  },
} as const satisfies { v: Record<VMagnitudeResolution['refusals'][number]['reason'], string>; ci: Record<PhotometryRefusal, string> };

const CI_BRANCHES = {
  printed_hip_bv: 'ci.printed-hip-bv',
  gspc: 'ci.gspc',
  spectral_derived: 'ci.spectral-derived',
  none: 'ci.none',
} as const satisfies Record<Exclude<CiVia, 'gaia_relation'>, string>;

const CI_REFUSAL_BRANCHES = {
  ...PHOTOMETRY_REFUSAL_BRANCHES.ci,
  non_finite: 'ci.refused.non-finite',
  apsis_teff_renders: 'ci.refused.apsis-teff-renders',
  dimmed_by_dust: 'ci.refused.dimmed-by-dust',
  published_teff_renders: 'ci.refused.published-teff-renders',
} as const satisfies Record<ColourIndexResolution['refusals'][number]['reason'], string>;

const SPECTRAL_BRANCHES = {
  curated: 'spectral.curated',
  gspspec: 'spectral.gspspec',
  none: 'spectral.none',
} as const satisfies Record<Exclude<SpectralVia, 'simbad'>, string>;

const SPECTRAL_SIMBAD_BRANCHES = {
  source_id: 'spectral.simbad.source-id',
  hip: 'spectral.simbad.hip',
  gj: 'spectral.simbad.gj',
  tyc: 'spectral.simbad.tyc',
} as const satisfies Record<SimbadNamespace, string>;

const TYCHO2_RANGE = `[${TYCHO2_BT_MINUS_VT_MIN.toFixed(2)}, ${TYCHO2_BT_MINUS_VT_MAX.toFixed(2)}]`;
const TYCHO2 = 'Johnson V reduced from the record\'s own Tycho-2 BT and VT, where no tier above answers';
const RIELLO_V = 'Johnson V from the record\'s own Gaia DR3 G through the Riello 2021 (/data/papers/index.md#riello2021) relation';
const RELATION_BV = 'B−V as the difference of the Gaia DR3 Table 5.9 G−V and G−B relations';
const COMBINED_COLOUR = 'at its own BP−RP combined with the one its Tycho-2 BT−VT gives, each weighted by its error, since excess light shows a neighbour\'s may be mixed into Gaia\'s';
const TYCHO2_WEIGHT_DECIMALS = 3;
const COMBINED_PARAMS = { tycho2_weight: decimalParam(TYCHO2_WEIGHT_DECIMALS) };
const SIMBAD = 'SIMBAD\'s MK sp_type, on the first namespace of the ladder that reaches a typed row for the record';

const PRINTED_HIP_V = 'The printed Hipparcos V of the record\'s own HIP (I/239)';
const DUST_DIMMED = 'a star its own dust dims (GCVS type RCB or RCB:, or FG Sge)';

const SPECTRAL_REFUSAL_BRANCHES = {
  gaia_id_contradicts: 'spectral.refused.gaia-id-contradicts',
  unclassifiable: 'spectral.refused.unclassifiable',
} as const satisfies Record<SpectralRefusal['reason'], string>;

export const BRIGHTNESS_COLOUR_CODES = stageCodes(BRIGHTNESS_COLOUR_LINEAGE.stage, {
  'v.gaia-riello': outcomeCode('2026-11-08', 'Johnson V transformed from the record\'s own Gaia DR3 photometry through the Riello 2021 (/data/papers/index.md#riello2021) relation.', 'none', retired('2027-01-01')),
  'v.gaia-riello.gaia-colour': withParams(outcomeCode('2027-01-01', `${RIELLO_V}, at its own BP−RP.`), {}),
  'v.gaia-riello.combined-colour': withParams(outcomeCode('2027-01-01', `${RIELLO_V}, ${COMBINED_COLOUR}.`), COMBINED_PARAMS),
  'v.printed-hip': outcomeCode('2026-11-08', 'The printed Hipparcos V of the record\'s own HIP (I/239), where the Gaia relation does not apply.', 'none', retired('2027-01-02')),
  'v.printed-hip.gaia-not-applicable': withParams(outcomeCode('2027-01-02', `${PRINTED_HIP_V}, where the Gaia relation does not apply.`), {}),
  'v.printed-hip.brightest-of-dust-dimmed': withParams(outcomeCode('2027-01-02', `${PRINTED_HIP_V}, for ${DUST_DIMMED}, where no other reading is brighter.`), {}),
  'v.tycho2': outcomeCode('2026-11-08', `${TYCHO2}.`, 'none', retired('2026-11-11')),
  'v.tycho2.inside-bt-vt-range': outcomeCode('2026-11-11', `${TYCHO2}; BT−VT lies inside the ${TYCHO2_RANGE} range the reduction is counted against.`),
  'v.tycho2.outside-bt-vt-range': outcomeCode('2026-11-11', `${TYCHO2}; BT−VT lies outside the ${TYCHO2_RANGE} range the reduction is counted against, and the reduction runs anyway since no tier below serves the record.`),
  'v.gliese': outcomeCode('2026-11-08', 'The printed V/70A V of the record\'s own GJ, where no tier above answers.'),
  'v.gcvs-max': withParams(outcomeCode('2027-01-02', `The V at maximum light GCVS prints for the record\'s own variable, ${DUST_DIMMED}, where no other reading is brighter.`), {}),
  'v.gcvs-middle': withParams(outcomeCode('2027-01-02', 'The middle of the V range GCVS prints for the record\'s own variable, a star the viewer pulses, so it is drawn between GCVS\'s maximum and minimum, any companion\'s light included.'), {}),
  'v.published': withParams(outcomeCode('2027-01-02', `The published V the record holds between fades, for ${DUST_DIMMED}.`), {}),
  'v.curated': outcomeCode('2026-11-08', 'Sol: the curated record\'s V.'),
  'v.none': outcomeCode('2026-11-08', 'No V tier lights the record.'),
  'v.refused.uncalibrated': refusalCode('2026-11-08', 'The record\'s Gaia photometry has a band missing or non-finite, or G is brighter than the saturation bound, so the Riello relation does not apply.'),
  'v.refused.colour-out-of-range': refusalCode('2026-11-08', 'The record\'s Gaia BP−RP lies outside the range the Riello relation is published over.'),
  'v.refused.dimmed-by-dust': withParams(
    refusalCode('2027-01-02', `The record is ${DUST_DIMMED}, and another of its readings (Gaia DR3, the printed Hipparcos V, GCVS\'s V at maximum light) is brighter, so less dust stood before the star.`),
    { tier: enumParam(V_VIA_VALUES) },
  ),
  'v.refused.published-level-stated': withParams(
    refusalCode('2027-01-02', `The record is ${DUST_DIMMED}, and a paper states the V it holds between fades, which this reading is not.`),
    { tier: enumParam(V_VIA_VALUES) },
  ),
  'ci.gaia-relation': outcomeCode('2026-11-08', 'B−V as the difference of the Gaia DR3 Table 5.9 G−V and G−B relations on the record\'s own photometry.', 'none', retired('2027-01-01')),
  'ci.gaia-relation.gaia-colour': withParams(outcomeCode('2027-01-01', `${RELATION_BV}, at the record's own Gaia BP−RP.`), {}),
  'ci.gaia-relation.combined-colour': withParams(outcomeCode('2027-01-01', `${RELATION_BV}, ${COMBINED_COLOUR}.`), COMBINED_PARAMS),
  'ci.printed-hip-bv': outcomeCode('2026-11-08', 'The printed Hipparcos B−V of the record\'s own HIP (I/239).'),
  'ci.gspc': outcomeCode('2026-11-08', 'B−V from Gaia DR3 synthetic photometry of the record\'s own source, inside its measured colour bound.'),
  'ci.spectral-derived': outcomeCode('2026-11-08', 'The intrinsic colour of the record\'s spectral class, for a record with no Apsis Teff.'),
  'ci.none': outcomeCode('2026-11-08', 'No tier colours the record, so it bakes the solar B−V.'),
  'ci.refused.uncalibrated': refusalCode('2026-11-08', 'The record\'s Gaia photometry has a band missing or non-finite, or G is brighter than the saturation bound, so a Gaia colour does not apply.'),
  'ci.refused.colour-out-of-range': refusalCode('2026-11-08', 'The record\'s Gaia BP−RP lies outside the range the colour tier holds over.'),
  'ci.refused.non-finite': refusalCode('2026-11-08', 'The printed Hipparcos B−V is not a finite number.'),
  'ci.refused.apsis-teff-renders': refusalCode('2026-11-08', 'The spectral-class colour stands down: the shader colours the record from its Apsis Teff instead.'),
  'ci.refused.dimmed-by-dust': withParams(
    refusalCode('2027-01-02', `The record is ${DUST_DIMMED}, and the colour comes from whichever of Gaia DR3 and Hipparcos read it brighter, which this tier is not.`),
    { tier: enumParam(CI_VIA_VALUES) },
  ),
  'ci.refused.published-teff-renders': withParams(
    refusalCode('2027-01-02', `The spectral-class colour stands down: the record is ${DUST_DIMMED}, and the shader colours it from its published Teff instead.`),
    { tier: enumParam(CI_VIA_VALUES) },
  ),
  'spectral.curated': outcomeCode('2026-11-08', 'The curated MK type: the record\'s own (Sol) or the hand-curated override for its HIP.'),
  'spectral.simbad': outcomeCode('2026-11-08', `${SIMBAD}.`, 'none', retired('2026-11-11')),
  'spectral.simbad.source-id': outcomeCode('2026-11-11', `${SIMBAD}: its Gaia DR3 source_id.`),
  'spectral.simbad.hip': outcomeCode('2026-11-11', `${SIMBAD}: its HIP.`),
  'spectral.simbad.gj': outcomeCode('2026-11-11', `${SIMBAD}: its GJ.`),
  'spectral.simbad.tyc': outcomeCode('2026-11-11', `${SIMBAD}: its TYC.`),
  'spectral.gspspec': outcomeCode('2026-11-08', 'The Gaia DR3 ESP-ELS spectral letter for the record\'s own source, where no SIMBAD row classifies it.'),
  'spectral.none': outcomeCode('2026-11-08', 'No tier classifies the record, so it renders as spectral type unknown.'),
  'spectral.refused.gaia-id-contradicts': refusalCode('2026-11-08', 'A SIMBAD row states a Gaia DR3 id other than the record\'s own, so it describes another star.'),
  'spectral.refused.unclassifiable': refusalCode('2026-11-08', 'A typed row\'s spectral string does not parse as a Morgan-Keenan class.'),
  'dust.edenhofer2024.absmag-and-ci': outcomeCode('2026-11-08', `${EDENHOFER_AV_PHRASE} is subtracted from absmag, and A_V/R_V from the observed B−V.`),
  'dust.edenhofer2024.absmag-only': outcomeCode('2026-11-08', `${EDENHOFER_AV_PHRASE} is subtracted from absmag; the B−V is intrinsic, so it is left as it is.`),
});

type Branch = Parameters<typeof BRIGHTNESS_COLOUR_CODES.code>[0];

/** Brightness-colour's count block: its lines folded per live code. */
export type BrightnessColourCounts = StageCounts<typeof BRIGHTNESS_COLOUR_CODES>;

export function brightnessColourSummary(counts: BrightnessColourCounts): string {
  const n = codeCount(BRIGHTNESS_COLOUR_CODES, counts);
  const simbad = (ns: SimbadNamespace): number => n(SPECTRAL_SIMBAD_BRANCHES[ns]);
  const simbadTotal = SIMBAD_NAMESPACE_VALUES.reduce((sum, ns) => sum + simbad(ns), 0);
  const tycho2Total = TYCHO2_RANGE_SIDES.reduce((sum, side) => sum + n(V_TYCHO2_BRANCHES[side]), 0);
  const total = (by: Readonly<Record<ColourOf, typeof V_RIELLO_BRANCHES[ColourOf] | typeof CI_RELATION_BRANCHES[ColourOf]>>): number =>
    n(by.gaia) + n(by.combined);
  const records = n('spectral.curated') + simbadTotal + n('spectral.gspspec') + n('spectral.none');
  const ofRecords = (k: number): string => percentOf(k, records);
  return [
    `  V cascade: gaia_riello ${total(V_RIELLO_BRANCHES)} (${n(V_RIELLO_BRANCHES.combined)} on a colour combined with Tycho-2's), printed_hip ${n(V_PRINTED_HIP_BRANCHES.gaia)} and ${n(V_PRINTED_HIP_BRANCHES.dust)} a dust-dimmed star's brightest, `
      + `tycho2 ${tycho2Total} `
      + `(${n(V_TYCHO2_BRANCHES.outside)} outside the counted BT−VT range), `
      + Object.entries(V_BRANCHES).map(([via, branch]) => `${via} ${n(branch)}`).join(', '),
    `  ci cascade: gaia_relation ${total(CI_RELATION_BRANCHES)} (${n(CI_RELATION_BRANCHES.combined)} on a colour combined with Tycho-2's), printed_hip_bv ${n('ci.printed-hip-bv')}, `
      + `gspc ${n('ci.gspc')}, spectral_derived ${n('ci.spectral-derived')}, solar_fallback ${n('ci.none')}`,
    `  spectral classification: curated ${n('spectral.curated')}, SIMBAD ${simbadTotal} (${ofRecords(simbadTotal)}; `
      + `by source_id ${simbad('source_id')}, HIP ${simbad('hip')}, TYC ${simbad('tyc')}, GJ ${simbad('gj')}), `
      + `GSP-Spec ${n('spectral.gspspec')} (${ofRecords(n('spectral.gspspec'))}), `
      + `unknown ${n('spectral.none')} (${ofRecords(n('spectral.none'))})`,
  ].join('\n');
}

type ParamsOf<B extends Branch> =
  B extends `dust.${string}` ? { av: string }
  : B extends `${string}.combined-colour` ? { tycho2_weight: string }
  : Record<string, never>;

/** The Sol-to-star extinction a walked record was de-extincted by. */
export interface DustStep {
  readonly av: number;
  /** Whether the B−V was observed-convention, so de-reddened too. */
  readonly ciDereddened: boolean;
}

/** See README.md#brightness-colour-lineage. */
export type BrightnessColour =
  | {
    readonly kind: 'v-only';
    readonly key: string;
    readonly v: VMagnitudeResolution;
  }
  | {
    readonly kind: 'shipped';
    readonly key: string;
    readonly v: Exclude<VMagnitudeResolution, { via: 'none' }>;
    readonly spectral: SpectralResolution;
    readonly ci: ColourIndexResolution;
    /** Null where the walk ran without a dust grid, which only a test does. */
    readonly dust: DustStep | null;
  };

export type ShippedBrightness = Extract<BrightnessColour, { kind: 'shipped' }>;

/** Every row one record's BrightnessColour serialises to; the `switch` is
 *  exhaustive, so a new variant without rows fails typecheck. */
export function brightnessColourLineageRows(b: BrightnessColour): LineageRow[] {
  const { key } = b;
  const out: LineageRow[] = [];
  const push = (branch: Branch, params: LineageParams, refs: readonly AnySourceRowRef[]): void => {
    out.push(stageRow(BRIGHTNESS_COLOUR_CODES, key, branch, params, refs.map(sourceRowRefText)));
  };
  const row = <B extends Branch>(branch: B, params: ParamsOf<B>, refs: readonly AnySourceRowRef[]): void => {
    push(branch, params, refs);
  };
  const refused = <R extends CascadeRefusal<string, string> & Readonly<Record<Exclude<keyof R, 'ref'>, string>>>(
    refusals: readonly R[], branches: Readonly<Record<R['reason'], Branch>>,
  ): void => {
    for (const { reason, ref, ...params } of refusals) {
      push(branches[reason as R['reason']], params as unknown as LineageParams, [ref]);
    }
  };
  const none = {} as Record<string, never>;
  const answered = (
    res: { readonly via: 'none' } | { readonly evidence: readonly AnySourceRowRef[] },
  ): readonly AnySourceRowRef[] => ('evidence' in res ? res.evidence : []);

  const relation = (branches: typeof V_RIELLO_BRANCHES | typeof CI_RELATION_BRANCHES, tycho2Weight: number | null, refs: readonly AnySourceRowRef[]): void => {
    if (tycho2Weight === null) row(branches.gaia, none, refs);
    else row(branches.combined, { tycho2_weight: tycho2Weight.toFixed(TYCHO2_WEIGHT_DECIMALS) }, refs);
  };

  const v = (res: VMagnitudeResolution): void => {
    refused(res.refusals, PHOTOMETRY_REFUSAL_BRANCHES.v);
    if (res.via === 'tycho2') {
      row(V_TYCHO2_BRANCHES[res.value.outsideRange ? 'outside' : 'inside'], none, res.evidence);
    } else if (res.via === 'printed_hip') {
      row(V_PRINTED_HIP_BRANCHES[res.value.brightestOfDustDimmed ? 'dust' : 'gaia'], none, res.evidence);
    } else if (res.via === 'gaia_riello') {
      relation(V_RIELLO_BRANCHES, res.value.tycho2Weight, res.evidence);
    } else {
      row(V_BRANCHES[res.via], none, answered(res));
    }
  };

  switch (b.kind) {
    case 'v-only':
      v(b.v);
      return out;
    case 'shipped': {
      v(b.v);
      const { spectral, ci, dust } = b;
      refused(spectral.refusals, SPECTRAL_REFUSAL_BRANCHES);
      if (spectral.via === 'simbad') {
        row(SPECTRAL_SIMBAD_BRANCHES[spectral.value.namespace], none, spectral.evidence);
      } else {
        row(SPECTRAL_BRANCHES[spectral.via], none, answered(spectral));
      }
      refused(ci.refusals, CI_REFUSAL_BRANCHES);
      if (ci.via === 'gaia_relation') {
        relation(CI_RELATION_BRANCHES, ci.value.tycho2Weight, ci.evidence);
      } else {
        row(CI_BRANCHES[ci.via], none, answered(ci));
      }
      if (dust !== null) {
        row(dust.ciDereddened ? 'dust.edenhofer2024.absmag-and-ci' : 'dust.edenhofer2024.absmag-only',
          dustParams(dust.av), []);
      }
      return out;
    }
    default: {
      const unmapped: never = b;
      throw new Error(`brightness-colour outcome with no row mapping: ${JSON.stringify(unmapped)}`);
    }
  }
}

/** A record's rows as lines, so the walk holds strings rather than its outcomes. */
export function brightnessColourLineageLines(b: BrightnessColour): LineageLine[] {
  return stageLines(BRIGHTNESS_COLOUR_CODES, brightnessColourLineageRows(b));
}
