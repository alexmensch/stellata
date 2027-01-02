// Reads every feed, the hand-kept errors and the verdicts into the register. See README.md#the-feeds.

import { MSC_ORBITS_CORRECTIONS } from '../../binaries/load/msc-corrections-source';
import { ASTROMETRY_EXCLUSIONS } from '../../binaries/load/astrometry-exclusions-source';
import { COINCIDENT_COMPANIONS } from '../../binaries/load/coincident/coincident-companions-source';
import { COMPONENT_SPTYPE_OVERRIDES, OPTICAL_PAIR_REJECTIONS, ORB6_COMPONENT_OVERRIDES } from '../../binaries/load/curated-source';
import { LG_OVERRIDES } from '../../local-group/lg-overrides-source';
import { WDS_XIDS_OVERRIDES } from '../../refresh/simbad-wds-xids/wds-xids-overrides-source';
import { SAMEAS_OVERRIDES } from '../../sid/sameas-source';
import { CITATION_INDEX } from '../../site/citation-index-source';
import { readArtifact, sourceText, type Declared } from '../../util/sources/source';
import { readTable } from '../../util/tsv/table-pure';
import { ORB6 } from '../../wds/orb6-source';
import { parseOrb6 } from '../../wds/wds-pure';
import { parseCrossIndexTsv, parseTyc2HdTsv, type Tyc2HdRow } from '../classic-ids/classic-ids-parse';
import { CROSS_INDEX_CORRECTIONS } from '../classic-ids/cross-index-corrections-source';
import { CROSS_INDEX } from '../classic-ids/cross-index-source';
import { TYC2_HD_CORRECTIONS } from '../classic-ids/crossed-hd/tyc2-hd-corrections-source';
import { CLASSIC_ID_OVERRIDES } from '../classic-ids/label-merge/classic-id-overrides-source';
import { TYC2_HD } from '../classic-ids/tyc2-hd-source';
import { FLAMSTEED_REFUSAL_LEDGER } from '../flamsteed/flamsteed-refusals-tsv';
import { WAGMAN_CORRECTIONS } from '../flamsteed/wagman-corrections-source';
import { BINDING_REVIEW_DISPOSITIONS } from '../membership/binding/binding-review-dispositions-source';
import { CELL_DISPOSITIONS } from '../membership/merge-derivation/cell-dispositions-source';
import { PAIR_REVIEW_DISPOSITIONS } from '../membership/pair-review-dispositions-source';
import { HENRY_DRAPER } from '../henry-draper/henry-draper-source';
import { NAME_OVERRIDES } from '../naming/name-overrides-source';
import { WGSN_FAINTS_CORRECTIONS } from '../naming/wgsn-faints-corrections-source';
import { WGSN_NEC_CORRECTIONS } from '../naming/wgsn-nec-corrections-source';
import { HIP_PHOTOMETRY } from '../photometry/hip-photometry-source';
import { iv25HdSets } from '../simbad/close-pair-hd-pure';
import { hdNumbers, parseSimbadTycHdTsv, type SimbadTycHdIndex } from '../simbad/simbad-tyc-hd-parse';
import { SIMBAD_TYC_HD } from '../simbad/simbad-tyc-hd-source';
import { SPTYPE_OVERRIDES } from '../spectral/sptype-overrides-source';
import { parseReading, type CatalogueColumn, type Erratum, type Reading } from './erratum-pure';
import {
  cellErrata, coincidentErrata, crossIndexErrata, faultErrata, flamsteedErrata, mscErrata, tyc2HdErrata,
} from './feeds-pure';
import { OBSERVED_ERRATA } from './observed-source';
import { orb6Periods } from './orb6-periods-pure';
import { buildRegister, type HeldCells, type RegisterRow } from './register-pure';
import type { Verdict } from './verdicts-pure';
import { ERRATA_VERDICTS } from './verdicts-source';

/** The two tables several errata are read from, as printed. */
interface PrintedTables {
  readonly iv25: readonly Tyc2HdRow[];
  readonly simbad: SimbadTycHdIndex;
}

interface Feed { readonly file: string; errata(printed: PrintedTables): Erratum[] }

/** `read` names its file by `source` alone: the text and the errata it states are that file's. */
const feed = <S extends Declared>(source: S, read: (from: S, printed: PrintedTables) => Erratum[]): Feed => (
  { file: source.file, errata: (printed) => read(source, printed) });

/** Every file whose rows feed the register. */
export const FEEDS: readonly Feed[] = [
  feed(WGSN_FAINTS_CORRECTIONS, (from) => cellErrata(sourceText(WGSN_FAINTS_CORRECTIONS), from, 'wgsn', { column: 'wgsn_id', prefix: 'wgsnFaints' })),
  feed(WGSN_NEC_CORRECTIONS, (from) => cellErrata(sourceText(WGSN_NEC_CORRECTIONS), from, 'wgsn', { column: 'nec', prefix: 'NEC' })),
  feed(MSC_ORBITS_CORRECTIONS, (from) => mscErrata(sourceText(MSC_ORBITS_CORRECTIONS), from)),
  feed(CROSS_INDEX_CORRECTIONS, ({ file }) => crossIndexErrata(
    parseCrossIndexTsv(sourceText(CROSS_INDEX), CROSS_INDEX), CROSS_INDEX_CORRECTIONS.read(), file,
  )),
  feed(TYC2_HD_CORRECTIONS, ({ file }, printed) => tyc2HdErrata(TYC2_HD_CORRECTIONS.read(), printed, file)),
  feed(FLAMSTEED_REFUSAL_LEDGER, ({ file }) => flamsteedErrata(readArtifact(FLAMSTEED_REFUSAL_LEDGER), file)),
  feed(COINCIDENT_COMPANIONS, ({ file }) => coincidentErrata(COINCIDENT_COMPANIONS.read(), file)),
  feed(WAGMAN_CORRECTIONS, (from) => faultErrata(sourceText(WAGMAN_CORRECTIONS), from, {
    columns: ['printed', 'value'], evidence: 'evidence', states: (c) => ({ printed: parseReading(c.printed), corrected: parseReading(c.value) }),
  })),
  feed(WDS_XIDS_OVERRIDES, (from) => faultErrata(sourceText(WDS_XIDS_OVERRIDES), from, {
    columns: ['wds_id', 'component'], evidence: 'reason', states: (c) => ({ printed: [], corrected: [`WDS J${c.wds_id}${c.component}`] }),
  })),
  feed(CELL_DISPOSITIONS, (from) => faultErrata(sourceText(CELL_DISPOSITIONS), from, {
    columns: ['divergence', 'ships', 'derived'],
    evidence: 'evidence',
    states: (c) => (c.divergence === 'unlinked' ? { printed: null, corrected: null } : { printed: parseReading(c.derived), corrected: parseReading(c.ships) }),
  })),
  feed(BINDING_REVIEW_DISPOSITIONS, (from) => faultErrata(sourceText(BINDING_REVIEW_DISPOSITIONS), from, { evidence: 'evidence' })),
  feed(PAIR_REVIEW_DISPOSITIONS, (from) => faultErrata(sourceText(PAIR_REVIEW_DISPOSITIONS), from, { evidence: 'evidence' })),
  feed(CLASSIC_ID_OVERRIDES, (from) => faultErrata(sourceText(CLASSIC_ID_OVERRIDES), from, { evidence: 'evidence' })),
  feed(NAME_OVERRIDES, (from) => faultErrata(sourceText(NAME_OVERRIDES), from, { evidence: 'reason' })),
  feed(SPTYPE_OVERRIDES, (from) => faultErrata(sourceText(SPTYPE_OVERRIDES), from, { evidence: 'source' })),
  feed(COMPONENT_SPTYPE_OVERRIDES, (from) => faultErrata(sourceText(COMPONENT_SPTYPE_OVERRIDES), from, { evidence: 'source' })),
  feed(ORB6_COMPONENT_OVERRIDES, (from) => faultErrata(sourceText(ORB6_COMPONENT_OVERRIDES), from, { evidence: 'source' })),
  feed(OPTICAL_PAIR_REJECTIONS, (from) => faultErrata(sourceText(OPTICAL_PAIR_REJECTIONS), from, { evidence: 'reason' })),
  feed(ASTROMETRY_EXCLUSIONS, (from) => faultErrata(sourceText(ASTROMETRY_EXCLUSIONS), from, { evidence: 'reason' })),
  feed(LG_OVERRIDES, (from) => faultErrata(sourceText(LG_OVERRIDES), from, { evidence: 'source' })),
  feed(SAMEAS_OVERRIDES, (from) => faultErrata(sourceText(SAMEAS_OVERRIDES), from, { evidence: 'note' })),
];

/** The distinct `ptg` cells over an object naming a run of numbers, `HD 231301-240500`. */
function henryDraperPtg(object: string): Reading {
  const [, first, last] = /^HD (\d+)-(\d+)$/.exec(object) ?? [];
  const cells = new Set<string>();
  for (const row of readTable({ file: HENRY_DRAPER.file, hint: HENRY_DRAPER.hint, columns: ['hd', 'ptg'] }, sourceText(HENRY_DRAPER))) {
    const hd = row.requiredInt('hd');
    if (hd >= Number(first) && hd <= Number(last) && row.raw('ptg') !== '') cells.add(row.raw('ptg'));
  }
  return [...cells];
}

/** The cells of the catalogues' own committed tables, as printed: what an erratum's `printed` is checked against. */
function heldCells({ iv25: iv25Rows, simbad }: PrintedTables): HeldCells {
  const iv25 = iv25HdSets(iv25Rows);
  const hipparcos = new Map(
    [...readTable({ file: HIP_PHOTOMETRY.file, hint: HIP_PHOTOMETRY.hint, columns: ['hip', 'vmag', 'hd'] }, sourceText(HIP_PHOTOMETRY))]
      .map((row) => [`HIP ${row.raw('hip')}`, row]),
  );
  const cell = (object: string, column: 'vmag' | 'hd'): string[] => {
    const value = hipparcos.get(object)?.text(column) ?? null;
    return value === null ? [] : [value];
  };
  const tyc = (object: string): string => object.replace(/^TYC /, '');
  return new Map<CatalogueColumn, (object: string) => Reading>([
    ['iv25/HD', (object) => [...(iv25.get(tyc(object)) ?? [])].map(String)],
    ['simbad/HD', (object) => {
      const row = simbad.get(tyc(object));
      return row === undefined ? [] : hdNumbers(row).map(String);
    }],
    ['i239/HD', (object) => cell(object, 'hd')],
    ['i239/Vmag', (object) => cell(object, 'vmag')],
    ['iii135a/Ptg', henryDraperPtg],
    ['orb6/P', orb6Periods(parseOrb6(sourceText(ORB6), ORB6).entries)],
  ]);
}

/** `papers` is each citation-index label by its key. */
export function readRegister(): { rows: RegisterRow[]; verdicts: Verdict[]; papers: ReadonlyMap<string, string> } {
  const verdicts = ERRATA_VERDICTS.read();
  const printed: PrintedTables = {
    iv25: parseTyc2HdTsv(sourceText(TYC2_HD), TYC2_HD),
    simbad: parseSimbadTycHdTsv(sourceText(SIMBAD_TYC_HD), SIMBAD_TYC_HD),
  };
  const errata = [...FEEDS.flatMap((f) => f.errata(printed)), ...OBSERVED_ERRATA.read()];
  const papers = new Map(CITATION_INDEX.read().map((entry) => [entry.key, entry.label]));
  return { rows: buildRegister(errata, verdicts, papers, heldCells(printed)), verdicts, papers };
}
