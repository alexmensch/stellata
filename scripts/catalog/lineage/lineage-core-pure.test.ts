import { describe, expect, it } from 'vitest';

import { diffLineage, stageDiff } from './lineage-diff-pure';
import {
  compareUtf8, decodeLineageLine, encodeLineageLine, evidenceTexts, foldStageLines, lineageLineKey, lineageLines, lineageRows, paramsOf,
  paramsText, sortLineageLines, sortUtf8, stageLineageLine, stageLineageText, stageRow, type LineageLine, type LineageRow,
} from './lineage-row-pure';
import { admissionCode, outcomeCode, refusalCode, retired, stageCodes } from './reason-codes/reason-codes-pure';

const CODES = stageCodes('demo', {
  also: outcomeCode('2026-01-01', 'also'),
  kept: outcomeCode('2026-01-01', 'kept'),
  'gate.refused': refusalCode('2026-01-01', 'refused by the gate'),
});

function row(key: string, code = 'demo.kept', params: Record<string, string> = {}): LineageRow {
  return { stage: 'demo', key, role: 'outcome', code, params: paramsText(params), evidence: [] };
}

const line = (r: LineageRow): LineageLine => stageLineageLine(CODES, r);

describe('evidenceTexts', () => {
  it('cites each row once, in first-seen order, and never the origin row', () => {
    expect(evidenceTexts('i259:1', ['gaia:2', 'i259:1', 'hip:3', 'gaia:2'])).toEqual(['gaia:2', 'hip:3']);
  });

  it('cites nothing when every row is the origin', () => {
    expect(evidenceTexts('i259:1', ['i259:1'])).toEqual([]);
  });

  it('is applied by stageRow, whatever a stage passes', () => {
    expect(stageRow(CODES, 'i259:1', 'kept', {}, ['gaia:2', 'i259:1', 'gaia:2']).evidence).toEqual(['gaia:2']);
  });
});

const refusedRow = (key: string): LineageRow => ({ ...row(key, 'demo.gate.refused'), role: 'refused' });

describe('foldStageLines', () => {
  it('counts every line per code, both roles in one record, every declared code present', () => {
    const lines = [row('i259:1'), row('i259:2'), refusedRow('i259:2'), refusedRow('i259:3')].map(line);
    expect(foldStageLines(CODES, lines)).toEqual({ 'demo.also': 0, 'demo.kept': 2, 'demo.gate.refused': 2 });
  });

  it('refuses a line in a role its code is not declared in', () => {
    const misfiled = [...lineageLines(
      `stage\tkey\trole\tcode\tparams\tevidence\ndemo\ti259:1\trefused\tdemo.kept\t\t\n`, 'fixture/demo.tsv',
    )];
    expect(() => foldStageLines(CODES, misfiled)).toThrow(/demo.kept is declared outcome, written refused \(key i259:1\)/);
  });

  it('refuses a line of another stage', () => {
    const other = stageCodes('other', { kept: outcomeCode('2026-01-01', 'kept') });
    const foreign = stageLineageLine(other, { ...row('i259:1', 'other.kept'), stage: 'other' });
    expect(() => foldStageLines(CODES, [foreign])).toThrow(/"other.kept" is not one of the declared variants/);
  });

  it('keys on live codes only, and refuses a line under a retired code', () => {
    const codes = stageCodes('demo', {
      kept: outcomeCode('2026-01-01', 'kept'),
      gone: outcomeCode('2026-01-01', 'gone', 'none', retired('2026-01-02')),
    });
    const kept = stageLineageLine(codes, row('i259:1'));
    const counts = foldStageLines(codes, [kept]);
    expect(counts).toEqual({ 'demo.kept': 1 });
    // @ts-expect-error a retired code is not a key of the stage's counts
    expect(counts['demo.gone']).toBeUndefined();
    const underRetired = stageLineageLine(codes, row('i259:2', 'demo.gone'));
    expect(() => foldStageLines(codes, [underRetired])).toThrow(/"demo.gone" is not one of the declared variants/);
  });

  it('keys no admission code, and no row may carry one', () => {
    const codes = stageCodes('demo', { kept: outcomeCode('2026-01-01', 'kept'), 'mint.list': admissionCode('2026-01-01', 'a listed object') });
    expect(codes.live).toEqual(['demo.kept']);
    expect(codes.onRows('demo.mint.list')).toBe(false);
    const counts = foldStageLines(codes, [stageLineageLine(codes, row('i259:1'))]);
    expect(counts).toEqual({ 'demo.kept': 1 });
    // @ts-expect-error an admission code is not a key of the stage's counts
    expect(counts['demo.mint.list']).toBeUndefined();
    expect(() => stageLineageLine(codes, row('i259:2', 'demo.mint.list')))
      .toThrow(/demo.mint.list is an admission code, which no row carries \(key i259:2\)/);
  });
});

describe('liveCode', () => {
  const codes = stageCodes('demo', {
    kept: outcomeCode('2026-01-01', 'kept'),
    gone: outcomeCode('2026-01-01', 'gone', 'none', retired('2026-01-02')),
  });

  it('answers a live branch with its code, typed as a count-block key', () => {
    const counts = foldStageLines(codes, [stageLineageLine(codes, row('i259:1'))]);
    expect(counts[codes.liveCode('kept')]).toBe(1);
  });

  it('refuses a retired branch, in the type and at run time', () => {
    // @ts-expect-error a retired branch is not a live one
    expect(() => codes.liveCode('gone')).toThrow(/"gone" is not a live code branch/);
  });
});

describe('the lineage order', () => {
  it('sorts Gaia ids above 2^53 by bytes, never numerically, the same in writer and diff', () => {
    const mixed = [
      row('i259:10'), row('gaia-dr3:9'), row('multiples:00057+4549/B'),
      row('gaia-dr3:4295806720123456789'), row('i259:2'), row('gaia-dr3:18014398509481985'),
    ].map(line);
    const sorted = sortLineageLines(mixed);
    const written = [...lineageLines(stageLineageText(CODES, sorted), 'fixture/demo.tsv')];
    expect(written.map(lineageLineKey)).toEqual([
      'gaia-dr3:18014398509481985', 'gaia-dr3:4295806720123456789', 'gaia-dr3:9',
      'i259:10', 'i259:2', 'multiples:00057+4549/B',
    ]);
    expect([...diffLineage(written, sorted)]).toEqual([]);
    expect([...diffLineage(written.values(), sorted)]).toEqual([]);
  });

  it('sorts a key\'s lines by role, code, params, then evidence, a shorter cell first', () => {
    const lines = [
      { ...row('i259:1'), evidence: ['tyc:1-2'] }, row('i259:10'),
      { ...row('i259:1'), evidence: ['tyc:1', 'tyc:1-2'] }, row('i259:1', 'demo.kept', { source: 'a' }),
      row('i259:1', 'demo.also'), refusedRow('i259:1'), row('i259:1'),
    ].map(line);
    expect(sortLineageLines(lines).map(decodeLineageLine)).toEqual([
      row('i259:1', 'demo.also'), row('i259:1'), { ...row('i259:1'), evidence: ['tyc:1-2'] },
      { ...row('i259:1'), evidence: ['tyc:1', 'tyc:1-2'] }, row('i259:1', 'demo.kept', { source: 'a' }),
      refusedRow('i259:1'), row('i259:10'),
    ]);
  });

  it('the writer refuses lines out of lineage order, as the diff does', () => {
    const outOfOrder = [line(row('i259:3')), line(row('i259:2'))];
    expect(() => stageLineageText(CODES, outOfOrder)).toThrow(/demo file is not in lineage order at key i259:2/);
    expect(() => [...diffLineage(outOfOrder, [])]).toThrow(/not in lineage order/);
  });

  it('orders by code point, so an astral character sorts after U+FFFD', () => {
    expect(compareUtf8('\u{1F600}', '\uFFFD')).toBe(1);
    expect(compareUtf8('a', 'ab')).toBe(-1);
    expect(compareUtf8('b', 'a')).toBe(1);
    expect(sortLineageLines([row('spine:\u{1F600}'), row('spine:\uFFFD')].map(line)).map(lineageLineKey))
      .toEqual(['spine:\uFFFD', 'spine:\u{1F600}']);
  });

  it('compareUtf8 and sortUtf8 agree with UTF-8 byte order, with and without units at or above U+D800', () => {
    const ascii = ['i259:2', 'i259:10', 'gaia-dr3:9', 'gaia-dr3:18014398509481985', 'a', 'ab', '', '\u07FF', '\uD7FF'];
    const high = [...ascii, '\u{1F600}', '\uFFFF', '\uE000', '\uFFFD', 'spine:\u{10000}', 'spine:\uFFFF'];
    const byBytes = (x: string, y: string): number => Buffer.compare(Buffer.from(x), Buffer.from(y));
    for (const set of [ascii, high]) {
      for (const x of set) for (const y of set) expect(Math.sign(compareUtf8(x, y))).toBe(byBytes(x, y));
      expect(sortUtf8([...set].reverse(), (s) => s)).toEqual([...set].sort(byBytes));
      expect(sortUtf8(set.map((key) => ({ key })), (r) => r.key).map((r) => r.key)).toEqual([...set].sort(byBytes));
    }
  });

  it('round-trips params through their canonical text, read as rows or as lines', () => {
    const text = stageLineageText(CODES, [line(row('i259:2', 'demo.kept', { source: '42', via: 'tyc' }))]);
    expect(paramsOf([...lineageRows(text, 'fixture/demo.tsv')][0])).toEqual({ source: '42', via: 'tyc' });
    expect(paramsOf(decodeLineageLine([...lineageLines(text, 'fixture/demo.tsv')][0])))
      .toEqual({ source: '42', via: 'tyc' });
  });
});

describe('the writer', () => {
  it('refuses a code the stage does not declare, one in another role than declared, and another stage\'s row', () => {
    expect(() => line(row('i259:2', 'demo.unrecorded'))).toThrow(/demo.unrecorded is not a declared demo code/);
    expect(() => line(row('i259:2', 'demo.gate.refused'))).toThrow(/demo.gate.refused is declared refused, written outcome/);
    expect(() => line({ ...row('i259:2'), stage: 'other' })).toThrow(/a row of stage other in the demo file/);
  });

  it('refuses another stage\'s line, and a cell holding a character below tab', () => {
    const otherCodes = stageCodes('other', { kept: outcomeCode('2026-01-01', 'kept') });
    const other = stageLineageLine(otherCodes, { ...row('i259:2'), stage: 'other', code: 'other.kept' });
    expect(() => stageLineageText(CODES, [other])).toThrow(/a line of another stage in the demo file/);
    expect(() => encodeLineageLine(row('spine:\u0001'))).toThrow(/control character below tab/);
  });

  it('refuses an undeclarable code name', () => {
    expect(() => stageCodes('demo', { 'Bad Name': outcomeCode('2026-01-01', 'x') }))
      .toThrow(/not lowercase dotted words/);
  });
});

describe('diffLineage', () => {
  it('reports added, removed and changed keys, a changed key by its differing lines only', () => {
    const before = sortLineageLines(
      [row('i259:2'), row('i259:3'), row('i259:4', 'demo.kept', { source: '1' })].map(line),
    );
    const after = sortLineageLines(
      [row('i259:3'), row('i259:4', 'demo.kept', { source: '2' }), row('i259:5')].map(line),
    );
    const changes = [...diffLineage(before, after)];
    expect(changes.map((c) => [c.kind, c.key])).toEqual([
      ['removed', 'i259:2'], ['changed', 'i259:4'], ['added', 'i259:5'],
    ]);
    expect(changes[1].removed.map((l) => paramsOf(decodeLineageLine(l)))).toEqual([{ source: '1' }]);
    expect(changes[1].added.map((l) => paramsOf(decodeLineageLine(l)))).toEqual([{ source: '2' }]);
    const note = [{ name: 'note', of: (k: string) => `n:${k}` }];
    const diff = stageDiff(diffLineage(before, after), note);
    const text = Buffer.from(diff.text).toString('utf8');
    expect(text.split('\n')[2])
      .toBe('changed\t-\tdemo\ti259:4\toutcome\tdemo.kept\t{"source":"1"}\t\tn:i259:4');
    expect(Buffer.from(stageDiff(changes, note, 1).text).toString('utf8')).toBe(text);
    expect(diff.tally).toEqual({ added: 1, removed: 1, changed: 1 });
  });

  it('reads on only once the last changed key is written, so a wide diff is never held', () => {
    const keys = Array.from({ length: 50 }, (_, i) => `i259:${100 + i}`);
    const current = keys.map((key) => line(row(key)));
    let read = 0;
    const baseline = function* () {
      for (const key of keys) {
        read++;
        yield line(row(key, 'demo.also'));
      }
    };
    const readAtWrite: number[] = [];
    stageDiff(diffLineage(baseline(), current), [{ name: 'read', of: () => { readAtWrite.push(read); return ''; } }], 1);
    expect(readAtWrite).toEqual(keys.map((_, i) => Math.min(i + 2, keys.length)));
  });

  it('diffs a key\'s lines as a set, so a repeated line is no change', () => {
    const once = [line(row('i259:2')), line(row('i259:3'))];
    const twice = [line(row('i259:2')), line(row('i259:2')), line(row('i259:3'))];
    expect([...diffLineage(once, twice)]).toEqual([]);
    expect([...diffLineage(twice, once)]).toEqual([]);
  });
});
