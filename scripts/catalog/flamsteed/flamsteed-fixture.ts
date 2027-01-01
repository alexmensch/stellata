// IAU-list Flamsteed rows for unit tests.

import type { DesignationRow } from '../naming/wgsn-tables-pure';

export const flamsteedRow = (num: number, dc: string, star: Partial<Pick<DesignationRow, 'hd' | 'hip'>>): DesignationRow => ({
  kind: 'flamsteed', letter: null, sup: null, num, dc, half: null, component: null, hip: null, hr: null, hd: null, source: 'nec', ...star,
});
