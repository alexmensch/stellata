// @reads-build

// Rule 4 over the built artifacts. See README.md#4-each-component-sits-within-its-stated-separation-of-its-own-anchor.
import { beforeAll, describe, expect, it } from 'vitest';
import { committedViolations, updatingViolations, violationsFile, writeViolations } from './violations-file';
import { diffViolations, violationText, type ViolationsDiff, type ViolationsTable } from './violations-pure';
import { readSeparationInputs, separationInputsReady } from './separation-inputs';
import { SEPARATION_COLUMNS, SEPARATION_REASONS, separationViolations, type SeparationInputs } from './separation-pure';

const RULE = 'separation';
/** Pairs once drawn off the wrong star, each held off its own primary: README.md#4-each-component-sits-within-its-stated-separation-of-its-own-anchor. */
const HELD_PAIRS = [
  '02039+4220-A,BC', '02039+4220-BC', '02039+4220-Ba,Bb',
  '08122+1739-Ca,Cb',
  '05353-0523-Ba,Bb', '05353-0523-Ba,Bc', '05353-0523-Bb,Bc', '05353-0523-Bb,Bd',
  '00093+5324-CD', '00093+5324-CG',
];
const rowText = (rows: ViolationsDiff['added']): string => rows.map(violationText).join('\n');

describe.skipIf(!separationInputsReady())('rule 4: each component sits within its stated separation of its own anchor', () => {
  let committed: ViolationsTable;
  let diff: ViolationsDiff;
  let inputs: SeparationInputs;
  let computed: ViolationsTable;

  beforeAll(async () => {
    inputs = await readSeparationInputs();
    computed = { columns: SEPARATION_COLUMNS, rows: separationViolations(inputs) };
    if (updatingViolations()) writeViolations(RULE, computed);
    committed = committedViolations(RULE, SEPARATION_COLUMNS);
    diff = diffViolations(computed.rows, committed.rows);
  });

  it(`adds no row ${violationsFile(RULE)} does not carry`, () => {
    expect(diff.added, `new violations:\n${rowText(diff.added)}`).toEqual([]);
  });

  it(`keeps no row of ${violationsFile(RULE)} the build no longer produces`, () => {
    expect(diff.vanished, `fixed violations: strike them from the file\n${rowText(diff.vanished)}`).toEqual([]);
  });

  it.each(HELD_PAIRS)('draws both ends of %s, at its stated separation', (pair) => {
    expect([...inputs.wdsPairs, ...inputs.relations].some((p) => p.systemId.split(';').includes(pair))).toBe(true);
    expect(computed.rows.filter((r) => r.reason !== SEPARATION_REASONS.orbitWds && r.subject.split(';').includes(pair))).toEqual([]);
  });

  it('pins the count', () => {
    expect(committed.rows.length).toBe(3512);
  });
});
