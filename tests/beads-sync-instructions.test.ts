// Agent instructions never ask for a beads push: build:seed owns it. See /scripts/README.md#seeding-builds--buildseed.
import { readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { expect, it } from 'vitest';

import { walkFiles } from './walk-files';

const ROOT = resolve(__dirname, '..');
const PUSH = /\bbd\s+dolt\s+push\b/;

it('no agent instruction names bd dolt push; `bd setup claude` restores one in AGENTS.md, so delete it there', () => {
  const skills = [...walkFiles(resolve(ROOT, '.claude/skills'))];
  expect(skills).not.toEqual([]);
  const naming = [resolve(ROOT, 'AGENTS.md'), ...skills].filter((path) => PUSH.test(readFileSync(path, 'utf8')));
  expect(naming.map((path) => relative(ROOT, path))).toEqual([]);
});
