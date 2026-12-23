import { describe, expect, it } from 'vitest';

import { columnTable } from '../../util/tsv/table-pure';
import { componentKey, discovererKey, pairRowKey } from '../component-tokens-pure';
import { parseAthygRows } from './athyg-pure';
import { sourceRowRefText } from '../../util/sources/row-ref-pure';
import { ATHYG_CLASSIC_IDS } from '../../catalog/spine/athyg-classic-ids-source';
import {
  parseAstrometryExclusions, parseComponentSptypeOverrides, parseOpticalPairRejections, parseOrb6ComponentOverrides,
} from './curated-pure';
import { parseNssOrbits } from './gaia-pure';
import { GAIA_NSS } from '../../catalog/sources/gaia-nss-source';
import { MSC_ORBITS } from './msc-source';
import { FIXTURE } from './load-fixture';
import { applyMscVelocityCorrections, parseMscOrbits, parseMscSystems, parseMscVelocityCorrections } from './msc-pure';
import { joinSimbadWdsSpectra, parseSimbadWdsXids, parseSptypeByOid } from './simbad-pure';

const tsv = (text: string) => columnTable(FIXTURE, text);
const csv = (text: string) => columnTable({ ...FIXTURE, delimiter: 'comma' }, text);
const athygTable = (text: string) => [csv(text), ATHYG_CLASSIC_IDS] as const;

const ATHYG_HEADER = '"id","tyc","gaia","hyg","hip","hd","hr","gl","bayer","flam","con",'
  + '"proper","ra","dec","pos_src","dist","x0","y0","z0","dist_src",'
  + '"mag","absmag","ci","mag_src","rv","rv_src","pm_ra","pm_dec",'
  + '"pm_src","vx","vy","vz","spect","spect_src"';

describe('parseAthygRows', () => {
  it('surfaces hip, tyc and gaia, RA in degrees', () => {
    const rows = parseAthygRows(...athygTable([
      ATHYG_HEADER,
      '1,"",,0,,,"","","","","",Sol,0.0,0.0,OTHER,0.0,0.000005,0.0,0.0,OTHER,-26.7,4.85,0.656,OTHER,,OTHER,,,OTHER,,,,G2 V,OTHER',
      '21,"5841-1155-1",2341871673090078592,0,2,,"","","","","",,0.0008,75.48,Hip,219.30,55.93,0.42,212.74,Hip,9.27,-1.45,1.46,Hip,,OTHER,,,Hip,,,,K0V,Hip',
    ].join('\n')));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ proper: 'Sol', hip: null, tyc: null, gaia: null });
    expect(rows[1]).toMatchObject({ hip: 2, tyc: '5841-1155-1', gaia: '2341871673090078592', absmag: -1.45, ci: 1.46 });
    expect(rows[1].raDeg).toBeCloseTo(0.0008 * 15, 12);
    expect(rows.map((r) => sourceRowRefText(r.ref))).toEqual(['athyg:1', 'athyg:21']);
  });

  it('reads `0` as an absent identifier', () => {
    const rows = parseAthygRows(...athygTable([
      ATHYG_HEADER,
      '99,"0","0",0,0,0,"","","","","",Historical,1.0,10.0,OTHER,100.0,80.0,40.0,40.0,OTHER,8.5,5.0,0.5,OTHER,,OTHER,,,OTHER,,,,K0V,Hip',
    ].join('\n')));
    expect(rows[0]).toMatchObject({ hip: null, tyc: null, gaia: null, hd: null });
  });

  it('skips a row with no position or no absolute magnitude', () => {
    const rows = parseAthygRows(...athygTable([
      ATHYG_HEADER,
      '2,"",,0,,,"","","","","",,,10.0,OTHER,100.0,80.0,40.0,40.0,OTHER,8.5,5.0,,OTHER,,OTHER,,,OTHER,,,,,',
      '3,"",,0,,,"","","","","",,1.0,10.0,OTHER,100.0,80.0,40.0,40.0,OTHER,8.5,,,OTHER,,OTHER,,,OTHER,,,,,',
    ].join('\n')));
    expect(rows).toEqual([]);
  });

  it('throws on a missing column rather than reading every row as absent', () => {
    const noDist = ATHYG_HEADER.replace('"dist",', '');
    expect(() => parseAthygRows(...athygTable(`${noDist}\n1,"",,0,,,"","","","","",Sol,0.0,0.0,OTHER\n`)))
      .toThrow(/missing required columns: dist/);
  });
});

describe('curated tables', () => {
  it('reads ORB6 component overrides past the preamble', () => {
    const out = parseOrb6ComponentOverrides(
      '# preamble\nwds_id\tdiscoverer\tcomponents\tsource\n07346+3153\tYY Gem\tCa,Cb\tTorres & Ribas 2002\n', FIXTURE,
    );
    expect(out.get(discovererKey('07346+3153', 'YY Gem'))).toBe('Ca,Cb');
  });

  it('reads component sp_type overrides keyed on the raw comp form', () => {
    const out = parseComponentSptypeOverrides([
      '# preamble line', '# another', 'wds_id\tcomponent\tsp_type\tsource',
      '03082+4057\t2\tK0IV\tKolbas et al. 2015', '08447-5443\tAb\tA4V\tMerand et al. 2011',
    ].join('\n'), FIXTURE);
    expect(out).toEqual(new Map([[componentKey('03082+4057', '2'), 'K0IV'], [componentKey('08447-5443', 'Ab'), 'A4V']]));
  });

  it('refuses a curated row missing a cell it exists to state', () => {
    expect(() => parseComponentSptypeOverrides('wds_id\tcomponent\tsp_type\nX\tA\t\n', FIXTURE))
      .toThrow(/fixture\/binaries\.tsv:2: sp_type: is empty/);
    expect(() => parseAstrometryExclusions('gaia_source_id\treason\n\tblank\n', FIXTURE))
      .toThrow(/fixture\/binaries\.tsv:2: gaia_source_id: is empty/);
  });

  it('reads astrometry exclusions by source_id', () => {
    const out = parseAstrometryExclusions(
      '# preamble\ngaia_source_id\tcomponent\twds_id\treason\n2947050466531873024\tB\t06451-1643\tSirius B blended\n', FIXTURE,
    );
    expect(out.get('2947050466531873024')).toContain('Sirius B');
  });

  it('reads optical pair rejections by pair row', () => {
    const out = parseOpticalPairRejections('# preamble\nwds_id\tcomponents\treason\n14396-6050\tCa,Cb\trefuted\n', FIXTURE);
    expect([...out]).toEqual([[pairRowKey('14396-6050', 'Ca,Cb'), 'refuted']]);
  });
});

describe('parseNssOrbits', () => {
  const header = 'source_id\tnss_solution_type\tperiod\tt_periastron\teccentricity\ta_thiele_innes\tb_thiele_innes'
    + '\tf_thiele_innes\tg_thiele_innes\tinclination\targ_periastron\tmass_ratio\tsignificance\tsemi_amplitude_primary\tsemi_amplitude_secondary';
  const solution = (type: string, period: number, significance: string, sourceId = '7'): string =>
    `${sourceId}\t${type}\t${period}\t\t\t\t\t\t\t\t\t\t${significance}\t\t`;
  const pick = (...rows: string[]) => parseNssOrbits(tsv([header, ...rows].join('\n')), GAIA_NSS);

  it('throws on a renamed column rather than reading every orbit without it', () => {
    expect(() => parseNssOrbits(tsv(`${header.replace('\tperiod\t', '\torbital_period\t')}\n1\tSB1\t9.1\t\t\t\t\t\t\t\t\t\t\t\t\n`), GAIA_NSS))
      .toThrow(/missing required columns: period/);
  });

  it('reads the orbit columns', () => {
    const m = parseNssOrbits(tsv(`${header}\n33711199137024\tOrbital\t773.09\t143.0\t0.33\t-0.83\t-0.69\t0.45\t-0.99\t\t\t\t41.2\t30\t60\n`), GAIA_NSS);
    expect(m.get('33711199137024')).toMatchObject({
      solutionType: 'Orbital', period: 773.09, tPeriastron: 143.0, eccentricity: 0.33, gThieleInnes: -0.99, argPeriastron: null, velocities: { k1Kms: 30, k2Kms: 60 },
    });
  });

  it('cites every solution of the source from the picked row', () => {
    const m = pick(solution('SB1', 1, '5'), solution('Orbital', 2, '9'), solution('SB1', 3, '5', '8'));
    expect(m.get('7')).toMatchObject({ solutionType: 'Orbital', origin: { kind: 'group', key: '7', lines: [2, 3] } });
    expect(m.get('8')?.origin.lines).toEqual([4]);
  });

  it('keeps a source\'s best-tier solution, in either file order', () => {
    const tiers: Array<[string, string]> = [
      ['SB1', 'EclipsingBinary'], ['SB2', 'SB1C'], ['EclipsingSpectro', 'SB1'], ['SB2C', 'EclipsingBinary'],
      ['Orbital', 'SB2'], ['AstroSpectroSB1', 'SB1'], ['OrbitalTargetedSearchValidated', 'EclipsingSpectro'],
    ];
    for (const [better, worse] of tiers) {
      const rows = [solution(better, 1, '5'), solution(worse, 2, '90')];
      expect(pick(...rows).get('7')?.solutionType).toBe(better);
      expect(pick(...rows.reverse()).get('7')?.solutionType).toBe(better);
    }
  });

  it('breaks a tie within a tier on the greater significance, in either file order', () => {
    const rows = [solution('AstroSpectroSB1', 1, '12.5'), solution('OrbitalTargetedSearch', 2, '30.1'), solution('Orbital', 3, '20')];
    expect(pick(...rows).get('7')?.period).toBe(2);
    expect(pick(...rows.reverse()).get('7')?.period).toBe(2);
  });

  it('picks, or refuses, a three-solution source the same way in all six file orders', () => {
    const orders = (rows: string[]): string[][] => [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]
      .map((order) => order.map((i) => rows[i]));
    const orderable = [solution('SB1', 1, '5'), solution('Orbital', 2, '9'), solution('SB2', 3, '50')];
    for (const rows of orders(orderable)) expect(pick(...rows).get('7')?.period).toBe(2);
    const tied = [solution('Orbital', 1, '9'), solution('SB1', 2, '5'), solution('SB1C', 3, '5')];
    for (const rows of orders(tied)) expect(() => pick(...rows)).toThrow(/share a tier with no greater significance/);
  });

  it('keeps each source\'s first position in the map', () => {
    expect([...pick(solution('SB1', 1, '1', '9'), solution('SB1', 1, '1', '3'), solution('Orbital', 2, '1', '9')).keys()])
      .toEqual(['9', '3']);
  });

  it('refuses a pair of solutions the rule cannot order, naming the line', () => {
    expect(() => pick(solution('SB1', 1, '8'), solution('SB1C', 2, '8'))).toThrow(/:3: source 7 .* no greater significance/);
    expect(() => pick(solution('Orbital', 1, ''), solution('Orbital', 2, '8'))).toThrow(/no greater significance/);
    expect(() => pick(solution('SB1', 1, '8'), solution('SB3', 2, '9'))).toThrow(/"SB3" is not a known nss_solution_type/);
  });

  it('refuses a row with no solution type, naming the line', () => {
    expect(() => pick(solution('', 1, '5'))).toThrow(/:2: nss_solution_type: is empty/);
  });

  it('reads a lone solution of a type it does not know, for Stage 4 to convert to nothing', () => {
    expect(pick(solution('SB3', 1, '')).get('7')?.solutionType).toBe('SB3');
  });
});

describe('SIMBAD WDS cross-IDs and spectra', () => {
  const XIDS = 'wds_id\tcomponent\tsimbad_oid\tsimbad_main_id\tgaia_source_id\thip';

  it('reads a full cross-reference, and an α Cen A-shaped blank source_id as absent', () => {
    const out = parseSimbadWdsXids(tsv(`${XIDS}\n00491+5749\tA\t106647\t* eta Cas\t425040000962559616\t3821\n14396-6050\tA\t3396054\t* alf Cen A\t\t71683\n`));
    expect(out.get(componentKey('00491+5749', 'A'))).toEqual({
      wdsId: '00491+5749', component: 'A', simbadOid: 106647, simbadMainId: '* eta Cas', gaiaSourceId: '425040000962559616', hip: 3821,
    });
    expect(out.get(componentKey('14396-6050', 'A'))).toMatchObject({ gaiaSourceId: null, hip: 71683 });
  });

  it('skips a row missing wds_id, component or oid', () => {
    expect(parseSimbadWdsXids(tsv(`${XIDS}\n\tA\t1\tx\t\t\nX\t\t2\tx\t\t\nX\tA\t\tx\t\t\n`)).size).toBe(0);
  });

  it('joins the sp_type pull on simbad_oid, typed components only, columns by name', () => {
    const xids = parseSimbadWdsXids(tsv([
      XIDS,
      '04153-0739\tA\t702026\t* omi02 Eri\t3195919528989223040\t19849',
      '04153-0739\tB\t701944\t* omi02 Eri B\t3195919254111315712\t',
      '06451-1643\tB\t8399846\t* alf CMa B\t\t',
      'X\tA\t999\tnomatch\t\t',
    ].join('\n')));
    const spByOid = parseSptypeByOid('sp_type\tsimbad_oid\nK0V\t702026\nDA2.9\t701944\n\t8399846\n', FIXTURE);
    expect(joinSimbadWdsSpectra(spByOid, xids)).toEqual(new Map([
      [componentKey('04153-0739', 'A'), 'K0V'],
      [componentKey('04153-0739', 'B'), 'DA2.9'],
    ]));
  });
});

describe('MSC tables', () => {
  it('reads systems through cells holding a literal `"`', () => {
    const rows = parseMscSystems([
      'wds_id\tprim\tsec\tparent\tobs_type\tper\tper_unit\tsep\tsep_unit\tpa_deg\tvmag1\tspt1\tvmag2\tspt2\tmass1_msun\tmass1_code\tmass2_msun\tmass2_code',
      '00003-4417\tAB\tC\t*\tCmp\t107.0695\tk\t40.443\t"\t318.2\t17.68\t\t19.89\t\t3.15\ts\t0.13\tm',
      '00003-4417\tA\tB\tAB\tV\t119.1\ty\t0.424\t"\t327.0\t6.8\tG3IV\t7.56\t\t1.7\tv\t1.45\tv',
    ].join('\n'), FIXTURE);
    expect(rows).toHaveLength(2);
    expect([rows[0].masses, rows[0].periodDays]).toEqual([null, 107.0695e3 * 365.25]);
    expect(rows[1]).toMatchObject({ prim: 'A', sec: 'B', parent: 'AB', spt1: 'G3IV', vmag2: 7.56, masses: { priMsun: 1.7, secMsun: 1.45 } });
  });

  it('reads orbits', () => {
    const [r] = parseMscOrbits([
      'wds_id\tsyst\tper\tper_unit\tt0\te\ta_arcsec\tnode_deg\tlongp_deg\tincl_deg\tk1_kms\tk2_kms\tv0_kms\tnode_flag\tnote',
      '23300+5833\tAa,Ab\t6.0663\td\t40087.1914\t0.25\t\t\t31.4\t\t56.7\t\t-13.4\tB\tSB9_1445',
    ].join('\n'), { ...MSC_ORBITS, ...FIXTURE });
    expect(r).toMatchObject({ syst: 'Aa,Ab', per: 6.0663, perUnit: 'd', a: null, longpDeg: 31.4, velocities: null });
  });

  it('reads a pair\'s velocities only where both are positive', () => {
    const [both, negative] = parseMscOrbits([
      'wds_id\tsyst\tper\tper_unit\tt0\te\ta_arcsec\tnode_deg\tlongp_deg\tincl_deg\tk1_kms\tk2_kms\tnote',
      '03396+1823\tBa,Bb\t301.85\td\t\t\t\t\t\t\t14.25\t15.48\t',
      '19307+2758\tAa1,Aa2\t1\td\t\t\t\t\t\t\t0.34\t-25.16\t',
    ].join('\n'), { ...MSC_ORBITS, ...FIXTURE });
    expect([both.velocities, negative.velocities]).toEqual([{ k1Kms: 14.25, k2Kms: 15.48 }, null]);
  });

  it('exchanges the velocities a correction names, and refuses one that names no row, restates the cell or states no evidence', () => {
    const rows = parseMscOrbits([
      'wds_id\tsyst\tper\tper_unit\tt0\te\ta_arcsec\tnode_deg\tlongp_deg\tincl_deg\tk1_kms\tk2_kms\tnote',
      '21186+1134\tA,B\t28685.0\td\t\t\t\t\t\t\t13.95\t6.13\t',
    ].join('\n'), { ...MSC_ORBITS, ...FIXTURE });
    const corrected = (cells: string) => applyMscVelocityCorrections(
      rows, parseMscVelocityCorrections(`wds_id\tsyst\tper\tk1_kms\tk2_kms\tevidence\n${cells}`, FIXTURE), FIXTURE,
    )[0].velocities;
    expect(corrected('21186+1134\tA,B\t28685\t6.13\t13.95\twhy')).toEqual({ k1Kms: 6.13, k2Kms: 13.95 });
    expect(() => corrected('21186+1134\tA,B\t99\t6.13\t13.95\twhy')).toThrow(/matches no MSC orbit row/);
    expect(() => corrected('21186+1134\tA,B\t28685\t13.95\t6.13\twhy')).toThrow(/remove it/);
    expect(() => corrected('21186+1134\tA,B\t28685\t6.13\t13.95\t')).toThrow(/no evidence/);
  });

  it('founds the rows sharing wds_id and syst on one group holding only those key fields', () => {
    const [a, b, c] = parseMscOrbits([
      'wds_id\tsyst\tper\tper_unit\tt0\te\ta_arcsec\tnode_deg\tlongp_deg\tincl_deg\tk1_kms\tk2_kms\tnote',
      '23300+5833\tAa,Ab\t6.0663\td\t\t\t\t\t\t\t\t\t',
      '23300+5833\tAa,Ab\t6.0664\td\t\t\t\t\t\t\t\t\t',
      '23300+5833\tAab,Ac\t9.1\ty\t\t\t\t\t\t\t\t\t',
    ].join('\n'), { ...MSC_ORBITS, ...FIXTURE });
    expect(a.origin).toBe(b.origin);
    expect(a.origin.lines).toEqual([2, 3]);
    expect(Object.keys(a.origin.key)).toEqual(['wdsId', 'syst']);
    expect(c.origin).toMatchObject({ key: { wdsId: '23300+5833', syst: 'Aab,Ac' }, lines: [4] });
  });
});
