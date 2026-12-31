import { describe, expect, it } from 'vitest';

import { fitsBytes } from './fits-fixture';
import { streamFitsRows } from './fits-stream';

const FILE = fitsBytes(
  [{ name: 'id', form: 'K' }, { name: 'flux', form: 'E' }, { name: 'name', form: '4A' }, { name: 'r', form: 'D', tdisp: 'F8.2' }],
  [[5076493465171096704n, 1.5, 'a', 2.6895535968095087e-8], [2n, 0, 'b', null], [3n, 0, 'c', 1.7]],
);

async function* chunked(bytes: Uint8Array, size: number): AsyncGenerator<Uint8Array> {
  for (let at = 0; at < bytes.length; at += size) yield bytes.subarray(at, at + size);
}

async function rows(bytes: Uint8Array, size: number, columns: readonly string[]): Promise<(string | null)[][]> {
  const out: (string | null)[][] = [];
  for await (const row of streamFitsRows(chunked(bytes, size), columns)) out.push(row);
  return out;
}

describe('streamFitsRows', () => {
  it.each([1, 7, 2880, 4096, FILE.length])('reads the named columns in the order asked, as stored, whatever the chunks (%i bytes)', async (size) => {
    expect(await rows(FILE, size, ['r', 'id'])).toEqual([['2.6895535968095087e-08', '5076493465171096704'], [null, '2'], ['1.7', '3']]);
  });

  it('throws on a file cut inside its rows or its header, and on an empty one', async () => {
    await expect(rows(FILE.subarray(0, 5760 + 30), 4096, ['id'])).rejects.toThrow('ended after 1 of 3 rows');
    await expect(rows(FILE.subarray(0, 3000), 4096, ['id'])).rejects.toThrow('end inside the table header');
    await expect(rows(new Uint8Array(0), 4096, ['id'])).rejects.toThrow('an empty file');
  });

  it('throws on a file with no table and on a column the table lacks', async () => {
    await expect(rows(fitsBytes(null), 4096, ['id'])).rejects.toThrow('no table');
    await expect(rows(FILE, 4096, ['parallax'])).rejects.toThrow('no column parallax');
  });
});
