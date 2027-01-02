import { describe, expect, it } from 'vitest';

import {
  MULTIPLICITY_RESOLVED, MULTIPLICITY_SINGLE, MULTIPLICITY_UNRESOLVED,
} from '../../../src/catalog-format/record/catalog-pure';
import { codeCount } from '../lineage/reason-codes/reason-codes-pure';
import { MULTIPLICITY_CODES, type MultiplicityCounts } from './multiplicity-lineage-pure';
import { multiplicityStatuses, multiplicitySummary } from './multiplicity-stage-pure';
import { enterPhase } from '../record/record-phase';

describe('multiplicityStatuses', () => {
  it('marks resolved members first, then SIMBAD multiples among the rest', () => {
    const records = [{ gaiaSourceId: '1' }, { gaiaSourceId: '2' }, { gaiaSourceId: null }, { gaiaSourceId: '4' }];
    const multiple = new Set(['1', '2']);
    const { status, counts } = multiplicityStatuses(enterPhase('sorted', records), new Set([0]), (id) => multiple.has(id));
    expect([...status]).toEqual([MULTIPLICITY_RESOLVED, MULTIPLICITY_UNRESOLVED, MULTIPLICITY_SINGLE, MULTIPLICITY_SINGLE]);
    expect(counts).toEqual({ multiplicityResolved: 1, multiplicityUnresolved: 1 });
  });
});

describe('multiplicitySummary', () => {
  it('states every derived count, and the codes\' beside them', () => {
    const counts = Object.fromEntries(MULTIPLICITY_CODES.live.map((code, i) => [code, 100 + i])) as MultiplicityCounts;
    const n = codeCount(MULTIPLICITY_CODES, counts);
    expect(multiplicitySummary(counts, {
      binaryPairs: 1, binaryMutualPairs: 2, ccdmGroups: 3, ccdmResolved: 4, componentDesignations: 9, multiplicityResolved: 10,
      multiplicityUnresolved: 11, systemWdsIdentityGated: 12, systemWdsAmbiguous: 13, systemWdsTokenConflicts: 14, systems: 15,
      systemsWithWds: 16, systemsWithCcdm: 17, systemsWithGeometric: 18, systemGeometricLentDropped: 19,
      companionEclipsingPartner: 20, companionSimbadMultiple: 21, companionCcdm: 22,
    })).toBe(
      `multiplicity: 1 companion assignments, 2 mutual pairs; CCDM 3 systems → 4 resolved in catalog, ${n('primary.ccdm')} new primaries flagged, `
        + `${n('primary.optical')} suppressed as optical doubles; wings on ${n('primary.pair-variable')} pair variables and `
        + `${n('primary.renderable-companion')} renderable-companion primaries; 9 component designations; 10 resolved, 11 unresolved (SIMBAD '**', nothing resolved)\n`
        + `  system membership: 15 systems over ${n('system.wds') + n('system.ccdm') + n('system.geometric')} records (WDS 16, CCDM 17, geometric 18); `
        + `WDS shared records 12 identity-gated, 13 ambiguous, 14 token conflicts; ${n('system.ccdm-optical')} optical CCDM members, `
        + '19 geometric pairs dropped on a lent distance; no-record companions: 20 eclipsing or ellipsoidal, 21 SIMBAD multiple, 22 CCDM',
    );
  });
});
