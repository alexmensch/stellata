// A step's input hashes as a given commit holds its input files. See README.md.

import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';

import { ignoredPaths, inputHashes, type FileHashes } from './build-stamp';
import { codeIdentities } from './code-identity';
import { filesChangedSince, lfsTracked } from './git-files';
import { blobsAt, gitIn } from './git-provenance';
import { CODE_FILE } from './import-closure-pure';
import { isLfsPointer, REPO_ROOT } from './paths';
import { hashBytes, hashFile } from './stamp-hash';

export type HashesAt =
  | { readonly kind: 'hashed'; readonly hashes: FileHashes }
  | { readonly kind: 'unknown'; readonly reason: string };

const LFS_OID = /^oid sha256:([0-9a-f]{64})$/m;
const LFS_POINTER_MAX_BYTES = 1024;

function lfsStorage(root: string): string {
  const common = resolve(root, gitIn(root, 'rev-parse', '--git-common-dir'));
  try {
    return resolve(common, gitIn(root, 'config', 'lfs.storage'));
  } catch {
    return join(common, 'lfs');
  }
}

type Held =
  | { readonly kind: 'blob' }
  | { readonly kind: 'lfs-object'; readonly path: string }
  | { readonly kind: 'lfs-not-stored' };

/** The object id an LFS pointer names; undefined for any other blob. */
export function lfsPointerOid(blob: Buffer): string | undefined {
  const text = blob.length < LFS_POINTER_MAX_BYTES ? blob.toString('utf8') : '';
  return isLfsPointer(text) ? LFS_OID.exec(text)?.[1] : undefined;
}

/** The object id LFS files these bytes under, whether they are the content or its pointer. */
export function lfsOidOf(bytes: Buffer): string {
  return lfsPointerOid(bytes) ?? createHash('sha256').update(bytes).digest('hex');
}

/** Not `git lfs smudge`: it fetches over the network, and under GIT_LFS_SKIP_SMUDGE hands back the pointer. */
export function lfsHeld(blob: Buffer, root: string): Held {
  const oid = lfsPointerOid(blob);
  if (oid === undefined) return { kind: 'blob' };
  const path = join(lfsStorage(root), 'objects', oid.slice(0, 2), oid.slice(2, 4), oid);
  return existsSync(path) ? { kind: 'lfs-object', path } : { kind: 'lfs-not-stored' };
}

function codeIdentityOf(path: string, bytes: Buffer): string {
  const dir = mkdtempSync(join(tmpdir(), 'identity-at-'));
  try {
    const file = join(dir, basename(path));
    writeFileSync(file, bytes);
    return codeIdentities([file])[file];
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** A git-ignored input's hash at a commit, or why whoever wrote it cannot say. */
export type RecordedAt =
  | { readonly kind: 'hash'; readonly hash: string }
  | { readonly kind: 'unknown'; readonly reason: string };

export type RecordedHashes = Readonly<Record<string, RecordedAt>>;

/** `recorded`: what is recorded at `commit` of the inputs git ignores. */
export function inputHashesAt(
  commit: string, inputs: FileHashes, root: string = REPO_ROOT, recorded: RecordedHashes = {},
): HashesAt {
  const paths = Object.keys(inputs);
  const unrecorded = [...ignoredPaths(paths, root)].filter((path) => !(path in recorded));
  if (unrecorded.length > 0) return { kind: 'unknown', reason: `${unrecorded.join(', ')} not in git` };
  const changed = paths.length === 0 ? [] : filesChangedSince(root, commit, paths);
  const hashes: Record<string, string | null> = { ...inputs };
  for (const path of paths) {
    if (!(path in recorded)) continue;
    const at = recorded[path];
    if (at.kind === 'unknown') return { kind: 'unknown', reason: `${path}: ${at.reason}` };
    hashes[path] = at.hash;
  }
  if (changed.length === 0) return { kind: 'hashed', hashes };
  const lfs = lfsTracked(root, changed);
  const files = blobsAt(commit, changed, root);
  for (const path of changed) {
    const stored = files.get(path)!;
    if (stored.kind === 'absent') {
      hashes[path] = null;
      continue;
    }
    const held: Held = lfs.has(path) ? lfsHeld(stored.bytes, root) : { kind: 'blob' };
    if (held.kind === 'lfs-not-stored') {
      return { kind: 'unknown', reason: `${path}: its LFS content at ${commit} is not stored locally` };
    }
    const code = CODE_FILE.test(path);
    if (held.kind === 'blob') hashes[path] = code ? codeIdentityOf(path, stored.bytes) : hashBytes(stored.bytes);
    else hashes[path] = code ? codeIdentityOf(path, readFileSync(held.path)) : hashFile(held.path);
  }
  return { kind: 'hashed', hashes };
}

/** `hashed` over `paths`, taking each from it and hashing the rest from disk. */
export function onDiskHashes(paths: readonly string[], hashed: FileHashes, root: string = REPO_ROOT): FileHashes {
  const rest = inputHashes(paths.filter((path) => !(path in hashed)).map((path) => resolve(root, path)), root);
  return Object.fromEntries(paths.map((path) => [path, path in hashed ? hashed[path] : rest[path]]));
}

