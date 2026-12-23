import { describe, expect, it } from 'vitest';
import { OWN } from '../../binaries/multiples-record-pure';
import { multiplesRow } from './multiples-fixture';
import { closestCompanionBySource, companionOwnGaiaSources } from './multiples-row';

describe('companionOwnGaiaSources', () => {
  it('takes a secondary\'s own source, never a primary\'s nor a blend it shares with its primary', () => {
    const rows = [
      multiplesRow({ systemId: 'X-AB', comp: 'A', orbitRole: 'primary', gaiaSourceId: '1' }),
      multiplesRow({ systemId: 'X-AB', comp: 'B', orbitRole: 'secondary', gaiaSourceId: '2' }),
      multiplesRow({ systemId: 'Y-AB', comp: 'A', orbitRole: 'primary', gaiaSourceId: '3' }),
      multiplesRow({ systemId: 'Y-AB', comp: 'B', orbitRole: 'secondary', gaiaSourceId: '3' }),
      multiplesRow({ systemId: 'Z-AB', comp: 'B', orbitRole: 'secondary', gaiaSourceId: null }),
      multiplesRow({ systemId: 'S', comp: 'A', orbitRole: 'standalone', gaiaSourceId: '4' }),
    ];
    expect([...companionOwnGaiaSources(rows)]).toEqual(['2']);
  });

  it('takes no compound secondary\'s source, which promotion never mints (23175+1652 BC)', () => {
    const rows = [
      multiplesRow({ systemId: 'X-A,BC', comp: 'A', orbitRole: 'primary', gaiaSourceId: '1' }),
      multiplesRow({ systemId: 'X-A,BC', comp: 'BC', orbitRole: 'secondary', gaiaSourceId: '2' }),
    ];
    expect([...companionOwnGaiaSources(rows)]).toEqual([]);
  });
});

describe('closestCompanionBySource', () => {
  it('keeps each source\'s smallest measured separation, a zero included, and nothing for an unmeasured one', () => {
    const row = (gaiaSourceId: string, sepArcsec: number | null) =>
      multiplesRow({ gaiaSourceId, gaiaOrigin: OWN, resolveVia: 'simbad_xid', sepArcsec });
    expect(closestCompanionBySource([row('1', 19.6), row('1', 0.4), row('2', 0), row('3', null)]))
      .toEqual(new Map([['1', 0.4], ['2', 0]]));
  });
});
