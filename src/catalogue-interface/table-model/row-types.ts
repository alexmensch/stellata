// The row type a table declaration derives, as read and as written. See README.md.

import type { Fields, Group, OneOf, ScalarColumn, Table, TagColumn, Union, UNKNOWN_TAG } from './declare-pure';

/** A value or variant added after this reader was built. */
export interface UnknownTag { readonly tag: typeof UNKNOWN_TAG; readonly raw: string }

type Mode = 'read' | 'write';
type OrUnknown<M extends Mode> = M extends 'read' ? UnknownTag : never;
type OrNull<N extends boolean> = N extends true ? null : never;

type CaseValue<Cs, M extends Mode> = {
  [K in keyof Cs & string]: { readonly tag: K } & FieldsValue<Cs[K], M>;
}[keyof Cs & string];

type OneOfValue<Fs, M extends Mode> = {
  [K in keyof Fs & string]: { readonly tag: K } & FieldsValue<Pick<Fs, K>, M>;
}[keyof Fs & string];

type FieldValue<F, M extends Mode> =
  F extends ScalarColumn<infer S, infer N> ? (S extends 'integer' | 'real' ? number : string) | OrNull<N>
  : F extends TagColumn<infer V, infer N> ? { readonly tag: V } | OrUnknown<M> | OrNull<N>
  : F extends Group<infer Fs> ? FieldsValue<Fs, M> | null
  : F extends Union<infer Cs, infer N> ? CaseValue<Cs, M> | OrUnknown<M> | OrNull<N>
  : F extends OneOf<infer Fs, infer N> ? OneOfValue<Fs, M> | OrNull<N>
  : never;

export type FieldsValue<Fs, M extends Mode> = { readonly [K in keyof Fs]: FieldValue<Fs[K], M> };

type FieldsOf<T> = T extends Table<infer Fs extends Fields> ? Fs : never;

type MatchValue<F> =
  F extends ScalarColumn<infer S> ? (S extends 'integer' | 'real' ? number : string)
  : F extends TagColumn<infer V> ? V
  : F extends Union<infer Cs> ? keyof Cs & string
  : never;

/** Values to look rows up by, on the columns directly in the table's fields. */
export type Match<T> = {
  readonly [K in keyof FieldsOf<T> as MatchValue<FieldsOf<T>[K]> extends never ? never : K]?: MatchValue<FieldsOf<T>[K]>;
};

export type Row<T> = FieldsValue<FieldsOf<T>, 'read'>;
/** What a writer supplies: the declared values only. */
export type NewRow<T> = FieldsValue<FieldsOf<T>, 'write'>;
