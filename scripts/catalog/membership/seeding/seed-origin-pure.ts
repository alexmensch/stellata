// seedOrigins: the primary's row a seeded record is founded on, as its lineage origin key. See README.md#the-origin-of-a-seed.

import { lookupGlieseOwnRow } from '../../gliese-parse-pure';
import { normaliseGjKey } from '../../simbad/simbad-namespace-ladder-pure';
import { CNS5_SUN, type PrimaryIndex, type PrimaryTables } from '../../primaries/primaries-index-pure';
import type { OriginKeys } from '../membership-lineage-pure';
import type { SeedRow } from './seed-rows-pure';

export type SeedOriginOf = (row: Pick<SeedRow, 'tyc' | 'hip' | 'gl' | 'by'>) => string;

export function seedOrigins(
  { gliese }: Pick<PrimaryTables, 'gliese'>, { cns5ByOwnKey }: Pick<PrimaryIndex, 'cns5ByOwnKey'>, keys: OriginKeys,
): SeedOriginOf {
  return ({ tyc, hip, gl, by }) => {
    if (by === 'sun') return keys.cns5(CNS5_SUN);
    if (tyc !== '') return keys.tycho2(tyc);
    if (hip !== '') return keys.i239(Number(hip));
    const census = cns5ByOwnKey.get(normaliseGjKey(gl) ?? '');
    if (census !== undefined) return keys.cns5(census.cns5);
    const printed = lookupGlieseOwnRow(gliese, gl);
    if (printed !== null) return keys.v70a(printed.ref.row);
    throw new Error(`seeding: no primary row founds the record of "${gl}"`);
  };
}
