// refresh:wide-binaries — every pair of El-Badry 2021's wide-binary catalogue with its chance-alignment ratio, off the author's own release. See README.md.

import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import { createGunzip } from 'node:zlib';

import { reportService } from '../../util/answered-by';
import { emitArtifacts } from '../../util/emit-artifacts';
import { REPO_ROOT } from '../../util/paths';
import { WIDE_BINARIES_OUTPUTS } from './wide-binaries-outputs';
import { CATALOG_FILE, describeWideBinaries, wideBinariesTable } from './wide-binaries-pure';

const DOWNLOAD_TIMEOUT_MS = 60 * 60_000;
const OUT = WIDE_BINARIES_OUTPUTS.files.pairs;
/** README.md#the-download-is-kept-until-the-table-lands */
const KEPT = resolve(REPO_ROOT, `${OUT}.ckpt`, `${CATALOG_FILE.md5}.fits.gz`);

async function download(url: string): Promise<void> {
  console.log(`downloading ${url}`);
  const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!response.ok || response.body === null) throw new Error(`${url}: HTTP ${response.status}`);
  mkdirSync(dirname(KEPT), { recursive: true });
  await pipeline(Readable.fromWeb(response.body as ReadableStream), createWriteStream(`${KEPT}.part`));
  renameSync(`${KEPT}.part`, KEPT);
}

export const describe = () => describeWideBinaries();

export async function main(): Promise<void> {
  if (existsSync(KEPT)) console.log(`reading the download kept at ${KEPT}`);
  else await download(CATALOG_FILE.url);
  const { text, checksum, checks } = await wideBinariesTable(OUT, createReadStream(KEPT), (bytes) => Readable.from(bytes).compose(createGunzip()));
  if (checksum.kind === 'fail') rmSync(KEPT);
  emitArtifacts({ outputs: WIDE_BINARIES_OUTPUTS, files: { pairs: text }, checks: [checksum, ...checks] });
  reportService(CATALOG_FILE.service);
  rmSync(dirname(KEPT), { recursive: true });
}
