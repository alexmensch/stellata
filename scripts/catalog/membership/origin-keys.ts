// ORIGIN_KEYS: each membership record's origin SourceRowRef, from the declarations of the rows that found it. See ../lineage/identity/README.md.

import { sourceRowRef, sourceRowRefText } from '../../util/sources/row-ref-pure';
import { CNS5 } from '../classic-ids/cns5-source';
import { tyc2HdRowKey } from '../classic-ids/tyc2-hd-row-key';
import { GLIESE } from '../gliese-source';
import { HIP_PHOTOMETRY } from '../photometry/hip-photometry-source';
import { TYCHO2 } from '../tycho2-source';
import { MAGNITUDE_PULL } from './magnitude-term/magnitude-pull-source';
import type { OriginKeys } from './membership-lineage-pure';

export const ORIGIN_KEYS: OriginKeys = {
  tycho2: (tyc) => sourceRowRefText(sourceRowRef(TYCHO2, tyc)),
  tyc2Hd: tyc2HdRowKey,
  i239: (hip) => sourceRowRefText(sourceRowRef(HIP_PHOTOMETRY, hip)),
  cns5: (id) => sourceRowRefText(sourceRowRef(CNS5, id)),
  v70a: (key) => sourceRowRefText(sourceRowRef(GLIESE, key)),
  gaia: (sourceId) => sourceRowRefText(sourceRowRef(MAGNITUDE_PULL, sourceId)),
};
