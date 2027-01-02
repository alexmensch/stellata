// The multiplicity stage's derived count block, its log lines, and each record's multiplicity status. See README.md.

import {
  MULTIPLICITY_RESOLVED, MULTIPLICITY_SINGLE, MULTIPLICITY_UNRESOLVED,
} from '../../../src/catalog-format/record/catalog-pure';
import type { EclipsingCounts } from '../companions/eclipsing-pair/eclipsing-pairs';
import type { SystemMembershipCounts } from '../system-membership/system-membership-pure';
import { codeCount } from '../lineage/reason-codes/reason-codes-pure';
import type { Sorted } from '../record/record-phase';
import { MULTIPLICITY_CODES, type MultiplicityCounts } from './multiplicity-lineage-pure';

/** The multiplicity counts no row of the stage states — pairs, groups, systems, the status byte's tallies, the no-record companions' and the eclipsing companions' — filed beside its folded codes; system membership's share is ../system-membership/README.md#counts. */
export type MultiplicityDerivedCounts = MultiplicityPassCounts & EclipsingCounts & SystemMembershipCounts;

/** The flag, CCDM and status passes' share of the block. */
export type MultiplicityPassCounts = {
  /** `inferBinaries` companion assignments. */
  binaryPairs: number;
  /** Pairs where both stars chose each other (the geometric claim). */
  binaryMutualPairs: number;
  /** Total CCDM systems in the source TSV. */
  ccdmGroups: number;
  /** CCDM systems resolved against catalog records. */
  ccdmResolved: number;
  /** Catalog records carrying a multiples.tsv component designation
   *  (`cl`/`cp` on their SearchEntry) — the WDS root's naming anchor plus
   *  the letter, which both the display-name composer and the
   *  "<system> <letter>" search aliases build from. */
  componentDesignations: number;
  /** Records backed by a resolved multiples.tsv member row —
   *  multiplicityStatus = MULTIPLICITY_RESOLVED. */
  multiplicityResolved: number;
  /** Records SIMBAD flags as multiple (otype '**') with no resolved
   *  multiples.tsv member row — multiplicityStatus =
   *  MULTIPLICITY_UNRESOLVED (spectroscopic binaries, 64 Vir class). */
  multiplicityUnresolved: number;
};

/** Each record's multiplicity_status byte (README.md#multiplicity-status), and how many took each non-single value. */
export function multiplicityStatuses(
  records: Sorted<{ readonly gaiaSourceId: string | null }>,
  resolvedMembers: ReadonlySet<number>,
  isSimbadMultiple: (gaiaSourceId: string) => boolean,
): { status: Uint8Array; counts: Pick<MultiplicityDerivedCounts, 'multiplicityResolved' | 'multiplicityUnresolved'> } {
  const status = new Uint8Array(records.length);
  for (const idx of resolvedMembers) status[idx] = MULTIPLICITY_RESOLVED;
  let multiplicityUnresolved = 0;
  for (let i = 0; i < records.length; i++) {
    if (status[i] !== MULTIPLICITY_SINGLE) continue;
    const sourceId = records[i].gaiaSourceId;
    if (sourceId !== null && isSimbadMultiple(sourceId)) {
      status[i] = MULTIPLICITY_UNRESOLVED;
      multiplicityUnresolved++;
    }
  }
  return { status, counts: { multiplicityResolved: resolvedMembers.size, multiplicityUnresolved } };
}

export function multiplicitySummary(counts: MultiplicityCounts, derived: MultiplicityPassCounts & SystemMembershipCounts): string {
  const n = codeCount(MULTIPLICITY_CODES, counts);
  const d = derived;
  const systemRecords = n('system.wds') + n('system.ccdm') + n('system.geometric');
  return `multiplicity: ${d.binaryPairs} companion assignments, ${d.binaryMutualPairs} mutual pairs; `
    + `CCDM ${d.ccdmGroups} systems → ${d.ccdmResolved} resolved in catalog, ${n('primary.ccdm')} new primaries flagged, `
    + `${n('primary.optical')} suppressed as optical doubles; wings on ${n('primary.pair-variable')} pair variables `
    + `and ${n('primary.renderable-companion')} renderable-companion primaries; ${d.componentDesignations} component designations; `
    + `${d.multiplicityResolved} resolved, ${d.multiplicityUnresolved} unresolved (SIMBAD '**', nothing resolved)\n`
    + `  system membership: ${d.systems} systems over ${systemRecords} records (WDS ${d.systemsWithWds}, CCDM ${d.systemsWithCcdm}, `
    + `geometric ${d.systemsWithGeometric}); WDS ids set aside ${n('system.wds-identity')} on identity, ${n('system.wds-ambiguous')} ambiguous, `
    + `${n('system.wds-token-conflict')} token conflicts; ${n('system.ccdm-optical')} optical CCDM members, `
    + `${d.systemGeometricLentDropped} geometric pairs dropped on a lent distance; no-record companions: ${d.companionEclipsingPartner} eclipsing or ellipsoidal, `
    + `${d.companionSimbadMultiple} SIMBAD multiple, ${d.companionCcdm} CCDM`;
}
