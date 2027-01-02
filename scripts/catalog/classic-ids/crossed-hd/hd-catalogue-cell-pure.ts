// Whether the value a curated row says the HD catalogue prints for a number is the one the committed catalogue holds. See README.md.

import type { HdCatalogueRow } from '../../henry-draper/henry-draper-source';
import type { PrintedFitAuthority } from './printed-fit-pure';

export type HdCellCheck =
  | { readonly kind: 'agrees' }
  /** The magnitude is the one printed, and the catalogue computed it from the photographic one and the type. */
  | { readonly kind: 'agrees_computed' }
  | { readonly kind: 'mismatch'; readonly why: string };

const mismatch = (why: string): HdCellCheck => ({ kind: 'mismatch', why });

export function checkHdCell(
  { hd, authority, printed }: { readonly hd: number; readonly authority: PrintedFitAuthority; readonly printed: string },
  catalogue: ReadonlyMap<number, HdCatalogueRow>,
): HdCellCheck {
  const row = catalogue.get(hd);
  if (row === undefined) return mismatch(`HD ${hd} is not in the catalogue`);
  if (authority === 'hd_spectral_type') return row.spectralType === printed ? { kind: 'agrees' } : mismatch(`HD ${hd} prints type ${row.spectralType}, not ${printed}`);
  const v = row.photovisual;
  if (v?.kind !== 'magnitude') return mismatch(`HD ${hd} prints no magnitude (${v?.kind ?? 'blank'}), not ${printed}`);
  if (v.mag !== Number(printed)) return mismatch(`HD ${hd} prints V ${v.mag}, not ${printed}`);
  if (v.combined && authority === 'hd_magnitude') return mismatch(`HD ${hd} prints V ${printed} for two entries combined, which is no one star's`);
  return { kind: v.basis === 'inferred' ? 'agrees_computed' : 'agrees' };
}
