import { describe, expect, it } from 'vitest';

import { glieseTsv } from '../../gliese-fixture';
import { parseGlieseTsv } from '../../gliese-parse-pure';
import { GLIESE } from '../../gliese-source';
import { indexCns5, type PrimaryTables } from '../../spine/primaries-audit-pure';
import type { Cns5Row } from '../../classic-ids/classic-ids-parse';
import type { SimbadXids } from '../../spectral/spectral-resolve';
import type { RowDeriver } from '../binding/binding-outcomes-pure';
import type { BindingDispositionRow } from '../binding/binding-review-dispositions-pure';
import { bindingReviewKey } from '../ledger-rows-pure';
import { v70aCohort } from './v70a-cohort-pure';

const star = (name: string, comp = '', hd = '') => `${name}\t${comp}\t12.0\t\t\t\t\t\t${hd}`;
const census = (cns5: number, gj: string, gjComp: string | null, gaiaSourceId: string | null, hip: number | null = null): Cns5Row =>
  ({ cns5, gj, gjComp, gaiaSourceId, hip, astrometry: null });
const object = (o: Partial<SimbadXids>): SimbadXids => ({ oid: 1, hip: null, tyc: null, gj: null, ...o });

interface Sky {
  /** The source each GJ derives; `refused` names one the gates turned down. */
  derives?: Record<string, string>;
  refused?: Record<string, string>;
  cns5?: readonly Cns5Row[];
  objects?: Record<string, SimbadXids>;
  sourceless?: readonly SimbadXids[];
  placeGls?: readonly string[];
  dispositions?: readonly { gl: string; keep_source_id: string }[];
}

function cohort(rows: readonly string[], sky: Sky = {}) {
  const derive = (({ tyc, gl }: { tyc: string; gl: string }) => {
    const sourceId = sky.derives?.[tyc || gl] ?? null;
    const reached = sourceId ?? sky.refused?.[gl];
    return { derived: {
      sourceId, ranked: reached === undefined ? [] : [{ sourceId: reached }], rejected: sourceId === null && reached !== undefined ? [{ sourceId: reached }] : [],
    } };
  }) as unknown as RowDeriver;
  const cns5 = sky.cns5 ?? [];
  const { gls, listed, covered } = v70aCohort({
    tables: {
      gliese: parseGlieseTsv(glieseTsv(...rows), GLIESE), cns5,
      simbadBySourceId: new Map(Object.entries(sky.objects ?? {})), simbadSourceless: sky.sourceless ?? [],
    } as unknown as PrimaryTables,
    idx: indexCns5(cns5),
    placeGls: sky.placeGls ?? [],
    places: { tycs: new Set(['1-1-1']), hips: new Set([10]), hds: new Set([100]), onSource: new Map([['crossed', { tyc: '1-1-1', hip: null }]]) },
    derive,
    dispositions: new Map((sky.dispositions ?? []).map(
      (d) => [bindingReviewKey({ tyc: '', hip: '', hd: '', gl: d.gl }), d as unknown as BindingDispositionRow])),
  });
  return { gls, listed: listed.map(({ row, reason, evidence }) => [`${row.name}${row.comp}`, reason, evidence]), covered: covered.map(({ row, seeded, own }) => [row.cns5, seeded, own]) };
}

describe('v70aCohort', () => {
  it('seeds a row a candidate source, a SIMBAD object, a CNS5 row or a review names, bound or not', () => {
    const { gls, listed } = cohort([star('NN 3001'), star('NN 3002'), star('NN 3003'), star('NN 3004'), star('NN 3005'), star('NN 3006')], {
      derives: { 'GJ 3001': 's1' }, refused: { 'GJ 3002': 's2' }, sourceless: [object({ gj: '3003' })],
      cns5: [census(4, '3004', null, null)], dispositions: [{ gl: 'GJ 3005', keep_source_id: '' }],
    });
    expect(gls).toEqual(['GJ 3001', 'GJ 3002', 'GJ 3003', 'GJ 3004', 'GJ 3005']);
    expect(listed).toEqual([['NN 3006', 'unidentified', '']]);
  });

  it('judges no row for the Sun', () => {
    expect(cohort([star('Sun'), star('NN 3001')])).toMatchObject({ gls: [], listed: [['NN 3001', 'unidentified', '']] });
  });

  it('lists a row whose star is a place, by the HD it prints or by SIMBAD\'s or CNS5\'s word', () => {
    expect(cohort([star('Gl 1', '', '100'), star('Gl 2', '', '999'), star('Gl 3'), star('Gl 4'), star('Gl 5')], {
      derives: { 'Gl 2': 's2', 'Gl 3': 's3' }, objects: { s3: object({ tyc: '1-1-1' }) },
      sourceless: [object({ gj: '4', hip: 10 })], cns5: [census(5, '5', null, null, 10)],
    })).toEqual({
      gls: ['Gl 2'],
      listed: [['Gl 1', 'hd_on_record', 'HD 100'], ['Gl 3', 'star_on_record', 'TYC 1-1-1'], ['Gl 4', 'star_on_record', 'HIP 10'], ['Gl 5', 'star_on_record', 'HIP 10']],
      covered: [],
    });
  });

  it('lists a row on the source a place binds, and seeds it where the place binds another', () => {
    const rows = [star('NN 3001')];
    expect(cohort(rows, { derives: { 'GJ 3001': 'crossed', '1-1-1': 'crossed' } }).listed).toEqual([['NN 3001', 'star_on_record', 'TYC 1-1-1']]);
    expect(cohort(rows, { derives: { 'GJ 3001': 'crossed', '1-1-1': 'other' } }).gls).toEqual(['GJ 3001']);
  });

  it('takes no place from the object of a source the gates refused', () => {
    expect(cohort([star('NN 3001')], { refused: { 'GJ 3001': 's' }, objects: { s: object({ hip: 10 }) } }).gls).toEqual(['GJ 3001']);
  });

  it('leaves the later components of a number a place carries to that place, and judges an earlier one', () => {
    const sky = { derives: { 'Gl 1A': 'a', 'Gl 1B': 'b', 'Gl 1C': 'c' } };
    const rows = [star('Gl 1', 'A'), star('Gl 1', 'B'), star('Gl 1', 'C')];
    expect(cohort(rows, { ...sky, placeGls: ['Gl 1B'] })).toMatchObject({
      gls: ['Gl 1A'], listed: [['Gl 1B', 'component', 'Gl 1B'], ['Gl 1C', 'component', 'Gl 1B']],
    });
  });

  it('seeds each component with a source of its own, and no second row on one source', () => {
    expect(cohort([star('Gl 1', 'A'), star('Gl 1', 'B'), star('Gl 1', 'C'), star('Gl 1', 'D')], {
      derives: { 'Gl 1A': 'a', 'Gl 1B': 'b', 'Gl 1C': 'a' }, refused: { 'Gl 1D': 'd' },
    })).toMatchObject({ gls: ['Gl 1A', 'Gl 1B'], listed: [['Gl 1C', 'component', 'Gl 1A'], ['Gl 1D', 'component', 'Gl 1A']] });
  });

  it('counts a reviewed star\'s derived source as its own too', () => {
    expect(cohort([star('Gl 1', 'A'), star('Gl 1', 'B')], {
      derives: { 'Gl 1A': 'a', 'Gl 1B': 'a' }, dispositions: [{ gl: 'Gl 1A', keep_source_id: 'kept' }],
    })).toMatchObject({ gls: ['Gl 1A'], listed: [['Gl 1B', 'component', 'Gl 1A']] });
  });

  it('makes a row nothing held names the component of an earlier star under its number', () => {
    const rows = [star('Gl 1', 'A'), star('Gl 1', 'B')];
    expect(cohort(rows, { derives: { 'Gl 1A': 'a' } }).listed).toEqual([['Gl 1B', 'component', 'Gl 1A']]);
    expect(cohort(rows, { derives: { 'Gl 1A': 'a' }, cns5: [census(1, '1', 'C', 'c')] }).listed).toEqual([['Gl 1B', 'component', 'Gl 1A']]);
  });

  it('leaves a system entry no source is held for to the components CNS5 numbers', () => {
    expect(cohort([star('NN 3001')], {
      sourceless: [object({ gj: '3001' })], cns5: [census(1, '3001', 'A', 'a'), census(2, '3001', 'B', null)],
    })).toEqual({ gls: [], listed: [['NN 3001', 'cns5_components', 'GJ 3001A|GJ 3001B']], covered: [] });
  });

  it('answers for CNS5\'s rows of its own star and the ones reaching no source, leaving the rest to the census', () => {
    expect(cohort([star('NN 3001')], {
      derives: { 'GJ 3001': 'a', 'GJ 3001A': 'a', 'GJ 3001B': 'b' },
      cns5: [census(1, '3001', 'A', 'a'), census(2, '3001', 'B', 'b'), census(3, '3001', 'C', 'c'), census(4, '3001', 'D', null)],
    }).covered).toEqual([[1, 'GJ 3001', true], [3, 'GJ 3001', false], [4, 'GJ 3001', false]]);
  });
});
