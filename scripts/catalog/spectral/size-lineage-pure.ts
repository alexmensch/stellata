// Size as a lineage stage: its reason codes and the one serialiser over each walked record's radius route. See README.md#size-lineage.

import {
  stageLines, type LineageLine, type LineageRow, stageRow,
} from '../lineage/lineage-row-pure';
import {
  outcomeCode, refusalCode, stageCodes, withParams, type CodeParams,
} from '../lineage/reason-codes/reason-codes-pure';
import { decimalParam, enumParam, optional } from '../lineage/reason-codes/code-params-pure';
import { sourceRowRefText, type AnySourceRowRef } from '../../util/sources/row-ref-pure';
import {
  APSIS_SOLUTIONS, APSIS_TEFF_MAX_K, APSIS_TEFF_MIN_K, CLASS_INDEXES, NON_FINITE_LUMINOSITY_RADIUS_R_SUN, RADIUS_CLAMPS,
  type ApsisSolution, type PublishedTeffRadius, type RadiusClamp, type RadiusResolution, type UnpublishedRadius,
} from '../../../src/catalog-format/spectral/physical-radius';
import { SIZE_LINEAGE } from '../../../src/catalog-format/pipeline-outputs/lineage-files';

export const SIZE_LINEAGE_BUDGET = { gzipBytes: 26_700_000, writeMs: 30_000 };

/** Decimal places of `params.absmag`: 0.1 mmag, below every V tier's own error. */
export const ABSMAG_PARAM_DECIMALS = 4;

/** Decimal places of a radius scale factor: 1e-6, finer than the 0.1 mmag absmag step it follows from. */
export const RADIUS_FACTOR_PARAM_DECIMALS = 6;

/** Decimal places of `params.teff_k`: the fewest a decimal param holds, and published temperatures are whole tens. */
const TEFF_PARAM_DECIMALS = 1;

const absmag = decimalParam(ABSMAG_PARAM_DECIMALS);
const solution = enumParam(APSIS_SOLUTIONS);
const class_index = enumParam(CLASS_INDEXES);
const clamp = optional(enumParam(RADIUS_CLAMPS));

export const SIZE_CODES = stageCodes(SIZE_LINEAGE.stage, {
  'white-dwarf': withParams(outcomeCode('2026-11-11', 'A white dwarf: the fixed typical white-dwarf radius, since absmag does not translate into one.'), {}),
  'apsis-teff': withParams(outcomeCode('2026-11-11', 'Stefan-Boltzmann from the record\'s de-extincted absmag and its own Gaia DR3 Apsis Teff, with the class-table bolometric correction.'), { absmag, solution, class_index, clamp }),
  'published-teff': withParams(outcomeCode('2027-01-02', 'Stefan-Boltzmann from the record\'s de-extincted absmag and the published Teff of a star its own dust dims, with the bolometric correction of that temperature.'), { absmag, teff_k: decimalParam(TEFF_PARAM_DECIMALS), clamp }),
  'class-teff': withParams(outcomeCode('2026-11-11', 'Stefan-Boltzmann from the record\'s de-extincted absmag and the class-table Teff and bolometric correction.'), { absmag, class_index, clamp }),
  'non-finite-luminosity': withParams(outcomeCode('2026-11-11', `The absmag gives a luminosity no float holds, so the record ships the ${NON_FINITE_LUMINOSITY_RADIUS_R_SUN} R☉ stand-in.`), { absmag }),
  'refused.apsis-teff-out-of-window': withParams(refusalCode('2026-11-11', `An Apsis Teff solution lies outside the ${APSIS_TEFF_MIN_K / 1000}–${APSIS_TEFF_MAX_K / 1000} kK sanity window the radius chain accepts.`), { solution }),
  'refused.apsis-teff-white-dwarf': withParams(refusalCode('2026-11-11', 'The record\'s Apsis Teff stands down: a white dwarf takes the fixed radius, and Apsis does not model its atmosphere.'), { solution }),
  'refused.apsis-teff-published-stated': withParams(refusalCode('2027-01-02', 'The record\'s Apsis Teff stands down: a paper states the temperature of this star its own dust dims.'), { solution }),
  'refused.apsis-teff-wolf-rayet': withParams(refusalCode('2026-11-11', 'The record\'s Apsis Teff stands down: a Wolf-Rayet keeps its own Teff ramp, and Apsis does not model its atmosphere.'), { solution }),
});

type Branch = Parameters<typeof SIZE_CODES.code>[0];

type SizeParams<B extends Branch> = CodeParams<typeof SIZE_CODES, B>;

const absmagText = (value: number): string => value.toFixed(ABSMAG_PARAM_DECIMALS);

type Route = RadiusResolution['route'];

const clampParam = (c: RadiusClamp | null) => (c === null ? {} : { clamp: c });

const ROUTE_PARAMS: { readonly [R in Route]: (radius: Extract<RadiusResolution, { route: R }>) => SizeParams<R> } = {
  'white-dwarf': () => ({}),
  'apsis-teff': (r) => ({
    absmag: absmagText(r.absmag), solution: r.teff.solution, class_index: r.classIndex, ...clampParam(r.clamp),
  }),
  'published-teff': (r) => ({ absmag: absmagText(r.absmag), teff_k: r.teffK.toFixed(TEFF_PARAM_DECIMALS), ...clampParam(r.clamp) }),
  'class-teff': (r) => ({ absmag: absmagText(r.absmag), class_index: r.classIndex, ...clampParam(r.clamp) }),
  'non-finite-luminosity': (r) => ({ absmag: absmagText(r.absmag) }),
};

/** A radius's route and the inputs it rests on, as params: what size and
 *  promotion both write for a Stefan-Boltzmann, white-dwarf or stand-in radius. */
export type RadiusRouteParams = { [R in Route]: { readonly route: R } & SizeParams<R> }[Route];

export function radiusRouteParams(radius: RadiusResolution): RadiusRouteParams {
  const params = (ROUTE_PARAMS[radius.route] as (r: RadiusResolution) => object)(radius);
  return { route: radius.route, ...params } as RadiusRouteParams;
}

/** See README.md#size-lineage. */
export type Size = {
  readonly key: string;
  readonly apsis: { readonly ref: AnySourceRowRef; readonly outOfWindow: readonly ApsisSolution[] } | null;
  readonly classEvidence: readonly AnySourceRowRef[];
} & (
  | { readonly radius: UnpublishedRadius }
  /** `publishedTeff` is the row the temperature was read from. */
  | { readonly radius: PublishedTeffRadius; readonly publishedTeff: AnySourceRowRef }
);

/** Every row one record's Size serialises to; the `switch` is exhaustive, so
 *  a new route without rows fails typecheck. */
export function sizeLineageRows(size: Size): LineageRow[] {
  const { key, apsis, classEvidence } = size;
  const out: LineageRow[] = [];
  const push = <B extends Branch>(branch: B, params: SizeParams<B>, refs: readonly AnySourceRowRef[]): void => {
    out.push(stageRow(SIZE_CODES, key, branch, params, refs.map(sourceRowRefText)));
  };
  const apsisRefs = apsis === null ? [] : [apsis.ref];
  for (const solution of apsis?.outOfWindow ?? []) {
    push('refused.apsis-teff-out-of-window', { solution }, apsisRefs);
  }
  if ('publishedTeff' in size) {
    const { refusedTeff } = size.radius;
    if (refusedTeff !== null) push('refused.apsis-teff-published-stated', { solution: refusedTeff.solution }, apsisRefs);
    push('published-teff', ROUTE_PARAMS['published-teff'](size.radius), [size.publishedTeff]);
    return out;
  }
  const { radius } = size;
  switch (radius.route) {
    case 'white-dwarf':
      if (radius.refusedTeff !== null) {
        push('refused.apsis-teff-white-dwarf', { solution: radius.refusedTeff.solution }, apsisRefs);
      }
      push('white-dwarf', ROUTE_PARAMS['white-dwarf'](radius), classEvidence);
      return out;
    case 'apsis-teff':
      push('apsis-teff', ROUTE_PARAMS['apsis-teff'](radius), [...apsisRefs, ...classEvidence]);
      return out;
    case 'class-teff':
      if (radius.refusedTeff !== null) {
        push('refused.apsis-teff-wolf-rayet', { solution: radius.refusedTeff.solution }, apsisRefs);
      }
      push('class-teff', ROUTE_PARAMS['class-teff'](radius), classEvidence);
      return out;
    case 'non-finite-luminosity':
      push('non-finite-luminosity', ROUTE_PARAMS['non-finite-luminosity'](radius), classEvidence);
      return out;
    default: {
      const unmapped: never = radius;
      throw new Error(`size outcome with no row mapping: ${JSON.stringify(unmapped)}`);
    }
  }
}

/** A record's rows as lines, so the walk holds strings rather than its outcomes. */
export function sizeLineageLines(size: Size): LineageLine[] {
  return stageLines(SIZE_CODES, sizeLineageRows(size));
}
