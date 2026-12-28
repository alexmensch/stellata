// A component's AT-HYG row and spectral type, each through its cascade, with the spect_via tag. See README.md.

import { componentKey } from '../component-tokens-pure';
import type { AthygRow } from '../load/athyg-pure';
import type { LitIndices } from './component-light';
import type { IdentifierIndices } from '../load/indices-pure';
import type { SpectVia } from '../multiples-record-pure';
import { heldByAnotherStar, ownValue, type ResolvedComponent, type SourceLetters } from '../resolve/components-pure';
import { designationsOf } from '../astrometry/routes-pure';
import { resolveSpectralInfo } from '../../catalog/spectral/spectral-resolve';
import type { SimbadNamespace } from '../../catalog/simbad/simbad-namespace-ladder-pure';
import { GAIA_APSIS } from '../../catalog/record/gaia-apsis-source';
import { sourceRowRef } from '../../util/sources/row-ref-pure';

/** The position-matched row, then the Gaia source's, then the HIP's. */
export function athygRowFor(c: ResolvedComponent, indices: IdentifierIndices): AthygRow | null {
  if (c.athyg !== null) return c.athyg.value;
  if (c.gaia !== null) {
    const row = indices.srcToAthyg.get(c.gaia.value);
    if (row !== undefined) return row;
  }
  return c.hip === null ? null : indices.hipToAthyg.get(c.hip.value) ?? null;
}

export interface ResolvedSpect {
  /** Empty when `spectVia` is `none`. */
  readonly spect: string;
  readonly spectVia: SpectVia;
  /** The type a mass may be read off: `spect`, but never an ESP-ELS class letter. */
  readonly massType: MassType;
}

export interface MassType {
  /** Empty when `via` is `none`. */
  readonly spect: string;
  readonly via: SpectVia;
}

const NAMESPACE_VIA = {
  source_id: 'simbad_source', hip: 'simbad_hip', gj: 'simbad_gj', tyc: 'simbad_tyc',
} as const satisfies Record<SimbadNamespace, SpectVia>;

/** The tag of each type reached through a source another star of the system holds. */
const SYSTEM_VIA = {
  simbad_source: 'simbad_source_shared', gspspec: 'gspspec_shared', simbad_gj: 'simbad_gj_shared', simbad_tyc: 'simbad_tyc_shared',
} as const satisfies Partial<Record<SpectVia, SpectVia>>;

/** The catalogue's own order over the component's own identifiers, never one copied from a sibling. */
function sharedOrder(c: SpectralComponent, letters: SourceLetters, indices: LitIndices): { spect: string; via: SpectVia } | null {
  const sourceId = ownValue(c.gaia);
  const hip = ownValue(c.hip);
  const { simbad, sptypeOverrides, esphs } = indices.light.spectral;
  const letter = sourceId === null ? undefined : esphs.get(sourceId);
  const res = resolveSpectralInfo({
    sourceId, hip, ...designationsOf(sourceId, hip, indices.manifestDesignations), curated: null,
    apsis: sourceId === null || letter === undefined ? null : { value: { spectraltypeEsphs: letter }, ref: sourceRowRef(GAIA_APSIS, sourceId) },
  }, { simbad, sptypeOverrides });
  if (res.via === 'none') return null;
  const shared = sourceId !== null && heldByAnotherStar(letters, c.wdsId, sourceId, c.component);
  const sharedRecord = shared && indices.manifestDesignations.bySource.has(sourceId);
  const via = res.via === 'curated' ? 'curated_hip' : res.via === 'gspspec' ? 'gspspec' : NAMESPACE_VIA[res.value.namespace];
  const systems = via === 'curated_hip' || via === 'simbad_hip' ? null : SYSTEM_VIA[via];
  const systemsType = systems !== null && (via === 'simbad_source' || via === 'gspspec' ? shared : sharedRecord);
  return { spect: res.value.spectDisplay, via: systemsType ? systems : via };
}

export type SpectralComponent = Pick<ResolvedComponent, 'wdsId' | 'component' | 'gaia' | 'hip'>;

/** README.md#the-spectral-type-cascade. `letters` is each system's sources and the components holding them. */
export function resolveSpect(c: SpectralComponent, athyg: AthygRow | null, letters: SourceLetters, indices: LitIndices): ResolvedSpect {
  const key = componentKey(c.wdsId, c.component);
  const full = (spect: string, spectVia: SpectVia): ResolvedSpect => ({ spect, spectVia, massType: { spect, via: spectVia } });
  const curated = indices.componentSptypeOverrides.get(key);
  if (curated) return full(curated, 'curated');
  const simbad = indices.simbadWdsSpectra.get(key);
  if (simbad) return full(simbad, 'simbad');
  const msc = indices.msc.spectByComp.get(key);
  if (msc) return full(msc, 'msc');
  const found = sharedOrder(c, letters, indices);
  const inherited = athyg?.spect ?? '';
  const inheritedVia = inherited === '' ? 'none' : 'athyg';
  if (found === null) return full(inherited, inheritedVia);
  const letterOnly = found.via === 'gspspec' || found.via === 'gspspec_shared';
  return letterOnly ? { ...full(found.spect, found.via), massType: { spect: inherited, via: inheritedVia } } : full(found.spect, found.via);
}
