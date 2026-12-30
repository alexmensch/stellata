// Stage 6's anchor per system as the anchors lineage stage: the anchor and why, each kept primary it outranked, and its binding. See README.md#anchors-lineage.

import { namedExceptionsInvariant, type LineageInvariant } from '../../catalog/lineage/invariants/lineage-invariant-pure';
import { stageLines, stageRow, type LineageLine, type LineageRow } from '../../catalog/lineage/lineage-row-pure';
import { kebab, outcomeCode, refusalCode, stageCodes, taggedCodes } from '../../catalog/lineage/reason-codes/reason-codes-pure';
import { ANCHOR_RANK_STEPS, type AnchorRankStep } from '../component-tokens-pure';
import { componentRowKey } from '../multiples-row-key-pure';
import type { DecomposedPair } from '../resolve/components-pure';
import { componentIdParams } from '../resolve/resolve-lineage-pure';
import { ANCHOR_BINDINGS, type AnchorBindingKind, type SystemAnchor } from './anchor-binding-pure';
import { ANCHORS_LINEAGE } from '../../../src/catalog-format/pipeline-outputs/lineage-files';

export const ANCHORS_LINEAGE_BUDGET = { gzipBytes: 600_000, writeMs: 1_000 };

const STEP_TEXT: Record<AnchorRankStep, string> = {
  letter: 'its top-level letter',
  length: 'its token length, a shallower component',
  alphabetical: 'alphabetical order',
};

const BINDING_TEXT: Record<AnchorBindingKind, string> = {
  bound: 'The anchor is a primary binding a Gaia source or HIP, so companion promotion can anchor on it.',
  re_basable: 'The anchor binds no Gaia source or HIP; the most canonical primary that does, which promotion anchors on, is reached by the anchor\'s chain, so promotion re-bases every offset onto it.',
  promotion_anchor_unreached: 'The anchor binds no Gaia source or HIP, and the anchor\'s chain never reaches the most canonical primary that does, so promotion refuses every offset of the system.',
  no_bound_primary: 'No primary of the system binds a Gaia source or HIP, though a secondary does, so promotion has no anchor for it.',
  nothing_bound: 'No component of the system binds a Gaia source or HIP.',
  unplaced: 'Stage 6 placed none of the system\'s kept pairs, so it has no rows.',
};

export const ANCHORS_CODES = stageCodes(ANCHORS_LINEAGE.stage, {
  'chosen.sole': outcomeCode('2026-11-16', 'The system\'s anchor: its only kept-pair primary.'),
  ...taggedCodes('chosen.', ANCHOR_RANK_STEPS, { letter: '2026-11-16', length: '2026-11-16', alphabetical: '2026-11-16' }, (added, step) => outcomeCode(
    added, `The system's anchor: its most canonical kept-pair primary, ahead of the next on ${STEP_TEXT[step]}.`,
  )),
  ...taggedCodes('ranked-out.', ANCHOR_RANK_STEPS, { letter: '2026-11-16', length: '2026-11-16', alphabetical: '2026-11-16' }, (added, step) => refusalCode(added, `A kept-pair primary the anchor outranked on ${STEP_TEXT[step]}.`)),
  ...taggedCodes('binding.', ANCHOR_BINDINGS, {
    bound: '2026-11-16', re_basable: '2026-11-16', promotion_anchor_unreached: '2026-11-16', no_bound_primary: '2026-11-16',
    nothing_bound: '2026-11-16', unplaced: '2026-11-16',
  }, (added, kind) => outcomeCode(added, BINDING_TEXT[kind])),
});

const primaryRowKey = (p: DecomposedPair): string => componentRowKey(p.pair, p.primary.component);

export function* anchorsLineageRows(anchors: ReadonlyMap<string, SystemAnchor>): Generator<LineageRow> {
  for (const { choice, binding } of anchors.values()) {
    const key = primaryRowKey(choice.pair);
    const reason = choice.rankedOut.length === 0 ? 'sole' : choice.rankedOut[0].step;
    yield stageRow(ANCHORS_CODES, key, `chosen.${reason}`, { anchor: choice.pair.primary.component, ...componentIdParams(choice.pair.primary) }, []);
    for (const { pair, step } of choice.rankedOut) {
      yield stageRow(ANCHORS_CODES, key, `ranked-out.${step}`, { candidate: pair.primary.component, ...componentIdParams(pair.primary) }, [primaryRowKey(pair)]);
    }
    if ('boundPrimary' in binding) {
      const p = binding.boundPrimary;
      yield stageRow(ANCHORS_CODES, key, `binding.${kebab(binding.kind)}`, { bound_primary: p.primary.component, ...componentIdParams(p.primary) }, [primaryRowKey(p)]);
    } else {
      yield stageRow(ANCHORS_CODES, key, `binding.${kebab(binding.kind)}`, {}, []);
    }
  }
}

export function anchorsLineageLines(anchors: ReadonlyMap<string, SystemAnchor>): LineageLine[] {
  return stageLines(ANCHORS_CODES, anchorsLineageRows(anchors));
}

const UNREACHED: readonly (readonly [wdsId: string, components: string, anchor: string, boundPrimary: string, via?: string])[] = [
  ['00026+5942', 'AB', 'A', 'C'], ['02561+2003', 'AB', 'A', 'Ca'], ['05352-0523', 'AB', 'A', 'D'], ['05353-0521', 'AB', 'A', 'H'], ['05353-0524', 'AB', 'A', 'Ia'],
  ['05354-0517', 'AB', 'A', 'C'], ['05354-0522', 'Aa,Ab', 'Aa', 'Ba'], ['05416-0153', 'AB', 'A', 'C'], ['10379+4407', 'BE', 'B', 'Ca'],
  ['12383-1131', 'CD', 'C', 'Ea', 'E'], ['15158+1345', 'AB', 'A', 'Ba'], ['16312-2434', 'AB', 'A', 'Ba'], ['16509+3556', 'AB', 'A', 'Ca'], ['18274-1838', 'AB', 'A', 'D'],
  ['20242+1113', 'BC', 'B', 'Ca', 'C'], ['22042+4633', 'AB,CD', 'AB', 'C', 'CD'], ['22117+5743', 'AB', 'A', 'Ca', 'C'], ['22545+1517', 'AB', 'A', 'Ca'],
];

export const ANCHORS_INVARIANTS: readonly LineageInvariant[] = [
  namedExceptionsInvariant(
    ANCHORS_CODES, 'binding.promotion-anchor-unreached',
    'promotion can re-base every system\'s offsets onto its anchor, but the systems named',
    new Map(UNREACHED.map(([wdsId, components, anchor, boundPrimary, via]) => [
      componentRowKey({ wdsId, components }, anchor), via === undefined
        ? `no measured edge links anchor ${anchor} to ${boundPrimary}, the bound primary promotion anchors on`
        : `the chain reaches ${via} but does not descend it to ${boundPrimary}, the bound primary promotion anchors on`,
    ])),
  ),
];
