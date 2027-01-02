// What the GJ-before-TYC order decides, measured over the committed tables. See README.md#the-ladder-is-ordered-by-what-an-identifier-names.

import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

import { figurePins } from '../../doc-figures/figure-pins';
import { artifactRows, isReadable } from '../../util/sources/source';
import { MEMBERSHIP_MANIFEST } from '../membership/membership-manifest-tsv';
import { normaliseGjKey } from '../simbad/simbad-namespace-ladder-pure';
import { SIMBAD_SPTYPE } from './simbad-sptype-source';

const figures = figurePins(fileURLToPath(new URL('./ladder-order-expected.json', import.meta.url)));

describe.skipIf(!isReadable(MEMBERSHIP_MANIFEST) || !isReadable(SIMBAD_SPTYPE))('records SIMBAD types under both their GJ and their TYC', () => {
  afterAll(() => figures.write());

  it('counts them, and those the two types differ on', () => {
    const { byGj, byTyc } = SIMBAD_SPTYPE.read().spectral;
    let both = 0;
    let differ = 0;
    for (const { gl, tyc } of artifactRows(MEMBERSHIP_MANIFEST)) {
      const gj = byGj.get(normaliseGjKey(gl) ?? '')?.spType;
      const entry = byTyc.get(tyc ?? '')?.spType;
      if (!gj || !entry) continue;
      both++;
      if (gj !== entry) differ++;
    }
    figures.pin('both', both);
    figures.pin('differ', differ);
    expect(figures.unpinned()).toEqual([]);
  });
});
