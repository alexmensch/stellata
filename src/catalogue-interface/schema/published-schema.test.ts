import { describe, expect, it } from 'vitest';

import { flatColumns, type Table } from '../table-model/declare-pure';
import { classBasis } from './class-basis-pure';
import { DETAIL_TABLES } from './detail-tables';
import { KINDS } from './kinds';
import { PUBLISHED_TABLES } from './published-tables';
import { INTERFACE_VERSION, opens, parseVersion } from './version-pure';

const tables: readonly [string, Table<any>][] = Object.entries(PUBLISHED_TABLES);

describe('the published tables', () => {
  it.each(tables)('%s is keyed under its own name, and names only columns it has', (key, table) => {
    const columns = flatColumns(table.fields).map((c) => c.name);
    expect(table.name).toBe(key);
    const cited = [
      ...table.primaryKey, ...table.notBoth.flat(),
      ...table.indexes.flatMap((i) => [...i.on, ...(i.uniqueWhere ? [i.uniqueWhere.column] : [])]),
    ];
    expect(cited.filter((c) => !columns.includes(c))).toEqual([]);
  });

  it('every reference names a published table', () => {
    const named = tables.flatMap(([, t]) => flatColumns(t.fields).flatMap((c) => c.references ?? []));
    expect(named.filter((t) => !(t in PUBLISHED_TABLES))).toEqual([]);
  });

  it('one detail table per kind', () => {
    expect(Object.keys(DETAIL_TABLES).sort()).toEqual([...KINDS].sort());
  });
});

describe('classBasis', () => {
  const G2 = { tag: 'mk', spectral_letter: { tag: 'G' }, spectral_subclass: 2, luminosity_class: 'V' } as const;

  it('says whether the class tables read a stated value, the default or the unknown-class row', () => {
    expect(classBasis(G2, { tag: 'class-table' })).toBe('stated');
    expect(classBasis({ ...G2, spectral_subclass: null }, { tag: 'class-teff' })).toBe('default');
    expect(classBasis({ tag: 'white-dwarf', wd_temperature_index: 3 }, { tag: 'white-dwarf-sion' })).toBe('stated');
    expect(classBasis({ tag: 'white-dwarf', wd_temperature_index: null }, { tag: 'white-dwarf-sion' })).toBe('default');
    expect(classBasis(null, { tag: 'apsis-teff' })).toBe('unknown-class');
  });

  it('is unread on a route that opens no class table, and unknown on one added since', () => {
    expect(classBasis(G2, { tag: 'apsis-gspphot' })).toBe('unread');
    expect(classBasis(null, { tag: 'non-finite-luminosity' })).toBe('unread');
    expect(classBasis(G2, { tag: 'unknown' })).toBe('unknown');
    expect(classBasis({ tag: 'unknown', raw: 'x' }, { tag: 'class-table' })).toBe('unknown');
  });
});

describe('versions', () => {
  const v = (text: string) => parseVersion(text)!;

  it.each(['1', '1.2.3', '01.2', 'v1.2', ''])('%j is not major.minor', (text) => {
    expect(parseVersion(text)).toBeNull();
  });

  it('is under major 0 until the switchover', () => {
    expect(v(INTERFACE_VERSION).major).toBe(0);
  });

  it('opens its own exact version under major 0, and any later minor of its own major after', () => {
    expect(opens(v('0.2'), v('0.2'))).toBe(true);
    expect(opens(v('0.2'), v('0.3'))).toBe(false);
    expect(opens(v('0.2'), v('0.1'))).toBe(false);
    expect(opens(v('1.2'), v('1.10'))).toBe(true);
    expect(opens(v('1.2'), v('1.1'))).toBe(false);
    expect(opens(v('1.2'), v('2.2'))).toBe(false);
    expect(opens(v('0.2'), v('1.2'))).toBe(false);
  });
});
