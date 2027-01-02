// What promotion reads back off a record already built: its distance from Sol, its class and its radius at a new absmag.

import { physicalRadius, publishedTeffRadius, type RadiusResolution } from '../../../../src/catalog-format/spectral/physical-radius';
import { classifyFromSimbad, type SpectralInfo } from '../../../../src/catalog-format/spectral/spectral-classify';
import { decodeSpectralBytes, encodeSpectralBytes } from '../../../../src/catalog-format/spectral/spectral-record-bytes';
import type { NamedStar } from '../../parse/stars-parse';

export function starDistPc(s: { x: number; y: number; z: number }): number {
  return Math.hypot(s.x, s.y, s.z);
}

// Not `star.spectral`: see README.md#reading-a-records-class-back.
export function recordSpectralInfo(star: NamedStar): SpectralInfo {
  return (star.spectDisplay ? classifyFromSimbad(star.spectDisplay) : null)
    ?? decodeSpectralBytes(encodeSpectralBytes(star.spectral));
}

export function heldRadius(star: Pick<NamedStar, 'absmag' | 'publishedTeffK'>, spectral: SpectralInfo): RadiusResolution {
  return star.publishedTeffK === null ? physicalRadius(star.absmag, spectral) : publishedTeffRadius(star.absmag, star.publishedTeffK);
}
