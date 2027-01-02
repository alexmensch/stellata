// Test-only Henry Draper table text. See README.md.

import { HENRY_DRAPER_COLUMNS } from './henry-draper-source';

/** Rows are tab-joined cells in `HENRY_DRAPER_COLUMNS` order. */
export function henryDraperTsv(...rows: readonly string[]): string {
  return [HENRY_DRAPER_COLUMNS.join('\t'), ...rows].join('\n');
}
