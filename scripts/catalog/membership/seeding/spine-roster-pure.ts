// The inherited spine as the seeding may read it: which line carried an identifier, never which identifiers shared one. See README.md#what-is-still-read-from-the-spine.

import { spineIds, type SpineRow } from '../../spine/inherited-spine-pure';

export interface SpineRoster {
  /** The lines carrying a TYC or a HIP. */
  readonly lines: ReadonlySet<number>;
  lineOfTyc: (tyc: string) => number | null;
  lineOfHip: (hip: number) => number | null;
}

export function spineRoster(spine: readonly SpineRow[]): SpineRoster {
  const byTyc = new Map<string, number>();
  const byHip = new Map<number, number>();
  const hold = <K>(by: Map<K, number>, key: K, line: number): void => {
    if (by.has(key)) throw new Error(`spine roster: ${key} is on two lines, ${by.get(key)} and ${line}`);
    by.set(key, line);
  };
  spine.forEach((row, line) => {
    const { hip } = spineIds(row);
    if (row.tyc !== '') hold(byTyc, row.tyc, line);
    if (hip !== null) hold(byHip, hip, line);
  });
  return {
    lines: new Set([...byTyc.values(), ...byHip.values()]),
    lineOfTyc: (tyc) => byTyc.get(tyc) ?? null,
    lineOfHip: (hip) => byHip.get(hip) ?? null,
  };
}
