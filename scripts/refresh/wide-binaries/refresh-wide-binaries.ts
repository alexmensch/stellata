// refresh:wide-binaries — every pair of El-Badry 2021's wide-binary catalogue with its chance-alignment ratio, off the author's own release. See README.md.

import { createReadStream, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createGunzip } from 'node:zlib';

import { reportService } from '../../util/answered-by';
import { emitArtifacts } from '../../util/emit-artifacts';
import { REPO_ROOT } from '../../util/paths';
import { LIVE } from '../pull/pull';
import { downloadFile, keepDownload } from './kept-download';
import { WIDE_BINARIES_OUTPUTS } from './wide-binaries-outputs';
import { CATALOG_FILE, describeWideBinaries, wideBinariesTable } from './wide-binaries-pure';

const OUT = WIDE_BINARIES_OUTPUTS.files.pairs;
/** README.md#the-download-is-kept-until-the-table-lands */
const KEPT = resolve(REPO_ROOT, `${OUT}.ckpt`, `${CATALOG_FILE.md5}.fits.gz`);

export const describe = () => describeWideBinaries();

export async function main(): Promise<void> {
  await keepDownload(KEPT, CATALOG_FILE, (to) => downloadFile(CATALOG_FILE.url, to, LIVE), LIVE.log);
  const { text, checks } = await wideBinariesTable(OUT, createReadStream(KEPT).compose(createGunzip()));
  emitArtifacts({ outputs: WIDE_BINARIES_OUTPUTS, files: { pairs: text }, checks });
  reportService(CATALOG_FILE.service);
  rmSync(dirname(KEPT), { recursive: true });
}
