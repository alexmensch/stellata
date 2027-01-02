// Default-valued MultiplesTsvRow factory for catalog-pipeline tests.
// A module rather than a .test.ts export — see README.md#files-in-this-area.

import type { MultiplesTsvRow } from './multiples-row';
import { parseStage6Offset } from './placement/anchor-offset-pure';
import { rowIdentifierStars, type IdentifiedRow } from '../../binaries/identifier-stars/identifier-stars-pure';
import { OWN, gaiaFields, hipFields, type GaiaVia, type IdOrigin, type RoleFields } from '../../binaries/multiples-record-pure';

type IdentifierKeys = 'gaiaSourceId' | 'gaiaOrigin' | 'resolveVia' | 'hip' | 'hipOrigin';

type StandaloneRole = Extract<RoleFields, { orbitRole: 'standalone' }>;
type RoleOverrides =
  | Partial<Exclude<RoleFields, StandaloneRole>>
  | (Pick<StandaloneRole, 'orbitRole'> & Partial<StandaloneRole>);

/** A row's fields, its identifiers given bare; each binds under its `*Origin`, else as the row's own,
 *  a Gaia source under `resolveVia`, else `simbad_xid`. A pair's row is WDS's unless it says otherwise. */
export type MultiplesRowOverrides = Partial<Omit<MultiplesTsvRow, IdentifierKeys | keyof RoleFields | 'stars'>> & {
  gaiaSourceId?: string | null;
  gaiaOrigin?: IdOrigin | null;
  resolveVia?: GaiaVia;
  hip?: number | null;
  hipOrigin?: IdOrigin | null;
} & RoleOverrides;

/** The rows, and for each system naming none an identifier-less primary A. */
function withPrimaries(rows: readonly IdentifiedRow[]): IdentifiedRow[] {
  const headed = new Set(rows.filter((r) => r.orbitRole === 'primary').map((r) => r.systemId));
  const headless = new Set(rows.filter((r) => r.orbitRole === 'secondary' && !headed.has(r.systemId)).map((r) => r.systemId));
  return [...rows, ...[...headless].map((systemId): IdentifiedRow => (
    { systemId, comp: 'A', orbitRole: 'primary', ...gaiaFields(null), ...hipFields(null) }
  ))];
}

function roleFields(over: RoleOverrides): RoleFields {
  return over.orbitRole === 'standalone'
    ? { orbitRole: 'standalone', pairSource: null }
    : { orbitRole: over.orbitRole ?? 'secondary', pairSource: over.pairSource ?? 'wds' };
}

/** Traced alone, so a copy's donor is unseen: `tracedTogether` for rows of one file. `anchorOffset` defaults to what the parse boundary gives the row's own
 *  `comp` / `anchorComp` with blank offset cells. */
export function multiplesRow(overrides: MultiplesRowOverrides = {}): MultiplesTsvRow {
  const { gaiaSourceId, gaiaOrigin, resolveVia, hip, hipOrigin, ...rest } = overrides;
  const comp = overrides.comp ?? 'B';
  const anchorComp = overrides.anchorComp ?? null;
  const row = {
    systemId: 'WDS-1-AB',
    comp,
    hd: null,
    x_pc: 100, y_pc: 0, z_pc: 0,
    absmag: 5.0, ci: 0.6, spect: '',
    regime: 0,
    astrometryVia: 'gaia_5p',
    orbitVia: 'none',
    gaiaSolution: null,
    spectVia: 'none',
    photometryVia: 'printed_hip',
    aVia: 'none',
    qVia: 'none',
    distPc: 100,
    pDays: null,
    tJd: null,
    e: null,
    aAU: null,
    iRad: null,
    omegaRad: null,
    OmegaRad: null,
    q: null,
    sepArcsec: null,
    paDeg: null,
    sepPaEpochJd: null,
    dmag: null,
    anchorComp,
    anchorOffset: parseStage6Offset(comp, anchorComp, null, null),
    magPri: null,
    magSec: null,
    ...rest,
    ...roleFields(overrides),
    ...gaiaFields(gaiaSourceId == null ? null : { value: gaiaSourceId, origin: gaiaOrigin ?? OWN, via: resolveVia ?? 'simbad_xid' }),
    ...hipFields(hip == null ? null : { value: hip, origin: hipOrigin ?? OWN }),
  } satisfies Omit<MultiplesTsvRow, 'stars'>;
  return { ...row, stars: rowIdentifierStars(withPrimaries([row]))(row) };
}

/** The rows as one file's: each identifier bound afresh and followed through the others. */
export function tracedTogether(rows: readonly MultiplesTsvRow[]): MultiplesTsvRow[] {
  const bound = rows.map((row) => multiplesRow({ ...row, resolveVia: row.resolveVia === 'unresolved' ? undefined : row.resolveVia }));
  const starsOf = rowIdentifierStars(withPrimaries(bound));
  return bound.map((row) => ({ ...row, stars: starsOf(row) }));
}
