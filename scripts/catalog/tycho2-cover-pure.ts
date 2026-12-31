// Whether every Tycho-2 entry the manifest names has a row to read: README.md#files-in-this-area.

import { compareCodeUnits } from '../../src/astro-core/order-pure';
import type { Check } from '../util/emit-artifacts';

/** A component IV/25 resolves that Tycho-2 merged into its pair's TYC3=1 entry, so it never had a row to pull. */
export function pairCarriedAsOneStar(key: string, reached: Pick<ReadonlySet<string>, 'has'>): boolean {
  const [tyc1, tyc2, tyc3] = key.split('-').map(Number);
  return tyc3 > 1 && reached.has(`${tyc1}-${tyc2}-1`);
}

const SHOWN = 10;
export const sampleTycs = (keys: readonly string[]): string => `${keys.slice(0, SHOWN).join(', ')}${keys.length > SHOWN ? ' …' : ''}`;

/** Every manifest TYC reaches a table row, or its pair's entry does. */
export function tycho2Cover(membership: ReadonlySet<string>, reached: Pick<ReadonlySet<string>, 'has'>): Check {
  const missing = [...membership].filter((key) => !reached.has(key));
  const unresolved = missing.filter((key) => !pairCarriedAsOneStar(key, reached)).sort(compareCodeUnits);
  const report = `manifest TYCs reached: ${membership.size - missing.length}/${membership.size}, plus ${missing.length - unresolved.length} carried by a pair entry`;
  if (unresolved.length === 0) return { kind: 'pass', report };
  return {
    kind: 'fail',
    report,
    message: `${unresolved.length} manifest TYC(s) reach neither I/259 table, and no pair entry of theirs was reached either (${sampleTycs(unresolved)}) `
      + '— adjudicate as a membership event before committing. A component\'s pair entry is visible here only when the request set names it too.',
  };
}
