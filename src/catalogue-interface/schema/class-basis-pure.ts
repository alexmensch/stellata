// What a star's class tables were read at. See README.md#star.

import type { PublishedRow } from './published-tables';

type Light = Extract<PublishedRow<'star'>['light'], { tag: 'measured' }>;
type SpectralClass = Light['spectral_class'];
type Route = { readonly tag: (NonNullable<Light['temperature']>['teff_route'] | Light['radius_route'])['tag'] };

/** `default`: the source stated no subclass or index. `unread`: the route reads no class table.
 *  `unknown`: a class or route this reader does not know. */
export type ClassBasis = 'stated' | 'default' | 'unknown-class' | 'unread' | 'unknown';

/** `route` is either of the star's two: the temperature's or the radius's. */
export function classBasis(spectral: SpectralClass, route: Route): ClassBasis {
  switch (route.tag) {
    case 'apsis-gspphot':
    case 'apsis-gspspec':
    case 'published':
    case 'published-teff':
    case 'white-dwarf':
    case 'non-finite-luminosity':
      return 'unread';
    case 'unknown':
      return 'unknown';
    case 'class-table':
    case 'white-dwarf-sion':
    case 'wolf-rayet-ramp':
    case 'apsis-teff':
    case 'class-teff':
      break;
  }
  if (spectral === null) return 'unknown-class';
  switch (spectral.tag) {
    case 'mk':
    case 'carbon':
    case 'wolf-rayet':
      return spectral.spectral_subclass === null ? 'default' : 'stated';
    case 'white-dwarf':
      return spectral.wd_temperature_index === null ? 'default' : 'stated';
    case 'unknown':
      return 'unknown';
  }
}
