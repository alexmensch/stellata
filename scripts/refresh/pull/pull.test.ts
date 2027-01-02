import { createServer } from 'node:http';
import { type AddressInfo } from 'node:net';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { pullQueryHash } from '../../pipeline/freshness';
import { EmissionRefused, declareOutputs } from '../../util/emit-artifacts';
import {
  LIVE, LIMIT_HEADROOM, MAX_TABLE_CELLS, answeredLine, assertTablesFit, batchQueries, describePhasedPull, describePull, phaseLimit,
  phaseQueries, queryLimit, runPhasedPull, runPull, type Phase, type PhasedPull, type Pull, type PullTable, type WrittenTable,
} from './pull';
import { checkpoint } from './checkpoint';
import { QUIET_DEPS } from './recorded-reply';
import { TapOverflow } from './retry/retry-pure';
import { GAIA, SIMBAD, VIZIER, mirrorAdql, textReply, type TapArchive, type TapClientDeps, type TapMirror } from './tap/tap-pure';

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'pull-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const STARS: PullTable = {
  from: 'gaiadr3.gaia_source',
  columns: [{ name: 'source_id' }, { name: 'parallax' }],
  sortBy: [{ column: 'source_id', as: 'integer' }],
  scope: { kind: 'whole-table' },
  band: { min: 2, max: 3 },
  spotRows: [{ key: 'source_id', value: '1', cells: { parallax: '0.5' } }],
};

const PAIRS_REQUEST = { kind: 'request', key: 'source_id', idColumn: 'source_id', ids: ['1', '2', '3'], batchSize: 2, rowsPerId: 1 } as const;

const PAIRS: PullTable = {
  from: 'gaiadr3.nss_two_body_orbit',
  columns: [{ name: 'source_id' }, { name: 'period' }],
  sortBy: [{ column: 'source_id', as: 'integer' }],
  scope: PAIRS_REQUEST,
  band: { min: 1, max: 3 },
  spotRows: [{ key: 'source_id', value: '2', cells: { period: '10' } }],
};

function pullOf(tables: Record<'stars' | 'pairs', PullTable>, archive: TapArchive = GAIA): Pull<'stars' | 'pairs'> {
  return {
    archive,
    outputs: declareOutputs({ stars: join(dir, 'stars.tsv'), pairs: join(dir, 'pairs.tsv') }),
    tables,
  };
}

/** Answers each sync query with the CSV `answer` gives for its ADQL; counts the queries asked. */
function deps(answer: (adql: string) => string | Error) {
  const asked: string[] = [];
  const reported: string[] = [];
  const d: TapClientDeps = {
    transport: async (_url, form) => {
      if (!form) return textReply(200, 'text/xml', '<capabilities/>');
      const adql = form.get('QUERY') ?? '';
      asked.push(adql);
      const body = answer(adql);
      if (body instanceof Error) throw body;
      return textReply(200, 'text/csv', body);
    },
    ...QUIET_DEPS,
    report: (service) => reported.push(service),
  };
  return { deps: d, asked, reported };
}

const GOOD = (adql: string): string => (adql.includes('nss_two_body_orbit')
  ? `source_id,period\n${adql.includes('IN (3)') ? '3,7' : '2,10\n1,5'}\n`
  : 'source_id,parallax\n1,0.5\n2,\n');

const ckpt = (): string => join(dir, 'stars.tsv.ckpt');
const read = (name: string): string => readFileSync(join(dir, name), 'utf8');

describe('runPull', () => {
  it('writes every output, gated and sorted across batches, and clears its checkpoint', async () => {
    const { deps: d, asked } = deps(GOOD);
    await runPull(pullOf({ stars: STARS, pairs: PAIRS }), d);
    expect(read('stars.tsv')).toBe('source_id\tparallax\n1\t0.5\n2\t\n');
    expect(read('pairs.tsv')).toBe('source_id\tperiod\n1\t5\n2\t10\n3\t7\n');
    expect(asked).toEqual([
      'SELECT source_id, parallax FROM gaiadr3.gaia_source',
      'SELECT source_id, period FROM gaiadr3.nss_two_body_orbit WHERE source_id IN (1, 2)',
      'SELECT source_id, period FROM gaiadr3.nss_two_body_orbit WHERE source_id IN (3)',
    ]);
    expect(existsSync(ckpt())).toBe(false);
  });

  it.each([['Gaia', GAIA], ['SIMBAD', SIMBAD]] as const)(
    '%s: an overflowed reply raises and writes nothing',
    async (_, archive) => {
      const overfull = `source_id,parallax\n${Array.from({ length: queryLimit(STARS) + 1 }, (_, i) => `${i},1`).join('\n')}\n`;
      const { deps: d } = deps(() => overfull);
      await expect(runPull(pullOf({ stars: STARS, pairs: PAIRS }, archive), d)).rejects.toThrow(TapOverflow);
      expect(readdirSync(dir).filter((f) => f.endsWith('.tsv'))).toEqual([]);
    },
  );

  it('a failing gate keeps the checkpoint, and a re-run replays it without asking again, reporting who answered', async () => {
    const drifted = { ...STARS, spotRows: [{ key: 'source_id', value: '1', cells: { parallax: '0.6' } }] } as const;
    const first = deps(GOOD);
    await expect(runPull(pullOf({ stars: drifted, pairs: PAIRS }), first.deps)).rejects.toThrow(EmissionRefused);
    expect(readdirSync(ckpt()).filter((f) => f.endsWith('.csv'))).toHaveLength(3);

    const second = deps(GOOD);
    await runPull(pullOf({ stars: STARS, pairs: PAIRS }), second.deps);
    expect(second.asked).toEqual([]);
    expect(second.reported).toEqual(['ESA-sync', 'ESA-sync', 'ESA-sync']);
    expect(existsSync(ckpt())).toBe(false);
  });

  it('a seeded reply replays reporting no service, and a cached reply with no service record is refused', async () => {
    const seeded = checkpoint(ckpt());
    for (const adql of batchQueries(STARS, GAIA.quote)) seeded.save(adql, { body: GOOD(adql), service: null });
    for (const adql of batchQueries(PAIRS, GAIA.quote)) seeded.save(adql, { body: GOOD(adql), service: null });
    const replay = deps(GOOD);
    await runPull(pullOf({ stars: STARS, pairs: PAIRS }), replay.deps);
    expect([replay.asked, replay.reported]).toEqual([[], []]);

    seeded.save('SELECT 1', { body: 'x\n', service: null });
    rmSync(join(ckpt(), readdirSync(ckpt()).find((f) => f.endsWith('.json')) as string));
    expect(() => seeded.load('SELECT 1')).toThrow(/no record of the service/);
  });

  it('caches a reply under the text its mirror was sent, and replays it whichever mirror is up', async () => {
    const renamed = { ...STARS, from: 'external.gaiaedr3_distance' };
    const asked: string[] = [];
    const esaDown: TapClientDeps = {
      ...QUIET_DEPS,
      transport: async (url, form) => {
        if (url.includes('esac')) return textReply(503, 'text/html', '<html>Maintenance ongoing!</html>');
        if (!form) return textReply(200, 'text/xml', '<capabilities/>');
        const adql = form.get('QUERY') ?? '';
        asked.push(adql);
        return textReply(200, 'text/csv', GOOD(adql));
      },
    };
    const drifted = { ...renamed, band: { min: 9, max: 9 } };
    await expect(runPull(pullOf({ stars: drifted, pairs: PAIRS }), esaDown)).rejects.toThrow(EmissionRefused);
    const [atAri] = batchQueries(renamed, GAIA.quote).map((adql) => mirrorAdql(GAIA.mirrors[1], adql));
    expect(atAri).not.toBe(batchQueries(renamed, GAIA.quote)[0]);
    expect(asked[0]).toBe(atAri);
    expect(checkpoint(ckpt()).load(atAri)?.service).toBe('ARI-sync');

    const replay = deps(GOOD);
    await runPull(pullOf({ stars: renamed, pairs: PAIRS }), replay.deps);
    expect(replay.asked).toEqual([]);
    expect(replay.reported).toContain('ARI-sync');
  });

  it('a changed query invalidates its checkpointed answer', async () => {
    const first = deps(GOOD);
    const drifted = { ...STARS, band: { min: 9, max: 9 } };
    await expect(runPull(pullOf({ stars: drifted, pairs: PAIRS }), first.deps)).rejects.toThrow(EmissionRefused);

    const second = deps(GOOD);
    await runPull(pullOf({ stars: { ...STARS, where: 'parallax IS NOT NULL OR source_id = 2' }, pairs: PAIRS }), second.deps);
    expect(second.asked).toEqual(['SELECT source_id, parallax FROM gaiadr3.gaia_source WHERE parallax IS NOT NULL OR source_id = 2']);
  });

  it('a column now read as stored asks again, since its cached cells were rounded', async () => {
    const drifted = { ...STARS, band: { min: 9, max: 9 } };
    await expect(runPull(pullOf({ stars: drifted, pairs: PAIRS }), deps(GOOD).deps)).rejects.toThrow(EmissionRefused);

    const second = deps(GOOD);
    const stored: PullTable = { ...STARS, columns: [{ name: 'source_id' }, { name: 'parallax', format: { repr: true, stored: true } }] };
    await runPull(pullOf({ stars: stored, pairs: PAIRS }), second.deps);
    expect(second.asked).toEqual(['SELECT source_id, parallax FROM gaiadr3.gaia_source']);
  });

  it('a multi-output pull that fails after its first output leaves every prior output untouched', async () => {
    writeFileSync(join(dir, 'stars.tsv'), 'old stars\n');
    writeFileSync(join(dir, 'pairs.tsv'), 'old pairs\n');
    const failingGate = { ...PAIRS, band: { min: 4, max: 9 } };
    await expect(runPull(pullOf({ stars: STARS, pairs: failingGate }), deps(GOOD).deps)).rejects.toThrow(EmissionRefused);
    rmSync(ckpt(), { recursive: true });
    const failingQuery = deps((adql) => (adql.includes('IN (3)') ? new Error('connect ETIMEDOUT') : GOOD(adql)));
    await expect(runPull(pullOf({ stars: STARS, pairs: PAIRS }), failingQuery.deps)).rejects.toThrow('ETIMEDOUT');
    expect([read('stars.tsv'), read('pairs.tsv')]).toEqual(['old stars\n', 'old pairs\n']);
  });

  it('caps a whole or sliced table at the 60 M cells both measured tables fit in the CI heap budget', () => {
    expect(MAX_TABLE_CELLS).toBe(60_000_000);
  });

  it('refuses, before asking anything, a whole-table query too large to hold', async () => {
    const fits = Math.floor(MAX_TABLE_CELLS / (LIMIT_HEADROOM * STARS.columns.length));
    const { deps: d, asked } = deps(GOOD);
    const huge = { ...STARS, band: { min: 0, max: fits + 1 } };
    await expect(runPull(pullOf({ stars: huge, pairs: PAIRS }), d)).rejects.toThrow(new RegExp(`whole-table rows of up to \\d+ cells exceed ${MAX_TABLE_CELLS}`));
    expect(asked).toEqual([]);
    expect(() => assertTablesFit(pullOf({ stars: { ...STARS, band: { min: 0, max: fits } }, pairs: PAIRS }))).not.toThrow();
  });

  it('refuses a sliced table whose slices together could hold too many cells', () => {
    const sliced = (sliceRows: number): PullTable => ({
      ...STARS, scope: { kind: 'sliced', key: 'source_id', edges: [2n], sliceRows }, band: { min: 0, max: MAX_TABLE_CELLS },
    });
    const fits = Math.floor(MAX_TABLE_CELLS / (2 * LIMIT_HEADROOM * STARS.columns.length));
    expect(() => assertTablesFit(pullOf({ stars: sliced(fits + 1), pairs: PAIRS }))).toThrow(new RegExp(`sliced rows of up to \\d+ cells exceed ${MAX_TABLE_CELLS}`));
    expect(() => assertTablesFit(pullOf({ stars: sliced(fits), pairs: PAIRS }))).not.toThrow();
  });

  it('bounds a sliced table by its band ceiling plus one slice, however many slices it asks', () => {
    const sliceRows = 1_000_000;
    const edges: readonly [bigint, ...bigint[]] = [1n, ...Array.from({ length: 98 }, (_, i) => BigInt(i + 2))];
    const sliced = (max: number): PullTable => ({ ...STARS, scope: { kind: 'sliced', key: 'source_id', edges, sliceRows }, band: { min: 0, max } });
    const fits = MAX_TABLE_CELLS / STARS.columns.length - sliceRows * LIMIT_HEADROOM;
    expect(() => assertTablesFit(pullOf({ stars: sliced(fits), pairs: PAIRS }))).not.toThrow();
    expect(() => assertTablesFit(pullOf({ stars: sliced(fits + 1), pairs: PAIRS }))).toThrow(`sliced rows of up to ${MAX_TABLE_CELLS + STARS.columns.length} cells`);
  });

  it('refuses a sliced table once its rows pass the band ceiling, naming the count, and writes nothing', async () => {
    const { deps: d, asked } = deps((adql) => (adql.includes('gaia_source') ? GOOD(adql) : 'source_id,period\n1,5\n2,10\n'));
    const capped = { ...SLICED, band: { min: 1, max: 3 } };
    await expect(runPull(pullOf({ stars: STARS, pairs: capped }), d)).rejects.toThrow(/pairs: 4 rows after query 2 of 2, past the 3 it may hold/);
    expect(asked).toHaveLength(3);
    expect(readdirSync(dir).filter((f) => f.endsWith('.tsv'))).toEqual([]);
  });

  it('refuses, before asking anything, a table an ASU mirror of its archive could not ask', async () => {
    const withAsu: TapArchive = { ...GAIA, mirrors: [...GAIA.mirrors, { name: 'ASU', protocol: 'asu', standing: 'verified', url: 'https://asu.example' }] };
    const { deps: d, asked } = deps(GOOD);
    await expect(runPull(pullOf({ stars: STARS, pairs: PAIRS }, withAsu), d)).rejects.toThrow('ASU answers ASU only, and these phases have no ASU form: stars, pairs');
    expect(asked).toEqual([]);
  });

  it('refuses a reply whose columns are not the declared ones, and caches no refused reply', async () => {
    const { deps: d } = deps((adql) => (adql.includes('gaia_source') ? 'source_id,plx\n1,0.5\n' : GOOD(adql)));
    await expect(runPull(pullOf({ stars: STARS, pairs: PAIRS }), d)).rejects.toThrow(/are not the declared/);
    expect(existsSync(ckpt()) ? readdirSync(ckpt()) : []).toEqual([]);
  });

  it('a request-scoped table under its coverage floor writes nothing; at a floor it meets, it writes', async () => {
    const missingThree = (adql: string): string => (adql.includes('IN (3)') ? 'source_id,period\n' : GOOD(adql));
    const withFloor = (floor: number): PullTable => ({
      ...PAIRS,
      scope: { ...PAIRS_REQUEST, coverage: { groups: [{ name: 'answered', has: () => true }], floor } },
    });
    await expect(runPull(pullOf({ stars: STARS, pairs: withFloor(0.7) }), deps(missingThree).deps)).rejects.toThrow(EmissionRefused);
    expect(readdirSync(dir).filter((f) => f.endsWith('.tsv'))).toEqual([]);

    await runPull(pullOf({ stars: STARS, pairs: withFloor(0.6) }), deps(missingThree).deps);
    expect([read('stars.tsv'), read('pairs.tsv')]).toEqual(['source_id\tparallax\n1\t0.5\n2\t\n', 'source_id\tperiod\n1\t5\n2\t10\n']);
  });
});

describe('a pull that holds its last run\'s rows', () => {
  const HELD = { services: ['ARI-sync'], reaskEmpty: false };
  const ROWS: Readonly<Record<string, string>> = { 1: '1,0.123449', 2: '2,10.00005', 4: '4,', 5: '5,7.5', 6: '6,8.25' };
  const answering = (adql: string): string => {
    const ids = /IN \(([^)]*)\)/.exec(adql)?.[1].split(', ') ?? [];
    return `source_id,period\n${ids.flatMap((id) => (ROWS[id] ? [`${ROWS[id]}\n`] : [])).reverse().join('')}`;
  };
  const incremental = (ids: readonly string[], spot: PullTable['spotRows'] = PAIRS.spotRows, band = { min: 1, max: 9 }): Pull<'pairs'> => ({
    archive: GAIA,
    outputs: declareOutputs({ pairs: join(dir, 'pairs.tsv'), asked: join(dir, 'pairs.asked.tsv') }),
    tables: {
      pairs: {
        ...PAIRS, columns: [{ name: 'source_id' }, { name: 'period', format: { fixed: 4, float32: true } }],
        scope: { ...PAIRS_REQUEST, ids }, spotRows: spot, band,
      },
    },
    incremental: { table: 'pairs' },
  });
  const SPOT: PullTable['spotRows'] = [{ key: 'source_id', value: '2', cells: { period: { near: 10, within: 0.01 } } }];
  const both = (): string[] => ['pairs.tsv', 'pairs.asked.tsv'].map(read);
  const queriedIds = (asked: readonly string[]): string[] => asked.flatMap((adql) => /IN \(([^)]*)\)/.exec(adql)?.[1].split(', ') ?? []);

  async function firstRun(ids: readonly string[]): Promise<string[]> {
    await runPull(incremental(ids, SPOT), deps(answering).deps, null);
    return both();
  }

  it('says so in its describe, outside the hashed query', () => {
    const described = describePull(incremental(['1']));
    expect(described.incremental).toBe(true);
    expect(described.query).not.toContain('incremental');
    expect(describePull(pullOf({ stars: STARS, pairs: PAIRS }))).not.toHaveProperty('incremental');
  });

  it('lists the ids with no row, and asks only for added ids, dropping removed ones, to a full pull\'s bytes', async () => {
    const full = await firstRun(['2', '3', '4', '5', '6', '7']);
    expect((await firstRun(['1', '2', '3', '4']))[1]).toBe('source_id\tanswer\n3\tnone\n');
    const { deps: d, asked, reported } = deps(answering);
    await runPull(incremental(['2', '3', '4', '5', '6', '7'], SPOT), d, HELD);
    expect(queriedIds(asked)).toEqual(['5', '6', '7']);
    expect(both()).toEqual(full);
    expect(full[1]).toBe('source_id\tanswer\n3\tnone\n7\tnone\n');
    expect([...new Set(reported)]).toEqual(['ARI-sync', 'ESA-sync']);
  });

  it('asks nothing when ids only left, still naming the services behind the rows it kept', async () => {
    await firstRun(['1', '2', '3']);
    const { deps: d, asked, reported } = deps(answering);
    const lines: string[] = [];
    await runPull(incremental(['2', '3'], SPOT), { ...d, log: (line) => lines.push(line) }, HELD);
    expect([asked, reported]).toEqual([[], ['ARI-sync']]);
    expect(both()).toEqual(['source_id\tperiod\n2\t10.0000\n', 'source_id\tanswer\n3\tnone\n']);
    expect(lines.at(-1)).toBe('no archive asked: every row held from the last run');
  });

  it('asks again for the ids that had no row under reaskEmpty, and for every id with nothing to reuse', async () => {
    await firstRun(['1', '2', '3']);
    const reask = deps(answering);
    await runPull(incremental(['1', '2', '3'], SPOT), reask.deps, { ...HELD, reaskEmpty: true });
    expect(queriedIds(reask.asked)).toEqual(['3']);
    const whole = deps(answering);
    await runPull(incremental(['1', '2', '3'], SPOT), whole.deps, null);
    expect(queriedIds(whole.asked)).toEqual(['1', '2', '3']);
  });

  it.each<[string, PullTable['spotRows'], { min: number; max: number }]>([
    ['a held spot row', [{ key: 'source_id', value: '1', cells: { period: '9' } }], { min: 1, max: 9 }],
    ['the band over held and new rows together', SPOT, { min: 1, max: 2 }],
  ])('gates %s, and writes nothing on a failure', async (_, spot, band) => {
    const before = await firstRun(['1', '2']);
    await expect(runPull(incremental(['1', '2', '5'], spot, band), deps(answering).deps, HELD)).rejects.toThrow(EmissionRefused);
    expect(both()).toEqual(before);
  });
});

describe('LIVE', () => {
  it('sleeps longer than asked by the random spread', async () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(1);
    try {
      const start = performance.now();
      await LIVE.sleep(100);
      expect(performance.now() - start).toBeGreaterThan(115);
    } finally {
      random.mockRestore();
    }
  });

  it('hands on the wait a refusal\'s Retry-After asks for', async () => {
    const server = createServer((_, res) => { res.writeHead(503, { 'Retry-After': '7' }).end('busy'); });
    await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); });
    try {
      const askedMs = performance.now();
      const reply = await LIVE.transport(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, undefined, 5_000);
      expect(reply.status).toBe(503);
      expect(reply.askedWait?.forMs).toBe(7_000);
      expect(reply.askedWait?.untilMs).toBeGreaterThanOrEqual(askedMs + 7_000);
      expect(reply.askedWait?.untilMs).toBeLessThanOrEqual(LIVE.now() + 7_000);
    } finally {
      server.close();
    }
  });
});

describe('answeredLine', () => {
  it('says which archive answered: the first mirror, or the fallback it was unreachable for', () => {
    expect(answeredLine(VIZIER, ['CDS'])).toBe('answered by CDS');
    expect(answeredLine(VIZIER, ['CfA'])).toBe('CDS unreachable, answered by CfA mirror');
    expect(answeredLine(VIZIER, ['CfA', 'CDS'])).toBe('answered by CDS and the CfA mirror');
    expect(answeredLine(VIZIER, [])).toBe('no archive answered: every reply replayed from a seeded checkpoint');
  });

  it('is the last line a pull prints, after its outputs land', async () => {
    const lines: string[] = [];
    const { deps: d } = deps(GOOD);
    await runPull(pullOf({ stars: STARS, pairs: PAIRS }), { ...d, log: (line) => lines.push(line) });
    expect(lines.at(-1)).toBe('answered by ESA-sync');
  });
});

describe('describePull', () => {
  it('states each table\'s query without its request ids, and the mirrors', () => {
    const description = describePull({ ...pullOf({ stars: STARS, pairs: PAIRS }), release: 'Gaia DR3' });
    expect(description).toEqual({
      query: JSON.stringify({
        stars: { query: 'SELECT source_id, parallax FROM gaiadr3.gaia_source', formats: {}, sortBy: STARS.sortBy },
        pairs: {
          query: 'SELECT source_id, period FROM gaiadr3.nss_two_body_orbit WHERE source_id IN ({request})',
          formats: {},
          sortBy: PAIRS.sortBy,
        },
      }),
      services: ['ESA-sync', 'ARI-sync'],
      release: 'Gaia DR3',
    });
  });

  it('states a whole table\'s ASU form beside its query, so a changed ASU form stales the pull', () => {
    const asu = { source: 'gaia_source', columns: [{ archive: 'SOURCE', name: 'source_id' }, { archive: 'PLX', name: 'parallax' }], constraints: {} };
    const withAsu = (source: string): PullTable => ({ ...STARS, scope: { kind: 'whole-table', asu: { ...asu, source } } });
    const { query } = describePull(pullOf({ stars: withAsu('gaia_source'), pairs: PAIRS }));
    expect(JSON.parse(query).stars.asu).toEqual(asu);
    const hash = (source: string) => pullQueryHash(describePull(pullOf({ stars: withAsu(source), pairs: PAIRS })));
    expect(hash('a')).not.toBe(hash('b'));
  });

  it('an added mirror moves the query hash only when it names one of the pull\'s tables differently', () => {
    const hash = (...added: TapMirror[]) => pullQueryHash(describePull(
      pullOf({ stars: STARS, pairs: PAIRS }, { ...GAIA, mirrors: [...GAIA.mirrors, ...added] }),
    ));
    const spare: TapMirror = { name: 'SPARE', protocol: 'tap', standing: 'unmeasured', url: 'https://spare.example/tap' };
    expect(hash(spare)).toBe(hash());
    expect(hash({ ...spare, tables: { [STARS.from]: 'spare.stars' } })).not.toBe(hash());
  });

  it('a changed rounding changes the query hash', () => {
    const rounded = (fixed: number): PullTable => ({ ...STARS, columns: [{ name: 'source_id' }, { name: 'parallax', format: { fixed } }] });
    const hash = (fixed: number) => pullQueryHash(describePull(pullOf({ stars: rounded(fixed), pairs: PAIRS })));
    expect(hash(3)).not.toBe(hash(4));
  });
});

describe('a phased pull', () => {
  const RESOLVE: Phase = {
    from: 'ident', columns: [{ name: 'oidref' }, { name: 'id' }], scope: { kind: 'request', key: 'id', batchSize: 2, rowsPerId: 1 },
  };
  const BASIC: Phase = {
    from: 'basic', columns: [{ name: 'oid' }, { name: 'sp_type' }], scope: { kind: 'request', key: 'oid', batchSize: 2, rowsPerId: 1 },
  };
  const TYPES: WrittenTable = {
    columns: [{ name: 'simbad_oid' }, { name: 'sp_type' }],
    sortBy: [{ column: 'simbad_oid', as: 'integer' }],
    band: { min: 1, max: 3 },
    spotRows: [{ key: 'simbad_oid', value: '7', cells: { sp_type: 'G2V' } }],
  };
  const SIMBAD_ANSWER = (adql: string): string => (adql.includes('FROM ident')
    ? 'oidref,id\n7,HIP 1\n9,HIP 2\n'
    : 'oid,sp_type\n9,K0\n7,G2V\n');

  const typesPull = (run: PhasedPull<'types'>['run'], extra: Partial<Pick<PhasedPull<'types'>, 'phases' | 'request' | 'parameters'>> = {}): PhasedPull<'types'> => ({
    archive: SIMBAD,
    outputs: declareOutputs({ types: join(dir, 'types.tsv') }),
    phases: { resolve: RESOLVE, basic: BASIC },
    tables: { types: TYPES },
    run,
    ...extra,
  });

  const twoPhases: PhasedPull<'types'>['run'] = async (ask) => {
    const oids = (await ask(RESOLVE, ["'HIP 1'", "'HIP 2'"])).map((row) => row[0] ?? '');
    return { rows: { types: await ask(BASIC, oids) }, checks: [] };
  };

  it('asks a later phase with ids an earlier one answered, and writes the gated table', async () => {
    const { deps: d, asked } = deps(SIMBAD_ANSWER);
    await runPhasedPull(typesPull(twoPhases), d);
    expect(asked).toEqual(["SELECT oidref, id FROM ident WHERE id IN ('HIP 1', 'HIP 2')", 'SELECT oid, sp_type FROM basic WHERE oid IN (7, 9)']);
    expect(read('types.tsv')).toBe('simbad_oid\tsp_type\n7\tG2V\n9\tK0\n');
  });

  it('never asks a refused mirror, reports whether its copy has caught up, and keeps the checkpoint', async () => {
    const asked: string[] = [];
    const lines: string[] = [];
    const d: TapClientDeps = {
      ...deps(SIMBAD_ANSWER).deps,
      log: (line) => { lines.push(line); },
      transport: async (url, form) => {
        const adql = form?.get('QUERY') ?? '';
        if (form) asked.push(`${new URL(url).host} ${adql}`);
        if (url.includes('idia')) return form ? textReply(200, 'text/csv', 'newest_oid,newest_date\n,\n') : textReply(200, 'text/xml', '<capabilities/>');
        if (url.includes('unistra') || adql.includes('FROM basic')) return textReply(504, 'text/html', 'Gateway Time-out');
        return form ? textReply(200, 'text/csv', SIMBAD_ANSWER(adql)) : textReply(200, 'text/xml', '<capabilities/>');
      },
    };
    await expect(runPhasedPull(typesPull(twoPhases), d)).rejects.toThrow(/504/);
    expect(asked.filter((a) => a.includes('idia'))).toEqual(['simbad.idia.ac.za SELECT MAX(oid) AS newest_oid, MAX(update_date) AS newest_date FROM basic']);
    expect(lines.some((line) => /SIMBAD-IDIA: .*still refused/.test(line))).toBe(true);
    expect(readdirSync(join(dir, 'types.tsv.ckpt')).filter((f) => f.endsWith('.csv'))).toHaveLength(1);
  });

  it('asks a refused mirror nothing when the query itself is at fault', async () => {
    const hosts: string[] = [];
    const fault = '<INFO name="QUERY_STATUS" value="ERROR">Unknown column "sp_typ"</INFO>';
    const d: TapClientDeps = {
      ...deps(SIMBAD_ANSWER).deps,
      transport: async (url, form) => {
        hosts.push(new URL(url).host);
        return form ? textReply(400, 'application/xml', fault) : textReply(200, 'text/xml', '<capabilities/>');
      },
    };
    await expect(runPhasedPull(typesPull(twoPhases), d)).rejects.toThrow(/Unknown column/);
    expect(hosts.filter((host) => host.includes('idia'))).toEqual([]);
  });

  it('asks again for a reply a refused mirror left in the checkpoint', async () => {
    const adql = "SELECT oidref, id FROM ident WHERE id IN ('HIP 1', 'HIP 2')";
    checkpoint(join(dir, 'types.tsv.ckpt')).save(adql, { body: 'oidref,id\n1,HIP 1\n', service: 'SIMBAD-IDIA' });
    const { deps: d, asked, reported } = deps(SIMBAD_ANSWER);
    await runPhasedPull(typesPull(twoPhases), d);
    expect(asked[0]).toBe(adql);
    expect(reported).not.toContain('SIMBAD-IDIA');
  });

  describe('a batch a service times out on', () => {
    /** A SIMBAD that answers 504 to a lookup of more than `most` ids, and the lookups it was sent, by id count. */
    const slowOver = (most: number) => {
      const lookups: number[] = [];
      const d: TapClientDeps = {
        ...deps(SIMBAD_ANSWER).deps,
        transport: async (url, form) => {
          if (url.includes('unistra')) return textReply(404, 'text/html', 'Page unavailable');
          if (!form) return textReply(200, 'text/xml', '<capabilities/>');
          const ids = [...(form.get('QUERY') ?? '').matchAll(/HIP (\d+)/g)].map((m) => m[1]);
          if (url.includes('idia')) return textReply(200, 'text/csv', 'newest_oid,newest_date\n,\n');
          lookups.push(ids.length);
          return ids.length > most
            ? textReply(504, 'text/html', 'Gateway Time-out')
            : textReply(200, 'text/csv', `oidref,id\n${ids.map((id) => `${id},HIP ${id}\n`).join('')}`);
        },
      };
      return { d, lookups };
    };
    const WIDE: Phase = { ...RESOLVE, scope: { kind: 'request', key: 'id', batchSize: 5, rowsPerId: 1 } };
    const wide = (): PhasedPull<'types'> => ({
      ...typesPull(async (ask) => ({
        rows: { types: (await ask(WIDE, [7, 2, 3, 4, 5].map((n) => `'HIP ${n}'`))).map(([oid]) => [oid, 'G2V']) }, checks: [],
      }), { phases: { wide: WIDE } }),
      tables: { types: { ...TYPES, band: { min: 5, max: 5 } } },
    });

    it('is asked as its halves at once, never again whole, and writes every row', async () => {
      const { d, lookups } = slowOver(2);
      await runPhasedPull(wide(), d);
      expect(lookups).toEqual([5, 3, 2, 1, 2]);
      expect(read('types.tsv')).toBe('simbad_oid\tsp_type\n2\tG2V\n3\tG2V\n4\tG2V\n5\tG2V\n7\tG2V\n');
    });

    it('ends the pull once a single id times out through its retries', async () => {
      const { d, lookups } = slowOver(0);
      await expect(runPhasedPull(wide(), d)).rejects.toThrow(/504/);
      expect(lookups).toEqual([5, 3, 2, ...Array<number>(1 + SIMBAD.retryDelaysMs.length).fill(1)]);
    });
  });

  it('refuses a phase it does not declare, so its describe states every query it sends', async () => {
    const undeclared: Phase = { ...BASIC, from: 'flux' };
    const pull = typesPull(async (ask) => ({ rows: { types: await ask(undeclared, ['7']) }, checks: [] }));
    await expect(runPhasedPull(pull, deps(SIMBAD_ANSWER).deps)).rejects.toThrow(/does not declare/);
  });

  it('asks nothing for an empty request, and refuses ids on a whole-table phase', async () => {
    const { deps: d, asked } = deps(SIMBAD_ANSWER);
    const whole: Phase = { ...BASIC, scope: { kind: 'whole-table', maxRows: 3 } };
    await expect(runPhasedPull(typesPull(async (ask) => {
      expect(await ask(RESOLVE, [])).toEqual([]);
      return { rows: { types: await ask(whole, ['7']) }, checks: [] };
    }, { phases: { resolve: RESOLVE, whole } }), d)).rejects.toThrow(/takes no request ids/);
    expect(asked).toEqual([]);
  });

  it('a failing check the run computed refuses the emission', async () => {
    const failing: PhasedPull<'types'>['run'] = async (ask) => ({
      ...(await twoPhases(ask, () => {})),
      checks: [{ kind: 'fail', message: 'resolution under its floor' }],
    });
    await expect(runPhasedPull(typesPull(failing), deps(SIMBAD_ANSWER).deps)).rejects.toThrow(EmissionRefused);
    expect(existsSync(join(dir, 'types.tsv'))).toBe(false);
  });

  it('describes every phase\'s query, each table\'s formats and order, and the request it derives', () => {
    const pull = typesPull(twoPhases, { request: { request: ['hip:1', 'hip:2'], requestFrom: [{ file: 'manifest.tsv', hint: 'h' }] } });
    expect(describePhasedPull(pull)).toEqual({
      query: JSON.stringify({
        phases: { resolve: 'SELECT oidref, id FROM ident WHERE id IN ({request})', basic: 'SELECT oid, sp_type FROM basic WHERE oid IN ({request})' },
        tables: { types: { formats: {}, sortBy: TYPES.sortBy } },
      }),
      services: ['SIMBAD-CDS', 'SIMBAD-Harvard'],
      request: ['hip:1', 'hip:2'],
      requestFrom: ['manifest.tsv'],
    });
  });

  it('states its parameters, so a changed seed or target stales the record', () => {
    const hash = (seed: number) => pullQueryHash(describePhasedPull(typesPull(twoPhases, { parameters: { seed } })));
    expect(hash(1)).not.toBe(hash(2));
  });

  it('sizes a whole-table phase off its stated rows and a request batch off its ids', () => {
    expect([phaseLimit({ ...BASIC, scope: { kind: 'whole-table', maxRows: 5 } }), phaseLimit(BASIC)]).toEqual([10, 4]);
    expect(phaseQueries(BASIC, ['1', '2', '3'], SIMBAD.quote)).toHaveLength(2);
  });
});

describe('batchQueries and queryLimit', () => {
  it('ANDs a request onto a stated WHERE, quoting identifiers as the archive does', () => {
    const table: PullTable = { ...PAIRS, from: '"I/311/hip2"', where: '"Plx" > 0', columns: [{ name: 'HIP' }] };
    expect(batchQueries(table, VIZIER.quote)[0]).toBe('SELECT "HIP" FROM "I/311/hip2" WHERE ("Plx" > 0) AND source_id IN (1, 2)');
  });

  it('sizes a whole-table query off its band, a batch off its request and a slice off its sliceRows', () => {
    expect([queryLimit(STARS), queryLimit(PAIRS), queryLimit(SLICED)]).toEqual([6, 4, 4]);
  });

  it('asks one query per slice, ANDed onto a stated WHERE', () => {
    expect(batchQueries({ ...SLICED, where: 'period > 0' }, GAIA.quote)).toEqual([
      'SELECT source_id, period FROM gaiadr3.nss_two_body_orbit WHERE (period > 0) AND source_id < 2',
      'SELECT source_id, period FROM gaiadr3.nss_two_body_orbit WHERE (period > 0) AND source_id >= 2',
    ]);
  });
});

const SLICED: PullTable = { ...PAIRS, scope: { kind: 'sliced', key: 'source_id', edges: [2n], sliceRows: 2 } };

describe('a sliced table', () => {
  it('pulls every slice into one sorted output', async () => {
    const { deps: d, asked } = deps((adql) => (adql.includes('gaia_source')
      ? GOOD(adql)
      : `source_id,period\n${adql.includes('< 2') ? '1,5' : '3,7\n2,10'}\n`));
    await runPull(pullOf({ stars: STARS, pairs: SLICED }), d);
    expect(read('pairs.tsv')).toBe('source_id\tperiod\n1\t5\n2\t10\n3\t7\n');
    expect(asked.slice(1)).toEqual([
      'SELECT source_id, period FROM gaiadr3.nss_two_body_orbit WHERE source_id < 2',
      'SELECT source_id, period FROM gaiadr3.nss_two_body_orbit WHERE source_id >= 2',
    ]);
  });

  it('states its slices in the description, so a re-cut stales the pull', () => {
    const hash = (edges: readonly [bigint, ...bigint[]]) => pullQueryHash(describePull(
      pullOf({ stars: STARS, pairs: { ...SLICED, scope: { kind: 'sliced', key: 'source_id', edges, sliceRows: 2 } } }),
    ));
    expect(hash([2n])).not.toBe(hash([3n]));
    expect(JSON.parse(describePull(pullOf({ stars: STARS, pairs: SLICED })).query).pairs).toEqual({
      query: 'SELECT source_id, period FROM gaiadr3.nss_two_body_orbit WHERE {slice}',
      slices: ['source_id < 2', 'source_id >= 2'],
      formats: {},
      sortBy: SLICED.sortBy,
    });
  });
});

export function pullsWithoutRequiredGatesDoNotCompile(): PullTable[] {
  const { band, spotRows, ...ungated } = STARS;
  return [
    // @ts-expect-error a table without a row band
    { ...ungated, spotRows },
    // @ts-expect-error a table without spot rows
    { ...ungated, band },
    // @ts-expect-error a table with an empty spot-row list
    { ...ungated, band, spotRows: [] },
  ];
}

export function incrementalPullsOfAMovingArchiveDoNotCompile(): Pull<'pairs'>[] {
  const outputs = declareOutputs({ pairs: 'pairs.tsv', asked: 'pairs.asked.tsv' });
  const shared = { tables: { pairs: PAIRS }, incremental: { table: 'pairs' } } as const;
  return [
    { ...shared, outputs, archive: GAIA },
    // @ts-expect-error SIMBAD's rows change under a fixed id
    { ...shared, outputs, archive: SIMBAD },
    // @ts-expect-error an incremental pull that writes no asked-id file
    { ...shared, outputs: declareOutputs({ pairs: 'pairs.tsv' }), archive: GAIA },
  ];
}

export function pullsWithoutWriteOrderDoNotCompile(): PullTable[] {
  const { sortBy: _, ...unordered } = STARS;
  return [
    // @ts-expect-error a table without a sort key
    unordered,
    // @ts-expect-error a table with an empty sort key
    { ...unordered, sortBy: [] },
  ];
}
