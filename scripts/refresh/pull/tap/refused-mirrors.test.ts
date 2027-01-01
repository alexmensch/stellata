import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { lfsContentReadable } from '../../../util/paths';
import { QUIET_DEPS } from '../recorded-reply';
import { highestCommitted, reportRefusedMirrors } from './refused-mirrors';
import { PROBE_TIMEOUT_MS, SIMBAD, VIZIER, isRefused, pullArchive, textReply, type HttpReply, type TapArchive } from './tap-pure';

let dir: string;
let archive: TapArchive;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'refused-'));
  const files = ['a.tsv', 'b.tsv'].map((name) => join(dir, name));
  writeFileSync(files[0], 'simbad_oid\tsp_type\n7\tG2V\n900\tK0\n');
  writeFileSync(files[1], 'wds_id\tsimbad_oid\n00001+0001\t1000\n00002+0002\t\n');
  const [main, ...rest] = SIMBAD.mirrors.map((m) => (isRefused(m) ? { ...m, standing: { ...m.standing, committed: { files, column: 'simbad_oid' } } } : m));
  archive = { ...SIMBAD, mirrors: [main, ...rest] };
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

async function linesFor(answer: HttpReply, asked: TapArchive = archive) {
  const lines: string[] = [];
  const urls: string[] = [];
  const reported: string[] = [];
  await reportRefusedMirrors(asked, {
    ...QUIET_DEPS,
    log: (line) => { lines.push(line); },
    report: (service) => { reported.push(service); },
    transport: async (url, form) => {
      urls.push(url);
      return form ? answer : textReply(200, 'text/xml', '<capabilities/>');
    },
  });
  return { lines, urls, reported };
}

const newest = (oid: string): HttpReply => textReply(200, 'text/csv', `newest_oid,newest_date\n${oid},"2026-04-22"\n`);

describe('reportRefusedMirrors', () => {
  it('asks only the refused mirror, and never reports it as a pull\'s answer', async () => {
    const { urls, reported } = await linesFor(newest('999'));
    expect(urls.every((url) => url.startsWith('https://simbad.idia.ac.za/'))).toBe(true);
    expect(reported).toEqual([]);
  });

  it.each([
    ['999', /object 999, newest record 2026-04-22; .*object 1000, so it is older and still refused/],
    ['1000', /object 1000, newest record 2026-04-22; .*worth checking/],
    ['1001', /worth checking/],
    ['', /answered "".*still refused/],
    ['many', /answered "many".*still refused/],
  ])('highest object "%s"', async (oid, expected) => {
    const { lines } = await linesFor(newest(oid));
    expect(lines.at(-1)).toMatch(expected);
  });

  it('says so when the mirror does not answer', async () => {
    const { lines } = await linesFor(textReply(504, 'text/html', 'Gateway Time-out'));
    expect(lines.at(-1)).toMatch(/SIMBAD-IDIA: did not say how new its copy is.*504/);
  });

  it.each([
    ['silent', () => { throw new DOMException('timed out', 'TimeoutError'); }],
    ['busy', () => textReply(503, 'text/html', 'TAP service too busy')],
  ] as const)('asks a %s mirror once, on the short timeout', async (_, answer) => {
    const timeouts: number[] = [];
    await reportRefusedMirrors(archive, {
      ...QUIET_DEPS,
      report: () => {},
      transport: async (_url, form, timeoutMs) => {
        if (!form) return textReply(200, 'text/xml', '<capabilities/>');
        timeouts.push(timeoutMs);
        return answer();
      },
    });
    expect(timeouts).toEqual([PROBE_TIMEOUT_MS]);
  });

  it('is silent for an archive with no refused mirror', async () => {
    expect((await linesFor(newest('x'), VIZIER)).lines).toEqual([]);
  });
});

describe('highestCommitted', () => {
  const { committed } = SIMBAD.mirrors.filter(isRefused)[0].standing;

  it.skipIf(!committed.files.every(lfsContentReadable))('reads every committed SIMBAD table, and finds objects past IDIA\'s 28408265', () => {
    expect(committed.files.length).toBe(7);
    for (const file of committed.files) expect(highestCommitted({ ...committed, files: [file] }), file).toBeGreaterThan(28_408_265);
  });

  it('throws where no table holds a number', () => {
    const empty = join(dir, 'empty.tsv');
    writeFileSync(empty, 'simbad_oid\n');
    expect(() => highestCommitted({ files: [empty], column: 'simbad_oid' })).toThrow(/no simbad_oid/);
  });
});

describe('pullArchive', () => {
  it('leaves out refused mirrors only', () => {
    expect(pullArchive(SIMBAD).mirrors.map((m) => m.name)).toEqual(['SIMBAD-CDS', 'SIMBAD-Harvard']);
    expect(pullArchive(VIZIER).mirrors).toEqual(VIZIER.mirrors);
  });

  it('throws when every mirror is refused', () => {
    const refused = SIMBAD.mirrors.filter(isRefused);
    expect(() => pullArchive({ ...SIMBAD, mirrors: [refused[0]] })).toThrow(/every mirror/);
  });
});
