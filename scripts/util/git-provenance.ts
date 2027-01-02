// What a build or instrument records about the checkout it ran in: HEAD, a dirty tree, the merge-base with main. See README.md.

import { execFileSync } from 'node:child_process';

import { REPO_ROOT } from './paths';

const MAIN_BRANCH = 'main';
export const MAIN_REF = `origin/${MAIN_BRANCH}`;

/** git's trimmed stdout, run in `cwd`; throws on a non-zero exit. */
export function gitIn(cwd: string, ...argv: string[]): string {
  return execFileSync('git', argv, {
    cwd, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28,
  }).trim();
}

const git = (...argv: string[]): string => gitIn(REPO_ROOT, ...argv);

export const headCommit = (): string => git('rev-parse', 'HEAD');

/** Throws where git cannot answer: no repository, no HEAD. */
export function headState(): { readonly commit: string; readonly dirty: boolean } {
  return { commit: headCommit(), dirty: git('status', '--porcelain').length > 0 };
}

/** False on a detached HEAD. */
export function onMainBranch(): boolean {
  try {
    return git('symbolic-ref', '--short', '-q', 'HEAD') === MAIN_BRANCH;
  } catch {
    return false;
  }
}

/** False for a commit this repository does not hold. */
export function inHeadHistory(commit: string): boolean {
  try {
    git('merge-base', '--is-ancestor', commit, 'HEAD');
    return true;
  } catch {
    return false;
  }
}

/** Throws for a ref git cannot find, or one that shares no history. */
export const mergeBase = (ref: string, commit = 'HEAD'): string => git('merge-base', commit, ref);

/** Null where there is none to find: no `origin/main`, or a shallow clone. */
export function mergeBaseWithMain(commit = 'HEAD'): string | null {
  try {
    return mergeBase(MAIN_REF, commit);
  } catch {
    return null;
  }
}

export type FileAt =
  | { readonly kind: 'present'; readonly bytes: Buffer }
  | { readonly kind: 'absent' };

const BATCH_OBJECT = /^[0-9a-f]+ (\w+) (\d+)$/;

/** `absent` is a real answer — `commit` has no such path — never a failed git; a commit git cannot find throws. */
export function blobsAt(commit: string, paths: readonly string[], root: string = REPO_ROOT): Map<string, FileAt> {
  const files = new Map<string, FileAt>();
  if (paths.length === 0) return files;
  const out = execFileSync('git', ['cat-file', '--batch'], {
    cwd: root,
    input: [`${commit}^{commit}`, ...paths.map((path) => `${commit}:${path}`)].map((line) => `${line}\n`).join(''),
    maxBuffer: Number.MAX_SAFE_INTEGER,
  });
  let at = 0;
  const next = (): { readonly type: string; readonly bytes: Buffer } | null => {
    const eol = out.indexOf(0x0a, at);
    const header = out.toString('utf8', at, eol);
    at = eol + 1;
    if (header.endsWith(' missing')) return null;
    const object = BATCH_OBJECT.exec(header);
    if (object === null) throw new Error(`git cat-file: unexpected answer ${header}`);
    const size = Number(object[2]);
    const bytes = out.subarray(at, at + size);
    at += size + 1;
    return { type: object[1], bytes };
  };
  if (next()?.type !== 'commit') throw new Error(`git cat-file: no commit ${commit} in ${root}`);
  for (const path of paths) {
    const object = next();
    if (object === null) files.set(path, { kind: 'absent' });
    else if (object.type !== 'blob') throw new Error(`git cat-file: ${commit}:${path} is not a file`);
    else files.set(path, { kind: 'present', bytes: object.bytes });
  }
  return files;
}

export type MergeBaseFile =
  | { readonly kind: 'present'; readonly text: string }
  | { readonly kind: 'absent' }
  | { readonly kind: 'no-merge-base' };

/** A repo-relative file as the merge-base with main holds it: absent when it is new on this branch. */
export function fileAtMergeBase(path: string): MergeBaseFile {
  const base = mergeBaseWithMain();
  if (base === null) return { kind: 'no-merge-base' };
  const at = blobsAt(base, [path]).get(path)!;
  return at.kind === 'absent' ? at : { kind: 'present', text: at.bytes.toString('utf8') };
}
