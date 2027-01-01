// A baseline written before every record of a Tycho-2 entry was keyed on that entry's row, read under their new origin keys. See README.md#re-founding.

import { compareUtf8, decodeLineageLine, encodeLineageLine, evidenceTexts, sortLineageLines, type LineageLine } from '../lineage-row-pure';
import { IDENTITY_COLUMNS, type IdentityRow } from './identity-pure';

export const SPINE_KEY = 'spine:';
/** The prefixes a record's key no longer has: a spine line, and an IV/25 row. */
export const OLD_KEYS = [SPINE_KEY, 'iv25:'] as const;
const OLD_KEY = /\b(?:spine|iv25):[\d-]+/g;
const holdsOldKey = (text: string): boolean => OLD_KEYS.some((prefix) => text.includes(prefix));

/** Each old key's new one. */
export type Refounding = ReadonlyMap<string, string>;

/** Which keys a baseline's records are under. `lost`: spine keys, and the identity file that says whose is gone. */
export type BaselineKeys =
  | { readonly kind: 'current' }
  | { readonly kind: 'refounded'; readonly keys: Refounding }
  | { readonly kind: 'lost' };

const contentOf = (row: IdentityRow): string => IDENTITY_COLUMNS.filter((c) => c !== 'key').map((c) => String(row[c])).join('\t');

/** see README.md#re-founding */
export function refoundingOf(
  before: Iterable<IdentityRow>, current: Iterable<IdentityRow>,
): { readonly keys: Refounding; readonly unmatched: number } {
  let oldKeyed = 0;
  const oldKeys = new Map<string, string | null>();
  for (const row of before) {
    if (!OLD_KEYS.some((prefix) => row.key.startsWith(prefix))) continue;
    oldKeyed++;
    const content = contentOf(row);
    oldKeys.set(content, oldKeys.has(content) ? null : row.key);
  }
  const out = new Map<string, string>();
  const shared = new Set<string>();
  for (const row of current) {
    const old = oldKeys.get(contentOf(row));
    if (old === undefined || old === null) continue;
    if (out.has(old)) shared.add(old);
    out.set(old, row.key);
  }
  for (const old of shared) out.delete(old);
  return { keys: out, unmatched: oldKeyed - out.size };
}

function refoundedLine(line: LineageLine, refounding: Refounding): LineageLine {
  const row = decodeLineageLine(line.replace(OLD_KEY, (old) => refounding.get(old) ?? old) as LineageLine);
  return encodeLineageLine({ ...row, evidence: evidenceTexts(row.key, row.evidence) }) as LineageLine;
}

/** `lines`, in lineage order, with every old key they hold replaced, in lineage order again. */
export function* refoundedLines(lines: () => Iterable<LineageLine>, refounding: Refounding): Generator<LineageLine> {
  const moved: LineageLine[] = [];
  for (const line of lines()) {
    if (holdsOldKey(line)) moved.push(refoundedLine(line, refounding));
  }
  const sorted = sortLineageLines(moved);
  let next = 0;
  for (const line of lines()) {
    if (holdsOldKey(line)) continue;
    while (next < sorted.length && compareUtf8(sorted[next], line) < 0) yield sorted[next++];
    yield line;
  }
  while (next < sorted.length) yield sorted[next++];
}
