// Which test files need the data build on disk, and how each group is shared over machines. See README.md#test-groups.

import { ascending } from '../../src/astro-core/order-pure';
import { PUBLIC_DIR } from '../util/paths';

export const READS_BUILD_MARK = '// @reads-build';

/** Set where no suite may skip, since every input it gates on is there. */
export const EVERY_INPUT_ENV = 'STELLATA_EVERY_INPUT';

export const TEST_GROUPS = ['without-build', 'with-build'] as const;
export type TestGroup = (typeof TEST_GROUPS)[number];

export const groupOf = (source: string): TestGroup =>
  (source.split('\n').includes(READS_BUILD_MARK) ? 'with-build' : 'without-build');

const BUILD_DIR = 'build';
const LISTS = /^(readdir|opendir)/;

/** `committed`: `public/`'s files that are not build output, and their folders. */
export function readsBuild(call: string, path: string, committed: ReadonlySet<string>): boolean {
  if (path === PUBLIC_DIR) return LISTS.test(call);
  if (path.startsWith(`${PUBLIC_DIR}/`)) return !committed.has(path);
  return path === BUILD_DIR || path.startsWith(`${BUILD_DIR}/`);
}

/** Null where a file's reads agree with its group. `everyInput`: nothing it gates on is missing, so a marked file must have read. */
export function groupProblem(group: TestGroup, read: readonly string[], everyInput: boolean): string | null {
  if (group === 'without-build' && read.length > 0) {
    return `reads the data build (${read.slice(0, 3).join(', ')}): add the line "${READS_BUILD_MARK}"`;
  }
  if (group === 'with-build' && read.length === 0 && everyInput) {
    return `reads nothing of the data build: remove the line "${READS_BUILD_MARK}"`;
  }
  return null;
}

/** Shares `files` over `parts` machines, longest first, each to the one with least to do. */
export function splitByTime(files: readonly string[], parts: number, secondsOf: (file: string) => number): string[][] {
  const shares = Array.from({ length: parts }, () => ({ files: [] as string[], seconds: 0 }));
  const longestFirst = [...files].sort((a, b) => secondsOf(b) - secondsOf(a) || ascending(a, b));
  for (const file of longestFirst) {
    const share = shares.reduce((least, next) => (next.seconds < least.seconds ? next : least));
    share.files.push(file);
    share.seconds += secondsOf(file);
  }
  return shares.map((share) => share.files);
}

export interface TestPart {
  readonly group: TestGroup;
  readonly index: number;
  readonly parts: number;
}

export function parsePart(args: readonly string[]): TestPart {
  const group = TEST_GROUPS.find((name) => name === args[0]);
  const [index, parts] = args.slice(1).map(Number);
  if (args.length !== 3 || group === undefined || !Number.isInteger(index) || !Number.isInteger(parts) || index < 0 || index >= parts) {
    throw new Error(`usage: test:no-skip [<${TEST_GROUPS.join('|')}> <part, from 0> <parts>]; got: ${args.join(' ')}`);
  }
  return { group, index, parts };
}
