import { describe, expect, it } from 'vitest';

import { artifactText, readArtifact } from '../../../util/sources/source';
import { describeCommittedRoundTrip, firstDifferingLine } from '../../../util/tsv/committed-round-trip';
import { releaseAt } from '../../../util/release-version';
import { LINEAGE_STAGES } from '../lineage-stages';
import { appendOnlyViolations, reasonCodeList, undeclaredNewCodes } from './reason-code-list-pure';
import { admissionCode, LIVE, outcomeCode, refusalCode, RETIRED, stageCodes, withParams } from './reason-codes-pure';
import { listedCodesAtMergeBase, parseListedCodes, REASON_CODES } from './reason-codes-tsv';

describeCommittedRoundTrip(REASON_CODES);

describe('the committed reason-code list', () => {
  it('is what every stage\'s declarations generate', ({ skip }) => {
    const shipped = listedCodesAtMergeBase();
    if (shipped === null) {
      skip('no merge-base to read (a shallow clone, or no origin/main)');
      return;
    }
    const committed = artifactText(REASON_CODES);
    const generated = REASON_CODES.serialize(reasonCodeList(LINEAGE_STAGES.map((s) => s.codes), shipped, releaseAt));
    const diff = firstDifferingLine(committed, generated);
    expect(diff, 'run `pnpm run lineage:codes`').toBeNull();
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

describe('undeclaredNewCodes', () => {
  const stage = stageCodes('demo', {
    listed: outcomeCode('listed'),
    declared: withParams(outcomeCode('declared'), {}),
    refused: refusalCode('refused'),
    admitted: admissionCode('admitted'),
  });
  const base = reasonCodeList([stageCodes('demo', { listed: outcomeCode('listed') })], [], () => '1.0.0');

  it('names a new code a line carries without params, and passes listed, declared and admission codes', () => {
    expect(undeclaredNewCodes(base, [stage]))
      .toEqual(['demo.refused is new and declares no params; wrap it in withParams']);
  });

  it('treats every undeclared code as new against an empty base', () => {
    expect(undeclaredNewCodes([], [stage])).toHaveLength(2);
  });
});

describe('reasonCodeList and appendOnlyViolations', () => {
  const demo = (description: string, retired = false) => stageCodes('demo', {
    kept: outcomeCode(description, 'none', retired ? RETIRED : LIVE),
  });

  it('keeps a listed code\'s first version and gives a new one the tree\'s', () => {
    const first = reasonCodeList([demo('kept')], [], () => '1.0.0');
    expect(first[0]).toMatchObject({ code: 'demo.kept', firstVersion: '1.0.0', status: 'live' });
    expect(reasonCodeList([demo('kept')], first, () => '2.0.0')[0].firstVersion).toBe('1.0.0');
  });

  it('retires a listed code at the tree\'s release, and keeps the release a listed retirement states', () => {
    const live = reasonCodeList([demo('kept')], [], () => '1.0.0');
    const retiredAt2 = reasonCodeList([demo('kept', true)], live, () => '2.0.0');
    expect(retiredAt2[0]).toMatchObject({ status: 'retired', retiredIn: '2.0.0', firstVersion: '1.0.0' });
    expect(reasonCodeList([demo('kept', true)], retiredAt2, () => '3.0.0')[0].retiredIn).toBe('2.0.0');
  });

  it('allows live → retired and refuses removal, an edited description and un-retiring', () => {
    const base = reasonCodeList([demo('kept')], [], () => '1.0.0');
    expect(appendOnlyViolations(base, reasonCodeList([demo('kept', true)], base, () => '2.0.0'))).toEqual([]);
    expect(appendOnlyViolations(base, [])).toEqual(['demo.kept was removed or renamed; mark it retired instead']);
    expect(appendOnlyViolations(base, reasonCodeList([demo('edited')], base, () => '2.0.0'))[0])
      .toMatch(/description changed/);
    const retired = reasonCodeList([demo('kept', true)], base, () => '2.0.0');
    expect(appendOnlyViolations(retired, base)[0]).toMatch(/status may only move live → retired/);
  });

  it('refuses a changed role, and reads an older list that predates the role column', () => {
    const base = reasonCodeList([demo('kept')], [], () => '1.0.0');
    const refusal = stageCodes('demo', { kept: refusalCode('kept') });
    expect(appendOnlyViolations(base, reasonCodeList([refusal], base, () => '2.0.0')))
      .toEqual(['demo.kept: role changed from "outcome" to "refused"']);
    const older = 'code\tstage\teffect\tstatus\tretired_in\tfirst_version\tdescription\n'
      + 'demo.kept\tdemo\tnone\tlive\t\t1.0.0\tkept\n';
    const listed = parseListedCodes(older);
    expect(listed).toEqual([{
      code: 'demo.kept', stage: 'demo', effect: 'none', status: 'live', retiredIn: '', firstVersion: '1.0.0', description: 'kept',
    }]);
    expect(appendOnlyViolations(listed, reasonCodeList([refusal], base, () => '2.0.0'))).toEqual([]);
    const blankRole = 'code\tstage\teffect\trole\tstatus\tretired_in\tfirst_version\tdescription\n'
      + 'demo.kept\tdemo\tnone\t\tlive\t\t1.0.0\tkept\n';
    expect(() => parseListedCodes(blankRole)).toThrow();
  });

  it('refuses one code declared by two stages', () => {
    expect(() => reasonCodeList([demo('a'), demo('b')], [], () => '1.0.0')).toThrow(/declared twice/);
  });
});
