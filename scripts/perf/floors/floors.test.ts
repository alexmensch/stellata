import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compareCodeUnits } from '../../../src/astro-core/order-pure';
import { dwellPacing, judgedMove, preconditionRefusal, recordCountRefusal } from '../diff/diff-pure';
import { adapterSlug, CANON_POSITIONS, pinKey } from '../pins/pin-pure';
import { COMPUTE_VALUE, computeJudgement, dwellComputeReading } from '../dwell/dwell-pure';
import { readJsonFile, RUN_FILE_SUFFIX } from '../run-file/run-file';
import { SCENARIO_NAMES, type ScenarioName } from '../scenarios';
import { assertPerfFile, PERF_SCHEMA, type ScenarioRecord } from '../schema';
import {
  COMPUTE_GATE, type ComputeGate, type ComputeStatistic, CPU_CLOCK_STEP_MS, CPU_SCATTER_FLOOR_MS, DWELL_FLOOR_FRACTION, DWELL_FLOOR_MS, computeFloorMs, cpuFloorMs, dwellFloorMs,
} from './floors';

const ARCHIVE = '.perf-runs';

/** The eligible runs taken on one frame-path-identical tree. Every other
 *  eligible run is its own group. README.md#the-comparable-population. */
const SAME_TREE_RUNS: readonly (readonly string[])[] = [
  ['2026-11-03/8cg-49-42-gpu-all-3.json.gz', '2026-11-03/8cg-49-42-gpu-all-4.json.gz'],
  [
    '2026-11-04/8cg-49-38-m6-pin.json.gz', '2026-11-04/8cg-49-38-tier1-1.json.gz',
    '2026-11-04/8cg-49-38-tier1-2.json.gz', '2026-11-04/8cg-49-38-m6-check.json.gz',
  ],
  ['2026-12-01/uadc30-tier1.json.gz', '2026-12-01/uadc30-tier1-run2.json.gz'],
  ['2026-12-01/hooj-17-9-2-tier2-b.json.gz', '2026-12-01/hooj-17-9-2-tier2-c.json.gz'],
  ['2027-01-01/uadc-29-tier2.json.gz', '2027-01-01/uadc-29-tier2-rerun.json.gz'],
];

const M6_SLUG = 'apple-m6-metal-3';
const CANON_MPX = 4.096;
const CANON_FRAMES = 960;
const REFERENCE_RECORDS = 979678;

function isComparable(r: ScenarioRecord): boolean {
  return !r.failed && !r.tainted && r.dwell?.throughputStats?.stateGuard === 'steady'
    && dwellPacing(r) === 'gpu' && r.params.frames === CANON_FRAMES && r.bufferMpx === CANON_MPX
    && r.position === CANON_POSITIONS.get(pinKey(r))
    && preconditionRefusal({}, r.params) === null && recordCountRefusal(REFERENCE_RECORDS, r.recordCount) === null;
}

function comparableDwells(path: string): readonly ScenarioRecord[] {
  const value = readJsonFile(`${ARCHIVE}/${path}`);
  if ((value as { schema?: unknown }).schema !== PERF_SCHEMA) return [];
  const { run, scenarios } = assertPerfFile(value, path);
  return adapterSlug(run.gpu) === M6_SLUG && run.browser.headless ? scenarios.filter(isComparable) : [];
}

const ELIGIBLE: ReadonlyMap<string, readonly ScenarioRecord[]> = new Map(
  readdirSync(ARCHIVE, { recursive: true, encoding: 'utf-8' })
    .filter((path) => path.endsWith(RUN_FILE_SUFFIX)).sort(compareCodeUnits)
    .map((path) => [path, comparableDwells(path)] as const)
    .filter(([, dwells]) => dwells.length > 0),
);

const GROUPED = new Set(SAME_TREE_RUNS.flat());

const GROUPS: readonly (readonly ScenarioRecord[])[] = [
  ...SAME_TREE_RUNS.map((group) => group.flatMap((path) => ELIGIBLE.get(path) ?? [])),
  ...[...ELIGIBLE].filter(([path]) => !GROUPED.has(path)).map(([, dwells]) => dwells),
];

const POPULATION: readonly ScenarioRecord[] = GROUPS.flat();

type Read = (r: ScenarioRecord) => number;

function spanIn(rows: readonly ScenarioRecord[], name: ScenarioName, read: Read): number | null {
  const values = rows.filter((r) => r.name === name).map(read);
  return values.length < 2 ? null : Math.max(...values) - Math.min(...values);
}

/** How far the statistic moves across every run: what chooses the statistic. */
function populationSpan(name: ScenarioName, read: Read): number {
  return spanIn(POPULATION, name, read)!;
}

/** How far it moves between runs of one tree: what a floor covers. */
function repeatSpan(name: ScenarioName, read: Read): number {
  return Math.max(...GROUPS.map((g) => spanIn(g, name, read)).filter((s): s is number => s !== null));
}

describe('the floor population', () => {
  it('finds every same-tree run in the archive, eligible', () => {
    expect([...GROUPED].filter((path) => !ELIGIBLE.has(path))).toEqual([]);
  });

  it('holds repeat runs of one tree at every vantage', () => {
    for (const name of SCENARIO_NAMES) {
      expect([name, GROUPS.some((g) => g.filter((r) => r.name === name).length > 1)]).toEqual([name, true]);
    }
  });
});

describe('the whole-frame floor — one number, both gates', () => {
  it('is 0.25 ms or 1 % of the baseline, whichever is larger', () => {
    expect(DWELL_FLOOR_MS).toBe(0.25);
    expect(DWELL_FLOOR_FRACTION).toBe(0.01);
    expect(dwellFloorMs(10)).toBe(0.25);
    expect(dwellFloorMs(40)).toBe(0.4);
  });

  it('binds on the millisecond term at every canon row of the M6 pin, and on 1 % only past 25 ms', () => {
    expect(dwellFloorMs(13.147)).toBe(DWELL_FLOOR_MS);
    expect(dwellFloorMs(25)).toBe(DWELL_FLOOR_MS);
    expect(dwellFloorMs(31.451)).toBe(0.31451);
  });
});

describe('the compute floor', () => {
  it("is the vantage's own, not the whole-frame constant", () => {
    expect(COMPUTE_GATE).toEqual({
      mw120: { statistic: 'p10', scatterFloorMs: 0.05 },
      sol: { statistic: 'dear-p50', scatterFloorMs: 0.10 },
      earth: { statistic: 'dear-p50', scatterFloorMs: 0.15 },
      mw50: { statistic: 'p10', scatterFloorMs: 0.05 },
      lg: { statistic: 'dear-p50', scatterFloorMs: 0.05 },
    });
    expect(computeFloorMs('mw120', 0.413)).toBe(0.05);
    expect(computeFloorMs('sol', 0.946)).toBe(0.10);
  });

  // A table that does not re-derive is one a later session re-litigates.
  it('gates each vantage on whichever statistic spans least over the population, floored at 1.5× its repeat span up to 0.05', () => {
    const readOf = (statistic: ComputeStatistic): Read => (r) => COMPUTE_VALUE[statistic](dwellComputeReading(r.dwell!)!);
    const derived = (name: ScenarioName): ComputeGate => {
      const [{ statistic }] = (Object.keys(COMPUTE_VALUE) as ComputeStatistic[])
        .map((s) => ({ statistic: s, span: populationSpan(name, readOf(s)) }))
        .sort((a, b) => a.span - b.span);
      const span = repeatSpan(name, readOf(statistic));
      return { statistic, scatterFloorMs: Number((Math.ceil(Number((1.5 * span / 0.05).toFixed(9))) * 0.05).toFixed(2)) };
    };
    expect(Object.fromEntries(SCENARIO_NAMES.map((name) => [name, derived(name)]))).toEqual(COMPUTE_GATE);
  });

  it('is the floor the gate itself bands with: no pair of runs of one tree marks', () => {
    const marked = SCENARIO_NAMES.flatMap((name) => {
      const judgement = computeJudgement(name);
      return GROUPS.flatMap((group) => {
        const sides = group.filter((r) => r.name === name).map((r) => judgement.side(dwellComputeReading(r.dwell!)!));
        return sides.flatMap((a, i) => sides.slice(i + 1).map((b) => [name, judgedMove(judgement, a, b, name).verdict]));
      }).filter(([, verdict]) => verdict !== 'same');
    });
    expect(marked).toEqual([]);
  });

  // A compute mark owes no second cold run only while this holds.
  it('holds every vantage under the whole-frame floor, so no compute row is looser than a frame row', () => {
    for (const name of SCENARIO_NAMES) {
      expect([name, COMPUTE_GATE[name].scatterFloorMs < DWELL_FLOOR_MS]).toEqual([name, true]);
    }
  });

  it('keeps the 1 % term, which binds on a compute row that has run away', () => {
    expect(computeFloorMs('mw120', 13.17)).toBeCloseTo(0.1317, 9);
  });
});

describe('the CPU floor', () => {
  it("is the vantage's own, uncapped", () => {
    expect(CPU_SCATTER_FLOOR_MS).toEqual({ mw120: 1.5, sol: 0.3, earth: 0.2, mw50: 0.5, lg: 0.2 });
    expect(cpuFloorMs('mw120', 1.6)).toBeCloseTo(1.55, 12);
    expect(cpuFloorMs('lg', 1.1)).toBeCloseTo(0.25, 12);
  });

  it('holds each constant at 1.5× its cpu-p50 repeat span, in whole clock steps', () => {
    for (const name of SCENARIO_NAMES) {
      const steps = Math.round(repeatSpan(name, (r) => r.dwell!.cpuStats!.p50) / CPU_CLOCK_STEP_MS);
      const derived = Number((Math.max(1, Math.ceil(1.5 * steps)) * CPU_CLOCK_STEP_MS).toFixed(1));
      expect([name, CPU_SCATTER_FLOOR_MS[name]]).toEqual([name, derived]);
    }
  });
});
