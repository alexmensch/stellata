// Emit data/gaia/gaia_astrometry_source_id_request.tsv, the one Gaia 5p request. See README.md.

import { ASTROMETRY_REQUEST_OUTPUTS } from './astrometry-request-outputs';
import { serialiseSourceIdRequest } from './export-astrometry-request-pure';
import {
  joinOverlayCandidates,
  magnitudeWeighableSourceIds,
} from '../classic-ids/classic-id-overlay-pure';
import { loadHipVMag } from '../membership/binding/binding-evidence';
import { readFloorSelection } from '../membership/magnitude-term/magnitude-selection';
import { hipReadings } from '../membership/positional-witness/positional-witness-pure';
import { HIP2 } from '../sources/hip2-source';
import { loadReferenceCatalogs } from '../../binaries/load/reference-catalogs';
import { astrometryRequestIds, resolveStage2 } from '../../binaries/resolve/resolve-pairs';
import {
  derivationCandidateSourceIds,
  indexSimbadSources,
} from '../membership/binding/binding-derivation-pure';
import { BINDING_REVIEW_DISPOSITIONS } from '../membership/binding/binding-review-dispositions-source';
import { CELL_DISPOSITIONS } from '../membership/merge-derivation/cell-dispositions-source';
import { pairLinksFrom } from '../membership/merge-derivation/pair-rule/pair-rule-pure';
import { PAIR_REVIEW_DISPOSITIONS } from '../membership/pair-review-dispositions-source';
import { primariesCells } from '../membership/seeding/primaries-cells-pure';
import { printedVLookups } from '../photometry/v-magnitude-pure';
import { indexCns5, indexPrimaries } from '../primaries/primaries-index-pure';
import { loadPrimaryTables } from '../primaries/primaries-tables';
import { emitArtifacts, type Emission } from '../../util/emit-artifacts';
import { stageChain } from '../../util/heap-budget/stage-chain';

interface BindingCandidates {
  readonly gate: ReadonlySet<string>;
  readonly derivation: ReadonlySet<string>;
}

interface RequestCandidates extends BindingCandidates {
  readonly binaries: ReadonlySet<string>;
}

/** Both binding gates' candidates, off one load of the primary tables: the
 *  gate's Tycho-2 / Gliese arms read the tables the derivation's do. */
async function bindingCandidates(): Promise<BindingCandidates> {
  const tables = await loadPrimaryTables();
  const printedV = printedVLookups(loadHipVMag(), tables.tycho2, tables.gliese);
  const gate = magnitudeWeighableSourceIds(
    joinOverlayCandidates({
      tyc2Hd: tables.iv25,
      crossIndex: tables.iv27a,
      bsc5: tables.v50,
      cns5: tables.cns5,
      tycToSource: tables.tycToSource,
      hipToSource: tables.hipToSource,
    }),
    printedV,
  );
  const derivation = derivationCandidateSourceIds(
    primariesCells(tables, indexPrimaries(tables), pairLinksFrom(tables), PAIR_REVIEW_DISPOSITIONS.read(), CELL_DISPOSITIONS.read()), tables, indexCns5(tables.cns5).cns5ByOwnKey,
    indexSimbadSources(tables.simbadBySourceId, tables.simbadSourceless),
  );
  for (const id of (await readFloorSelection(hipReadings(HIP2.read().astrometry, tables.tycho2)))?.nearHipSourceIds ?? []) derivation.add(id);
  return { gate, derivation };
}

async function withBinariesCandidates({ gate, derivation }: BindingCandidates): Promise<RequestCandidates> {
  const reference = await loadReferenceCatalogs('withheld');
  return { gate, derivation, binaries: astrometryRequestIds(resolveStage2(reference), reference.indices) };
}

function reviewedKeptIds(): Set<string> {
  return new Set(
    [...BINDING_REVIEW_DISPOSITIONS.read().values()]
      .map((d) => d.keep_source_id)
      .filter((id) => id !== ''),
  );
}

function requestEmission({ gate, derivation, binaries }: RequestCandidates): Emission<keyof typeof ASTROMETRY_REQUEST_OUTPUTS.files> {
  const reviewed = reviewedKeptIds();
  const ids = new Set(gate);
  for (const id of derivation) ids.add(id);
  const afterDerivation = ids.size;
  for (const id of binaries) ids.add(id);
  const afterBinaries = ids.size;
  for (const id of reviewed) ids.add(id);

  console.log(`classic-ID gate candidates: ${gate.size}`);
  console.log(
    `binding-derivation candidates: ${derivation.size} ` +
      `(+${afterDerivation - gate.size} beyond the gate's)`,
  );
  console.log(
    `binaries candidates: ${binaries.size} ` +
      `(+${afterBinaries - afterDerivation} beyond the two above)`,
  );
  console.log(
    `reviewed bindings kept: ${reviewed.size} ` +
      `(+${ids.size - afterBinaries} beyond the three above)`,
  );
  console.log(`request: ${ids.size} source_ids`);
  return { outputs: ASTROMETRY_REQUEST_OUTPUTS, files: { request: serialiseSourceIdRequest(ids) } };
}

export async function main(): Promise<void> {
  emitArtifacts(await stageChain(bindingCandidates, withBinariesCandidates, requestEmission));
  console.log(`wrote ${ASTROMETRY_REQUEST_OUTPUTS.files.request}`);
}
