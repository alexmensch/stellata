// A component's absolute V and B−V through the catalogue's two photometry cascades, and whose light it is. See README.md#photometry.

import { absoluteMagnitude } from '../../../src/astro-core/perceptual-magnitude';
import type { CalibratedGaiaRow } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import { resolveColourIndex } from '../../catalog/photometry/colour-index-pure';
import { tycho2ColourOf } from '../../catalog/photometry/gaia-photometry/star-colour-pure';
import { clearerCatalogue, printedV, resolveVMagnitude, type VMagnitudeSources } from '../../catalog/photometry/v-magnitude-pure';
import { componentHip, designationsOf, type RoutedIdentifiers } from '../astrometry/routes-pure';
import type { LitIndices } from '../components/component-light';
import type { IdentifierIndices } from '../load/indices-pure';
import type { PhotometryVia } from '../multiples-record-pure';
import { isApartFrom, type IdentifierStars } from '../identifier-stars/identifier-stars-pure';
import { valueOf } from '../resolve/components-pure';

/** What the cascades are keyed on: a Gaia row, and the three printed catalogues' keys. */
export interface PhotometryKeys {
  readonly gaia: CalibratedGaiaRow | null;
  readonly hip: number | null;
  readonly tyc: string | null;
  readonly gl: string | null;
}

export interface ComponentPhotometry {
  readonly absmag: number | null;
  /** Null where no tier colours the component. */
  readonly ci: number | null;
  readonly photometryVia: PhotometryVia;
}

const NO_PHOTOMETRY: ComponentPhotometry = { absmag: null, ci: null, photometryVia: 'none' };

export function photometryKeys(c: RoutedIdentifiers, indices: IdentifierIndices): PhotometryKeys {
  const sourceId = valueOf(c.gaia);
  const hip = componentHip(c, indices);
  return { gaia: sourceId === null ? null : indices.srcToAstrometry.get(sourceId) ?? null, hip, ...designationsOf(sourceId, hip, indices.manifestDesignations) };
}

interface Light {
  readonly vMag: number;
  readonly ci: number | null;
  readonly via: Exclude<PhotometryVia, 'system_inherited' | 'none'>;
}

/** README.md#photometry */
function lightOf({ gaia, hip, tyc, gl }: PhotometryKeys, { light: { photometry }, values, matchedTycs, dustDimmed: { bySource, bySourcelessHip } }: LitIndices): Light | null {
  const listed = <T>(key: T | null): T[] => (key === null ? [] : [key]);
  const tycho2Colour = tycho2ColourOf({ sourceId: gaia?.ref.row ?? null, tyc }, { tycho2: values.directions.tycho2, matched: matchedTycs });
  const dustDimmed = (gaia === null ? null : bySource.get(gaia.ref.row)) ?? (hip === null ? null : bySourcelessHip.get(hip)) ?? null;
  const sources: VMagnitudeSources = {
    photometry: gaia, tycho2Colour, printed: printedV({ printed_hip: listed(hip), tycho2: listed(tyc), gliese: listed(gl) }, photometry.printedV), curatedV: null, dustDimmed,
  };
  const v = resolveVMagnitude(sources);
  if (v.via === 'curated') throw new Error('component photometry: the curated tier answered without being offered');
  if (v.via === 'none') return null;
  const ci = resolveColourIndex({
    photometry: gaia, tycho2Colour, gspc: gaia === null ? null : photometry.gspc.get(gaia.ref.row) ?? null,
    printedHipBv: hip === null ? null : photometry.hipBv.get(hip) ?? null, apsisTeff: null, publishedTeff: null, spectralCi: null, clearer: clearerCatalogue(sources),
  });
  return { vMag: v.value.vMag, ci: ci.via === 'none' ? null : ci.value.bMinusV, via: v.via };
}

/** A pair's end as its light is keyed: what it is bound to, and whose star each identifier names. */
export interface IdentifiedSide {
  readonly c: RoutedIdentifiers;
  readonly stars: IdentifierStars;
}

/** The keys of a secondary's own light: none that reaches an entry its pair shares. A shared Gaia source no manifest record holds
 *  stays: neither side is catalogued, so promotion divides its light (/scripts/catalog/companions/post-passes/README.md#blend-split). */
export function ownPhotometryKeys(side: IdentifiedSide, primary: IdentifiedSide, indices: IdentifierIndices): PhotometryKeys {
  const { bySource, bySourcelessHip } = indices.manifestHds;
  const keys = photometryKeys(side.c, indices);
  const others = photometryKeys(primary.c, indices);
  const catalogued = (keys.gaia !== null && bySource.has(keys.gaia.ref.row)) || (others.hip !== null && bySourcelessHip.has(others.hip));
  // A designation looked up, not bound, has no origin to read.
  const unshared = <T>(mine: T | null, theirs: T | null): T | null => (mine === theirs ? null : mine);
  const ownSource = isApartFrom(side.stars.gaia, primary.stars.gaia) ? valueOf(side.c.gaia) : null;
  const hip = side.c.hip !== null
    ? (isApartFrom(side.stars.hip, primary.stars.hip) ? keys.hip : null)
    : (ownSource === null ? null : unshared(keys.hip, others.hip));
  const { tyc, gl } = designationsOf(ownSource, hip, indices.manifestDesignations);
  return {
    gaia: catalogued && ownSource === null ? null : keys.gaia,
    hip, tyc: unshared(tyc, others.tyc), gl: unshared(gl, others.gl),
  };
}

/** `own` narrows a pair secondary's keys to its own light; null on the pair primary's row, whose light is all its keys reach. */
export function componentPhotometry(
  keys: PhotometryKeys, own: PhotometryKeys | null, distPc: number | null, indices: LitIndices,
): ComponentPhotometry {
  if (distPc === null) return NO_PHOTOMETRY;
  const lit = ({ vMag, ci }: Light, photometryVia: PhotometryVia): ComponentPhotometry =>
    ({ absmag: absoluteMagnitude(vMag, distPc), ci, photometryVia });
  const light = lightOf(own ?? keys, indices);
  if (light !== null) return lit(light, light.via);
  const shared = own === null ? null : lightOf(keys, indices);
  return shared === null ? NO_PHOTOMETRY : lit(shared, 'system_inherited');
}
