// Rule 4 over the built artifacts. See README.md#4-each-component-sits-within-its-stated-separation-of-its-own-anchor.
import { beforeAll, describe, expect, it } from 'vitest';
import { committedViolations, updatingViolations, violationsFile, writeViolations } from './violations-file';
import { diffViolations, type ViolationsDiff, type ViolationsTable } from './violations-pure';
import { readSeparationInputs, separationInputsReady } from './separation-inputs';
import { SEPARATION_COLUMNS, separationViolations } from './separation-pure';

const RULE = 'separation';
const rowText = (rows: ViolationsDiff['added']): string => rows.map((v) => `${v.key} ${v.reason} ${v.values.join(' ')}`).join('\n');

describe.skipIf(!separationInputsReady())('rule 4: each component sits within its stated separation of its own anchor', () => {
  let committed: ViolationsTable;
  let diff: ViolationsDiff;

  beforeAll(async () => {
    const computed: ViolationsTable = { columns: SEPARATION_COLUMNS, rows: separationViolations(await readSeparationInputs()) };
    if (updatingViolations()) writeViolations(RULE, computed);
    committed = committedViolations(RULE, SEPARATION_COLUMNS);
    diff = diffViolations(computed.rows, committed.rows);
  }, 180_000);

  it(`adds no row ${violationsFile(RULE)} does not carry`, () => {
    expect(diff.added, `new violations:\n${rowText(diff.added)}`).toEqual([]);
  });

  it(`keeps no row of ${violationsFile(RULE)} the build no longer produces`, () => {
    expect(diff.vanished, `fixed violations: strike them from the file\n${rowText(diff.vanished)}`).toEqual([]);
  });

  it('pins the count', () => {
    expect(committed.rows.length).toBe(10316);
  });
});
