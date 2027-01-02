// A stage's lineage on disk: the rotation into the baseline, gzip, git provenance. See README.md#run-to-run-diff.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

import { fileHashes, type FileHashes } from '../../util/build-stamp';
import type { ArtifactContents } from '../../util/emit-artifacts';
import { headCommit } from '../../util/git-provenance';
import { hashBytes } from '../../util/stamp-hash';
import { identityRows, type IdentityRow } from './identity/identity-pure';
import { lineageLines, lineageRows, type LineageLine, type LineageRow } from './lineage-row-pure';
import {
  headerText, parseHeader, type HeaderRead, type StageHeader, type StageProvenance,
} from './baseline/lineage-header-pure';
import {
  stageDiffName, stageFileName, stageHeaderName, stageNames, type LineageLayout, type StageLineageSpec,
  type StageOutputKey,
} from '../../../src/catalog-format/pipeline-outputs/lineage-files';

/** The baseline as it lands in the same emission as the stage's new files:
 *  the current files, read now, when it rotates; the pinned merge-base copy,
 *  re-emitted as it is, when it does not — the family deletes any it omits. */
export function baselineMembers<F extends string>(
  layout: LineageLayout, spec: StageLineageSpec<F>, rotate: boolean,
): Map<string, Uint8Array> {
  const from = rotate ? layout.current : layout.previous;
  const members = new Map<string, Uint8Array>();
  for (const name of stageNames(spec)) {
    const path = resolve(from, name);
    if (existsSync(path)) members.set(resolve(layout.previous, name), readFileSync(path));
  }
  return members;
}

export function stageEmission<F extends string, S extends string>(
  layout: LineageLayout,
  spec: StageLineageSpec<F, S>,
  texts: Readonly<Record<F, string | Uint8Array>>,
  provenance: StageProvenance,
  diff: Uint8Array | null,
  rotate: boolean,
): { files: Record<StageOutputKey<F, S>, ArtifactContents>; members: Map<string, ArtifactContents> } {
  const gzipped = spec.files.map((f) => [f, gzipText(texts[f])] as const);
  const files = Object.fromEntries(
    gzipped.map(([f, bytes]) => [`lineage:${f}`, bytes]),
  ) as Record<StageOutputKey<F, S>, ArtifactContents>;
  const header: StageHeader = {
    ...provenance,
    files: Object.fromEntries(gzipped.map(([f, bytes]) => [stageFileName(f), hashBytes(bytes)])),
  };
  files[`lineage:${spec.stage}.header`] = headerText(header);
  const members = new Map<string, ArtifactContents>(baselineMembers(layout, spec, rotate));
  if (diff !== null) members.set(resolve(layout.diff, stageDiffName(spec.stage)), diff);
  return { files, members };
}

export function gzipText(text: string | Uint8Array): Uint8Array {
  return gzipSync(text, { level: 1 });
}

export function readLineage(path: string): LineageRow[] {
  return [...streamLineageRows(path)];
}

/** A stage file's rows one at a time, for a reader that keeps only some. */
export function streamLineageRows(path: string): Generator<LineageRow> {
  return lineageRows(gunzipSync(readFileSync(path)), path);
}

/** A stage file's lines one at a time, for a reader that need not hold them all. */
export function streamLineage(path: string): Generator<LineageLine> {
  return lineageLines(gunzipSync(readFileSync(path)), path);
}

export function readIdentity(path: string): IdentityRow[] {
  return [...identityRows(gunzipSync(readFileSync(path)).toString('utf8'), path)];
}

export function readStageHeader<F extends string>(dir: string, spec: StageLineageSpec<F>): HeaderRead {
  return readHeader(dir, spec.stage, spec.files.map(stageFileName));
}

/** `files`: the names to hash as they are in `dir` now. */
export function readHeader(dir: string, stage: string, files: readonly string[]): HeaderRead {
  const path = resolve(dir, stageHeaderName(stage));
  if (!existsSync(path)) return { kind: 'missing' };
  let header: StageHeader;
  try {
    header = parseHeader(readFileSync(path, 'utf8'), path);
  } catch (err) {
    return { kind: 'unreadable', reason: err instanceof Error ? err.message : String(err) };
  }
  return { kind: 'read', header, onDisk: fileHashes(files.map((name) => resolve(dir, name)), dir) };
}

export interface RecordedStage {
  readonly stage: string;
  /** The names its header records. */
  readonly files: readonly string[];
  readonly inputs: FileHashes;
}

/** Every stage with a header in `dir`, as that header states it; one that does not read is left out. */
export function recordedStages(dir: string): RecordedStage[] {
  if (!existsSync(dir)) return [];
  const suffix = stageHeaderName('');
  return readdirSync(dir).filter((name) => name.endsWith(suffix)).sort().flatMap((name) => {
    const read = readHeader(dir, name.slice(0, -suffix.length), []);
    return read.kind === 'read' ? [{ stage: read.header.stage, files: Object.keys(read.header.files), inputs: read.header.inputs }] : [];
  });
}

export function stageProvenance<F extends string>(
  spec: StageLineageSpec<F>, inputs: FileHashes,
): StageProvenance {
  return {
    stage: spec.stage,
    commit: headCommit(),
    inputs,
  };
}
