// Source-level: no behavioural suite evaluates a TSL graph, and the
// compaction kernel, every vertex stage and the extinction cache gate all
// take their verdict from this one function.

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const code = (rel: string): string =>
  readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');

const visibility = code('./star-visibility-tsl.ts');
const vertex = code('./star-vertex-tsl.ts');

describe('a no-light star is refused by the shared visibility test', () => {
  it('alive() leads with the no-light state', () => {
    expect(visibility).toMatch(/const lit = noLight\.lessThan\(0\.5\);/);
    expect(visibility).toMatch(/alive: \(\) => lit\.and\(/);
  });

  it('both callers hand it the iNoLight table field', () => {
    const calls = [
      ...visibility.matchAll(/starVisibilityTsl\(\s*u,[^;]*?;/g),
      ...vertex.matchAll(/starVisibilityTsl\(\s*u,[^;]*?;/g),
    ].map((m) => m[0]);
    expect(calls).toHaveLength(2);
    for (const call of calls) expect(call).toMatch(/stat\('iNoLight'\)/);
  });
});
