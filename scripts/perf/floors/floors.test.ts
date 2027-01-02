import { describe, expect, it } from 'vitest';
import { dwellPacing, judgedMove, preconditionRefusal, recordCountRefusal } from '../diff/diff-pure';
import { CANON_POSITIONS } from '../pins/pin-pure';
import { COMPUTE_VALUE, computeJudgement, dwellComputeReading } from '../dwell/dwell-pure';
import { readJsonFile } from '../run-file/run-file';
import { SCENARIO_NAMES, type ScenarioName } from '../scenarios';
import { assertPerfFile, type ScenarioRecord } from '../schema';
import {
  COMPUTE_GATE, type ComputeGate, type ComputeStatistic, CPU_CLOCK_STEP_MS, CPU_SCATTER_FLOOR_MS, DWELL_FLOOR_FRACTION, DWELL_FLOOR_MS, computeFloorMs, cpuFloorMs, dwellFloorMs,
} from './floors';

/** Every GPU-paced M6 dwell a gate would compare against the pin, grouped by
 *  frame-path-identical tree. README.md#the-comparable-population. */
const POPULATION_GROUPS: readonly (readonly string[])[] = [
  ['.perf-runs/2026-11-03/8cg-49-42-gpu-all-3.json.gz', '.perf-runs/2026-11-03/8cg-49-42-gpu-all-4.json.gz'],
  [
    '.perf-runs/2026-11-04/8cg-49-38-m6-pin.json.gz', '.perf-runs/2026-11-04/8cg-49-38-tier1-1.json.gz',
    '.perf-runs/2026-11-04/8cg-49-38-tier1-2.json.gz', '.perf-runs/2026-11-04/8cg-49-38-m6-check.json.gz',
  ],
  ['.perf-runs/2026-11-04/hhaw-45-15-tier1.json.gz'],
  ['.perf-runs/2026-11-05/hhaw-45-36-tier1.json.gz'],
  ['.perf-runs/2026-11-05/hhaw-45-46-1-pin.json.gz'],
  ['.perf-runs/2026-11-11/hhaw-45-17-3-tier1.json.gz'],
  ['.perf-runs/2026-11-14/hhaw-45-92-tier1.json.gz'],
  ['.perf-runs/2026-12-01/uadc30-tier1.json.gz', '.perf-runs/2026-12-01/uadc30-tier1-run2.json.gz'],
  ['.perf-runs/2026-12-01/8cg-49-50-m6-pin.json.gz'],
  ['.perf-runs/2026-12-01/uadc-80-tier1.json.gz'],
  ['.perf-runs/2026-12-01/hooj-17-9-2-tier2.json.gz'],
  ['.perf-runs/2026-12-01/hooj-17-9-2-tier2-b.json.gz', '.perf-runs/2026-12-01/hooj-17-9-2-tier2-c.json.gz'],
  ['.perf-runs/2026-12-02/hooj-44-4-3-tier1.json.gz'],
  ['.perf-runs/2026-12-09/hooj-17-9-12-tier1.json.gz'],
  ['.perf-runs/2026-12-09/hooj-44-4-1-tier2.json.gz'],
  ['.perf-runs/2026-12-09/hooj-44-4-1-tier2-rerun.json.gz'],
  ['.perf-runs/2026-12-09/uadc-81-tier1.json.gz'],
  ['.perf-runs/2026-12-10/uadc-33-tier2.json.gz'],
  ['.perf-runs/2026-12-10/uadc-56-tier1.json.gz'],
  ['.perf-runs/2026-12-13/hooj-62-6-tier1.json.gz'],
  ['.perf-runs/2027-01-01/uadc-29-tier2.json.gz', '.perf-runs/2027-01-01/uadc-29-tier2-rerun.json.gz'],
  ['.perf-runs/2027-01-02/67qp-tier2.json.gz'],
];

const TRENDED: readonly string[] = ['.perf-runs/2027-01-01/uadc-29-tier2-rerun.json.gz mw120'];

const isTrending = (r: ScenarioRecord): boolean => r.dwell?.throughputStats?.stateGuard === 'trending';

const DWELLS = POPULATION_GROUPS.map((group) => group.flatMap(
  (path) => assertPerfFile(readJsonFile(path), path).scenarios.map((record) => ({ path, record })),
));

const GROUPS: readonly (readonly ScenarioRecord[])[] = DWELLS
  .map((group) => group.map(({ record }) => record).filter((r) => !isTrending(r)));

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
  it('leaves out the trending dwells a gate refuses, and only those', () => {
    expect(DWELLS.flat().filter(({ record }) => isTrending(record)).map(({ path, record }) => `${path} ${record.name}`))
      .toEqual(TRENDED);
  });

  it('holds only rows a gate would compare against the pin', () => {
    const catalogue = POPULATION[0].recordCount;
    for (const r of POPULATION) {
      expect([r.name, dwellPacing(r), r.params.frames, r.bufferMpx, r.position,
        r.dwell?.throughputStats?.stateGuard, preconditionRefusal({}, r.params), recordCountRefusal(catalogue, r.recordCount)])
        .toEqual([r.name, 'gpu', 960, 4.096, CANON_POSITIONS.get(`${r.name}|${r.backend.actual}`), 'steady', null, null]);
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

  it('marks no pair of runs of one tree', () => {
    const marked = SCENARIO_NAMES.flatMap((name) => {
      const judgement = computeJudgement(name);
      return GROUPS.flatMap((group) => {
        const sides = group.filter((r) => r.name === name).map((r) => judgement.side(dwellComputeReading(r.dwell!)!));
        return sides.flatMap((a) => sides.map((b) => [name, judgedMove(judgement, a, b, name).verdict]));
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
