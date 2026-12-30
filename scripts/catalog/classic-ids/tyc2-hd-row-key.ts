// tyc2HdRowKey: a Tycho-2 → HD row's key, from the declaration of the file that states it. See crossed-hd/README.md#crossed-hd-numbers.

import { sourceRowRef, sourceRowRefText } from '../../util/sources/row-ref-pure';
import type { Tyc2HdRowId } from './classic-ids-parse';
import { TYC2_HD_CORRECTIONS } from './crossed-hd/tyc2-hd-corrections-source';
import { TYC2_HD } from './tyc2-hd-source';

const STATED_IN = { iv25: TYC2_HD, hd_extension: TYC2_HD_CORRECTIONS, hd_rekeyed: TYC2_HD_CORRECTIONS } as const;

export const tyc2HdRowKey = ({ tyc, statedBy }: Tyc2HdRowId): string => sourceRowRefText(sourceRowRef(STATED_IN[statedBy], tyc));
