// The readStars walk's counts, folded one RowOutcome at a time. See README.md#per-row-pipeline.

import { parkedRecord, refusedRecord } from '../distance/placement-lineage-pure';
import { placementDerivedFold, type PlacementDerivedCounts } from '../distance/placement-counts-pure';
import type { ParkedRecord, RefusedRecord } from '../distance/parallax/parked-ledger-pure';
import { GALACTIC_ESCAPE_VELOCITY_KM_S, VELOCITY_SANITY_CEILING_KM_S } from '../distance/velocity';
import type { DeferredIdentity, RowOutcome, WalkedStar } from './stars-parse';

export const VELOCITY_ABOVE_ESCAPE_SAMPLE_CAP = 25;

export interface WalkStats {
  total: number;
  /** The record-parity dropped list (/docs/catalog-driver.md#61-record-parity) — enumerated, because these rows leave the
   *  catalogue and nothing else records that they existed. */
  parked: ParkedRecord[];
  /** Every row left unplaced with a parallax refused, parked or deferred. */
  refused: readonly RefusedRecord[];
  /** Keyed on the Gaia source the companion promotion mints for each deferred row. */
  deferred: ReadonlyMap<string, DeferredIdentity>;
  placementDerived: PlacementDerivedCounts;
  velocityClampedSample: string[];    // per-clamped-star "id: speed @ dist" for build-log review
  velocityAboveEscapeSample: string[]; // capped sample of above-escape stars for build-log review
  rvRadialRejectedSample: string[];   // per-rejected-star "id: rv @ dist" for build-log review
}

function sampleLabel({ printedName, hip, gaiaSourceId }: WalkedStar): string {
  return printedName ?? (hip !== null ? `HIP ${hip}` : gaiaSourceId ? `Gaia ${gaiaSourceId}` : '(anon)');
}

/** A streaming fold, so the walk holds no outcome past its own row. */
export function walkStatsFold(): { add(outcome: RowOutcome): void; result(): WalkStats } {
  let total = 0;
  const parked: ParkedRecord[] = [];
  const refused: RefusedRecord[] = [];
  const deferred = new Map<string, DeferredIdentity>();
  const derived = placementDerivedFold();
  const velocityClampedSample: string[] = [];
  const velocityAboveEscapeSample: string[] = [];
  const rvRadialRejectedSample: string[] = [];

  const addShipped = (o: Extract<RowOutcome, { kind: 'shipped' }>): void => {
    const { placement: p, facts: f } = o;
    derived.add(p);
    const sample = (kmS: number): string => `${sampleLabel(o.star)}: ${kmS.toFixed(0)} km/s @ ${f.distPc.toFixed(0)} pc`;
    if (p.rv.kind === 'rejected') {
      rvRadialRejectedSample.push(`${sampleLabel(o.star)}: ${p.rv.rv.value.kmS.toFixed(1)} km/s @ ${f.distPc.toFixed(1)} pc`);
    }
    if (p.speed === 'clamped') velocityClampedSample.push(sample(f.speedKmS));
    if (p.speed === 'above_escape' && velocityAboveEscapeSample.length < VELOCITY_ABOVE_ESCAPE_SAMPLE_CAP) {
      velocityAboveEscapeSample.push(sample(f.speedKmS));
    }
  };

  return {
    add(outcome) {
      total++;
      if (outcome.kind === 'shipped') {
        addShipped(outcome);
        return;
      }
      const refusal = refusedRecord(outcome.placement);
      if (refusal !== null) refused.push(refusal);
      if (outcome.kind === 'parked') parked.push(parkedRecord(outcome.placement));
      else deferred.set(outcome.identity.gaiaSourceId, outcome.identity);
    },
    result: () => ({
      total, parked, refused, deferred, placementDerived: derived.result(),
      velocityClampedSample, velocityAboveEscapeSample, rvRadialRejectedSample,
    }),
  };
}

/** The build log's velocity samples: radial rejections and clamps when any, the above-escape sample always. */
export function walkVelocitySummary(
  { rvRadialRejectedSample, velocityClampedSample, velocityAboveEscapeSample }: WalkStats,
): string {
  const block = (heading: string, samples: readonly string[]) => [heading, ...samples.map((s) => `    ${s}`)];
  return [
    ...(rvRadialRejectedSample.length > 0
      ? block(`  radial term rejected (>${VELOCITY_SANITY_CEILING_KM_S} km/s, proper motion kept):`, rvRadialRejectedSample)
      : []),
    ...(velocityClampedSample.length > 0
      ? block(`  velocity clamped (>${VELOCITY_SANITY_CEILING_KM_S} km/s, zeroed as artifacts):`, velocityClampedSample)
      : []),
    ...block(
      `  velocity above escape (>${GALACTIC_ESCAPE_VELOCITY_KM_S} km/s, kept + tracked) — `
        + `sample (first ${velocityAboveEscapeSample.length}):`,
      velocityAboveEscapeSample,
    ),
  ].join('\n');
}
