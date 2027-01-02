import { expect, it } from 'vitest';

import { primaryTables } from './primary-tables-fixture';
import { linkTablesFrom } from './association-audit-pure';

it('links each designation to every HD a primary prints beside it', () => {
  const links = linkTablesFrom(primaryTables({
    iv25: [
      { tyc: '1-1-1', hd: 100, nHd: 2, nTyc: 1, statedBy: 'iv25' },
      { tyc: '1-1-1', hd: 101, nHd: 2, nTyc: 1, statedBy: 'iv25' },
    ],
    i239HipHd: new Map([[10, 100]]),
    iv27a: [
      { hd: 102, hip: 10, bayer: 'alf', flamsteed: 1, cst: 'And' },
      { hd: 103, hip: null, bayer: 'bet', flamsteed: 2, cst: 'And' },
    ],
    v50: [{ hr: 5, hd: 100, name: null }, { hr: 6, hd: null, name: 'NGC 1' }],
    tycToSource: new Map([['1-1-1', 'S1']]),
    hipToSource: new Map([[10, 'S2']]),
  }));
  expect(links.tycHd).toEqual(new Map([['1-1-1', new Set([100, 101])]]));
  expect(links.hipHd).toEqual(new Map([[10, new Set([100, 102])]]));
  expect(links.hrHd).toEqual(new Map([[5, 100]]));
  expect([links.sourceOf.tyc('1-1-1'), links.sourceOf.tyc('9-9-9')]).toEqual(['S1', null]);
  expect([links.sourceOf.hip(10), links.sourceOf.hip(11)]).toEqual(['S2', null]);
});
