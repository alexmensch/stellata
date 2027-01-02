// Test support for the strict readers of a file with a `fault` column.

/** A fixture row with `ours` put before its last cell, where those files carry `fault`. */
export const withOurs = (row: string): string => row.replace(/\t([^\t]*)$/, '\tours\t$1');
