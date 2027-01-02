// The published values of the stars their own dust dims, declared. See /data/dust-dimmed/README.md.

import type { CitedValue } from '../../cascade-result';
import { sourceRowRef } from '../../../util/sources/row-ref-pure';
import type { RowKeyed } from '../../../util/sources/row-ref-pure';
import { defineSource, type Declared } from '../../../util/sources/source';
import { readTable } from '../../../util/tsv/table-pure';

const QUANTITIES = ['teff_k', 'v_mag', 'dist_pc'] as const;
export type PublishedQuantity = (typeof QUANTITIES)[number];

/** A star's published values, by quantity; absent where no paper states one. */
export type PublishedValues = Partial<Readonly<Record<PublishedQuantity, CitedValue<number>>>>;

/** A star its own dust hides or dims (`isDustDimmed`, gcvs-parse.ts), with what GCVS and the literature say of its light. */
export interface DustDimmed {
  /** GCVS's V at maximum light. */
  readonly maxV: CitedValue<number> | null;
  readonly published: PublishedValues;
}

interface PublishedRow {
  readonly name: string;
  readonly quantity: PublishedQuantity;
}

export function parsePublishedValues(text: string, from: Declared & RowKeyed<PublishedRow>): Map<string, PublishedValues> {
  const out = new Map<string, Partial<Record<PublishedQuantity, CitedValue<number>>>>();
  for (const row of readTable({ ...from, columns: ['gcvs_name', 'quantity', 'value', 'source'], comments: true }, text)) {
    const name = row.requiredText('gcvs_name');
    const quantity = row.oneOf('quantity', QUANTITIES);
    const value = row.float('value');
    row.requiredText('source');
    if (value === null || value <= 0) throw new Error(`${from.file}: ${name} ${quantity} states no positive value. ${from.hint}`);
    const values = out.get(name) ?? {};
    if (values[quantity] !== undefined) throw new Error(`${from.file}: ${name} ${quantity} is stated twice. ${from.hint}`);
    values[quantity] = { value, ref: sourceRowRef(from, { name, quantity }) };
    out.set(name, values);
  }
  return out;
}

export const DUST_DIMMED_PUBLISHED = defineSource({
  file: 'data/dust-dimmed/published_values.tsv',
  hint: 'It is hand-curated: correct the row (data/dust-dimmed/README.md).',
  rowKey: { id: 'dust-dimmed', cardinality: 'one', text: ({ name, quantity }: PublishedRow) => `${name}/${quantity}` },
  parse: (input): Map<string, PublishedValues> => parsePublishedValues(input.text(), DUST_DIMMED_PUBLISHED),
});
