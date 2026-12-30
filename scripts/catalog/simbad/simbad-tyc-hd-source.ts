// SIMBAD's TYC → HD attributions with the curated corrections applied, declared.

import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { defineSource } from '../../util/sources/source';
import { applySimbadTycHdCorrections, parseTyc2HdCorrectionsTsv } from '../classic-ids/crossed-hd/crossed-hd-pure';
import { TYC2_HD_CORRECTIONS } from '../classic-ids/crossed-hd/tyc2-hd-corrections-source';
import { parseSimbadTycHdTsv } from './simbad-tyc-hd-parse';

export const SIMBAD_TYC_HD = defineSource({
  file: DATA_FILES.simbadTycHd,
  hint: 'Re-run `pnpm run refresh:simbad-tyc-hd`.',
  members: [TYC2_HD_CORRECTIONS],
  parse: (input) => {
    const [corrections] = input.members;
    return applySimbadTycHdCorrections(
      parseSimbadTycHdTsv(input.text(), input),
      parseTyc2HdCorrectionsTsv(corrections.text(), corrections),
      corrections,
    );
  },
});
