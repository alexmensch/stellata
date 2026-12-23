// An orbit pair's mass ratio q off the best source it has, in Q_VIA's order. See README.md#the-mass-ratio.

import { absoluteMagnitude } from '../../../src/astro-core/perceptual-magnitude';
import type { MassType } from '../components/component-spect-pure';
import type { MscLookup, MscPairKey, MscPairMasses, VelocityAmplitudes } from '../load/msc-pure';
import { Q_VIA, SPECT_VIA_DESCRIBES, type QVia } from '../multiples-record-pure';
import { pickBestMsc } from '../orbits/catalog-elements-pure';
import { mainSequenceMassFromAbsmag, massFromSpectralClass } from './mass-estimate-pure';

export interface MscMassEvidence {
  readonly velocities: VelocityAmplitudes | null;
  readonly mscMasses: MscPairMasses | null;
}

/** What a pair's q may be read off, besides its orbit. */
export interface PairMassEvidence extends MscMassEvidence {
  readonly primaryType: MassType;
  readonly secondaryType: MassType;
  readonly mags: { readonly magPri: number | null; readonly magSec: number | null };
  /** The distance both magnitudes are read at. */
  readonly distPc: number | null;
}

export type MassRatio = { readonly q: number; readonly via: Exclude<QVia, 'none'> } | { readonly q: null; readonly via: 'none' };

/** The pair's velocities come from its best edition among those stating both. */
export function mscMassEvidence(msc: MscLookup, key: MscPairKey): MscMassEvidence {
  const doubleLined = (msc.orbitsByPair.get(key)?.rows ?? []).filter((r) => r.velocities !== null);
  return {
    velocities: doubleLined.length === 0 ? null : pickBestMsc(doubleLined).velocities,
    mscMasses: msc.pairMasses.get(key) ?? null,
  };
}

/** M₂ / (M₁ + M₂). */
function secondaryShare(primary: number, secondary: number): number {
  return secondary / (primary + secondary);
}

function fromTypes(primary: MassType, secondary: MassType): number | null {
  const m1 = massFromSpectralClass(primary.spect);
  const m2 = massFromSpectralClass(secondary.spect);
  return m1 === null || m2 === null ? null : secondaryShare(m1, m2);
}

function fromMagnitudes({ mags: { magPri, magSec }, distPc }: PairMassEvidence): number | null {
  if (magPri === null || magSec === null || distPc === null) return null;
  const mass = (mag: number): number => mainSequenceMassFromAbsmag(absoluteMagnitude(mag, distPc));
  return secondaryShare(mass(magPri), mass(magSec));
}

/** `fallback` is the q of a pair no source reaches; null leaves it without one. */
export function resolveMassRatio(published: number | null, ev: PairMassEvidence, fallback: number | null): MassRatio {
  const { velocities, mscMasses, primaryType, secondaryType } = ev;
  const typed = fromTypes(primaryType, secondaryType);
  const ofSystem = SPECT_VIA_DESCRIBES[secondaryType.via] === 'system';
  const ranked: Record<Exclude<QVia, 'none'>, number | null> = {
    published,
    msc_velocities: velocities && secondaryShare(velocities.k2Kms, velocities.k1Kms),
    msc_masses: mscMasses && secondaryShare(mscMasses.priMsun, mscMasses.secMsun),
    spectral_types: ofSystem ? null : typed,
    magnitudes: fromMagnitudes(ev),
    system_type: ofSystem ? typed : null,
    default: fallback,
  };
  for (const via of Q_VIA) {
    if (via === 'none') continue;
    const q = ranked[via];
    if (q !== null) return { q, via };
  }
  return { q: null, via: 'none' };
}
