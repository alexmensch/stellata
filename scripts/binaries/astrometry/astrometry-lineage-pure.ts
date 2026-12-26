// Stage 3's decisions per WDS component as the astrometry lineage stage: the route it took, citing the row it read, and each AT-HYG match refused. See README.md#astrometry-lineage.

import { namedExceptionsInvariant, type LineageInvariant } from '../../catalog/lineage/lineage-invariant-pure';
import {
  foldStageLines, stageLines, stageRow, type LineageLine, type LineageParams, type LineageRow,
} from '../../catalog/lineage/lineage-row-pure';
import { decimalParam, optional, textParam } from '../../catalog/lineage/reason-codes/code-params-pure';
import { kebab, outcomeCode, refusalCode, stageCodes, taggedCodes, withParams, type Kebab } from '../../catalog/lineage/reason-codes/reason-codes-pure';
import { hipDesignation } from '../../sid/sid-pure';
import { sourceRowRefText } from '../../util/sources/row-ref-pure';
import { componentRowKey } from '../multiples-row-key-pure';
import type { ResolvedComponent } from '../resolve/components-pure';
import { componentIdParams } from '../resolve/resolve-lineage-pure';
import type { Stage3Result } from './attach-astrometry';
import { ROUTED_VIA, minRhoPerSource, type ComponentAstrometry, type RoutedVia } from './routes-pure';
import type { CalibratedGaiaRow } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import {
  ERROR_INFLATION_NOT_APPLIED, elBadryFitSample, type ErrorInflation, type ErrorInflationNotApplied,
} from '../../catalog/distance/gaia-calibration/error-inflation-pure';
import { ZERO_POINT_NOT_APPLIED, type ZeroPoint, type ZeroPointNotApplied } from '../../catalog/distance/gaia-calibration/zero-point-pure';
import { ASTROMETRY_LINEAGE } from '../../../src/catalog-format/pipeline-outputs/lineage-files';

export const ASTROMETRY_LINEAGE_BUDGET = { gzipBytes: 2_850_000, writeMs: 2_000 };

type MeasuredVia = Exclude<RoutedVia, 'unresolved'>;
const MEASURED_VIA = ROUTED_VIA.filter((v): v is MeasuredVia => v !== 'unresolved');

const ROUTE_DESCRIPTIONS: Record<MeasuredVia, string> = {
  gaia_nss_systemic: 'The component\'s Gaia 5p row, read as the NSS orbit\'s systemic motion: the source carries an NSS orbit and its 5p fit is unreliable.',
  hip2_long_baseline: 'The component\'s HIP2 row: Gaia has no usable parallax for it, or a close pair\'s Gaia and HIP2 proper motions disagree.',
  gaia_5p: 'The component\'s own Gaia 5p row.',
  gliese_trigonometric: 'The trigonometric parallax and proper motion Gliese 1991 (/data/papers/index.md#gliese1991; VizieR V/70A) prints for the component\'s catalogue record, placed at its Gaia position where Gaia gives one: neither Gaia nor HIP2 measures its parallax.',
  athyg_position: 'An AT-HYG row matched on position, the Gaia / HIP2 cascade having reached nothing.',
};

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
  ...taggedCodes('route.', MEASURED_VIA, (via) => outcomeCode(ROUTE_DESCRIPTIONS[via])),
  'route.gliese-trigonometric': withParams(outcomeCode(ROUTE_DESCRIPTIONS.gliese_trigonometric), ID_PARAMS),
  'route.unresolved.nothing-bound': outcomeCode('No route reached the component, which binds no Gaia source, HIP or AT-HYG row.'),
  'route.unresolved.identifier-bound': outcomeCode('No route reached the component, though it binds a Gaia source, a HIP or an AT-HYG row.'),
  'refused.athyg-match-sibling-claimed': refusalCode('An AT-HYG position match refused: another hierarchy-disjoint, non-partner letter of the system already binds its HIP.'),
  'calibration.zero-point.applied': withParams(
    outcomeCode('The Lindegren 2021 zero-point is subtracted from the component\'s Gaia parallax.'),
    { ...ID_PARAMS, zero_point_mas: decimalParam(PARAM_DECIMALS) },
  ),
  ...taggedCodes('calibration.zero-point.not-applied.', ZERO_POINT_NOT_APPLIED, (r) => withParams(outcomeCode(ZERO_POINT_DESCRIPTIONS[r]), ID_PARAMS)),
  'calibration.inflation.applied': withParams(
    outcomeCode('The component\'s Gaia parallax error is scaled by El-Badry 2021\'s f(G), floored at 1; the source is in the fit\'s sample (RUWE < 1.4, no companion within 5″).'),
    INFLATED_PARAMS,
  ),
  'calibration.inflation.applied.lower-limit': withParams(
    outcomeCode('The component\'s Gaia parallax error is scaled by El-Badry 2021\'s f(G), floored at 1, a lower limit: RUWE ≥ 1.4 or a companion within 5″ puts the source outside the fit\'s sample.'),
    INFLATED_PARAMS,
  ),
  ...taggedCodes('calibration.inflation.not-applied.', ERROR_INFLATION_NOT_APPLIED, (r) => withParams(outcomeCode(INFLATION_DESCRIPTIONS[r]), ID_PARAMS)),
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

/** The `astrometry_*` count-snapshot keys, one per route, from the stage's lines: both unresolved codes count as `unresolved`. */
export type AstrometryCounts = Record<`astrometry_${RoutedVia}`, number>;

export function astrometryCounts(lines: readonly LineageLine[]): AstrometryCounts {
  const perCode = foldStageLines(ASTROMETRY_CODES, lines);
  const count = (branch: Exclude<AstrometryBranch, 'refused.athyg-match-sibling-claimed'>): number => perCode[ASTROMETRY_CODES.liveCode(branch)];
  const counts = Object.fromEntries(MEASURED_VIA.map((via) => [`astrometry_${via}`, count(`route.${kebab(via)}`)])) as Record<`astrometry_${MeasuredVia}`, number>;
  return { ...counts, astrometry_unresolved: count('route.unresolved.nothing-bound') + count('route.unresolved.identifier-bound') };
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
      ...unresolvedRows('Sirius B: binds a Gaia source the astrometry pull does not carry', [
        ['06451-1643', 'AB', 'B'], ['06451-1643', 'Ba,Bb', 'Ba'], ['06451-1643', 'Ba,Bb', 'Bb'],
      ]),
    ]),
  ),
];
