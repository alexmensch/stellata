// A component's AT-HYG row, and its spectral type through its cascade with the spect_via tag. See README.md.

import { resolveSimbadSpectral, type SpectralRefusal } from '../../catalog/spectral/spectral-resolve';
import type { SimbadNamespace } from '../../catalog/simbad/simbad-namespace-ladder-pure';
import { componentKey } from '../component-tokens-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import type { SpectVia } from '../multiples-record-pure';
import { ownValue, type ResolvedComponent } from '../resolve/components-pure';
import type { ComponentSources } from './component-sources';
import type { AthygRow } from '../load/athyg-pure';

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
}

const SIMBAD_OBJECT_VIA: Partial<Record<SimbadNamespace, SpectVia>> = { source_id: 'simbad_source', hip: 'simbad_hip' };

/** Curated, then SIMBAD's per-component type, then the MSC's, then the SIMBAD object bound to its own Gaia source, then its own HIP. */
export function resolveSpect(
  wdsId: string, c: Pick<ResolvedComponent, 'component' | 'gaia' | 'hip'>,
  indices: Pick<IdentifierIndices, 'componentSptypeOverrides' | 'simbadWdsSpectra' | 'msc'>,
  sources: Pick<ComponentSources, 'simbadSpectral'>,
): ResolvedSpect {
  const key = componentKey(wdsId, c.component);
  const curated = indices.componentSptypeOverrides.get(key);
  if (curated) return { spect: curated, spectVia: 'curated' };
  const simbad = indices.simbadWdsSpectra.get(key);
  if (simbad) return { spect: simbad, spectVia: 'simbad' };
  const msc = indices.msc.spectByComp.get(key);
  if (msc) return { spect: msc, spectVia: 'msc' };
  const refusals: SpectralRefusal[] = [];
  const hit = resolveSimbadSpectral(
    sources.simbadSpectral, { sourceId: ownValue(c.gaia), hip: ownValue(c.hip), tyc: null, gl: null }, refusals,
  );
  const via = hit === null ? undefined : SIMBAD_OBJECT_VIA[hit.value.namespace];
  return hit === null || via === undefined ? { spect: '', spectVia: 'none' } : { spect: hit.value.spectDisplay, spectVia: via };
}
