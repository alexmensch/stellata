// ORB6's periods as printed, by the object an erratum names its orbit by. See README.md#the-check-against-the-catalogue.

import type { Orb6Entry } from '../../wds/wds-pure';
import type { Reading } from './erratum-pure';

/** `22347-0336 GAA 24 Aa,Ab GaA2023`: the pair, and the work the orbit is from. */
const orb6Object = ({ wdsId, discoverer, components, ref }: Orb6Entry): string => (
  [wdsId, discoverer, components, ref].filter((part) => part !== '').join(' ').replace(/\s+/g, ' '));

/** Two orbits under one object are one reading of both periods. */
export function orb6Periods(entries: readonly Orb6Entry[]): (object: string) => Reading {
  const byObject = new Map<string, Reading>();
  for (const entry of entries) {
    const object = orb6Object(entry);
    byObject.set(object, [...(byObject.get(object) ?? []), ...(entry.pPrinted === null ? [] : [entry.pPrinted])]);
  }
  return (object) => byObject.get(object) ?? [];
}
