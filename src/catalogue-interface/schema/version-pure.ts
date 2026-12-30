// The interface's version, and which stores a reader of it opens. See README.md#versioning.

import versions from './schema-versions.json';

export interface Version { readonly major: number; readonly minor: number }

const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function parseVersion(text: string): Version | null {
  const match = VERSION.exec(text);
  return match && { major: Number(match[1]), minor: Number(match[2]) };
}

/** The newest entry of `schema-versions.json`, the append-only record of each version's schema hash. */
export const INTERFACE_VERSION: string = versions[versions.length - 1].version;

/** Under major 0 a minor promises nothing, so a reader opens its own alone. */
export function opens(reader: Version, store: Version): boolean {
  if (reader.major !== store.major) return false;
  return reader.major === 0 ? reader.minor === store.minor : reader.minor <= store.minor;
}
