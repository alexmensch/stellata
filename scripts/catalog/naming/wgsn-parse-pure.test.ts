import { describe, it, expect } from 'vitest';

import { listingFiles, openDeclared } from '../../util/sources/source';
import {
  FAINTS_HEADER,
  NEC_HEADER,
  parseFaintsCorrections,
  parseNecCorrections,
  parseNecCsv,
  parseWgsnFaintsCsv,
} from './wgsn-parse-pure';
import { WGSN_FAINTS } from './wgsn-faints-source';

const NEC = { file: 'fixture/iau-wgsn/NEC.csv', hint: 'Re-run the refresh.' };
const FAINTS = { file: 'fixture/iau-wgsn/wgsnFaints.csv', hint: 'Re-run the refresh.' };
const CORRECTIONS = { file: 'fixture/iau-wgsn/wgsn_faints_corrections.tsv', hint: 'h' };
const NO_CORRECTIONS = { sets: [], file: CORRECTIONS.file };

describe('parseNecCsv', () => {
  it('decodes keys, null spellings, and HD component letters', () => {
    const rows = parseNecCsv([
      NEC_HEADER,
      '5,,HIP 88,0.269,-48.8,5.698,5.489,G6/8III,9081,224834,τ Phoenicis,Phoenix,546.06,0.911,,',
      '3,,,0.143,-53.09,6.48,6.415,~,_,224782A,null,Phoenix,193.01,0.616,,',
    ].join('\n'), NEC, NO_CORRECTIONS);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      hip: 88, hr: 9081, hd: 224834, hdComponent: null,
      bayerOther: 'τ Phoenicis', vmag: 5.698, source: 'nec', name: null,
    });
    expect(rows[1]).toMatchObject({
      hip: null, hr: null, hd: 224782, hdComponent: 'A', bayerOther: null,
    });
  });

  it('splits component letters off both key columns, and reads - as null', () => {
    const rows = parseNecCsv([
      NEC_HEADER,
      '1,,HIP 518A,0.1,1.0,5.0,4.9,G0,-,62264AB,κ Ceti,Cetus,10,0.6,,',
      '2,,-,0.2,2.0,6.0,5.9,B9,-,-,* bet Cen B,Centaurus,20,0.1,,',
    ].join('\n'), NEC, NO_CORRECTIONS);
    expect(rows[0]).toMatchObject({
      hip: 518, hipComponent: 'A', hr: null, hd: 62264, hdComponent: 'AB',
    });
    expect(rows[1]).toMatchObject({
      hip: null, hipComponent: null, hr: null, hd: null, hdComponent: null,
    });
  });

  it('fails loudly on a key shape neither parsed nor a null spelling', () => {
    const line = '1,,HIP 518 A,0.1,1.0,5.0,4.9,G0,,1,,Cetus,10,0.6,,';
    expect(() => parseNecCsv([NEC_HEADER, line].join('\n'), NEC, NO_CORRECTIONS))
      .toThrow(/unparsed HIP cell "HIP 518 A"/);
  });

  it('rejects a drifted header', () => {
    expect(() => parseNecCsv('NEC,Name,HIP\n1,,', NEC, NO_CORRECTIONS)).toThrow(/header drifted/);
  });
});

describe('parseWgsnFaintsCsv', () => {
  it('decodes names, keys and the null spellings', () => {
    const rows = parseWgsnFaintsCsv([
      FAINTS_HEADER,
      '10001,Citadelle,HIP 1547,4.82,14.05,8.52,K0,,1502,,Pisces,546.31,0.92,,,',
      '10007,Mpingo,,29.26,0.75,10.56,G2,,_,WASP-71,Cetus,,0.79,,,_',
    ].join('\n'), FAINTS, NO_CORRECTIONS);
    expect(rows[0]).toMatchObject({
      name: 'Citadelle', hip: 1547, hd: 1502, wds: null, source: 'faints',
    });
    expect(rows[1]).toMatchObject({
      name: 'Mpingo', hip: null, hd: null, bayerOther: 'WASP-71', wds: null,
    });
  });

  // The 2025-05 release leaves WDS empty in all 132 rows, so the build pins
  // the cell count at zero — this covers the column the pin protects.
  it('reads a populated WDS cell when upstream supplies one', () => {
    const rows = parseWgsnFaintsCsv([
      FAINTS_HEADER,
      '10002,Toliman,HIP 71683,219.9,-60.83,-0.01,G2,,128620,,Centaurus,4.4,0.71,,,14396-6050B',
    ].join('\n'), FAINTS, NO_CORRECTIONS);
    expect(rows[0].wds).toBe('14396-6050B');
  });
});

describe('NEC.csv corrections', () => {
  const ROW = '4468,,HIP 100893A,174.1456078,-33.57005998,5.89,,~,4469,100893A,* 22 Crt A,Crater,,,,';
  const parsed = (csvRow: string) => parseNecCsv([NEC_HEADER, csvRow].join('\n'), NEC, {
    sets: parseNecCorrections('nec\tcolumn\tprinted\tvalue\tevidence\n4468\tHIP\tHIP 100893A\tHIP 56620A\tx\n', CORRECTIONS), file: CORRECTIONS.file,
  });

  it('sets the cell it refutes before the parse reads it', () => {
    expect(parsed(ROW)[0]).toMatchObject({ hip: 56620, hipComponent: 'A', hd: 100893 });
  });

  it('fails once the file states something else there', () => {
    expect(() => parsed(ROW.replace('HIP 100893A', 'HIP 1A'))).toThrow(/corrects HIP "HIP 100893A", but the .* states "HIP 1A"/);
  });
});

describe('wgsnFaints.csv Vmag', () => {
  const G_ROW = '10032,Atakoraka,,101.1,-32.8,G12.53,,,_,WASP-64,CanisMajor,,,,,_';
  const fix = (body: string) => ({
    sets: parseFaintsCorrections(`wgsn_id\tcolumn\tprinted\tvalue\tevidence\n${body}`, CORRECTIONS),
    file: CORRECTIONS.file,
  });

  it('reads strictly: a G magnitude in the V column fails the parse', () => {
    expect(() => parseWgsnFaintsCsv([FAINTS_HEADER, G_ROW].join('\n'), FAINTS, NO_CORRECTIONS))
      .toThrow('fixture/iau-wgsn/wgsnFaints.csv row 10032: "G12.53" is not a decimal number');
  });

  it('a curated correction empties the cell before the parse reads it', () => {
    const [row] = parseWgsnFaintsCsv([FAINTS_HEADER, G_ROW].join('\n'), FAINTS, fix('10032\tVmag\tG12.53\t\tG in the V column\n'));
    expect(row.vmag).toBeNull();
  });

  it('refuses a correction keying no row, restating the cell, or naming no column or evidence', () => {
    const csv = [FAINTS_HEADER, G_ROW].join('\n');
    expect(() => parseWgsnFaintsCsv(csv, FAINTS, fix('99999\tVmag\tG12.53\t\tx\n')))
      .toThrow('fixture/iau-wgsn/wgsn_faints_corrections.tsv: row "99999" matches no fixture/iau-wgsn/wgsnFaints.csv row');
    expect(() => parseWgsnFaintsCsv(csv, FAINTS, fix('10032\tVmag\tG12.53\tG12.53\tx\n')))
      .toThrow(/sets Vmag to the value the fixture\/iau-wgsn\/wgsnFaints\.csv already states/);
    expect(() => fix('10032\tVmagg\tG12.53\t\tx\n')).toThrow(/column: "Vmagg" is not one of/);
    expect(() => parseWgsnFaintsCsv(csv.replace('G12.53', '12.7'), FAINTS, fix('10032\tVmag\tG12.53\t\tx\n')))
      .toThrow(/corrects Vmag "G12\.53", but the .* states "12\.7"/);
    expect(() => fix('10032\tVmag\tG12.53\t\t\n')).toThrow(/row 10032 states no evidence/);
  });

  it('the committed file parses strictly under the committed corrections', () => {
    const [faints, correctionsFile] = listingFiles(WGSN_FAINTS.files()).map((file) => ({ file, hint: WGSN_FAINTS.hint }));
    const text = openDeclared(faints).text();
    const corrections = parseFaintsCorrections(openDeclared(correctionsFile).text(), correctionsFile);
    expect(corrections.map((c) => c.key)).toEqual(['10032', '10039', '10117']);
    expect(() => parseWgsnFaintsCsv(text, FAINTS, NO_CORRECTIONS)).toThrow(/is not a decimal number/);
    expect(WGSN_FAINTS.read()).toHaveLength(132);
  });
});
