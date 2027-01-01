// The baseline's head file and its two rules: the copy is the release's own, and it is the newest. See README.md#the-baseline.

/** `sha256` is the manifest's, which is also its git LFS object id. */
export interface ReleaseHead {
  readonly release: string;
  readonly sha256: string;
}

export const headText = (head: ReleaseHead): string => `${JSON.stringify(head, null, 2)}\n`;

/** Throws on a missing or malformed field. */
export function parseHead(text: string): ReleaseHead {
  const { release, sha256 } = JSON.parse(text) as Partial<Record<keyof ReleaseHead, unknown>>;
  if (typeof release !== 'string' || typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) {
    throw new Error('the release head names no release and sha256');
  }
  return { release, sha256 };
}

export const RELIST_COMMAND = 'pnpm run build:membership --update-snapshots';

export interface BaselineFacts {
  readonly head: ReleaseHead;
  /** The manifest git holds at the head's release tag; null where the tag is gone. */
  readonly tagged: string | null;
  /** The committed copy. */
  readonly copy: string;
  /** This checkout's own manifest, and the one it has at its merge-base with main: the same one on main. */
  readonly manifest: string;
  readonly manifestAtBase: string;
  /** The newest release the merge-base is built on. */
  readonly newest: ReleaseHead;
}

export function baselineProblems({ head, tagged, copy, manifest, manifestAtBase, newest }: BaselineFacts): string[] {
  const problems: string[] = [];
  if (tagged === null) problems.push(`no release ${head.release} holds a manifest`);
  else if (tagged !== head.sha256) problems.push(`release ${head.release}'s manifest is ${tagged}, not the head's ${head.sha256}`);
  if (copy !== head.sha256) problems.push(`the baseline copy is ${copy}, not the head's ${head.sha256}`);
  if (manifest !== manifestAtBase && head.release !== newest.release && head.sha256 !== newest.sha256) {
    problems.push(`this branch changes the manifest and the baseline is release ${head.release}'s, not ${newest.release}'s: run \`pnpm run advance:release-baseline\`, then \`${RELIST_COMMAND}\``);
  }
  return problems;
}
