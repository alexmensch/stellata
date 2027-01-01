// `pnpm run advance:release-baseline` — make the newest release's manifest the baseline. See README.md#the-baseline.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

import { emitArtifacts } from '../../../util/emit-artifacts';
import { REPO_ROOT } from '../../../util/paths';
import { headText } from './release-head-pure';
import { RELEASE_MANIFEST_OUTPUTS } from './release-manifest-outputs';
import { newestReleaseManifest } from './release-manifests';

export function main(): void {
  const { release, sha256, pointer } = newestReleaseManifest();
  const manifest = execFileSync('git', ['lfs', 'smudge'], { cwd: REPO_ROOT, input: pointer, maxBuffer: Number.MAX_SAFE_INTEGER });
  const held = createHash('sha256').update(manifest).digest('hex');
  if (held !== sha256) throw new Error(`git lfs gave ${held} for release ${release}'s manifest ${sha256}: is GIT_LFS_SKIP_SMUDGE set?`);
  emitArtifacts({
    outputs: RELEASE_MANIFEST_OUTPUTS,
    files: { manifest: manifest.toString('utf8'), head: headText({ release, sha256 }) },
  });
  console.log(`baseline: release ${release}'s manifest (${sha256}). Next: pnpm run build:membership --update-snapshots`);
}
