// One detail table per kind, named after it. See README.md#detail-tables--one-per-kind.

import {
  type Fields, group, nullable, real, reference, type ScalarColumn, type Table, tag, text, union,
} from '../table-model/declare-pure';
import type { Kind } from './kinds';
import { STAR } from './star-tables';

const box = {
  center_x_pc: real,
  center_y_pc: real,
  center_z_pc: real,
  axis_a_pc: real,
  axis_b_pc: real,
  axis_c_pc: real,
  quat_x: real,
  quat_y: real,
  quat_z: real,
  quat_w: real,
} as const satisfies Fields;

export const CLOUD_SOURCES = ['Z2021T1', 'Z2020'] as const;
export const GALAXY_SOURCES = ['LVDB', 'OVERRIDE'] as const;

const CLOUD = {
  name: 'cloud',
  fields: {
    sid: reference('objects'),
    ...box,
    source: tag(...CLOUD_SOURCES),
    cloud_class: tag('dark', 'sf', 'hii'),
    mass_msun: nullable(real),
    mass_leike_msun: nullable(real),
    ak_peak: nullable(real),
    n0_cal: real,
    u_env: real,
    r_flat: real,
    p: real,
  },
  primaryKey: ['sid'],
  indexes: [],
  notBoth: [],
} as const satisfies Table;

const SERSIC = ['reff_a_pc', 'reff_b_pc', 'reff_c_pc', 'n', 'bn', 'pn', 'u_max', 'density0'] as const;

const sersic = <P extends string>(prefix: P) =>
  Object.fromEntries(SERSIC.map((name) => [`${prefix}_${name}`, real])) as {
    readonly [K in (typeof SERSIC)[number] as `${P}_${K}`]: ScalarColumn<'real', false>;
  };

const GALAXY = {
  name: 'galaxy',
  fields: {
    sid: reference('objects'),
    morphology: text,
    shape: tag('disc', 'ellipsoid'),
    ...box,
    source: tag(...GALAXY_SOURCES),
    v_mag_sol: real,
    colour: nullable(text),
    emission_family: union({
      sersic: sersic('emission'),
      disc: {
        emission_rd_pc: real,
        emission_zd_pc: real,
        emission_r_env_pc: real,
        emission_z_env_pc: real,
        emission_density0: real,
        bulge: group(sersic('bulge')),
      },
    }),
  },
  primaryKey: ['sid'],
  indexes: [],
  notBoth: [],
} as const satisfies Table;

const sidOnly = <N extends string>(name: N) =>
  ({ name, fields: { sid: reference('objects') }, primaryKey: ['sid'], indexes: [], notBoth: [] }) as const satisfies Table;

export const DETAIL_TABLES = {
  star: STAR,
  cloud: CLOUD,
  galaxy: GALAXY,
  planet: sidOnly('planet'),
  shell: sidOnly('shell'),
  probe: sidOnly('probe'),
} as const satisfies { readonly [K in Kind]: Table & { readonly name: K } };
