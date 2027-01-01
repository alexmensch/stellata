// Whether a refused mirror's copy has caught up with the committed data, asked when a pull has no other mirror left. See README.md#the-tap-backend.

import { errorText } from './retry/retry-pure';
import { PROBE_TIMEOUT_MS, tapClient, type Refused, type TapArchive, type TapClientDeps, type TapMirror } from './tap-pure';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Asked once, on the short timeout: the pull has already failed, and its error waits on this. */
async function verdict(archive: TapArchive, mirror: TapMirror, { newestRecord, mustReach }: Refused, deps: TapClientDeps): Promise<string> {
  const client = tapClient({ ...archive, mirrors: [{ ...mirror, retryDelaysMs: [] }] }, {
    ...deps, report: () => {}, transport: (url, form) => deps.transport(url, form, PROBE_TIMEOUT_MS),
  });
  const { result } = await client.query({ adql: newestRecord }, 1);
  const newest = result.rows[0]?.[0] ?? '';
  if (!ISO_DATE.test(newest)) return `answered "${newest}" for its newest record's date; still refused`;
  return newest < mustReach
    ? `newest record ${newest}, older than the committed data's ${mustReach}; still refused`
    : `newest record ${newest} has reached the committed data's ${mustReach}; it may be verified now (scripts/refresh/pull/README.md, The TAP backend)`;
}

/** Logs one line per refused mirror of `archive`; a mirror that does not answer is a line too, never an error. */
export async function reportRefusedMirrors(archive: TapArchive, deps: TapClientDeps): Promise<void> {
  for (const mirror of archive.mirrors) {
    const { standing } = mirror;
    if (typeof standing === 'string') continue;
    const line = await verdict(archive, mirror, standing, deps).catch((err: unknown) => `did not say how new its copy is: ${errorText(err)}`);
    deps.log(`  ${mirror.name}: ${line}`);
  }
}
