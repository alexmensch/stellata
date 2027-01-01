// Tycho-2's stated colour error against the stars whose own light Gaia measured alone. See README.md#each-colours-error.

import { describe, expect, it } from 'vitest';

import { GAIA_TYC_XMATCH } from '../../parse/gaia-tyc-xmatch-source';
import { GAIA_ASTROMETRY } from '../../sources/gaia-astrometry-source';
import { TYCHO2 } from '../../tycho2-source';
import { calibratedPhotometry } from './gaia-photometry-pure';
import { gaiaColourError, separatedColour, separatedEntries } from './star-colour-pure';

const SIGMA_SHARES = [0.683, 0.954] as const;

describe('Tycho-2\'s colour error', () => {
  it('covers its miss at least as often as a normal error would, on every separated star with no excess light', async () => {
    const tycho2 = TYCHO2.read();
    const separated = separatedEntries(tycho2);
    const sourceOf = await GAIA_TYC_XMATCH.read(separated);
    const gaia = GAIA_ASTROMETRY.read();
    const misses = [...separated].flatMap((tyc) => {
      const row = gaia.get(sourceOf.get(tyc) ?? '');
      const star = calibratedPhotometry(row ?? null);
      if (star === null || gaiaColourError(star) > 0) return [];
      const entry = separatedColour(tycho2.get(tyc))!;
      return [Math.abs(entry.bpMinusRp - star.bpMinusRp) / Math.hypot(entry.bpMinusRpError, entry.gMag - star.gMag)];
    });
    expect(misses.length).toBeGreaterThan(100);
    SIGMA_SHARES.forEach((share, i) => expect(misses.filter((m) => m <= i + 1).length / misses.length).toBeGreaterThanOrEqual(share));
  }, 120_000);
});
