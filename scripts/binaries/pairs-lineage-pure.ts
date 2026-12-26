// Every WDS pair row the binaries pipeline decides, keyed on its founding row, as the `pairs` lineage stage. See README.md#pairs-lineage.

import { identityRow, recordKeyCells, type IdentityRow } from '../catalog/lineage/identity/identity-pure';
import { stageLines, stageRow, type LineageLine, type LineageParams, type LineageRow } from '../catalog/lineage/lineage-row-pure';
import { kebab, outcomeCode, retired, stageCodes, taggedCodes, type StageCounts } from '../catalog/lineage/reason-codes/reason-codes-pure';
import { synthDesignation } from '../sid/sid-pure';
import { sourceRowRefText } from '../util/sources/row-ref-pure';
import { pairSyntheticIds, rowSyntheticId } from './component-tokens-pure';
import type { BlankRescueOutcome } from './load/blank-rescue-pure';
import type { ReferenceCatalogs } from './load/reference-catalogs';
import type { Stage6Result } from './multiples/attach-multiples';
import type { MultiplesRecord } from './multiples-record-pure';
import type { Stage5Result } from './optical/attach-optical';
import {
  DISAGREE_TAGS, DISAGREEMENTS, disagreementOf, isRejectedVia, keeps, OPTICAL_KEPT_VIA, OPTICAL_REJECT_VIA, OPTICAL_VIA_PROPERTIES, tagOf,
  type Judgement, type OpticalVia, type RejectedVia,
} from './optical/witnesses-pure';
import type { DecomposedPair, ResolvedComponent } from './resolve/components-pure';
import { componentIdParams } from './resolve/resolve-lineage-pure';
import { PAIRS_LINEAGE } from '../../src/catalog-format/pipeline-outputs/lineage-files';

export const PAIRS_LINEAGE_BUDGET = { gzipBytes: 2_800_000, writeMs: 2_000 };

type UnpairedBlank = Exclude<BlankRescueOutcome, 'rescued'>;

const UNPAIRED_BLANKS: Record<UnpairedBlank, string> = {
  deferred: 'A blank-components row with no ORB6 orbit or SIMBAD cross-ID for its system, left for the full blank → AB ingest.',
  donor: 'A blank-components row whose measurements an ORB6 orphan pair of its discoverer took; the orphan carries the pair on.',
  enumerated: 'A blank-components row of a system that already has an AB pair, so promoting it would write the pair twice.',
};

type RejectionTier<V extends RejectedVia> = V extends `${infer T}_rejected` ? T : never;

const rejectionTier = <V extends RejectedVia>(via: V): RejectionTier<V> => via.replace(/_rejected$/, '') as RejectionTier<V>;
const REJECTION_TIERS = OPTICAL_REJECT_VIA.map(rejectionTier);

const RETIRED_7_1_31 = retired('7.1.31');
const RETIRED_7_3_6 = retired('7.3.6');

/** The tiers whose picked pairs moved when the ranked witnesses replaced them, each with the descriptions its codes carried. */
const TIERS_KEPT_7_3_6 = {
  wds_notes: 'Stage 5 kept the pair on a WDS note flag marking it physical (T, V, Z).',
  orbit: 'Stage 5 kept the pair because Stage 4 found it an orbit.',
  gaia: 'Stage 5 kept the pair: both sides have Gaia astrometry, consistent with a bound pair.',
  asymm: 'Stage 5 kept the pair: one side\'s Gaia parallax agrees with the other\'s HIP2 anchor.',
  cpm_baseline: 'Stage 5 kept the pair: its WDS separation held still while the primary moved.',
  mag_heuristic: 'Stage 5 kept the pair on the magnitude-gap backstop, or for want of magnitudes.',
} as const;
const TIERS_REJECTED_7_3_6 = {
  wds_notes: 'Stage 5 rejected the pair on a WDS note flag marking it optical (S, U, X, Y).',
  sep_limit: 'Stage 5 rejected the pair: its components sit over 1 pc apart in 3D.',
  gaia: 'Stage 5 rejected the pair on both sides\' Gaia parallaxes or its escape-velocity gate.',
  asymm: 'Stage 5 rejected the pair: one side\'s Gaia parallax disagrees with the other\'s HIP2 anchor.',
  cpm_baseline: 'Stage 5 rejected the pair: its WDS separation drifted as a background star\'s would.',
  mag_heuristic: 'Stage 5 rejected the pair on the magnitude-gap backstop (|Δmag| > 5).',
} as const;
type TierKept = keyof typeof TIERS_KEPT_7_3_6;
type TierRejected = keyof typeof TIERS_REJECTED_7_3_6;
const TIER_KEPT_VIA = (Object.keys(TIERS_KEPT_7_3_6) as TierKept[]).map((t) => `${t}_kept` as const);
const TIER_REJECTED = Object.keys(TIERS_REJECTED_7_3_6) as TierRejected[];
const TIER_REJECTED_VIA = TIER_REJECTED.map((t) => `${t}_rejected` as const);

const DEPARTED = 'A component it names that no kept pair names leaves multiples.tsv, so a SID keyed on that component\'s synthetic key retires.';

export const PAIRS_CODES = stageCodes(PAIRS_LINEAGE.stage, {
  'duplicate-row': outcomeCode('A WDS summary row repeating another\'s wds_id, discoverer and components; the more-observed row is kept.'),
  ...taggedCodes('blank-', Object.keys(UNPAIRED_BLANKS) as UnpairedBlank[], (b) => outcomeCode(UNPAIRED_BLANKS[b])),
  ...taggedCodes('optical.', OPTICAL_KEPT_VIA, (via) => outcomeCode(OPTICAL_VIA_PROPERTIES[via].description)),
  ...taggedCodes('optical.', TIER_KEPT_VIA, (via) => outcomeCode(TIERS_KEPT_7_3_6[via.replace(/_kept$/, '') as TierKept], 'none', RETIRED_7_3_6)),
  ...taggedCodes('optical.', TIER_REJECTED_VIA, (via) => outcomeCode(TIERS_REJECTED_7_3_6[via.replace(/_rejected$/, '') as TierRejected], 'none', RETIRED_7_1_31)),
  ...taggedCodes('rejected.', TIER_REJECTED, (tier) => outcomeCode(`${TIERS_REJECTED_7_3_6[tier]} ${DEPARTED}`, 'retire', RETIRED_7_3_6)),
  ...taggedCodes('rejected.', REJECTION_TIERS, (tier) => outcomeCode(
    `${OPTICAL_VIA_PROPERTIES[`${tier}_rejected`].description} ${DEPARTED}`, 'retire',
  )),
  ...taggedCodes('disagree.', DISAGREE_TAGS, (tag) => outcomeCode(DISAGREEMENTS[tag]!)),
  'no-position': outcomeCode('A pair Stage 5 kept with no position on either side and no system anchor, so it never reaches multiples.tsv.', 'none', retired('7.3.6')),
  unplaced: outcomeCode('A pair Stage 5 kept with no distance on either side or from its system, so it never reaches multiples.tsv. A component it names that no row carries keeps its SID.', 'park'),
});

/** Pairs' count block: its lines folded per live code. */
export type PairsCounts = StageCounts<typeof PAIRS_CODES>;

export interface PairDecisions {
  readonly reference: Pick<ReferenceCatalogs, 'wdsDedup' | 'blankRescue'>;
  readonly optical: Stage5Result;
  readonly multiples: Pick<Stage6Result, 'droppedNoPosition'> & {
    readonly rows: readonly Pick<MultiplesRecord, 'systemId' | 'comp' | 'orbitRole'>[];
  };
}

function sideParams(side: 'primary' | 'secondary', c: ResolvedComponent): LineageParams {
  const ids = Object.entries(componentIdParams(c)).map(([key, value]) => [`${side}_${key}`, value]);
  return { [side]: c.component, ...Object.fromEntries(ids) };
}

/** Each side's letter, Gaia source and `hip:`, the forms trace matches a pair on. */
export function pairParams(p: DecomposedPair): LineageParams {
  return { ...sideParams('primary', p.primary), ...sideParams('secondary', p.secondary) };
}

/** What every witness heard on the pair said, by its name. */
function answerParams({ decider, heard }: Judgement): LineageParams {
  return Object.fromEntries([decider, ...heard].map(({ witness, answer }) => [witness, answer]));
}

function opticalCode(via: OpticalVia) {
  return isRejectedVia(via) ? `rejected.${kebab(rejectionTier(via))}` as const : `optical.${kebab(via)}` as const;
}

export function* pairsLineageRows({ reference, optical, multiples }: PairDecisions): Generator<LineageRow> {
  for (const { row, outcome } of reference.wdsDedup) {
    if (outcome === 'dropped') yield stageRow(PAIRS_CODES, sourceRowRefText(row.origin), 'duplicate-row', {}, []);
  }
  for (const d of reference.blankRescue) {
    if (d.outcome === 'rescued') continue;
    const evidence = d.outcome === 'donor' ? d.donatedTo.map((p) => sourceRowRefText(p.origin)) : [];
    yield stageRow(PAIRS_CODES, sourceRowRefText(d.row.origin), `blank-${d.outcome}`, {}, evidence);
  }
  for (const [p, judgement] of optical.optical) {
    const key = sourceRowRefText(p.pair.origin);
    yield stageRow(PAIRS_CODES, key, opticalCode(tagOf(judgement.decider)), pairParams(p), []);
    const disagreement = disagreementOf(judgement);
    if (disagreement !== null) yield stageRow(PAIRS_CODES, key, `disagree.${kebab(disagreement)}`, { ...pairParams(p), ...answerParams(judgement) }, []);
  }
  for (const p of multiples.droppedNoPosition) {
    yield stageRow(PAIRS_CODES, sourceRowRefText(p.pair.origin), 'unplaced', pairParams(p), []);
  }
}

export function pairsLineageLines(decisions: PairDecisions): LineageLine[] {
  return stageLines(PAIRS_CODES, pairsLineageRows(decisions));
}

const NO_IDS = { tyc: null, hip: null, hd: null, gl: null, gaiaSourceId: null } as const;

const sideSyntheticIds = (p: DecomposedPair) => pairSyntheticIds(p.primary.wdsId, p.primary.component, p.secondary.component);

/** One identity row per pair Stage 5 rejected or Stage 6 could not place that names a component no multiples.tsv row composes, carrying that component's synthetic key, so a SID keyed on it joins the pair's retire or park. */
export function pairsIdentity({ optical, multiples }: Pick<PairDecisions, 'optical' | 'multiples'>): IdentityRow[] {
  const named = multiplesSyntheticIds(multiples.rows);
  const unplaced = new Set(multiples.droppedNoPosition);
  const rows: IdentityRow[] = [];
  for (const [p, judgement] of optical.optical) {
    if (keeps(judgement) && !unplaced.has(p)) continue;
    const departed = [...new Set(sideSyntheticIds(p))].filter((id) => !named.has(id));
    if (departed.length === 0) continue;
    rows.push(identityRow(
      sourceRowRefText(p.pair.origin), recordKeyCells(NO_IDS), departed.map(synthDesignation),
    ));
  }
  return rows;
}

/** Every synthetic key a multiples.tsv row composes. */
function multiplesSyntheticIds(rows: Pick<PairDecisions, 'multiples'>['multiples']['rows']): Set<string> {
  const primaryComp = new Map(rows.filter((r) => r.orbitRole === 'primary').map((r) => [r.systemId, r.comp]));
  return new Set(rows.map((r) => rowSyntheticId(r, primaryComp.get(r.systemId) ?? null)));
}
