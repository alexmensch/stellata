import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { beforeAll, describe, it, expect } from 'vitest';

import { angularSeparationArcsec, skyPositionAtEpoch, unitVectorFromRaDec } from '../../../../src/astro-core/equatorial-basis';
import { REPO_ROOT, lfsContentReadable } from '../../../util/paths';
import { readArtifact } from '../../../util/sources/source';
import { wdsPrimaryHips } from '../../membership/binding/simbad-wds-xids-source';
import { hipparcosAstrometry, witnessHipparcos, witnessV70a } from '../../membership/positional-witness/positional-witness-pure';
import { lookupGliese } from '../../gliese-parse-pure';
import { GLIESE } from '../../gliese-source';
import { HENRY_DRAPER } from '../../henry-draper/henry-draper-source';
import { WGSN_NAMES } from '../../naming/wgsn-names-tsv';
import { iv25HdSets } from '../../simbad/close-pair-hd-pure';
import { hdNumbers, parseSimbadTycHdTsv, type SimbadTycHdAnswer, type SimbadTycHdIndex } from '../../simbad/simbad-tyc-hd-parse';
import { SIMBAD_TYC_HD } from '../../simbad/simbad-tyc-hd-source';
import { HIP2 } from '../../sources/hip2-source';
import { TYCHO2 } from '../../tycho2-source';
import { BSC5 } from '../bsc5-source';
import { parseTyc2HdTsv, type Tyc2HdRow } from '../classic-ids-parse';
import { tyc2HdRowKey } from '../tyc2-hd-row-key';
import { TYC2_HD as TYC2_HD_SOURCE } from '../tyc2-hd-source';
import {
  applySimbadTycHdCorrections, applyTyc2HdCorrections, parseTyc2HdCorrectionsTsv, plannedTycHdReplacements, type Tyc2HdCorrection,
} from './crossed-hd-pure';
import { checkHdCell } from './hd-catalogue-cell-pure';
import { MIN_COLOUR_GAP, MIN_VT_GAP, PRINTED_FIT_AUTHORITIES, printedMisfit } from './printed-fit-pure';
import { TYC2_HD_CORRECTIONS } from './tyc2-hd-corrections-source';

/** The charts' positions are good to several arcseconds; Ross 709 moves 47" from 1895.5 to 2000. */
const CHART_POSITION_ARCSEC = 10;

const FROM = { file: 'fixture.tsv', hint: 'h' };

const TYC2_HD = [
  'tyc1\ttyc2\ttyc3\thd\tn_hd\tn_tyc',
  '3105\t2070\t1\t172167\t1\t1',
  '1\t381\t1\t224700\t1\t1',
  '4\t5\t1\t999\t2\t3',
].join('\n');

describe('Tycho-2 HD corrections', () => {
  const corrections = (body: string): ReturnType<typeof parseTyc2HdCorrectionsTsv> =>
    parseTyc2HdCorrectionsTsv(`tyc\thd\tprinted_on\tauthority\tprinted\n${body}`, FROM);
  const SWAP = '# crossed\n3105-2070-1\t224700\t\tsimbad\t\n1-381-1\t172167\t\tsimbad\t\n';
  const simbadRow = (hd: string) => ({ hdIdents: [hd], simbadOid: 1, mainId: null });

  it('exchanges the HDs IV/25 crosses on a pair and leaves every other row', () => {
    const rows = applyTyc2HdCorrections(parseTyc2HdTsv(TYC2_HD, FROM), corrections(SWAP), FROM);
    expect(rows.map((r) => [r.tyc, r.hd])).toEqual([
      ['3105-2070-1', 224700], ['1-381-1', 172167], ['4-5-1', 999],
    ]);
  });

  it('exchanges the HDs SIMBAD crosses on a pair, leaving an entry it already agrees on or names nothing for', () => {
    const pull: SimbadTycHdIndex = new Map<string, SimbadTycHdAnswer>([
      ['3105-2070-1', simbadRow('172167')], ['1-381-1', simbadRow('224700')], ['4-5-1', simbadRow('999')], ['7-7-7', 'no-hd'],
    ]);
    const out = applySimbadTycHdCorrections(pull, corrections(`${SWAP}4-5-1\t999\t\tsimbad\t\n7-7-7\t5\t\tsimbad\t\n`), FROM);
    expect([...out].map(([tyc, answer]) => [tyc, hdNumbers(answer)])).toEqual([
      ['3105-2070-1', [224700]], ['1-381-1', [172167]], ['4-5-1', [999]], ['7-7-7', []],
    ]);
  });

  it('adds the entry and HD an `hd_extension` row states, only where IV/25 prints neither', () => {
    const iv25 = parseTyc2HdTsv(TYC2_HD, FROM);
    expect(applyTyc2HdCorrections(iv25, corrections('7-7-7\t5\t\thd_extension\t1 2 1895.5\n'), FROM))
      .toEqual([...iv25, { tyc: '7-7-7', hd: 5, nHd: 1, nTyc: 1, statedBy: 'hd_extension' }]);
    expect(() => applyTyc2HdCorrections(iv25, corrections('7-7-7\t999\t\thd_extension\t1 2 1895.5\n'), FROM)).toThrow(/IV\/25 prints TYC 4-5-1 HD 999/);
    expect(() => applyTyc2HdCorrections(iv25, corrections('4-5-1\t999\t\thd_extension\t1 2 1895.5\n'), FROM)).toThrow(/IV\/25 prints TYC 4-5-1 HD 999/);
  });

  it('takes a number off the entry IV/25 prints it on for the pair\'s other entry, which IV/25 leaves out', () => {
    const iv25 = parseTyc2HdTsv(TYC2_HD, FROM);
    const rekey = (tyc: string, hd: number, on: string) => applyTyc2HdCorrections(iv25, corrections(`${tyc}\t${hd}\t${on}\thd_magnitude\t8.4\n`), FROM);
    expect(rekey('4-5-2', 999, '4-5-1')).toEqual([...iv25.slice(0, 2), { tyc: '4-5-2', hd: 999, nHd: 2, nTyc: 3, statedBy: 'hd_rekeyed' }]);
    expect(() => rekey('4-5-2', 998, '4-5-1')).toThrow(/IV\/25 prints TYC 4-5-1 HD 999: a re-keyed row/);
    expect(() => rekey('1-381-1', 999, '4-5-1')).toThrow(/IV\/25 prints TYC 1-381-1 HD 224700, TYC 4-5-1 HD 999/);
    expect(() => rekey('4-5-2', 7, '4-5-3')).toThrow(/IV\/25 prints none of them/);
  });

  it('re-keys nothing in SIMBAD\'s pull, which a letter can name on both entries', () => {
    const pull = new Map([['4-5-1', simbadRow('999B')], ['4-5-2', simbadRow('999')]]);
    expect(applySimbadTycHdCorrections(pull, corrections('4-5-2\t999\t4-5-1\thd_magnitude\t8.4\n'), FROM)).toEqual(pull);
  });

  it('keys an added row on the corrections file, never on an IV/25 row that does not exist', () => {
    expect(tyc2HdRowKey({ tyc: '1-381-1', statedBy: 'iv25' })).toBe('iv25:1-381-1');
    expect(tyc2HdRowKey({ tyc: '7-7-7', statedBy: 'hd_extension' })).toBe('tyc2-hd-corrections:7-7-7');
    expect(tyc2HdRowKey({ tyc: '4-5-2', statedBy: 'hd_rekeyed' })).toBe('tyc2-hd-corrections:4-5-2');
  });

  it('throws on a second row for one entry', () => {
    expect(() => corrections('1-381-1\t224700\t\tsimbad\t\n1-381-1\t172167\t\tsimbad\t\n')).toThrow(/TYC 1-381-1's HD twice/);
  });

  it('refuses an authority its operation does not take, and an entry two rows state', () => {
    expect(() => corrections('1-1-1\t5\t\thd_combined_light\t7.4\n')).toThrow(/authority/);
    expect(() => corrections('1-1-1\t5\t1-1-2\tv50_colour\t0.4\n')).toThrow(/authority/);
    expect(() => corrections('1-1-1\t5\t1-1-2\tbsc5_wgsn\t\n')).toThrow(/authority/);
    expect(() => corrections('1-1-1\t5\t1-1-1\thd_magnitude\t8.4\n')).toThrow(/TYC 1-1-1's HD twice/);
    expect(() => corrections('1-1-1\t5\t1-1-2\thd_magnitude\t8.4\n1-1-3\t5\t1-1-2\thd_magnitude\t8.4\n')).toThrow(/TYC 1-1-2's HD twice/);
  });

  it('throws on an unknown authority or a missing HD', () => {
    expect(() => corrections('1-381-1\t224700\t\thearsay\t\n')).toThrow(/authority/);
    expect(() => corrections('1-381-1\t\t\tsimbad\t\n')).toThrow(/no hd/);
  });

  it('throws on a printed value its authority does not rest on, and on one it needs and lacks', () => {
    expect(() => corrections('1-381-1\t224700\t\tsimbad\t4.7\n')).toThrow(/rests on no printed value/);
    expect(() => corrections('1-381-1\t224700\t\thd_magnitude\t\n')).toThrow(/states no printed value/);
  });

  it('throws where the catalogue prints several HDs for the entry and none is the curated one', () => {
    expect(() => applySimbadTycHdCorrections(
      new Map([['1-381-1', { hdIdents: ['1', '2'], simbadOid: 1, mainId: null }]]), corrections('1-381-1\t3\t\tsimbad\t\n'), FROM,
    )).toThrow(/SIMBAD prints 1, 2/);
  });

  it('throws on a set that would mint or drop an HD, in either catalogue', () => {
    expect(() => applyTyc2HdCorrections(
      parseTyc2HdTsv(TYC2_HD, FROM), corrections('1-381-1\t172167\t\tsimbad\t\n'), FROM,
    )).toThrow(/IV\/25's HDs 224700 to 172167/);
    expect(() => applySimbadTycHdCorrections(
      new Map([['1-381-1', simbadRow('224700')]]), corrections('1-381-1\t172167\t\tsimbad\t\n'), FROM,
    )).toThrow(/SIMBAD's HDs 224700 to 172167/);
  });
});

describe.skipIf(![TYC2_HD_SOURCE.file, SIMBAD_TYC_HD.file, TYCHO2.file, HENRY_DRAPER.file].every((f) => lfsContentReadable(resolve(REPO_ROOT, f))))(
  'the committed Tycho-2 HD corrections',
  () => {
    let committed: Tyc2HdCorrection[];
    let rawSimbad: SimbadTycHdIndex;
    let rawIv25: Tyc2HdRow[];
    beforeAll(() => {
      committed = parseTyc2HdCorrectionsTsv(readFileSync(resolve(REPO_ROOT, TYC2_HD_CORRECTIONS.file), 'utf-8'), FROM);
      rawSimbad = parseSimbadTycHdTsv(readFileSync(resolve(REPO_ROOT, SIMBAD_TYC_HD.file), 'utf-8'), SIMBAD_TYC_HD);
      rawIv25 = parseTyc2HdTsv(readFileSync(resolve(REPO_ROOT, TYC2_HD_SOURCE.file), 'utf-8'), TYC2_HD_SOURCE);
    });

    it('each row corrects IV/25 or SIMBAD or fills what IV/25 leaves out, so none does nothing', () => {
      const iv25 = iv25HdSets(rawIv25);
      const corrected = new Set([
        ...plannedTycHdReplacements(committed, (tyc) => [...(iv25.get(tyc) ?? [])], 'IV/25', FROM).keys(),
        ...plannedTycHdReplacements(committed, (tyc) => {
          const row = rawSimbad.get(tyc);
          return row === undefined ? [] : hdNumbers(row);
        }, 'SIMBAD', FROM).keys(),
      ]);
      expect(committed.filter((c) => c.op === 'exchange' && !corrected.has(c.tyc))).toEqual([]);
    });

    it('each measured pair: the entries order by Tycho-2 as the values printed for their HDs do', () => {
      const tycho2 = TYCHO2.read();
      const iv25 = iv25HdSets(rawIv25);
      const vt = (tyc: string): number => tycho2.get(tyc)!.vtMag!;
      const colour = (tyc: string): number => tycho2.get(tyc)!.btMag! - vt(tyc);
      const typeRank = (type: string): number => 'OBAFGKM'.indexOf(type[0]) * 10 + Number(type.slice(1));
      const measured = {
        hd_magnitude: { printed: Number, entry: vt, least: MIN_VT_GAP },
        v50_colour: { printed: Number, entry: colour, least: MIN_COLOUR_GAP },
        hd_spectral_type: { printed: typeRank, entry: colour, least: MIN_COLOUR_GAP },
      };
      const checked: string[] = [];
      for (const c of committed) {
        if (!(c.authority in measured) || c.op !== 'exchange') continue;
        const { printed, entry, least } = measured[c.authority as keyof typeof measured];
        const partner = committed.find((o) => o.op === 'exchange' && o.authority === c.authority && iv25.get(c.tyc)?.has(o.hd));
        expect(partner, `${c.tyc} has no partner entry`).toBeDefined();
        const gap = entry(c.tyc) - entry(partner!.tyc);
        expect(Math.abs(gap), c.tyc).toBeGreaterThanOrEqual(least);
        expect(Math.sign(gap), c.tyc).toBe(Math.sign(printed(c.printed!) - printed(partner!.printed!)));
        checked.push(c.tyc);
      }
      expect(checked).toHaveLength(12);
    });

    it('each re-keyed number: its printed value fits the entry it moves to better than the one IV/25 prints it on', () => {
      const tycho2 = TYCHO2.read();
      const evidence = { tycho2, wdsPrimaryHips: wdsPrimaryHips() };
      const rekeyed = committed.flatMap((c) => (c.op === 'rekey' ? [c] : []));
      expect(rekeyed).toHaveLength(16);
      const misfits = rekeyed.flatMap(({ tyc: to, printedOn: off, authority, printed }) => {
        const misfit = authority === 'hd_extension' || authority === 'v70a_position' ? null : printedMisfit({ authority, printed, to, off }, evidence);
        return misfit === null ? [] : [`${to}: ${misfit}`];
      });
      expect(misfits).toEqual([]);
      expect(() => applyTyc2HdCorrections(rawIv25, committed, FROM)).not.toThrow();
    });

    it('each value a row says the HD catalogue prints is the one it prints', () => {
      const catalogue = HENRY_DRAPER.read();
      const rows = committed.flatMap(({ tyc, hd, authority, printed }) => {
        const fit = PRINTED_FIT_AUTHORITIES.find((a) => a === authority);
        return fit === undefined ? [] : [{ tyc, check: checkHdCell({ hd, authority: fit, printed: printed! }, catalogue) }];
      });
      expect(rows.filter((r) => r.check.kind === 'mismatch')).toEqual([]);
      expect(rows.filter((r) => r.check.kind === 'agrees_computed').map((r) => r.tyc)).toEqual(['8961-2282-1']);
      expect(rows).toHaveLength(24);
    });

    it('each `hd_extension` row: the entry\'s own motion puts it on the position the charts print for the HD', () => {
      const tycho2 = TYCHO2.read();
      const rows = committed.filter((c) => c.authority === 'hd_extension');
      expect(rows).toHaveLength(2);
      for (const c of rows) {
        const [raDeg, decDeg, epoch] = c.printed!.split(' ').map(Number);
        const { mean, pmRaMasyr, pmDecMasyr } = tycho2.get(c.tyc)!;
        const at = skyPositionAtEpoch(mean!, { pmRaMasyr: pmRaMasyr!, pmDecMasyr: pmDecMasyr! }, 2000, epoch);
        expect(angularSeparationArcsec(unitVectorFromRaDec(at.raDeg, at.decDeg), unitVectorFromRaDec(raDeg, decDeg)), c.tyc).toBeLessThan(CHART_POSITION_ARCSEC);
      }
    });

    it('each `v70a_position` row: V/70A prints the HD for the entry its own position falls on, not the one IV/25 prints it on', () => {
      const tycho2 = TYCHO2.read();
      const gliese = GLIESE.read();
      const rows = committed.flatMap((c) => (c.op === 'rekey' && c.authority === 'v70a_position' ? [c] : []));
      expect(rows).toHaveLength(1);
      for (const c of rows) {
        const row = lookupGliese(gliese, c.printed)!;
        expect(row.hd, c.printed).toBe(c.hd);
        expect(witnessV70a(row.astrometryB1950!, [tycho2.get(c.tyc)!, tycho2.get(c.printedOn)!])).toMatchObject({ kind: 'match', tyc: c.tyc });
      }
    });

    it('each `simbad` or measured row is the HD SIMBAD names for the entry', () => {
      for (const c of committed.filter((r) => r.authority !== 'bsc5_wgsn')) {
        const row = rawSimbad.get(c.tyc);
        expect(row === undefined ? [] : hdNumbers(row), c.tyc).toContain(c.hd);
      }
    });

    it('each `bsc5_wgsn` row: the entry HIP2 puts the HIP on holds the HD V/50 pairs with its WGSN HR, its partner another', () => {
      const tycho2 = TYCHO2.read();
      const hip2 = HIP2.read().astrometry;
      const hdOfHr = new Map(BSC5.read().flatMap((r) => (r.hd === null ? [] : [[r.hr, r.hd] as const])));
      const wgsnHr = new Map(readArtifact(WGSN_NAMES).flatMap((r) => (r.hip === null || r.hr === null ? [] : [[r.hip, r.hr] as const])));
      const rows = committed.filter((r) => r.authority === 'bsc5_wgsn');
      expect(rows.length).toBeGreaterThan(0);
      const byHip = new Map<number, Tyc2HdCorrection[]>();
      for (const c of rows) {
        const hip = tycho2.get(c.tyc)?.hip ?? null;
        expect(hip, `${c.tyc} carries no Tycho-2 HIP`).not.toBeNull();
        byHip.set(hip!, [...(byHip.get(hip!) ?? []), c]);
      }
      for (const [hip, pair] of byHip) {
        const astrometry = hip2.get(hip);
        const at = astrometry === undefined ? null : hipparcosAstrometry(astrometry);
        expect(at, `HIP ${hip} has no HIP2 position`).not.toBeNull();
        const verdict = witnessHipparcos(at!, pair.map((c) => tycho2.get(c.tyc)!));
        expect(verdict.kind, `HIP ${hip}`).toBe('match');
        if (verdict.kind !== 'match') continue;
        const hr = wgsnHr.get(hip);
        expect(hr, `HIP ${hip} has no WGSN HR`).toBeDefined();
        const named = hdOfHr.get(hr!);
        for (const c of pair) {
          if (c.tyc === verdict.tyc) expect(c.hd, c.tyc).toBe(named);
          else expect(c.hd, c.tyc).not.toBe(named);
        }
      }
    });
  },
);
