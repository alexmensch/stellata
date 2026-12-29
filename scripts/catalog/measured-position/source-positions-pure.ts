// The one statement of where, and at which epoch, each catalogue measured a star. See README.md#the-epoch-each-source-states.

import { HIPPARCOS_EPOCH_JYEAR, J2000_JYEAR } from '../../../src/astro-core/astronomy-constants';
import type { Cns5Astrometry } from '../classic-ids/classic-ids-parse';
import type { SimbadAstrometry } from '../simbad/simbad-values-parse';
import type { GaiaAstrometryRow } from '../sources/gaia-astrometry-source';
import type { Hip2AstrometryRow } from '../sources/hip2-source';
import type { Tycho2Row } from '../tycho2-parse';
import { carryingMotion, sameEpoch, type CarryingMotion, type MeasuredPosition } from './measured-position-pure';

export const GAIA_DR3_REF_EPOCH = 2016.0;
export const HIP2_REF_EPOCH = HIPPARCOS_EPOCH_JYEAR;
export const TYCHO2_MEAN_EPOCH = J2000_JYEAR;
export const SIMBAD_REF_EPOCH = J2000_JYEAR;

type GaiaPlace = Pick<GaiaAstrometryRow, 'raDeg' | 'decDeg' | 'refEpoch' | 'pmraMasyr' | 'pmdecMasyr' | 'pmraErrorMasyr' | 'pmdecErrorMasyr'>;

export function gaiaPosition(row: GaiaPlace): MeasuredPosition {
  return {
    raDeg: row.raDeg, decDeg: row.decDeg, epoch: sameEpoch(row.refEpoch),
    motion: carryingMotion(row.pmraMasyr, row.pmdecMasyr, row.pmraErrorMasyr, row.pmdecErrorMasyr),
  };
}

export type Hip2Place = Pick<Hip2AstrometryRow, 'raDeg' | 'decDeg' | 'pmRaMasyr' | 'pmDeMasyr' | 'pmRaErrorMasyr' | 'pmDeErrorMasyr'>;

export function hip2Position(row: Hip2Place): MeasuredPosition {
  return {
    raDeg: row.raDeg, decDeg: row.decDeg, epoch: sameEpoch(HIP2_REF_EPOCH),
    motion: carryingMotion(row.pmRaMasyr, row.pmDeMasyr, row.pmRaErrorMasyr, row.pmDeErrorMasyr),
  };
}

/** Which of a Tycho-2 row's positions stands for its star: its mean solution, a
 *  mean solution that is an unresolved double's photocentre, or the observed
 *  position of a row with no mean solution. */
export type Tycho2SolutionKind = 'mean' | 'photocentre' | 'observed';

export const tycho2Motion = (row: Tycho2Row): CarryingMotion | null =>
  carryingMotion(row.pmRaMasyr, row.pmDecMasyr, row.pmRaErrorMasyr, row.pmDecErrorMasyr);

/** The observed cell, each coordinate at the epoch it was measured at. */
export function tycho2ObservedPosition(row: Tycho2Row): MeasuredPosition {
  const { raDeg, decDeg, raEpoch, decEpoch } = row.observed;
  return { raDeg, decDeg, epoch: { ra: raEpoch, dec: decEpoch }, motion: tycho2Motion(row) };
}

/** /data/tycho2/README.md#which-position-to-propagate-from */
export function tycho2Position(row: Tycho2Row): { readonly solution: Tycho2SolutionKind; readonly position: MeasuredPosition } {
  if (row.mean === null) return { solution: 'observed', position: tycho2ObservedPosition(row) };
  return {
    solution: row.isPhotocentre ? 'photocentre' : 'mean',
    position: { ...row.mean, epoch: sameEpoch(TYCHO2_MEAN_EPOCH), motion: tycho2Motion(row) },
  };
}

export function cns5Position({ raDeg, decDeg, posEpoch, pm }: Cns5Astrometry): MeasuredPosition {
  return { raDeg, decDeg, epoch: sameEpoch(posEpoch), motion: carryingMotion(pm?.pmRaMasyr ?? null, pm?.pmDecMasyr ?? null) };
}

/** SIMBAD states no epoch: README.md#the-epoch-each-source-states. */
export function simbadPosition({ raDeg, decDeg, pm }: SimbadAstrometry): MeasuredPosition {
  return { raDeg, decDeg, epoch: sameEpoch(SIMBAD_REF_EPOCH), motion: carryingMotion(pm?.pmRaMasyr ?? null, pm?.pmDecMasyr ?? null) };
}
