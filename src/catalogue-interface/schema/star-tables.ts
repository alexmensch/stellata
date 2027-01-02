// The star detail table and the velocities stars share. See README.md#star.

import {
  type Fields, group, nullable, oneOf, real, reference, type Table, tag, text, union,
} from '../table-model/declare-pure';

const tangentialVelocity = {
  vt_sol_j2016_x_pc_yr: real,
  vt_sol_j2016_y_pc_yr: real,
  vt_sol_j2016_z_pc_yr: real,
} as const satisfies Fields;

const spectralClass = union({
  mk: {
    spectral_letter: tag('O', 'B', 'A', 'F', 'G', 'K', 'M'),
    spectral_subclass: nullable(real),
    luminosity_class: nullable(text),
  },
  carbon: { spectral_subclass: nullable(real) },
  'wolf-rayet': { spectral_subclass: nullable(real) },
  'white-dwarf': { wd_temperature_index: nullable(real) },
});

const radius = oneOf({ radius_rsun: real, radius_clamp: tag('floor', 'ceiling') });

const measuredLight = {
  v_mag: group({
    v_mag_sol: real,
    v_mag_sol_source: tag('gaia_riello', 'printed_hip', 'tycho2', 'gliese', 'gcvs_max', 'gcvs_middle', 'published', 'curated'),
  }),
  av_sol_j2016: real,
  absmag: real,
  absmag_route: tag('v-and-distance', 'curated', 'own', 'dmag-imputed', 'wds-mag', 'spectral'),
  absmag_adjustment: nullable(tag('blend-split', 'anchor-dimmed', 'anchor-re-split')),
  colour: group({
    ci: real,
    ci_source: tag('gaia_relation', 'printed_hip_bv', 'gspc', 'spectral_derived'),
  }),
  spectral_class: nullable(spectralClass),
  spectral: group({ spectral_text: text, spectral_source: tag('curated', 'simbad', 'gspspec') }),
  temperature: group({
    teff_k: real,
    teff_route: tag('apsis-gspphot', 'apsis-gspspec', 'published', 'class-table', 'white-dwarf-sion', 'wolf-rayet-ramp'),
  }),
  radius_route: union({
    'apsis-teff': { radius },
    'published-teff': { radius },
    'class-teff': { radius: nullable(radius) },
    'white-dwarf': { radius_rsun: real },
    'non-finite-luminosity': {},
  }),
} as const satisfies Fields;

export const STAR = {
  name: 'star',
  fields: {
    sid: reference('objects'),
    record_origin: tag('walked', 'promoted'),
    x_pc: real,
    y_pc: real,
    z_pc: real,
    tangential_velocity: group({
      ...tangentialVelocity,
      velocity_source: tag('gaia_pm', 'hip2_pm', 'tycho2_pm', 'cns5_pm', 'gliese_pm', 'simbad_pm'),
    }),
    radial_velocity: group({ rv_sol_km_s: real, rv_source: tag('gaia_dr3', 'simbad') }),
    distance_source: nullable(tag(
      'bailer_jones', 'published', 'lmc_kinematic', 'gaia_dr3_inversion', 'hip2_parallax', 'cns5_plx', 'gliese_plx',
      'simbad_plx', 'pair_member_parallax', 'gliese_photometric_plx', 'curated',
    )),
    direction_source: tag(
      'gaia_5p', 'gaia_2p', 'gaia_nss_systemic', 'hip2_saturated', 'hip2_pm_discrepant', 'tycho2', 'cns5',
      'simbad', 'curated',
    ),
    pm_rescue_source: nullable(tag('tycho2', 'cns5', 'gliese', 'simbad')),
    light: union({ measured: measuredLight, none: {} }),
    teff_gspphot_k: nullable(real),
    logg_gspphot: nullable(real),
    mh_gspphot: nullable(real),
    azero_gspphot: nullable(real),
    teff_gspspec_k: nullable(real),
    logg_gspspec: nullable(real),
    mh_gspspec: nullable(real),
    constellation_sol_j2016: nullable(text),
    multiplicity: tag('single', 'resolved', 'unresolved'),
    variability_type: nullable(tag(
      'pulsating', 'eclipsing', 'other', 'mira', 'semiregular', 'cepheid', 'rr-lyrae', 'dsct', 'ellipsoidal',
    )),
    variability_period_d: nullable(real),
    variability_amplitude_mag: nullable(real),
  },
  primaryKey: ['sid'],
  indexes: [],
} as const satisfies Table;

const systemicVelocity = {
  systemic_tangential_velocity: group(tangentialVelocity),
  rv_sol_km_s: nullable(real),
} as const satisfies Fields;

export const STAR_SHARED_VELOCITY = {
  name: 'star_shared_velocity',
  fields: {
    sid: reference('star'),
    rule: union({
      'inherit-anchor': { from_sid: reference('star') },
      'mass-blend': { pair_relation_id: reference('relations'), ...systemicVelocity },
      'root-anchor': { from_sid: reference('star'), ...systemicVelocity },
    }),
  },
  primaryKey: ['sid'],
  indexes: [],
} as const satisfies Table;
