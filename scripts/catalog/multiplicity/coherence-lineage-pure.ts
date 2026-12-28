// System distance coherence as a lineage stage: its reason codes and the one serialiser over its verdicts. See README.md#coherence-lineage.

import {
  stageLines, stageRow, type LineageLine, type LineageRow,
} from '../lineage/lineage-row-pure';
import { decimalParam } from '../lineage/reason-codes/code-params-pure';
import { codeCount, outcomeCode, refusalCode, RETIRED, stageCodes, withParams, type CodeParams, type StageCounts } from '../lineage/reason-codes/reason-codes-pure';
import { AV_PARAM_DECIMALS } from '../photometry/brightness-colour-lineage-pure';
import { ABSMAG_PARAM_DECIMALS, RADIUS_FACTOR_PARAM_DECIMALS } from '../spectral/size-lineage-pure';
import type { CoherenceVerdict } from './system-coherence';
import { COHERENCE_LINEAGE } from '../../../src/catalog-format/pipeline-outputs/lineage-files';
import type { Unsorted } from '../record/record-phase';

export const COHERENCE_LINEAGE_BUDGET = { gzipBytes: 8_700_000, writeMs: 18_000 };

const PC_PARAM_DECIMALS = 6;
const PC = decimalParam(PC_PARAM_DECIMALS);
const AV = decimalParam(AV_PARAM_DECIMALS);
const CI_PARAM_DECIMALS = 4;

const ANCHOR = 'The record is its WDS system\'s distance anchor, the best-tier member, and the system\'s snapped members move onto its distance';
const INCONSISTENT = 'The record wins its system\'s anchor pick, but its catalogue distance contradicts its own parallax by more than 3 sigma and 20%, so the system is skipped';
const UNPLACED = 'The record wins its system\'s anchor pick but has no positive finite distance, so the system is skipped';
const MEMBER_WON = ': a non-primary member that outranks the pair primary.';
const ANCHOR_WON = ': the pair primary, outranked by no member.';
const PRECISION_VETOED = ': the pair primary, kept because its parallax is more precise than the member that outranks it.';

export const COHERENCE_CODES = stageCodes(COHERENCE_LINEAGE.stage, {
  anchor: outcomeCode(`${ANCHOR}.`, 'none', RETIRED),
  'anchor.member-won': outcomeCode(`${ANCHOR}${MEMBER_WON}`, 'none', RETIRED),
  'anchor.anchor-won': outcomeCode(`${ANCHOR}${ANCHOR_WON}`, 'none', RETIRED),
  'anchor.precision-vetoed': outcomeCode(`${ANCHOR}${PRECISION_VETOED}`, 'none', RETIRED),
  'anchor.inconsistent': outcomeCode(`${INCONSISTENT}.`, 'none', RETIRED),
  'anchor.inconsistent.member-won': outcomeCode(`${INCONSISTENT}${MEMBER_WON}`, 'none', RETIRED),
  'anchor.inconsistent.anchor-won': outcomeCode(`${INCONSISTENT}${ANCHOR_WON}`, 'none', RETIRED),
  'anchor.inconsistent.precision-vetoed': outcomeCode(`${INCONSISTENT}${PRECISION_VETOED}`, 'none', RETIRED),
  'anchor.unplaced': outcomeCode(`${UNPLACED}.`, 'none', RETIRED),
  'anchor.unplaced.member-won': outcomeCode(`${UNPLACED}${MEMBER_WON}`, 'none', RETIRED),
  'anchor.unplaced.anchor-won': outcomeCode(`${UNPLACED}${ANCHOR_WON}`, 'none', RETIRED),
  'anchor.unplaced.precision-vetoed': outcomeCode(`${UNPLACED}${PRECISION_VETOED}`, 'none', RETIRED),
  snapped: outcomeCode('The record moves radially onto its system anchor\'s distance: its parallax gap from the anchor is at most 3 sigma of the combined error, or that error is zero; with no parallax, its distance is within 20% or 1 pc of the anchor\'s.', 'none', RETIRED),
  'brightness.held': outcomeCode('The snapped record keeps its de-extincted apparent magnitude across the move, so its absmag shifts by 5·log₁₀(from/to) to params.absmag, the absmag it ships unless promotion changes it later.', 'none', RETIRED),
  'size.rescaled': outcomeCode('The snapped record\'s radius scales with its absmag shift at fixed Teff (R ∝ √L), by params.factor, the radius it ships unless promotion re-derives it later.', 'none', RETIRED),
  'unmoved.at-anchor-distance': outcomeCode('The record already sits at its system anchor\'s distance.', 'none', RETIRED),
  'kept.significant-depth': outcomeCode('The record\'s parallax gap from its system anchor is more than 3 sigma of a nonzero combined error, a measured depth, so it keeps its own distance.', 'none', RETIRED),
  'kept.wide-gap': outcomeCode('The record has no parallax error model and sits more than 20% and 1 pc from its system anchor, so it keeps its own distance.', 'none', RETIRED),
  'kept.member-unplaced': outcomeCode('The record has no positive finite distance to move from, so it keeps its own.', 'none', RETIRED),
  'kept.anchor-inconsistent': outcomeCode('The record\'s system anchor contradicts its own parallax, so the system is skipped and the record keeps its own distance.', 'none', RETIRED),
  'kept.anchor-unplaced': outcomeCode('The record\'s system anchor has no positive finite distance, so the system is skipped and the record keeps its own distance.', 'none', RETIRED),
  'not-applicable': outcomeCode('The record is in no kept-physical WDS system with two or more resolved catalogue records, so coherence decides nothing for it.', 'none', RETIRED),
  moved: withParams(outcomeCode('The record moves along its own direction from its catalogue distance to the one its system is placed at, params.to_pc, read from the multiples.tsv row cited.'), { from_pc: PC, to_pc: PC }),
  'moved.brightness': withParams(outcomeCode('The moved record keeps its measured V: params.absmag is that V at the new distance less the Sol-to-star A_V there, the absmag it ships unless promotion changes it later.'), { absmag: decimalParam(ABSMAG_PARAM_DECIMALS), av_from: AV, av_to: AV }),
  'moved.colour': withParams(outcomeCode('The moved record keeps its measured B−V: params.ci is that B−V less the reddening at the new distance, the ci it ships unless promotion changes it later.'), { ci: decimalParam(CI_PARAM_DECIMALS) }),
  'moved.size': withParams(outcomeCode('The moved record\'s radius scales with its absmag shift at fixed Teff (R ∝ √L), by params.factor, the radius it ships unless promotion re-derives it later.'), { factor: decimalParam(RADIUS_FACTOR_PARAM_DECIMALS) }),
  'unmoved.at-system-distance': withParams(outcomeCode('The record already sits at the distance its system is placed at, which the multiples.tsv row cited states.'), {}),
  'unmoved.unplaced': withParams(outcomeCode('No pair row of the record states a distance, so it keeps its catalogue one.'), {}),
  'closer-pair': withParams(refusalCode('A distance another pair row of the record states, set aside for that of its closest pair on the sky.'), { pc: PC }),
  'no-pair': withParams(outcomeCode('No kept pair row names the record, so it keeps its catalogue distance.'), {}),
});

type Branch = Parameters<typeof COHERENCE_CODES.liveCode>[0];

/** Coherence's count block: its lines folded per live code. */
export type CoherenceCounts = StageCounts<typeof COHERENCE_CODES>;

export function coherenceSummary(counts: CoherenceCounts): string {
  const n = codeCount(COHERENCE_CODES, counts);
  return `  system distance coherence: ${n('moved')} records moved to their system's distance, `
    + `${n('unmoved.at-system-distance')} already there, ${n('unmoved.unplaced')} in a system with none; ${n('closer-pair')} distances of a wider pair set aside`;
}

function rowOf<B extends Branch>(key: string, branch: B, params: CodeParams<typeof COHERENCE_CODES, B>, evidence: readonly string[]): LineageRow {
  return stageRow(COHERENCE_CODES, key, branch, params, evidence);
}

const pcText = (pc: number): string => pc.toFixed(PC_PARAM_DECIMALS);

const avText = (av: number): string => av.toFixed(AV_PARAM_DECIMALS);

function verdictRows({ originKey: key, ciObserved }: Unsorted[number], v: CoherenceVerdict): LineageRow[] {
  const outranked = v.outranked.map((o) => rowOf(key, 'closer-pair', { pc: pcText(o.pc) }, [o.row]));
  switch (v.kind) {
    case 'moved': {
      const { from, to, photometry: { absmag, ci, radiusFactor } } = v;
      return [
        rowOf(key, 'moved', { from_pc: pcText(from.pc), to_pc: pcText(to.pc) }, [v.row]),
        rowOf(key, 'moved.brightness', { absmag: absmag.toFixed(ABSMAG_PARAM_DECIMALS), av_from: avText(from.av), av_to: avText(to.av) }, []),
        ...(ciObserved && from.av !== to.av ? [rowOf(key, 'moved.colour', { ci: ci.toFixed(CI_PARAM_DECIMALS) }, [])] : []),
        rowOf(key, 'moved.size', { factor: radiusFactor.toFixed(RADIUS_FACTOR_PARAM_DECIMALS) }, []),
        ...outranked,
      ];
    }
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
    const star = stars[idx];
    const v = byIdx.get(idx);
    if (v === undefined) yield rowOf(star.originKey, 'no-pair', {}, []);
    else yield* verdictRows(star, v);
  }
}

/** Lines, never rows: the stage covers every record, so its rows are not held as objects. */
export function coherenceLineageLines(verdicts: readonly CoherenceVerdict[], stars: Unsorted): LineageLine[] {
  return stageLines(COHERENCE_CODES, coherenceLineageRows(verdicts, stars));
}
