// Whether the value a curated row says the HD catalogue prints for a number is the one the committed catalogue holds. See README.md.

import type { HdCatalogueRow } from '../../henry-draper/henry-draper-source';
import type { PrintedFitAuthority } from './printed-fit-pure';

/** What the catalogue prints where it is not `printed`; null where it is. */
export function hdCatalogueMismatch(
  { hd, authority, printed }: { readonly hd: number; readonly authority: PrintedFitAuthority; readonly printed: string },
  catalogue: ReadonlyMap<number, HdCatalogueRow>,
): string | null {
  const row = catalogue.get(hd);
  if (row === undefined) return `HD ${hd} is not in the catalogue`;
  if (authority === 'hd_spectral_type') return row.spectralType === printed ? null : `HD ${hd} prints type ${row.spectralType}, not ${printed}`;
  const v = row.photovisual;
  if (v?.kind !== 'magnitude') return `HD ${hd} prints no magnitude (${v?.kind ?? 'blank'}), not ${printed}`;
  return v.mag === Number(printed) ? null : `HD ${hd} prints V ${v.mag}, not ${printed}`;
}
