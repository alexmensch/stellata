import { describe, it, expect } from 'vitest';

import { keptTycSources, parseGaiaHipXmatchTsv, parseGaiaTycXmatchTsv } from './gaia-xmatch';

const FROM = { file: 'fixture.tsv', hint: 'h' };

describe('gaia-xmatch / parseGaiaHipXmatchTsv', () => {
  it('parses a minimal TSV with header + one row', () => {
    const text = [
      'hip\tgaia_source_id\tangular_distance\tnumber_of_neighbours\txm_flag',
      '2\t2341871673090078592\t0.043826\t1\t8',
    ].join('\n');
    const m = parseGaiaHipXmatchTsv(text, FROM).sources;
    expect(m.size).toBe(1);
    expect(m.get(2)).toBe('2341871673090078592');
  });

  it('keeps gaia_source_id as a decimal string (preserves bits beyond 2^53)', () => {
    // Gaia DR3 source_ids exceed Number.MAX_SAFE_INTEGER (2^53-1).
    const text = [
      'hip\tgaia_source_id\tangular_distance',
      '12345\t9876543210123456789\t0.001',
    ].join('\n');
    const m = parseGaiaHipXmatchTsv(text, FROM).sources;
    expect(m.get(12345)).toBe('9876543210123456789');
  });

  it('keeps the nearest match per HIP on duplicate rows', () => {
    const text = [
      'hip\tgaia_source_id\tangular_distance',
      '5\t111\t0.500',
      '5\t222\t0.050',
      '5\t333\t0.200',
    ].join('\n');
    const m = parseGaiaHipXmatchTsv(text, FROM).sources;
    expect(m.get(5)).toBe('222');
  });

  it('states the chosen match\'s angular distance, and none where the row gives none', () => {
    const text = [
      'hip\tgaia_source_id\tangular_distance',
      '5\t111\t0.500',
      '5\t222\t0.050',
      '7\t333\t',
    ].join('\n');
    const { arcsec } = parseGaiaHipXmatchTsv(text, FROM);
    expect(arcsec.get(5)).toBe(0.05);
    expect(arcsec.has(7)).toBe(false);
  });

  it('treats missing angular_distance as +inf so it cannot win the tie-break', () => {
    const text = [
      'hip\tgaia_source_id\tangular_distance',
      '7\t111\t',
      '7\t222\t0.100',
    ].join('\n');
    const m = parseGaiaHipXmatchTsv(text, FROM).sources;
    expect(m.get(7)).toBe('222');
  });

  it('skips rows with a non-numeric or empty hip, or an empty gaia_source_id', () => {
    const text = [
      'hip\tgaia_source_id\tangular_distance',
      '\t111\t0.1',
      '8\t\t0.1',
      '0\t555\t0.1',
      '10\t777\t0.1',
    ].join('\n');
    const m = parseGaiaHipXmatchTsv(text, FROM).sources;
    expect(m.size).toBe(1);
    expect(m.get(10)).toBe('777');
  });

  it('throws on a gaia_source_id that is not digits or is zero-padded, naming the line', () => {
    const text = 'hip\tgaia_source_id\tangular_distance\n9\tnot-a-number\t0.1\n';
    expect(() => parseGaiaHipXmatchTsv(text, FROM)).toThrow(/:2: gaia_source_id: "not-a-number" is not a source_id/);
    const padded = 'hip\tgaia_source_id\tangular_distance\n9\t000\t0.1\n';
    expect(() => parseGaiaHipXmatchTsv(padded, FROM)).toThrow(/:2: gaia_source_id: "000" is not a source_id/);
  });

  it('skips partial-numeric hip and the zero gaia_source_id', () => {
    const text = [
      'hip\tgaia_source_id\tangular_distance',
      '12abc\t111\t0.1', // partial-numeric hip: parseInt would keep 12
      '13\t0\t0.1', // gaia_source_id 0 is the "none" sentinel
      '14\t222\t0.1',
    ].join('\n');
    const m = parseGaiaHipXmatchTsv(text, FROM).sources;
    expect(m.size).toBe(1);
    expect(m.get(14)).toBe('222');
  });

  it('returns an empty map for a header-only file', () => {
    const text = 'hip\tgaia_source_id\tangular_distance';
    expect(parseGaiaHipXmatchTsv(text, FROM).sources.size).toBe(0);
  });

  it('throws if a required column is missing from the header', () => {
    const text = ['hip\tangular_distance', '2\t0.04'].join('\n');
    expect(() => parseGaiaHipXmatchTsv(text, FROM)).toThrow(/gaia_source_id/);
  });

  it('throws on an empty file rather than reporting zero entries', () => {
    // A truncated or unsmudged-LFS input must not read as "the cross-walk
    // has no rows" — that would silently zero every HIP backfill.
    expect(() => parseGaiaHipXmatchTsv('', FROM)).toThrow(/no header row/);
    expect(() => parseGaiaHipXmatchTsv('\n\n', FROM)).toThrow(/no header row/);
  });
});

describe('gaia-xmatch / parseGaiaTycXmatchTsv', () => {
  const TEXT = [
    'tyc\tgaia_source_id\tangular_distance\tnumber_of_neighbours\txm_flag',
    '1-381-1\t111\t0.500',
    '1-381-1\t222\t0.050',
    '3105-2070-1\t333\t0.010',
    '\t444\t0.010',
    '9-9-9\t0\t0.010',
  ].join('\n');

  it('keys on the unpadded tyc string and keeps the nearest match', () => {
    const m = parseGaiaTycXmatchTsv(TEXT, FROM);
    expect(m.get('1-381-1')).toBe('222');
    expect(m.get('3105-2070-1')).toBe('333');
  });

  it('skips empty tyc and the zero gaia_source_id sentinel', () => {
    expect(parseGaiaTycXmatchTsv(TEXT, FROM).size).toBe(2);
  });

  it('admits only the keep set, so the 2.5 M-row table stays a small map', () => {
    const m = parseGaiaTycXmatchTsv(TEXT, FROM, new Set(['3105-2070-1']));
    expect([...m.keys()]).toEqual(['3105-2070-1']);
  });

  it('answers a kept TYC Gaia matches to none, and throws on one it was not read for', () => {
    const keep = new Set(['3105-2070-1', '7-7-7']);
    const sources = keptTycSources(parseGaiaTycXmatchTsv(TEXT, FROM, keep), keep);
    expect(sources.get('3105-2070-1')).toBe('333');
    expect(sources.get('7-7-7')).toBeUndefined();
    expect(() => sources.get('1-381-1')).toThrow(/1-381-1 is outside the keep set/);
  });

  it('throws if a required column is missing from the header', () => {
    expect(() => parseGaiaTycXmatchTsv('tyc\tangular_distance\n1-1-1\t0.1', FROM)).toThrow(
      /gaia_source_id/,
    );
  });
});
