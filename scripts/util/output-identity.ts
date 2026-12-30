// Rebuild every output from scratch, snapshot its hash, then diff a later rebuild against it. See scripts/util/README.md.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

import { LINEAGE_REPO_LAYOUT, stageHeaderFile } from '../../src/catalog-format/pipeline-outputs/lineage-files';
import { CATALOGUE_STORE_FILE, PUBLISHED_TABLES } from '../../src/catalogue-interface/declarations';
import { fileContentHash, openCatalogue, StoreRefusedError } from '../../src/catalogue-interface/reader';
import { parseHeader } from '../catalog/lineage/baseline/lineage-header-pure';
import { LINEAGE_STAGES } from '../catalog/lineage/lineage-stages';
import { fileHashes, readStamp, type FileHashes } from './build-stamp';
import { STAMP_DIR } from './stamp-path-pure';
import { comparableHeaderText, diffOutputHashes, formatDifference, isIdentical, withComparableHashes, type ComparableHashes } from './output-identity-pure';
import { PUBLIC_DIR, REPO_ROOT } from './paths';
import { hashBytes, hashFile } from './stamp-hash';

const SNAPSHOT = resolve(REPO_ROOT, 'build/output-identity.json');

const PUBLIC_ROOT = resolve(REPO_ROOT, PUBLIC_DIR);

function rebuildFromScratch(): void {
  const sh = (cmd: string, args: string[]) =>
    execFileSync(cmd, args, { cwd: REPO_ROOT, stdio: 'inherit' });
  sh('git', ['clean', '-fdqX', '--', PUBLIC_DIR]);
  rmSync(STAMP_DIR, { recursive: true, force: true });
  sh('pnpm', ['run', 'build:data']);
}

function stampedOutputs(): string[] {
  return readdirSync(STAMP_DIR)
    .filter((f) => f.endsWith('.json'))
    .flatMap((name) => {
      const stamp = readStamp(resolve(STAMP_DIR, name));
      if (stamp === null) throw new Error(`build/stamps/${name} unreadable after a full rebuild`);
      return Object.keys(stamp.outputs);
    });
}

function publicFiles(): string[] {
  return readdirSync(PUBLIC_ROOT, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(REPO_ROOT, join(e.parentPath, e.name)));
}

const comparableHeaderHash = (path: string): string =>
  hashBytes(comparableHeaderText(parseHeader(readFileSync(resolve(REPO_ROOT, path), 'utf8'), path)));

/** By its bytes where this reader does not open its version, so it reads as changed beside one it does. */
function storeContentHash(path: string): string {
  const file = resolve(REPO_ROOT, path);
  try {
    openCatalogue(file).close();
  } catch (refused) {
    if (refused instanceof StoreRefusedError) return hashFile(file);
    throw refused;
  }
  return fileContentHash(file, PUBLISHED_TABLES);
}

export const COMPARABLE_HASHES: ComparableHashes = new Map([
  ...LINEAGE_STAGES.map(({ spec }) => [stageHeaderFile(LINEAGE_REPO_LAYOUT.current, spec.stage), comparableHeaderHash] as const),
  [CATALOGUE_STORE_FILE, storeContentHash],
]);

function currentHashes(extra: readonly string[] = []): FileHashes {
  const paths = [...new Set([...stampedOutputs(), ...publicFiles(), ...extra])];
  const hashes = fileHashes(paths.map((p) => resolve(REPO_ROOT, p)));
  return withComparableHashes(hashes, COMPARABLE_HASHES);
}

function snapshot(): number {
  const hashes = currentHashes();
  const absent = Object.keys(hashes).filter((p) => hashes[p] === null);
  if (absent.length > 0) {
    console.error(`missing outputs after a full rebuild: ${absent.join(', ')}`);
    return 1;
  }
  mkdirSync(dirname(SNAPSHOT), { recursive: true });
  writeFileSync(SNAPSHOT, `${JSON.stringify(hashes, null, 2)}\n`);
  console.log(`snapshot: ${Object.keys(hashes).length} outputs → build/output-identity.json`);
  return 0;
}

function diff(): number {
  const before = JSON.parse(readFileSync(SNAPSHOT, 'utf8')) as FileHashes;
  const d = diffOutputHashes(before, currentHashes(Object.keys(before)));
  if (isIdentical(d)) {
    console.log(`identical: ${Object.keys(before).length} outputs`);
    return 0;
  }
  for (const line of formatDifference(d)) console.log(line);
  return 1;
}

export function main(): number {
  const mode = process.argv[2];
  if (mode !== 'snapshot' && mode !== 'diff') {
    console.error('usage: pnpm run identity:snapshot|identity:diff');
    return 2;
  }
  if (mode === 'diff' && !existsSync(SNAPSHOT)) {
    console.error('no build/output-identity.json; run pnpm run identity:snapshot first');
    return 1;
  }
  try {
    rebuildFromScratch();
    return mode === 'snapshot' ? snapshot() : diff();
  } catch (err) {
    console.error((err as Error).message);
    return 1;
  }
}
