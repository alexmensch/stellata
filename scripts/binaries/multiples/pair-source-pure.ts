// The catalogue that first listed a pair, read off its founding row. See README.md#what-each-column-carries.

import { PAIR_SOURCES } from '../../../src/catalogue-interface/declarations';
import { GAIA_NSS } from '../../catalog/sources/gaia-nss-source';
import { sourceRowRefText } from '../../util/sources/row-ref-pure';
import { ORB6 } from '../../wds/orb6-source';
import type { WdsPair } from '../../wds/wds-pure';
import { WDS_SUMM } from '../../wds/wds-source';
import { MSC_ORBITS } from '../load/msc-source';
import type { PairSource } from '../multiples-record-pure';

const FOUNDING_TABLE: Record<PairSource, { readonly rowKey: { readonly id: string } }> = {
  wds: WDS_SUMM, orb6: ORB6, msc: MSC_ORBITS, gaia_nss: GAIA_NSS,
};

/** Throws on a pair founded by a row of any other table. */
export function pairSourceOf({ origin }: Pick<WdsPair, 'origin'>): PairSource {
  const source = PAIR_SOURCES.find((s) => FOUNDING_TABLE[s].rowKey.id === origin.source.rowKey.id);
  if (source === undefined) throw new Error(`pair ${sourceRowRefText(origin)}: its founding row is of no catalogue that lists pairs`);
  return source;
}
