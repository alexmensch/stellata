// A table declaration as SQLite DDL. See README.md.

import { type Fields, flatColumns, type FlatColumn, type Index, type OneOf, requiredColumns, type Table, type Tables, type Union } from './declare-pure';

const SQL_TYPE = { integer: 'INTEGER', real: 'REAL', text: 'TEXT', date: 'TEXT' } as const;
const DATE_GLOB = '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]';

export const quoteName = (name: string): string => `"${name}"`;
export const quoteNames = (names: readonly string[]): string => names.map(quoteName).join(', ');
const quoteText = (value: string): string => `'${value.replaceAll("'", "''")}'`;
const isIn = (column: string, values: readonly string[]): string =>
  `${quoteName(column)} IN (${values.map(quoteText).join(', ')})`;

const and = (terms: readonly string[]): string => (terms.length === 0 ? '1' : terms.join(' AND '));
const absent = (columns: readonly string[]): string => and(columns.map((c) => `${quoteName(c)} IS NULL`));
const namesIn = (fields: Fields): string[] => flatColumns(fields).map((c) => c.name);

/** Each group whole or absent, each union's columns those of its case. Every
 *  test is `IS`, since a CHECK passes on NULL. */
function groupTerms(fields: Fields): string[] {
  return Object.entries(fields).flatMap(([name, field]) => {
    if (field.field === 'group') return [`(${absent(namesIn(field.fields))} OR ${wellFormed(field.fields)})`];
    if (field.field === 'one-of') return [oneOfTerm(field)];
    return field.field === 'union' ? [unionTerm(name, field)] : [];
  });
}

const wellFormed = (fields: Fields): string =>
  and([...requiredColumns(fields).map((c) => `${quoteName(c)} IS NOT NULL`), ...groupTerms(fields)]);

function unionTerm(name: string, union: Union): string {
  const all = namesIn({ [name]: union });
  const cases = Object.entries(union.cases).map(([tag, fields]) => {
    const own = new Set([name, ...namesIn(fields)]);
    return and([
      `${quoteName(name)} IS ${quoteText(tag)}`,
      ...requiredColumns(fields).map((c) => `${quoteName(c)} IS NOT NULL`),
      ...all.filter((c) => !own.has(c)).map((c) => `${quoteName(c)} IS NULL`),
      ...groupTerms(fields),
    ]);
  });
  return `(${[...(union.nullable ? [absent(all)] : []), ...cases].join(' OR ')})`;
}

function oneOfTerm({ fields, nullable }: OneOf): string {
  const all = namesIn(fields);
  const each = all.map((set) => and(all.map((c) => `${quoteName(c)} IS ${c === set ? 'NOT ' : ''}NULL`)));
  return `(${[...(nullable ? [absent(all)] : []), ...each].join(' OR ')})`;
}

function columnDdl(column: FlatColumn, required: ReadonlySet<string>, integerKey: string | null): string {
  const { name, type, values, references } = column;
  return [
    quoteName(name), SQL_TYPE[type],
    ...(name === integerKey ? ['PRIMARY KEY'] : []),
    ...(required.has(name) ? ['NOT NULL'] : []),
    ...(values === null ? [] : [`CHECK (${isIn(name, values)})`]),
    ...(type === 'date' ? [`CHECK (${quoteName(name)} GLOB '${DATE_GLOB}')`] : []),
    ...(references === null ? [] : [`REFERENCES ${quoteName(references)} DEFERRABLE INITIALLY DEFERRED`]),
  ].join(' ');
}

function indexDdl(table: string, { on, uniqueWhere }: Index): string {
  const name = quoteName([table, ...on].join('_by_'));
  const over = `INDEX ${name} ON ${quoteName(table)} (${quoteNames(on)})`;
  return uniqueWhere === undefined
    ? `CREATE ${over}`
    : `CREATE UNIQUE ${over} WHERE ${isIn(uniqueWhere.column, uniqueWhere.values)}`;
}

/** The table, then its indexes, one statement each. A single integer key is the rowid; any other clusters the table. */
export function tableDdl(table: Table): string[] {
  const columns = flatColumns(table.fields);
  const [key, ...restOfKey] = table.primaryKey;
  const integerKey = restOfKey.length === 0 && columns.find((c) => c.name === key)?.type === 'integer' ? key : null;
  const parts = [
    ...columns.map((c) => columnDdl(c, new Set(requiredColumns(table.fields)), integerKey)),
    ...(integerKey === null ? [`PRIMARY KEY (${quoteNames(table.primaryKey)})`] : []),
    ...groupTerms(table.fields).map((term) => `CHECK ${term}`),
  ];
  return [
    `CREATE TABLE ${quoteName(table.name)} (\n  ${parts.join(',\n  ')}\n) STRICT${integerKey === null ? ', WITHOUT ROWID' : ''}`,
    ...table.indexes.map((index) => indexDdl(table.name, index)),
  ];
}

export const tablesDdl = (tables: Tables): string[] => Object.values(tables).flatMap(tableDdl);
