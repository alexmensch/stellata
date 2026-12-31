import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

import { QUIET_DEPS } from '../pull/recorded-reply';
import { downloadFile, keepDownload } from './kept-download';

const PACKED = gzipSync('a table');
const PUBLISHED = { url: 'https://example.org/table.gz', md5: createHash('md5').update(PACKED).digest('hex') };

describe('downloadFile', () => {
  const folder = mkdtempSync(join(tmpdir(), 'download-'));
  const to = join(folder, 'table.gz');
  afterAll(() => rmSync(folder, { recursive: true }));
  const answering = (...statuses: number[]) => {
    const asked: string[] = [];
    const get = (async (url: string) => {
      asked.push(url);
      return new Response(new Uint8Array(PACKED), { status: statuses[asked.length - 1] });
    }) as typeof fetch;
    return { asked, get };
  };

  it('asks again after a 5xx and a 429, then writes the body', async () => {
    const { asked, get } = answering(503, 429, 200);
    await downloadFile(PUBLISHED.url, to, QUIET_DEPS, get);
    expect(asked).toHaveLength(3);
    expect(readFileSync(to).equals(PACKED)).toBe(true);
  });

  it('asks once where it is refused', async () => {
    const { asked, get } = answering(403);
    await expect(downloadFile(PUBLISHED.url, to, QUIET_DEPS, get)).rejects.toThrow(`${PUBLISHED.url}: HTTP 403`);
    expect(asked).toHaveLength(1);
  });
});

describe('keepDownload', () => {
  let folder: string;
  let kept: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'kept-'));
    kept = join(folder, 'ckpt', 'table.gz');
  });
  afterEach(() => rmSync(folder, { recursive: true }));

  const keep = (body: Uint8Array) => keepDownload(kept, PUBLISHED, async (to) => writeFileSync(to, body), () => {});

  it('downloads once, then reads the kept file', async () => {
    await keep(PACKED);
    await keepDownload(kept, PUBLISHED, () => Promise.reject(new Error('asked again')), () => {});
    expect(readFileSync(kept).equals(PACKED)).toBe(true);
  });

  it('deletes a file cut short, naming both checksums, so the next run downloads it', async () => {
    await expect(keep(PACKED.subarray(0, 12))).rejects.toThrow(`not the published ${PUBLISHED.md5}`);
    expect(existsSync(kept)).toBe(false);
    await keep(PACKED);
    expect(existsSync(kept)).toBe(true);
  });

  it('keeps nothing of a download that fails part-way', async () => {
    await expect(keepDownload(kept, PUBLISHED, async (to) => {
      writeFileSync(to, 'half');
      throw new Error('dropped');
    }, () => {})).rejects.toThrow('dropped');
    expect(existsSync(kept)).toBe(false);
  });
});
