// The built pair ends hold README.md#the-sidecar-and-how-a-component-resolves; self-skips without a built catalogue.

import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { BUILD_FILES } from '../../../../src/catalog-format/pipeline-outputs/build-files';
import { canonicalCompLetter, composeSyntheticId } from '../../../binaries/component-tokens-pure';
import { ownStarGaia, ownStarHip } from '../../../binaries/identifier-stars/identifier-stars-pure';
import { readMultiplesTsv } from '../multiples-row';
import { CATALOG_PAIR_ENDS } from './catalog-pair-ends-source';
import { CATALOG_ROW_INDEX_MAP } from './catalog-row-index-map-source';
import { distinctEnds } from './pair-resolution-pure';

const skip = !existsSync(BUILD_FILES.catalogPairEnds) || !existsSync(BUILD_FILES.catalogRowIndexMap);

/** Pairs whose primary stands on the record its copied identifier names, by why. */
const PRIMARY_ON_DONOR = {
  'the donor\'s record is the blend that holds it': [
    '02511+6025-Ab1,Ab2', '05250-0249-Ab1,Ab2', '05353-0523-Bb,Bc', '05353-0523-Bb,Bd', '09527-7933-Ab1,Ab2',
  ],
  'the record on the shared HIP is the primary itself': ['23328-1651-BC'],
  'the parent component has no record, so it stands on another star': ['03194+4304-Ba,Bb'],
} as const;

describe.skipIf(skip)('built pair ends', () => {
  /** Pairs whose `role` end is a record only another star's identifier, copied or contested, names; a primary's only in a pair of two records. */
  function onDonor(role: 'primary' | 'secondary'): string[] {
    const { byGaia, byHip, bySynth } = CATALOG_ROW_INDEX_MAP.read();
    const ends = CATALOG_PAIR_ENDS.read().pairs;
    const rows = readMultiplesTsv();
    const primaryComp = new Map(rows.filter((r) => r.orbitRole === 'primary').map((r) => [r.systemId, r.comp]));
    return rows.filter((r) => {
      const pair = ends.get(r.systemId);
      if (r.orbitRole !== role || pair === undefined || pair[role] === null || (role === 'primary' && !distinctEnds(pair))) return false;
      const comp = role === 'primary' ? r.comp : canonicalCompLetter(primaryComp.get(r.systemId)!, r.comp);
      const recordsOf = (gaia: string | null, hip: number | null) => [gaia === null ? undefined : byGaia[gaia], hip === null ? undefined : byHip[`${hip}`]];
      const end = pair[role]!;
      return recordsOf(r.gaiaSourceId, r.hip).includes(end) && !recordsOf(ownStarGaia(r), ownStarHip(r)).includes(end) && bySynth[composeSyntheticId(r.systemId, comp)] !== pair[role];
    }).map((r) => r.systemId).sort();
  }

  it('reach no companion through another star\'s Gaia source or HIP', () => {
    expect(onDonor('secondary')).toEqual([]);
  });

  it('stand a primary on another star\'s record only where named', () => {
    expect(onDonor('primary')).toEqual(Object.values(PRIMARY_ON_DONOR).flat().sort());
  });
});
