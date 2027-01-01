import { describe, expect, it } from 'vitest';

import { QUIET_DEPS } from './recorded-reply';
import { reportRefusedMirrors } from './refused-mirrors';
import { PROBE_TIMEOUT_MS, SIMBAD, VIZIER, pullArchive, textReply, type HttpReply, type TapArchive } from './tap-pure';

async function linesFor(answer: HttpReply, archive: TapArchive = SIMBAD) {
  const lines: string[] = [];
  const urls: string[] = [];
  const reported: string[] = [];
  await reportRefusedMirrors(archive, {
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

const newest = (cell: string): HttpReply => textReply(200, 'text/csv', `newest\n${cell}\n`);

describe('reportRefusedMirrors', () => {
  it('asks only the refused mirror, and never reports it as a pull\'s answer', async () => {
    const { urls, reported } = await linesFor(newest('"2026-04-22"'));
    expect(urls.every((url) => url.startsWith('https://simbad.idia.ac.za/'))).toBe(true);
    expect(reported).toEqual([]);
  });

  it.each([
    ['2026-04-22', /still refused/],
    ['2026-10-13', /still refused/],
    ['2026-10-14', /may be verified now/],
    ['2027-03-01', /may be verified now/],
    ['', /answered "".*still refused/],
    ['soon', /answered "soon".*still refused/],
  ])('newest record "%s"', async (date, expected) => {
    const { lines } = await linesFor(newest(`"${date}"`));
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
    await reportRefusedMirrors(SIMBAD, {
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

describe('pullArchive', () => {
  it('leaves out refused mirrors only', () => {
    expect(pullArchive(SIMBAD).mirrors.map((m) => m.name)).toEqual(['SIMBAD-CDS', 'SIMBAD-Harvard']);
    expect(pullArchive(VIZIER).mirrors).toEqual(VIZIER.mirrors);
  });

  it('throws when every mirror is refused', () => {
    const refused = SIMBAD.mirrors.filter((m) => typeof m.standing !== 'string');
    expect(() => pullArchive({ ...SIMBAD, mirrors: [refused[0]] })).toThrow(/every mirror/);
  });
});
