// Fails a vitest run in which nothing has started or finished for a long while, naming what was running. See README.md.

import { writeSync } from 'node:fs';
import type { Reporter, TestCase, TestModule, Vitest } from 'vitest/node';
import type { Plugin } from 'vitest/config';

import { stopDescendants } from './descendants.ts';

const TICK_MS = 30_000;
/** 15 minutes of ticks; the reasoning is README.md#why-15-minutes. */
const QUIET_TICKS = 30;

export interface QuietPeriod {
  readonly tickMs: number;
  readonly ticks: number;
}

export const QUIET_PERIOD: QuietPeriod = { tickMs: TICK_MS, ticks: QUIET_TICKS };

/** How long a test waits on a process it started: short of the quiet period, so a wait that never ends fails its own test and not the run. */
export const CHILD_WAIT_MS = (TICK_MS * QUIET_TICKS) / 3;

export type OnStuck = (running: readonly string[]) => void;

export class StuckRunWatchdog implements Reporter {
  /** Each running file by id, and the test it is in where its worker got word out before blocking. */
  private readonly files = new Map<string, { readonly path: string; test: string | null }>();
  private quietTicks = 0;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly onStuck: OnStuck, private readonly period: QuietPeriod = QUIET_PERIOD) {}

  onTestRunStart(): void {
    this.files.clear();
    this.quietTicks = 0;
    clearInterval(this.timer);
    // Counted in ticks, not read off a clock: a machine asleep through the period wakes to one late tick.
    this.timer = setInterval(() => this.tick(), this.period.tickMs);
  }

  onTestRunEnd(): void {
    clearInterval(this.timer);
  }

  onTestModuleQueued(module: TestModule): void {
    this.progress();
    this.files.set(module.id, { path: module.relativeModuleId, test: null });
  }

  onTestModuleCollected(): void { this.progress(); }

  onTestModuleEnd(module: TestModule): void {
    this.progress();
    this.files.delete(module.id);
  }

  onTestCaseReady(test: TestCase): void { this.inTest(test, test.fullName); }

  onTestCaseResult(test: TestCase): void { this.inTest(test, null); }

  onHookStart(): void { this.progress(); }

  onHookEnd(): void { this.progress(); }

  private inTest(test: TestCase, name: string | null): void {
    this.progress();
    const file = this.files.get(test.module.id);
    if (file !== undefined) file.test = name;
  }

  private progress(): void {
    this.quietTicks = 0;
  }

  private tick(): void {
    this.quietTicks += 1;
    if (this.quietTicks < this.period.ticks) return;
    clearInterval(this.timer);
    this.onStuck([...this.files.values()].map(({ path, test }) => (test === null ? path : `${path} > ${test}`)));
  }
}

export function stuckMessage(running: readonly string[], minutes: number): string {
  const silence = `Stuck run: nothing started or finished for ${minutes} minutes.`;
  if (running.length === 0) return `${silence} No file was running: no worker had reported one, or every one had finished.`;
  return [`${silence} Still running:`, ...running.map((line) => `  ${line}`)].join('\n');
}

function failRun(period: QuietPeriod): OnStuck {
  return (running) => {
    // process.exit drops whatever an async write still holds.
    writeSync(2, `\n${stuckMessage(running, (period.tickMs * period.ticks) / 60_000)}\n`);
    stopDescendants(process.pid);
    process.exit(1);
  };
}

/** A plugin, not a `reporters` entry: a `--reporter` on the command line replaces that list. */
export function stuckRunWatchdog(period: QuietPeriod = QUIET_PERIOD): Plugin {
  return {
    name: 'stuck-run-watchdog',
    configureVitest({ vitest }: { vitest: Vitest }) {
      vitest.config.reporters.push(new StuckRunWatchdog(failRun(period), period));
    },
  };
}
