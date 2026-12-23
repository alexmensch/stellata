// V/70A's B1950 astrometry carried to an epoch on the J2000 equator. See /data/gliese/README.md#the-astrometry-and-cross-name-columns.

import {
  alongBasis, dot, equatorialTangentBasis, polarToTangent, skyPositionAtEpoch, type SkyPosition,
} from '../../src/astro-core/equatorial-basis';
import {
  besselianEpochToJd, julianYearOfJd, precessionRotationFromJ2000, unprecessDirection, unprecessRaDec,
} from '../../src/astro-core/precession';
import type { GlieseRow, V70aAstrometry } from './gliese-parse-pure';
import { J2000_JYEAR } from '../../src/astro-core/astronomy-constants';

const B1950_JD = besselianEpochToJd(1950);
const B1950_JULIAN_YEAR = julianYearOfJd(B1950_JD);
const B1950_TO_J2000 = precessionRotationFromJ2000(B1950_JD);

function b1950ProperMotion(a: V70aAstrometry): { pmRaMasyr: number; pmDecMasyr: number } {
  const { eastArcsec, northArcsec } = polarToTangent(a.pmArcsecYr, a.pmPaDeg);
  return { pmRaMasyr: eastArcsec * 1000, pmDecMasyr: northArcsec * 1000 };
}

function carriedB1950(a: V70aAstrometry, epoch: number): SkyPosition {
  return skyPositionAtEpoch({ raDeg: a.raB1950Deg, decDeg: a.decB1950Deg }, b1950ProperMotion(a), B1950_JULIAN_YEAR, epoch);
}

/** Carried in the B1950 frame by its own motion, then precessed to J2000. */
export function v70aPositionAt(a: V70aAstrometry, epoch: number): SkyPosition {
  return unprecessRaDec(B1950_TO_J2000, carriedB1950(a, epoch));
}

export interface V70aJ2000Astrometry extends SkyPosition {
  readonly pmRaMasyr: number;
  readonly pmDecMasyr: number;
}

/** `v70aPositionAt`, with the proper motion rotated into the J2000 frame there. */
export function v70aJ2000At(a: V70aAstrometry, epoch: number): V70aJ2000Astrometry {
  const pm = b1950ProperMotion(a);
  const carried = carriedB1950(a, epoch);
  const motion = unprecessDirection(B1950_TO_J2000,
    alongBasis(equatorialTangentBasis(carried.raDeg, carried.decDeg), 0, pm.pmRaMasyr, pm.pmDecMasyr));
  const position = unprecessRaDec(B1950_TO_J2000, carried);
  const j2000 = equatorialTangentBasis(position.raDeg, position.decDeg);
  return { ...position, pmRaMasyr: dot(motion, j2000.east), pmDecMasyr: dot(motion, j2000.north) };
}

export interface GlieseProperMotion {
  readonly pmRaMasyr: number;
  readonly pmDecMasyr: number;
  readonly ref: GlieseRow['ref'];
}

/** The row's proper motion in the J2000 frame; null where V/70A prints none. */
export function glieseProperMotion(row: GlieseRow | null): GlieseProperMotion | null {
  if (row === null || row.astrometryB1950 === null) return null;
  const { pmRaMasyr, pmDecMasyr } = v70aJ2000At(row.astrometryB1950, J2000_JYEAR);
  return { pmRaMasyr, pmDecMasyr, ref: row.ref };
}
