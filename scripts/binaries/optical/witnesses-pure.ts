// Stage 5's witnesses in rank order, and the tag the first one to answer gives its pair. See README.md#one-rank.

import { separationFitsPeriod } from '../orbits/select-orbit-pure';
import { motionTestimony, movedApartTestimony } from './baseline-motion-pure';
import type { Answer, PairEvidence, Testimony } from './evidence-pure';
import { gaiaPairTestimony, mixedParallaxTestimony } from './gaia-gates-pure';
import { distanceParallaxMas } from './parallax-sides-pure';
import { radialVelocityTestimony } from './radial-velocity-pure';
import { DECISIVE_GAP_SIGMA, parallaxGapTestimony, SEPARATION_LIMIT_PC, separationTestimony } from './separation-pure';
import { CHANCE_ALIGNMENT_RATIO_MAX, wideBinaryTestimony } from './wide-binary-pure';

const WDS_NOTES_PHYSICAL_CHARS = new Set(['T', 'V', 'Z']);
const WDS_NOTES_OPTICAL_CHARS = new Set(['S', 'U', 'X', 'Y']);
export const MAG_GAP_HEURISTIC_THRESHOLD = 5.0;

const listed = (chars: ReadonlySet<string>): string => [...chars].join(', ');

/** README.md#an-orbit-filed-under-the-wrong-pair */
function orbitTestimony(e: PairEvidence): 'physical' | 'silent' {
  if (e.orbit.orbitVia === 'none') return 'silent';
  if (e.orbit.orbitVia !== 'orb6_spectroscopic') return 'physical';
  return separationFitsPeriod(e.orbit.elements.pDays, e.pair.pair.rhoLast, distanceParallaxMas(e)) ? 'physical' : 'silent';
}

function flagTestimony({ pair: { pair } }: PairEvidence): Testimony {
  const notes = [...pair.notes.toUpperCase()];
  if (notes.some((ch) => WDS_NOTES_OPTICAL_CHARS.has(ch))) return 'optical';
  return notes.some((ch) => WDS_NOTES_PHYSICAL_CHARS.has(ch)) ? 'physical' : 'silent';
}

function magnitudeAnswer({ pair: { pair: { magPri, magSec } } }: PairEvidence): Answer {
  return magPri !== null && magSec !== null && Math.abs(magPri - magSec) > MAG_GAP_HEURISTIC_THRESHOLD ? 'optical' : 'physical';
}

/** `says` holds each answer the witness can give, as its tag's lineage description (`../pairs-lineage-pure.ts`). */
interface Witness<N extends string, S extends Partial<Record<Answer, string>>, T extends Testimony> {
  readonly name: N;
  readonly says: S;
  readonly ask: (e: PairEvidence) => T;
}

function witness<const N extends string, const S extends Partial<Record<Answer, string>>>(
  name: N, says: S, ask: (e: PairEvidence) => (keyof S & Answer) | 'silent',
): Witness<N, S, (keyof S & Answer) | 'silent'> {
  return { name, says, ask };
}

/** Never silent, so every pair gets a verdict. */
const LAST = {
  name: 'magnitude',
  says: {
    physical: 'Stage 5 kept the pair on the magnitude-gap backstop, or for want of magnitudes.',
    optical: `Stage 5 rejected the pair on the magnitude-gap backstop (|Δmag| > ${MAG_GAP_HEURISTIC_THRESHOLD}).`,
  },
  ask: magnitudeAnswer,
} as const satisfies Witness<string, Record<Answer, string>, Answer>;

const RANKED = [
  witness('curated', {
    optical: 'Stage 5 rejected the pair: the literature refutes it, listed in data/binaries/optical_pair_rejections.tsv.',
  }, (e) => (e.curatedRejection ? 'optical' : 'silent')),
  witness('fitting_orbit', {
    physical: 'Stage 5 kept the pair because Stage 4 found it an orbit it could have.',
  }, orbitTestimony),
  witness('parallax_gap', {
    optical: `Stage 5 rejected the pair: its sides' own parallaxes differ by ${DECISIVE_GAP_SIGMA}σ or more and put them over ${SEPARATION_LIMIT_PC} pc apart.`,
  }, parallaxGapTestimony),
  witness('wide_binary', {
    physical: `Stage 5 kept the pair: El-Badry 2021 lists its two Gaia sources as a wide binary, at a chance-alignment ratio under ${CHANCE_ALIGNMENT_RATIO_MAX}.`,
  }, wideBinaryTestimony),
  witness('motion', {
    physical: 'Stage 5 kept the pair: its first and last WDS measures show the two moving across the sky together.',
    optical: 'Stage 5 rejected the pair: its first and last WDS measures show the primary moving past a star that stayed where it was.',
  }, motionTestimony),
  witness('wds_flag', {
    physical: `Stage 5 kept the pair on a WDS note flag marking it physical (${listed(WDS_NOTES_PHYSICAL_CHARS)}).`,
    optical: `Stage 5 rejected the pair on a WDS note flag marking it optical (${listed(WDS_NOTES_OPTICAL_CHARS)}).`,
  }, flagTestimony),
  witness('separation', {
    optical: `Stage 5 rejected the pair: its components sit over ${SEPARATION_LIMIT_PC} pc apart in 3D.`,
  }, separationTestimony),
  witness('gaia_pair', {
    physical: 'Stage 5 kept the pair: both sides have Gaia astrometry, consistent with a bound pair.',
    optical: 'Stage 5 rejected the pair on both sides\' Gaia parallaxes or its escape-velocity gate.',
  }, gaiaPairTestimony),
  witness('mixed_parallax', {
    physical: 'Stage 5 kept the pair: one side\'s Gaia parallax agrees with the other\'s HIP2 anchor.',
    optical: 'Stage 5 rejected the pair: one side\'s Gaia parallax disagrees with the other\'s HIP2 anchor.',
  }, mixedParallaxTestimony),
  witness('moved_apart', {
    physical: 'Stage 5 kept the pair: its WDS separation held still while the primary moved.',
    optical: 'Stage 5 rejected the pair: its WDS separation drifted as a background star\'s would.',
  }, movedApartTestimony),
  witness('radial_velocity', {
    optical: 'Stage 5 rejected the pair: its sides\' Gaia radial velocities differ by more than the pair\'s gravity can hold.',
  }, radialVelocityTestimony),
] as const;

/** The order is the rank, and is written nowhere else. */
export const WITNESSES = [...RANKED, LAST] as const;

const SUFFIX = { physical: 'kept', optical: 'rejected' } as const satisfies Record<Answer, string>;

type TagsOf<W> = W extends { readonly name: infer N extends string; readonly says: infer S }
  ? { [A in keyof S & Answer]: `${N}_${(typeof SUFFIX)[A]}` }[keyof S & Answer] : never;

/** `<witness>_kept` or `<witness>_rejected`. */
export type OpticalVia = TagsOf<(typeof WITNESSES)[number]>;
export type KeptVia = Extract<OpticalVia, `${string}_kept`>;
export type RejectedVia = Extract<OpticalVia, `${string}_rejected`>;

const tagOf = (name: string, answer: Answer): OpticalVia => `${name}_${SUFFIX[answer]}` as OpticalVia;

/** Each tag, in rank order, whether it keeps the pair, and its lineage code's description. */
export const OPTICAL_VIA_PROPERTIES = Object.fromEntries(WITNESSES.flatMap(({ name, says }) => (
  (Object.entries(says) as [Answer, string][]).map(([answer, description]) => [tagOf(name, answer), { physical: answer === 'physical', description }])
))) as Readonly<Record<OpticalVia, { readonly physical: boolean; readonly description: string }>>;

export const OPTICAL_VIA = Object.keys(OPTICAL_VIA_PROPERTIES) as readonly OpticalVia[];
export const isRejectedVia = (via: OpticalVia): via is RejectedVia => !OPTICAL_VIA_PROPERTIES[via].physical;
export const OPTICAL_KEPT_VIA: readonly KeptVia[] = OPTICAL_VIA.filter((v): v is KeptVia => !isRejectedVia(v));
export const OPTICAL_REJECT_VIA: readonly RejectedVia[] = OPTICAL_VIA.filter(isRejectedVia);

/** The first witness in rank order that is not silent. */
export function judgePair(e: PairEvidence): OpticalVia {
  for (const { name, ask } of RANKED) {
    const answer = ask(e);
    if (answer !== 'silent') return tagOf(name, answer);
  }
  return tagOf(LAST.name, LAST.ask(e));
}
