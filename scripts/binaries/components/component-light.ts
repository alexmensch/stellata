// The brightness, colour and spectral tables, read once the components are bound and kept only for them. See README.md#the-light-tables.

import type { ApsisRow } from '../../../src/catalog-format/record/catalog-pure';
import { GAIA_GSPC } from '../../catalog/photometry/gspc-source';
import type { GspcColour } from '../../catalog/photometry/gspc-parse';
import type { PrintedHipValue } from '../../catalog/photometry/hip-photometry-parse-pure';
import { HIP_PHOTOMETRY } from '../../catalog/photometry/hip-photometry-source';
import { printedVLookups, type PrintedVLookups } from '../../catalog/photometry/v-magnitude-pure';
import { GAIA_APSIS } from '../../catalog/record/gaia-apsis-source';
import { normaliseGjKey } from '../../catalog/simbad/simbad-namespace-ladder-pure';
import { SIMBAD_SPTYPE } from '../../catalog/spectral/simbad-sptype-source';
import type { SpectralSources } from '../../catalog/spectral/spectral-resolve';
import { SPTYPE_OVERRIDES } from '../../catalog/spectral/sptype-overrides-source';
import { componentHip, designationsOf } from '../astrometry/routes-pure';
import { ownGaia, valueOf, componentsOf, type DecomposedPair } from '../resolve/components-pure';
import { OWN } from '../multiples-record-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import type { SimbadWdsXid } from '../load/simbad-pure';

/** The catalogue resolver's sources, and each Gaia source's ESP-ELS class letter. */
export interface ComponentSpectralSources extends SpectralSources {
  readonly esphs: ReadonlyMap<string, string>;
}

export interface PhotometrySources {
  readonly printedV: PrintedVLookups;
  readonly hipBv: ReadonlyMap<number, PrintedHipValue>;
  readonly gspc: ReadonlyMap<string, GspcColour>;
}

export interface ComponentLight {
  readonly photometry: PhotometrySources;
  readonly spectral: ComponentSpectralSources;
}

/** The indices from Stage 5 on, once the light tables are read. */
export interface LitIndices extends IdentifierIndices {
  readonly light: ComponentLight;
}

/** Every identifier a component of the build can look a light table up by. */
export interface LightKeys {
  readonly sources: ReadonlySet<string>;
  readonly hips: ReadonlySet<number>;
  readonly tycs: ReadonlySet<string>;
  /** Normalised, as SIMBAD's index keys them. */
  readonly gjs: ReadonlySet<string>;
}

export function lightKeys(pairs: readonly DecomposedPair[], xids: Iterable<SimbadWdsXid>, indices: IdentifierIndices): LightKeys {
  const keys = { sources: new Set<string>(), hips: new Set<number>(), tycs: new Set<string>(), gjs: new Set<string>() };
  const standalone = [...xids].map((x) => ({
    gaia: x.gaiaSourceId === null ? null : ownGaia(x.gaiaSourceId, 'simbad_xid'), hip: x.hip === null ? null : { value: x.hip, origin: OWN },
  }));
  for (const c of [...componentsOf(pairs), ...standalone]) {
    const sourceId = valueOf(c.gaia);
    const hip = componentHip(c, indices);
    const { tyc, gl } = designationsOf(sourceId, hip, indices.manifestDesignations);
    const gj = normaliseGjKey(gl);
    if (sourceId !== null) keys.sources.add(sourceId);
    if (hip !== null) keys.hips.add(hip);
    if (tyc !== null) keys.tycs.add(tyc);
    if (gj !== null) keys.gjs.add(gj);
  }
  return keys;
}

export function only<K, V>(table: ReadonlyMap<K, V>, keys: ReadonlySet<K>): Map<K, V> {
  const out = new Map<K, V>();
  for (const key of keys) {
    const value = table.get(key);
    if (value !== undefined) out.set(key, value);
  }
  return out;
}

function esphsLetters(apsis: ReadonlyMap<string, ApsisRow>, sources: ReadonlySet<string>): ReadonlyMap<string, string> {
  return new Map([...only(apsis, sources)].flatMap(([sourceId, { spectraltypeEsphs }]) => (spectraltypeEsphs === null ? [] : [[sourceId, spectraltypeEsphs]])));
}

/** Each table is read, cut to the components' keys and dropped before the next is read. */
export function loadComponentLight({ sources, hips, tycs, gjs }: LightKeys, { directions, gliese }: IdentifierIndices['values']): ComponentLight {
  const spectral = (): ComponentSpectralSources['simbad'] => {
    const { bySourceId, byHip, byTyc, byGj } = SIMBAD_SPTYPE.read().spectral;
    return { bySourceId: only(bySourceId, sources), byHip: only(byHip, hips), byTyc: only(byTyc, tycs), byGj: only(byGj, gjs) };
  };
  const { vmag, bv } = HIP_PHOTOMETRY.read();
  return Object.freeze({
    photometry: { printedV: printedVLookups(vmag, directions.tycho2, gliese), hipBv: bv, gspc: only(GAIA_GSPC.read(), sources) },
    spectral: { simbad: spectral(), sptypeOverrides: SPTYPE_OVERRIDES.read(), esphs: esphsLetters(GAIA_APSIS.read(), sources) },
  });
}
