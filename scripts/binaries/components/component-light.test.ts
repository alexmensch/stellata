import { describe, expect, it } from 'vitest';
import { wdsPair } from '../../wds/wds-fixture';
import { decomposed, indices, xid } from '../resolve/resolve-fixture';
import { lightKeys, only, withWdsTypes } from './component-light';
import { SIMBAD_SPTYPE } from '../../catalog/spectral/simbad-sptype-source';
import { sourceRowRef } from '../../util/sources/row-ref-pure';

describe('lightKeys', () => {
  it('names every identifier a pair side or a standalone component is looked up by, its record\'s TYC and GJ included', () => {
    const pair = decomposed(wdsPair({ components: 'AB' }), { primary: { gaiaSourceId: '1' }, secondary: { gaiaSourceId: null, hip: 9 } });
    const ix = indices({
      hipToGaia: new Map([[7, '1']]),
      manifestDesignations: { bySource: new Map([['1', { tyc: '1-2-3', gl: null }]]), byHip: new Map([[9, { tyc: null, gl: 'Gl 278.0A' }]]) },
    });
    expect(lightKeys([pair], [xid('00001+0001', 'C', '2', 8)], ix)).toEqual({
      sources: new Set(['1', '2']), hips: new Set([7, 9, 8]), tycs: new Set(['1-2-3']), gjs: new Set(['278.0A']),
    });
  });
});

describe('withWdsTypes', () => {
  const row = (spType: string | null, sourceId: string) => ({ spType, spQual: null, otype: null, sourceId, ref: sourceRowRef(SIMBAD_SPTYPE, 1) });

  it('types a source the manifest-keyed table leaves untyped, and no other', () => {
    const typed = new Map(['1', '2', '3', '4'].map((id) => [id, { simbadOid: Number(id) * 10, spType: 'O8III' }]));
    const merged = withWdsTypes(new Map([['1', row('G2V', '1')], ['2', row(null, '2')]]), typed, new Set(['1', '2', '3']));
    expect([...merged].map(([id, r]) => [id, r.spType, r.ref.kind === 'one' && r.ref.row])).toEqual([['1', 'G2V', 1], ['2', 'O8III', 20], ['3', 'O8III', 30]]);
  });
});

describe('only', () => {
  it('keeps the keyed rows a table holds', () => {
    expect(only(new Map([['1', 'a'], ['3', 'c']]), new Set(['1', '2']))).toEqual(new Map([['1', 'a']]));
  });
});
