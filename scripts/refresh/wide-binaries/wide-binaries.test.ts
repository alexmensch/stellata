import { createHash } from 'node:crypto';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { lfsContentReadable, REPO_ROOT } from '../../util/paths';
import { fitsBytes } from '../pull/fits/fits-fixture';
import { committedText } from '../pull/recorded-reply';
import { CATALOG_FILE, CATALOG_ROWS, describeWideBinaries, WIDE_BINARIES_TABLE, wideBinariesTable } from './wide-binaries-pure';

/** The spot pair's row, and one that sorts before it. */
const SPOT = [5076493465171096704n, 5076493465169359744n, 2.6895535968095087e-8] as const;
const FILE = fitsBytes(
  [{ name: 'parallax1', form: 'D' }, { name: 'source_id1', form: 'K' }, { name: 'source_id2', form: 'K' }, { name: 'R_chance_align', form: 'D' }],
  [[1, ...SPOT], [2, 594595272471808n, 594599568167552n, 1.7]],
);
const PUBLISHED = { ...CATALOG_FILE, md5: createHash('md5').update(FILE).digest('hex') };
const TWO_ROWS = { ...WIDE_BINARIES_TABLE, band: { min: 2, max: 2 } };

async function* whole(bytes: Uint8Array): AsyncGenerator<Uint8Array> {
  yield bytes;
}

const table = (published = PUBLISHED, spec = TWO_ROWS) => wideBinariesTable('wide.tsv', whole(FILE), (bytes) => bytes, published, spec);

describe('the run', () => {
  it('keeps every pair and its two sources and ratio, whatever the ratio, in source order', async () => {
    const { text, checksum, checks } = await table();
    expect(text).toBe([
      'source_id_1\tsource_id_2\tchance_alignment_ratio', '594595272471808\t594599568167552\t1.7',
      '5076493465171096704\t5076493465169359744\t2.6895535968095087e-08', '',
    ].join('\n'));
    expect([checksum, ...checks].map((c) => c.kind)).toEqual(['pass', 'pass', 'pass']);
  });

  it('fails a file whose checksum is not the published one, and one short of the catalogue', async () => {
    expect((await table(CATALOG_FILE)).checksum.kind).toBe('fail');
    expect((await table(PUBLISHED, WIDE_BINARIES_TABLE)).checks.map((c) => c.kind)).toEqual(['fail', 'pass']);
  });

  it('describes the file, its checksum and the columns, and reads nothing else', () => {
    const { query, services, ...rest } = describeWideBinaries();
    expect(JSON.parse(query)).toMatchObject({ url: CATALOG_FILE.url, md5: CATALOG_FILE.md5 });
    expect(services).toEqual(['zenodo.org']);
    expect(rest).toEqual({ release: CATALOG_FILE.release });
  });
});

it.runIf(lfsContentReadable(join(REPO_ROOT, DATA_FILES.wideBinaries)))('the committed table holds the whole catalogue and its spot pair', () => {
  const text = committedText(DATA_FILES.wideBinaries);
  expect(text.split('\n')).toHaveLength(CATALOG_ROWS + 2);
  expect(text).toContain(`\n${SPOT[0]}\t${SPOT[1]}\t2.6895535968095087e-08\n`);
});
