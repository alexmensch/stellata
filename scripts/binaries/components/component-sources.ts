// The owned per-star tables Stages 5-6 read a component's type, light and name from, each through the catalogue's declaration. See README.md.

import { HIP_PHOTOMETRY } from '../../catalog/photometry/hip-photometry-source';
import type { PrintedHipValue } from '../../catalog/photometry/hip-photometry-parse-pure';
import { SIMBAD_SPTYPE } from '../../catalog/spectral/simbad-sptype-source';
import type { SimbadSpectralIndex } from '../../catalog/spectral/spectral-resolve';
import { buildWgsnIndex, type WgsnIndex } from '../../catalog/naming/wgsn-index-pure';
import { WGSN_NAMES } from '../../catalog/naming/wgsn-names-tsv';
import { readArtifact } from '../../util/sources/source';

export interface ComponentSources {
  /** `simbad_sptype.tsv`, the catalogue's spectral tier. */
  readonly simbadSpectral: SimbadSpectralIndex;
  /** I/239's printed Johnson V and B−V by HIP. */
  readonly hipV: ReadonlyMap<number, PrintedHipValue>;
  readonly hipBv: ReadonlyMap<number, PrintedHipValue>;
  /** The IAU WGSN's approved names. */
  readonly wgsn: WgsnIndex;
}

export function loadComponentSources(): ComponentSources {
  const hip = HIP_PHOTOMETRY.read();
  return {
    simbadSpectral: SIMBAD_SPTYPE.read().spectral,
    hipV: hip.vmag,
    hipBv: hip.bv,
    wgsn: buildWgsnIndex(readArtifact(WGSN_NAMES), []),
  };
}
