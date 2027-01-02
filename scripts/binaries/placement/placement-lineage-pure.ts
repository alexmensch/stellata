// Each group's distance and what it rests on, each measurement left out of it, and each member nothing checked, as the system-placement lineage stage. See README.md#system-placement-lineage.

import { namedExceptionsInvariant, type LineageInvariant } from '../../catalog/lineage/invariants/lineage-invariant-pure';
import { stageLines, stageRow, type LineageLine, type LineageRow } from '../../catalog/lineage/lineage-row-pure';
import { decimalParam, enumParam, optional, textParam } from '../../catalog/lineage/reason-codes/code-params-pure';
import { kebab, outcomeCode, refusalCode, stageCodes, taggedCodes, withParams, type StageCounts } from '../../catalog/lineage/reason-codes/reason-codes-pure';
import { groupBy } from '../../util/map-buckets-pure';
import { sourceRowRefText } from '../../util/sources/row-ref-pure';
import { measuredParallax, type Parallax } from '../astrometry/parallax-pure';
import type { Stage3Result } from '../astrometry/attach-astrometry';
import { componentRowKey } from '../multiples-row-key-pure';
import type { Stage5Result } from '../optical/attach-optical';
import { keeps } from '../optical/witnesses-pure';
import type { DecomposedPair } from '../resolve/components-pure';
import { SYSTEM_PLACEMENT_LINEAGE } from '../../../src/catalog-format/pipeline-outputs/lineage-files';
import { RADIAL_SEPARATION_SIGMA } from '../optical/separation-pure';
import { DISTANCE_LAYERS } from '../../catalog/distance/refinement/distance-overrides-pure';
import { pairTokens, REAL_DEPTH_RATIO_MAX, UNPLACED_REASONS, type SystemPlacement, type UnplacedReason } from './placement-pure';

export const SYSTEM_PLACEMENT_LINEAGE_BUDGET = { gzipBytes: 1_500_000, writeMs: 2_000 };

const UNPLACED_TEXT: Record<UnplacedReason, string> = {
  primary_unmeasured: 'its primary states neither a parallax nor a proper motion, so nothing shows its measured members belong to it. Each of those keeps its own distance.',
  nothing_measured: 'none of its components measures a parallax.',
};

const PARALLAX_PARAM_DECIMALS = 4;
const MAS = decimalParam(PARALLAX_PARAM_DECIMALS);
const PARALLAX_PARAMS = { mas: MAS, error_mas: optional(MAS) };
const PC_PARAM_DECIMALS = 4;
const DISTANCE_PARAMS = { pc: decimalParam(PC_PARAM_DECIMALS), pc_via: enumParam(DISTANCE_LAYERS) };
const GROUP_PARAMS = { components: textParam() };

export const SYSTEM_PLACEMENT_CODES = stageCodes(SYSTEM_PLACEMENT_LINEAGE.stage, {
  placed: withParams(
    outcomeCode('2026-12-28', 'The one distance of a group of components that belong together: the inverse-variance mean of its agreeing parallaxes, inverted, or where only one counts, the distance the catalogue gives that star alone (pc_via).'),
    { ...GROUP_PARAMS, ...PARALLAX_PARAMS, ...DISTANCE_PARAMS },
  ),
  apart: withParams(
    outcomeCode('2026-12-28', `Components of a system kept at a distance of their own: their parallax differs from the system's by ${RADIAL_SEPARATION_SIGMA}σ or more, by no more depth than ${REAL_DEPTH_RATIO_MAX} times their separation on the sky.`),
    { ...GROUP_PARAMS, ...PARALLAX_PARAMS, ...DISTANCE_PARAMS },
  ),
  ...taggedCodes('unplaced.', UNPLACED_REASONS, { nothing_measured: '2026-12-28', primary_unmeasured: '2026-12-28' }, (added, reason) => withParams(outcomeCode(added, `A group of components with no distance: ${UNPLACED_TEXT[reason]}`), GROUP_PARAMS)),
  'left-out': withParams(
    refusalCode('2026-12-28', 'A component\'s parallax that disagrees with its group\'s, so it is drawn at the group\'s distance and not at its own.'),
    { ...PARALLAX_PARAMS, group_mas: MAS, group_error_mas: optional(MAS) },
  ),
  unconfirmed: withParams(
    outcomeCode('2026-12-28', 'A component kept in its system with nothing to check it: it measures no parallax, and only the magnitude backstop kept its pairs.'),
    {},
  ),
});

export type SystemPlacementCounts = StageCounts<typeof SYSTEM_PLACEMENT_CODES>;

export interface PlacementDecisions {
  readonly astrometry: Pick<Stage3Result, 'pairs' | 'astrometry'>;
  readonly optical: Stage5Result;
  readonly placement: Pick<SystemPlacement, 'groups'>;
}

const masText = (mas: number): string => mas.toFixed(PARALLAX_PARAM_DECIMALS);

const parallaxParams = ({ parallaxMas, parallaxErrorMas }: Parallax) => ({
  mas: masText(parallaxMas), ...(parallaxErrorMas === null ? {} : { error_mas: masText(parallaxErrorMas) }),
});

const groupParallaxParams = (parallax: Parallax) => {
  const { mas, error_mas } = parallaxParams(parallax);
  return { group_mas: mas, ...(error_mas === undefined ? {} : { group_error_mas: error_mas }) };
};

/** Each component's row key: the first pair, in pair order, that names it. */
function componentKeys(pairs: readonly DecomposedPair[]): ReadonlyMap<string, string> {
  const keys = new Map<string, string>();
  for (const p of pairs) {
    const [primary, secondary] = pairTokens(p);
    for (const [token, written] of [[primary, p.primary.component], [secondary, p.secondary.component]]) {
      if (!keys.has(token)) keys.set(token, componentRowKey(p.pair, written));
    }
  }
  return keys;
}

/** The components of one system that no parallax and no witness but the last speaks for. */
function unconfirmed(pairs: readonly DecomposedPair[], { astrometry, optical }: PlacementDecisions): readonly string[] {
  const checked = new Map<string, boolean>();
  for (const p of pairs) {
    const judgement = optical.optical.get(p)!;
    if (!keeps(judgement)) continue;
    const { primary, secondary } = astrometry.astrometry.get(p)!;
    pairTokens(p).forEach((token, i) => {
      const measured = measuredParallax(i === 0 ? primary : secondary) !== null;
      checked.set(token, (checked.get(token) ?? false) || measured || judgement.decider.witness !== 'magnitude');
    });
  }
  return [...checked].filter(([, known]) => !known).map(([token]) => token);
}

export function* placementLineageRows(decisions: PlacementDecisions): Generator<LineageRow> {
  const groups = groupBy(decisions.placement.groups, (g) => g.wdsId);
  for (const [wdsId, pairs] of groupBy(decisions.astrometry.pairs, (p) => p.pair.wdsId)) {
    const keys = componentKeys(pairs);
    for (const { components, outcome } of groups.get(wdsId) ?? []) {
      const key = keys.get(components[0])!;
      const params = { components: components.join(' ') };
      if (outcome.kind === 'unplaced') {
        yield stageRow(SYSTEM_PLACEMENT_CODES, key, `unplaced.${kebab(outcome.reason)}`, params, []);
        continue;
      }
      const { distance } = outcome;
      yield stageRow(SYSTEM_PLACEMENT_CODES, key, outcome.kind, {
        ...params, ...parallaxParams(outcome.parallax), pc: distance.distPc.toFixed(PC_PARAM_DECIMALS), pc_via: distance.via,
      }, [...outcome.from, ...(distance.readOff === null ? [] : [distance.readOff])].map(sourceRowRefText));
      for (const r of outcome.refused) {
        yield stageRow(SYSTEM_PLACEMENT_CODES, keys.get(r.component)!, 'left-out', { ...parallaxParams(r.parallax), ...groupParallaxParams(outcome.parallax) }, [sourceRowRefText(r.ref)]);
      }
    }
    for (const token of unconfirmed(pairs, decisions)) yield stageRow(SYSTEM_PLACEMENT_CODES, keys.get(token)!, 'unconfirmed', {}, []);
  }
}

export function placementLineageLines(decisions: PlacementDecisions): LineageLine[] {
  return stageLines(SYSTEM_PLACEMENT_CODES, placementLineageRows(decisions));
}

/** Proxima (14396-6050 C), Fomalhaut (22577-2937 A) and AT Mic (20452-3120 B) among them. */
const APART: readonly (readonly [wdsId: string, components: string, first: string])[] = [
  ['00057+4549', 'AB', 'A'], ['00315-6257', 'AB', 'A'], ['00315-6257', 'AE', 'E'], ['00315-6257', 'AF', 'F'],
  ['00409+3107', 'AB', 'B'], ['01024+0504', 'AB', 'A'], ['02132+4030', 'AB', 'B'], ['02165-5131', 'AC', 'C'],
  ['03165-3541', 'AB', 'A'], ['03454+7259', 'AC', 'C'], ['03503-0131', 'AE', 'E'], ['04070-1000', 'AB', 'A'],
  ['06138-2352', 'AC', 'C'], ['12417+5543', 'AB', 'B'], ['13470+3833', 'AC', 'C'], ['14153+0308', 'AB', 'A'],
  ['14396-6050', 'AC', 'C'], ['16278-0822', 'AC', 'C'], ['16568-3906', 'AC', 'C'], ['17350+6153', 'AB', 'A'],
  ['19106-4134', 'AB', 'B'], ['19464+3344', 'AB', 'B'], ['20452-3120', 'AB', 'B'], ['20489-6847', 'AB', 'B'],
  ['21105+2227', 'AB', 'A'], ['22375-6706', 'AB', 'A'], ['22577-2937', 'AB', 'A'], ['23506+5412', 'AC', 'C'],
];

export const SYSTEM_PLACEMENT_INVARIANTS: readonly LineageInvariant[] = [
  namedExceptionsInvariant(
    SYSTEM_PLACEMENT_CODES, 'apart', 'no component keeps a distance apart from its system\'s, but those named',
    new Map(APART.map(([wdsId, components, first]) => [
      componentRowKey({ wdsId, components }, first), `its depth from the system is within ${REAL_DEPTH_RATIO_MAX} times its separation on the sky, as a real one is`,
    ])),
  ),
];
