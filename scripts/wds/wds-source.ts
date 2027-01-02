// The WDS summary, declared.

import { defineSource } from '../util/sources/source';
import { parseWdsSumm, WDS_HINT, wdsPairRowKey, type WdsPair } from './wds-pure';

export const WDS_SUMM = defineSource({
  file: 'data/wds/wds_summ.txt',
  hint: WDS_HINT,
  rowKey: wdsPairRowKey('wds'),
  parse: (input): WdsPair[] => parseWdsSumm(input.text(), WDS_SUMM),
});
