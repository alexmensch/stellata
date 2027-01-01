// The baseline's head file and its two rules: the copy is the release's own, and it is the newest. See README.md#the-baseline.

/** `sha256` is the manifest's, which is also its git LFS object id. */
export interface ReleaseHead {
  readonly release: string;
  readonly sha256: string;
}

export const headText = (head: ReleaseHead): string => `${JSON.stringify(head, null, 2)}\n`;

export interface BaselineFacts {
  readonly head: ReleaseHead;
  /** The manifest git holds at the head's release tag; null where the tag is gone. */
  readonly tagged: string | null;
  /** The committed copy. */
  readonly copy: string;
  /** This checkout's own manifest. */
  readonly manifest: string;
  /** The newest release this branch is built on; null on main, where a landing is tagged only after its checks run. */
  readonly newest: ReleaseHead | null;
}

export function baselineProblems({ head, tagged, copy, manifest, newest }: BaselineFacts): string[] {
  const problems: string[] = [];
  if (tagged === null) problems.push(`no release ${head.release} holds a manifest`);
  else if (tagged !== head.sha256) problems.push(`release ${head.release}'s manifest is ${tagged}, not the head's ${head.sha256}`);
  if (copy !== head.sha256) problems.push(`the baseline copy is ${copy}, not the head's ${head.sha256}`);
  if (newest !== null && manifest !== newest.sha256 && head.sha256 !== newest.sha256) {
    problems.push(`the manifest changes and the baseline is release ${head.release}'s, not ${newest.release}'s: run \`pnpm run advance:release-baseline\`, then \`pnpm run build:membership\``);
  }
  return problems;
}
