// Stage 3's decisions per WDS component as the astrometry lineage stage: the route it took, citing the row it read, and each AT-HYG match refused. See README.md#astrometry-lineage.

import { namedExceptionsInvariant, type LineageInvariant } from '../../catalog/lineage/invariants/lineage-invariant-pure';
import {
  foldStageLines, stageLines, stageRow, type LineageLine, type LineageParams, type LineageRow,
} from '../../catalog/lineage/lineage-row-pure';
import { decimalParam, enumParam, optional, textParam } from '../../catalog/lineage/reason-codes/code-params-pure';
import { kebab, outcomeCode, refusalCode, stageCodes, taggedCodes, withParams, type Kebab } from '../../catalog/lineage/reason-codes/reason-codes-pure';
import { hipDesignation } from '../../sid/sid-pure';
import { sourceRowRefText } from '../../util/sources/row-ref-pure';
import { componentRowKey } from '../multiples-row-key-pure';
import type { ResolvedComponent } from '../resolve/components-pure';
import { componentIdParams } from '../resolve/resolve-lineage-pure';
import type { Stage3Result } from './attach-astrometry';
import { PARALLAX_VIA, ROUTED_VIA, minRhoPerSource, type ComponentAstrometry, type MeasuredAstrometry, type ParallaxVia, type RoutedVia } from './routes-pure';
import { PARALLAX_TIERS, type ParallaxRefusal } from '../../catalog/distance/parallax/parallax-cascade';
import type { CalibratedGaiaRow } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import {
  ERROR_INFLATION_NOT_APPLIED, elBadryFitSample, type ErrorInflation, type ErrorInflationNotApplied,
} from '../../catalog/distance/gaia-calibration/error-inflation-pure';
import { ZERO_POINT_NOT_APPLIED, type ZeroPoint, type ZeroPointNotApplied } from '../../catalog/distance/gaia-calibration/zero-point-pure';
import { ASTROMETRY_LINEAGE } from '../../../src/catalog-format/pipeline-outputs/lineage-files';

export const ASTROMETRY_LINEAGE_BUDGET = { gzipBytes: 3_200_000, writeMs: 5_000 };

type MeasuredVia = Exclude<RoutedVia, 'unresolved'>;
const MEASURED_VIA = ROUTED_VIA.filter((v): v is MeasuredVia => v !== 'unresolved');

const ROUTE_DESCRIPTIONS: Record<MeasuredVia, string> = {
  gaia_nss_systemic: 'The component\'s Gaia 5p row, read as the NSS orbit\'s systemic motion: the source carries an NSS orbit and its 5p fit is unreliable.',
  hip2_long_baseline: 'The component\'s HIP2 row: Gaia has no usable parallax for it, or a close pair\'s Gaia and HIP2 proper motions disagree.',
  gaia_5p: 'The component\'s own Gaia 5p row.',
  gaia_2p: 'The component\'s own Gaia row, a position with no parallax or proper motion: HIP2 does not cover it.',
  tycho2: 'The component\'s Tycho-2 row, by its catalogue record\'s TYC: neither Gaia nor HIP2 places it.',
  cns5: 'The component\'s CNS5 row, by its catalogue record\'s GJ: no source above places it.',
  simbad: 'SIMBAD\'s bibcoded position for the component\'s own identifiers: no source above places it.',
  athyg_position: 'An AT-HYG row matched on position, the Gaia / HIP2 cascade having reached nothing.',
};

const PARALLAX_DESCRIPTIONS: Record<ParallaxVia, string> = {
  gaia_dr3_inversion: 'The component\'s calibrated Gaia DR3 parallax, the smallest-error direct measurement of it.',
  hip2_parallax: 'The component\'s Hipparcos-2 parallax, the smallest-error direct measurement of it.',
  gliese_plx: 'The trigonometric parallax Gliese 1991 (/data/papers/index.md#gliese1991; VizieR V/70A) prints for the component\'s own star.',
  cns5_plx: 'The CNS5 parallax of the component\'s catalogue record, cited to a publication the build has not refused.',
  simbad_plx: 'SIMBAD\'s bibcoded parallax for the component\'s own identifiers, cited to a publication the build has not refused.',
  gliese_photometric_plx: 'V/70A\'s photometric or spectroscopic parallax estimate: nothing measures the component.',
  athyg_distance: 'The distance of the AT-HYG row the component was matched to on position, inverted.',
};

const PARALLAX_REFUSAL_DESCRIPTIONS: Record<ParallaxRefusal['reason'], string> = {
  below_sn_floor: 'A parallax of the component refused: below S/N 1, so its inverse is undefined.',
  larger_error: 'A direct parallax of the component passed over: another states a smaller error.',
  gaia_release: 'A courier\'s parallax refused: it cites a Gaia release where the component\'s own Gaia fit is position-only.',
  hipparcos2: 'A courier\'s parallax refused: it cites Hipparcos-2, whose own value the S/N floor refused.',
};
const PARALLAX_REFUSAL_REASONS = Object.keys(PARALLAX_REFUSAL_DESCRIPTIONS) as readonly ParallaxRefusal['reason'][];

const ZERO_POINT_DESCRIPTIONS: Record<ZeroPointNotApplied, string> = {
  'no-g-magnitude': 'The component\'s Gaia parallax is left as published: its row carries no G magnitude for the Lindegren 2021 zero-point.',
  'g-magnitude-out-of-range': 'The component\'s Gaia parallax is left as published: its G is outside the zero-point\'s 6 < G < 21.',
  'colour-out-of-range': 'The component\'s Gaia parallax is left as published: its colour is outside the zero-point\'s range (νeff 1.1–1.9 for a 5p fit, pseudocolour 1.24–1.72 for a 6p).',
};

const INFLATION_DESCRIPTIONS: Record<ErrorInflationNotApplied, string> = {
  'no-g-magnitude': 'The component\'s Gaia parallax error is left as published: its row carries no G magnitude for the El-Badry 2021 inflation.',
  'g-magnitude-out-of-range': 'The component\'s Gaia parallax error is left as published: its G is outside the inflation fit\'s 7 < G < 21.',
};

const PARAM_DECIMALS = 4;
const ID_PARAMS = { gaia: optional(textParam()), hip: optional(textParam()), athyg: optional(textParam()) };
const INFLATED_PARAMS = { ...ID_PARAMS, factor: decimalParam(PARAM_DECIMALS) };

export const ASTROMETRY_CODES = stageCodes(ASTROMETRY_LINEAGE.stage, {
  ...taggedCodes('route.', MEASURED_VIA, {
    gaia_nss_systemic: '2026-11-16', hip2_long_baseline: '2026-11-16', gaia_5p: '2026-11-16', gaia_2p: '2026-12-28', tycho2: '2026-12-28',
    cns5: '2026-12-28', simbad: '2026-12-28', athyg_position: '2026-11-16',
  }, (added, via) => withParams(outcomeCode(added, ROUTE_DESCRIPTIONS[via]), ID_PARAMS)),
  'route.unresolved.nothing-bound': outcomeCode('2026-11-16', 'No route reached the component, which binds no Gaia source, HIP or AT-HYG row.'),
  'route.unresolved.identifier-bound': outcomeCode('2026-11-16', 'No route reached the component, though it binds a Gaia source, a HIP or an AT-HYG row.'),
  ...taggedCodes('parallax.', PARALLAX_VIA, {
    gaia_dr3_inversion: '2026-12-28', hip2_parallax: '2026-12-28', gliese_plx: '2026-12-28', cns5_plx: '2026-12-28', simbad_plx: '2026-12-28',
    gliese_photometric_plx: '2026-12-28', athyg_distance: '2026-12-28',
  }, (added, via) => withParams(outcomeCode(added, PARALLAX_DESCRIPTIONS[via]), ID_PARAMS)),
  ...taggedCodes('parallax.refused.', PARALLAX_REFUSAL_REASONS, {
    below_sn_floor: '2026-12-28', larger_error: '2026-12-28', gaia_release: '2026-12-28', hipparcos2: '2026-12-28',
  }, (added, r) => withParams(
    refusalCode(added, PARALLAX_REFUSAL_DESCRIPTIONS[r]), { ...ID_PARAMS, tier: enumParam(PARALLAX_TIERS) },
  )),
  'refused.athyg-match-sibling-claimed': refusalCode('2026-11-16', 'An AT-HYG position match refused: another hierarchy-disjoint, non-partner letter of the system already binds its HIP.'),
  'calibration.zero-point.applied': withParams(
    outcomeCode('2026-12-28', 'The Lindegren 2021 zero-point is subtracted from the component\'s Gaia parallax.'),
    { ...ID_PARAMS, zero_point_mas: decimalParam(PARAM_DECIMALS) },
  ),
  ...taggedCodes('calibration.zero-point.not-applied.', ZERO_POINT_NOT_APPLIED, {
    'no-g-magnitude': '2026-12-28', 'g-magnitude-out-of-range': '2026-12-28', 'colour-out-of-range': '2026-12-28',
  }, (added, r) => withParams(outcomeCode(added, ZERO_POINT_DESCRIPTIONS[r]), ID_PARAMS)),
  'calibration.inflation.applied': withParams(
    outcomeCode('2026-12-28', 'The component\'s Gaia parallax error is scaled by El-Badry 2021\'s f(G), floored at 1; the source is in the fit\'s sample (RUWE < 1.4, no companion within 5″).'),
    INFLATED_PARAMS,
  ),
  'calibration.inflation.applied.lower-limit': withParams(
    outcomeCode('2026-12-28', 'The component\'s Gaia parallax error is scaled by El-Badry 2021\'s f(G), floored at 1, a lower limit: RUWE ≥ 1.4 or a companion within 5″ puts the source outside the fit\'s sample.'),
    INFLATED_PARAMS,
  ),
  ...taggedCodes('calibration.inflation.not-applied.', ERROR_INFLATION_NOT_APPLIED, { 'no-g-magnitude': '2026-12-28', 'g-magnitude-out-of-range': '2026-12-28' }, (added, r) => withParams(outcomeCode(added, INFLATION_DESCRIPTIONS[r]), ID_PARAMS)),
});

type AstrometryBranch = Parameters<typeof ASTROMETRY_CODES.code>[0];

function zeroPointRow(z: ZeroPoint): [AstrometryBranch, LineageParams] {
  if (z.kind === 'not-applied') return [`calibration.zero-point.not-applied.${z.reason}`, {}];
  return ['calibration.zero-point.applied', { zero_point_mas: z.zeroPointMas.toFixed(PARAM_DECIMALS) }];
}

function inflationRow(inflation: ErrorInflation, fitSample: boolean): [AstrometryBranch, LineageParams] {
  if (inflation.kind === 'not-applied') return [`calibration.inflation.not-applied.${inflation.reason}`, {}];
  const factor = { factor: inflation.factor.toFixed(PARAM_DECIMALS) };
  return [fitSample ? 'calibration.inflation.applied' : 'calibration.inflation.applied.lower-limit', factor];
}

/** Both calibration steps of the Gaia row a component binds, where that row carries a parallax. */
function* calibrationRows(
  key: string, c: ResolvedComponent, srcToAstrometry: ReadonlyMap<string, CalibratedGaiaRow>, minRho: ReadonlyMap<string, number>,
): Generator<LineageRow> {
  if (c.gaia === null) return;
  const sourceId = c.gaia.value;
  const row = srcToAstrometry.get(sourceId);
  if (row === undefined || row.parallaxCalibration.kind === 'no-parallax') return;
  const calibration = row.parallaxCalibration;
  const evidence = [sourceRowRefText(row.ref)];
  const steps = [
    zeroPointRow(calibration.zeroPoint),
    inflationRow(calibration.inflation, elBadryFitSample(row.ruwe, minRho.get(sourceId) ?? null)),
  ];
  for (const [branch, params] of steps) yield stageRow(ASTROMETRY_CODES, key, branch, { ...idParams(c), ...params }, evidence);
}

const bound = (c: ResolvedComponent): boolean => c.gaia !== null || c.hip !== null || c.athyg !== null;

function* parallaxRows(key: string, c: ResolvedComponent, a: MeasuredAstrometry): Generator<LineageRow> {
  for (const r of a.parallaxRefusals) {
    yield stageRow(ASTROMETRY_CODES, key, `parallax.refused.${kebab(r.reason)}`, { ...idParams(c), tier: r.tier }, [sourceRowRefText(r.ref)]);
  }
  if (a.parallaxVia !== null) yield stageRow(ASTROMETRY_CODES, key, `parallax.${kebab(a.parallaxVia)}`, idParams(c), a.from.map(sourceRowRefText));
}

function routeBranch(c: ResolvedComponent, a: ComponentAstrometry): AstrometryBranch {
  if (a.astrometryVia !== 'unresolved') return `route.${kebab(a.astrometryVia)}` satisfies `route.${Kebab<MeasuredVia>}`;
  return bound(c) ? 'route.unresolved.identifier-bound' : 'route.unresolved.nothing-bound';
}

function idParams(c: ResolvedComponent): LineageParams {
  return {
    ...componentIdParams(c),
    ...(c.athyg === null ? {} : { athyg: sourceRowRefText(c.athyg.value.ref) }),
  };
}

type LineageInput = Pick<Stage3Result, 'pairs' | 'astrometry' | 'siblingClaimed'>;

export function* astrometryLineageRows(
  result: LineageInput, srcToAstrometry: ReadonlyMap<string, CalibratedGaiaRow>,
): Generator<LineageRow> {
  const rowOf = new Map<ResolvedComponent, string>();
  const minRho = minRhoPerSource(result.pairs);
  for (const p of result.pairs) {
    const a = result.astrometry.get(p)!;
    for (const [c, side] of [[p.primary, a.primary], [p.secondary, a.secondary]] as const) {
      const key = componentRowKey(p.pair, c.component);
      rowOf.set(c, key);
      const evidence = side.astrometryVia === 'unresolved' ? [] : side.from.map(sourceRowRefText);
      yield stageRow(ASTROMETRY_CODES, key, routeBranch(c, side), idParams(c), evidence);
      if (side.astrometryVia !== 'unresolved') yield* parallaxRows(key, c, side);
      yield* calibrationRows(key, c, srcToAstrometry, minRho);
    }
  }
  for (const s of result.siblingClaimed) {
    yield stageRow(ASTROMETRY_CODES, rowOf.get(s.component)!, 'refused.athyg-match-sibling-claimed', { hip: hipDesignation(s.hip) }, []);
  }
}

export function astrometryLineageLines(result: LineageInput, srcToAstrometry: ReadonlyMap<string, CalibratedGaiaRow>): LineageLine[] {
  return stageLines(ASTROMETRY_CODES, astrometryLineageRows(result, srcToAstrometry));
}

/** The `astrometry_*` count-snapshot keys, one per route and per parallax source, from the stage's lines: both unresolved codes count as `unresolved`. */
export type AstrometryCounts = Record<`astrometry_${RoutedVia}` | `astrometry_parallax_${ParallaxVia}`, number>;

export function astrometryCounts(lines: readonly LineageLine[]): AstrometryCounts {
  const perCode = foldStageLines(ASTROMETRY_CODES, lines);
  const count = (branch: Exclude<AstrometryBranch, 'refused.athyg-match-sibling-claimed'>): number => perCode[ASTROMETRY_CODES.liveCode(branch)];
  const counts = Object.fromEntries(MEASURED_VIA.map((via) => [`astrometry_${via}`, count(`route.${kebab(via)}`)])) as Record<`astrometry_${MeasuredVia}`, number>;
  const parallaxes = Object.fromEntries(PARALLAX_VIA.map((via) => [`astrometry_parallax_${via}`, count(`parallax.${kebab(via)}`)])) as Record<`astrometry_parallax_${ParallaxVia}`, number>;
  return { ...counts, ...parallaxes, astrometry_unresolved: count('route.unresolved.nothing-bound') + count('route.unresolved.identifier-bound') };
}

function unresolvedRows(what: string, rows: readonly (readonly [string, string, string])[]): [string, string][] {
  return rows.map(([wdsId, components, comp]) => [componentRowKey({ wdsId, components }, comp), what]);
}

export const ASTROMETRY_INVARIANTS: readonly LineageInvariant[] = [
  namedExceptionsInvariant(
    ASTROMETRY_CODES, 'route.unresolved.identifier-bound',
    'every component that binds a Gaia source, a HIP or an AT-HYG row gets astrometry, but the rows named',
    new Map([
      ...unresolvedRows('binds a HIP that HIP2 does not carry, with no Gaia source and no AT-HYG match', [
        ['18072-1854', 'A,BC', 'BC'],
      ]),
      ...unresolvedRows('Sirius B: binds a Gaia source whose fit is curated out', [
        ['06451-1643', 'AB', 'B'], ['06451-1643', 'Ba,Bb', 'Ba'], ['06451-1643', 'Ba,Bb', 'Bb'],
      ]),
    ]),
  ),
];
