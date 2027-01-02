import { describe, expect, it } from 'vitest';

import { artifactText, readArtifact } from '../../../util/sources/source';
import { describeCommittedRoundTrip, firstDifferingLine } from '../../../util/tsv/committed-round-trip';
import type { IsoDate } from '../../../util/iso-date-pure';
import { PAIRS_CODES } from '../../../binaries/pairs-lineage-pure';
import { SYSTEM_PLACEMENT_CODES } from '../../../binaries/placement/placement-lineage-pure';
import { BINDING_CODES } from '../../../binaries/resolve/binding-lineage-pure';
import { CLASSIC_ID_CODES } from '../../classic-ids/classic-id-lineage-pure';
import { MEMBERSHIP_CODES } from '../../membership/membership-lineage-pure';
import { COHERENCE_CODES } from '../../multiplicity/coherence-lineage-pure';
import { MULTIPLICITY_CODES } from '../../multiplicity/multiplicity-lineage-pure';
import { SIZE_CODES } from '../../spectral/size-lineage-pure';
import { LINEAGE_STAGES } from '../lineage-stages';
import { appendOnlyViolations, reasonCodeList, undeclaredNewCodes } from './reason-code-list-pure';
import { admissionCode, exactDates, LIVE, outcomeCode, refusalCode, retired, stageCodes, taggedCodes, withParams, type CodeDeclaration, type CodeStatus, type DeclaresAllParams } from './reason-codes-pure';
import { listedCodesAtMergeBase, parseListedCodes, REASON_CODES } from './reason-codes-tsv';

describeCommittedRoundTrip(REASON_CODES);

describe('the committed reason-code list', () => {
  it('is what every stage\'s declarations generate', () => {
    const generated = REASON_CODES.serialize(reasonCodeList(LINEAGE_STAGES.map((s) => s.codes)));
    expect(firstDifferingLine(artifactText(REASON_CODES), generated), 'run `pnpm run lineage:codes`').toBeNull();
  });

  it('is append-only against its merge-base copy', ({ skip }) => {
    const base = listedCodesAtMergeBase();
    if (base === null) {
      skip('no merge-base to read (a shallow clone, or no origin/main)');
      return;
    }
    expect(appendOnlyViolations(base, readArtifact(REASON_CODES))).toEqual([]);
  });

  it('holds no code new since its merge-base copy that declares no params', ({ skip }) => {
    const base = listedCodesAtMergeBase();
    if (base === null) {
      skip('no merge-base to read (a shallow clone, or no origin/main)');
      return;
    }
    expect(undeclaredNewCodes(base, LINEAGE_STAGES.map((s) => s.codes))).toEqual([]);
  });
});

const ADDED = '2026-01-01';

/** A stage's name, accepted only where its declarations type its rows. */
const typedStage = <C extends { readonly stage: string }>(codes: C & (DeclaresAllParams<C> extends true ? unknown : never)): string => codes.stage;

/** Every stage whose live codes all declare their params, in pipeline order. */
const CONVERTED = [
  typedStage(BINDING_CODES), typedStage(SYSTEM_PLACEMENT_CODES), typedStage(PAIRS_CODES), typedStage(CLASSIC_ID_CODES),
  typedStage(MEMBERSHIP_CODES), typedStage(SIZE_CODES), typedStage(COHERENCE_CODES), typedStage(MULTIPLICITY_CODES),
];

describe('the converted stages', () => {
  it('are exactly those whose every live code declares its params', () => {
    const declared = LINEAGE_STAGES.map((s) => s.codes)
      .filter((codes) => codes.live.every((code) => codes.declaredParams(code) !== undefined))
      .map((codes) => codes.stage);
    expect(declared).toEqual(CONVERTED);
  });

  it('refuse one whose codes\' types lost their params', () => {
    const erased: Record<'kept', CodeDeclaration> = { kept: withParams(outcomeCode(ADDED, 'kept'), {}) };
    // @ts-expect-error the widened declaration no longer types the stage's rows
    expect(typedStage(stageCodes('demo', erased))).toBe('demo');
  });
});

describe('undeclaredNewCodes', () => {
  const stage = stageCodes('demo', {
    listed: outcomeCode(ADDED, 'listed'),
    declared: withParams(outcomeCode(ADDED, 'declared'), {}),
    refused: refusalCode(ADDED, 'refused'),
    admitted: admissionCode(ADDED, 'admitted'),
  });

  it('names a new code a line carries without params, and passes listed, declared and admission codes', () => {
    expect(undeclaredNewCodes([{ code: 'demo.listed' }], [stage]))
      .toEqual(['demo.refused is new and declares no params; wrap it in withParams']);
  });

  it('treats every undeclared code as new against an empty base', () => {
    expect(undeclaredNewCodes([], [stage])).toHaveLength(2);
  });
});

describe('a declaration\'s dates', () => {
  it('are required by the compiler', () => {
    // @ts-expect-error a declaration states the day it was added
    outcomeCode('no date');
    // @ts-expect-error a retirement states its day
    expect(() => stageCodes('demo', { kept: outcomeCode(ADDED, 'kept', 'none', { kind: 'retired' }) })).toThrow(/retired/);
    const tags = ['a', 'b'] as const;
    // @ts-expect-error every tag of a set states its own day
    const partly = taggedCodes('', tags, { a: ADDED }, (added) => outcomeCode(added, 'x'));
    expect(() => stageCodes('demo', partly)).toThrow(/demo\.b: added/);
  });

  it('match a set computed at run time tag for tag', () => {
    const tags: readonly ('a' | 'b' | 'c')[] = ['a', 'b'];
    expect(exactDates(tags, { a: ADDED, b: ADDED })).toEqual({ a: ADDED, b: ADDED });
    expect(() => exactDates(tags, { a: ADDED })).toThrow('no added date for b');
    expect(() => exactDates(tags, { a: ADDED, b: ADDED, c: ADDED })).toThrow('an added date for c, which the set does not hold');
  });

  it('are real days, the retirement not before the addition', () => {
    expect(() => stageCodes('demo', { kept: outcomeCode('2026-02-30', 'kept') })).toThrow('added "2026-02-30" is not a date');
    expect(() => stageCodes('demo', { kept: outcomeCode(ADDED, 'kept', 'none', retired('2025-12-31')) }))
      .toThrow('retired "2025-12-31" is not a date on or after 2026-01-01');
    expect(() => stageCodes('demo', { kept: outcomeCode(ADDED, 'kept', 'none', retired(ADDED)) })).not.toThrow();
  });
});

describe('reasonCodeList and appendOnlyViolations', () => {
  const demo = (description: string, status: CodeStatus = LIVE, added: IsoDate = ADDED) => stageCodes('demo', {
    kept: outcomeCode(added, description, 'none', status),
  });
  const base = reasonCodeList([demo('kept')]);
  const gone = reasonCodeList([demo('kept', retired('2026-02-01'))]);

  it('copies the declared dates', () => {
    expect(base[0]).toMatchObject({ code: 'demo.kept', status: 'live', added: ADDED, retired: null });
    expect(gone[0]).toMatchObject({ status: 'retired', added: ADDED, retired: '2026-02-01' });
  });

  it('allows live → retired and refuses removal, an edited description and un-retiring', () => {
    expect(appendOnlyViolations(base, gone)).toEqual([]);
    expect(appendOnlyViolations(base, [])).toEqual(['demo.kept was removed or renamed; mark it retired instead']);
    expect(appendOnlyViolations(base, reasonCodeList([demo('edited')]))[0]).toMatch(/description changed/);
    expect(appendOnlyViolations(gone, base)).toContainEqual(expect.stringMatching(/status may only move live → retired/));
  });

  it('refuses a moved date', () => {
    expect(appendOnlyViolations(base, reasonCodeList([demo('kept', LIVE, '2026-01-02')])))
      .toEqual(['demo.kept: added changed from "2026-01-01" to "2026-01-02"']);
    expect(appendOnlyViolations(gone, reasonCodeList([demo('kept', retired('2026-02-02'))])))
      .toEqual(['demo.kept: retired changed from "2026-02-01" to "2026-02-02"']);
  });

  it('refuses a changed role', () => {
    const refusal = stageCodes('demo', { kept: refusalCode(ADDED, 'kept') });
    expect(appendOnlyViolations(base, reasonCodeList([refusal])))
      .toEqual(['demo.kept: role changed from "outcome" to "refused"']);
  });

  it('reads an older list that predates the date columns, and compares the rest', () => {
    const older = parseListedCodes('code\tstage\teffect\trole\tstatus\tretired_in\tfirst_version\tdescription\n'
      + 'demo.kept\tdemo\tnone\toutcome\tretired\t2.0.0\t1.0.0\tkept\n');
    expect(older).toEqual([{ code: 'demo.kept', stage: 'demo', effect: 'none', role: 'outcome', status: 'retired', description: 'kept' }]);
    expect(appendOnlyViolations(older, gone)).toEqual([]);
    expect(appendOnlyViolations(older, base)).toEqual(['demo.kept: status may only move live → retired, not retired → live']);
  });

  it('reads the list\'s own dates back, and refuses a cell that is not one', () => {
    const text = REASON_CODES.serialize(gone);
    expect(parseListedCodes(text)).toEqual(gone);
    expect(() => parseListedCodes(text.replace(ADDED, ''))).toThrow(/added: /);
  });

  it('refuses one code declared by two stages', () => {
    expect(() => reasonCodeList([demo('a'), demo('b')])).toThrow(/declared twice/);
  });
});
