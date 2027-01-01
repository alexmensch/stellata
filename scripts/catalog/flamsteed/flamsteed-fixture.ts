// Flamsteed inputs for unit tests: an IAU-list row, and his catalogue from counts and numbers by text.

import type { DesignationRow } from '../naming/wgsn-tables-pure';
import { conIndexOf, parseFlamsteed } from './flamsteed-text-pure';
import type { CataloguedNumber, FlamsteedCatalogue } from './wagman-pure';

export const flamsteedRow = (num: number, dc: string, star: Partial<Pick<DesignationRow, 'hd' | 'hip'>>): DesignationRow => ({
  kind: 'flamsteed', letter: null, sup: null, num, dc, half: null, component: null, hip: null, hr: null, hd: null, source: 'nec', ...star,
});

type NumberFixture = Partial<Pick<CataloguedNumber, 'object' | 'hds'>> & { readonly secondOf?: string };

export const catalogueFixture = (counts: Readonly<Record<string, number>>, numbers: Readonly<Record<string, NumberFixture>> = {}): FlamsteedCatalogue => ({
  counts: new Map(Object.entries(counts).map(([con, n]) => [conIndexOf(con, con), n])),
  numbers: Object.entries(numbers).map(([text, { object = 'star', hds = [], secondOf }]) => ({
    flamsteed: parseFlamsteed(text)!, object, hds, secondOf: secondOf === undefined ? null : parseFlamsteed(secondOf),
  })),
});
