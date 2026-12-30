import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, expectTypeOf, it } from 'vitest';

import { date, flatColumns, group, integer, nullable, oneOf, real, reference, type Table, tag, text, union } from './declare-pure';
import { quoteName, quoteNames, tableDdl } from './ddl-pure';
import { rowCodec, type StoredValue } from './row-codec-pure';
import type { NewRow, Row } from './row-types';

const THING = {
  name: 'thing',
  fields: {
    id: integer,
    day: date,
    hue: nullable(tag('red', 'blue')),
    speed: group({ speed_km_s: real, speed_source: tag('radar') }),
    light: nullable(union({
      on: { lumens: real, note: nullable(text), lamp: group({ lamp_model: text }) },
      dim: { lumens: real },
      off: {},
    })),
    size: nullable(oneOf({ width_m: real, bound: tag('floor') })),
  },
  primaryKey: ['id'],
  indexes: [{ on: ['day'] }, { on: ['hue'], uniqueWhere: { column: 'hue', values: ['red'] } }],
} as const satisfies Table;

const row: NewRow<typeof THING> = { id: 1, day: '2026-12-30', hue: null, speed: null, light: null, size: null };

describe('row types', () => {
  it('derive from the declaration, open on read and closed on write', () => {
    type Read = Row<typeof THING>;
    type Unknown = { readonly tag: 'unknown'; readonly raw: string };
    expectTypeOf<Read['id']>().toEqualTypeOf<number>();
    expectTypeOf<Read['hue']>().toEqualTypeOf<{ readonly tag: 'red' | 'blue' } | Unknown | null>();
    expectTypeOf<NewRow<typeof THING>['hue']>().toEqualTypeOf<{ readonly tag: 'red' | 'blue' } | null>();
    expectTypeOf<NonNullable<Read['light']>['tag']>().toEqualTypeOf<'on' | 'dim' | 'off' | 'unknown'>();
    expectTypeOf<Extract<Read['light'], { tag: 'on' }>['note']>().toEqualTypeOf<string | null>();
    expectTypeOf<Extract<Read['size'], { tag: 'width_m' }>>().not.toHaveProperty('bound');
    expectTypeOf<Extract<Read['light'], { tag: 'off' }>>().not.toHaveProperty('lumens');
  });
});

describe('flatColumns', () => {
  it('lays groups and unions out flat, a column two cases share once', () => {
    expect(flatColumns(THING.fields).map((c) => c.name)).toEqual([
      'id', 'day', 'hue', 'speed_km_s', 'speed_source', 'light', 'lumens', 'note', 'lamp_model', 'width_m', 'bound',
    ]);
  });

  it.each([
    ['two types for one column', { u: union({ a: { x: real }, b: { x: text } }) }, 'x: declared as two types'],
    ['a column declared twice', { x: real, g: group({ x: real }) }, 'x: declared twice'],
    ['a group no required column marks', { g: group({ x: nullable(real) }) }, 'g: a group with no required column'],
    ['the reader\'s own variant as a value', { t: tag('unknown') }, "'unknown' is the reader's variant"],
    ['a value listed twice', { t: tag('a', 'a') }, 't: values are empty or repeat'],
    ['a column a union\'s own property would hide', { u: union({ a: { raw: text } }) }, 'raw: not a column name'],
  ])('refuses %s', (_, fields, message) => {
    expect(() => flatColumns(fields)).toThrow(message);
  });
});

describe('the generated table', () => {
  let db: DatabaseSync;
  beforeEach(() => {
    db = new DatabaseSync(':memory:');
    for (const statement of tableDdl(THING)) db.exec(statement);
  });
  afterEach(() => db.close());

  const insertStored = (stored: Readonly<Record<string, StoredValue>>) => {
    const names = Object.keys(stored);
    db.prepare(`INSERT INTO thing (${quoteNames(names)}) VALUES (${names.map(() => '?').join(', ')})`)
      .run(...Object.values(stored));
  };
  const base = { id: 1, day: '2026-12-30' };

  it.each([
    ['a union with no case and no columns', {}],
    ['a case with its optional columns absent', { light: 'on', lumens: 1 }],
    ['a case with its nested group', { light: 'on', lumens: 1, lamp_model: 'x' }],
    ['a case with no columns', { light: 'off' }],
    ['a whole group', { speed_km_s: 1, speed_source: 'radar' }],
    ['one of two exclusive columns', { bound: 'floor' }],
  ])('admits %s', (_, over) => {
    expect(() => insertStored({ ...base, ...over })).not.toThrow();
  });

  it.each([
    ['a missing required column', { day: null }],
    ['a value outside a tag\'s list', { hue: 'green' }],
    ['a discriminator outside the cases', { light: 'strobe', lumens: 1 }],
    ['half a group', { speed_km_s: 1 }],
    ['a case missing its column', { light: 'on' }],
    ['a case holding another\'s column', { light: 'dim', lumens: 1, note: 'x' }],
    ['a case with no columns holding one', { light: 'off', lumens: 1 }],
    ['a case\'s column with no case', { lumens: 1 }],
    ['both of two exclusive columns', { width_m: 1, bound: 'floor' }],
    ['a malformed date', { day: '30/12/2026' }],
    ['a value of the wrong type', { light: 'on', lumens: 'bright' }],
  ])('refuses %s', (_, over) => {
    expect(() => insertStored({ ...base, ...over })).toThrow(/constraint failed|cannot store/);
  });

  it('holds the partial unique index to its values alone', () => {
    insertStored({ ...base, hue: 'blue' });
    insertStored({ ...base, id: 2, hue: 'blue' });
    insertStored({ ...base, id: 3, hue: 'red' });
    expect(() => insertStored({ ...base, id: 4, hue: 'red' })).toThrow(/UNIQUE/);
  });

  it('refuses a required one-of with neither column set', () => {
    db.exec(tableDdl({
      name: 'sized', fields: { id: integer, size: oneOf({ a: real, b: real }) }, primaryKey: ['id'], indexes: [],
    })[0]);
    expect(() => db.exec('INSERT INTO sized VALUES (1, NULL, NULL)')).toThrow(/CHECK/);
    expect(() => db.exec('INSERT INTO sized VALUES (1, NULL, 2)')).not.toThrow();
  });

  it('keys a composite table by its clustered primary key, and refuses a dangling reference at commit', () => {
    const PART = {
      name: 'part', fields: { thing_id: reference('thing'), slot: text }, primaryKey: ['thing_id', 'slot'], indexes: [],
    } as const satisfies Table;
    const [ddl] = tableDdl(PART);
    expect(ddl).toContain('PRIMARY KEY ("thing_id", "slot")');
    expect(ddl).toMatch(/STRICT, WITHOUT ROWID$/);
    db.exec(ddl);
    db.exec("BEGIN; INSERT INTO part VALUES (9, 'left');");
    expect(() => db.exec('COMMIT')).toThrow(/FOREIGN KEY/);
  });
});

describe('rowCodec', () => {
  const { columns, encode, decode } = rowCodec(THING);
  const stored = (over: Readonly<Record<string, StoredValue>>) => columns.map((c) => over[c] ?? null);

  it.each<[string, NewRow<typeof THING>]>([
    ['every part absent', row],
    ['every part present', {
      ...row,
      hue: { tag: 'red' },
      speed: { speed_km_s: 2.5, speed_source: { tag: 'radar' } },
      light: { tag: 'on', lumens: 3, note: 'n', lamp: { lamp_model: 'x' } },
      size: { tag: 'bound', bound: { tag: 'floor' } },
    }],
    ['a case with an absent nested group', { ...row, light: { tag: 'on', lumens: 3, note: null, lamp: null } }],
  ])('round-trips %s', (_, value) => {
    expect(decode(encode(value))).toEqual(value);
  });

  it('reads a value or case added after it as the unknown variant', () => {
    const read = decode(stored({ id: 1, day: '2026-12-30', hue: 'green', light: 'strobe', lumens: 4 }));
    expect(read.hue).toEqual({ tag: 'unknown', raw: 'green' });
    expect(read.light).toEqual({ tag: 'unknown', raw: 'strobe' });
  });

  it.each([NaN, Infinity])('refuses to write %s, which SQLite would store as NULL or a placeholder', (lumens) => {
    expect(() => encode({ ...row, light: { tag: 'dim', lumens } })).toThrow('lumens');
  });

  it('refuses a fractional integer', () => {
    expect(() => encode({ ...row, id: 1.5 })).toThrow('id: 1.5 is not a stored integer');
  });
});

describe('quoteName', () => {
  it('quotes, so a column may be named for a keyword', () => {
    expect(quoteName('order')).toBe('"order"');
  });
});
