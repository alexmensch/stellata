import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

import { isReadable } from '../util/sources/source';
import { canonicalCompLetter, componentKey, wdsRootOf } from './component-tokens-pure';
import { ASTROMETRY_REQUEST } from '../refresh/gaia-request/astrometry-request-source';
import { readBindableSources } from '../refresh/wide-binaries/bindable-sources';
import { mscPairKey } from './load/msc-pure';
import { secondaryShare } from './masses/mass-estimate-pure';
import { mscMassEvidence } from './masses/msc-mass-evidence-pure';
import type { QVia } from './multiples-record-pure';
import { runStages, type StageResults } from './build-binaries';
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
import type { Stage4Result } from './orbits/attach-orbits';
import { stage5Evidence, type Stage5Result } from './optical/attach-optical';
import { radialVelocityTestimony, weighsVelocities } from './optical/radial-velocity-pure';
import { motionTestimony } from './optical/baseline-motion-pure';
import type { PairEvidence } from './optical/evidence-pure';
import { DECISIVE_GAP_SIGMA, disturbedGapTestimony, ownParallaxGap, parallaxGapTestimony, placedParallaxGap, separationExceedsLimit, RADIAL_SEPARATION_SIGMA } from './optical/separation-pure';
import { LMC_DISTANCE_PC } from '../catalog/distance/refinement/distance-overrides-pure';
import { WIDE_BINARIES } from './optical/wide-binaries-source';
import { WITNESSES, type WitnessName } from './optical/witnesses-pure';
import { lightKeys, loadComponentLight } from './components/component-light';
import { pairMasses } from './masses/pair-masses';
import { fold } from '../util/counts/tally-pure';
import type { Stage6Result } from './multiples/attach-multiples';
import { MULTIPLES_TSV, MULTIPLES_TSV_PATH } from './multiples-tsv';
import { astrometryRequestIds, type Stage2Result } from './resolve/resolve-pairs';
import { spotCheckProblems, strongestComponents } from './resolve/spot-check-pure';
import { SPOT_CHECK_GROUND_TRUTH } from './resolve/spot-check-source';
import { readMagnitudeTermSourceIds } from '../catalog/membership/magnitude-term/magnitude-term';


const readRepoFile = (file: string): string => readFileSync(resolve(__dirname, '../..', file), 'utf8');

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
    const light = loadComponentLight(lightKeys(s3.pairs, c.simbadWdsXids.values(), c.indices), c.indices.values);
    evidence = [...stage5Evidence(s3, s4, results.systemReads, {
      indices: c.indices, masses: pairMasses(s3.pairs, { ...c.indices, light }), rejections: c.opticalPairRejections, wideBinaries: WIDE_BINARIES.read(),
    })];
  }, 120_000);

  it('logs Stage 1 with no input-drift warning', () => {
    expect(log.length).toBeGreaterThan(0);
    expect(log.filter((line) => line.startsWith('WARNING'))).toEqual([]);
  });

  it('passes every row-band check', () => {
    expect(c.checks.filter((check) => check.kind === 'fail')).toEqual([]);
  });

  it('is frozen', () => {
    expect(Object.isFrozen(c)).toBe(true);
    expect(Object.isFrozen(c.pairs)).toBe(true);
    expect(Object.isFrozen(c.pairs[0])).toBe(true);
    expect(Object.isFrozen(c.athyg)).toBe(true);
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
    const { bindable } = await readBindableSources();
    expect(weighed.filter((id) => !bindable.has(id)), 'the wide-binaries pull keeps pairs of these').toEqual([]);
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

  it('leaves 58 Crv AC and 11342+1101 AB, each hosting a fast spectroscopic pair, to the witnesses under radial velocity', () => {
    expect(['12413-1301 AC', '11342+1101 AB'].map((k) => deciderOf(k))).toEqual([
      { witness: 'magnitude', answer: 'physical' }, { witness: 'magnitude', answer: 'physical' },
    ]);
  });

  it('hears WDS motion agree with the orbits and the decisive gaps it did not decide', () => {
    const motionUnder = (witness: WitnessName) => fold(['physical', 'optical'], [...s5.optical.values()]
      .filter(({ decider }) => decider.witness === witness).flatMap(({ heard }) => heard.filter((s) => s.witness === 'motion')), (s) => s.answer);
    expect(motionUnder('fitting_orbit')).toEqual({ physical: 1535, optical: 1 });
    expect(motionUnder('parallax_gap')).toEqual({ physical: 9, optical: 587 });
  });

  it('finds few real pairs whose two parallaxes differ by 10σ, the margin the decisive gap rests on', () => {
    const gaps = evidence.flatMap((e) => {
      const gap = motionTestimony(e) === 'physical' && e.pair.primary.gaia?.value !== e.pair.secondary.gaia?.value ? ownParallaxGap(e) : null;
      if (gap === null) return [];
      const [a, b] = [gap.primary.parallaxMas, gap.secondary.parallaxMas];
      return Math.abs(a - b) <= SAME_DISTANCE_FRACTION * Math.max(a, b) ? [gap.sigma] : [];
    });
    const past = (sigma: number) => gaps.filter((s) => s >= sigma).length;
    expect([gaps.length, past(RADIAL_SEPARATION_SIGMA), past(DECISIVE_GAP_SIGMA)]).toEqual([1182, 56, 2]);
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
    expect(seen).toEqual({ real: { weighed: 170, rejected: 5 }, slipped: { weighed: 18, rejected: 12 } });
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
    expect(bands).toEqual({ real: { weak: 323, decisive: 46 }, slipped: { weak: 18, decisive: 303 } });
  });

  it('keeps no pair on weak evidence whose two parallaxes, as the placement reads them, are 10σ and over 1 pc apart', () => {
    const contradicted = evidence.filter((e) => {
      const { decider } = s5.optical.get(e.pair)!;
      return decider.answer === 'physical' && WITNESSES.find(({ name }) => name === decider.witness)!.voice !== 'strong' && disturbedGapTestimony(e) === 'optical';
    });
    expect(contradicted.length).toBe(0);
  });

  it('places no system on a parallax borrowed over a star\'s own (06422+5038 A, 18277+1918 A)', () => {
    expect([distancesOf('06422+5038').get('A')?.toFixed(1), distancesOf('18277+1918').get('A')?.toFixed(1)]).toEqual(['588.3', '138.0']);
  });

  it('starts no system from a star far off its primary\'s own distance (ρ Cap)', () => {
    expect(['A', 'B', 'C'].map((c) => distancesOf('20289-1749').get(c)?.toFixed(2))).toEqual(['30.29', '30.29', '30.29']);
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

  it('gives no double-lined Gaia orbit a guessed or system-typed q', () => {
    const guessed = [...s6.rows].filter((r) => r.orbitRole === 'secondary' && r.orbitVia === 'gaia_nss'
      && (r.qVia === 'default' || r.qVia === 'system_type')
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

  it('hands main frozen rows, and logs the Stage 6 lines', () => {
    expect([Object.isFrozen(s6), Object.isFrozen(s6.rows), Object.isFrozen(s6.rows[0])]).toEqual([true, true, true]);
    expect(log.filter((line) => line.startsWith('multiples.tsv: ') || line.startsWith('spect provenance: '))).toHaveLength(2);
  });

  it('counts the committed count snapshot, byte for byte as a refresh writes it', () => {
    const binding = foldStageLines(BINDING_CODES, bindingLineageLines(results.multiples.rows));
    const resolve = resolveCounts(resolveLineageLines(results.resolved));
    const astrometry = astrometryCounts(astrometryLineageLines(results.astrometry, results.reference.indices.srcToAstrometry));
    const orbits = orbitsCounts(orbitsLineageLines(results.orbits));
    const placement = foldStageLines(SYSTEM_PLACEMENT_CODES, placementLineageLines(results));
    const pairs = foldStageLines(PAIRS_CODES, pairsLineageLines(results));
    expect(asWritten(binariesCounts(results, { binding, resolve, astrometry, orbits, placement, pairs })) === readRepoFile(BUILD_BINARIES_COUNTS.file)).toBe(true);
  });
});
