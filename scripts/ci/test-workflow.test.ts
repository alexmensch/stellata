// test.yml's split jobs against the required check that stands for them. See README.md#the-required-check.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { ascending } from '../../src/astro-core/order-pure';
import { TEST_GROUPS } from './test-groups-pure';
import { field, jobsOf, only } from './workflow-steps-fixture';

const jobs = jobsOf(readFileSync(resolve(__dirname, '../../.github/workflows/test.yml'), 'utf8'));
const required = only([...jobs.values()].filter((job) => /^ {4}name: Catalogue, clouds & Local Group build$/m.test(job)));
const needed = field(required, 'needs')!.replace(/[[\]]/g, '').split(', ');
const running = (pattern: RegExp): string[] => [...jobs].filter(([, job]) => pattern.test(job)).map(([id]) => id);

describe('the required check', () => {
  it('needs the data build and every part of the tests', () => {
    expect([...needed].sort(ascending)).toEqual([...running(/run: pnpm run build:data/), ...running(/run: pnpm run test:no-skip/)].sort(ascending));
  });

  it('runs whatever became of them', () => {
    expect(field(required, 'if')).toBe('always()');
  });

  it.each([
    [['success', 'success', 'success'], true],
    [['success', 'failure', 'success'], false],
    [['success', 'success', 'cancelled'], false],
    [['success', 'success', 'skipped'], false],
  ])('judges %j as passing: %s', (results, passes) => {
    const needs = Object.fromEntries(needed.map((id, i) => [id, { result: results[i], outputs: {} }]));
    const script = /run: \|\n([\s\S]+)$/.exec(required)![1];
    const run = spawnSync('bash', ['-e', '-c', script], { encoding: 'utf8', env: { ...process.env, RESULTS: JSON.stringify(needs) } });
    expect(run.stdout).toContain(`${needed[1]}: ${results[1]}`);
    expect(run.status === 0).toBe(passes);
  });
});

it.each(TEST_GROUPS)('one job runs the whole of %s, a machine to a part', (group) => {
  const job = jobs.get(only(running(new RegExp(`test:no-skip ${group} `))))!;
  expect(job).toMatch(/^ {6}fail-fast: false$/m);
  expect(job).toContain(`run: pnpm run test:no-skip ${group} \${{ strategy.job-index }} \${{ strategy.job-total }}`);
});
