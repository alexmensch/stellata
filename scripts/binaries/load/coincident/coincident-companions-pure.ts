// Two companions of one primary at one place: the curated verdicts, the merge of two entries naming one star, and the check that every other such pair is accounted for. See README.md.

import { DEG_TO_RAD } from '../../../../src/astro-core/astronomy-constants';
import { polarToTangent } from '../../../../src/astro-core/equatorial-basis';
import type { Check } from '../../../util/emit-artifacts';
import { groupBy } from '../../../util/map-buckets-pure';
import type { Declared } from '../../../util/sources/source';
import { readTable } from '../../../util/tsv/table-pure';
import { measuredOffset, splitComponents, WDS_SUMM_RHO_STEP_ARCSEC, WDS_SUMM_THETA_STEP_DEG, type WdsPair } from '../../../wds/wds-pure';
import {
  compareAnchorRank, componentKey, compoundContains, pairComponentTokens, relatedHier, tokenLetters, type ComponentKey,
} from '../../component-tokens-pure';
import { mscPairKey, type MscLookup } from '../msc-pure';
import type { SimbadWdsXid } from '../simbad-pure';

export const COINCIDENCE_VERDICTS = ['one-star', 'two-stars', 'undecided'] as const;

type Verdict =
  | { readonly verdict: 'one-star'; readonly magnitudesFrom: 'first' | 'second' }
  | { readonly verdict: 'two-stars' | 'undecided' };

/** One pair entry by its components field, and the companion it names. */
export interface CompanionEntry {
  readonly components: string;
  /** The companion's canonical letter (`Aa1,2` → Aa2). */
  readonly letter: string;
  /** The companion as multiples.tsv writes it (`Aa1,2` → 2). */
  readonly comp: string;
}

/** Two pair entries of one system, the earlier companion letter first. */
export type CuratedCoincidence = Verdict & {
  readonly wdsId: string;
  readonly first: CompanionEntry;
  readonly second: CompanionEntry;
  /** The evidence, as the table words it. */
  readonly reason: string;
};

export interface MergedEntry {
  readonly verdict: CuratedCoincidence;
  /** The entry that leaves. */
  readonly dropped: WdsPair;
  /** The entry that ships, on the magnitudes the verdict names. */
  readonly kept: WdsPair;
}

type MscPairs = Pick<MscLookup, 'pairMags' | 'orbitsByPair'>;

/** Null for a field naming no one pair. */
export function companionEntry(components: string): CompanionEntry | null {
  const [written, canonical] = [splitComponents(components), pairComponentTokens(components)];
  return written === null || canonical === null ? null : { components, letter: canonical[1], comp: written[1] };
}

const coincidenceLabel = (wdsId: string, first: string, second: string): string => `${wdsId} ${first} / ${second}`;
const verdictLabel = (c: CuratedCoincidence): string => coincidenceLabel(c.wdsId, c.first.components, c.second.components);

export function parseCoincidentCompanions(text: string, from: Declared): CuratedCoincidence[] {
  const out: CuratedCoincidence[] = [];
  const seen = new Set<string>();
  const merging = new Set<string>();
  const columns = ['wds_id', 'first', 'second', 'verdict', 'magnitudes_from', 'reason'] as const;
  for (const row of readTable({ ...from, columns, comments: true }, text)) {
    const [wdsId, fields] = [row.requiredText('wds_id'), [row.requiredText('first'), row.requiredText('second')]];
    const label = coincidenceLabel(wdsId, fields[0], fields[1]);
    const [first, second] = fields.map(companionEntry);
    if (first === null || second === null || compareAnchorRank(first.letter, second.letter) >= 0) {
      return row.fail(`${label}: "first" names the entry with the earlier companion letter`);
    }
    const entries = { wdsId, first, second, reason: row.requiredText('reason') };
    if (seen.has(label)) row.fail(`${label} is listed twice`);
    seen.add(label);
    const verdict = row.oneOf('verdict', COINCIDENCE_VERDICTS);
    const from = row.text('magnitudes_from');
    if (verdict !== 'one-star') {
      if (from !== null) row.fail(`${label}: only a one-star row takes magnitudes from an entry`);
      out.push({ ...entries, verdict });
    } else if (from === first.components || from === second.components) {
      for (const { components } of [first, second]) {
        const entry = `${wdsId} ${components}`;
        if (merging.has(entry)) row.fail(`${label}: another one-star row already merges ${components}`);
        merging.add(entry);
      }
      out.push({ ...entries, verdict, magnitudesFrom: from === first.components ? 'first' : 'second' });
    } else {
      row.fail(`${label}: magnitudes_from names neither entry`);
    }
  }
  return out;
}

/** README.md#at-one-place */
export function atOnePlace(a: WdsPair, b: WdsPair): boolean {
  const [pa, pb] = [measuredOffset(a), measuredOffset(b)];
  if (pa === null || pb === null) return false;
  const [ta, tb] = [pa, pb].map((m) => polarToTangent(m.rhoArcsec, m.thetaDeg));
  const thetaStepArcsec = Math.max(pa.rhoArcsec, pb.rhoArcsec) * WDS_SUMM_THETA_STEP_DEG * DEG_TO_RAD;
  return Math.hypot(ta.eastArcsec - tb.eastArcsec, ta.northArcsec - tb.northArcsec)
    <= Math.hypot(WDS_SUMM_RHO_STEP_ARCSEC, thetaStepArcsec);
}

/** Whether WDS or the MSC measures one companion from the other, so that they are two stars. */
function measuredApart(wdsId: string, a: string, b: string, system: readonly WdsPair[], msc: MscPairs): boolean {
  const inWds = system.some((p) => {
    const tokens = pairComponentTokens(p.components);
    return tokens !== null && tokens.includes(a) && tokens.includes(b);
  });
  const keys = [mscPairKey(wdsId, a, b), mscPairKey(wdsId, b, a)];
  return inWds || keys.some((k) => msc.pairMags.has(k) || msc.orbitsByPair.has(k));
}

/** A components field or one component's letter, as a source other than the WDS summary files it. */
export interface FiledName {
  readonly source: string;
  readonly wdsId: string;
  readonly components: string;
}

/** Whether a components field names `letter`, a component of it, or a blend holding it. */
function names(components: string, letter: string): boolean {
  return (pairComponentTokens(components) ?? [components]).some((t) => relatedHier(t, letter) || compoundContains(t, letter));
}

/** README.md#the-merge. Throws on a one-star row the catalogues no longer bear out, or whose dropped letter anything else names. */
export function mergeOneStarEntries(
  pairs: readonly WdsPair[], curated: readonly CuratedCoincidence[], filed: Iterable<FiledName>,
): { readonly pairs: readonly WdsPair[]; readonly merged: readonly MergedEntry[] } {
  const oneStar = curated.filter((c) => c.verdict === 'one-star');
  const listed = new Set(oneStar.map((c) => c.wdsId));
  const bySystem = groupBy(pairs.filter((p) => listed.has(p.wdsId)), (p) => p.wdsId);
  const filedBySystem = groupBy([...filed].filter((f) => listed.has(f.wdsId)), (f) => f.wdsId);
  const replaced = new Map<WdsPair, WdsPair | null>();
  const merged = oneStar.map((c): MergedEntry => {
    const label = verdictLabel(c);
    const system = bySystem.get(c.wdsId) ?? [];
    const only = ({ components }: CompanionEntry): WdsPair => {
      const rows = system.filter((p) => p.components === components);
      if (rows.length !== 1) throw new Error(`${label}: WDS has ${rows.length} ${components} entries, not one`);
      return rows[0];
    };
    const [first, second] = [only(c.first), only(c.second)];
    if (!atOnePlace(first, second)) throw new Error(`${label}: listed as one star, but WDS no longer puts both entries at one place`);
    const { letter } = c.second;
    const others = [
      ...system.filter((p) => p !== second).map(({ components }) => ({ source: 'WDS', components })), ...filedBySystem.get(c.wdsId) ?? [],
    ].filter(({ components }) => names(components, letter));
    if (others.length > 0) {
      throw new Error(`${label}: listed as one star, but ${letter} is also named by ${others.map((o) => `${o.source} ${o.components}`).join(', ')}`);
    }
    const { magPri, magSec } = c.magnitudesFrom === 'first' ? first : second;
    const kept = { ...first, magPri, magSec };
    replaced.set(first, kept).set(second, null);
    return { verdict: c, dropped: second, kept };
  });
  return {
    pairs: pairs.flatMap((p) => {
      const now = replaced.get(p);
      return now === undefined ? [p] : now === null ? [] : [now];
    }),
    merged,
  };
}

/** SIMBAD's object under a dropped letter, moved to the letter the star keeps; throws where SIMBAD holds an object under each. */
export function xidsOnKeptLetters(
  xids: ReadonlyMap<ComponentKey, SimbadWdsXid>, merged: readonly MergedEntry[],
): ReadonlyMap<ComponentKey, SimbadWdsXid> {
  const out = new Map(xids);
  for (const { verdict: { wdsId, first: { letter: component }, second: { letter: from } } } of merged) {
    const xid = out.get(componentKey(wdsId, from));
    if (xid === undefined) continue;
    if (out.has(componentKey(wdsId, component))) throw new Error(`${wdsId}: ${component} and ${from} are listed as one star, but SIMBAD holds an object for each`);
    out.delete(componentKey(wdsId, from));
    out.set(componentKey(wdsId, component), { ...xid, component });
  }
  return out;
}

export interface Coincidences {
  /** Shipped companions at one place that nothing measures apart and no row lists. */
  readonly unaccounted: readonly string[];
  /** Rows listing a pair the build no longer needs a verdict on. */
  readonly stale: readonly string[];
}

/** README.md#the-check. `shipped` is every pair multiples.tsv carries, `all` every pair row that could measure one companion from another. */
export function coincidences(
  shipped: readonly WdsPair[], all: readonly WdsPair[], curated: readonly CuratedCoincidence[], msc: MscPairs,
): Coincidences {
  const allBySystem = groupBy(all, (p) => p.wdsId);
  const open = new Set<string>();
  for (const [wdsId, rows] of groupBy(shipped, (p) => p.wdsId)) {
    const companions = rows.flatMap((row) => {
      const tokens = pairComponentTokens(row.components);
      return tokens === null ? [] : [{ row, primary: tokens[0], letter: tokens[1] }];
    }).sort((a, b) => compareAnchorRank(a.letter, b.letter));
    companions.forEach((a, i) => {
      for (const b of companions.slice(i + 1)) {
        if (a.primary !== b.primary || a.letter === b.letter) continue;
        if ([...tokenLetters(a.letter)].some((l) => tokenLetters(b.letter).has(l))) continue;
        if (!atOnePlace(a.row, b.row)) continue;
        if (measuredApart(wdsId, a.letter, b.letter, allBySystem.get(wdsId) ?? [], msc)) continue;
        open.add(coincidenceLabel(wdsId, a.row.components, b.row.components));
      }
    });
  }
  const verdicts = new Set(curated.filter((c) => c.verdict !== 'one-star').map(verdictLabel));
  return {
    unaccounted: [...open].filter((label) => !verdicts.has(label)),
    stale: [...verdicts].filter((label) => !open.has(label)),
  };
}

export function coincidenceCheck({ unaccounted, stale }: Coincidences, { file }: Pick<Declared, 'file'>): Check {
  const problems = [
    ...unaccounted.map((label) => `${label}: two companions at one place that nothing measures apart; give them a verdict`),
    ...stale.map((label) => `${label}: listed, but no longer needs a verdict; strike the row`),
  ];
  return problems.length === 0
    ? { kind: 'pass' }
    : { kind: 'fail', message: `${file} (/scripts/binaries/load/coincident/README.md#the-check):\n  ${problems.join('\n  ')}` };
}
