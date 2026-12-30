// The vocabulary a store's tables are declared in. See README.md.

export type Scalar = 'integer' | 'real' | 'text' | 'date';

export interface ScalarColumn<S extends Scalar = Scalar, N extends boolean = boolean> {
  readonly field: 'column';
  readonly type: S;
  readonly nullable: N;
  /** The table whose single-column primary key this column holds. */
  readonly references: string | null;
}

export interface TagColumn<V extends string = string, N extends boolean = boolean> {
  readonly field: 'tag';
  readonly values: readonly V[];
  readonly nullable: N;
}

/** All its columns or none of them; its key names no column. */
export interface Group<Fs extends Fields = Fields> {
  readonly field: 'group';
  readonly fields: Fs;
}

/** Its key is the discriminator column; each case names the columns that exist beside it. */
export interface Union<Cs extends Cases = Cases, N extends boolean = boolean> {
  readonly field: 'union';
  readonly cases: Cs;
  readonly nullable: N;
}

/** Exactly one of its columns is set; its key names no column. */
export interface OneOf<Fs extends Fields = Fields, N extends boolean = boolean> {
  readonly field: 'one-of';
  readonly fields: Fs;
  readonly nullable: N;
}

export type Field = ScalarColumn | TagColumn | Group<any> | Union<any> | OneOf<any>;
export interface Fields { readonly [key: string]: Field }
export interface Cases { readonly [tag: string]: Fields }

const scalar = <S extends Scalar>(type: S): ScalarColumn<S, false> =>
  ({ field: 'column', type, nullable: false, references: null });

export const integer = scalar('integer');
export const real = scalar('real');
export const text = scalar('text');
/** `YYYY-MM-DD`. */
export const date = scalar('date');

export const reference = (table: string): ScalarColumn<'integer', false> => ({ ...integer, references: table });

export const tag = <const V extends string>(...values: readonly V[]): TagColumn<V, false> =>
  ({ field: 'tag', values, nullable: false });

export const group = <Fs extends Fields>(fields: Fs): Group<Fs> => ({ field: 'group', fields });

export const union = <Cs extends Cases>(cases: Cs): Union<Cs, false> => ({ field: 'union', cases, nullable: false });

export const oneOf = <Fs extends { readonly [key: string]: ScalarColumn<Scalar, false> | TagColumn<string, false> }>(
  fields: Fs,
): OneOf<Fs, false> => ({ field: 'one-of', fields, nullable: false });

export function nullable<S extends Scalar>(column: ScalarColumn<S, false>): ScalarColumn<S, true>;
export function nullable<V extends string>(column: TagColumn<V, false>): TagColumn<V, true>;
export function nullable<Cs extends Cases>(column: Union<Cs, false>): Union<Cs, true>;
export function nullable<Fs extends Fields>(column: OneOf<Fs, false>): OneOf<Fs, true>;
export function nullable(column: ScalarColumn | TagColumn | Union | OneOf): Field {
  return { ...column, nullable: true };
}

export interface Index {
  readonly on: readonly string[];
  /** Unique over the rows whose `column` holds one of `values`. */
  readonly uniqueWhere?: { readonly column: string; readonly values: readonly string[] };
}

export interface Table<Fs extends Fields = Fields> {
  readonly name: string;
  readonly fields: Fs;
  readonly primaryKey: readonly string[];
  readonly indexes: readonly Index[];
}

export interface Tables { readonly [name: string]: Table<any> }

/** One stored column, as the table definition and the codec lay it out. */
export interface FlatColumn {
  readonly name: string;
  readonly type: Scalar;
  /** A tag column's or a discriminator's values. */
  readonly values: readonly string[] | null;
  readonly references: string | null;
}

const COLUMN_NAME = /^[a-z][a-z0-9_]*$/;
export const UNKNOWN_TAG = 'unknown';
/** A decoded union's own properties, so no column may take either name. */
const RESERVED: ReadonlySet<string> = new Set(['tag', 'raw']);

function tagValues(at: string, values: readonly string[]): readonly string[] {
  if (values.length === 0 || new Set(values).size !== values.length) throw new Error(`${at}: values are empty or repeat`);
  if (values.includes(UNKNOWN_TAG)) throw new Error(`${at}: '${UNKNOWN_TAG}' is the reader's variant, never a declared value`);
  return values;
}

/** The columns that are set in every instance of `fields`, a union's discriminator among them. */
export const requiredColumns = (fields: Fields): string[] =>
  Object.entries(fields).filter(([, f]) => f.field !== 'group' && f.field !== 'one-of' && !f.nullable).map(([name]) => name);

/** Every column under `fields`, in declaration order. Two cases of one union may share a column of one type. */
export function flatColumns(fields: Fields): FlatColumn[] {
  const held = new Map<string, FlatColumn>();
  const add = (column: FlatColumn, siblings: ReadonlySet<string>): void => {
    const { name } = column;
    if (!COLUMN_NAME.test(name) || RESERVED.has(name)) throw new Error(`${name}: not a column name`);
    const was = held.get(name);
    if (was === undefined) held.set(name, column);
    else if (!siblings.has(name)) throw new Error(`${name}: declared twice`);
    else if (JSON.stringify(was) !== JSON.stringify(column)) throw new Error(`${name}: declared as two types`);
  };
  for (const [name, field] of Object.entries(fields)) {
    const none = new Set<string>();
    switch (field.field) {
      case 'column':
        add({ name, type: field.type, values: null, references: field.references }, none);
        break;
      case 'tag':
        add({ name, type: 'text', values: tagValues(name, field.values), references: null }, none);
        break;
      case 'group':
        if (requiredColumns(field.fields).length === 0) throw new Error(`${name}: a group with no required column reads the same absent or empty`);
        for (const column of flatColumns(field.fields)) add(column, none);
        break;
      case 'one-of':
        for (const column of flatColumns(field.fields)) add(column, none);
        break;
      case 'union': {
        add({ name, type: 'text', values: tagValues(name, Object.keys(field.cases)), references: null }, none);
        const siblings = new Set<string>();
        for (const fieldsOfCase of Object.values<Fields>(field.cases)) {
          const columns = flatColumns(fieldsOfCase);
          for (const column of columns) add(column, siblings);
          for (const column of columns) siblings.add(column.name);
        }
        break;
      }
    }
  }
  return [...held.values()];
}
