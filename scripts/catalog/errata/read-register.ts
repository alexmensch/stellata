// Reads every feed, the hand-kept errors and the verdicts into the register. See README.md#the-feeds.

import { MSC_ORBITS_CORRECTIONS } from '../../binaries/load/msc-corrections-source';
import { ASTROMETRY_EXCLUSIONS } from '../../binaries/load/astrometry-exclusions-source';
import { COMPONENT_SPTYPE_OVERRIDES, OPTICAL_PAIR_REJECTIONS, ORB6_COMPONENT_OVERRIDES } from '../../binaries/load/curated-source';
import { LG_OVERRIDES } from '../../local-group/lg-overrides-source';
import { WDS_XIDS_OVERRIDES } from '../../refresh/simbad-wds-xids/wds-xids-overrides-source';
import { SAMEAS_OVERRIDES } from '../../sid/sameas-source';
import { CITATION_INDEX } from '../../site/citation-index-source';
import { readArtifact, sourceText, type Source } from '../../util/sources/source';
import { readTable } from '../../util/tsv/table-pure';
import { parseCrossIndexTsv, parseTyc2HdTsv } from '../classic-ids/classic-ids-parse';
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
import { NAME_OVERRIDES } from '../naming/name-overrides-source';
import { WGSN_FAINTS_CORRECTIONS } from '../naming/wgsn-faints-corrections-source';
import { WGSN_NEC_CORRECTIONS } from '../naming/wgsn-nec-corrections-source';
import { HIP_PHOTOMETRY } from '../photometry/hip-photometry-source';
import { iv25HdSets } from '../simbad/close-pair-hd-pure';
import { hdNumbers, parseSimbadTycHdTsv } from '../simbad/simbad-tyc-hd-parse';
import { SIMBAD_TYC_HD } from '../simbad/simbad-tyc-hd-source';
import { SPTYPE_OVERRIDES } from '../spectral/sptype-overrides-source';
import { parseReading, type Erratum } from './erratum-pure';
import {
  cellErrata, crossIndexErrata, faultErrata, flamsteedErrata, mscErrata, tyc2HdErrata, type FaultTable,
} from './feeds-pure';
import { OBSERVED_ERRATA } from './observed-source';
import { buildRegister, type HeldCells, type RegisterRow } from './register-pure';
import type { Verdict } from './verdicts-pure';
import { ERRATA_VERDICTS } from './verdicts-source';

interface Feed { readonly file: string; errata(): Erratum[] }

const faults = <T, K, C extends string>(source: Source<T, [], K>, table: FaultTable<C>, text: string): Erratum[] => (
  faultErrata(text, source, table));

const printedIv25 = () => parseTyc2HdTsv(sourceText(TYC2_HD), TYC2_HD);
const printedSimbad = () => parseSimbadTycHdTsv(sourceText(SIMBAD_TYC_HD), SIMBAD_TYC_HD);

/** Every file whose rows feed the register. */
export const FEEDS: readonly Feed[] = [
  { file: WGSN_FAINTS_CORRECTIONS.file, errata: () => cellErrata(sourceText(WGSN_FAINTS_CORRECTIONS), WGSN_FAINTS_CORRECTIONS, 'wgsn', { column: 'wgsn_id', prefix: 'wgsnFaints' }) },
  { file: WGSN_NEC_CORRECTIONS.file, errata: () => cellErrata(sourceText(WGSN_NEC_CORRECTIONS), WGSN_NEC_CORRECTIONS, 'wgsn', { column: 'nec', prefix: 'NEC' }) },
  { file: MSC_ORBITS_CORRECTIONS.file, errata: () => mscErrata(sourceText(MSC_ORBITS_CORRECTIONS), MSC_ORBITS_CORRECTIONS) },
  {
    file: CROSS_INDEX_CORRECTIONS.file,
    errata: () => crossIndexErrata(parseCrossIndexTsv(sourceText(CROSS_INDEX), CROSS_INDEX), CROSS_INDEX_CORRECTIONS.read(), CROSS_INDEX_CORRECTIONS.file),
  },
  {
    file: TYC2_HD_CORRECTIONS.file,
    errata: () => tyc2HdErrata(TYC2_HD_CORRECTIONS.read(), { iv25: printedIv25(), simbad: printedSimbad() }, TYC2_HD_CORRECTIONS.file),
  },
  { file: FLAMSTEED_REFUSAL_LEDGER.file, errata: () => flamsteedErrata(readArtifact(FLAMSTEED_REFUSAL_LEDGER), FLAMSTEED_REFUSAL_LEDGER.file) },
  {
    file: WAGMAN_CORRECTIONS.file,
    errata: () => faults(WAGMAN_CORRECTIONS, {
      columns: ['printed', 'value'], evidence: 'evidence', states: (c) => ({ printed: parseReading(c.printed), corrected: parseReading(c.value) }),
    }, sourceText(WAGMAN_CORRECTIONS)),
  },
  {
    file: WDS_XIDS_OVERRIDES.file,
    errata: () => faults(WDS_XIDS_OVERRIDES, {
      columns: ['wds_id', 'component'], evidence: 'reason', states: (c) => ({ printed: [], corrected: [`WDS J${c.wds_id}${c.component}`] }),
    }, sourceText(WDS_XIDS_OVERRIDES)),
  },
  {
    file: CELL_DISPOSITIONS.file,
    errata: () => faults(CELL_DISPOSITIONS, {
      columns: ['divergence', 'ships', 'derived'],
      evidence: 'evidence',
      states: (c) => (c.divergence === 'unlinked' ? { printed: null, corrected: null } : { printed: parseReading(c.derived), corrected: parseReading(c.ships) }),
    }, sourceText(CELL_DISPOSITIONS)),
  },
  { file: BINDING_REVIEW_DISPOSITIONS.file, errata: () => faults(BINDING_REVIEW_DISPOSITIONS, { columns: [], evidence: 'evidence' }, sourceText(BINDING_REVIEW_DISPOSITIONS)) },
  { file: PAIR_REVIEW_DISPOSITIONS.file, errata: () => faults(PAIR_REVIEW_DISPOSITIONS, { columns: [], evidence: 'evidence' }, sourceText(PAIR_REVIEW_DISPOSITIONS)) },
  { file: CLASSIC_ID_OVERRIDES.file, errata: () => faults(CLASSIC_ID_OVERRIDES, { columns: [], evidence: 'evidence' }, sourceText(CLASSIC_ID_OVERRIDES)) },
  { file: NAME_OVERRIDES.file, errata: () => faults(NAME_OVERRIDES, { columns: [], evidence: 'reason' }, sourceText(NAME_OVERRIDES)) },
  { file: SPTYPE_OVERRIDES.file, errata: () => faults(SPTYPE_OVERRIDES, { columns: [], evidence: 'source' }, sourceText(SPTYPE_OVERRIDES)) },
  { file: COMPONENT_SPTYPE_OVERRIDES.file, errata: () => faults(COMPONENT_SPTYPE_OVERRIDES, { columns: [], evidence: 'source' }, sourceText(COMPONENT_SPTYPE_OVERRIDES)) },
  { file: ORB6_COMPONENT_OVERRIDES.file, errata: () => faults(ORB6_COMPONENT_OVERRIDES, { columns: [], evidence: 'source' }, sourceText(ORB6_COMPONENT_OVERRIDES)) },
  { file: OPTICAL_PAIR_REJECTIONS.file, errata: () => faults(OPTICAL_PAIR_REJECTIONS, { columns: [], evidence: 'reason' }, sourceText(OPTICAL_PAIR_REJECTIONS)) },
  { file: ASTROMETRY_EXCLUSIONS.file, errata: () => faults(ASTROMETRY_EXCLUSIONS, { columns: [], evidence: 'reason' }, sourceText(ASTROMETRY_EXCLUSIONS)) },
  { file: LG_OVERRIDES.file, errata: () => faults(LG_OVERRIDES, { columns: [], evidence: 'source' }, sourceText(LG_OVERRIDES)) },
  { file: SAMEAS_OVERRIDES.file, errata: () => faults(SAMEAS_OVERRIDES, { columns: [], evidence: 'note' }, sourceText(SAMEAS_OVERRIDES)) },
];

/** The cells of the catalogues' own committed tables, as printed: what an erratum's `printed` is checked against. */
function heldCells(): HeldCells {
  const iv25 = iv25HdSets(printedIv25());
  const simbad = printedSimbad();
  const hipparcos = new Map(
    [...readTable({ file: HIP_PHOTOMETRY.file, hint: HIP_PHOTOMETRY.hint, columns: ['hip', 'vmag', 'hd'] }, sourceText(HIP_PHOTOMETRY))]
      .map((row) => [`HIP ${row.raw('hip')}`, row]),
  );
  const cell = (object: string, column: 'vmag' | 'hd'): string[] => {
    const value = hipparcos.get(object)?.text(column) ?? null;
    return value === null ? [] : [value];
  };
  const tyc = (object: string): string => object.replace(/^TYC /, '');
  return new Map([
    ['iv25/HD', (object) => [...(iv25.get(tyc(object)) ?? [])].map(String)],
    ['simbad/HD', (object) => {
      const row = simbad.get(tyc(object));
      return row === undefined ? [] : hdNumbers(row).map(String);
    }],
    ['i239/HD', (object) => cell(object, 'hd')],
    ['i239/Vmag', (object) => cell(object, 'vmag')],
  ]);
}

/** `papers` is each citation-index label by its key. */
export function readRegister(): { rows: RegisterRow[]; verdicts: Verdict[]; papers: ReadonlyMap<string, string> } {
  const verdicts = ERRATA_VERDICTS.read();
  const errata = [...FEEDS.flatMap((feed) => feed.errata()), ...OBSERVED_ERRATA.read()];
  const papers = new Map(CITATION_INDEX.read().map((entry) => [entry.key, entry.label]));
  return { rows: buildRegister(errata, verdicts, papers, heldCells()), verdicts, papers };
}
