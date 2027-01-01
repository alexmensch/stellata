import { describe, expect, it } from 'vitest';

import { fitsBytes } from './fits/fits-fixture';
import { QUIET_DEPS } from './recorded-reply';
import { askedWait, LONGEST_ASKED_WAIT_MS, TapOverflow, TapQueueFull, TapRefused, TapTransient } from './retry/retry-pure';
import {
  PROBE_TIMEOUT_MS, GAIA, QUERY_TIMEOUT_MS, SIMBAD, VIZIER, csvText, readAsuTsv, hardRowLimit, mirrorAdql, mirrorForms, queryStatus, readCsv, tapClient, textReply,
  type AsuQuery, type HttpReply, type TapArchive, type Transport,
} from './tap-pure';

const ARI_CAPABILITIES = `<capabilities><capability><outputLimit>
  <default unit="row">100000</default>
  <hard unit="row">10000000</hard>
</outputLimit></capability></capabilities>`;

const ARI_UNKNOWN_COLUMN = `<?xml version="1.0" encoding="utf-8"?>
<VOTABLE version="1.4"><RESOURCE type="results">
<INFO name="QUERY_STATUS" value="ERROR">Incorrect ADQL query: 1 unresolved identifiers: nosuchcol [l.1 c.15 - l.1 c.24]!
  - Unknown column "nosuchcol" !</INFO>
<INFO name="PROVIDER" value="ARI">ARI's TAP access to the Gaia Archive.</INFO>
</RESOURCE></VOTABLE>`;

const csv = (body: string): HttpReply => textReply(200, 'text/csv;charset=UTF-8', body);
const capabilities = (hard: number | null): HttpReply =>
  textReply(200, 'text/xml', hard === null ? '<capabilities/>' : `<outputLimit><hard unit="row">${hard}</hard></outputLimit>`);
const fits = (bytes: Uint8Array): HttpReply => ({ status: 200, contentType: 'application/fits', body: bytes });
const rowsCsv = (n: number): string => ['id', ...Array.from({ length: n }, (_, i) => String(i))].join('\n');

/** A reply as a fake service gives it: `retryAfterMs` becomes a wait asked for on the fake clock. */
type FakeReply = HttpReply & { readonly retryAfterMs?: number };

interface Call { readonly url: string; readonly timeoutMs: number; readonly form?: URLSearchParams }

function fake(answer: (call: Call) => FakeReply | Error) {
  const calls: Call[] = [];
  let clockMs = 0;
  const transport: Transport = async (url, form, timeoutMs) => {
    calls.push({ url, timeoutMs, form });
    const reply = answer({ url, timeoutMs, form });
    if (reply instanceof Error) throw reply;
    return reply.retryAfterMs === undefined ? reply : { ...reply, askedWait: askedWait(reply.retryAfterMs, clockMs) };
  };
  const reported: string[] = [];
  const sleeps: number[] = [];
  const logged: string[] = [];
  const client = (archive: TapArchive) => tapClient(archive, {
    ...QUIET_DEPS, transport, report: (s) => reported.push(s), now: () => clockMs, sleep: async (ms) => { sleeps.push(ms); clockMs += ms; },
    log: (line) => logged.push(line),
  });
  const syncCalls = () => calls.filter((c) => c.url.endsWith('/sync'));
  return { calls, syncCalls, reported, sleeps, logged, client };
}

describe('readCsv', () => {
  it('reads an empty cell as null and a quoted cell whole', () => {
    expect(readCsv('oid,main_id,rv\n5035770,"LEDA  157356, b",\n', 1, 't')).toEqual({
      columns: ['oid', 'main_id', 'rv'],
      rows: [['5035770', 'LEDA  157356, b', null]],
    });
  });

  it('passes exactly the limit and refuses one row more', () => {
    expect(readCsv(rowsCsv(3), 3, 't').rows).toHaveLength(3);
    expect(() => readCsv(rowsCsv(4), 3, 't')).toThrow(TapOverflow);
  });
});

describe('queryStatus and hardRowLimit', () => {
  it('lifts the archive message from a VOTable error body', () => {
    expect(queryStatus(ARI_UNKNOWN_COLUMN)).toEqual({
      value: 'ERROR',
      message: 'Incorrect ADQL query: 1 unresolved identifiers: nosuchcol [l.1 c.15 - l.1 c.24]! - Unknown column "nosuchcol" !',
    });
    expect(queryStatus('<INFO name="QUERY_STATUS" value="OVERFLOW"/>')).toEqual({ value: 'OVERFLOW', message: '' });
  });

  it('reads the hard row cap, and none when the mirror declares none', () => {
    expect(hardRowLimit(ARI_CAPABILITIES)).toBe(10_000_000);
    expect(hardRowLimit('<capabilities/>')).toBeNull();
  });
});

describe('tapClient', () => {
  it.each([['Gaia', GAIA], ['SIMBAD', SIMBAD]] as const)(
    '%s: a truncated answer raises, and no other mirror is asked',
    async (_, archive) => {
      const { client, syncCalls } = fake(({ url }) => (url.endsWith('/capabilities') ? capabilities(null) : csv(rowsCsv(6))));
      await expect(client(archive).query({ adql: 'SELECT id FROM t' }, 5)).rejects.toThrow(TapOverflow);
      expect(syncCalls()).toHaveLength(1);
      expect(syncCalls()[0].form?.get('MAXREC')).toBe('6');
      expect(syncCalls()[0].form?.get('FORMAT')).toBe('csv');
    },
  );

  it('VizieR: asks CDS for FITS, and a truncated answer raises without asking CfA', async () => {
    const asu = { source: 't', columns: [{ archive: 'ID', name: 'id' }], constraints: {} };
    const { client, calls, syncCalls } = fake(({ url }) => (url.endsWith('/capabilities') ? capabilities(null)
      : fits(fitsBytes([{ name: 'id', form: 'J' }], Array.from({ length: 6 }, (_, i) => [i])))));
    await expect(client(VIZIER).query({ adql: 'SELECT id FROM t', asu }, 5)).rejects.toThrow(TapOverflow);
    expect(syncCalls()[0].form?.get('FORMAT')).toBe('fits');
    expect(calls.some((c) => c.url.includes('cfa'))).toBe(false);
  });

  it('VizieR: falls back from CDS to CfA, then IDIA, then China-VO', async () => {
    const asu = { source: 't', columns: [{ archive: 'ID', name: 'id' }], constraints: {} };
    const hosts = ['tapvizier.u-strasbg.fr', 'vizier.cfa.harvard.edu', 'vizier.idia.ac.za', 'vizier.china-vo.org'];
    for (const [down, service] of ['CDS', 'CfA', 'IDIA', 'China-VO'].entries()) {
      const { client, calls, reported } = fake(({ url }) => {
        if (hosts.indexOf(new URL(url).host) < down) return new Error('connect ETIMEDOUT');
        if (url.endsWith('/capabilities')) return capabilities(null);
        return url.includes('/asu-tsv') ? textReply(200, 'text/tab-separated-values', 'ID\n \n--\n 1\n\n') : fits(fitsBytes([{ name: 'ID', form: 'J' }], [[1]]));
      });
      const { result } = await client(VIZIER).query({ adql: 'SELECT "ID" AS id FROM "t"', asu }, 5);
      expect(result.rows).toEqual([['1']]);
      expect([...new Set(calls.map((c) => new URL(c.url).host))]).toEqual(hosts.slice(0, down + 1));
      expect(reported).toEqual([service]);
    }
  });

  it('skips a mirror whose hard cap cannot hold limit + 1', async () => {
    const { client, syncCalls, reported } = fake(({ url }) => {
      if (url.endsWith('/capabilities')) return capabilities(url.includes('esac') ? 50_000 : 10_000_000);
      return csv(rowsCsv(2));
    });
    await client(GAIA).query({ adql: 'Q' }, 60_000);
    expect(syncCalls().map((c) => c.url)).toEqual(['https://gaia.ari.uni-heidelberg.de/tap/sync']);
    expect(reported).toEqual(['ARI-sync']);
  });

  it('falls back past a mirror whose /capabilities fails, whatever its status', async () => {
    const { client, syncCalls, reported } = fake(({ url }) => {
      if (url.includes('esac') && url.endsWith('/capabilities')) return textReply(404, 'text/html', '<html>not found</html>');
      return url.endsWith('/capabilities') ? capabilities(null) : csv(rowsCsv(1));
    });
    await client(GAIA).query({ adql: 'Q' }, 10);
    expect(syncCalls().map((c) => c.url)).toEqual(['https://gaia.ari.uni-heidelberg.de/tap/sync']);
    expect(reported).toEqual(['ARI-sync']);
  });

  it('refuses when no mirror can hold limit + 1', async () => {
    const { client, syncCalls } = fake(() => capabilities(1_000));
    await expect(client(GAIA).query({ adql: 'Q' }, 1_000)).rejects.toThrow(/no mirror returns 1001 rows/);
    expect(syncCalls()).toHaveLength(0);
  });

  it('retries an overloaded mirror, falls back, and asks the answering mirror first from then on', async () => {
    const { client, syncCalls, reported } = fake(({ url }) => {
      if (url.endsWith('/capabilities')) return capabilities(null);
      return url.includes('esac') ? textReply(503, 'text/html', '<html>Server overloaded</html>') : csv(rowsCsv(1));
    });
    const gaia = client(GAIA);
    await gaia.query({ adql: 'Q1' }, 10);
    expect(syncCalls().filter((c) => c.url.includes('esac'))).toHaveLength(GAIA.retryDelaysMs.length + 1);
    await gaia.query({ adql: 'Q2' }, 10);
    expect(syncCalls().at(-1)?.url).toContain('heidelberg');
    expect(syncCalls().filter((c) => c.url.includes('esac'))).toHaveLength(GAIA.retryDelaysMs.length + 1);
    expect(reported).toEqual(['ARI-sync', 'ARI-sync']);
  });

  it('reports an HTML error page by its text, not its markup', async () => {
    const page = '<html><head><style>body { color: black; }</style></head><body><li><b>Message: </b>Server overloaded</li></body></html>';
    const { client } = fake(({ url }) => (
      url.endsWith('/capabilities') ? capabilities(null) : textReply(503, 'text/html', page)
    ));
    await expect(client({ ...GAIA, mirrors: [GAIA.mirrors[0]] }).query({ adql: 'Q' }, 10)).rejects.toThrow('ESA-sync: HTTP 503, Message: Server overloaded');
  });

  it('ESA\'s per-user job limit (429) is transient: retried, then the next mirror', async () => {
    const queueFull = '<VOTABLE><RESOURCE type="results"><INFO name="QUERY_STATUS" value="ERROR">User (anonymous) has reached the maximum number of jobs allowed per user in the queue (50). Please wait until this queue gets released.</INFO></RESOURCE></VOTABLE>';
    const { client, syncCalls, reported } = fake(({ url }) => {
      if (url.endsWith('/capabilities')) return capabilities(null);
      return url.includes('esac') ? textReply(429, 'application/xml', queueFull) : csv(rowsCsv(1));
    });
    await client(GAIA).query({ adql: 'Q' }, 10);
    expect(syncCalls().filter((c) => c.url.includes('esac'))).toHaveLength(GAIA.retryDelaysMs.length + 1);
    expect(reported).toEqual(['ARI-sync']);
  });

  describe('ESA\'s sync queue is full (503)', () => {
    const QUEUE_FULL = textReply(503, 'text/html', '<html><body><h1>SERVICE ERROR - 503</h1><h2>Description</h2><ul><li><b>Action: </b>Handling request</li><li><b>Message: </b>Server overloaded: synchronous job rejected due to maximum number of synchronous queued jobs (150) reached. Please, try again later.</li></ul></body></html>');
    const OVERLOADED = textReply(503, 'text/html', '<html>Server overloaded</html>');
    const MINUTE_MS = 60_000;
    const QUEUE_DELAYS = GAIA.queueFullDelaysMs!;
    const esaAnswers = (replies: HttpReply[]) => fake(({ url }) => {
      if (url.endsWith('/capabilities')) return capabilities(null);
      return url.includes('esac') ? replies.shift() ?? csv(rowsCsv(1)) : csv(rowsCsv(1));
    });

    it('is ridden out for ten minutes before the next mirror is asked', async () => {
      const { client, syncCalls, sleeps, logged, reported } = esaAnswers(Array<HttpReply>(1_000).fill(QUEUE_FULL));
      await client(GAIA).query({ adql: 'Q' }, 10);
      expect(sleeps).toEqual(QUEUE_DELAYS);
      expect(logged.filter((line) => line.includes('retrying for'))).toEqual([expect.stringMatching(/^  ESA-sync: HTTP 503, .*queued jobs \(150\) reached.*: retrying for up to 12 minutes$/)]);
      expect(sleeps.reduce((a, b) => a + b, 0)).toBe(10 * MINUTE_MS + 2_000);
      expect(syncCalls().filter((c) => c.url.includes('esac'))).toHaveLength(11);
      expect(reported).toEqual(['ARI-sync']);
    });

    it('is asked again after pauses that grow to two minutes', () => {
      expect(QUEUE_DELAYS.map((ms) => ms / 1_000)).toEqual([2, 4, 8, 16, 32, 60, 120, 120, 120, 120]);
    });

    it('is told apart however much page text comes before the message', async () => {
      const page = `<html><p>${'Service notice. '.repeat(40)}</p>${new TextDecoder().decode(QUEUE_FULL.body)}</html>`;
      const { client, sleeps } = esaAnswers([textReply(503, 'text/html', page), ...Array<HttpReply>(5).fill(QUEUE_FULL)]);
      await client(GAIA).query({ adql: 'Q' }, 10);
      expect(sleeps).toEqual(QUEUE_DELAYS.slice(0, 6));
    });

    it('ends the pull with ARI\'s error when ARI is down too', async () => {
      const { client, syncCalls, sleeps, reported } = fake(({ url }) => {
        if (url.endsWith('/capabilities')) return capabilities(null);
        return url.includes('esac') ? QUEUE_FULL : textReply(503, 'text/html', '<html>503 Service Unavailable</html>');
      });
      await expect(client(GAIA).query({ adql: 'Q' }, 10)).rejects.toThrow('ARI-sync: HTTP 503');
      expect(sleeps).toEqual([...QUEUE_DELAYS, 30_000]);
      expect(syncCalls().filter((c) => c.url.includes('heidelberg'))).toHaveLength(2);
      expect(reported).toEqual([]);
    });

    it('answers at ESA once the queue takes the job', async () => {
      const { client, sleeps, reported } = esaAnswers(Array<HttpReply>(7).fill(QUEUE_FULL));
      await client(GAIA).query({ adql: 'Q' }, 10);
      expect(sleeps).toEqual(QUEUE_DELAYS.slice(0, 7));
      expect(reported).toEqual(['ESA-sync']);
    });

    it('is retried as any other failure by an archive with no delays for it', async () => {
      const { client, sleeps } = esaAnswers(Array<HttpReply>(1_000).fill(QUEUE_FULL));
      await client({ ...GAIA, queueFullDelaysMs: undefined }).query({ adql: 'Q' }, 10);
      expect(sleeps).toEqual(GAIA.retryDelaysMs);
    });

    it('leaves a mirror with delays of its own on them', async () => {
      const { client, sleeps } = fake(({ url }) => (url.endsWith('/capabilities') ? capabilities(null) : QUEUE_FULL));
      await expect(client({ ...GAIA, mirrors: [GAIA.mirrors[1]] }).query({ adql: 'Q' }, 10)).rejects.toThrow(TapQueueFull);
      expect(sleeps).toEqual(GAIA.mirrors[1].retryDelaysMs);
    });

    it('leaves any other failure the archive\'s own delays, on its own count', async () => {
      const other = esaAnswers(Array<HttpReply>(1_000).fill(OVERLOADED));
      await other.client(GAIA).query({ adql: 'Q' }, 10);
      expect(other.sleeps).toEqual([2_000, 4_000, 8_000, 16_000]);

      const mixed = esaAnswers([...Array<HttpReply>(6).fill(QUEUE_FULL), ...Array<HttpReply>(1_000).fill(OVERLOADED)]);
      await mixed.client(GAIA).query({ adql: 'Q' }, 10);
      expect(mixed.sleeps).toEqual([...QUEUE_DELAYS.slice(0, 6), ...GAIA.retryDelaysMs]);
      expect(mixed.reported).toEqual(['ARI-sync']);
    });
  });

  describe('SIMBAD\'s TAP service is too busy (503)', () => {
    const simbadError = (message: string): HttpReply =>
      textReply(503, 'text/xml', `<VOTABLE><RESOURCE type="results"><INFO name="QUERY_STATUS" value="ERROR">${message}</INFO></RESOURCE></VOTABLE>`);
    const TOO_BUSY = simbadError('TAP service too busy! No connection available for the moment. You should try later or create an asynchronous query');
    const harvardOnly: TapArchive = { ...SIMBAD, mirrors: [SIMBAD.mirrors[1]] };
    const refusedWith = (reply: HttpReply, times: number) => {
      let left = times;
      return fake(({ url }) => {
        if (url.endsWith('/capabilities')) return capabilities(null);
        return left-- > 0 ? reply : csv(rowsCsv(1));
      });
    };

    it('is waited out on SIMBAD\'s full-queue delays, then given up on', async () => {
      const { client, sleeps, reported } = refusedWith(TOO_BUSY, 1_000);
      await expect(client(harvardOnly).query({ adql: 'Q' }, 10)).rejects.toThrow(TapQueueFull);
      expect(SIMBAD.queueFullDelaysMs).toBe(GAIA.queueFullDelaysMs);
      expect(sleeps).toEqual(SIMBAD.queueFullDelaysMs);
      expect(reported).toEqual([]);
    });

    it('answers once a connection is free', async () => {
      const { client, sleeps, reported } = refusedWith(TOO_BUSY, 5);
      await client(harvardOnly).query({ adql: 'Q' }, 10);
      expect(sleeps).toEqual(SIMBAD.queueFullDelaysMs!.slice(0, 5));
      expect(reported).toEqual(['SIMBAD-Harvard']);
    });

    it('is waited out at Harvard before IDIA is asked, when CDS is gone', async () => {
      const { client, syncCalls, sleeps, reported } = fake(({ url }) => {
        if (url.includes('unistra')) return textReply(404, 'text/html', '<html>not found</html>');
        if (url.endsWith('/capabilities')) return capabilities(null);
        return url.includes('harvard') ? TOO_BUSY : csv(rowsCsv(1));
      });
      await client(SIMBAD).query({ adql: 'Q' }, 10);
      expect(sleeps).toEqual([...SIMBAD.retryDelaysMs, ...SIMBAD.queueFullDelaysMs!]);
      expect(syncCalls().at(-1)?.url).toBe('https://simbad.idia.ac.za/simbad/sim-tap/sync');
      expect(reported).toEqual(['SIMBAD-IDIA']);
    });

    it('is waited out on /capabilities too', async () => {
      let left = 5;
      const { client, sleeps, reported } = fake(({ url }) => {
        if (!url.endsWith('/capabilities')) return csv(rowsCsv(1));
        return left-- > 0 ? TOO_BUSY : capabilities(null);
      });
      await client(harvardOnly).query({ adql: 'Q' }, 10);
      expect(sleeps).toEqual(SIMBAD.queueFullDelaysMs!.slice(0, 5));
      expect(reported).toEqual(['SIMBAD-Harvard']);
    });

    it('is told apart from any other 503, which keeps the archive\'s own delays', async () => {
      const { client, sleeps } = refusedWith(simbadError('Service temporarily unavailable'), 1_000);
      const refusal = client(harvardOnly).query({ adql: 'Q' }, 10);
      await expect(refusal).rejects.toThrow(TapTransient);
      await expect(refusal).rejects.not.toBeInstanceOf(TapQueueFull);
      expect(sleeps).toEqual([1_000, 2_000, 4_000]);
    });
  });

  describe('refusals of both kinds in turn', () => {
    const BUSY = textReply(503, 'text/html', '<html>Server overloaded</html>');
    const FULL = textReply(503, 'text/html', '<html>maximum number of synchronous queued jobs (150) reached</html>');
    const interleaved = (fullEvery: number, retryAfterMs?: number) => {
      let asked = 0;
      return fake(({ url }) => {
        if (url.endsWith('/capabilities')) return capabilities(null);
        if (!url.includes('esac')) return csv(rowsCsv(1));
        asked++;
        return { ...(asked % fullEvery === 0 ? FULL : BUSY), retryAfterMs };
      });
    };

    it('use up one count of tries each: a full queue does not refill the other', async () => {
      const { client, sleeps, syncCalls } = interleaved(5);
      await client(GAIA).query({ adql: 'Q' }, 10);
      expect(sleeps).toEqual([2_000, 4_000, 8_000, 16_000, 2_000]);
      expect(syncCalls().filter((c) => c.url.includes('esac'))).toHaveLength(6);
    });

    it('share one limit on the waits a Retry-After asks for', async () => {
      const { client, sleeps } = interleaved(2, 250_000);
      await client(GAIA).query({ adql: 'Q' }, 10);
      expect(sleeps).toEqual([250_000, 250_000]);
    });
  });

  describe('a Retry-After header', () => {
    const askingFor = (retryAfterMs: number, status = 503): FakeReply => ({ ...textReply(status, 'text/html', '<html>busy</html>'), retryAfterMs });
    const esaSync = (reply: FakeReply) => fake(({ url }) => {
      if (url.endsWith('/capabilities')) return capabilities(null);
      return url.includes('esac') ? reply : csv(rowsCsv(1));
    });

    it('lengthens a wait shorter than it, each logged, and leaves a longer one', async () => {
      const { client, sleeps, logged } = esaSync(askingFor(10_000));
      await client(GAIA).query({ adql: 'Q' }, 10);
      expect(sleeps).toEqual([10_000, 10_000, 10_000, 16_000]);
      expect(logged.filter((line) => line.includes('as it asks'))).toEqual(
        Array(3).fill('  ESA-sync: HTTP 503, busy (asks for no request for 10 s): waiting 10 s, as it asks'),
      );
    });

    it('is honoured by /capabilities too', async () => {
      const { client, sleeps } = fake(({ url }) => {
        if (url.endsWith('/capabilities')) return url.includes('esac') ? askingFor(30_000) : capabilities(null);
        return csv(rowsCsv(1));
      });
      await client(GAIA).query({ adql: 'Q' }, 10);
      expect(sleeps).toEqual(Array<number>(4).fill(30_000));
    });

    it('past ten minutes in all moves on to the next mirror, never asking sooner than it said', async () => {
      const once = esaSync(askingFor(LONGEST_ASKED_WAIT_MS + 1));
      await once.client(GAIA).query({ adql: 'Q' }, 10);
      expect(once.sleeps).toEqual([]);
      expect(once.syncCalls().filter((c) => c.url.includes('esac'))).toHaveLength(1);
      expect(once.reported).toEqual(['ARI-sync']);
      expect(once.logged).toEqual(['  ESA-sync unavailable: ESA-sync: HTTP 503, busy (asks for no request for 601 s)']);
      const adding = esaSync(askingFor(250_000));
      await adding.client(GAIA).query({ adql: 'Q' }, 10);
      expect(adding.sleeps).toEqual([250_000, 250_000]);
    });
  });

  describe('a mirror left for a Retry-After it could not wait out', () => {
    const thenAriFails = (retryAfterMs: number) => {
      let ariUp = true;
      const run = fake(({ url }) => {
        if (url.endsWith('/capabilities')) return capabilities(null);
        if (url.includes('esac')) return { ...textReply(503, 'text/html', '<html>busy</html>'), retryAfterMs };
        return ariUp ? csv(rowsCsv(1)) : textReply(503, 'text/html', '<html>down</html>');
      });
      const gaia = run.client(GAIA);
      const secondQuery = async () => {
        await gaia.query({ adql: 'Q1' }, 10);
        ariUp = false;
        return gaia.query({ adql: 'Q2' }, 10);
      };
      return { ...run, secondQuery, esaCalls: () => run.syncCalls().filter((c) => c.url.includes('esac')).length };
    };

    it('is not asked by the next query before the time it gave, and says what is left of it', async () => {
      const { secondQuery, esaCalls, sleeps } = thenAriFails(3_600_000);
      await expect(secondQuery()).rejects.toThrow('ESA-sync: HTTP 503, busy (asks for no request for 3570 s)');
      expect(sleeps).toEqual([30_000]);
      expect(esaCalls()).toBe(1);
    });

    it('keeps its class, so a full queue keeps its own delays', () => {
      const full = new TapQueueFull('full', askedWait(10_000, 0));
      expect(full.stillAsking(4_000)).toBeInstanceOf(TapQueueFull);
      expect(full.stillAsking(4_000)?.askedWait).toEqual({ forMs: 6_000, untilMs: 10_000 });
      expect(full.stillAsking(10_000)).toBeUndefined();
      expect(new TapQueueFull('full').stillAsking(0)).toBeUndefined();
    });

    it('is asked by the next query once what is left of that time fits the limit', async () => {
      const { secondQuery, esaCalls, sleeps } = thenAriFails(LONGEST_ASKED_WAIT_MS + 10_000);
      await expect(secondQuery()).rejects.toThrow('ESA-sync: HTTP 503');
      expect(sleeps).toEqual([30_000, LONGEST_ASKED_WAIT_MS - 20_000]);
      expect(esaCalls()).toBe(2);
    });
  });

  it('a network failure is transient too', async () => {
    const { client, reported } = fake(({ url }) => {
      if (url.endsWith('/capabilities')) return capabilities(null);
      return url.includes('unistra') ? new Error('connect ETIMEDOUT') : csv(rowsCsv(1));
    });
    await client(SIMBAD).query({ adql: 'Q' }, 10);
    expect(reported).toEqual(['SIMBAD-Harvard']);
  });

  it('falls back past a mirror whose /sync answers a page of its own on a 4xx', async () => {
    const { client, reported } = fake(({ url }) => {
      if (url.endsWith('/capabilities')) return capabilities(null);
      return url.includes('idia') ? csv(rowsCsv(1)) : textReply(404, 'text/html', '<html>not found</html>');
    });
    await client(SIMBAD).query({ adql: 'Q' }, 10);
    expect(reported).toEqual(['SIMBAD-IDIA']);
  });

  it('asks a mirror silent on /capabilities once, on the short timeout, and gives a query the long one', async () => {
    const { client, calls, reported } = fake(({ url }) => {
      if (url.includes('unistra')) return Object.assign(new Error('timed out'), { name: 'TimeoutError' });
      return url.endsWith('/capabilities') ? capabilities(null) : csv(rowsCsv(1));
    });
    await client(SIMBAD).query({ adql: 'Q' }, 10);
    expect(calls.map((c) => [new URL(c.url).host, c.timeoutMs])).toEqual([
      ['simbad.cds.unistra.fr', PROBE_TIMEOUT_MS],
      ['simbad.cfa.harvard.edu', PROBE_TIMEOUT_MS],
      ['simbad.cfa.harvard.edu', QUERY_TIMEOUT_MS],
    ]);
    expect(reported).toEqual(['SIMBAD-Harvard']);
  });

  it('asks an ASU mirror silent on its first row once, on the short timeout, before the next one', async () => {
    const asu = { source: 't', columns: [{ archive: 'ID', name: 'id' }], constraints: {} };
    const { client, calls, reported } = fake(({ url }) => {
      if (!url.includes('china-vo')) return Object.assign(new Error('timed out'), { name: 'TimeoutError' });
      return url.includes('/asu-tsv') ? textReply(200, 'text/tab-separated-values', 'ID\n \n--\n 1\n\n') : fits(fitsBytes([{ name: 'ID', form: 'J' }], [[1]]));
    });
    await client(VIZIER).query({ adql: 'Q', asu }, 5);
    expect(calls.map((c) => [new URL(c.url).host, new URL(c.url).searchParams.get('-out.max'), c.timeoutMs])).toEqual([
      ['tapvizier.u-strasbg.fr', null, PROBE_TIMEOUT_MS],
      ['vizier.cfa.harvard.edu', '1', PROBE_TIMEOUT_MS],
      ['vizier.idia.ac.za', '1', PROBE_TIMEOUT_MS],
      ['vizier.china-vo.org', '1', PROBE_TIMEOUT_MS],
      ['vizier.china-vo.org', '6', QUERY_TIMEOUT_MS],
      ['vizier.china-vo.org', '6', QUERY_TIMEOUT_MS],
    ]);
    expect(reported).toEqual(['China-VO']);
  });

  it('a query fault fails at once, with the archive\'s own message, on either status', async () => {
    for (const status of [400, 500]) {
      const { client, syncCalls } = fake(({ url }) => (
        url.endsWith('/capabilities') ? capabilities(null) : textReply(status, 'application/xml', ARI_UNKNOWN_COLUMN)
      ));
      await expect(client(GAIA).query({ adql: 'SELECT nosuchcol FROM gaiadr3.gaia_source' }, 10)).rejects.toThrow(TapRefused);
      expect(syncCalls()).toHaveLength(1);
    }
  });

  describe('FITS and ASU', () => {
    const ARCHIVE: TapArchive = {
      mirrors: [
        { name: 'TAP', protocol: 'tap', verified: true, url: 'https://tap.example/tap' },
        { name: 'ASU', protocol: 'asu', verified: true, url: 'https://asu.example/viz-bin' },
      ],
      format: 'fits',
      retryDelaysMs: [0],
      quote: (id) => `"${id}"`,
    };
    const ASU: AsuQuery = {
      source: 'IV/27A/catalog',
      columns: [{ archive: 'HD', name: 'hd' }, { archive: 'Fl', name: 'flamsteed' }, { archive: 'RA(ICRS)', name: 'ra' }],
      constraints: { HD: '1..800' },
    };
    const QUERY = { adql: 'SELECT "HD" AS hd, "Fl" AS flamsteed, "RA(ICRS)" AS ra FROM "IV/27A/catalog"', asu: ASU };
    type Row = readonly [number, number | null, number];
    const binfits = (rows: readonly Row[]) => fits(fitsBytes(
      [{ name: 'HD', form: 'J', tnull: -2147483648 }, { name: 'Fl', form: 'I', tnull: -32768 }, { name: 'RA_ICRS_', form: 'D', tdisp: 'F12.8' }, { name: 'recno', form: 'J' }],
      rows.map(([hd, fl, ra], i) => [hd, fl ?? 0, ra, i + 1]),
    ));
    const tsvText = (rows: readonly Row[], header = 'HD\tFl\tRA(ICRS)') => [
      '#', '#INFO\tservice_protocol=ASU', '#Column\te_plx\t(F5.2)\tError in parallax', '', header, ' \t \tdeg', '------\t---\t------------',
      ...rows.map(([hd, fl, ra]) => `${String(hd).padStart(6)}\t${fl === null ? '   ' : String(fl).padStart(3)}\t${ra.toFixed(8).padStart(12)}`), '', '',
    ].join('\n');
    const tsv = (rows: readonly Row[], header?: string) => textReply(200, 'text/tab-separated-values', tsvText(rows, header));
    const asu = (rows: readonly Row[], replies: { tsv?: () => HttpReply; fits?: () => HttpReply } = {}) => ({ url }: Call) => {
      const { host, pathname } = new URL(url);
      if (host === 'tap.example') return new Error('connect ETIMEDOUT');
      return pathname.endsWith('/asu-tsv') ? (replies.tsv ?? (() => tsv(rows)))() : (replies.fits ?? (() => binfits(rows)))();
    };
    const ROWS: readonly Row[] = [[493, null, 1.5], [3, 33, 104.550895415]];

    it('asks TAP for FITS and writes each float at its declared precision', async () => {
      const { client, syncCalls } = fake(({ url }) => (url.endsWith('/capabilities') ? capabilities(null)
        : fits(fitsBytes([{ name: 'hd', form: 'J' }, { name: 'ra', form: 'D', tdisp: 'F12.8' }], [[3, 104.550895415]]))));
      const answer = await client(ARCHIVE).query(QUERY, 5);
      expect(syncCalls()[0].form?.get('FORMAT')).toBe('fits');
      expect(answer.result).toEqual({ columns: ['hd', 'ra'], rows: [['3', '104.55089542']] });
      expect(readCsv(answer.body, 5, 't')).toEqual(answer.result);
    });

    it('falls back to ASU: floats from its FITS, every other cell from its TSV, whose blank is the null its FITS writes as 0', async () => {
      const { client, calls, reported } = fake(asu(ROWS));
      const answer = await client(ARCHIVE).query(QUERY, 5);
      const asked = calls.map((c) => new URL(c.url)).filter((u) => u.host === 'asu.example');
      expect(asked.map((u) => u.pathname)).toEqual(['/viz-bin/asu-tsv', '/viz-bin/asu-tsv', '/viz-bin/asu-binfits']);
      expect([...asked[2].searchParams]).toEqual([['-source', 'IV/27A/catalog'], ['-out', 'HD,Fl,RA(ICRS)'], ['HD', '1..800'], ['-out.max', '6']]);
      expect(answer.result).toEqual({ columns: ['hd', 'flamsteed', 'ra'], rows: [['493', null, '1.50000000'], ['3', '33', '104.55089542']] });
      expect(reported).toEqual(['ASU']);
    });

    it('reads a stored column past its display, from TAP and under ASU\'s own spelling of its name', async () => {
      const stored = { ...QUERY, stored: ['ra'] };
      const tap = fake(({ url }) => (url.endsWith('/capabilities') ? capabilities(null)
        : fits(fitsBytes([{ name: 'hd', form: 'J' }, { name: 'ra', form: 'D', tdisp: 'F12.8' }], [[3, 104.550895415]]))));
      expect((await tap.client(ARCHIVE).query(stored, 5)).result.rows).toEqual([['3', '104.550895415']]);
      expect((await fake(asu(ROWS)).client(ARCHIVE).query(stored, 5)).result.rows[1]).toEqual(['3', '33', '104.550895415']);
    });

    it('refuses an ASU reply one row past the limit', async () => {
      const { client } = fake(asu([...ROWS, [4, 1, 0]]));
      await expect(client(ARCHIVE).query(QUERY, 2)).rejects.toThrow(TapOverflow);
    });

    it('refuses ASU replies that dropped an asked column, as ASU does an unknown one', async () => {
      const { client } = fake(asu(ROWS, { tsv: () => tsv(ROWS, 'HD\tSn\tRA(ICRS)') }));
      await expect(client(ARCHIVE).query(QUERY, 5)).rejects.toThrow(/ASU answered columns \[HD, Sn, RA\(ICRS\)\] for the asked \[HD, Fl, RA\(ICRS\)\]/);
    });

    it('refuses the two replies where a cell both report disagrees: they are not of the same rows', async () => {
      const { client } = fake(asu(ROWS, { fits: () => binfits([ROWS[0], [3, 34, 104.550895415]]) }));
      await expect(client(ARCHIVE).query(QUERY, 5)).rejects.toThrow(/row 2 flamsteed is "33" in ASU's TSV and "34" in its FITS/);
    });

    it('refuses a float one reply prints and the other leaves null', async () => {
      const nanInFits = fake(asu(ROWS, { fits: () => binfits([ROWS[0], [3, 33, Number.NaN]]) }));
      await expect(nanInFits.client(ARCHIVE).query(QUERY, 5)).rejects.toThrow(/row 2 ra is "104.5508954\d" in ASU's TSV and "" in its FITS/);
      const blankInTsv = textReply(200, 'text/tab-separated-values', tsvText(ROWS).replace('  1.50000000', ' '.repeat(12)));
      const zeroInFits = fake(asu(ROWS, { tsv: () => blankInTsv, fits: () => binfits([[493, null, 0], ROWS[1]]) }));
      await expect(zeroInFits.client(ARCHIVE).query(QUERY, 5)).rejects.toThrow(/row 1 ra is "" in ASU's TSV and "0.00000000" in its FITS/);
    });

    it('retries when the two replies hold different row counts, or the FITS is cut short', async () => {
      let replies = 0;
      const { client } = fake(asu(ROWS, {
        fits: () => {
          replies++;
          if (replies === 1) return binfits([ROWS[0]]);
          const whole = binfits(ROWS);
          return replies === 2 ? { ...whole, body: whole.body.subarray(0, 1120) } : whole;
        },
      }));
      expect((await client({ ...ARCHIVE, retryDelaysMs: [0, 0] }).query(QUERY, 5)).result.rows).toHaveLength(2);
      expect(replies).toBe(3);
    });

    it('retries a TSV cut inside its last row, which would otherwise read as blank cells', async () => {
      let replies = 0;
      const whole = tsvText(ROWS);
      const cut = whole.slice(0, whole.lastIndexOf('\t'));
      const { client } = fake(asu(ROWS, { tsv: () => textReply(200, 'text/tab-separated-values', replies++ === 1 ? cut : whole) }));
      expect((await client(ARCHIVE).query(QUERY, 5)).result.rows[1]).toEqual(['3', '33', '104.55089542']);
      expect(replies).toBe(3);
    });

    it('reads a TSV that ends before its rows as cut short, wherever it ends', () => {
      const preamble = '#\n#   VizieR Astronomical Server\n\n#RESOURCE=\n#Name:\n#Title:';
      for (const cut of ['', preamble, `${preamble}\n#Column\te_plx\t(F5.2)\tError in parallax\n`]) {
        expect(() => readAsuTsv(cut, 5, 'IDIA')).toThrow(TapTransient);
      }
    });

    it('asks for no FITS when the TSV says the database is unreachable', async () => {
      const down = textReply(200, 'text/tab-separated-values', '#INFO\tError=The database is not currently reachable.\n');
      const { client, calls } = fake(asu(ROWS, { tsv: () => down }));
      await expect(client(ARCHIVE).query(QUERY, 5)).rejects.toThrow(TapTransient);
      expect(calls.filter((c) => c.url.includes('/asu-tsv'))).toHaveLength(ARCHIVE.retryDelaysMs.length + 1);
      expect(calls.filter((c) => c.url.includes('/asu-binfits'))).toHaveLength(0);
    });

    it('retries an answer of no rows, which a reply cut short looks like, and keeps only the whole one', async () => {
      const noRows = tsvText([]).split('\n').slice(0, 3).join('\n') + '\n';
      let fitsAsked = 0;
      let tsvAsked = 0;
      const { client } = fake(asu(ROWS, {
        tsv: () => (tsvAsked++ === 1 ? textReply(200, 'text/tab-separated-values', noRows) : tsv(ROWS)),
        fits: () => (fitsAsked++ === 0 ? fits(fitsBytes(null)) : binfits(ROWS)),
      }));
      expect((await client({ ...ARCHIVE, retryDelaysMs: [0, 0] }).query(QUERY, 5)).result.rows).toHaveLength(2);
      expect([tsvAsked, fitsAsked]).toEqual([4, 2]);
    });

    it('reads an unreachable database in the TSV as transient, and any other error line as a query fault', () => {
      expect(() => readAsuTsv('#INFO\tError=The database is not currently reachable.\n', 5, 'CfA')).toThrow(TapTransient);
      expect(() => readAsuTsv('#INFO\tError=Postgres connect error\n', 5, 'CfA')).toThrow(TapTransient);
      expect(() => readAsuTsv('#INFO\tError=Unknown constraint column\n', 5, 'CfA')).toThrow(TapRefused);
      const described = '#Column\te_plx\t(F5.2)\tError in parallax\ne_plx\nmas\n-----\n  0.1\n\n';
      expect(readAsuTsv(described, 5, 'CfA').rows).toEqual([['0.1']]);
    });

    it('reads a data cell naming an outage as data', () => {
      const reply = 'name\n----\n----\nno connection\n\n';
      expect(readAsuTsv(reply, 5, 'CfA')).toEqual({ columns: ['name'], rows: [['no connection']] });
    });

    it('refuses to send an ASU mirror a query with no ASU form', async () => {
      const { client } = fake(asu(ROWS));
      await expect(client(ARCHIVE).query({ adql: QUERY.adql }, 5)).rejects.toThrow(/answers ASU only/);
    });
  });

  it('csvText writes what readCsv reads back, a null as the empty cell', () => {
    const rows = [['1', 'LEDA  157356, b', null], ['2', 'say "hi"', 'x']];
    expect(readCsv(csvText(['oid', 'main_id', 'rv'], rows), 2, 't')).toEqual({ columns: ['oid', 'main_id', 'rv'], rows });
  });

  it('states every mirror as its service list', () => {
    expect(fake(() => csv('')).client(SIMBAD).services).toEqual(['SIMBAD-CDS', 'SIMBAD-Harvard', 'SIMBAD-IDIA']);
  });
});

describe('a mirror that names a table differently', () => {
  const [ESA, ARI] = GAIA.mirrors;
  const JOINED = 'SELECT t.source_id FROM external.gaiaedr3_distance AS t JOIN gaiadr3.gaia_source AS g ON g.source_id = t.source_id';
  const AT_ARI = JOINED.replace('external.gaiaedr3_distance', 'gaiaedr3_complements.distances');

  it('is sent the query under its own name wherever the query names the table; the archive\'s mirror, under the archive\'s', () => {
    expect(mirrorAdql(ARI, JOINED)).toBe(AT_ARI);
    expect(mirrorAdql(ARI, 'SELECT external.gaiaedr3_distance.flag FROM external.gaiaedr3_distance'))
      .toBe('SELECT gaiaedr3_complements.distances.flag FROM gaiaedr3_complements.distances');
    expect(mirrorAdql(ESA, JOINED)).toBe(JOINED);
  });

  it('renames no longer name the table\'s is part of, and no quoted identifier', () => {
    for (const adql of ['SELECT a FROM external.gaiaedr3_distance_2', 'SELECT a FROM x.external.gaiaedr3_distance', 'SELECT a FROM "external.gaiaedr3_distance"']) {
      expect(mirrorAdql(ARI, adql)).toBe(adql);
    }
  });

  it('lists only the mirrors whose form differs', () => {
    expect(mirrorForms(GAIA, JOINED)).toEqual({ 'ARI-sync': AT_ARI });
    expect(mirrorForms(GAIA, 'SELECT source_id FROM gaiadr3.gaia_source')).toEqual({});
  });

  it('is fallen back to under its own name', async () => {
    const { client, syncCalls } = fake(({ url }) => {
      if (url.endsWith('/capabilities')) return capabilities(null);
      return url.includes('esac') ? textReply(503, 'text/html', '<html>Maintenance ongoing!</html>') : csv(rowsCsv(1));
    });
    await client(GAIA).query({ adql: JOINED }, 10);
    expect(syncCalls().map((c) => c.form?.get('QUERY'))).toEqual([...Array<string>(GAIA.retryDelaysMs.length + 1).fill(JOINED), AT_ARI]);
  });
});
