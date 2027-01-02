// Every WDS pair row the binaries pipeline decides, keyed on its founding row, as the `pairs` lineage stage. See README.md#pairs-lineage.

import { identityRow, recordKeyCells, type IdentityRow } from '../catalog/lineage/identity/identity-pure';
import { stageLines, stageRow, type LineageLine, type LineageRow } from '../catalog/lineage/lineage-row-pure';
import { enumParam, optional, paramPerName, textParam, type ParamValues } from '../catalog/lineage/reason-codes/code-params-pure';
import { exactDates, kebab, outcomeCode, retired, stageCodes, taggedCodes, withParams, type StageCounts } from '../catalog/lineage/reason-codes/reason-codes-pure';
import { synthDesignation } from '../sid/sid-pure';
import { sourceRowRefText } from '../util/sources/row-ref-pure';
import type { WdsPair } from '../wds/wds-pure';
import { componentRowKey } from './multiples-row-key-pure';
import { pairSyntheticIds, rowSyntheticId, syntheticIdIn } from './component-tokens-pure';
import type { BlankRescueOutcome } from './load/blank-rescue-pure';
import type { ReferenceCatalogs } from './load/reference-catalogs';
import type { Stage6Result } from './multiples/attach-multiples';
import type { MultiplesRecord } from './multiples-record-pure';
import type { Stage5Result } from './optical/attach-optical';
import { ANSWERS, type Answer } from './optical/evidence-pure';
import {
  DISAGREE_TAGS, DISAGREEMENTS, disagreementOf, HEARD_WITNESSES, isRejectedVia, OPTICAL_KEPT_VIA, OPTICAL_REJECT_VIA,
  OPTICAL_VIA_PROPERTIES, tagOf,
  type Judgement, type OpticalVia, type RejectedVia, type HeardWitness,
} from './optical/witnesses-pure';
import type { DecomposedPair, ResolvedComponent } from './resolve/components-pure';
import { componentIdParams } from './resolve/resolve-lineage-pure';
import { PAIRS_LINEAGE } from '../../src/catalog-format/pipeline-outputs/lineage-files';

export const PAIRS_LINEAGE_BUDGET = { gzipBytes: 3_000_000, writeMs: 3_000 };

type UnpairedBlank = Exclude<BlankRescueOutcome, 'rescued'>;

const UNPAIRED_BLANKS: Record<UnpairedBlank, string> = {
  deferred: 'A blank-components row with no ORB6 orbit or SIMBAD cross-ID for its system, left for the full blank → AB ingest.',
  donor: 'A blank-components row whose measurements an ORB6 orphan pair of its discoverer took; the orphan carries the pair on.',
  enumerated: 'A blank-components row of a system that already has an AB pair, so promoting it would write the pair twice.',
};

type RejectionTier<V extends RejectedVia> = V extends `${infer T}_rejected` ? T : never;

const rejectionTier = <V extends RejectedVia>(via: V): RejectionTier<V> => via.replace(/_rejected$/, '') as RejectionTier<V>;
const REJECTION_TIERS = OPTICAL_REJECT_VIA.map(rejectionTier);

/** The tiers whose picked pairs moved when the ranked witnesses replaced them, each with the descriptions its codes carried. */
const FORMER_TIERS_KEPT = {
  wds_notes: 'Stage 5 kept the pair on a WDS note flag marking it physical (T, V, Z).',
  orbit: 'Stage 5 kept the pair because Stage 4 found it an orbit.',
  gaia: 'Stage 5 kept the pair: both sides have Gaia astrometry, consistent with a bound pair.',
  asymm: 'Stage 5 kept the pair: one side\'s Gaia parallax agrees with the other\'s HIP2 anchor.',
  cpm_baseline: 'Stage 5 kept the pair: its WDS separation held still while the primary moved.',
  mag_heuristic: 'Stage 5 kept the pair on the magnitude-gap backstop, or for want of magnitudes.',
} as const;
const FORMER_TIERS_REJECTED = {
  wds_notes: 'Stage 5 rejected the pair on a WDS note flag marking it optical (S, U, X, Y).',
  sep_limit: 'Stage 5 rejected the pair: its components sit over 1 pc apart in 3D.',
  gaia: 'Stage 5 rejected the pair on both sides\' Gaia parallaxes or its escape-velocity gate.',
  asymm: 'Stage 5 rejected the pair: one side\'s Gaia parallax disagrees with the other\'s HIP2 anchor.',
  cpm_baseline: 'Stage 5 rejected the pair: its WDS separation drifted as a background star\'s would.',
  mag_heuristic: 'Stage 5 rejected the pair on the magnitude-gap backstop (|Δmag| > 5).',
} as const;
type TierKept = keyof typeof FORMER_TIERS_KEPT;
type TierRejected = keyof typeof FORMER_TIERS_REJECTED;
const TIER_KEPT_VIA = (Object.keys(FORMER_TIERS_KEPT) as TierKept[]).map((t) => `${t}_kept` as const);
const TIER_REJECTED = Object.keys(FORMER_TIERS_REJECTED) as TierRejected[];
const TIER_REJECTED_VIA = TIER_REJECTED.map((t) => `${t}_rejected` as const);

const DEPARTED = 'A component it names that no kept pair names leaves multiples.tsv, so a SID keyed on that component\'s synthetic key retires.';

type Side = 'primary' | 'secondary';
type SideDeclarations<S extends Side> =
  Readonly<Record<S, ReturnType<typeof textParam>> & Record<`${S}_gaia` | `${S}_hip`, typeof OPTIONAL_TEXT>>;

const OPTIONAL_TEXT = optional(textParam());

/** `sideParams`' declaration. */
function sideDeclarations<S extends Side>(side: S): SideDeclarations<S> {
  return { [side]: textParam(), [`${side}_gaia`]: OPTIONAL_TEXT, [`${side}_hip`]: OPTIONAL_TEXT } as SideDeclarations<S>;
}

const PAIR_PARAMS = { ...sideDeclarations('primary'), ...sideDeclarations('secondary') };
const DISAGREE_PARAMS = { ...PAIR_PARAMS, ...paramPerName(HEARD_WITNESSES, optional(enumParam(ANSWERS))) };

const DISAGREE_ADDED = exactDates(DISAGREE_TAGS, {
  fitting_orbit_over_motion: '2026-12-28', fitting_orbit_over_parallax_gap: '2026-12-28', fitting_orbit_over_separation: '2026-12-28',
  fitting_orbit_over_wds_flag: '2026-12-28', motion_over_separation: '2026-12-28', motion_over_wds_flag: '2026-12-28',
  parallax_gap_over_motion: '2026-12-28', parallax_gap_over_wds_flag: '2026-12-28', parallax_gap_over_wide_binary: '2026-12-28',
  wds_flag_over_separation: '2026-12-28', wide_binary_over_motion: '2026-12-28', wide_binary_over_separation: '2026-12-28',
  wide_binary_over_wds_flag: '2026-12-28',
});

export const PAIRS_CODES = stageCodes(PAIRS_LINEAGE.stage, {
  'duplicate-row': withParams(outcomeCode('2026-11-15', 'A WDS summary row repeating another\'s wds_id, discoverer and components; the more-observed row is kept.'), {}),
  'one-star': withParams(outcomeCode('2027-01-01', 'A WDS entry naming the star another entry of its primary names; the star ships under the earlier letter, and a SID keyed on this entry\'s letter merges into it.', 'merge'), {}),
  ...taggedCodes('blank-', Object.keys(UNPAIRED_BLANKS) as UnpairedBlank[], { deferred: '2026-11-15', donor: '2026-11-15', enumerated: '2026-11-15' }, (added, b) => withParams(outcomeCode(added, UNPAIRED_BLANKS[b]), {})),
  ...taggedCodes('optical.', OPTICAL_KEPT_VIA, {
    fitting_orbit_kept: '2026-12-28', gaia_pair_kept: '2026-12-28', magnitude_kept: '2026-12-28', mixed_parallax_kept: '2026-12-28',
    motion_kept: '2026-12-28', moved_apart_kept: '2026-12-28', wds_flag_kept: '2026-12-28', wide_binary_kept: '2026-12-28',
  }, (added, via) => withParams(outcomeCode(added, OPTICAL_VIA_PROPERTIES[via].description), PAIR_PARAMS)),
  ...taggedCodes('optical.', TIER_KEPT_VIA, {
    wds_notes_kept: '2026-11-15', orbit_kept: '2026-11-15', gaia_kept: '2026-11-15', asymm_kept: '2026-11-15', cpm_baseline_kept: '2026-11-15',
    mag_heuristic_kept: '2026-11-15',
  }, (added, via) => outcomeCode(added, FORMER_TIERS_KEPT[via.replace(/_kept$/, '') as TierKept], 'none', retired('2026-12-28'))),
  ...taggedCodes('optical.', TIER_REJECTED_VIA, {
    wds_notes_rejected: '2026-11-15', sep_limit_rejected: '2026-11-15', gaia_rejected: '2026-11-15', asymm_rejected: '2026-11-15',
    cpm_baseline_rejected: '2026-11-15', mag_heuristic_rejected: '2026-11-15',
  }, (added, via) => outcomeCode(added, FORMER_TIERS_REJECTED[via.replace(/_rejected$/, '') as TierRejected], 'none', retired('2026-11-17'))),
  ...taggedCodes('rejected.', TIER_REJECTED, {
    wds_notes: '2026-11-17', sep_limit: '2026-11-17', gaia: '2026-11-17', asymm: '2026-11-17', cpm_baseline: '2026-11-17',
    mag_heuristic: '2026-11-17',
  }, (added, tier) => outcomeCode(added, `${FORMER_TIERS_REJECTED[tier]} ${DEPARTED}`, 'retire', retired('2026-12-28'))),
  ...taggedCodes('rejected.', REJECTION_TIERS, {
    curated: '2026-12-01', disturbed_gap: '2026-12-28', gaia_pair: '2026-12-28', magnitude: '2026-12-28', mixed_parallax: '2026-12-28',
    motion: '2026-12-28', moved_apart: '2026-12-28', parallax_gap: '2026-12-28', radial_velocity: '2026-12-28', separation: '2026-12-28',
    wds_flag: '2026-12-28',
  }, (added, tier) => withParams(
    outcomeCode(added, `${OPTICAL_VIA_PROPERTIES[`${tier}_rejected`].description} ${DEPARTED}`, 'retire'), PAIR_PARAMS,
  )),
  ...taggedCodes('disagree.', DISAGREE_TAGS, DISAGREE_ADDED, (added, tag) => withParams(outcomeCode(added, DISAGREEMENTS[tag]!), DISAGREE_PARAMS)),
  'no-position': outcomeCode('2026-11-15', 'A pair Stage 5 kept with no position on either side and no system anchor, so it never reaches multiples.tsv.', 'none', retired('2026-12-28')),
  unplaced: withParams(
    outcomeCode('2026-12-28', 'A pair Stage 5 kept with no distance on either side or from its system, so it never reaches multiples.tsv. A component it names that no row carries keeps its SID.', 'park'),
    PAIR_PARAMS,
  ),
});

/** Pairs' count block: its lines folded per live code. */
export type PairsCounts = StageCounts<typeof PAIRS_CODES>;

export interface PairDecisions {
  /** What Stage 1 did with each WDS row it dropped, merged or left blank. */
  readonly wdsRowFates: Pick<ReferenceCatalogs, 'wdsDedup' | 'mergedEntries' | 'blankRescue'>;
  readonly optical: Stage5Result;
  readonly multiples: Pick<Stage6Result, 'placed' | 'droppedNoPosition'> & {
    readonly rows: readonly Pick<MultiplesRecord, 'systemId' | 'comp' | 'orbitRole'>[];
  };
}

function sideParams<S extends Side>(side: S, c: ResolvedComponent): ParamValues<SideDeclarations<S>> {
  const ids = Object.entries(componentIdParams(c)).map(([key, value]) => [`${side}_${key}`, value]);
  return { [side]: c.component, ...Object.fromEntries(ids) } as ParamValues<SideDeclarations<S>>;
}

/** Each side's letter, Gaia source and `hip:`, the forms trace matches a pair on. */
export function pairParams(p: DecomposedPair): ParamValues<typeof PAIR_PARAMS> {
  return { ...sideParams('primary', p.primary), ...sideParams('secondary', p.secondary) };
}

/** What every witness heard on the pair said, by its name. */
function answerParams({ decider, heard }: Judgement): Readonly<Partial<Record<HeardWitness, Answer>>> {
  return Object.fromEntries([decider, ...heard].map(({ witness, answer }) => [witness, answer]));
}

function opticalCode(via: OpticalVia) {
  return isRejectedVia(via) ? `rejected.${kebab(rejectionTier(via))}` as const : `optical.${kebab(via)}` as const;
}

export function* pairsLineageRows({ wdsRowFates, optical, multiples }: PairDecisions): Generator<LineageRow> {
  for (const { row, outcome } of wdsRowFates.wdsDedup) {
    if (outcome === 'dropped') yield stageRow(PAIRS_CODES, sourceRowRefText(row.origin), 'duplicate-row', {}, []);
  }
  for (const { verdict, dropped, kept } of wdsRowFates.mergedEntries) {
    yield stageRow(PAIRS_CODES, sourceRowRefText(dropped.origin), 'one-star', {}, [componentRowKey(kept, verdict.first.comp)]);
  }
  for (const d of wdsRowFates.blankRescue) {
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

/** One identity row per entry merged into another, and per pair Stage 5 rejected or Stage 6 could not place, that names a component no multiples.tsv row composes, carrying that component's synthetic key, so a SID keyed on it joins the pair's merge, retire or park. */
export function pairsIdentity({ wdsRowFates, optical, multiples }: { readonly wdsRowFates: Pick<ReferenceCatalogs, 'mergedEntries'> } & Pick<PairDecisions, 'optical' | 'multiples'>): IdentityRow[] {
  const named = multiplesSyntheticIds(multiples.rows);
  const placed = new Set(multiples.placed);
  const rows: IdentityRow[] = [];
  const depart = ({ origin }: WdsPair, ids: readonly string[]): void => {
    const departed = [...new Set(ids)].filter((id) => !named.has(id));
    if (departed.length > 0) rows.push(identityRow(sourceRowRefText(origin), recordKeyCells(NO_IDS), departed.map(synthDesignation)));
  };
  for (const { verdict, dropped } of wdsRowFates.mergedEntries) depart(dropped, [syntheticIdIn(verdict.wdsId, verdict.second.letter)]);
  for (const p of optical.optical.keys()) {
    if (!placed.has(p)) depart(p.pair, sideSyntheticIds(p));
  }
  return rows;
}

/** Every synthetic key a multiples.tsv row composes. */
function multiplesSyntheticIds(rows: Pick<PairDecisions, 'multiples'>['multiples']['rows']): Set<string> {
  const primaryComp = new Map(rows.filter((r) => r.orbitRole === 'primary').map((r) => [r.systemId, r.comp]));
  return new Set(rows.map((r) => rowSyntheticId(r, primaryComp.get(r.systemId) ?? null)));
}
