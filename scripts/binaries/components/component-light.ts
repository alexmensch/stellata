// The brightness, colour and spectral tables, read once the components are bound and kept only for them. See README.md#the-light-tables.

import type { ApsisRow } from '../../../src/catalog-format/record/catalog-pure';
import { GAIA_GSPC } from '../../catalog/photometry/gspc-source';
import type { GspcColour } from '../../catalog/photometry/gspc-parse';
import type { PrintedHipValue } from '../../catalog/photometry/hip-photometry-parse-pure';
import { HIP_PHOTOMETRY } from '../../catalog/photometry/hip-photometry-source';
import { matchedEntries, separatedEntries, type Tycho2Entries } from '../../catalog/photometry/gaia-photometry/star-colour-pure';
import { printedVLookups, type PrintedVLookups } from '../../catalog/photometry/v-magnitude-pure';
import { GAIA_APSIS } from '../../catalog/record/gaia-apsis-source';
import { normaliseGjKey } from '../../catalog/simbad/simbad-namespace-ladder-pure';
import { SIMBAD_SPTYPE } from '../../catalog/spectral/simbad-sptype-source';
import type { SimbadSpectralRow, SpectralSources } from '../../catalog/spectral/spectral-resolve';
import { SPTYPE_OVERRIDES } from '../../catalog/spectral/sptype-overrides-source';
import { componentHip, designationsOf } from '../astrometry/routes-pure';
import { ownGaia, valueOf, componentsOf, type DecomposedPair } from '../resolve/components-pure';
import { OWN } from '../multiples-record-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import type { SimbadWdsXid, TypedWdsObject } from '../load/simbad-pure';
import { SIMBAD_WDS_SPTYPE } from '../load/simbad-wds-sptype-source';
import { sourceRowRef } from '../../util/sources/row-ref-pure';

/** The catalogue resolver's sources, and each Gaia source's ESP-ELS class letter. */
export interface ComponentSpectralSources extends SpectralSources {
  readonly esphs: ReadonlyMap<string, string>;
}

export interface PhotometrySources {
  readonly printedV: PrintedVLookups;
  readonly hipBv: ReadonlyMap<number, PrintedHipValue>;
  readonly gspc: ReadonlyMap<string, GspcColour>;
  readonly matchedTycs: Tycho2Entries['matched'];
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

/** A source no manifest record binds is in no `simbad_sptype.tsv` request; the WDS-keyed pull types the same SIMBAD object. */
export function withWdsTypes(
  bySourceId: ReadonlyMap<string, SimbadSpectralRow>, typed: ReadonlyMap<string, TypedWdsObject>, sources: ReadonlySet<string>,
): Map<string, SimbadSpectralRow> {
  const out = only(bySourceId, sources);
  for (const [sourceId, { simbadOid, spType }] of only(typed, sources)) {
    if (out.get(sourceId)?.spType) continue;
    out.set(sourceId, { spType, spQual: null, otype: null, sourceId, ref: sourceRowRef(SIMBAD_WDS_SPTYPE, simbadOid) });
  }
  return out;
}

/** Each table is read, cut to the components' keys and dropped before the next is read. */
export function loadComponentLight(
  { sources, hips, tycs, gjs }: LightKeys, { values: { directions, gliese }, manifestDesignations, tycToGaia }: Pick<IdentifierIndices, 'values' | 'manifestDesignations' | 'tycToGaia'>, typed: ReadonlyMap<string, TypedWdsObject>,
): ComponentLight {
  const spectral = (): ComponentSpectralSources['simbad'] => {
    const { bySourceId, byHip, byTyc, byGj } = SIMBAD_SPTYPE.read().spectral;
    return { bySourceId: withWdsTypes(bySourceId, typed, sources), byHip: only(byHip, hips), byTyc: only(byTyc, tycs), byGj: only(byGj, gjs) };
  };
  const { vmag, bv } = HIP_PHOTOMETRY.read();
  const owned = new Set([...manifestDesignations.bySource.values(), ...manifestDesignations.byHip.values()].flatMap(({ tyc }) => (tyc === null ? [] : [tyc])));
  return Object.freeze({
    photometry: { printedV: printedVLookups(vmag, directions.tycho2, gliese), hipBv: bv, gspc: only(GAIA_GSPC.read(), sources), matchedTycs: matchedEntries(separatedEntries(directions.tycho2), owned, tycToGaia) },
    spectral: { simbad: spectral(), sptypeOverrides: SPTYPE_OVERRIDES.read(), esphs: esphsLetters(GAIA_APSIS.read(), sources) },
  });
}
