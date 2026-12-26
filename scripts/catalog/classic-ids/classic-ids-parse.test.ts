import { beforeAll, describe, it, expect } from 'vitest';

import {
  crossIndexHipsByHd,
  applyCrossIndexCorrections,
  cns5AstrometryByGj,
  parseBsc5Tsv,
  parseCns5Tsv,
  parseCrossIndexCorrectionsTsv,
  parseCrossIndexTsv,
  parseTyc2HdTsv,
  applySimbadTycHdCorrections,
  applyTyc2HdCorrections,
  parseTyc2HdCorrectionsTsv,
  plannedTycHdReplacements,
  type Tyc2HdCorrection,
  type Tyc2HdRow,
} from './classic-ids-parse';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { REPO_ROOT, lfsContentReadable } from '../../util/paths';
import { TYC2_HD as TYC2_HD_SOURCE, TYC2_HD_CORRECTIONS } from './tyc2-hd-source';
import { SIMBAD_TYC_HD } from '../simbad/simbad-tyc-hd-source';
import { hdNumbers, parseSimbadTycHdTsv, type SimbadTycHdRow } from '../simbad/simbad-tyc-hd-parse';
import { TYCHO2 } from '../tycho2-source';
import { HIP2 } from '../sources/hip2-source';
import { hipparcosAstrometry, witnessHipparcos } from '../membership/positional-witness/positional-witness-pure';
import { iv25HdSets } from '../simbad/close-pair-hd-pure';
import { BSC5 as BSC5_SOURCE } from './bsc5-source';
import { WGSN_NAMES } from '../naming/wgsn-names-tsv';
import { readArtifact } from '../../util/sources/source';
import { cns5Astrometry, cns5Row } from './cns5-fixture';
import { CNS5 as CNS5_SOURCE } from './cns5-source';
import { sourceRowRef } from '../../util/sources/row-ref-pure';

const FROM = { file: 'fixture.tsv', hint: 'h' };

const TYC2_HD = [
  'tyc1\ttyc2\ttyc3\thd\tn_hd\tn_tyc',
  '3105\t2070\t1\t172167\t1\t1',
  '1\t381\t1\t224700\t1\t1',
  '4\t5\t1\t999\t2\t3',
].join('\n');

const CROSS_INDEX = [
  'hd\thr\thip\tbayer\tflamsteed\tcst',
  '172167\t7001\t91262\talf\t3\tLyr',
  '28\t3\t443\t\t33\tPsc',
].join('\n');

const BSC5 = ['hr\thd\tname', '7001\t172167\t3Alp Lyr', '1\t3\t'].join('\n');

const CNS5 = [
  'cns5\tgj\tgj_comp\tgaia_source_id\thip'
    + '\tra_deg\tde_deg\tpos_epoch\tplx_mas\te_plx_mas\tplx_bibcode'
    + '\tpm_ra\tpm_de\tpm_bibcode',
  '3591\t551\tC\t5853498713190525696\t70890'
    + '\t217.39232147201\t-62.67607511677\t2016.0\t768.07\t0.05'
    + '\t2020yCat.1350....0G\t-3781.74\t769.47\t2020yCat.1350....0G',
  '0\tSun\t\t\t\t\t\t\t\t\t\t\t\t\t',
  '3592\t552\t\t\t\t217.4\t-62.6\t2016.0\t100\t1.5\t\t-10\t20\t',
].join('\n');

const CNS5_ROW_0_REF = sourceRowRef(CNS5_SOURCE, 3591);

describe('classic-ids-parse / parseTyc2HdTsv', () => {
  it('composes the unpadded tyc key the Gaia cross-walk uses', () => {
    const rows = parseTyc2HdTsv(TYC2_HD, FROM);
    expect(rows.map((r) => r.tyc)).toEqual(['3105-2070-1', '1-381-1', '4-5-1']);
    expect(rows[0].hd).toBe(172167);
  });

  it('carries the upstream ambiguity flags', () => {
    const rows = parseTyc2HdTsv(TYC2_HD, FROM);
    expect(rows[2].nHd).toBe(2);
    expect(rows[2].nTyc).toBe(3);
    expect(rows[0].nHd).toBe(1);
  });

  it('throws when a required column is absent', () => {
    expect(() => parseTyc2HdTsv('tyc1\ttyc2\thd\n1\t2\t3', FROM)).toThrow(/tyc3/);
  });

  it('throws on an empty or headerless file rather than reporting zero rows', () => {
    // Every input here is a committed LFS artifact: "no rows" means truncated,
    // and answering [] would leave the join silently keyed on nothing until
    // the count snapshot flagged the drift a layer later.
    expect(() => parseTyc2HdTsv('', FROM)).toThrow(/has no header row/);
    expect(() => parseTyc2HdTsv('\n\n', FROM)).toThrow(/has no header row/);
  });

  it('returns no rows for a valid header with no data rows', () => {
    expect(parseTyc2HdTsv('tyc1\ttyc2\ttyc3\thd\tn_hd\tn_tyc\n', FROM)).toEqual([]);
  });
});

describe('classic-ids-parse / parseCrossIndexTsv', () => {
  it('reads Bayer in IV/27A\'s own lowercase form and nulls empty cells', () => {
    const rows = parseCrossIndexTsv(CROSS_INDEX, FROM);
    // No `hr`: HR reaches the overlay through V/50's own HR↔HD mapping, so
    // IV/27A's column is present in the committed slice but never parsed.
    expect(rows[0]).toEqual({
      hd: 172167, hip: 91262, bayer: 'alf', flamsteed: 3, cst: 'Lyr',
    });
    expect(rows[1].bayer).toBeNull();
    expect(rows[1].flamsteed).toBe(33);
  });
});

describe('classic-ids-parse / cross-index corrections', () => {
  const PAIR = [
    'hd\thr\thip\tbayer\tflamsteed\tcst',
    '35148\t\t25145\tm\t23\tOri',
    '35149\t1770\t25142\tm\t23\tOri',
    '172167\t7001\t91262\talf\t3\tLyr',
  ].join('\n');
  const corrections = (body: string): ReturnType<typeof parseCrossIndexCorrectionsTsv> =>
    parseCrossIndexCorrectionsTsv(`hd\tbelongs_to\n${body}`, FROM);

  it('skips the comment lines the curated file carries', () => {
    expect(corrections('# a note\n35148\t35149\n')).toEqual([{ hd: 35148, belongsTo: 35149 }]);
  });

  // A curated row this parser skipped in silence is the fault the two throws
  // below exist for, one stage earlier: the correction would be absent rather
  // than wrong, and no count moves to say so.
  it('throws on a row that states no hd / belongs_to pair', () => {
    expect(() => corrections('35148\t\n')).toThrow(/states no hd \/ belongs_to pair/);
    expect(() => corrections('notanumber\t35149\n')).toThrow(/hd: "notanumber" is not an integer/);
  });

  it('drops the corrected row and leaves every other', () => {
    const kept = applyCrossIndexCorrections(
      parseCrossIndexTsv(PAIR, FROM), corrections('35148\t35149\n'), FROM,
    );
    expect(kept.map((r) => r.hd)).toEqual([35149, 172167]);
  });

  it('throws when the correction would do nothing', () => {
    expect(() => applyCrossIndexCorrections(
      parseCrossIndexTsv(PAIR, FROM), corrections('99999\t35149\n'), FROM,
    )).toThrow(/states no IV\/27A designation/);
  });

  it('throws when the correction would orphan the designation', () => {
    expect(() => applyCrossIndexCorrections(
      parseCrossIndexTsv(PAIR, FROM), corrections('35148\t172167\n'), FROM,
    )).toThrow(/orphan the designation/);
  });
});

describe('classic-ids-parse / Tycho-2 HD corrections', () => {
  const corrections = (body: string): ReturnType<typeof parseTyc2HdCorrectionsTsv> =>
    parseTyc2HdCorrectionsTsv(`tyc\thd\tauthority\n${body}`, FROM);
  const SWAP = '# crossed\n3105-2070-1\t224700\tsimbad\n1-381-1\t172167\tsimbad\n';
  const simbadRow = (hd: string) => ({ hdIdents: [hd], simbadOid: 1, mainId: null });

  it('exchanges the HDs IV/25 crosses on a pair and leaves every other row', () => {
    const rows = applyTyc2HdCorrections(parseTyc2HdTsv(TYC2_HD, FROM), corrections(SWAP), FROM);
    expect(rows.map((r) => [r.tyc, r.hd])).toEqual([
      ['3105-2070-1', 224700], ['1-381-1', 172167], ['4-5-1', 999],
    ]);
  });

  it('exchanges the HDs SIMBAD crosses on a pair, leaving an entry it already agrees on or names nothing for', () => {
    const pull = new Map([
      ['3105-2070-1', simbadRow('172167')], ['1-381-1', simbadRow('224700')], ['4-5-1', simbadRow('999')],
    ]);
    const out = applySimbadTycHdCorrections(pull, corrections(`${SWAP}4-5-1\t999\tsimbad\n7-7-7\t5\tsimbad\n`), FROM);
    expect([...out].map(([tyc, r]) => [tyc, r.hdIdents])).toEqual([
      ['3105-2070-1', ['224700']], ['1-381-1', ['172167']], ['4-5-1', ['999']],
    ]);
  });

  it('throws on a second row for one entry', () => {
    expect(() => corrections('1-381-1\t224700\tsimbad\n1-381-1\t172167\tsimbad\n')).toThrow(/TYC 1-381-1's HD twice/);
  });

  it('throws on an unknown authority or a missing HD', () => {
    expect(() => corrections('1-381-1\t224700\thearsay\n')).toThrow(/authority/);
    expect(() => corrections('1-381-1\t\tsimbad\n')).toThrow(/no hd/);
  });

  it('throws where the catalogue prints several HDs for the entry and none is the curated one', () => {
    expect(() => applySimbadTycHdCorrections(
      new Map([['1-381-1', { hdIdents: ['1', '2'], simbadOid: 1, mainId: null }]]), corrections('1-381-1\t3\tsimbad\n'), FROM,
    )).toThrow(/SIMBAD prints 1, 2/);
  });

  it('throws on a set that would mint or drop an HD, in either catalogue', () => {
    expect(() => applyTyc2HdCorrections(
      parseTyc2HdTsv(TYC2_HD, FROM), corrections('1-381-1\t172167\tsimbad\n'), FROM,
    )).toThrow(/IV\/25's HDs 224700 to 172167/);
    expect(() => applySimbadTycHdCorrections(
      new Map([['1-381-1', simbadRow('224700')]]), corrections('1-381-1\t172167\tsimbad\n'), FROM,
    )).toThrow(/SIMBAD's HDs 224700 to 172167/);
  });
});

describe.skipIf(![TYC2_HD_SOURCE.file, SIMBAD_TYC_HD.file, TYCHO2.file].every((f) => lfsContentReadable(resolve(REPO_ROOT, f))))(
  'the committed Tycho-2 HD corrections',
  () => {
    let committed: Tyc2HdCorrection[];
    let rawSimbad: Map<string, SimbadTycHdRow>;
    let rawIv25: Tyc2HdRow[];
    beforeAll(() => {
      committed = parseTyc2HdCorrectionsTsv(readFileSync(resolve(REPO_ROOT, TYC2_HD_CORRECTIONS.file), 'utf-8'), FROM);
      rawSimbad = parseSimbadTycHdTsv(readFileSync(resolve(REPO_ROOT, SIMBAD_TYC_HD.file), 'utf-8'), SIMBAD_TYC_HD);
      rawIv25 = parseTyc2HdTsv(readFileSync(resolve(REPO_ROOT, TYC2_HD_SOURCE.file), 'utf-8'), TYC2_HD_SOURCE);
    });

    it('each row corrects IV/25 or SIMBAD, so none does nothing', () => {
      const iv25 = iv25HdSets(rawIv25);
      const corrected = new Set([
        ...plannedTycHdReplacements(committed, (tyc) => [...(iv25.get(tyc) ?? [])], 'IV/25', FROM).keys(),
        ...plannedTycHdReplacements(committed, (tyc) => {
          const row = rawSimbad.get(tyc);
          return row === undefined ? [] : hdNumbers(row);
        }, 'SIMBAD', FROM).keys(),
      ]);
      expect(committed.filter((c) => !corrected.has(c.tyc))).toEqual([]);
    });

    it('each `simbad` row is the HD SIMBAD names for the entry', () => {
      for (const c of committed.filter((r) => r.authority === 'simbad')) {
        const row = rawSimbad.get(c.tyc);
        expect(row === undefined ? [] : hdNumbers(row), c.tyc).toContain(c.hd);
      }
    });

    it('each `bsc5_wgsn` row: the entry HIP2 puts the HIP on holds the HD V/50 pairs with its WGSN HR, its partner another', () => {
      const tycho2 = TYCHO2.read();
      const hip2 = HIP2.read().astrometry;
      const hdOfHr = new Map(BSC5_SOURCE.read().flatMap((r) => (r.hd === null ? [] : [[r.hr, r.hd] as const])));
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

describe('classic-ids-parse / crossIndexHipsByHd', () => {
  it('keeps every HIP an HD is linked to and skips HIP-less rows', () => {
    const row = (hd: number, hip: number | null) => ({ hd, hip, bayer: null, flamsteed: null, cst: null });
    expect(crossIndexHipsByHd([row(1, 10), row(1, 11), row(2, null)])).toEqual(new Map([[1, [10, 11]]]));
  });
});

describe('classic-ids-parse / parseBsc5Tsv', () => {
  it('nulls the HD-less and name-less cells rather than defaulting them', () => {
    const rows = parseBsc5Tsv(BSC5, FROM);
    expect(rows[0]).toEqual({ hr: 7001, hd: 172167, name: '3Alp Lyr' });
    expect(rows[1].name).toBeNull();
  });
});

describe('classic-ids-parse / parseCns5Tsv', () => {
  it('keeps the EDR3 source_id as a decimal string past 2^53', () => {
    const rows = parseCns5Tsv(CNS5, CNS5_SOURCE);
    expect(rows[0].gaiaSourceId).toBe('5853498713190525696');
    expect(rows[0].gjComp).toBe('C');
  });

  it('keeps non-numeric GJ designations (CNS5 0 is "Sun") with a null source', () => {
    const rows = parseCns5Tsv(CNS5, CNS5_SOURCE);
    expect(rows[1].gj).toBe('Sun');
    expect(rows[1].gaiaSourceId).toBeNull();
    expect(rows[1].hip).toBeNull();
  });

  it('carries the PM bibcode, and drops an unbibcoded motion whole', () => {
    const rows = parseCns5Tsv(CNS5, CNS5_SOURCE);
    expect(rows[0].astrometry?.pm).toEqual({
      pmRaMasyr: -3781.74, pmDecMasyr: 769.47, bibcode: '2020yCat.1350....0G', ref: CNS5_ROW_0_REF,
    });
    // The position survives the drop; only the motion needed the citation.
    expect(rows[2].astrometry?.raDeg).toBe(217.4);
    expect(rows[2].astrometry?.pm).toBeNull();
  });

  it('drops an unbibcoded PARALLAX whole too — the distance cascade\'s skip '
    + 'rules read that bibcode, so a value without one cannot be weighed', () => {
    const rows = parseCns5Tsv(CNS5, CNS5_SOURCE);
    expect(rows[0].astrometry?.parallax).toEqual({
      mas: 768.07, errMas: 0.05, bibcode: '2020yCat.1350....0G', ref: CNS5_ROW_0_REF,
    });
    // Row 3 states plx_mas=100 and no citation: the whole quantity goes.
    expect(rows[2].astrometry?.parallax).toBeNull();
  });

  // CNS5 publishes e_plx_mas on every row that has a parallax, and the
  // cascade's precision floor is the consumer. Dropping it left this tier the
  // only one whose signal-to-noise was structurally unknowable, so no cns5 row
  // could ever be counted low-precision.
  it('carries the parallax error CNS5 publishes, so the floor can read it', () => {
    const errs = parseCns5Tsv(CNS5, CNS5_SOURCE)
      .map((r) => r.astrometry?.parallax?.errMas)
      .filter((e) => e !== undefined);
    expect(errs).toEqual([0.05]);
  });
});

describe('classic-ids-parse / cns5AstrometryByGj', () => {
  const astrometry = cns5Astrometry({ raDeg: 10, decDeg: 20, posEpoch: 2016.0 });

  it("keys on the record's own gl form, component letter included", () => {
    const index = cns5AstrometryByGj([
      cns5Row({ gj: '1294', gjComp: 'A', astrometry }),
      cns5Row({ gj: '1294', gjComp: 'B', astrometry: { ...astrometry, raDeg: 11 } }),
    ]);
    expect(index.get('1294A')?.raDeg).toBe(10);
    expect(index.get('1294B')?.raDeg).toBe(11);
  });

  // CNS5 prints whole numbers with a trailing .0 where a record's gl cell
  // carries the bare number; not collapsing it costs the tier those rows
  // silently, since a miss is indistinguishable from an absent row.
  it("collapses CNS5's trailing .0 so a bare gl cell reaches the row", () => {
    const index = cns5AstrometryByGj([cns5Row({ gj: '18.0', astrometry })]);
    expect(index.get('18')?.raDeg).toBe(10);
  });

  it('keeps a genuinely fractional Gliese number intact', () => {
    const index = cns5AstrometryByGj([cns5Row({ gj: '17.1', astrometry })]);
    expect(index.get('17.1')?.raDeg).toBe(10);
    expect(index.get('17')).toBeUndefined();
  });

  it('skips a row stating no astrometry at all', () => {
    expect(cns5AstrometryByGj([cns5Row({ gj: '42' })]).size).toBe(0);
  });

  // gj_comp is one COMBINED string per entry, so the exact key reaches no
  // record: every record's own cell names a single component.
  it('aliases each letter of a combined gj_comp onto the row', () => {
    const index = cns5AstrometryByGj([
      cns5Row({ gj: '423', gjComp: 'ABCD', astrometry }),
    ]);
    for (const letter of 'ABCD') {
      expect(index.get(`423${letter}`)?.raDeg).toBe(10);
    }
  });

  // A per-letter alias must never displace a row naming that component
  // outright, or a blend entry would shadow the resolved component's own
  // position. Same precedence parseGlieseTsv gives its derived keys.
  it('prefers an exact component row over a combined row aliasing onto it', () => {
    const index = cns5AstrometryByGj([
      cns5Row({ cns5: 1, gj: '800', gjComp: 'AB', astrometry }),
      cns5Row({
        cns5: 2, gj: '800', gjComp: 'A', astrometry: { ...astrometry, raDeg: 11 },
      }),
    ]);
    expect(index.get('800A')?.raDeg).toBe(11);
    expect(index.get('800B')?.raDeg).toBe(10);
  });

  it('throws on a repeated exact key rather than picking a winner', () => {
    expect(() => cns5AstrometryByGj([
      cns5Row({ cns5: 1, gj: '42', astrometry }),
      cns5Row({ cns5: 2, gj: '42.0', astrometry: { ...astrometry, raDeg: 11 } }),
    ])).toThrow(/two rows keyed gj=42/);
  });

  // A position and a proper motion belong to one component. 278 bare GJ
  // numbers in the committed table are claimed by two or more rows, 45 of them
  // stating parallaxes more than 1% apart (worst: GJ 428 at 17.4%), and the
  // tier BELOW this one resolves per object — so a bare cell must miss here
  // rather than be answered with whichever component the file lists first.
  it('leaves a bare number unresolved where only components are catalogued', () => {
    const index = cns5AstrometryByGj([
      cns5Row({ cns5: 1, gj: '1294', gjComp: 'A', astrometry }),
      cns5Row({
        cns5: 2, gj: '1294', gjComp: 'B', astrometry: { ...astrometry, raDeg: 11 },
      }),
    ]);
    expect(index.get('1294A')?.raDeg).toBe(10);
    expect(index.get('1294B')?.raDeg).toBe(11);
    expect(index.get('1294')).toBeUndefined();
  });

  it('still keys a component-less row on its bare number', () => {
    const index = cns5AstrometryByGj([cns5Row({ gj: '551', astrometry })]);
    expect(index.get('551')?.raDeg).toBe(10);
  });
});
