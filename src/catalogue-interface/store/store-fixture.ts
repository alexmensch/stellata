// A published store written from typed rows, for tests. See README.md.

import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PUBLISHED_TABLES, type PublishedTables } from '../schema/published-tables';
import { INTERFACE_VERSION } from '../schema/version-pure';
import type { Table, Tables } from '../table-model/declare-pure';
import { tablesDdl } from '../table-model/ddl-pure';
import type { NewRow } from '../table-model/row-types';
import { contentHash } from './canonical-dump';
import { crossTableViolations } from './cross-table-rules';
import { insertInto } from './insert-rows';

export type FixtureRows<Ts extends Tables> = { readonly [N in keyof Ts]?: readonly NewRow<Ts[N]>[] };

export function withFolder<T>(use: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'catalogue-store-'));
  try {
    return use(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Creates `tables` and inserts `rows` in one transaction, then runs `finish` before closing. */
export function writeTables<const Ts extends Tables>(
  path: string, tables: Ts, rows: FixtureRows<Ts>, finish: (db: DatabaseSync) => void = () => {},
): void {
  const db = new DatabaseSync(path);
  try {
    for (const statement of tablesDdl(tables)) db.exec(statement);
    db.exec('BEGIN');
    for (const [name, tableRows] of Object.entries(rows)) {
      const insert = insertInto(db, tables[name] as Table<any>);
      for (const row of tableRows as readonly NewRow<Table<any>>[]) insert(row);
    }
    db.exec('COMMIT');
    finish(db);
  } finally {
    db.close();
  }
}

export function writeStore(path: string, rows: FixtureRows<Omit<PublishedTables, 'meta'>>, version = INTERFACE_VERSION): void {
  writeTables(path, PUBLISHED_TABLES, rows, (db) => {
    const violations = crossTableViolations(db);
    if (violations.length > 0) throw new Error(violations.join('\n'));
    insertInto(db, PUBLISHED_TABLES.meta)({
      interface_version: version,
      content_hash: contentHash(db, PUBLISHED_TABLES),
    });
  });
}

type StarRow = NewRow<PublishedTables['star']>;

const DARK_STAR: Omit<StarRow, 'sid'> = {
  record_origin: { tag: 'walked' },
  x_pc: 1, y_pc: -2, z_pc: 0.5,
  tangential_velocity: null,
  radial_velocity: null,
  distance_source: { tag: 'bailer_jones' },
  direction_source: { tag: 'gaia_5p' },
  pm_rescue_source: null,
  light: { tag: 'none' },
  teff_gspphot_k: null, logg_gspphot: null, mh_gspphot: null, azero_gspphot: null,
  teff_gspspec_k: null, logg_gspspec: null, mh_gspspec: null,
  constellation_sol_j2016: 'Per',
  multiplicity: { tag: 'single' },
  variability_type: null,
  variability_period_d: null,
  variability_amplitude_mag: null,
};

export const starRow = (sid: number, over: Partial<StarRow> = {}): StarRow => ({ sid, ...DARK_STAR, ...over });

export const MEASURED_LIGHT: Extract<StarRow['light'], { tag: 'measured' }> = {
  tag: 'measured',
  v_mag: { v_mag_sol: 2.12, v_mag_sol_source: { tag: 'printed_hip' } },
  av_sol_j2016: 0,
  absmag: -0.18,
  absmag_route: { tag: 'v-and-distance' },
  absmag_adjustment: null,
  colour: { ci: -0.05, ci_source: { tag: 'printed_hip_bv' } },
  spectral_class: { tag: 'mk', spectral_letter: { tag: 'B' }, spectral_subclass: 8, luminosity_class: 'V' },
  spectral: { spectral_text: 'B8V', spectral_source: { tag: 'simbad' } },
  temperature: { teff_k: 11400, teff_route: { tag: 'class-table' } },
  radius_route: { tag: 'class-teff', radius: { tag: 'radius_rsun', radius_rsun: 2.9 } },
};

const object = (
  sid: number, canonical_key: string, state: NewRow<PublishedTables['objects']>['state'] = { tag: 'shipped' },
  kind: NewRow<PublishedTables['objects']>['kind'] = { tag: 'star' },
): NewRow<PublishedTables['objects']> => ({ sid, kind, state, canonical_key, first_seen: '2026-06-01' });

const named = (sid: number, namespace: 'hip' | 'hd' | 'iau_name', value: string): NewRow<PublishedTables['identifiers']> =>
  ({ sid, namespace: { tag: namespace }, value, source: { tag: namespace === 'iau_name' ? 'wgsn' : 'iv25' } });

const NO_GEOMETRY = {
  elements: null, semi_major_axis: null, q: null, sep_arcsec: null, pa_deg: null, sep_pa_epoch_jd: null, dmag: null,
} as const;

/** A lit star and its dark companion sharing an HD number, a cloudless planet, and one object in each state out of service. */
export const SAMPLE_ROWS: FixtureRows<Omit<PublishedTables, 'meta'>> = {
  objects: [
    object(1, 'hip:14576'),
    object(2, 'synth:algol-b'),
    object(3, 'hip:3', { tag: 'merged', settled_code: 'allocation.merge', successor_sid: 1 }),
    object(4, 'hip:4', { tag: 'parked', settled_code: 'allocation.park' }),
    object(5, 'hip:5', { tag: 'retired', settled_code: 'allocation.retire' }),
    object(6, 'sol:earth', { tag: 'shipped' }, { tag: 'planet' }),
  ],
  star: [starRow(1, { light: MEASURED_LIGHT }), starRow(2, { record_origin: { tag: 'promoted' } })],
  planet: [{ sid: 6 }],
  star_shared_velocity: [{ sid: 2, rule: { tag: 'inherit-anchor', from_sid: 1 } }],
  identifiers: [
    named(1, 'iau_name', 'Algol'),
    named(1, 'hd', '19356'),
    named(2, 'hd', '19356'),
    named(3, 'hip', '3'),
    {
      sid: 1,
      namespace: {
        tag: 'bayer', bayer_sup: null, component: null,
        designation_constellation: 'Per', designation_constellation_source: { tag: 'iv27a' },
      },
      value: 'β',
      source: { tag: 'iv27a' },
    },
  ],
  relations: [
    { relation_id: 1, kind: { tag: 'pair', parent_relation_id: null }, a_sid: 1, b_sid: 2, source: { tag: 'wds' } },
    { relation_id: 2, kind: { tag: 'geometric-neighbour-j2016' }, a_sid: 2, b_sid: 1, source: { tag: 'geometric' } },
  ],
  pair_orbit: [{ relation_id: 1, ...NO_GEOMETRY, q: 0.22 }],
};
