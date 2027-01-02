// The built catalogue's numeric record columns, each decoded whole, and the projection a bake reading them records. See README.md.

import { resolve } from 'node:path';

import { CATALOG_COLUMNS_PROJECTED } from '../../../src/catalog-format/record/catalog-columns-files';
import {
  decodeRecordColumn, readCatalogHeader, wholeRecordSpan, CATALOG_MANIFEST_FILENAME, RECORD_FIELD_KINDS,
  type NumericRecordField,
} from '../../../src/catalog-format/record/catalog-pure';
import type { Projection } from '../../util/emit-artifacts';
import { publicFile, publicRepoPath, REPO_ROOT } from '../../util/paths';
import { hashBytes } from '../../util/stamp-hash';
import { readCatalogBuffer } from './catalog-buffer';

const COLUMN_ARRAYS = { f32: Float32Array, u8: Uint8Array, u16: Uint16Array, u32: Uint32Array } as const;

type ColumnArray<F extends NumericRecordField> = InstanceType<(typeof COLUMN_ARRAYS)[(typeof RECORD_FIELD_KINDS)[F]]>;

export type CatalogColumns<F extends NumericRecordField> = { readonly count: number } & { readonly [K in F]: ColumnArray<K> };

export async function readCatalogColumns<F extends NumericRecordField>(
  fields: readonly F[],
  manifestPath: string = publicFile(CATALOG_MANIFEST_FILENAME),
): Promise<CatalogColumns<F>> {
  const buffer = await readCatalogBuffer(manifestPath);
  const header = readCatalogHeader(buffer);
  const view = new DataView(buffer);
  const span = wholeRecordSpan(header);
  const columns = Object.fromEntries(fields.map((field) => {
    const out = new COLUMN_ARRAYS[RECORD_FIELD_KINDS[field]](header.count);
    decodeRecordColumn(view, span, field, out);
    return [field, out];
  }));
  return { ...columns, count: header.count } as CatalogColumns<F>;
}

export async function catalogColumnsProjection(fields: readonly NumericRecordField[], root: string = REPO_ROOT): Promise<Required<Projection>> {
  const manifest = publicRepoPath(CATALOG_COLUMNS_PROJECTED);
  const columns = await readCatalogColumns(fields, resolve(root, manifest));
  const request = fields.map((field) => {
    const column: ColumnArray<NumericRecordField> = columns[field];
    return `${field} ${hashBytes(new Uint8Array(column.buffer, column.byteOffset, column.byteLength))}`;
  });
  return { request, requestFrom: [manifest] };
}
