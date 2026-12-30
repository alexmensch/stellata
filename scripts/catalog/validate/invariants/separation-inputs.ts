// Rule 4's inputs read off the built artifacts: catalog.bin, binaries.bin, the pair ends, multiples.tsv and the own distance errors.

import { existsSync, readFileSync } from 'node:fs';

import { decodeBinaries, type DecodedBinaryRecord } from '../../../../src/catalog-format/binaries/binaries-format';
import { CATALOG_MANIFEST_FILENAME } from '../../../../src/catalog-format/record/catalog-pure';
import { PUBLIC_FILES } from '../../../../src/catalog-format/public-artifacts/public-artifacts';
import { BUILD_FILES } from '../../../../src/catalog-format/pipeline-outputs/build-files';
import { loadCatalog } from '../../catalog-lookup';
import { CATALOG_PAIR_ENDS } from '../../companions/record-index/catalog-pair-ends-source';
import type { CatalogPairEnds } from '../../companions/record-index/pair-ends-pure';
import { readMultiplesTsv } from '../../companions/multiples-row';
import { MULTIPLES_TSV_PATH } from '../../../binaries/multiples-tsv';
import { hashFile } from '../../../util/stamp-hash';
import { OWN_DISTANCE_ERRORS } from '../../distance/parallax/own-distance-errors-tsv';
import { publicFile, REPO_ROOT } from '../../../util/paths';
import type { OrbitPair, PlacedRecord, SeparationInputs, WdsPair } from './separation-pure';

const OWN_ERRORS_FILE = `${REPO_ROOT}/${BUILD_FILES.ownDistanceErrors}`;

export const SEPARATION_INPUT_FILES = [
  publicFile(CATALOG_MANIFEST_FILENAME), publicFile(PUBLIC_FILES.binaries), `${REPO_ROOT}/${BUILD_FILES.catalogPairEnds}`,
  MULTIPLES_TSV_PATH, OWN_ERRORS_FILE,
];

export const separationInputsReady = (): boolean => SEPARATION_INPUT_FILES.every(existsSync);

function ownSigmaBySid(): Map<number, number | null> {
  return new Map(OWN_DISTANCE_ERRORS.parse(readFileSync(OWN_ERRORS_FILE, 'utf8')).map((r) => [r.sid, r.sigmaPc]));
}

function pairEnds(): CatalogPairEnds {
  const ends = CATALOG_PAIR_ENDS.read();
  const reading = hashFile(MULTIPLES_TSV_PATH);
  if (ends.multiplesSha1 !== reading) {
    throw new Error(`pair ends were built from multiples.tsv ${ends.multiplesSha1}, this tree holds ${reading}: rebuild the catalogue`);
  }
  return ends;
}

/** Each relation with the WDS pair whose ends it joins; throws on one no pair names. */
function orbitPairs(relations: readonly DecodedBinaryRecord[], ends: CatalogPairEnds): OrbitPair[] {
  const systemsByEnds = new Map<string, string[]>();
  for (const [systemId, e] of ends.pairs) {
    const key = `${e.primary},${e.secondary}`;
    const systems = systemsByEnds.get(key);
    if (systems === undefined) systemsByEnds.set(key, [systemId]);
    else systems.push(systemId);
  }
  return relations.map((relation) => {
    const systems = systemsByEnds.get(`${relation.primaryIdx},${relation.secondaryIdx}`);
    if (systems === undefined) {
      throw new Error(`${PUBLIC_FILES.binaries} relation ${relation.primaryIdx}->${relation.secondaryIdx} joins no pair's ends: rebuild the binaries`);
    }
    return { relation, systemId: systems.join(';') };
  });
}

/** Each drawn pair's ρ, θ and epoch, from the multiples.tsv the pair ends were resolved against. */
function wdsPairs(ends: CatalogPairEnds): WdsPair[] {
  const out: WdsPair[] = [];
  const seen = new Set<string>();
  for (const row of readMultiplesTsv()) {
    if (seen.has(row.systemId) || row.sepArcsec === null) continue;
    seen.add(row.systemId);
    const e = ends.pairs.get(row.systemId);
    if (e === undefined || e.primary === null || e.secondary === null) continue;
    if (row.sepPaEpochJd === null && row.sepArcsec !== 0) throw new Error(`multiples.tsv ${row.systemId}: ρ ${row.sepArcsec} with no epoch`);
    out.push({
      systemId: row.systemId, primary: e.primary, secondary: e.secondary,
      sepArcsec: row.sepArcsec, paDeg: row.paDeg, epochJd: row.sepPaEpochJd,
    });
  }
  return out;
}

export async function readSeparationInputs(): Promise<SeparationInputs> {
  const catalog = await loadCatalog();
  const records = new Array<PlacedRecord>(catalog.count);
  for (const { i, sid, x, y, z, vx, vy, vz } of catalog.records()) records[i] = { sid, x, y, z, vx, vy, vz };
  const bin = readFileSync(publicFile(PUBLIC_FILES.binaries));
  const ends = pairEnds();
  return {
    records,
    relations: orbitPairs(decodeBinaries(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength)), ends),
    wdsPairs: wdsPairs(ends),
    ownSigmaPc: ownSigmaBySid(),
  };
}
