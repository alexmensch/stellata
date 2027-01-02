// The tables every kind shares: objects, identifiers and relations. See README.md.

import {
  type Cases, date, group, integer, nullable, real, reference, type Table, tag, text, union,
} from '../table-model/declare-pure';
import { CLOUD_SOURCES, GALAXY_SOURCES } from './detail-tables';
import { KINDS } from './kinds';

export const OBJECTS = {
  name: 'objects',
  fields: {
    sid: integer,
    kind: tag(...KINDS),
    state: union({
      shipped: {},
      parked: { settled_code: text },
      merged: { settled_code: text, successor_sid: reference('objects') },
      retired: { settled_code: text },
    }),
    canonical_key: text,
    first_seen: date,
  },
  primaryKey: ['sid'],
  indexes: [],
} as const satisfies Table;

const constellation = {
  designation_constellation: text,
  designation_constellation_source: tag('wgsn', 'iv27a', 'simbad', 'gcvs', 'anchor'),
} as const;

const NAMESPACES = {
  hip: {},
  hd: {},
  hr: {},
  gl: {},
  gaia_dr3: {},
  tyc: {},
  synth: {},
  iau_name: {},
  eponym: {},
  printed_name: {},
  bayer: { bayer_sup: nullable(integer), component: nullable(text), ...constellation },
  flamsteed: constellation,
  gould: { gould_half: nullable(tag('Cap', 'Cau')), ...constellation },
  gcvs: {},
  wds_component: {},
  alias: {},
  sol: {},
  lg: {},
  cloud: {},
  shell: {},
} as const satisfies Cases;

export type Namespace = keyof typeof NAMESPACES;

export const IDENTIFIERS = {
  name: 'identifiers',
  fields: {
    sid: reference('objects'),
    namespace: union(NAMESPACES),
    value: text,
    source: tag(
      'i239', 'iv25', 'v50', 'cns5', 'v70a', 'iv27a', 'tycho2', 'gaia-dr3', 'gcvs', 'wds', 'wgsn', 'simbad',
      'eponyms', 'name-drops', 'name-overrides', 'sid-registry', 'curated', ...CLOUD_SOURCES, ...GALAXY_SOURCES,
    ),
  },
  primaryKey: ['sid', 'namespace', 'value'],
  indexes: [
    { on: ['namespace', 'value'] },
    { on: ['sid', 'namespace'], uniqueWhere: { column: 'namespace', values: ['bayer', 'flamsteed', 'gould'] } },
  ],
} as const satisfies Table;

/** The catalogues whose rows found a `multiples.tsv` pair. A `pair` only CCDM lists has no row there: README.md#relations. */
export const PAIR_SOURCES = ['wds', 'orb6', 'msc', 'gaia_nss'] as const;

export const RELATIONS = {
  name: 'relations',
  fields: {
    relation_id: integer,
    kind: union({
      pair: { parent_relation_id: nullable(reference('relations')) },
      'geometric-neighbour-j2016': {},
      'component-of': {},
      orbits: {},
    }),
    a_sid: reference('objects'),
    b_sid: reference('objects'),
    source: tag(...PAIR_SOURCES, 'ccdm', 'geometric'),
  },
  primaryKey: ['relation_id'],
  indexes: [{ on: ['a_sid'] }, { on: ['b_sid'] }],
} as const satisfies Table;

export const PAIR_ORBIT = {
  name: 'pair_orbit',
  fields: {
    relation_id: reference('relations'),
    elements: group({
      orbit_source: tag('orb6', 'gaia_nss', 'orb6_spectroscopic', 'msc'),
      p_days: nullable(real),
      t_jd: nullable(real),
      e: nullable(real),
      i_rad: nullable(real),
      omega_rad: nullable(real),
      node_rad: nullable(real),
    }),
    semi_major_axis: group({ a_au: real, a_source: tag('catalog', 'kepler_mass_estimate') }),
    q: nullable(real),
    sep_arcsec: nullable(real),
    pa_deg: nullable(real),
    sep_pa_epoch_jd: nullable(real),
    dmag: nullable(real),
  },
  primaryKey: ['relation_id'],
  indexes: [],
} as const satisfies Table;
