// Starts the files TEST_SECONDS lists first, longest first, so none is left running alone at the end. See README.md#test-groups.

import { relative } from 'node:path';
import { BaseSequencer, type TestSpecification } from 'vitest/node';

import { secondsOf } from './test-seconds.ts';

export class LongestFirst extends BaseSequencer {
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const seconds = ({ moduleId }: TestSpecification): number => secondsOf(relative(this.ctx.config.root, moduleId));
    return (await super.sort(files)).sort((a, b) => seconds(b) - seconds(a));
  }
}
