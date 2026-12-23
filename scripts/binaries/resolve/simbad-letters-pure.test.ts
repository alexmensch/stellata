import { describe, expect, it } from 'vitest';

import { componentKey } from '../component-tokens-pure';
import { wdsPair } from '../../wds/wds-fixture';
import { astrometryMap, biAstro, binderOver, indices, xid } from './resolve-fixture';
import { reletterSimbad } from './simbad-letters-pure';

const WDS = '12000+0000';
const key = (c: string) => componentKey(WDS, c);
const pair = wdsPair({ wdsId: WDS, components: 'AB', rhoLast: 5, thetaLast: 90, precise: { raDeg: 180, decDeg: 0 } });
const { assignment } = binderOver([pair], indices({
  srcToAstrometry: astrometryMap([biAstro('1', 0, 0), biAstro('2', 5, 0)]), hipToGaia: new Map([[7, '1']]),
}));

describe('reletterSimbad', () => {
  it('moves an object, its spectrum with it, to the letter its star is', () => {
    const { xids, spectra } = reletterSimbad(
      new Map([[key('A'), xid(WDS, 'A', '2')], [key('B'), xid(WDS, 'B', '1')]]), new Map([[key('A'), 'M5V'], [key('B'), 'G2V']]), assignment,
    );
    expect([...xids].map(([k, x]) => [k, x.component, x.gaiaSourceId])).toEqual([[key('B'), 'B', '2'], [key('A'), 'A', '1']]);
    expect(spectra).toEqual(new Map([[key('B'), 'M5V'], [key('A'), 'G2V']]));
  });

  it('drops a HIP of another star from an object keeping its source', () => {
    const { xids } = reletterSimbad(new Map([[key('B'), xid(WDS, 'B', '2', 7)]]), new Map(), assignment);
    expect(xids.get(key('B'))).toMatchObject({ gaiaSourceId: '2', hip: null });
    const bare = reletterSimbad(new Map([[key('C'), xid(WDS, 'C', null, 7)]]), new Map([[key('C'), 'T8.5']]), assignment);
    expect([bare.xids.get(key('C'))?.hip, bare.spectra.get(key('C'))]).toEqual([null, 'T8.5']);
  });

  it('keeps the object SIMBAD itself letters where two reach one letter', () => {
    const { xids, spectra, displaced } = reletterSimbad(
      new Map([[key('C'), xid(WDS, 'C', '1')], [key('A'), xid(WDS, 'A', '1')]]), new Map([[key('C'), 'M5V'], [key('A'), 'G2V']]), assignment,
    );
    expect([...xids.keys()]).toEqual([key('A')]);
    expect(spectra).toEqual(new Map([[key('A'), 'G2V']]));
    expect(displaced.map((x) => x.component)).toEqual(['C']);
  });
});
