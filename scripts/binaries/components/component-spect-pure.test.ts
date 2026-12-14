import { describe, expect, it } from 'vitest';
import { componentKey } from '../component-tokens-pure';
import { athygRowFor, resolveSpect } from './component-spect-pure';
import { athygRow } from '../load/load-fixture';
import { inheritedFrom } from '../multiples-record-pure';
import { indices, resolved } from '../resolve/resolve-fixture';
import { inheritAs, own, ownGaia } from '../resolve/components-pure';
import { componentSources } from './component-sources-fixture';

const W = '10000+0000';
const key = (c: string) => componentKey(W, c);
const bare = (component: string) => ({ component, gaia: null, hip: null });

describe('resolveSpect', () => {
  const ix = indices({
    componentSptypeOverrides: new Map([[key('A'), 'K0IV']]),
    simbadWdsSpectra: new Map([[key('A'), 'G2V'], [key('B'), 'DA2']]),
    mscSpectByComp: new Map([[key('B'), 'A6'], [key('C'), 'A6']]),
  });
  const sources = componentSources({
    simbad: [{ sourceId: '7', spType: 'F0V' }, { hip: 9, spType: 'K2III' }, { sourceId: '8', hip: 10, spType: 'M1V' }],
  });

  it('takes curated, then SIMBAD\'s per-component type, then the MSC', () => {
    expect(resolveSpect(W, bare('A'), ix, sources)).toEqual({ spect: 'K0IV', spectVia: 'curated' });
    expect(resolveSpect(W, bare('B'), ix, sources)).toEqual({ spect: 'DA2', spectVia: 'simbad' });
    expect(resolveSpect(W, bare('C'), ix, sources)).toEqual({ spect: 'A6', spectVia: 'msc' });
  });

  it('then the SIMBAD object under its own Gaia source, then under its own HIP', () => {
    expect(resolveSpect(W, { component: 'D', gaia: ownGaia('7', 'simbad_xid'), hip: own(9) }, ix, sources))
      .toEqual({ spect: 'F0V', spectVia: 'simbad_source' });
    expect(resolveSpect(W, { component: 'D', gaia: ownGaia('6', 'simbad_xid'), hip: own(9) }, ix, sources))
      .toEqual({ spect: 'K2III', spectVia: 'simbad_hip' });
  });

  it('refuses a HIP\'s object stating another Gaia source', () => {
    expect(resolveSpect(W, { component: 'D', gaia: ownGaia('6', 'simbad_xid'), hip: own(10) }, ix, sources))
      .toEqual({ spect: '', spectVia: 'none' });
  });

  it('never follows an identifier copied from a sibling', () => {
    const copied = inheritedFrom('A', 'blend');
    expect(resolveSpect(W, { component: 'D', gaia: inheritAs(ownGaia('7', 'simbad_xid'), copied), hip: inheritAs(own(9), copied) }, ix, sources))
      .toEqual({ spect: '', spectVia: 'none' });
  });
});

describe('athygRowFor', () => {
  const byGaia = athygRow({ gaia: '7', spect: 'G' });
  const byHip = athygRow({ hip: 9, spect: 'H' });
  const ix = indices({ athyg: [byGaia, byHip] });
  const ownRow = athygRow({ spect: 'own' });

  it('takes the position-matched row, then the Gaia source\'s, then the HIP\'s', () => {
    expect(athygRowFor(resolved({ athygRow: ownRow, gaiaSourceId: '7', hip: 9 }), ix)).toBe(ownRow);
    expect(athygRowFor(resolved({ gaiaSourceId: '7', hip: 9 }), ix)).toBe(byGaia);
    expect(athygRowFor(resolved({ gaiaSourceId: '8', hip: 9 }), ix)).toBe(byHip);
    expect(athygRowFor(resolved({ gaiaSourceId: '8' }), ix)).toBeNull();
  });
});
