import { describe, expect, it } from 'vitest';

import type { SameasEdge } from '../../../sid/sid-pure';
import {
  MANIFEST_COLUMNS, MEMBERSHIP_MANIFEST, manifestRecord, type ManifestColumn, type ManifestRecord,
} from '../membership-manifest-tsv';
import { pairRecords } from './record-pairing-pure';
import { releaseDiff, releaseDiffCounts, unaccounted, type ManifestCells, type ManifestTable } from './release-changes-pure';
import { RELEASE_CHANGE_LIST } from './release-changes-tsv';

type Cells = Partial<Record<ManifestColumn, string>>;

const record = (key: string, cells: Cells): ManifestRecord => {
  const all: Cells = { binding: 'none', term: 'primaries', origin_key: key, ...cells };
  return manifestRecord((c) => all[c] ?? '', (m) => { throw new Error(m); });
};

const table = (rows: readonly ManifestRecord[], columns: readonly string[] = MANIFEST_COLUMNS, extra: ManifestCells = {}): ManifestTable => ({
  columns,
  rows: rows.map((r) => {
    const cells: ManifestCells = { ...MEMBERSHIP_MANIFEST.encode(r), ...extra };
    return Object.fromEntries(columns.map((c) => [c, cells[c]]));
  }),
});

function diffOf(before: ManifestTable, after: readonly ManifestRecord[], edges: readonly SameasEdge[] = []) {
  const diff = releaseDiff(before, after, edges);
  expect(unaccounted(before, after, diff, edges)).toEqual([]);
  return {
    changes: diff.changes.map((c) => [c.change, c.origin_key, c.cell, c.was, c.now].join(' ').trim()).sort(),
    rekeys: diff.rekeys,
    counts: Object.fromEntries(Object.entries(releaseDiffCounts(diff)).filter(([, n]) => n > 0)),
  };
}

const sirius = record('i259:1-1-1', { tyc: '1-1-1', hip: '10', hd: '100' });
const vega = record('i259:2-2-1', { tyc: '2-2-1', hip: '20', hd: '200' });
const faint = record('gaia-dr3:7', { gaia_source_id: '7', term: 'magnitude', binding: 'gaia_native' });

describe('releaseDiff', () => {
  it('lists nothing where nothing moved', () => {
    expect(diffOf(table([sirius, vega, faint]), [faint, sirius, vega])).toEqual({ changes: [], rekeys: [], counts: {} });
  });

  it('lists each cell a record ships otherwise, with both values', () => {
    const moved = record('i259:1-1-1', { tyc: '1-1-1', hip: '10', hd: '101', gaia_source_id: '5' });
    expect(diffOf(table([sirius, vega]), [moved, vega])).toEqual({
      changes: ['cell i259:1-1-1 gaia_source_id  5', 'cell i259:1-1-1 hd 100 101', 'designation-gone  hd:100 i259:1-1-1'],
      rekeys: [],
      counts: { 'release.cell.hd': 1, 'release.cell.gaia_source_id': 1, 'release.designation-gone.hd': 1 },
    });
  });

  it('reads a new origin key on the same star as a re-key, counted by catalogue, never as one record gone and another come', () => {
    const rekeyed = record('iv25:1-1-1', { tyc: '1-1-1', hip: '10', hd: '100' });
    expect(diffOf(table([sirius, vega]), [rekeyed, vega])).toEqual({
      changes: [], rekeys: [{ was: 'i259:1-1-1', now: 'iv25:1-1-1' }], counts: { 'release.rekeyed.i259.iv25': 1 },
    });
  });

  it('follows two records that trade origin keys', () => {
    const a = record('i259:2-2-1', { tyc: '1-1-1', hip: '10', hd: '100' });
    const b = record('i259:1-1-1', { tyc: '2-2-1', hip: '20', hd: '200' });
    const diff = diffOf(table([sirius, vega]), [a, b]);
    expect(diff.changes).toEqual([]);
    expect(diff.counts).toEqual({ 'release.rekeyed.i259.i259': 2 });
  });

  it('lists a record that came and one that went', () => {
    const diff = diffOf(table([sirius, faint]), [sirius, vega]);
    expect(diff.changes).toEqual(['added i259:2-2-1', 'designation-gone  gaia_dr3:7 gaia-dr3:7', 'dropped gaia-dr3:7']);
  });

  it('drops a record whose star an unchanged or a changed record now answers for', () => {
    const twin = record('v70a:1', { gl: 'Gl 1' });
    const named = record('i259:1-1-1', { tyc: '1-1-1', hip: '10', hd: '100', gl: 'Gl 1' });
    expect(diffOf(table([sirius, twin]), [named]).changes).toEqual(['cell i259:1-1-1 gl  Gl 1', 'designation-moved  gl:Gl_1 v70a:1 i259:1-1-1', 'dropped v70a:1']);
    const bridge = [{ a: 'gl:Gl_1', b: 'hip:10' }];
    expect(diffOf(table([sirius, twin]), [sirius], bridge).changes).toEqual(['designation-gone  gl:Gl_1 v70a:1', 'dropped v70a:1']);
  });

  it('keys on no designation an unchanged record shares, as SID allocation does', () => {
    const before = [record('i259:3-3-1', { tyc: '3-3-1', hd: '300' })];
    const shared = record('i259:4-4-1', { tyc: '4-4-1', hip: '40', hd: '300' });
    const now = record('i259:3-3-1', { tyc: '3-3-1', hd: '300', gaia_source_id: '9' });
    expect(diffOf(table([...before, shared]), [now, shared]).changes).toEqual(['added i259:3-3-1', 'dropped i259:3-3-1']);
  });

  it('names a column one side lacks once, and still compares the rest', () => {
    const before = table([sirius], [...MANIFEST_COLUMNS.filter((c) => c !== 'routes'), 'proper'], { proper: 'Sirius' });
    const moved = record('i259:1-1-1', { tyc: '1-1-1', hip: '10', hd: '101', routes: 'hd:iv25' });
    expect(diffOf(before, [moved]).changes).toEqual(['cell i259:1-1-1 hd 100 101', 'column-added  routes', 'column-dropped  proper', 'designation-gone  hd:100 i259:1-1-1']);
  });

  it('names a designation another record takes, or comes to share, under the keys its holders have now', () => {
    const freed = record('iv25:1-1-1', { tyc: '1-1-1', hip: '10' });
    const taker = record('i259:2-2-1', { tyc: '2-2-1', hip: '20', hd: '200', hd_alt: '100' });
    const moves = (after: readonly ManifestRecord[]) => diffOf(table([sirius, vega]), after).changes.filter((c) => c.startsWith('designation'));
    expect(moves([freed, taker])).toEqual(['designation-moved  hd:100 iv25:1-1-1 i259:2-2-1']);
    expect(moves([sirius, taker])).toEqual(['designation-moved  hd:100 i259:1-1-1 i259:1-1-1|i259:2-2-1']);
    expect(moves([record('iv25:1-1-1', { tyc: '1-1-1', hip: '10', hd: '100' }), taker])).toEqual(['designation-moved  hd:100 iv25:1-1-1 i259:2-2-1|iv25:1-1-1']);
  });

  it('round-trips the change list', () => {
    const { changes } = releaseDiff(table([sirius, faint]), [record('i259:1-1-1', { tyc: '1-1-1', hip: '10' }), vega], []);
    const text = RELEASE_CHANGE_LIST.serialize(changes);
    expect(RELEASE_CHANGE_LIST.serialize(RELEASE_CHANGE_LIST.parse(text))).toBe(text);
  });
});

describe('unaccounted', () => {
  const moved = record('iv25:1-1-1', { tyc: '1-1-1', hip: '10', hd: '101' });
  const before = table([sirius, faint]);
  const after = [moved, vega];
  const diff = releaseDiff(before, after, []);

  it('names each kind of difference the lists leave out', () => {
    const lacking = (change: string) => unaccounted(before, after, { ...diff, changes: diff.changes.filter((c) => c.change !== change) }, []);
    expect(lacking('cell')).toEqual(['iv25:1-1-1: hd "100" -> "101", listed as unchanged']);
    expect(lacking('added')).toEqual(['i259:2-2-1: no release record, and not listed as added']);
    expect(lacking('dropped')).toEqual(['gaia-dr3:7: a release record the manifest lacks, not listed as dropped']);
    expect(lacking('designation-gone')).toEqual([
      'designation-gone hd:100 "iv25:1-1-1" -> "": not listed', 'designation-gone gaia_dr3:7 "gaia-dr3:7" -> "": not listed',
    ]);
    expect(unaccounted(before, after, { ...diff, rekeys: [] }, [])).toEqual(expect.arrayContaining([
      'iv25:1-1-1: no release record, and not listed as added',
      'i259:1-1-1: a release record the manifest lacks, not listed as dropped',
      'iv25:1-1-1 hd: listed as changed, and no manifest record',
    ]));
  });

  it('names a listed difference that is not one', () => {
    expect(unaccounted(table([sirius, vega]), [sirius, vega], diff, []).length).toBeGreaterThan(0);
    const wrong = diff.changes.map((c) => (c.change === 'cell' ? { ...c, now: '102' } : c));
    expect(unaccounted(before, after, { ...diff, changes: wrong }, [])).toEqual(['iv25:1-1-1: hd "100" -> "101", listed as "100" -> "102"']);
  });

  it('refuses lists that read two untouched stars as having traded places', () => {
    const both = [sirius, vega];
    const swap = releaseDiff(table(both), [
      record('i259:2-2-1', { tyc: '1-1-1', hip: '10', hd: '100' }), record('i259:1-1-1', { tyc: '2-2-1', hip: '20', hd: '200' }),
    ], []);
    const cell = (r: ManifestRecord, c: ManifestColumn, was: string, now: string) => ({
      change: 'cell' as const, origin_key: r.originKey, tyc: '', hip: '', hd: '', gl: '', gaia_source_id: '', cell: c, was, now,
    });
    const changes = [
      cell(sirius, 'tyc', '2-2-1', '1-1-1'), cell(sirius, 'hip', '20', '10'), cell(sirius, 'hd', '200', '100'),
      cell(vega, 'tyc', '1-1-1', '2-2-1'), cell(vega, 'hip', '10', '20'), cell(vega, 'hd', '100', '200'),
    ];
    expect(unaccounted(table(both), both, { changes, rekeys: swap.rekeys }, [])).toEqual(expect.arrayContaining([
      'i259:1-1-1: paired with the release\'s i259:2-2-1, which names another star',
      'i259:2-2-1: paired with the release\'s i259:1-1-1, which names another star',
    ]));
  });

  it('names a column the lists leave out', () => {
    const lacking = table([sirius], MANIFEST_COLUMNS.filter((c) => c !== 'routes'));
    expect(unaccounted(lacking, [sirius], { changes: [], rekeys: [] }, [])).toEqual(['column-added rows do not name the columns the release lacks']);
  });
});

describe('pairRecords', () => {
  // Records 1 and 3 trade HDs, as two entries of a resolved pair do; 4 and 5 share one.
  const after = [
    ['hip:10', 'hd:100001'], ['hip:12', 'hd:7'], ['gl:GJ_9140'], ['hip:13', 'hd:6'], ['hd:50', 'gaia_dr3:444'], ['hd:50', 'gaia_dr3:555'],
  ];

  it('follows the canonical designation, through a stored bridge and a traded HD', () => {
    const { pairs, dropped, added } = pairRecords(
      [['hip:10', 'hd:100001'], ['hip:12', 'hd:6'], ['gl:Gl_157.1'], ['hip:13', 'hd:7'], ['hd:50'], ['hd:999']],
      after, [{ a: 'gl:Gl_157.1', b: 'gl:GJ_9140' }],
    );
    expect([...pairs]).toEqual([[0, 0], [1, 1], [2, 2], [3, 3]]);
    expect(dropped).toEqual([4, 5]);
    expect(added).toEqual([4, 5]);
  });

  it('keeps, of two records now one, the one its higher-ranked designation names', () => {
    const { pairs, dropped } = pairRecords([['gaia_dr3:1'], ['hip:10']], [['hip:10', 'gaia_dr3:1']], []);
    expect([...pairs]).toEqual([[1, 0]]);
    expect(dropped).toEqual([0]);
  });

  it('refuses a stored bridge that joins two records', () => {
    expect(() => pairRecords([['hip:10']], [['hip:10'], ['hip:12']], [{ a: 'hip:10', b: 'hip:12' }])).toThrow(/joins 2 manifest records/);
  });
});
