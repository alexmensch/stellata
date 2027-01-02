import { describe, expect, it } from 'vitest';

import { GCVS } from '../../catalog/parse/gcvs/gcvs-source';
import { sourceRowRef } from '../../util/sources/row-ref-pure';
import { orb6Entry, wdsPair } from '../../wds/wds-fixture';
import { mscOrbit } from '../load/load-fixture';
import { nssRow } from '../orbits/nss-fixture';
import { pairSourceOf } from './pair-source-pure';

describe('pairSourceOf', () => {
  it('names the catalogue each founding table belongs to', () => {
    const origins = [wdsPair().origin, orb6Entry().origin, mscOrbit().origin, nssRow().origin];
    expect(origins.map((origin) => pairSourceOf({ origin }))).toEqual(['wds', 'orb6', 'msc', 'gaia_nss']);
  });

  it('throws on a row of a table that lists no pairs', () => {
    expect(() => pairSourceOf({ origin: sourceRowRef(GCVS, 'R And') })).toThrow(/gcvs:R And: its founding row is of no catalogue that lists pairs/);
  });
});
