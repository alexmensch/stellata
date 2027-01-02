// A vitest reporter: prints each slow file's time, and warns of one missing from TEST_SECONDS. See README.md#test-groups.

import { relative } from 'node:path';
import type { Reporter, TestModule, Vitest } from 'vitest/node';

import { TEST_SECONDS } from './test-seconds.ts';

export interface SlowFileLimits {
  readonly printFrom: number;
  /** Above `printFrom`, or one loaded machine would warn of files that are fine. */
  readonly warnFrom: number;
}

/** What a file costs its worker: its imports and hooks as well as its tests. */
export function secondsOfModule(module: Pick<TestModule, 'diagnostic'>): number {
  const { setupDuration, collectDuration, duration } = module.diagnostic();
  return Math.round((setupDuration + collectDuration + duration) / 1000);
}

export default class SlowFiles implements Reporter {
  private root = '';
  private readonly files: { readonly path: string; readonly seconds: number }[] = [];
  private readonly limits: SlowFileLimits;

  constructor(limits: Partial<SlowFileLimits> = {}) {
    this.limits = { printFrom: limits.printFrom ?? 5, warnFrom: limits.warnFrom ?? 15 };
  }

  onInit(vitest: Vitest): void { this.root = vitest.config.root; }

  onTestModuleEnd(module: TestModule): void {
    this.files.push({ path: relative(this.root, module.moduleId), seconds: secondsOfModule(module) });
  }

  onTestRunEnd(): void {
    const slow = this.files.filter(({ seconds }) => seconds >= this.limits.printFrom).sort((a, b) => b.seconds - a.seconds);
    for (const { path, seconds } of slow) {
      console.log(`slow file: ['${path}', ${seconds}],`);
      if (seconds >= this.limits.warnFrom && !TEST_SECONDS.has(path)) {
        console.log(`::warning::${path} took ${seconds} s and is not in scripts/ci/test-seconds.ts`);
      }
    }
  }
}
