// Asks an incremental pull's phases of its last run's rows first, and the archive only for the rest. See README.md#asking-only-for-new-ids.

import { readFileSync } from 'node:fs';

import type { Reuse } from '../../util/answered-by';
import { cellReader, type Row } from './columns-pure';
import { askedText, readHeld, withoutEmpty, type HeldRows } from './held-pure';
import type { Ask, IncrementalPull, RequestPhase } from './pull';
import type { TapClientDeps } from './tap/tap-pure';

export interface IncrementalAsk {
  readonly ask: Ask;
  /** The `asked` output, once the pull has run. */
  askedText(): string;
}

function rowsOnDisk<K extends string>({ incremental: { table, idColumn, selection }, outputs: { files }, tables }: IncrementalPull<K>, { reaskEmpty }: Reuse): HeldRows {
  const held = readHeld({
    table: { file: files[table], columns: tables[table].columns, text: readFileSync(files[table], 'utf8') },
    asked: { file: files.asked, text: readFileSync(files.asked, 'utf8') },
    idColumn,
    hasSelection: selection !== undefined,
  });
  return reaskEmpty ? withoutEmpty(held) : held;
}

/** Reports the services behind the rows it keeps; keeps none where `reuse` is null. */
export function incrementalAsk<K extends string>(
  pull: IncrementalPull<K>, reuse: Reuse | null, askArchive: Ask, { report, log }: Pick<TapClientDeps, 'report' | 'log'>,
): IncrementalAsk {
  const { table, request, idColumn, selection } = pull.incremental;
  const held = reuse && rowsOnDisk(pull, reuse);
  for (const service of reuse?.services ?? []) report(service);
  const answered = new Map<string, Row[]>();

  const askNew = async (phase: RequestPhase, requested: readonly string[]): Promise<Row[]> => {
    const ids = [...new Set(requested)];
    const unasked = ids.filter((id) => !held?.answered.has(id));
    if (held) log(`  ${table}: ${ids.length - unasked.length} ids held from the last run, asking for ${unasked.length}`);
    const cellOf = cellReader(phase.columns, table);
    for (const id of ids) answered.set(id, [...held?.answered.get(id) ?? []]);
    for (const row of await askArchive(phase, unasked)) {
      const id = cellOf(row)(idColumn) ?? '';
      const rows = answered.get(id);
      if (rows === undefined) throw new Error(`${table}: the archive answered ${idColumn}="${id}", which was not asked`);
      rows.push(row);
    }
    return ids.flatMap((id) => answered.get(id) ?? []);
  };

  return {
    async ask(phase, ids) {
      if (phase === request && ids !== undefined) return askNew(request, ids);
      if (phase !== selection || !held) return askArchive(phase, ids);
      log(`  ${table}: ${held.selected.length} rows no id asked for held from the last run`);
      return [...held.selected];
    },
    askedText: () => askedText(pull.outputs.files.asked, idColumn, answered, selection !== undefined),
  };
}
