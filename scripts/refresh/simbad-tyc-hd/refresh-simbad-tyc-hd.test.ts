import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { declareOutputs } from '../../util/emit-artifacts';
import { REPO_ROOT, isLfsPointerFile } from '../../util/paths';
import { readTable } from '../../util/tsv/table-pure';
import { replayedTable } from '../simbad/simbad-test-fixtures';
import { tycho2Request } from '../tycho2/tycho2-pure';
import { TYC_HD, tycHdPull } from './simbad-tyc-hd-pure';
import { tycHdFake } from './simbad-tyc-hd-replay-pure';

const COMMITTED = resolve(REPO_ROOT, DATA_FILES.simbadTycHd);

describe.skipIf(isLfsPointerFile(COMMITTED))('the committed simbad_tyc_hd.tsv', () => {
  it('replays through the pull, over the TYCs it says were asked, to its own bytes', async () => {
    const committed = readFileSync(COMMITTED, 'utf8');
    const from = { file: DATA_FILES.simbadTycHd, columns: Object.values(TYC_HD), hint: 'Replay a committed TYC → HD pull.' };
    const asked = [...readTable(from, committed)].map((row) => row.raw(TYC_HD.tyc));
    const request = { request: tycho2Request(asked, []), requestFrom: [] };
    const replayed = await replayedTable((file) => tycHdPull(declareOutputs({ tycHd: file }), request), tycHdFake(committed, DATA_FILES.simbadTycHd));
    expect(replayed === committed).toBe(true);
  });
});
