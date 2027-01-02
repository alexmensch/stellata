import { describe, expect, it } from 'vitest';

import { ascending } from '../../src/astro-core/order-pure';
import { groupOf, groupProblem, parsePart, READS_BUILD_MARK, readsBuild, splitByTime, TEST_GROUPS } from './test-groups-pure';
import { TEST_SECONDS } from './test-seconds';
import { filesOfPart, testFiles } from './vitest-no-skip';

describe('groupOf', () => {
  it('takes the mark only as a line of its own', () => {
    expect(groupOf(`${READS_BUILD_MARK}\nimport 'x';`)).toBe('with-build');
    expect(groupOf(`const s = '${READS_BUILD_MARK}';`)).toBe('without-build');
  });
});

describe('readsBuild', () => {
  const committed = new Set(['public/favicon.ico', 'public/site/a.jpg', 'public/site']);
  it.each([
    ['existsSync', 'public/catalog.bin.0', true],
    ['readdirSync', 'public/dust', true],
    ['readdir', 'public', true],
    ['existsSync', 'public', false],
    ['readFile', 'public/favicon.ico', false],
    ['readdirSync', 'public/site', false],
    ['lstatSync', 'build', true],
    ['openSync', 'build/stamps/build-catalog.json', true],
    ['readFileSync', 'data/binaries/multiples.tsv', false],
    ['readFileSync', 'scripts/build/x.ts', false],
  ])('%s of %s: %s', (call, path, reads) => {
    expect(readsBuild(call, path, committed)).toBe(reads);
  });
});

describe('groupProblem', () => {
  it('fails an unmarked file that read the build, wherever it runs', () => {
    for (const everyInput of [true, false]) {
      expect(groupProblem('without-build', ['public/clouds.json'], everyInput)).toMatch(/public\/clouds\.json.*add the line/);
    }
  });

  it('fails a marked file that read none of it, but only where no input is missing', () => {
    expect(groupProblem('with-build', [], true)).toMatch(/remove the line/);
    expect(groupProblem('with-build', [], false)).toBeNull();
  });

  it('passes a file whose reads match its group', () => {
    expect(groupProblem('with-build', ['build/stamps'], true)).toBeNull();
    expect(groupProblem('without-build', [], true)).toBeNull();
  });
});

describe('splitByTime', () => {
  const seconds: Record<string, number> = { a: 1, b: 9, c: 5, d: 5, e: 1 };
  it('gives the longest files to the machines with least to do', () => {
    expect(splitByTime(Object.keys(seconds), 2, (file) => seconds[file])).toEqual([['b', 'a', 'e'], ['c', 'd']]);
  });

  it('splits alike whatever order the files come in', () => {
    const split = (files: string[]): string[][] => splitByTime(files, 3, (file) => seconds[file]);
    expect(split(['e', 'd', 'c', 'b', 'a'])).toEqual(split(['a', 'b', 'c', 'd', 'e']));
  });
});

describe('parsePart', () => {
  it('reads a part', () => {
    expect(parsePart(['with-build', '1', '2'])).toEqual({ group: 'with-build', index: 1, parts: 2 });
  });

  it.each([[['built', '0', '2']], [['with-build', '2', '2']], [['with-build']], [['with-build', 'x', '2']], [['with-build', '0', '2', '3']]])('refuses %j', (args) => {
    expect(() => parsePart(args)).toThrow(/usage/);
  });
});

describe("the repo's test files", () => {
  const all = testFiles();

  it('each run in exactly one part', () => {
    const parts = 3;
    const shared = TEST_GROUPS.flatMap((group) => Array.from({ length: parts }, (_, index) => filesOfPart(all, { group, index, parts })));
    expect(shared.every((files) => files.length > 0)).toBe(true);
    expect(shared.flat().sort(ascending)).toEqual([...all].sort(ascending));
  });

  it('include every file TEST_SECONDS lists', () => {
    expect([...TEST_SECONDS.keys()].filter((file) => !all.includes(file))).toEqual([]);
  });
});
