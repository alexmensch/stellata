import { describe, expect, it } from 'vitest';

import {
  parseCatalogRowIndexMap, resolveMultiplesIdx, serializeCatalogRowIndexSidecar,
  type CatalogRowIndexMap,
} from './catalog-row-index-map-pure';

const MAP: CatalogRowIndexMap = {
  byGaia: { 1: 100, 2: 200 },
  byHip: { 14576: 300 },
  bySynth: { 'synth-03082+4057-Ab': 400 },
};
const SYNTH = 'synth-03082+4057-Ab';
const SHA1 = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
const SIDECAR = { multiplesSha1: SHA1, ...MAP };

describe('parseCatalogRowIndexMap', () => {
  it('reads back what the serializer writes', () => {
    expect(parseCatalogRowIndexMap(serializeCatalogRowIndexSidecar(SHA1, MAP))).toEqual(SIDECAR);
  });

  it('throws on a missing section, never reading it as empty', () => {
    expect(() => parseCatalogRowIndexMap(JSON.stringify({ multiplesSha1: SHA1, byGaia: {}, byHip: {} })))
      .toThrow(/bySynth is missing/);
  });

  it('throws on a missing or malformed multiplesSha1', () => {
    expect(() => parseCatalogRowIndexMap(JSON.stringify(MAP))).toThrow(/multiplesSha1/);
    expect(() => parseCatalogRowIndexMap(JSON.stringify({ ...MAP, multiplesSha1: 'x' }))).toThrow(/multiplesSha1/);
  });

  it('throws on an entry that is not a record index', () => {
    expect(() => parseCatalogRowIndexMap(JSON.stringify({ ...SIDECAR, byHip: { 1: -1 } })))
      .toThrow(/byHip\[1\]/);
    expect(() => parseCatalogRowIndexMap(JSON.stringify({ ...SIDECAR, byGaia: { 1: '7' } })))
      .toThrow(/byGaia\[1\]/);
  });
});

describe('resolveMultiplesIdx', () => {
  const UNHELD = 'synth-99999+9999-Z';

  it('walks synth, then gaia, then hip', () => {
    expect(resolveMultiplesIdx('1', 14576, SYNTH, MAP)).toBe(400);
    expect(resolveMultiplesIdx('1', 14576, UNHELD, MAP)).toBe(100);
    expect(resolveMultiplesIdx('999', 14576, UNHELD, MAP)).toBe(300);
  });

  it('is null when no section holds a key', () => {
    expect(resolveMultiplesIdx('999', 1, UNHELD, MAP)).toBeNull();
    expect(resolveMultiplesIdx(null, null, UNHELD, MAP)).toBeNull();
  });
});
