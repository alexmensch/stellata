// A published file kept on disk until its table lands, its checksum settled before anything reads it. See README.md#the-download-is-kept-until-the-table-lands.

import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';

import { retryAfterMs } from '../../util/retry-after';
import { askedWait, assertFileAnswered, withRetry, type TapClientDeps } from '../pull/tap-pure';
import type { PublishedFile } from './wide-binaries-pure';

const RETRY_DELAYS_MS = [5_000, 30_000, 120_000];
const DOWNLOAD_TIMEOUT_MS = 60 * 60_000;

/** `url`'s body streamed to `to`, from the start again after a network failure, a 5xx or a 429. */
export const downloadFile = (
  url: string, to: string, deps: Pick<TapClientDeps, 'sleep' | 'now' | 'log'>, get: typeof fetch = fetch,
): Promise<void> => withRetry(async () => {
  const response = await get(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  const waitMs = retryAfterMs(response.headers.get('retry-after'));
  assertFileAnswered(url, { status: response.status, askedWait: waitMs === undefined ? undefined : askedWait(waitMs, deps.now()) });
  await pipeline(Readable.fromWeb(response.body as ReadableStream), createWriteStream(to));
}, () => RETRY_DELAYS_MS, deps);

/** Leaves the published file at `path`, by `download` where none is kept; one with another checksum is deleted and throws. */
export async function keepDownload(
  path: string, { url, md5 }: Pick<PublishedFile, 'url' | 'md5'>, download: (to: string) => Promise<void>, log: (line: string) => void,
): Promise<void> {
  if (existsSync(path)) log(`reading the download kept at ${path}`);
  else {
    log(`downloading ${url}`);
    mkdirSync(dirname(path), { recursive: true });
    await download(`${path}.part`);
    renameSync(`${path}.part`, path);
  }
  const hash = createHash('md5');
  for await (const chunk of createReadStream(path)) hash.update(chunk as Uint8Array);
  const received = hash.digest('hex');
  if (received !== md5) {
    rmSync(path);
    throw new Error(`${url}: md5 ${received}, not the published ${md5}: a damaged download, or the record changed. Deleted; run it again`);
  }
}
