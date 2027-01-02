// The additions' items and their binding cells. See README.md.

import type { Cns5Row } from '../../classic-ids/classic-ids-parse';
import { lookupGliese, type GlieseIndex } from '../../gliese-parse-pure';
import type { SpineRow } from '../../spine/inherited-spine-pure';
import type { BindingCells } from '../binding/binding-derivation-pure';
import {
  findAdditions,
  spineKeys,
  type HdAddition,
  type HipAddition,
  type PrimaryIndex,
  type PrimaryTables,
  type SpineKeys,
} from '../../spine/primaries-audit-pure';

export type AdditionCohorts = { hd: HdAddition | null; hip: HipAddition | null; cns5: Cns5Row | null };

/** One primary's row the spine lacks, before the cohorts are merged: the same
 *  star reaches this list once per primary that names it. */
export interface AdditionCohortItem extends AdditionCohorts {
  key: string;
}

export function soleItem<K extends keyof AdditionCohorts>(
  items: readonly AdditionCohorts[], cohort: K,
): AdditionCohorts[K] | null {
  return items.find((i) => i[cohort] !== null)?.[cohort] ?? null;
}

export function cns5Gl(cns5: Cns5Row | null): string | null {
  return cns5 === null ? null : `GJ ${cns5.gj}${cns5.gjComp ?? ''}`;
}

/** The cells a group derives its binding from — the same three a spine row's
 *  derivation reads. */
export function additionCells(items: readonly AdditionCohorts[]): BindingCells {
  const hip = soleItem(items, 'hip');
  return {
    tyc: soleItem(items, 'hd')?.tyc ?? '',
    hip: hip === null ? '' : String(hip.hip),
    gl: cns5Gl(soleItem(items, 'cns5')) ?? '',
  };
}

/** What the enumeration counts as held, less each GJ only CNS5 issues. See README.md#a-number-only-cns5-issues-is-not-held. */
export function heldKeys(records: Iterable<Pick<SpineRow, 'tyc' | 'hip' | 'hd' | 'hr' | 'gl'>>, gliese: GlieseIndex): SpineKeys {
  return spineKeys([...records].map((r) => (lookupGliese(gliese, r.gl) === null ? { ...r, gl: '' } : r)));
}

/** `coveredCns5`: the CNS5 rows the V/70A cohort answers for, not enumerated (README.md#a-number-the-v70a-cohort-seeds-is-not-held). */
export function additionCohortItems(
  tables: PrimaryTables, spine: SpineKeys, idx: PrimaryIndex, coveredCns5: ReadonlySet<number>,
): AdditionCohortItem[] {
  const additions = findAdditions(tables, spine, idx);
  return [
    ...additions.hd.map((hd) => ({ key: `tyc:${hd.tyc}`, hd, hip: null, cns5: null })),
    ...additions.hip.map((hip) => ({ key: `hip:${hip.hip}`, hd: null, hip, cns5: null })),
    ...additions.cns5.newRecords.filter(({ cns5 }) => !coveredCns5.has(cns5)).map((cns5) => ({
      key: `cns5:${cns5.cns5}`, hd: null, hip: null, cns5,
    })),
  ];
}
