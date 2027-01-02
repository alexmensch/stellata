import { describe, expect, it } from 'vitest';

import { companionEntry, type CuratedCoincidence } from '../../binaries/load/coincident/coincident-companions-pure';
import { parseTyc2HdCorrectionsTsv } from '../classic-ids/crossed-hd/crossed-hd-pure';
import type { Tyc2HdRow } from '../classic-ids/classic-ids-parse';
import type { FlamsteedRefusalRow } from '../flamsteed/flamsteed-refusals-pure';
import type { SimbadTycHdRow } from '../simbad/simbad-tyc-hd-parse';
import { erratumId } from './erratum-pure';
import { cellErrata, coincidentErrata, crossIndexErrata, faultErrata, flamsteedErrata, mscErrata, observedErrata, tyc2HdErrata } from './feeds-pure';

const FROM = { file: 'fixture/rows.tsv', hint: 'Curate it.' };
const faulted = (rows: string) => faultErrata(`k\tships\tfault\tevidence\n${rows}`, FROM, {
  columns: ['ships'], evidence: 'evidence', states: (c) => ({ printed: null, corrected: [c.ships] }),
});

describe('faultErrata', () => {
  it('states one erratum per cell at fault, and none for a row that is ours', () => {
    const rows = faulted('a\t5\tiv25/TYC 1-1-1/HD|simbad/TYC 1-1-1/HD\t"both ""wrong"""\nb\t6\tours\twhy\n');
    expect(rows.map(erratumId)).toEqual(['iv25/TYC 1-1-1/HD', 'simbad/TYC 1-1-1/HD']);
    expect(rows[0]).toMatchObject({ error: 'TYC 1-1-1 HD', corrected: ['5'], evidence: 'both "wrong"', statedIn: FROM.file });
  });

  it('fails a blank fault, an unknown catalogue and a faulted row without evidence', () => {
    expect(() => faulted('a\t5\t\twhy\n')).toThrow(/rows\.tsv:2: fault is blank/);
    expect(() => faulted('a\t5\tnope/x/HD\twhy\n')).toThrow(/rows\.tsv:2: "nope\/x\/HD" is no <catalogue>/);
    expect(() => faulted('a\t5\tiv25/x/Hd\twhy\n')).toThrow(/names no column of iv25: HD/);
    expect(() => faulted('a\t5\tiv25/x/HD\t\n')).toThrow(/evidence: is empty/);
  });
});

describe('cellErrata', () => {
  it('turns an added correction row into an erratum, an empty cell reading as absent', () => {
    const [row] = cellErrata('wgsn_id\tcolumn\tprinted\tvalue\tevidence\n7\tVmag\tG1.0\t\ta G\n', FROM, 'wgsn', { column: 'wgsn_id', prefix: 'wgsnFaints' });
    expect([erratumId(row), row.printed, row.corrected]).toEqual(['wgsn/wgsnFaints 7/Vmag', ['G1.0'], []]);
  });
});

describe('mscErrata', () => {
  it('states an orbit\'s two velocities as one cell', () => {
    const [row] = mscErrata('wds_id\tsyst\tper\tprinted_k1_kms\tprinted_k2_kms\tk1_kms\tk2_kms\tevidence\n1+1\tA,B\t9.5\t10.0\t13.8\t13.8\t10.0\twhy\n', FROM);
    expect([erratumId(row), row.printed, row.corrected]).toEqual(['msc/WDS 1+1 A,B P=9.5/K1,K2', ['10.0', '13.8'], ['13.8', '10.0']]);
  });
});

describe('coincidentErrata', () => {
  it('states both entries of a star listed twice, blaming neither, and nothing for two stars or an undecided pair', () => {
    const pair = { wdsId: '1+1', first: companionEntry('AB')!, second: companionEntry('AC')!, reason: 'why' };
    const verdicts: CuratedCoincidence[] = [
      { ...pair, verdict: 'one-star', magnitudesFrom: 'second' }, { ...pair, verdict: 'two-stars' }, { ...pair, verdict: 'undecided' },
    ];
    expect(coincidentErrata(verdicts, FROM.file).map((e) => [erratumId(e), e.printed, e.corrected, e.evidence]))
      .toEqual([['wds/1+1 AB AC/pair', ['AB', 'AC'], null, 'AB and AC list one star twice; AC has the magnitudes that fit it. why']]);
  });
});

describe('crossIndexErrata', () => {
  it('states the designation IV/27A prints on the row, and whose it is', () => {
    const printed = [10, 11].map((hd) => ({ hd, hip: null, bayer: 'm', flamsteed: 23, cst: 'Ori' }));
    const [row] = crossIndexErrata(printed, [{ hd: 10, belongsTo: 11, evidence: 'why' }], FROM.file);
    expect([erratumId(row), row.printed, row.corrected, row.evidence]).toEqual(['iv27a/HD 10/Designation', ['23 m Ori'], [], "The designation is HD 11's. why"]);
  });
});

describe('tyc2HdErrata', () => {
  const iv25 = (tyc: string, hd: number): Tyc2HdRow => ({ tyc, hd, nHd: 1, nTyc: 1, statedBy: 'iv25' });
  const simbad = (tyc: string, hd: string): [string, SimbadTycHdRow] => [tyc, { hdIdents: [hd], simbadOid: 1, mainId: null }];
  const errata = (rows: string, printed: Parameters<typeof tyc2HdErrata>[1]) => tyc2HdErrata(
    parseTyc2HdCorrectionsTsv(`tyc\thd\tprinted_on\tauthority\tprinted\n${rows}`, FROM), printed, FROM.file,
  ).map((e) => [erratumId(e), e.printed, e.corrected]);

  it('names only the catalogue that prints the other number', () => {
    expect(errata('1-1-1\t10\t\thd_magnitude\t8.1\n1-1-2\t11\t\thd_magnitude\t8.5\n', {
      iv25: [iv25('1-1-1', 11), iv25('1-1-2', 11)], simbad: new Map([simbad('1-1-1', '10A'), simbad('1-1-2', '10')]),
    })).toEqual([['iv25/TYC 1-1-1/HD', ['11'], ['10']], ['simbad/TYC 1-1-2/HD', ['10'], ['11']]]);
  });

  it('takes SIMBAD naming another number as no evidence against IV/25', () => {
    expect(errata('1-1-1\t10\t\tsimbad\t\n', { iv25: [iv25('1-1-1', 11)], simbad: new Map([simbad('1-1-1', '10')]) })).toEqual([]);
  });

  it('puts a number on the wrong entry against that entry, and leaves out a blend and a filled gap', () => {
    expect(errata('1-1-1\t10\t1-1-2\thd_magnitude\t8.1\n2-1-1\t20\t2-1-2\thd_combined_light\t7.7\n4-1-1\t40\t4-1-2\thd_extension\t1 2 3\n3-1-1\t30\t\thd_extension\t1 2 3\n', {
      iv25: [iv25('1-1-2', 10), iv25('2-1-2', 20), iv25('4-1-2', 40)], simbad: new Map(),
    })).toEqual([['iv25/TYC 1-1-2/HD', ['10'], []]]);
  });
});

describe('flamsteedErrata', () => {
  const refusal = (r: Partial<FlamsteedRefusalRow>): FlamsteedRefusalRow => ({
    source: 'iv27a', simbadOid: null, hip: '85365', hd: '157950', designation: '47 Oph', reason: 'another_star', evidence: 'x', ...r,
  });

  it('ties the catalogues printing one number together, and takes no other refusal', () => {
    const rows = flamsteedErrata([refusal({}), refusal({ source: 'simbad' }), refusal({ reason: 'past_count' })], FROM.file);
    expect(rows.map((e) => [erratumId(e), e.error])).toEqual([['iv27a/HD 157950/Designation', '47 Oph'], ['simbad/HD 157950/Designation', '47 Oph']]);
  });
});

describe('observedErrata', () => {
  it('requires what the catalogue prints, and names an unnamed error by its cell', () => {
    const header = 'id\terror\tprinted\tcorrected\tevidence\n';
    expect(observedErrata(`${header}i239/HIP 1/HD\t\t5\t6\twhy\n`, FROM)[0]).toMatchObject({ error: 'HIP 1 HD', printed: ['5'] });
    expect(() => observedErrata(`${header}i239/HIP 1/HD\t\t\t6\twhy\n`, FROM)).toThrow(/printed: is empty/);
  });
});
