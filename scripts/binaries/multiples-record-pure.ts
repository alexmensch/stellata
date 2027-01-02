// The multiples.tsv record and its closed value sets, apart from the file's codec. See README.md#files-in-this-area.

import type { PAIR_SOURCES } from '../../src/catalogue-interface/declarations';
import { isComponentToken } from './component-tokens-pure';

export const RESOLVE_VIA = [
  'orb6_hip', 'manifest_hip', 'simbad_xid', 'ccdm_hip', 'position_pm', 'position_nopm', 'position_reassigned', 'unresolved',
] as const;
export const ASTROMETRY_VIA = [
  'gaia_nss_systemic', 'hip2_long_baseline', 'gaia_5p', 'gaia_2p', 'tycho2', 'cns5', 'simbad', 'unresolved',
  'system_inherited',
] as const;
export const ORBIT_VIA = ['orb6', 'gaia_nss', 'orb6_spectroscopic', 'msc', 'none'] as const;
/** The spectral-type source (components/README.md#the-spectral-type-cascade). A
 *  `_shared` type was found through a Gaia source another star of the system
 *  holds too, so it is the system's; an ESP-ELS one is a class letter alone. */
export const SPECT_VIA = [
  'curated', 'simbad', 'msc', 'curated_hip', 'simbad_source', 'simbad_source_shared', 'simbad_hip',
  'simbad_gj', 'simbad_gj_shared', 'simbad_tyc', 'simbad_tyc_shared', 'gspspec', 'gspspec_shared', 'none',
] as const;
/** Whose light the type was read off: a `system` type repeats the blend's on
 *  every component. */
export const SPECT_VIA_DESCRIBES = {
  curated: 'component', simbad: 'component', msc: 'component', curated_hip: 'component',
  simbad_source: 'component', simbad_hip: 'component', simbad_gj: 'component', simbad_tyc: 'component', gspspec: 'component',
  simbad_source_shared: 'system', simbad_gj_shared: 'system', simbad_tyc_shared: 'system', gspspec_shared: 'system',
  none: null,
} as const satisfies Record<(typeof SPECT_VIA)[number], 'component' | 'system' | null>;
/** The V source: the shared order's tiers, or the pair primary's light (multiples/README.md#photometry). */
export const PHOTOMETRY_VIA = ['gaia_riello', 'printed_hip', 'tycho2', 'gliese', 'gcvs_max', 'published', 'system_inherited', 'none'] as const;
/** Whether the row's magnitude is the component's own, not its system's and not absent. */
export const PHOTOMETRY_VIA_IS_OWN = {
  gaia_riello: true, printed_hip: true, tycho2: true, gliese: true, gcvs_max: true, published: true, system_inherited: false, none: false,
} as const satisfies Record<(typeof PHOTOMETRY_VIA)[number], boolean>;
export const A_VIA = ['catalog', 'kepler_mass_estimate', 'none'] as const;
/** Where q came from, in the order it is looked for: masses/README.md#the-mass-ratio */
export const Q_VIA = [
  'published', 'msc_velocities', 'msc_masses', 'spectral_types', 'magnitudes', 'default', 'none',
] as const;
export const ORBIT_ROLES = ['primary', 'secondary', 'standalone'] as const;

export type ResolveVia = (typeof RESOLVE_VIA)[number];
/** The tier of a bound Gaia source: every tag but `unresolved`. */
export type GaiaVia = Exclude<ResolveVia, 'unresolved'>;
export type AstrometryVia = (typeof ASTROMETRY_VIA)[number];

export type OrbitVia = (typeof ORBIT_VIA)[number];

/** The Gaia DR3 `nss_solution_type`s an orbit can be read from. */
export const GAIA_SOLUTIONS = [
  'Orbital', 'OrbitalAlternative', 'OrbitalAlternativeValidated', 'OrbitalTargetedSearch', 'OrbitalTargetedSearchValidated',
  'AstroSpectroSB1', 'EclipsingBinary', 'EclipsingSpectro', 'SB1', 'SB1C', 'SB2', 'SB2C',
] as const;
export type GaiaSolution = (typeof GAIA_SOLUTIONS)[number];

/** `hasElements`: the route selected orbital elements. `regime`: the legacy
 *  column's 2 (a measured orbit) / 3 (spectroscopic or compiled) / 0 (none).
 *  `estimatedElements`: Stage 6 fills the ⅓ default q, a circular ω and a Kepler a; a
 *  visual orbit gets only a Kepler a in place of an overweight one:
 *  multiples/README.md#what-each-column-carries
 *  `fitsResolvedPositions`: the elements were fitted to the two stars seen apart. */
export const ORBIT_VIA_PROPERTIES = {
  orb6: { hasElements: true, regime: 2, estimatedElements: false, fitsResolvedPositions: true },
  gaia_nss: { hasElements: true, regime: 2, estimatedElements: true, fitsResolvedPositions: false },
  orb6_spectroscopic: { hasElements: true, regime: 3, estimatedElements: true, fitsResolvedPositions: false },
  msc: { hasElements: true, regime: 3, estimatedElements: true, fitsResolvedPositions: false },
  none: { hasElements: false, regime: 0, estimatedElements: false, fitsResolvedPositions: false },
} as const satisfies Record<OrbitVia, {
  hasElements: boolean; regime: 0 | 2 | 3; estimatedElements: boolean; fitsResolvedPositions: boolean;
}>;

/** The routes that carry elements. */
export type OrbitViaOnFile = {
  [K in OrbitVia]: (typeof ORBIT_VIA_PROPERTIES)[K]['hasElements'] extends true ? K : never;
}[OrbitVia];
export const ORBIT_VIA_ON_FILE: readonly OrbitViaOnFile[] = ORBIT_VIA.filter(
  (v): v is OrbitViaOnFile => ORBIT_VIA_PROPERTIES[v].hasElements,
);
/** How a component came by an identifier another component holds: `blend`, a
 *  ρ = 0 pair's secondary from its primary; `letter`, a bare letter from its
 *  sub-letter (A ← Aa); `parent`, a sub-letter from its parent (Aa ← A);
 *  `partner`, a pair's secondary from its primary at a measured or unmeasured ρ. */
export const INHERITANCE_KINDS = ['blend', 'letter', 'parent', 'partner'] as const;
export type InheritanceKind = (typeof INHERITANCE_KINDS)[number];

/** Where one bound identifier came from: earned by the component itself, or
 *  copied from the component `from` (a WDS token of the same system). */
export type IdOrigin =
  | { readonly kind: 'own' }
  | { readonly kind: 'inherited'; readonly from: string; readonly how: InheritanceKind };

export const OWN: IdOrigin = Object.freeze({ kind: 'own' });

export function inheritedFrom(from: string, how: InheritanceKind): IdOrigin {
  return Object.freeze({ kind: 'inherited', from, how });
}

/** `own`, or `<how>:<from>` (`blend:A`, `letter:Aa`). */
export function formatIdOrigin(origin: IdOrigin): string {
  return origin.kind === 'own' ? 'own' : `${origin.how}:${origin.from}`;
}

export function parseIdOrigin(cell: string): IdOrigin | null {
  if (cell === 'own') return OWN;
  const colon = cell.indexOf(':');
  const how = cell.slice(0, colon);
  const from = cell.slice(colon + 1);
  if (colon < 0 || !isComponentToken(from) || !(INHERITANCE_KINDS as readonly string[]).includes(how)) return null;
  return inheritedFrom(from, how as InheritanceKind);
}

export type SpectVia = (typeof SPECT_VIA)[number];
export type QVia = (typeof Q_VIA)[number];
export type PhotometryVia = (typeof PHOTOMETRY_VIA)[number];
export type OrbitRole = (typeof ORBIT_ROLES)[number];

/** The catalogue that first listed a pair: multiples/README.md#what-each-column-carries. */
export type PairSource = (typeof PAIR_SOURCES)[number];

/** An identifier and where the component came by it, or neither. */
export interface IdentifierWithOrigin<T> {
  readonly value: T;
  readonly origin: IdOrigin;
}

/** A DR3 source_id is kept as a string: it exceeds Number.MAX_SAFE_INTEGER. */
export type GaiaFields =
  | { gaiaSourceId: null; gaiaOrigin: null; resolveVia: 'unresolved' }
  | { gaiaSourceId: string; gaiaOrigin: IdOrigin; resolveVia: GaiaVia };
export type HipFields = { hip: null; hipOrigin: null } | { hip: number; hipOrigin: IdOrigin };

export function gaiaFields(id: (IdentifierWithOrigin<string> & { readonly via: GaiaVia }) | null): GaiaFields {
  return id === null
    ? { gaiaSourceId: null, gaiaOrigin: null, resolveVia: 'unresolved' }
    : { gaiaSourceId: id.value, gaiaOrigin: id.origin, resolveVia: id.via };
}

export function hipFields(id: IdentifierWithOrigin<number> | null): HipFields {
  return id === null ? { hip: null, hipOrigin: null } : { hip: id.value, hipOrigin: id.origin };
}

/** A pair's row names the catalogue that first listed the pair; a standalone row is of no pair. */
export type RoleFields =
  | { orbitRole: Exclude<OrbitRole, 'standalone'>; pairSource: PairSource }
  | { orbitRole: 'standalone'; pairSource: null };

/** Every field but the role, the identifiers and their origins. */
export interface MultiplesRecordFields {
  systemId: string;
  comp: string;
  hd: number | null;
  x_pc: number | null;
  y_pc: number | null;
  z_pc: number | null;
  absmag: number | null;
  ci: number | null;
  spect: string;
  regime: number;
  astrometryVia: AstrometryVia;
  orbitVia: OrbitVia;
  /** Which Gaia solution a `gaia_nss` orbit is; null on every other route. */
  gaiaSolution: GaiaSolution | null;
  spectVia: SpectVia;
  photometryVia: PhotometryVia;
  aVia: (typeof A_VIA)[number];
  qVia: QVia;
  pDays: number | null;
  tJd: number | null;
  e: number | null;
  aAU: number | null;
  iRad: number | null;
  omegaRad: number | null;
  OmegaRad: number | null;
  q: number | null;
  distPc: number | null;
  sepArcsec: number | null;
  paDeg: number | null;
  sepPaEpochJd: number | null;
  dmag: number | null;
  anchorSepArcsec: number | null;
  anchorPaDeg: number | null;
  anchorComp: string | null;
  magPri: number | null;
  magSec: number | null;
}

export type MultiplesRecord = MultiplesRecordFields & RoleFields & GaiaFields & HipFields;
