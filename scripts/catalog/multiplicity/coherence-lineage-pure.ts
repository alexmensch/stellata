// System distance coherence as a lineage stage: its reason codes and the one serialiser over its verdicts. See README.md#coherence-lineage.

import {
  stageLines, stageRow, type LineageLine, type LineageRow,
} from '../lineage/lineage-row-pure';
import { codeCount, outcomeCode, refusalCode, stageCodes, retired, type StageCounts } from '../lineage/reason-codes/reason-codes-pure';
import { ABSMAG_PARAM_DECIMALS, RADIUS_FACTOR_PARAM_DECIMALS } from '../spectral/size-lineage-pure';
import type { CoherenceVerdict } from './system-coherence';
import { COHERENCE_LINEAGE } from '../../../src/catalog-format/pipeline-outputs/lineage-files';
import type { Unsorted } from '../record/record-phase';

export const COHERENCE_LINEAGE_BUDGET = { gzipBytes: 8_200_000, writeMs: 18_000 };

const RETIRED_7_1_16 = retired('7.1.16');
const RETIRED_7_3_6 = retired('7.3.6');

const ANCHOR = 'The record is its WDS system\'s distance anchor, the best-tier member, and the system\'s snapped members move onto its distance';
const INCONSISTENT = 'The record wins its system\'s anchor pick, but its catalogue distance contradicts its own parallax by more than 3 sigma and 20%, so the system is skipped';
const UNPLACED = 'The record wins its system\'s anchor pick but has no positive finite distance, so the system is skipped';
const MEMBER_WON = ': a non-primary member that outranks the pair primary.';
const ANCHOR_WON = ': the pair primary, outranked by no member.';
const PRECISION_VETOED = ': the pair primary, kept because its parallax is more precise than the member that outranks it.';

export const COHERENCE_CODES = stageCodes(COHERENCE_LINEAGE.stage, {
  anchor: outcomeCode(`${ANCHOR}.`, 'none', RETIRED_7_1_16),
  'anchor.member-won': outcomeCode(`${ANCHOR}${MEMBER_WON}`, 'none', RETIRED_7_3_6),
  'anchor.anchor-won': outcomeCode(`${ANCHOR}${ANCHOR_WON}`, 'none', RETIRED_7_3_6),
  'anchor.precision-vetoed': outcomeCode(`${ANCHOR}${PRECISION_VETOED}`, 'none', RETIRED_7_3_6),
  'anchor.inconsistent': outcomeCode(`${INCONSISTENT}.`, 'none', RETIRED_7_1_16),
  'anchor.inconsistent.member-won': outcomeCode(`${INCONSISTENT}${MEMBER_WON}`, 'none', RETIRED_7_3_6),
  'anchor.inconsistent.anchor-won': outcomeCode(`${INCONSISTENT}${ANCHOR_WON}`, 'none', RETIRED_7_3_6),
  'anchor.inconsistent.precision-vetoed': outcomeCode(`${INCONSISTENT}${PRECISION_VETOED}`, 'none', RETIRED_7_3_6),
  'anchor.unplaced': outcomeCode(`${UNPLACED}.`, 'none', RETIRED_7_1_16),
  'anchor.unplaced.member-won': outcomeCode(`${UNPLACED}${MEMBER_WON}`, 'none', RETIRED_7_3_6),
  'anchor.unplaced.anchor-won': outcomeCode(`${UNPLACED}${ANCHOR_WON}`, 'none', RETIRED_7_3_6),
  'anchor.unplaced.precision-vetoed': outcomeCode(`${UNPLACED}${PRECISION_VETOED}`, 'none', RETIRED_7_3_6),
  snapped: outcomeCode('The record moves radially onto its system anchor\'s distance: its parallax gap from the anchor is at most 3 sigma of the combined error, or that error is zero; with no parallax, its distance is within 20% or 1 pc of the anchor\'s.', 'none', RETIRED_7_3_6),
  'brightness.held': outcomeCode('The snapped record keeps its de-extincted apparent magnitude across the move, so its absmag shifts by 5·log₁₀(from/to) to params.absmag, the absmag it ships unless promotion changes it later.', 'none', RETIRED_7_3_6),
  'size.rescaled': outcomeCode('The snapped record\'s radius scales with its absmag shift at fixed Teff (R ∝ √L), by params.factor, the radius it ships unless promotion re-derives it later.', 'none', RETIRED_7_3_6),
  'unmoved.at-anchor-distance': outcomeCode('The record already sits at its system anchor\'s distance.', 'none', RETIRED_7_3_6),
  'kept.significant-depth': outcomeCode('The record\'s parallax gap from its system anchor is more than 3 sigma of a nonzero combined error, a measured depth, so it keeps its own distance.', 'none', RETIRED_7_3_6),
  'kept.wide-gap': outcomeCode('The record has no parallax error model and sits more than 20% and 1 pc from its system anchor, so it keeps its own distance.', 'none', RETIRED_7_3_6),
  'kept.member-unplaced': outcomeCode('The record has no positive finite distance to move from, so it keeps its own.', 'none', RETIRED_7_3_6),
  'kept.anchor-inconsistent': outcomeCode('The record\'s system anchor contradicts its own parallax, so the system is skipped and the record keeps its own distance.', 'none', RETIRED_7_3_6),
  'kept.anchor-unplaced': outcomeCode('The record\'s system anchor has no positive finite distance, so the system is skipped and the record keeps its own distance.', 'none', RETIRED_7_3_6),
  'not-applicable': outcomeCode('The record is in no kept-physical WDS system with two or more resolved catalogue records, so coherence decides nothing for it.', 'none', RETIRED_7_3_6),
  moved: outcomeCode('The record moves along its own direction from its catalogue distance to the one its system is placed at, params.to_pc, read from the multiples.tsv row cited.'),
  'moved.brightness': outcomeCode('The moved record keeps its de-extincted apparent magnitude, so its absmag shifts by 5·log₁₀(from/to) to params.absmag, the absmag it ships unless promotion changes it later.'),
  'moved.size': outcomeCode('The moved record\'s radius scales with its absmag shift at fixed Teff (R ∝ √L), by params.factor, the radius it ships unless promotion re-derives it later.'),
  'unmoved.at-system-distance': outcomeCode('The record already sits at the distance its system is placed at, which the multiples.tsv row cited states.'),
  'unmoved.unplaced': outcomeCode('No pair row of the record states a distance, so it keeps its catalogue one.'),
  'closer-pair': refusalCode('A distance another pair row of the record states, set aside for that of its closest pair on the sky.'),
  'no-pair': outcomeCode('No kept pair row names the record, so it keeps its catalogue distance.'),
});

type Branch = Parameters<typeof COHERENCE_CODES.liveCode>[0];

/** Coherence's count block: its lines folded per live code. */
export type CoherenceCounts = StageCounts<typeof COHERENCE_CODES>;

export function coherenceSummary(counts: CoherenceCounts): string {
  const n = codeCount(COHERENCE_CODES, counts);
  return `  system distance coherence: ${n('moved')} records moved to their system's distance, `
    + `${n('unmoved.at-system-distance')} already there, ${n('unmoved.unplaced')} in a system with none; ${n('closer-pair')} distances of a wider pair set aside`;
}

/** Each code's params, declared once beside the codes. */
type ParamsOf<B extends Branch> =
  B extends 'moved' ? { from_pc: string; to_pc: string }
  : B extends 'moved.brightness' ? { absmag: string }
  : B extends 'moved.size' ? { factor: string }
  : B extends 'closer-pair' ? { pc: string }
  : Record<string, never>;

function rowOf<B extends Branch>(key: string, branch: B, params: ParamsOf<B>, evidence: readonly string[]): LineageRow {
  return stageRow(COHERENCE_CODES, key, branch, params, evidence);
}

function verdictRows(key: string, v: CoherenceVerdict): LineageRow[] {
  const outranked = v.outranked.map((o) => rowOf(key, 'closer-pair', { pc: String(o.pc) }, [o.row]));
  switch (v.kind) {
    case 'moved':
      return [
        rowOf(key, 'moved', { from_pc: String(v.fromPc), to_pc: String(v.toPc) }, [v.row]),
        rowOf(key, 'moved.brightness', { absmag: v.toAbsmag.toFixed(ABSMAG_PARAM_DECIMALS) }, []),
        rowOf(key, 'moved.size', { factor: v.radiusFactor.toFixed(RADIUS_FACTOR_PARAM_DECIMALS) }, []),
        ...outranked,
      ];
    case 'at-system-distance':
      return [rowOf(key, 'unmoved.at-system-distance', {}, [v.row]), ...outranked];
    case 'unplaced':
      return [rowOf(key, 'unmoved.unplaced', {}, [v.row])];
    default: {
      const unmapped: never = v;
      throw new Error(`coherence verdict with no row mapping: ${JSON.stringify(unmapped)}`);
    }
  }
}

/** Every record's rows: its verdict's, or `coherence.no-pair`. */
export function* coherenceLineageRows(verdicts: readonly CoherenceVerdict[], stars: Unsorted): Generator<LineageRow> {
  const byIdx = new Map(verdicts.map((v) => [v.idx, v]));
  for (let idx = 0; idx < stars.length; idx++) {
    const { originKey } = stars[idx];
    const v = byIdx.get(idx);
    if (v === undefined) yield rowOf(originKey, 'no-pair', {}, []);
    else yield* verdictRows(originKey, v);
  }
}

/** Lines, never rows: the stage covers every record, so its rows are not held as objects. */
export function coherenceLineageLines(verdicts: readonly CoherenceVerdict[], stars: Unsorted): LineageLine[] {
  return stageLines(COHERENCE_CODES, coherenceLineageRows(verdicts, stars));
}
