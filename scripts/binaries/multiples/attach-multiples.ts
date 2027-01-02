// Stage 6: the multiples.tsv records, kept pairs then standalone components, and the counts it completes. See README.md.

import { PAIR_SOURCES } from '../../../src/catalogue-interface/declarations';
import type { BailerJonesIndex } from '../../catalog/distance/refinement/distance-overrides-pure';
import { fold, prefixed } from '../../util/counts/tally-pure';
import { pairLabel } from '../build-log-pure';
import type { Stage3Result } from '../astrometry/attach-astrometry';
import { componentKey, type ComponentKey } from '../component-tokens-pure';
import type { LitIndices } from '../components/component-light';
import type { ReferenceCatalogs } from '../load/reference-catalogs';
import { A_VIA, ASTROMETRY_VIA, ORBIT_ROLES, PHOTOMETRY_VIA, Q_VIA, SPECT_VIA, type MultiplesRecord } from '../multiples-record-pure';
import { keeps } from '../optical/witnesses-pure';
import type { Stage5Result } from '../optical/attach-optical';
import { orbitOf, type Stage4Result } from '../orbits/attach-orbits';
import { sidePlacements, type SystemPlacement } from '../placement/placement-pure';
import { componentIdentifierStars } from '../identifier-stars/identifier-stars-pure';
import { componentSourceLetters, type DecomposedPair } from '../resolve/components-pure';
import { anchorBindings, type SystemAnchor } from './anchor-binding-pure';
import { computeAnchorOffsets } from './anchor-offsets-pure';
import { pairRows, standaloneRow, type MassRead } from './multiples-rows-pure';

export interface Stage6Result {
  /** Two per kept, placed pair in Stage 3's order, then one per standalone component. */
  readonly rows: readonly MultiplesRecord[];
  /** Each pair `rows` carries, in its order; every other judged pair never reaches the file. */
  readonly placed: readonly DecomposedPair[];
  /** Each kept pair with no position: they never reach the file. */
  readonly droppedNoPosition: readonly DecomposedPair[];
  /** `<wds_id><components>` of each pair whose magnitudes the MSC filled. */
  readonly mscMagFills: readonly string[];
  /** Every row, in `rows` order, with the mass Stage 6 read for it; null where it read none. */
  readonly massReads: ReadonlyMap<MultiplesRecord, MassRead | null>;
  /** Each system with a kept pair: its anchor, the candidates it outranked, and whether promotion can anchor on it. */
  readonly anchors: ReadonlyMap<string, SystemAnchor>;
}

export function attachStage6(
  stage3: Stage3Result, stage4: Stage4Result, stage5: Stage5Result, placement: SystemPlacement,
  reference: Pick<ReferenceCatalogs, 'simbadWdsXids'> & { readonly indices: LitIndices; readonly bailerJones: BailerJonesIndex },
): Stage6Result {
  const { indices, bailerJones } = reference;
  const anchors = computeAnchorOffsets(stage3.pairs, stage5.optical, indices.msc);
  const ctx = { indices, anchors, letters: componentSourceLetters(stage3.pairs), starsOf: componentIdentifierStars(stage3.pairs), closestCompanion: stage3.closestCompanion, placement, bailerJones };
  const massReads = new Map<MultiplesRecord, MassRead | null>();
  const droppedNoPosition: DecomposedPair[] = [];
  const mscMagFills: string[] = [];
  const emitted = new Set<ComponentKey>();
  const placed: DecomposedPair[] = [];
  for (const p of stage3.pairs) {
    if (!keeps(stage5.optical.get(p)!)) continue;
    const built = pairRows(
      p, stage3.astrometry.get(p)!, orbitOf(stage4, p), sidePlacements(placement, p), ctx,
    );
    if (built === null) {
      droppedNoPosition.push(p);
      continue;
    }
    placed.push(p);
    const [primary, secondary] = built.rows;
    massReads.set(Object.freeze(primary), built.masses.primary);
    massReads.set(Object.freeze(secondary), built.masses.secondary);
    if (built.mscMags) mscMagFills.push(pairLabel(p));
    emitted.add(componentKey(p.pair.wdsId, p.primary.component));
    emitted.add(componentKey(p.pair.wdsId, p.secondary.component));
  }
  for (const [key, xid] of reference.simbadWdsXids) {
    if (!emitted.has(key)) massReads.set(Object.freeze(standaloneRow(xid, ctx)), null);
  }
  return Object.freeze({
    rows: Object.freeze([...massReads.keys()]),
    placed: Object.freeze(placed),
    droppedNoPosition: Object.freeze(droppedNoPosition),
    mscMagFills: Object.freeze(mscMagFills),
    massReads,
    anchors: anchorBindings(anchors, placed),
  });
}

const PRESENCE = ['populated', 'empty'] as const;

function populated(rows: readonly MultiplesRecord[], value: (r: MultiplesRecord) => unknown): number {
  return fold(PRESENCE, rows, (r) => (value(r) === null ? 'empty' : 'populated')).populated;
}

export function stage6Counts(result: Stage6Result) {
  const { rows } = result;
  return {
    msc_pair_mags_filled: result.mscMagFills.length,
    multiples_rows_emitted: rows.length,
    multiples_astrometry_system_inherited: fold(ASTROMETRY_VIA, rows, (r) => r.astrometryVia).system_inherited,
    multiples_standalone_emitted: fold(ORBIT_ROLES, rows, (r) => r.orbitRole).standalone,
    multiples_hd_populated: populated(rows, (r) => r.hd),
    multiples_sep_arcsec_populated: populated(rows, (r) => r.sepArcsec),
    multiples_pa_deg_populated: populated(rows, (r) => r.paDeg),
    multiples_sep_pa_epoch_populated: populated(rows, (r) => r.sepPaEpochJd),
    multiples_dmag_populated: populated(rows, (r) => r.dmag),
    multiples_orbit_q_populated: populated(rows, (r) => (r.orbitVia === 'none' ? null : r.q)),
    ...prefixed('pair_source_', fold(PAIR_SOURCES, rows.flatMap((r) => (r.orbitRole === 'primary' ? [r.pairSource] : [])), (s) => s)),
    ...prefixed('a_via_', fold(A_VIA, rows, (r) => r.aVia)),
    ...prefixed('q_via_', fold(Q_VIA, rows, (r) => r.qVia)),
    ...prefixed('photometry_', fold(PHOTOMETRY_VIA, rows, (r) => r.photometryVia)),
    ...prefixed('spect_', fold(SPECT_VIA, rows, (r) => r.spectVia)),
  };
}

export type Stage6Counts = ReturnType<typeof stage6Counts>;
