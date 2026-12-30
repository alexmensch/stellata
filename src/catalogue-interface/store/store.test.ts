import { DatabaseSync } from 'node:sqlite';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { type Kind, KINDS } from '../schema/kinds';
import { PUBLISHED_TABLES } from '../schema/published-tables';
import { INTERFACE_VERSION, parseVersion } from '../schema/version-pure';
import { group, integer, nullable, real, type Table, tag, text } from '../table-model/declare-pure';
import { contentHash, dumpLines, fileContentHash, schemaHash } from './canonical-dump';
import { type Catalogue, openCatalogue, StoreRefusedError } from './open-catalogue';
import { openTables, selectInKeyOrder } from './open-tables';
import { type FixtureRows, MEASURED_LIGHT, SAMPLE_ROWS, starRow, withFolder, writeStore, writeTables } from './store-fixture';

type Rows = typeof SAMPLE_ROWS;

function withStore<T>(rows: Rows, use: (catalogue: Catalogue, path: string) => T): T {
  return withFolder((dir) => {
    const path = join(dir, 'store.sqlite');
    writeStore(path, rows);
    const catalogue = openCatalogue(path);
    try {
      return use(catalogue, path);
    } finally {
      catalogue.close();
    }
  });
}

describe('openCatalogue', () => {
  it('refuses a store of another version, naming both', () => {
    const { major, minor } = parseVersion(INTERFACE_VERSION)!;
    for (const version of [`${major}.${minor + 1}`, `${major + 1}.${minor}`, 'next']) {
      withFolder((dir) => {
        const path = join(dir, 'store.sqlite');
        writeStore(path, SAMPLE_ROWS, version);
        expect(() => openCatalogue(path)).toThrow(StoreRefusedError);
        expect(() => openCatalogue(path)).toThrow(`interface version ${version}, which a ${INTERFACE_VERSION} reader does not open`);
      });
    }
  });

  it('refuses a file that is no published store, and names one that is absent', () => {
    withFolder((dir) => {
      const text = join(dir, 'text');
      writeFileSync(text, 'not a database, and long enough to have a header to misread');
      expect(() => openCatalogue(text)).toThrow(StoreRefusedError);
      const bare = join(dir, 'bare.sqlite');
      writeTables(bare, { objects: PUBLISHED_TABLES.objects }, {});
      expect(() => openCatalogue(bare)).toThrow(StoreRefusedError);
      const metaless = join(dir, 'metaless.sqlite');
      writeTables(metaless, PUBLISHED_TABLES, {});
      expect(() => openCatalogue(metaless)).toThrow('0 meta rows, not one');
      expect(() => openCatalogue(join(dir, 'absent'))).toThrow(join(dir, 'absent'));
    });
  });

  it('exposes the recorded hash without recomputing it', () => {
    withFolder((dir) => {
      const path = join(dir, 'store.sqlite');
      writeStore(path, SAMPLE_ROWS);
      const db = new DatabaseSync(path);
      db.exec("UPDATE meta SET content_hash = 'recorded'");
      db.close();
      const catalogue = openCatalogue(path);
      expect(catalogue.contentHash).toBe('recorded');
      expect(catalogue.version).toBe(INTERFACE_VERSION);
      catalogue.close();
    });
  });
});

describe('an object', () => {
  it('comes with its detail, identifiers, relations and shared velocity', () => {
    withStore(SAMPLE_ROWS, (catalogue) => {
      const algol = catalogue.object(1)!;
      expect(algol.kind).toEqual({ tag: 'star' });
      expect(algol.state).toEqual({
        tag: 'shipped', detail: { tag: 'star', row: starRow(1, { light: MEASURED_LIGHT }), sharedVelocity: null },
      });
      expect(algol.identifiers.map((i) => [i.namespace.tag, i.value])).toEqual([
        ['bayer', 'β'], ['hd', '19356'], ['iau_name', 'Algol'],
      ]);
      expect(algol.relations.map((r) => [r.relation.kind.tag, r.orbit?.q])).toEqual([
        ['pair', 0.22], ['geometric-neighbour-j2016', undefined],
      ]);
      expect(catalogue.object(2)!.state).toMatchObject({
        detail: { sharedVelocity: { rule: { tag: 'inherit-anchor', from_sid: 1 } } },
      });
      expect(catalogue.object(6)!.state).toEqual({ tag: 'shipped', detail: { tag: 'planet', row: { sid: 6 } } });
    });
  });

  it('carries only what its state has when out of service', () => {
    withStore(SAMPLE_ROWS, (catalogue) => {
      expect(catalogue.object(3)!.state).toEqual({ tag: 'merged', settled_code: 'allocation.merge', successor_sid: 1 });
      expect(catalogue.object(4)!.state).toEqual({ tag: 'parked', settled_code: 'allocation.park' });
      expect(catalogue.object(5)!.state).toEqual({ tag: 'retired', settled_code: 'allocation.retire' });
      expect(catalogue.object(99)).toBeNull();
    });
  });

  it('is found by any designation, two of them by one they share', () => {
    withStore(SAMPLE_ROWS, (catalogue) => {
      const sids = (found: ReturnType<Catalogue['objectsNamed']>) => found.map((o) => o.sid);
      expect(sids(catalogue.objectsNamed('iau_name', 'Algol'))).toEqual([1]);
      expect(sids(catalogue.objectsNamed('hd', '19356'))).toEqual([1, 2]);
      expect(sids(catalogue.objectsNamed('hip', '3'))).toEqual([3]);
      expect(catalogue.objectsNamed('hr', '1')).toEqual([]);
    });
  });

  it('throws when it is shipped with no detail row, never a partial view', () => {
    withStore(SAMPLE_ROWS, (catalogue, path) => {
      const db = new DatabaseSync(path);
      db.exec('DELETE FROM planet');
      db.close();
      expect(() => catalogue.object(6)).toThrow('shipped object 6 has no planet row');
    });
  });
});

describe('crossTableViolations', () => {
  const [first, ...rest] = SAMPLE_ROWS.relations!;

  it('is empty over the sample store', () => {
    expect(() => withStore(SAMPLE_ROWS, () => {})).not.toThrow();
  });

  it.each<[string, Rows]>([
    ['1 × shipped planet with no planet row: 6', { ...SAMPLE_ROWS, planet: [] }],
    ['1 × star row whose object is no shipped star: 4', { ...SAMPLE_ROWS, star: [...SAMPLE_ROWS.star!, starRow(4)] }],
    ['1 × star row whose object is no shipped star: 6', { ...SAMPLE_ROWS, star: [...SAMPLE_ROWS.star!, starRow(6)] }],
    ['1 × orbit on a relation that is no pair: 2', {
      ...SAMPLE_ROWS, pair_orbit: [...SAMPLE_ROWS.pair_orbit!, { ...SAMPLE_ROWS.pair_orbit![0], relation_id: 2 }],
    }],
    ['1 × pair whose parent is itself or no pair: 1', {
      ...SAMPLE_ROWS, relations: [{ ...first, kind: { tag: 'pair', parent_relation_id: 1 } }, ...rest],
    }],
    ['1 × pair whose parent is itself or no pair: 1', {
      ...SAMPLE_ROWS, relations: [{ ...first, kind: { tag: 'pair', parent_relation_id: 2 } }, ...rest],
    }],
    ['1 × relation of an object to itself: 1', { ...SAMPLE_ROWS, relations: [{ ...first, b_sid: 1 }, ...rest] }],
    ['1 × shared velocity blended over a relation that is no pair: 2', {
      ...SAMPLE_ROWS,
      star_shared_velocity: [{
        sid: 2,
        rule: { tag: 'mass-blend', pair_relation_id: 2, systemic_tangential_velocity: null, rv_sol_km_s: null },
      }],
    }],
  ])('names %s', (violation, rows) => {
    expect(() => withStore(rows, () => {})).toThrow(violation);
  });
});

describe('scan', () => {
  it('yields a table in key order, whatever order it was written in, and nests', () => {
    withStore({ ...SAMPLE_ROWS, star: [...SAMPLE_ROWS.star!].reverse() }, (catalogue) => {
      const pairs = [...catalogue.scan('star')].map((s) => s.sid);
      expect(pairs).toEqual([1, 2]);
      const nested: number[] = [];
      for (const { sid } of catalogue.scan('star')) for (const o of catalogue.scan('star')) nested.push(sid * 10 + o.sid);
      expect(nested).toEqual([11, 12, 21, 22]);
    });
  });
});

describe('every lookup an object is assembled from', () => {
  const LOOKUPS: readonly [keyof typeof PUBLISHED_TABLES, readonly string[]][] = [
    ['objects', ['sid']],
    ...KINDS.map((kind): [Kind, string[]] => [kind, ['sid']]),
    ['star_shared_velocity', ['sid']],
    ['identifiers', ['sid']],
    ['identifiers', ['namespace', 'value']],
    ['relations', ['a_sid']],
    ['relations', ['b_sid']],
    ['pair_orbit', ['relation_id']],
  ];

  it.each(LOOKUPS)('reads an index of %s by %j, never the table', (name, by) => {
    withStore(SAMPLE_ROWS, (_, path) => {
      const db = new DatabaseSync(path, { readOnly: true });
      const plan = db.prepare(`EXPLAIN QUERY PLAN ${selectInKeyOrder(PUBLISHED_TABLES[name], by, by)}`).all(...by.map(() => 1));
      db.close();
      expect(plan[0].detail).toMatch(/^SEARCH/);
    });
  });
});

describe('openTables', () => {
  const PART = {
    note: { name: 'note', fields: { key_id: integer, body: text }, primaryKey: ['key_id', 'body'], indexes: [] },
  } as const satisfies Record<string, Table>;

  it('reads any declared tables, a store with no meta among them', () => {
    withFolder((dir) => {
      const path = join(dir, 'part.sqlite');
      const rows: FixtureRows<typeof PART> = { note: [{ key_id: 2, body: 'b' }, { key_id: 1, body: 'a' }] };
      writeTables(path, PART, rows);
      const part = openTables(path, PART);
      expect([...part.scan('note')]).toEqual([{ key_id: 1, body: 'a' }, { key_id: 2, body: 'b' }]);
      expect(part.find('note', { body: 'b' })).toEqual([{ key_id: 2, body: 'b' }]);
      // @ts-expect-error a column the table does not declare
      expect(() => part.find('note', { nobody: 'b' })).toThrow(/no such column/);
      // @ts-expect-error a text column matched by a number
      expect(part.find('note', { body: 1 })).toEqual([]);
      part.close();
    });
  });
});

describe('the canonical dump', () => {
  const hashOf = (rows: Rows) => withStore(rows, (_, path) => fileContentHash(path, PUBLISHED_TABLES));

  it('is typed text, NULL apart from any value, meta left out', () => {
    withStore(SAMPLE_ROWS, (_, path) => {
      const db = new DatabaseSync(path, { readOnly: true });
      const lines = [...dumpLines(db, PUBLISHED_TABLES)];
      db.close();
      expect(lines).toContain('objects\tcanonical_key\tfirst_seen\tkind\tsettled_code\tsid\tstate\tsuccessor_sid');
      expect(lines).toContain('t"hip:14576"\td2026-06-01\tt"star"\t-\ti1\tt"shipped"\t-');
      expect(lines.some((l) => l.startsWith('meta'))).toBe(false);
    });
  });

  it('hashes to what the store records, and to the same whatever order rows went in', () => {
    withStore(SAMPLE_ROWS, (catalogue, path) => {
      expect(fileContentHash(path, PUBLISHED_TABLES)).toBe(catalogue.contentHash);
    });
    const reversed = Object.fromEntries(Object.entries(SAMPLE_ROWS).map(([name, rows]) => [name, [...rows].reverse()])) as Rows;
    expect(hashOf(reversed)).toBe(hashOf(SAMPLE_ROWS));
  });

  it('survives a physical rewrite: another page size, vacuumed, with the indexes dropped', () => {
    withStore(SAMPLE_ROWS, (catalogue, path) => {
      const db = new DatabaseSync(path);
      db.exec('DROP INDEX relations_by_a_sid; PRAGMA page_size = 8192; VACUUM; ANALYZE;');
      expect(contentHash(db, PUBLISHED_TABLES)).toBe(catalogue.contentHash);
      db.close();
    });
  });

  it('moves with one value', () => {
    const moved = { ...SAMPLE_ROWS, star: [starRow(1, { light: { ...MEASURED_LIGHT, absmag: -0.17 } }), SAMPLE_ROWS.star![1]] };
    expect(hashOf(moved)).not.toBe(hashOf(SAMPLE_ROWS));
  });
});

describe('schemaHash', () => {
  const table = (fields: Table['fields']) =>
    schemaHash({ t: { name: 't', fields, primaryKey: ['id'], indexes: [] } });
  const base = table({ id: integer, speed: group({ v: real }), hue: tag('red', 'blue') });

  it('moves with anything a consumer sees, a group\'s name among them', () => {
    expect(table({ id: integer, pace: group({ v: real }), hue: tag('red', 'blue') })).not.toBe(base);
    expect(table({ id: integer, speed: group({ v: real }), hue: nullable(tag('red', 'blue')) })).not.toBe(base);
    expect(table({ id: integer, speed: group({ v: real }), hue: tag('red', 'blue', 'green') })).not.toBe(base);
  });

  it('stays with the order fields and values are declared in', () => {
    expect(table({ hue: tag('blue', 'red'), id: integer, speed: group({ v: real }) })).toBe(base);
  });
});
