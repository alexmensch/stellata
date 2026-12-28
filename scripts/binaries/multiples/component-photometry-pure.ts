// A component's absolute V and B−V through the catalogue's two photometry cascades, and whose light it is. See README.md#photometry.

import { absoluteMagnitude } from '../../../src/astro-core/perceptual-magnitude';
import type { CalibratedGaiaRow } from '../../catalog/distance/gaia-calibration/calibrated-row-pure';
import { resolveColourIndex } from '../../catalog/photometry/colour-index-pure';
import { printedV, resolveVMagnitude } from '../../catalog/photometry/v-magnitude-pure';
import { componentHip, designationsOf, type RoutedIdentifiers } from '../astrometry/routes-pure';
import type { AthygRow } from '../load/athyg-pure';
import type { ComponentLight, LitIndices } from '../components/component-light';
import type { IdentifierIndices } from '../load/indices-pure';
import type { PhotometryVia } from '../multiples-record-pure';
import { valueOf } from '../resolve/components-pure';

/** What the cascades are keyed on: a Gaia row, and the three printed catalogues' keys. */
export interface PhotometryKeys {
  readonly gaia: CalibratedGaiaRow | null;
  readonly hip: number | null;
  readonly tyc: string | null;
  readonly gl: string | null;
}

/** One component as photometry reads it. */
export interface PhotometricSide {
  readonly keys: PhotometryKeys;
  readonly athyg: AthygRow | null;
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

/** The shared orders, then the binaries-only AT-HYG row: README.md#photometry */
function lightOf({ keys, athyg }: PhotometricSide, { photometry }: ComponentLight): Light | null {
  const { gaia, hip, tyc, gl } = keys;
  const listed = <T>(key: T | null): T[] => (key === null ? [] : [key]);
  const v = resolveVMagnitude({
    photometry: gaia, printed: printedV({ printed_hip: listed(hip), tycho2: listed(tyc), gliese: listed(gl) }, photometry.printedV), curatedV: null,
  });
  if (v.via === 'curated') throw new Error('component photometry: the curated tier answered without being offered');
  if (v.via === 'none') return athyg === null || athyg.vMag === null ? null : { vMag: athyg.vMag, ci: athyg.ci, via: 'athyg' };
  const ci = resolveColourIndex({
    photometry: gaia, gspc: gaia === null ? null : photometry.gspc.get(gaia.ref.row) ?? null,
    printedHipBv: hip === null ? null : photometry.hipBv.get(hip) ?? null, apsisTeff: null, spectralCi: null,
  });
  return { vMag: v.value.vMag, ci: ci.via === 'none' ? athyg?.ci ?? null : ci.value, via: v.via };
}

/** `side` without what names its pair primary too. A shared Gaia source of a primary with no manifest record stays: neither
 *  side is catalogued, so promotion divides its light (/scripts/catalog/companions/post-passes/README.md#blend-split). */
function ownPart(side: PhotometricSide, primary: PhotometricSide, indices: IdentifierIndices): PhotometricSide {
  const { keys } = side;
  const other = primary.keys;
  const unshared = <T>(mine: T | null, theirs: T | null): T | null => (mine === theirs ? null : mine);
  const { bySource, bySourcelessHip } = indices.manifestHds;
  const catalogued = (keys.gaia !== null && bySource.has(keys.gaia.ref.row)) || (other.hip !== null && bySourcelessHip.has(other.hip));
  return {
    keys: {
      gaia: catalogued ? unshared(keys.gaia, other.gaia) : keys.gaia,
      hip: unshared(keys.hip, other.hip), tyc: unshared(keys.tyc, other.tyc), gl: unshared(keys.gl, other.gl),
    },
    athyg: unshared(side.athyg, primary.athyg),
  };
}

/** `primary` is null on the pair primary's own row. */
export function componentPhotometry(
  side: PhotometricSide, primary: PhotometricSide | null, distPc: number | null, indices: LitIndices,
): ComponentPhotometry {
  if (distPc === null) return NO_PHOTOMETRY;
  const lit = ({ vMag, ci }: Light, photometryVia: PhotometryVia): ComponentPhotometry =>
    ({ absmag: absoluteMagnitude(vMag, distPc), ci, photometryVia });
  const own = lightOf(primary === null ? side : ownPart(side, primary, indices), indices.light);
  if (own !== null) return lit(own, own.via);
  const shared = primary === null ? null : lightOf(side, indices.light);
  return shared === null ? NO_PHOTOMETRY : lit(shared, 'system_inherited');
}
