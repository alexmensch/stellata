// The named columns of a FITS table too large to hold, row by row off its byte stream. See README.md#a-file-read-as-a-stream.

import { readTableLayout } from './fits-pure';

function joined(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}

/** Each row's cells in `columns` order, floats as stored; throws on a file cut short, one with no table, or a column it lacks. */
export async function* streamFitsRows(chunks: AsyncIterable<Uint8Array>, columns: readonly string[]): AsyncGenerator<(string | null)[]> {
  let held: Uint8Array = new Uint8Array(0);
  let table: { readonly cells: readonly ((view: DataView, row: number) => string | null)[]; readonly rowBytes: number; readonly rowCount: number } | null = null;
  let cut = 'an empty file';
  let read = 0;
  for await (const chunk of chunks) {
    if (table !== null && read === table.rowCount) continue;
    held = held.length === 0 ? chunk : joined(held, chunk);
    if (table === null) {
      const layout = readTableLayout(held, new Set(columns));
      if (layout.kind !== 'layout') {
        cut = layout.kind === 'incomplete' ? layout.reason : 'no table';
        continue;
      }
      const { fields, rowBytes, rowCount, rowsAt } = layout;
      const cells = columns.map((name) => {
        const i = fields.findIndex((f) => f.name === name);
        if (i < 0) throw new Error(`FITS table: no column ${name}`);
        const at = fields.slice(0, i).reduce((sum, f) => sum + f.width, 0);
        return (view: DataView, row: number) => fields[i].read(view, row + at);
      });
      table = { cells, rowBytes, rowCount };
      held = held.subarray(rowsAt);
    }
    const { cells, rowBytes, rowCount } = table;
    const view = new DataView(held.buffer, held.byteOffset, held.byteLength);
    let at = 0;
    for (; read < rowCount && at + rowBytes <= held.length; at += rowBytes, read++) yield cells.map((cell) => cell(view, at));
    held = held.subarray(at);
  }
  if (table === null) throw new Error(`FITS stream: ${cut}`);
  if (read < table.rowCount) throw new Error(`FITS stream: ended after ${read} of ${table.rowCount} rows`);
}
