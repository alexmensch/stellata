// What GCVS and the literature say of one star's light, for the V, colour and distance cascades. See README.md#what-a-matched-star-takes.

import type { CitedValue } from '../../cascade-result';
import type { DustDimmed, PublishedValues } from './dust-dimmed-source';
import type { VRange } from './gcvs-parse';

export type GcvsLight =
  | ({ readonly kind: 'dust-dimmed' } & DustDimmed)
  /** A nova or dwarf nova, drawn steady; no cascade reads it. */
  | { readonly kind: 'erupts' }
  /** A star the viewer pulses, with the V range it swings over. */
  | { readonly kind: 'pulsating'; readonly vRange: CitedValue<VRange> };

/** Whether the star is drawn steady, so that no other catalogue's period may set it pulsing. */
export const heldSteady = (light: GcvsLight | null): boolean => light !== null && light.kind !== 'pulsating';

/** The star's published values; none for a star no paper is read for. */
export const publishedOf = (light: GcvsLight | null): PublishedValues => (light?.kind === 'dust-dimmed' ? light.published : {});

/** The light of each of the manifest's records GCVS speaks of, by what a component is bound to. */
export interface GcvsLights {
  readonly bySource: ReadonlyMap<string, GcvsLight>;
  /** Only the records binding no Gaia source. */
  readonly bySourcelessHip: ReadonlyMap<number, GcvsLight>;
}

/** The light of the star a component's own identifiers name; null where GCVS says nothing of it. */
export function gcvsLightAt({ bySource, bySourcelessHip }: GcvsLights, gaiaSourceId: string | null, hip: number | null): GcvsLight | null {
  return (gaiaSourceId === null ? null : bySource.get(gaiaSourceId)) ?? (hip === null ? null : bySourcelessHip.get(hip)) ?? null;
}

export function dustDimmedSources({ bySource }: GcvsLights): Set<string> {
  return new Set([...bySource].flatMap(([sourceId, { kind }]) => (kind === 'dust-dimmed' ? [sourceId] : [])));
}
