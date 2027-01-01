// A Flamsteed designation's one text form, `37 Psc`, and its readers.

import type { Flamsteed } from '../../../src/catalog-format/record/catalog-pure';
import { flamsteedDesignation } from '../../../src/catalog-format/naming/star-naming-pure';
import { CON_INDEX, CONSTELLATIONS } from '../parse/constellations/constellations';

export const flamsteedText = (f: Flamsteed): string => flamsteedDesignation(f.number, CONSTELLATIONS[f.conIndex].code);

export function conIndexOf(con: string, of: string): number {
  const conIndex = CON_INDEX.get(con.toLowerCase());
  if (conIndex === undefined) throw new Error(`Flamsteed designation ${JSON.stringify(of)} names no IAU-88 constellation`);
  return conIndex;
}

/** The inverse of `flamsteedText`, or null for a string of another form. */
export function parseFlamsteed(text: string): Flamsteed | null {
  const m = /^(\d+) ([A-Z][A-Za-z]{2})$/.exec(text);
  return m === null ? null : { number: Number(m[1]), conIndex: conIndexOf(m[2], text) };
}

/** A SIMBAD `* NN Con` ident, or null for any other ident. */
export const numberedIdent = (ident: string): Flamsteed | null => (ident.startsWith('* ') ? parseFlamsteed(ident.slice(2)) : null);
