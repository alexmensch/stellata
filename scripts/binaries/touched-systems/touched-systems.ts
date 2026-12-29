// `pnpm --silent run audit:touched-systems <base> <head>` — the WDS systems whose pairs or distances
// differ in multiples.tsv between the two commits' merge base and head, one a line. See README.md.

import { readFileSync } from 'node:fs';

import { blobsAt, gitIn } from '../../util/git-provenance';
import { lfsHeld } from '../../util/input-hashes-at';
import { REPO_ROOT } from '../../util/paths';
import { MULTIPLES_TSV } from '../multiples-tsv';
import { touchedSystems } from './touched-systems-pure';

function tableAt(commit: string): Uint8Array {
  const { file } = MULTIPLES_TSV;
  const stored = blobsAt(commit, [file]).get(file)!;
  if (stored.kind === 'absent') throw new Error(`${file} is not in ${commit}`);
  const held = lfsHeld(stored.bytes, REPO_ROOT);
  switch (held.kind) {
    case 'blob': return stored.bytes;
    case 'lfs-object': return readFileSync(held.path);
    case 'lfs-not-stored':
      throw new Error(`${file} at ${commit} is not stored locally: git lfs fetch --include ${file} origin ${commit}`);
  }
}

export function main(): number {
  const [base, head, ...rest] = process.argv.slice(2);
  if (base === undefined || head === undefined || rest.length > 0) {
    console.error('usage: audit:touched-systems <base> <head>');
    return 2;
  }
  const fork = gitIn(REPO_ROOT, 'merge-base', base, head);
  process.stdout.write(touchedSystems(tableAt(fork), tableAt(head)).map((id) => `${id}\n`).join(''));
  return 0;
}
