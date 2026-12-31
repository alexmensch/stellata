// The inherited spine as the seeding may read it: which line carried an identifier, never which identifiers shared one. See README.md#what-is-still-read-from-the-spine.

import { textCell } from '../../../util/tsv/table-pure';
import { spineIds, type SpineRow } from '../../spine/inherited-spine-pure';

export interface SpineRoster {
  readonly lines: number;
  lineOfTyc: (tyc: string) => number | null;
  lineOfHip: (hip: number) => number | null;
  /** Each GJ a line carried, with its line. */
  readonly gls: readonly (readonly [string, number])[];
  /** The line carrying no identifier, the Sun's. */
  readonly sun: number;
  /** The label merge's Flamsteed backstop. */
  flamOf: (line: number) => number | null;
}

export function spineRoster(spine: readonly SpineRow[]): SpineRoster {
  const byTyc = new Map<string, number>();
  const byHip = new Map<number, number>();
  const gls: [string, number][] = [];
  const bare: number[] = [];
  const hold = <K>(by: Map<K, number>, key: K, line: number): void => {
    if (by.has(key)) throw new Error(`spine roster: ${key} is on two lines, ${by.get(key)} and ${line}`);
    by.set(key, line);
  };
  spine.forEach((row, line) => {
    const { hip, hd } = spineIds(row);
    if (row.tyc !== '') hold(byTyc, row.tyc, line);
    if (hip !== null) hold(byHip, hip, line);
    const gl = textCell(row.gl);
    if (gl !== null) gls.push([gl, line]);
    if (row.tyc === '' && hip === null && hd === null && gl === null) bare.push(line);
  });
  if (bare.length !== 1) throw new Error(`spine roster: ${bare.length} lines carry no identifier, not the Sun's one`);
  return {
    lines: spine.length, gls, sun: bare[0],
    lineOfTyc: (tyc) => byTyc.get(tyc) ?? null,
    lineOfHip: (hip) => byHip.get(hip) ?? null,
    flamOf: (line) => { const flam = textCell(spine[line].flam); return flam === null ? null : Number(flam); },
  };
}
