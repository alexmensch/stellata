import { readFileSync } from 'node:fs';
import { emptyGlieseIndex } from '../catalog/gliese-parse-pure';
import { emptySimbadValueIndex } from '../catalog/simbad/simbad-values-parse';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

import { isReadable } from '../util/sources/source';
import { canonicalCompLetter, componentKey, wdsRootOf } from './component-tokens-pure';
import { ASTROMETRY_REQUEST } from '../refresh/gaia-request/astrometry-request-source';
import { buildManifestIndex } from './load/manifest-stars-pure';
import { MEMBERSHIP_MANIFEST } from '../catalog/membership/membership-manifest-tsv';
import { mscPairKey } from './load/msc-pure';
import { secondaryShare } from './masses/mass-estimate-pure';
import { mscMassEvidence } from './masses/msc-mass-evidence-pure';
import type { QVia } from './multiples-record-pure';
import { binariesDecisions, runStages, shippedCoincidences, type StageResults } from './build-binaries';
import { BUILD_BINARIES_INPUTS } from './build-binaries-inputs-fixture';
import type { Stage3Result } from './astrometry/attach-astrometry';
import { binariesCounts } from './counts/binaries-counts';
import { BUILD_BINARIES_COUNTS } from './build-binaries-expected-json';
import { foldStageLines } from '../catalog/lineage/lineage-row-pure';
import { placementLineageLines, SYSTEM_PLACEMENT_CODES } from './placement/placement-lineage-pure';
import { PAIRS_CODES, pairsLineageLines } from './pairs-lineage-pure';
import { BINDING_CODES, bindingLineageLines } from './resolve/binding-lineage-pure';
import { resolveCounts, resolveLineageLines } from './resolve/resolve-lineage-pure';
import { astrometryCounts, astrometryLineageLines } from './astrometry/astrometry-lineage-pure';
import { orbitsCounts, orbitsLineageLines } from './orbits/orbits-lineage-pure';
import type { ReferenceCatalogs } from './load/reference-catalogs';
import { attachStage4, type Stage4Result } from './orbits/attach-orbits';
import { attachStage5, stage5Evidence, type Stage5Result } from './optical/attach-optical';
import { radialVelocityTestimony, weighsVelocities } from './optical/radial-velocity-pure';
import { motionTestimony } from './optical/baseline-motion-pure';
import type { Answer, PairEvidence } from './optical/evidence-pure';
import { DECISIVE_GAP_SIGMA, disturbedGapTestimony, ownParallaxGap, parallaxGapTestimony, placedParallaxGap, separationExceedsLimit, RADIAL_SEPARATION_SIGMA } from './optical/separation-pure';
import { LMC_DISTANCE_PC } from '../catalog/distance/refinement/distance-overrides-pure';
import { tagOf, WITNESSES, type OpticalVia, type WitnessName } from './optical/witnesses-pure';
import { fold } from '../util/counts/tally-pure';
import type { Stage6Result } from './multiples/attach-multiples';
import { OWN } from './multiples-record-pure';
import { MULTIPLES_TSV, MULTIPLES_TSV_PATH } from './multiples-tsv';
import { astrometryRequestIds, type Stage2Result } from './resolve/resolve-pairs';
import { calibration, fitMagnitudeDifference, fitMissScatter, fitSample, turnedMatches } from './resolve/companion-match/fit-fixture';
import { catalogueMagnitudes } from './resolve/companion-match/companion-match-pure';
import { buildStarGrid } from './resolve/position-match-pure';
import { CHANCE_MAX, MAGNITUDE_DIFFERENCE, MISS_SCATTER } from './resolve/companion-match/companion-odds-pure';
import { spotCheckProblems, strongestComponents } from './resolve/spot-check-pure';
import { SPOT_CHECK_GROUND_TRUTH } from './resolve/spot-check-source';
import { ascending } from '../../src/astro-core/order-pure';
import { buildStarAssignment } from './resolve/assignment/star-assignment-pure';
import { holdsAsOwn, primaryLetter } from './resolve/assignment/letters-pure';
import { addTo, groupBy } from '../util/map-buckets-pure';
import { readMagnitudeTermSourceIds } from '../catalog/membership/magnitude-term/magnitude-term';

const readRepoFile = (file: string): string => readFileSync(resolve(__dirname, '../..', file), 'utf8');

const HIPS_OFF_THEIR_ASSIGNED_STAR: readonly number[] = [
  16376, 23624, 77188, 90075, 90284,
];

/** Each more than 2″ from the place WDS's offset names at J2000. */
const HIDDEN_BY_THE_ANGLE: readonly (readonly [wdsId: string, comp: string, source: string])[] = [
  ['06422+5038', 'C', '991312708576369280'], ['11003+4255', 'C', '781552523088810752'], ['18277+1918', 'D', '4525128928338401408'],
  ['18344+2615', 'D', '4537059862148040448'], ['19428+3741', 'C', '2049033930917993344'], ['21078-5702', 'C', '6456916226351208192'],
  ['22375-6706', 'C', '6392033358000733440'], ['16453-3848', 'B', '5970956070030449792'],
];

const twoFigures = (x: number): number => Number(x.toPrecision(2));

/** Two q this far apart are not one estimate's scatter. */
const CLEARLY_APART = 0.1;

/** The witnesses whose keep rests on a measurement of the pair, not on a cataloguer's flag. */
const MEASURED_REAL: readonly WitnessName[] = ['fitting_orbit', 'wide_binary', 'motion'];

/** Two parallaxes this close are one distance, their difference error rather than depth. */
const SAME_DISTANCE_FRACTION = 0.15;

const asWritten = (snapshot: unknown): string => `${JSON.stringify(snapshot, null, 2)}\n`;

describe.skipIf(![...BUILD_BINARIES_INPUTS, ASTROMETRY_REQUEST, SPOT_CHECK_GROUND_TRUTH].every(isReadable))('Stages 1..6 through the shell, over the committed inputs', () => {
  let c: ReferenceCatalogs;
  let r: Stage2Result;
  let s3: Stage3Result;
  let s4: Stage4Result;
  let s5: Stage5Result;
  let s6: Stage6Result;
  let results: StageResults;
  let evidence: readonly PairEvidence[];
  const log: string[] = [];
  beforeAll(async () => {
    results = await runStages((line) => log.push(line));
    ({ reference: c, resolved: r, astrometry: s3, orbits: s4, optical: s5, multiples: s6 } = results);
    evidence = [...stage5Evidence(s3, s4, results.systemReads, results.opticalReads)];
  });

  it('returns the orbits and verdicts every pair gets at the settled placement, no system left on an older one', () => {
    const orbits = attachStage4(s3, c, results.placement);
    expect(orbits.decisions).toEqual(s4.decisions);
    expect(attachStage5(s3, orbits, results.systemReads, results.opticalReads).optical).toEqual(s5.optical);
  });

  it('logs Stage 1 with no input-drift warning', () => {
    expect(log.length).toBeGreaterThan(0);
    expect(log.filter((line) => line.startsWith('WARNING'))).toEqual([]);
  });

  it('passes every row-band check', () => {
    expect(c.checks.filter((check) => check.kind === 'fail')).toEqual([]);
  });

  it('merges the six WDS entries curated as one star, and accounts for every other companion at one place', () => {
    expect(c.mergedEntries.map(({ kept, dropped }) => `${kept.wdsId} ${kept.components} ${dropped.components} ${kept.magSec}`)).toEqual([
      '00321+3538 AB AD 11.9', '03459+2552 AB AC 15.6', '06012+3516 AC AD 11.2', '08480+0308 AB AC 12.3',
      '21291+1211 AB AC 13.02', '21379+2743 AC AD 15',
    ]);
    expect(shippedCoincidences(results)).toEqual({ unaccounted: [], stale: [] });
  });

  it('is frozen', () => {
    expect(Object.isFrozen(c)).toBe(true);
    expect(Object.isFrozen(c.pairs)).toBe(true);
    expect(Object.isFrozen(c.pairs[0])).toBe(true);
    expect(Object.isFrozen(c.indices)).toBe(true);
  });

  it('carries the curated showcases: Algol Aa2\'s type, Sirius B\'s exclusion, AR Cas\'s MSC orbit', () => {
    expect(c.indices.componentSptypeOverrides.get(componentKey('03082+4057', '2'))).toBe('K0IV');
    expect(c.astrometryExclusion.filter((o) => o === 'excluded')).toHaveLength(1);
    expect(c.indices.srcToAstrometry.has('2947050466531873024')).toBe(false);
    expect(c.indices.msc.orbitsByPair.get(mscPairKey('23300+5833', 'Aa', 'Ab'))?.rows.map((r) => r.per)).toEqual([6.0663]);
  });

  it('finds every id it would weigh in the committed astrometry request or the magnitude pull', async () => {
    const requested = new Set([...ASTROMETRY_REQUEST.read().map(String), ...await readMagnitudeTermSourceIds()]);
    const weighed = [...astrometryRequestIds(r, c.indices)];
    expect(weighed.filter((id) => !requested.has(id))).toEqual([]);
  });

  // see /scripts/catalog/membership/binding/README.md#the-star-a-hips-position-names
  it('pins the HIPs the manifest and the star-to-letter assignment put on different known stars', () => {
    const assignment = buildStarAssignment(c);
    const manifestHips = buildManifestIndex(MEMBERSHIP_MANIFEST.rows(readRepoFile(MEMBERSHIP_MANIFEST.file)), {
      directions: { gaiaAstrometry: new Map(), hip2: new Map(), nss: new Map(), tycho2: new Map(), cns5: new Map() },
      gliese: emptyGlieseIndex(), simbadValues: emptySimbadValueIndex(), excludedGaiaFits: new Set(),
    }).hipToGaia;
    const systemsOf = new Map<number, Set<string>>();
    for (const x of c.simbadWdsXids.values()) if (x.hip !== null) addTo(systemsOf, x.hip, x.wdsId);
    for (const p of r.pairs) {
      for (const side of [p.primary, p.secondary]) if (side.hip !== null) addTo(systemsOf, side.hip.value, side.wdsId);
    }
    const split = [...manifestHips].flatMap(([hip, source]) => [...(systemsOf.get(hip) ?? [])].flatMap((wdsId) => {
      const o = assignment.hipOwner(wdsId, hip);
      const known = o.kind === 'owned' ? assignment.starOf(wdsId, o.owner.letter) : null;
      return known === null || known.source === source ? [] : [hip];
    }));
    expect([...new Set(split)].sort(ascending)).toEqual(HIPS_OFF_THEIR_ASSIGNED_STAR);
  });

  it('marks no copy of a star its named letter does not hold', () => {
    const sides = r.pairs.flatMap((p) => [p.primary, p.secondary]);
    const bySystem = groupBy(sides, (c) => c.wdsId);
    const orphans = sides.flatMap((c) => (['gaia', 'hip'] as const).filter((id) => {
      const origin = c[id]?.origin;
      return origin?.kind === 'inherited' && origin.how === 'blend'
        && !bySystem.get(c.wdsId)!.some((d) => holdsAsOwn(d.component, origin.from) && d[id]?.value === c[id]!.value);
    }).map((id) => `${c.wdsId} ${c.component} ${id}`));
    expect(orphans).toEqual([]);
  });

  it('binds no star as the own of two letters, but the ones no witness decides', () => {
    const owners = (id: 'gaia' | 'hip') => {
      const letters = new Map<string, Set<string>>();
      for (const c of r.pairs.flatMap((p) => [p.primary, p.secondary])) {
        if (c[id]?.origin.kind === 'own') addTo(letters, `${c.wdsId} ${c[id].value}`, primaryLetter(c.component));
      }
      return [...letters].filter(([, held]) => [...held].some((a) => [...held].some((b) => !holdsAsOwn(a, b)))).map(([star]) => star).sort();
    };
    expect(owners('gaia')).toEqual(['18253+4846 2123486226903432448']);
    expect(owners('hip')).toEqual(['06003-3102 28442', '08554+7048 43820', '11182+3132 55203']);
  });

  it('gives each HIP to one Gaia source, but the four no witness decides', () => {
    const sources = new Map<number, Set<string>>();
    for (const c of r.pairs.flatMap((p) => [p.primary, p.secondary])) {
      if (c.hip?.origin.kind === 'own' && c.gaia?.origin.kind === 'own') addTo(sources, c.hip.value, c.gaia.value);
    }
    expect([...sources].filter(([, s]) => s.size > 1).map(([hip]) => hip).sort(ascending)).toEqual([20995, 28442, 43820, 55203]);
  });

  it('meets every row of the spot-check ground truth', () => {
    const truth = SPOT_CHECK_GROUND_TRUTH.read();
    const best = strongestComponents(r.pairs);
    const misses = truth.flatMap((row) => spotCheckProblems(row, best).map((p) => `[${row.category}] ${row.name}: ${p} ${row.note}`));
    expect(truth.length).toBeGreaterThan(0);
    expect(misses).toEqual([]);
  });

  it('hands Stage 3 frozen decomposed pairs', () => {
    expect(Object.isFrozen(r.pairs)).toBe(true);
    expect(Object.isFrozen(r.pairs[0])).toBe(true);
    expect(Object.isFrozen(r.pairs[0].primary)).toBe(true);
  });

  it('routes every side of every pair, and hands Stage 4 frozen pairs', () => {
    expect(s3.pairs.every((p) => s3.astrometry.has(p))).toBe(true);
    expect(s3.astrometry.size).toBe(s3.pairs.length);
    expect(Object.isFrozen(s3.pairs)).toBe(true);
    expect(Object.isFrozen(s3.pairs.at(-1)!.secondary)).toBe(true);
    const inner = s3.astrometry.get(s3.pairs.at(-1)!)!;
    expect(Object.isFrozen(inner)).toBe(true);
    expect([inner.primary.astrometryVia, Object.isFrozen(inner.primary)]).toEqual([expect.not.stringMatching(/^unresolved$/), true]);
  });

  it('selects one frozen orbit for every Stage 3 pair', () => {
    expect([...s4.decisions.keys()]).toEqual(s3.pairs);
    const withElements = [...s4.decisions.values()].flatMap(({ orbit: o }) => (o.orbitVia === 'none' ? [] : [o]))[0];
    expect([Object.isFrozen(withElements), Object.isFrozen(withElements.elements)]).toEqual([true, true]);
  });

  it('classifies every Stage 3 pair, and logs the Stage 5 lines', () => {
    expect([...s5.optical.keys()]).toEqual(s3.pairs);
    expect(Object.isFrozen(s5)).toBe(true);
    expect(log.filter((line) => line.startsWith('optical-pair cascade: ') || line.startsWith('separation-limit rejections: '))).toHaveLength(2);
  });

  const distancesOf = (wdsId: string) => new Map(s6.rows.filter((row) => wdsRootOf(row.systemId) === wdsId).map((row) => [row.comp, row.distPc]));

  it('puts each system at the distance its agreeing members measure', () => {
    const at = (wdsId: string, ...comps: readonly string[]) => comps.map((c) => distancesOf(wdsId).get(c)?.toFixed(3));
    expect(at('19539+4425', 'Aa', 'A', 'B'), 'GJ 1245').toEqual(['4.660', '4.660', '4.660']);
    expect(at('23328-1651', 'A', 'B', 'C'), 'HIP 116215').toEqual(['14.542', '14.542', '14.542']);
    expect(at('22329+5348', 'Aa', 'A'), 'Gl 863.1').toEqual(['21.834', '21.834']);
  });

  it('gives no distance to a system whose primary nothing measures; a member with its own keeps it', () => {
    expect([...distancesOf('04295+2617')].map(([c, pc]) => [c, pc?.toFixed(1) ?? null])).toEqual([['A', null], ['D', '1222.9']]);
    expect([...distancesOf('09279+3128')].map(([c, pc]) => [c, pc?.toFixed(1) ?? null])).toEqual([['AB', null], ['C', '501.5']]);
  });

  it('keeps the depth Proxima, Fomalhaut and AT Mic measure, and the distance the companions of each share', () => {
    const at = (wdsId: string, ...comps: readonly string[]) => comps.map((c) => distancesOf(wdsId).get(c)?.toFixed(3));
    expect(at('14396-6050', 'A', 'B', 'C')).toEqual(['1.328', '1.328', '1.302']);
    expect(at('22577-2937', 'B', 'A', 'C')).toEqual(['7.600', '7.675', '7.675']);
    expect(at('20452-3120', 'A', 'B', 'C')).toEqual(['9.711', '9.917', '9.917']);
  });

  const deciderOf = (pair: string) => [...s5.optical].find(([p]) => `${p.pair.wdsId} ${p.pair.components}` === pair)?.[1].decider;

  it('keeps γ¹ For AB, 27 G. Eri AB and γ And A,BC, each on the witness that knows it', () => {
    expect(['02498-2434 AB', '02472-2229 AB', '02039+4220 A,BC'].map((k) => deciderOf(k))).toEqual([
      { witness: 'wide_binary', answer: 'physical' }, { witness: 'motion', answer: 'physical' }, { witness: 'motion', answer: 'physical' },
    ]);
  });

  it('decides each pair the letter assignment left at odds with WDS\'s motion on the evidence beside it', () => {
    // [pair, witness, answer, what shows it]
    const cases: readonly (readonly [string, WitnessName, Answer, string])[] = [
      ['04259-0124 AC', 'parallax_gap', 'optical', 'parallaxes 2.94 and 7.58 mas'],
      ['05341-1422 AC', 'disturbed_gap', 'optical', '58.1 against -8.4 km/s'],
      ['11001-5149 AB', 'motion', 'physical', '0.7″ of drift where a fixed star makes 5.5″'],
      ['11391-6600 AB', 'magnitude', 'physical', 'an 1835 measure too crude to fit either case'],
      ['14504-6625 AB,C', 'motion', 'optical', 'C printed moving against A'],
      ['15029+5622 AC', 'motion', 'optical', '10.0″ of drift, 1.1″ from a fixed star\'s'],
      ['16104+1720 AC', 'radial_velocity', 'optical', '20.8 against -28.1 km/s'],
      ['16104+1720 BC', 'parallax_gap', 'optical', 'parallaxes 1.41 and 0.44 mas'],
      ['16448+3544 AD', 'disturbed_gap', 'optical', 'A\'s flagged Gaia fit 7.57 against 1.39 mas'],
      ['17131+5408 AC', 'separation', 'optical', 'parallaxes 9.47 and 9.66 mas, 9σ and 2 pc apart'],
      ['19270+7322 AC', 'disturbed_gap', 'optical', 'A\'s flagged Gaia fit 5.71 against 4.08 mas'],
      ['23102+5727 AB,D', 'magnitude', 'physical', 'a slip of 2.6″ inside the measures\' error'],
      ['23300+2117 AC', 'gaia_pair', 'optical', 'motions 10 km/s apart at 426 pc'],
      ['23479+1703 BC', 'motion', 'physical', '2.0″ of drift where a fixed star makes 21.9″'],
    ];
    const deciders = new Map([...s5.optical].map(([p, { decider }]) => [`${p.pair.wdsId} ${p.pair.components}`, decider]));
    const wrong = cases.filter(([k, witness, answer]) => deciders.get(k)?.witness !== witness || deciders.get(k)?.answer !== answer);
    expect(wrong.map(([k, , , evidence]) => [k, deciders.get(k), evidence])).toEqual([]);
  });

  it('rejects on the disturbed gap the 16 pairs two Gaia fits show as two stars, which motion would keep, but the two a WDS flag decides', () => {
    const cases: Readonly<Record<string, OpticalVia>> = {
      '00320+2831 AB': 'disturbed_gap_rejected', '02087+4301 AB': 'disturbed_gap_rejected', '03454+4952 AC': 'disturbed_gap_rejected',
      '11074-4815 AB': 'disturbed_gap_rejected', '11291+3920 DE': 'disturbed_gap_rejected', '12396+1956 BC': 'disturbed_gap_rejected',
      '14123+3358 AB': 'disturbed_gap_rejected', '16260-1407 AB,C': 'disturbed_gap_rejected', '17246+3913 AB': 'wds_flag_rejected',
      '19270+7322 AC': 'disturbed_gap_rejected', '19270+7322 BC': 'disturbed_gap_rejected', '19548+2442 AB': 'disturbed_gap_rejected',
      '20266-4758 AB': 'disturbed_gap_rejected', '20289-1749 BC': 'disturbed_gap_rejected', '23134+0241 AB': 'disturbed_gap_rejected', '23263+3311 AB': 'wds_flag_kept',
    };
    expect(Object.fromEntries(Object.keys(cases).map((k) => [k, tagOf(deciderOf(k)!)]))).toEqual(cases);
  });

  it('rejects 15524-1714 AC, Gaia\'s flagged 10.24 against 0.98 mas, over the HIP2 parallax that would keep it', () => {
    expect(deciderOf('15524-1714 AC')).toEqual({ witness: 'disturbed_gap', answer: 'optical' });
  });

  it('keeps 16264-2421 C, which measures nothing, with B at 2″ and not with A', () => {
    expect(deciderOf('16264-2421 BC')?.answer).toBe('physical');
    const at = distancesOf('16264-2421');
    expect(['A', 'B', 'C'].map((c) => at.get(c)?.toFixed(1))).toEqual(['134.6', '138.4', '138.4']);
  });

  it('leaves 58 Crv AC and 11342+1101 AB, each hosting a fast spectroscopic pair, to the witnesses under radial velocity', () => {
    expect(['12413-1301 AC', '11342+1101 AB'].map((k) => deciderOf(k))).toEqual([
      { witness: 'magnitude', answer: 'physical' }, { witness: 'magnitude', answer: 'physical' },
    ]);
  });

  it('hears WDS motion agree with the orbits and the decisive gaps it did not decide', () => {
    const motionUnder = (witness: WitnessName) => fold(['physical', 'optical'], [...s5.optical.values()]
      .filter(({ decider }) => decider.witness === witness).flatMap(({ heard }) => heard.filter((s) => s.witness === 'motion')), (s) => s.answer);
    expect(motionUnder('fitting_orbit')).toEqual({ physical: 1514, optical: 1 });
    expect(motionUnder('parallax_gap')).toEqual({ physical: 9, optical: 628 });
  });

  it('finds few real pairs whose two parallaxes differ by 10σ, the margin the decisive gap rests on', () => {
    const gaps = evidence.flatMap((e) => {
      const gap = motionTestimony(e) === 'physical' && e.pair.primary.gaia?.value !== e.pair.secondary.gaia?.value ? ownParallaxGap(e) : null;
      if (gap === null) return [];
      const [a, b] = [gap.primary.parallaxMas, gap.secondary.parallaxMas];
      return Math.abs(a - b) <= SAME_DISTANCE_FRACTION * Math.max(a, b) ? [gap.sigma] : [];
    });
    const past = (sigma: number) => gaps.filter((s) => s >= sigma).length;
    expect([gaps.length, past(RADIAL_SEPARATION_SIGMA), past(DECISIVE_GAP_SIGMA)]).toEqual([1232, 59, 2]);
  });

  it('measures how often the radial velocities are wrong, and right, on the pairs that reach them', () => {
    const at = WITNESSES.findIndex(({ name }) => name === 'radial_velocity');
    const quietAbove = WITNESSES.slice(0, at).filter(({ voice }) => voice !== 'strong');
    const seen = { real: { weighed: 0, rejected: 0 }, slipped: { weighed: 0, rejected: 0 } };
    for (const e of evidence) {
      const { decider } = s5.optical.get(e.pair)!;
      const kind = decider.answer === 'physical' && MEASURED_REAL.includes(decider.witness) ? 'real'
        : decider.answer === 'optical' && decider.witness === 'motion' ? 'slipped' : null;
      if (kind === null || !weighsVelocities(e) || quietAbove.some(({ ask }) => ask(e) !== 'silent')) continue;
      seen[kind].weighed++;
      if (radialVelocityTestimony(e) === 'optical') seen[kind].rejected++;
    }
    expect(seen).toEqual({ real: { weighed: 173, rejected: 5 }, slipped: { weighed: 19, rejected: 13 } });
  });

  it('measures how often a gap a disturbed fit shows is wrong, and right, where a measured witness knows the pair', () => {
    const bands = { real: { weak: 0, decisive: 0 }, slipped: { weak: 0, decisive: 0 } };
    for (const e of evidence) {
      const { decider } = s5.optical.get(e.pair)!;
      const kind = decider.answer === 'physical' && MEASURED_REAL.includes(decider.witness) ? 'real'
        : decider.answer === 'optical' && decider.witness === 'motion' ? 'slipped' : null;
      const gap = kind === null || parallaxGapTestimony(e) === 'optical' ? null : placedParallaxGap(e);
      if (kind === null || gap === null || gap.sound || gap.sigma < RADIAL_SEPARATION_SIGMA || !separationExceedsLimit(gap.primary, gap.secondary, e.pair.pair.rhoLast)) continue;
      bands[kind][gap.sigma >= DECISIVE_GAP_SIGMA ? 'decisive' : 'weak']++;
    }
    expect(bands).toEqual({ real: { weak: 349, decisive: 32 }, slipped: { weak: 19, decisive: 319 } });
  });

  it('keeps no pair on weak evidence whose two parallaxes, as the placement reads them, are 10σ and over 1 pc apart', () => {
    const contradicted = evidence.filter((e) => {
      const { decider } = s5.optical.get(e.pair)!;
      return decider.answer === 'physical' && WITNESSES.find(({ name }) => name === decider.witness)!.voice !== 'strong' && disturbedGapTestimony(e) === 'optical';
    });
    expect(contradicted.length).toBe(0);
  });

  it('holds the companion match to the scatter the companions SIMBAD identifies have today', () => {
    const { misses, magnitudeDifferences } = fitSample(r.pairs, c.indices);
    expect([misses.primary_star.length, misses.wds_coordinate.length, magnitudeDifferences.length]).toEqual([11_804, 11_804, 11_732]);
    for (const from of ['primary_star', 'wds_coordinate'] as const) {
      const fitted = fitMissScatter(misses[from]);
      expect([from, twoFigures(fitted.baseArcsec), twoFigures(fitted.perArcsec)]).toEqual([from, MISS_SCATTER[from].baseArcsec, MISS_SCATTER[from].perArcsec]);
    }
    const { centre, width } = fitMagnitudeDifference(magnitudeDifferences);
    expect({ centre: twoFigures(centre), width: twoFigures(width) }).toEqual(MAGNITUDE_DIFFERENCE);
  });

  it('accepts a companion up to the chance at which the rule\'s own figure still holds', () => {
    const stars = c.manifestStars;
    const catalogue = { stars, grid: buildStarGrid(stars), magnitudeShare: catalogueMagnitudes(stars) };
    const { bands, foundAt } = calibration(r.pairs, c.indices, catalogue);
    expect(bands.map(({ chance, matched, wrong }) => [...chance, matched, wrong])).toEqual([
      [0, 0.001, 4402, 16], [0.001, 0.01, 113, 1], [0.01, 0.03, 41, 7], [0.03, 0.1, 20, 5], [0.1, 0.3, 16, 3], [0.3, 1, 26, 13],
    ]);
    expect([0.03, CHANCE_MAX, 0.001].map((limit) => Number((100 * foundAt(limit)).toFixed(1)))).toEqual([98.4, 97.6, 95.2]);
    expect(turnedMatches(r.pairs, c.indices, catalogue, 10, [CHANCE_MAX])).toEqual([
      { turnedDeg: 0, matched: [1153] }, { turnedDeg: 90, matched: [1] }, { turnedDeg: 270, matched: [0] },
    ]);
  });

  it('binds each wide companion the whole-degree angle hides to its own star', () => {
    const sourceOf = (wdsId: string, comp: string) => strongestComponents(r.pairs).get(componentKey(wdsId, comp))?.gaia?.value;
    expect(Object.fromEntries(HIDDEN_BY_THE_ANGLE.map(([wdsId, comp, source]) => [`${wdsId} ${comp}`, sourceOf(wdsId, comp) === source])))
      .toEqual(Object.fromEntries(HIDDEN_BY_THE_ANGLE.map(([wdsId, comp]) => [`${wdsId} ${comp}`, true])));
  });

  it('places 06422+5038 A and 18277+1918 A on their own parallaxes', () => {
    expect([distancesOf('06422+5038').get('A')?.toFixed(1), distancesOf('18277+1918').get('A')?.toFixed(1)]).toEqual(['588.3', '138.0']);
  });

  it('starts no system from a star far off its primary\'s own distance (13490-4229)', () => {
    expect(['A', 'B', 'C'].map((c) => distancesOf('13490-4229').get(c)?.toFixed(2))).toEqual(['24.62', '24.62', '24.62']);
  });

  it('draws a system resting on one star of the Large Magellanic Cloud at the Cloud (HD 269154)', () => {
    expect(['A', 'B'].map((c) => distancesOf('05127-6716').get(c))).toEqual([LMC_DISTANCE_PC, LMC_DISTANCE_PC]);
  });

  it('ships each named orbit the mass ratio its own source states', () => {
    // [pair, q_via, q, how far the source's own error reaches]: K1/K2 or masses of the drawn orbit, but α Cen's, Pourbaix 2016 (/data/papers/index.md#pourbaix2016).
    const expected: readonly (readonly [string, QVia, number, number])[] = [
      ['05287-6527-Ba,Bb', 'msc_masses', 0.30 / 0.66, 0.001],
      ['03396+1823-Ba,Bb', 'msc_velocities', 14.16 / 29.55, 0.005],
      ['14396-6050-AB', 'msc_velocities', 0.4617, 0.005],
      ['07346+3153-Ca,Cb', 'msc_velocities', 0.504, 0.01],
      ['03082+4057-Aa,Ab', 'msc_velocities', 12.0 / 43.6, 0.001],
      ['21186+1134-AB', 'msc_velocities', 6.13 / 20.08, 0.001],
      ['22388+4419-AB', 'msc_velocities', 8.6 / 14.66, 0.001],
      ['19155-2515-AB', 'msc_velocities', 13.8 / 23.8, 0.001],
    ];
    const shipped = new Map(s6.rows.filter((r) => r.orbitRole === 'secondary').map((r) => [r.systemId, r]));
    const wrong = expected.filter(([id, via, q, tolerance]) => {
      const r = shipped.get(id);
      return r?.qVia !== via || r.q === null || Math.abs(r.q - q) > tolerance;
    });
    expect(wrong.map(([id]) => [id, shipped.get(id)?.qVia, shipped.get(id)?.q])).toEqual([]);
  });

  it('gives no double-lined Gaia orbit a guessed q', () => {
    const guessed = [...s6.rows].filter((r) => r.orbitRole === 'secondary' && r.orbitVia === 'gaia_nss'
      && r.qVia === 'default'
      && r.gaiaSourceId !== null && c.indices.srcToNss.get(r.gaiaSourceId)?.velocities != null);
    expect(guessed.map((r) => r.systemId)).toEqual([]);
  });

  it('names no pair whose velocities put the mass on the other star than the MSC\'s masses do', () => {
    const mirrored = s6.rows.flatMap((r, i) => {
      if (r.orbitRole !== 'secondary' || r.qVia !== 'msc_velocities' || r.q === null) return [];
      const primary = s6.rows[i - 1].comp;
      const { mscMasses } = mscMassEvidence(
        c.indices.msc.massesBySystem.get(wdsRootOf(r.systemId)!), { primary, secondary: canonicalCompLetter(primary, r.comp), pDays: r.pDays },
      );
      if (mscMasses === null) return [];
      const byMass = secondaryShare(mscMasses.priMsun, mscMasses.secMsun);
      const off = Math.abs(r.q - byMass);
      return off > CLEARLY_APART && Math.abs(1 - r.q - byMass) < off / 2 ? [`${r.systemId}: ${r.q.toFixed(3)} against ${byMass.toFixed(3)}`] : [];
    });
    expect(mirrored).toEqual([]);
  });

  it('encodes Stage 6\'s records to the committed multiples.tsv, byte for byte', () => {
    expect(MULTIPLES_TSV.serialize(s6.rows) === readFileSync(MULTIPLES_TSV_PATH, 'utf8')).toBe(true);
  });

  it('leaves no component untyped whose own source SIMBAD types under any WDS letter', () => {
    const untyped = s6.rows.filter((row) => row.spectVia === 'none' && row.gaiaOrigin === OWN && row.gaiaSourceId !== null && c.typedWdsSources.has(row.gaiaSourceId));
    expect(untyped.map((row) => [row.systemId, row.comp])).toEqual([]);
    const carinae = s6.rows.find((row) => row.systemId === '10444-6000-Ab1,Ab2' && row.comp === 'Ab1');
    expect([carinae?.spect, carinae?.spectVia]).toEqual(['O8III+O9V', 'simbad_source_shared']);
  });

  it('hands main frozen rows, and logs the Stage 6 lines', () => {
    expect([Object.isFrozen(s6), Object.isFrozen(s6.rows), Object.isFrozen(s6.rows[0])]).toEqual([true, true, true]);
    expect(log.filter((line) => line.startsWith('multiples.tsv: ') || line.startsWith('spect provenance: '))).toHaveLength(2);
  });

  it('counts the committed count snapshot, byte for byte as a refresh writes it', () => {
    const d = binariesDecisions(results);
    const binding = foldStageLines(BINDING_CODES, bindingLineageLines(d.multiples.rows));
    const resolve = resolveCounts(resolveLineageLines(d.resolved));
    const astrometryLines = astrometryLineageLines(d.astrometry, d.boundGaiaRows);
    expect(astrometryLines).toEqual(astrometryLineageLines(results.astrometry, results.reference.indices.srcToAstrometry));
    const astrometry = astrometryCounts(astrometryLines);
    const orbits = orbitsCounts(orbitsLineageLines(d.orbits));
    const placement = foldStageLines(SYSTEM_PLACEMENT_CODES, placementLineageLines(d));
    const pairs = foldStageLines(PAIRS_CODES, pairsLineageLines({ reference: d.wdsRowFates, optical: d.optical, multiples: d.multiples }));
    expect(asWritten(binariesCounts(d.tallies, { binding, resolve, astrometry, orbits, placement, pairs })) === readRepoFile(BUILD_BINARIES_COUNTS.file)).toBe(true);
  });
});
