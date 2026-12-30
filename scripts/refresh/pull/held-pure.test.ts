import { describe, expect, it } from 'vitest';

import { askedText, readHeld, withoutEmpty, type HeldFiles } from './held-pure';

const files = (table: string, asked: string, hasSelection: boolean): HeldFiles => ({
  table: { file: 't.tsv', columns: [{ name: 'source_id' }, { name: 'v' }], text: `source_id\tv\n${table}` },
  asked: { file: 't.asked.tsv', text: `source_id\tanswer\n${asked}` },
  idColumn: 'source_id',
  hasSelection,
});

describe('the asked-ids file', () => {
  it.each([[false, '9\tnone\n'], [true, '9\tnone\n10\trow\n']])('reads back what it wrote, a selection leg %s', (hasSelection, asked) => {
    const answered = new Map([['10', [['10', 'a'], ['10', null]]], ['9', []]]);
    expect(askedText('t.asked.tsv', 'source_id', answered, hasSelection)).toBe(`source_id\tanswer\n${asked}`);
    const held = readHeld(files(`${hasSelection ? '8\ts\n' : ''}10\ta\n10\t\n`, asked, hasSelection));
    expect(held.answered).toEqual(answered);
    expect(held.selected).toEqual(hasSelection ? [['8', 's']] : []);
    expect([...withoutEmpty(held).answered.keys()]).toEqual(['10']);
  });

  it('refuses a listing the table contradicts', () => {
    expect(() => readHeld(files('9\ta\n', '9\tnone\n', false))).toThrow(/9 is listed as "none"/);
    expect(() => readHeld(files('', '9\trow\n', true))).toThrow(/9 is listed as "row"/);
  });
});
