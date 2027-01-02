// The membership manifests git holds at release tags. See README.md#the-baseline.

import { DATA_FILES } from '../../../../src/catalog-format/pipeline-outputs/data-files';
import { blobsAt, mergeBaseWithMain } from '../../../util/git-provenance';
import { lfsPointerOid } from '../../../util/input-hashes-at';
import { releaseAt, tagOf } from '../../../util/release-version';
import type { ReleaseHead } from './release-head-pure';

export interface ReleasedManifest extends ReleaseHead {
  readonly pointer: Buffer;
}

/** Throws where `commit` is gone or holds no manifest on git LFS. */
export function manifestAt(commit: string): { readonly sha256: string; readonly pointer: Buffer } {
  const file = blobsAt(commit, [DATA_FILES.membershipManifest]).get(DATA_FILES.membershipManifest)!;
  const sha256 = file.kind === 'present' ? lfsPointerOid(file.bytes) : undefined;
  if (file.kind === 'absent' || sha256 === undefined) throw new Error(`${commit} holds no manifest on git LFS`);
  return { sha256, pointer: file.bytes };
}

export const manifestOfRelease = (release: string): ReleasedManifest => ({ release, ...manifestAt(tagOf(release)) });

/** Of the releases the merge-base with main is built on. */
export function newestReleaseManifest(): ReleasedManifest {
  const base = mergeBaseWithMain();
  if (base === null) throw new Error('no merge-base with origin/main: fetch it with full history');
  return manifestOfRelease(releaseAt(base));
}
