// An orbit pair's mass ratio q off the best source it has, in Q_VIA's order. See README.md#the-mass-ratio.

import { absoluteMagnitude } from '../../../src/astro-core/perceptual-magnitude';
import type { MassType } from '../components/component-spect-pure';
import type { MscPairMasses } from '../load/msc-pure';
import { Q_VIA, SPECT_VIA_DESCRIBES, type QVia } from '../multiples-record-pure';
import { mainSequenceMassFromAbsmag, massFromSpectralClass, secondaryShare } from './mass-estimate-pure';
import type { MscMassEvidence } from './msc-mass-evidence-pure';

/** What a pair's q may be read off, besides its orbit. */
export interface PairMassEvidence extends MscMassEvidence {
  readonly primaryType: MassType;
  readonly secondaryType: MassType;
  readonly mags: { readonly magPri: number | null; readonly magSec: number | null };
  /** The distance both magnitudes are read at. */
  readonly distPc: number | null;
}

interface RatioOf {
  readonly q: number;
  /** The primary's mass where the source gives one, M☉. */
  readonly primaryMsun: number | null;
}

export type MassRatio = {
  /** The two spectral types: `fed` q, were tried and gave none, or null where a source ahead of them answered. */
  readonly types: 'fed' | 'unfed' | null;
} & ((RatioOf & { readonly via: Exclude<QVia, 'none'> }) | { readonly q: null; readonly primaryMsun: null; readonly via: 'none' });

const ratioOnly = (q: number | null): RatioOf | null => (q === null ? null : { q, primaryMsun: null });

function fromMasses(masses: MscPairMasses | null): RatioOf | null {
  return masses && { q: secondaryShare(masses.priMsun, masses.secMsun), primaryMsun: masses.priMsun };
}

function fromTypes(primary: MassType, secondary: MassType): RatioOf | null {
  const priMsun = massFromSpectralClass(primary.spect);
  const secMsun = massFromSpectralClass(secondary.spect);
  return priMsun === null || secMsun === null ? null : fromMasses({ priMsun, secMsun });
}

function fromMagnitudes({ mags: { magPri, magSec }, distPc }: PairMassEvidence): RatioOf | null {
  if (magPri === null || magSec === null || distPc === null) return null;
  const mass = (mag: number): number => mainSequenceMassFromAbsmag(absoluteMagnitude(mag, distPc));
  return fromMasses({ priMsun: mass(magPri), secMsun: mass(magSec) });
}

/** `fallback` is the q of a pair no source reaches; null leaves it without one. */
export function resolveMassRatio(published: number | null, ev: PairMassEvidence, fallback: number | null): MassRatio {
  const { velocities, mscMasses, primaryType, secondaryType } = ev;
  const typeTier = SPECT_VIA_DESCRIBES[secondaryType.via] === 'system' ? 'system_type' : 'spectral_types';
  const typed = fromTypes(primaryType, secondaryType);
  const ranked: Record<Exclude<QVia, 'none'>, RatioOf | null> = {
    published: ratioOnly(published),
    msc_velocities: ratioOnly(velocities && secondaryShare(velocities.k2Kms, velocities.k1Kms)),
    msc_masses: fromMasses(mscMasses),
    spectral_types: typeTier === 'spectral_types' ? typed : null,
    magnitudes: fromMagnitudes(ev),
    system_type: typeTier === 'system_type' ? typed : null,
    default: ratioOnly(fallback),
  };
  let types: MassRatio['types'] = null;
  for (const via of Q_VIA) {
    if (via === 'none') continue;
    const found = ranked[via];
    if (via === typeTier) types = found === null ? 'unfed' : 'fed';
    if (found !== null) return { ...found, via, types };
  }
  return { q: null, primaryMsun: null, via: 'none', types };
}
