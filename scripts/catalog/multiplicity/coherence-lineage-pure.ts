// System distance coherence as a lineage stage: its reason codes and the one serialiser over its verdicts. See README.md#coherence-lineage.

import {
  stageLines, stageRow, type LineageLine, type LineageParams, type LineageRow,
} from '../lineage/lineage-row-pure';
import { outcomeCode, stageCodes, retired, type StageCounts } from '../lineage/reason-codes/reason-codes-pure';
import { emptyTallyPartition } from '../../util/counts/tally-pure';
import { sourceRowRefText } from '../../util/sources/row-ref-pure';
import { ABSMAG_PARAM_DECIMALS, RADIUS_FACTOR_PARAM_DECIMALS } from '../spectral/size-lineage-pure';
import { type AnchorTier, type CoherenceAnchor, type MemberVerdict, type SystemVerdict } from './system-coherence';
import { COHERENCE_LINEAGE } from '../../../src/catalog-format/pipeline-outputs/lineage-files';
import type { Unsorted } from '../record/record-phase';

export const COHERENCE_LINEAGE_BUDGET = { gzipBytes: 8_200_000, writeMs: 18_000 };

const RETIRED_7_1_16 = retired('7.1.16');

const ANCHOR = 'The record is its WDS system\'s distance anchor, the best-tier member, and the system\'s snapped members move onto its distance';
const INCONSISTENT = 'The record wins its system\'s anchor pick, but its catalogue distance contradicts its own parallax by more than 3 sigma and 20%, so the system is skipped';
const UNPLACED = 'The record wins its system\'s anchor pick but has no positive finite distance, so the system is skipped';
const MEMBER_WON = ': a non-primary member that outranks the pair primary.';
const ANCHOR_WON = ': the pair primary, outranked by no member.';
const PRECISION_VETOED = ': the pair primary, kept because its parallax is more precise than the member that outranks it.';

export const COHERENCE_CODES = stageCodes(COHERENCE_LINEAGE.stage, {
  anchor: outcomeCode(`${ANCHOR}.`, 'none', RETIRED_7_1_16),
  'anchor.member-won': outcomeCode(`${ANCHOR}${MEMBER_WON}`),
  'anchor.anchor-won': outcomeCode(`${ANCHOR}${ANCHOR_WON}`),
  'anchor.precision-vetoed': outcomeCode(`${ANCHOR}${PRECISION_VETOED}`),
  'anchor.inconsistent': outcomeCode(`${INCONSISTENT}.`, 'none', RETIRED_7_1_16),
  'anchor.inconsistent.member-won': outcomeCode(`${INCONSISTENT}${MEMBER_WON}`),
  'anchor.inconsistent.anchor-won': outcomeCode(`${INCONSISTENT}${ANCHOR_WON}`),
  'anchor.inconsistent.precision-vetoed': outcomeCode(`${INCONSISTENT}${PRECISION_VETOED}`),
  'anchor.unplaced': outcomeCode(`${UNPLACED}.`, 'none', RETIRED_7_1_16),
  'anchor.unplaced.member-won': outcomeCode(`${UNPLACED}${MEMBER_WON}`),
  'anchor.unplaced.anchor-won': outcomeCode(`${UNPLACED}${ANCHOR_WON}`),
  'anchor.unplaced.precision-vetoed': outcomeCode(`${UNPLACED}${PRECISION_VETOED}`),
  snapped: outcomeCode('The record moves radially onto its system anchor\'s distance: its parallax gap from the anchor is at most 3 sigma of the combined error, or that error is zero; with no parallax, its distance is within 20% or 1 pc of the anchor\'s.'),
  'brightness.held': outcomeCode('The snapped record keeps its de-extincted apparent magnitude across the move, so its absmag shifts by 5·log₁₀(from/to) to params.absmag, the absmag it ships unless promotion changes it later.'),
  'size.rescaled': outcomeCode('The snapped record\'s radius scales with its absmag shift at fixed Teff (R ∝ √L), by params.factor, the radius it ships unless promotion re-derives it later.'),
  'unmoved.at-anchor-distance': outcomeCode('The record already sits at its system anchor\'s distance.'),
  'kept.significant-depth': outcomeCode('The record\'s parallax gap from its system anchor is more than 3 sigma of a nonzero combined error, a measured depth, so it keeps its own distance.'),
  'kept.wide-gap': outcomeCode('The record has no parallax error model and sits more than 20% and 1 pc from its system anchor, so it keeps its own distance.'),
  'kept.member-unplaced': outcomeCode('The record has no positive finite distance to move from, so it keeps its own.'),
  'kept.anchor-inconsistent': outcomeCode('The record\'s system anchor contradicts its own parallax, so the system is skipped and the record keeps its own distance.'),
  'kept.anchor-unplaced': outcomeCode('The record\'s system anchor has no positive finite distance, so the system is skipped and the record keeps its own distance.'),
  'not-applicable': outcomeCode('The record is in no kept-physical WDS system with two or more resolved catalogue records, so coherence decides nothing for it.'),
});

type Branch = Parameters<typeof COHERENCE_CODES.code>[0];

type LiveCode = (typeof COHERENCE_CODES.live)[number];

/** Coherence's count block: its lines folded per live code. */
export type CoherenceCounts = StageCounts<typeof COHERENCE_CODES>;

const FIGURES = ['systems', 'repositioned', 'memberAnchorWins', 'precisionVetoed', 'depthKept', 'anchorInconsistent'] as const;
type Figure = (typeof FIGURES)[number];

const FIGURES_OF = {
  'coherence.anchor.member-won': ['systems', 'memberAnchorWins'],
  'coherence.anchor.anchor-won': ['systems'],
  'coherence.anchor.precision-vetoed': ['systems', 'precisionVetoed'],
  'coherence.anchor.inconsistent.member-won': ['systems', 'anchorInconsistent', 'memberAnchorWins'],
  'coherence.anchor.inconsistent.anchor-won': ['systems', 'anchorInconsistent'],
  'coherence.anchor.inconsistent.precision-vetoed': ['systems', 'anchorInconsistent', 'precisionVetoed'],
  'coherence.anchor.unplaced.member-won': ['systems'],
  'coherence.anchor.unplaced.anchor-won': ['systems'],
  'coherence.anchor.unplaced.precision-vetoed': ['systems', 'precisionVetoed'],
  'coherence.snapped': ['repositioned'],
  'coherence.brightness.held': [],
  'coherence.size.rescaled': [],
  'coherence.unmoved.at-anchor-distance': [],
  'coherence.kept.significant-depth': ['depthKept'],
  'coherence.kept.wide-gap': ['depthKept'],
  'coherence.kept.member-unplaced': [],
  'coherence.kept.anchor-inconsistent': [],
  'coherence.kept.anchor-unplaced': [],
  'coherence.not-applicable': [],
} as const satisfies Record<LiveCode, readonly Figure[]>;

export function coherenceFigures(counts: CoherenceCounts): Record<Figure, number> {
  const figures = emptyTallyPartition(FIGURES);
  for (const [code, of] of Object.entries(FIGURES_OF) as [LiveCode, readonly Figure[]][]) {
    for (const figure of of) figures[figure] += counts[code];
  }
  return figures;
}

export function coherenceSummary(counts: CoherenceCounts): string {
  const f = coherenceFigures(counts);
  return `  system distance coherence: ${f.repositioned} members repositioned across ${f.systems} systems `
    + `(${f.memberAnchorWins} member-anchor wins, ${f.precisionVetoed} vetoed on precision, `
    + `${f.depthKept} significant depths kept)`;
}

type OwnSigma = { own_sigma_pc?: string };
type AnchorParams = { root: string; tier: AnchorTier } & OwnSigma;
type AnchorPick = 'member-won' | 'anchor-won' | 'precision-vetoed';
type MemberParams = { root: string; anchor: string; anchor_tier: AnchorTier } & OwnSigma;

/** Each code's params, declared once beside the codes. */
type ParamsOf<B extends Branch> =
  B extends `anchor.inconsistent.${AnchorPick}` ? AnchorParams & { anchor_pc: string; parallax_pc: string; sigma_pc: string }
  : B extends `anchor.${AnchorPick}` ? AnchorParams & { anchor_pc: string }
  : B extends `anchor.unplaced.${AnchorPick}` ? AnchorParams
  : B extends 'snapped' ? MemberParams & { from_pc: string; to_pc: string }
  : B extends 'brightness.held' ? { root: string; absmag: string }
  : B extends 'size.rescaled' ? { root: string; factor: string }
  : B extends 'kept.significant-depth' ? MemberParams & { gap_pc: string; sigma_pc: string }
  : B extends 'kept.wide-gap' ? MemberParams & { gap_pc: string }
  : B extends 'not-applicable' ? Record<string, never>
  : MemberParams;

/** A veto forces `memberWon` false, so the three are exclusive. */
function anchorPick(a: CoherenceAnchor): AnchorPick {
  if (a.precisionVetoed) return 'precision-vetoed';
  return a.memberWon ? 'member-won' : 'anchor-won';
}
const pc = (n: number): string => String(n);

/** Every record's rows: each system verdict's anchor and member rows, and
 *  `coherence.not-applicable` for a record no system decided. */
export function* coherenceLineageRows(verdicts: readonly SystemVerdict[], stars: Unsorted): Generator<LineageRow> {
  const row = <B extends Branch>(
    idx: number, branch: B, params: ParamsOf<B>, anchor: CoherenceAnchor | null,
  ): LineageRow => {
    const key = stars[idx].originKey;
    return stageRow(
      COHERENCE_CODES, key, branch, params as LineageParams,
      anchor === null || anchor.tier === 'inherited' ? [] : [sourceRowRefText(anchor.ref)],
    );
  };
  const byIdx = new Map<number, LineageRow[]>();
  const push = <B extends Branch>(idx: number, branch: B, params: ParamsOf<B>, anchor: CoherenceAnchor | null): void => {
    const decided = byIdx.get(idx);
    if (decided === undefined) byIdx.set(idx, [row(idx, branch, params, anchor)]);
    else decided.push(row(idx, branch, params, anchor));
  };

  for (const v of verdicts) {
    const a = v.anchor;
    const ownSigma = (idx: number): OwnSigma => {
      const sigma = v.ownSigmaPc.get(idx);
      return sigma === undefined ? {} : { own_sigma_pc: pc(sigma) };
    };
    const anchorParams: AnchorParams = { root: v.root, tier: a.tier };
    const pick = anchorPick(a);
    const memberOf = (idx: number): MemberParams => (
      { root: v.root, anchor: stars[a.idx].originKey, anchor_tier: a.tier, ...ownSigma(idx) });
    switch (v.kind) {
      case 'coherent':
        push(a.idx, `anchor.${pick}`, { ...anchorParams, anchor_pc: pc(v.anchorPc), ...ownSigma(a.idx) }, a);
        for (const m of v.members) memberRow(m, memberOf(m.idx), a);
        break;
      case 'anchor-inconsistent':
        push(a.idx, `anchor.inconsistent.${pick}`, {
          ...anchorParams, anchor_pc: pc(v.anchorPc), parallax_pc: pc(v.parallaxPc), sigma_pc: pc(v.sigmaPc),
          ...ownSigma(a.idx),
        }, a);
        for (const idx of v.members) push(idx, 'kept.anchor-inconsistent', memberOf(idx), a);
        break;
      case 'anchor-unplaced':
        push(a.idx, `anchor.unplaced.${pick}`, { ...anchorParams, ...ownSigma(a.idx) }, a);
        for (const idx of v.members) push(idx, 'kept.anchor-unplaced', memberOf(idx), a);
        break;
      default: {
        const unmapped: never = v;
        throw new Error(`coherence verdict with no row mapping: ${JSON.stringify(unmapped)}`);
      }
    }
  }

  function memberRow(m: MemberVerdict, member: MemberParams, a: CoherenceAnchor): void {
    switch (m.kind) {
      case 'snapped': {
        push(m.idx, 'snapped', { ...member, from_pc: pc(m.fromPc), to_pc: pc(m.toPc) }, a);
        push(m.idx, 'brightness.held', { root: member.root, absmag: m.toAbsmag.toFixed(ABSMAG_PARAM_DECIMALS) }, null);
        push(m.idx, 'size.rescaled', { root: member.root, factor: m.radiusFactor.toFixed(RADIUS_FACTOR_PARAM_DECIMALS) }, null);
        return;
      }
      case 'at-anchor-distance':
        push(m.idx, 'unmoved.at-anchor-distance', member, a);
        return;
      case 'significant-depth':
        push(m.idx, 'kept.significant-depth', { ...member, gap_pc: pc(m.gapPc), sigma_pc: pc(m.sigmaPc) }, a);
        return;
      case 'wide-gap':
        push(m.idx, 'kept.wide-gap', { ...member, gap_pc: pc(m.gapPc) }, a);
        return;
      case 'member-unplaced':
        push(m.idx, 'kept.member-unplaced', member, a);
        return;
      default: {
        const unmapped: never = m;
        throw new Error(`coherence member verdict with no row mapping: ${JSON.stringify(unmapped)}`);
      }
    }
  }

  for (let idx = 0; idx < stars.length; idx++) {
    const decided = byIdx.get(idx);
    if (decided !== undefined) {
      yield* decided;
      continue;
    }
    yield row(idx, 'not-applicable', {}, null);
  }
}

/** Lines, never rows: the stage covers every record, so its rows are not held as objects. */
export function coherenceLineageLines(verdicts: readonly SystemVerdict[], stars: Unsorted): LineageLine[] {
  return stageLines(COHERENCE_CODES, coherenceLineageRows(verdicts, stars));
}
