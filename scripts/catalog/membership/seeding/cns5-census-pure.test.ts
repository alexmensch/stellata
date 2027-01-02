import { describe, expect, it } from 'vitest';

import type { Cns5Row } from '../../classic-ids/classic-ids-parse';
import { glieseTsv } from '../../gliese-fixture';
import { parseGlieseTsv } from '../../gliese-parse-pure';
import { GLIESE } from '../../gliese-source';
import { indexCns5 } from '../../primaries/primaries-index-pure';
import type { RowDeriver } from '../binding/binding-outcomes-pure';
import { cns5Census } from './cns5-census-pure';
import type { Places } from './v70a-cohort-pure';

const row = (cns5: number, gj: string, gjComp: string | null = null, over: Partial<Cns5Row> = {}): Cns5Row =>
  ({ cns5, gj, gjComp, gaiaSourceId: null, hip: null, astrometry: null, ...over });

const gliese = parseGlieseTsv(glieseTsv('Gl 65\tA\t12.0\t\t\t\t\t\t', 'Gl 86\tA\t6.0\t\t\t\t\t\t', 'Gl 537\tA\t9.0\t\t\t\t\t\t'), GLIESE);
const SEED = { place: { tyc: '1-1-1', hip: 10 }, hds: [100] };
const places: Places = { tycs: new Set(['1-1-1']), hips: new Set([10]), hds: new Set(), onSource: new Map([['S1', SEED]]) };
/** Every row binds the source CNS5 prints for it, and the place binds S1. */
const census = (cns5: Cns5Row[], over: Partial<Parameters<typeof cns5Census>[0]> = {}) => {
  const idx = indexCns5(cns5);
  const sourceOf = new Map(cns5.map((r) => [`GJ ${r.gj}${r.gjComp ?? ''}`, r.gaiaSourceId]));
  const derive = (({ tyc, gl }) => ({ derived: { sourceId: tyc === '' ? sourceOf.get(gl.replace(/^Gl /, 'GJ ')) ?? null : 'S1' } })) as RowDeriver;
  const r = cns5Census({
    tables: { cns5, gliese, glAliases: new Map([['157.1', ['9140']]]) }, idx, placeGls: [], systemGls: [], cohort: { gls: [], onSource: new Map(), covered: [] },
    places, derive, ...over,
  });
  return { gls: r.gls, onRecord: r.onRecord.map(({ row: { cns5: id }, of, reason }) => [id, of, reason]) };
};

describe('cns5Census', () => {
  it('seeds a star no other record is, under the prefix V/70A prints its number with', () => {
    expect(census([row(1, '10001'), row(2, '65', 'B'), row(0, 'Sun')])).toEqual({ gls: ['GJ 10001', 'Gl 65B'], onRecord: [] });
  });

  it('passes over the row of a number a record ships, however many letters it prints', () => {
    expect(census([row(1, '10001'), row(2, '20', 'AB')], { placeGls: ['GJ 10001', 'GJ 20A'] })).toEqual({ gls: [], onRecord: [] });
  });

  it('passes over the row of a number a stored link joins to one a record ships', () => {
    expect(census([row(1, '9140')], { cohort: { gls: ['Gl 157.1'], onSource: new Map(), covered: [] } })).toEqual({ gls: [], onRecord: [] });
  });

  it('leaves a whole V/70A system to a record with a Tycho-2 entry, and only the one number to any other', () => {
    const b = [row(1, '86', 'B'), row(2, '537', 'B')];
    expect(census(b, { placeGls: ['Gl 86A', 'Gl 537A'], systemGls: ['Gl 86A'] }).gls).toEqual(['Gl 537B']);
  });

  it('says why a row founds no record, and names the record: its HIP, its source, the first row of its number, or a companion\'s', () => {
    expect(census([row(1, '30', null, { hip: 10 }), row(2, '31', null, { gaiaSourceId: 'S1' }), row(3, '32'), row(4, '32'), row(5, '33', 'B', { hip: 10, gaiaSourceId: 'S7' })])).toEqual({
      gls: ['GJ 32'], onRecord: [[1, 'hip:10', 'same_hip'], [2, 'hip:10', 'same_source'], [4, 'gl:GJ_32', 'same_number'], [5, 'hip:10', 'companion']],
    });
  });

  it('names a record with no HIP by the HD it ships', () => {
    const onEntry = { ...places, onSource: new Map([['S1', { place: { tyc: '1-1-1', hip: null }, hds: [101] }]]) };
    expect(census([row(1, '31', null, { gaiaSourceId: 'S1' })], { places: onEntry }).onRecord).toEqual([[1, 'hd:101', 'same_source']]);
  });

  it('seeds one star for two numbers on one source', () => {
    const pair = [row(1, '40', null, { gaiaSourceId: 'S4' }), row(2, '41', null, { gaiaSourceId: 'S4' })];
    expect(census(pair)).toEqual({ gls: ['GJ 40'], onRecord: [[2, 'gl:GJ_40', 'same_source']] });
  });

  it('seeds nothing for a row the V/70A cohort answers for, or on a source it took', () => {
    const cohort = { gls: ['Gl 200'], onSource: new Map([['S9', 'Gl 200']]), covered: [{ row: row(5, '65', 'C'), seeded: 'Gl 65A', own: false }] };
    expect(census([row(5, '65', 'C'), row(6, '9200', null, { gaiaSourceId: 'S9' })], { cohort })).toEqual({ gls: [], onRecord: [[6, 'gl:Gl_200', 'same_source']] });
  });
});
