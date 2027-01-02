import { afterEach, expect, it, vi } from 'vitest';
import { createVitest, type Vitest } from 'vitest/node';

import { REPO_ROOT } from '../util/paths';
import { EVERY_INPUT_ENV } from './every-input';
import { LongestFirst } from './longest-first';
import { TEST_SECONDS } from './test-seconds';

let vitest: Vitest;
async function repoVitest(everyInput: string | undefined): Promise<Vitest> {
  vi.stubEnv(EVERY_INPUT_ENV, everyInput);
  vitest = await createVitest('test', { root: REPO_ROOT, watch: false }, { publicDir: false });
  return vitest;
}
afterEach(async () => {
  vi.unstubAllEnvs();
  await vitest.close();
});

it('starts the listed files first, longest first, under test:no-skip', async () => {
  const { config } = await repoVitest('1');
  const sorted = await new config.sequence.sequencer(vitest).sort(await vitest.globTestSpecifications());
  const started = sorted.slice(0, TEST_SECONDS.size).map(({ moduleId }) => TEST_SECONDS.get(moduleId.slice(REPO_ROOT.length + 1)));
  expect(started).toEqual([...TEST_SECONDS.values()].sort((a, b) => b - a));
});

it("keeps vitest's own order in a plain run", async () => {
  const { config } = await repoVitest(undefined);
  expect(config.sequence.sequencer.name).not.toBe(LongestFirst.name);
});
