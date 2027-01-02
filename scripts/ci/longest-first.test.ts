import { expect, it } from 'vitest';
import { createVitest } from 'vitest/node';

import { REPO_ROOT } from '../util/paths';
import { TEST_SECONDS } from './test-seconds';

it("starts the listed files first, longest first, under the repo's vitest config", async () => {
  const vitest = await createVitest('test', { root: REPO_ROOT, watch: false }, { publicDir: false });
  try {
    const sorted = await new vitest.config.sequence.sequencer(vitest).sort(await vitest.globTestSpecifications());
    const started = sorted.slice(0, TEST_SECONDS.size).map(({ moduleId }) => TEST_SECONDS.get(moduleId.slice(REPO_ROOT.length + 1)));
    expect(started).toEqual([...TEST_SECONDS.values()].sort((a, b) => b - a));
  } finally {
    await vitest.close();
  }
});
