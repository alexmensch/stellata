// CLASSIC_ID_KEYS: each designation row's key, from the declaration of the catalogue row it reads. See README.md#classic-id-lineage.

import { sourceRowRef, sourceRowRefText } from '../../util/sources/row-ref-pure';
import { GAIA_HIP_XMATCH } from '../parse/gaia-hip-xmatch-source';
import { BSC5 } from './bsc5-source';
import type { ClassicIdKeys } from './classic-id-lineage-pure';
import { CNS5 } from './cns5-source';
import { CROSS_INDEX } from './cross-index-source';
import { tyc2HdRowKey } from './tyc2-hd-row-key';

export const CLASSIC_ID_KEYS: ClassicIdKeys = {
  tyc2Hd: tyc2HdRowKey,
  hipXmatch: (hip) => sourceRowRefText(sourceRowRef(GAIA_HIP_XMATCH, hip)),
  iv27a: (hd) => sourceRowRefText(sourceRowRef(CROSS_INDEX, hd)),
  v50: (hr) => sourceRowRefText(sourceRowRef(BSC5, hr)),
  cns5: (id) => sourceRowRefText(sourceRowRef(CNS5, id)),
};
