// See /src/catalogue-interface/schema/README.md#versioning.
import { describe, expect, it } from 'vitest';

import { fileAtMergeBase } from '../scripts/util/git-provenance';
import { PUBLISHED_TABLES } from '../src/catalogue-interface/declarations';
import { schemaHash } from '../src/catalogue-interface/reader';
import versions from '../src/catalogue-interface/schema/schema-versions.json';
import { parseVersion } from '../src/catalogue-interface/schema/version-pure';

type Entry = (typeof versions)[number];

const VERSIONS_FILE = 'src/catalogue-interface/schema/schema-versions.json';

/** Why `now` is no append to `base`, whose every entry a store may already carry. */
function rewrites(base: readonly Entry[], now: readonly Entry[]): string[] {
  return base.flatMap((was, i) => {
    const is = now[i];
    return is?.version === was.version && is.hash === was.hash ? [] : [`${was.version}: rewritten or removed`];
  });
}

/** Each version's successor: the next minor, or the next major's `.0`. */
function gaps(entries: readonly Entry[]): string[] {
  const parsed = entries.map((e) => parseVersion(e.version));
  return entries.slice(1).flatMap(({ version }, i) => {
    const [a, b] = [parsed[i], parsed[i + 1]];
    const follows = a !== null && b !== null
      && (b.major === a.major ? b.minor === a.minor + 1 : b.major === a.major + 1 && b.minor === 0);
    return follows ? [] : [`${version} does not follow ${entries[i].version}`];
  });
}

describe('the catalogue interface\'s version', () => {
  it('moves with the declared schema: the newest entry holds its hash', () => {
    expect(
      versions[versions.length - 1].hash,
      `the declared tables changed: append the next version to ${VERSIONS_FILE} with the hash received here`,
    ).toBe(schemaHash(PUBLISHED_TABLES));
  });

  it('is recorded append-only against main, each version following the last', () => {
    const base = fileAtMergeBase(VERSIONS_FILE);
    expect(gaps(versions)).toEqual([]);
    if (base.kind === 'present') expect(rewrites(JSON.parse(base.text), versions)).toEqual([]);
  });
});

describe('the detector itself', () => {
  const V1 = { version: '0.1', hash: 'a' };
  const V2 = { version: '0.2', hash: 'b' };

  it('fails a hash moved under its version, and passes an append', () => {
    expect(rewrites([V1], [{ ...V1, hash: 'b' }])).toEqual(['0.1: rewritten or removed']);
    expect(rewrites([V1, V2], [V1])).toEqual(['0.2: rewritten or removed']);
    expect(rewrites([V1], [V1, V2])).toEqual([]);
  });

  it('fails a version repeated, skipped or gone back on', () => {
    const at = (...names: string[]) => gaps(names.map((version) => ({ version, hash: '' })));
    expect(at('0.1', '0.2', '1.0', '1.1')).toEqual([]);
    for (const next of ['0.1', '0.3', '1.1', '2.0', 'x']) expect(at('0.1', next)).toHaveLength(1);
  });
});
