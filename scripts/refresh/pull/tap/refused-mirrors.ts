// Whether a refused mirror's copy has caught up with the committed data, asked when a pull has no other mirror left. See README.md#the-tap-backend.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { REPO_ROOT } from '../../../util/paths';
import { readTable } from '../../../util/tsv/table-pure';
import { errorText } from '../retry/retry-pure';
import { PROBE_TIMEOUT_MS, isRefused, tapClient, type Refused, type TapArchive, type TapClientDeps, type TapMirror } from './tap-pure';

/** The highest object number any of the committed tables holds. */
export function highestCommitted({ files, column }: Refused['committed']): number {
  let highest = -Infinity;
  for (const file of files) {
    const spec = { file, columns: [column], hint: 'Re-pull the table.' };
    for (const row of readTable(spec, readFileSync(resolve(REPO_ROOT, file), 'utf8'))) highest = Math.max(highest, row.int(column) ?? -Infinity);
  }
  if (highest === -Infinity) throw new Error(`no ${column} in ${files.join(', ')}`);
  return highest;
}

/** Asked once, on the short timeout: the pull has already failed, and its error waits on this. */
async function verdict(archive: TapArchive, mirror: TapMirror, { newest, committed }: Refused, deps: TapClientDeps): Promise<string> {
  const client = tapClient({ ...archive, mirrors: [{ ...mirror, retryDelaysMs: [] }] }, {
    ...deps, report: () => {}, transport: (url, form) => deps.transport(url, form, PROBE_TIMEOUT_MS),
  });
  const { result } = await client.query({ adql: newest }, 1);
  const [id, date] = result.rows[0] ?? [];
  if (!/^\d+$/.test(id ?? '')) return `answered "${id ?? ''}" for its highest object number; still refused`;
  const copy = `highest object ${id}, newest record ${date ?? 'undated'}`;
  const bar = highestCommitted(committed);
  return Number(id) < bar
    ? `${copy}; the committed tables hold object ${bar}, so it is older and still refused`
    : `${copy}; it has reached the committed tables' highest object, ${bar}: worth checking (scripts/refresh/pull/tap/README.md)`;
}

/** Logs one line per refused mirror of `archive`; a mirror that does not answer is a line too, never an error. */
export async function reportRefusedMirrors(archive: TapArchive, deps: TapClientDeps): Promise<void> {
  for (const mirror of archive.mirrors.filter(isRefused)) {
    const line = await verdict(archive, mirror, mirror.standing, deps).catch((err: unknown) => `did not say how new its copy is: ${errorText(err)}`);
    deps.log(`  ${mirror.name}: ${line}`);
  }
}
