// Stage 6's spectral-type masses per multiples.tsv row as the masses lineage stage: the branch each was read off, and what it fed. See README.md#masses-lineage.

import { namedExceptionsInvariant, type LineageInvariant } from '../../catalog/lineage/invariants/lineage-invariant-pure';
import { stageLines, stageRow, type LineageLine, type LineageRow } from '../../catalog/lineage/lineage-row-pure';
import { enumParam, optional, textParam } from '../../catalog/lineage/reason-codes/code-params-pure';
import { kebab, outcomeCode, retired, stageCodes, taggedCodes, withParams } from '../../catalog/lineage/reason-codes/reason-codes-pure';
import { rowKeyText } from '../../util/sources/row-ref-pure';
import { MASS_BRANCHES, type MassBranch, type SpectralMass } from '../masses/mass-estimate-pure';
import type { MultiplesRecord } from '../multiples-record-pure';
import { MULTIPLES_ROW_KEY } from '../multiples-row-key-pure';
import { idParams } from '../resolve/resolve-lineage-pure';
import type { MassRead } from './multiples-rows-pure';
import { MASSES_LINEAGE } from '../../../src/catalog-format/pipeline-outputs/lineage-files';

export const MASSES_LINEAGE_BUDGET = { gzipBytes: 800_000, writeMs: 5_000 };

const BRANCH_TEXT: Record<MassBranch, string> = {
  main_sequence: 'the main-sequence table of Cox 2000 (/data/papers/index.md#cox2000), its type a dwarf or subdwarf',
  main_sequence_assumed: 'the main-sequence table of Cox 2000 (/data/papers/index.md#cox2000), its type stating no luminosity class',
  subgiant: 'the subgiant weighting of the giant and main-sequence tables',
  giant: 'the giant table of Cox 2000 (/data/papers/index.md#cox2000)',
  supergiant: 'the supergiant table of Cox 2000 (/data/papers/index.md#cox2000)',
  white_dwarf: 'the white-dwarf default mass',
  carbon_wr: 'the carbon / S / Wolf-Rayet default mass',
};

const ID_PARAMS = { gaia: optional(textParam()), hip: optional(textParam()) };
const READ_PARAMS = { ...ID_PARAMS, q: optional(enumParam(['fed', 'unfed'])), a: optional(enumParam(['fed', 'default'])) };

const NO_MASS_CODE = { no_type: 'read.untyped', unparsed: 'read.unreadable-type' } as const;

function readCode(mass: SpectralMass) {
  return 'msun' in mass ? `read.${kebab(mass.kind)}` as const : NO_MASS_CODE[mass.kind];
}

export const MASSES_CODES = stageCodes(MASSES_LINEAGE.stage, {
  ...taggedCodes('read.', MASS_BRANCHES, {
    main_sequence: '2026-11-16', main_sequence_assumed: '2026-11-16', subgiant: '2026-11-16', giant: '2026-11-16', supergiant: '2026-11-16',
    white_dwarf: '2026-11-16', carbon_wr: '2026-11-16',
  }, (added, branch) => outcomeCode(added, `Stage 6 read the component's mass off ${BRANCH_TEXT[branch]}.`)),
  'read.untyped': withParams(outcomeCode('2026-12-28', 'Stage 6 read the component\'s mass and found no spectral type, so no mass from one.'), READ_PARAMS),
  'read.unreadable-type': withParams(
    outcomeCode('2026-12-28', 'Stage 6 read the component\'s mass and found a spectral type the parser cannot read, so no mass from one.'),
    { ...READ_PARAMS, spect: textParam() },
  ),
  'read.no-type': outcomeCode('2026-11-16', 'Stage 6 read the component\'s mass and found no spectral type, so none: no q comes from spectra, and a Kepler a takes the default primary mass.', 'none', retired('2026-12-28')),
  'read.unparsed': outcomeCode('2026-11-16', 'Stage 6 read the component\'s mass and found a spectral type the parser cannot read, so none: no q comes from spectra, and a Kepler a takes the default primary mass.', 'none', retired('2026-12-28')),
  'not-read': outcomeCode('2026-11-16', 'Stage 6 read no mass for the component: no orbit, or one whose q is published and whose a is published or not estimated.', 'none', retired('2026-12-28')),
  'no-mass-read': withParams(
    outcomeCode('2026-12-28', 'Stage 6 read no spectral-type mass for the component: no orbit, or one whose q, and any estimated a, took no mass from a type.'),
    ID_PARAMS,
  ),
});

export function* massesLineageRows(massReads: ReadonlyMap<MultiplesRecord, MassRead | null>): Generator<LineageRow> {
  for (const [r, read] of massReads) {
    const key = rowKeyText(MULTIPLES_ROW_KEY, r);
    if (read === null) {
      yield stageRow(MASSES_CODES, key, 'no-mass-read', idParams(r.gaiaSourceId, r.hip), []);
      continue;
    }
    yield stageRow(MASSES_CODES, key, readCode(read.mass), {
      ...idParams(r.gaiaSourceId, r.hip),
      ...(read.spect === '' ? {} : { spect: read.spect }),
      ...(read.q === null ? {} : { q: read.q }),
      ...(read.a === null ? {} : { a: read.a }),
    }, []);
  }
}

export function massesLineageLines(massReads: ReadonlyMap<MultiplesRecord, MassRead | null>): LineageLine[] {
  return stageLines(MASSES_CODES, massesLineageRows(massReads));
}

const UNPARSED: readonly (readonly [systemId: string, comp: string, spect: string])[] = [
  ['06093-3550-AB', 'B', 'L4'], ['19236+3313-AB', 'B', 'T9'], ['20041+1704-Aa,Ab', 'Ab', 'L4-5'], ['23404+4420-Aa,Ab', 'Ab', 'L1'],
];

export const MASSES_INVARIANTS: readonly LineageInvariant[] = [
  namedExceptionsInvariant(
    MASSES_CODES, 'read.unreadable-type',
    'every spectral type Stage 6 reads a mass off parses, but the rows named',
    new Map(UNPARSED.map(([systemId, comp, spect]) => [
      rowKeyText(MULTIPLES_ROW_KEY, { systemId, comp }), `"${spect}": no table reads an L / T dwarf`,
    ])),
  ),
];
