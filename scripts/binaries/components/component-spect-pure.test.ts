import { describe, expect, it } from 'vitest';
import { componentKey } from '../component-tokens-pure';
import { athygRowFor, resolveSpect } from './component-spect-pure';
import { athygRow } from '../load/load-fixture';
import { indices, resolved, type Side } from '../resolve/resolve-fixture';
import type { SourceLetters } from '../resolve/components-pure';
import { inheritedFrom } from '../multiples-record-pure';
import { emptySimbadSpectralIndex } from '../../catalog/spectral/spectral-resolve';
import { SIMBAD_SPTYPE } from '../../catalog/spectral/simbad-sptype-source';
import { sourceRowRef } from '../../util/sources/row-ref-pure';

const W = '10000+0000';
const key = (c: string) => componentKey(W, c);

describe('resolveSpect', () => {
  const ix = indices({
    componentSptypeOverrides: new Map([[key('A'), 'K0IV']]),
    simbadWdsSpectra: new Map([[key('A'), 'G2V'], [key('B'), 'DA2']]),
    msc: { spectByComp: new Map([[key('B'), 'A6'], [key('C'), 'A6']]) },
  });
  const row = athygRow({ spect: 'F0V' });

  const NOBODY: SourceLetters = new Map();
  const comp = (component: string, over: Side = {}) => resolved({ wdsId: W, component, ...over });
  const type = (spect: string, spectVia: string, massType = { spect, via: spectVia }) => ({ spect, spectVia, massType });

  it('takes curated, then SIMBAD\'s component, then the MSC, then AT-HYG', () => {
    expect(resolveSpect(comp('A'), row, NOBODY, ix)).toEqual(type('K0IV', 'curated'));
    expect(resolveSpect(comp('B'), row, NOBODY, ix)).toEqual(type('DA2', 'simbad'));
    expect(resolveSpect(comp('C'), row, NOBODY, ix)).toEqual(type('A6', 'msc'));
    expect(resolveSpect(comp('D'), row, NOBODY, ix)).toEqual(type('F0V', 'athyg'));
  });

  it('is none with no row, and with a row stating no type', () => {
    expect(resolveSpect(comp('D'), null, NOBODY, ix)).toEqual(type('', 'none'));
    expect(resolveSpect(comp('D'), athygRow(), NOBODY, ix)).toEqual(type('', 'none'));
  });

  describe('the catalogue\'s order, between the MSC and AT-HYG', () => {
    const simbadRow = (spType: string, sourceId: string | null) =>
      ({ spType, spQual: null, otype: null, sourceId, ref: sourceRowRef(SIMBAD_SPTYPE, 1) });
    const own = indices({
      msc: { spectByComp: new Map([[key('C'), 'A6']]) },
      spectral: {
        simbad: { ...emptySimbadSpectralIndex(), bySourceId: new Map([['7', simbadRow('K5V', '7')]]), byHip: new Map([[9, simbadRow('M1V', null)]]) },
        esphs: new Map([['7', 'G'], ['8', 'K']]),
      },
    });

    it('reads SIMBAD by the component\'s Gaia source, then its HIP, ahead of AT-HYG and below the MSC', () => {
      expect(resolveSpect(comp('A', { gaiaSourceId: '7', hip: 9 }), row, NOBODY, own)).toEqual(type('K5V', 'simbad_source'));
      expect(resolveSpect(comp('A', { hip: 9 }), row, NOBODY, own)).toEqual(type('M1V', 'simbad_hip'));
      expect(resolveSpect(comp('C', { gaiaSourceId: '7' }), row, NOBODY, own)).toEqual(type('A6', 'msc'));
    });

    it('never reads through an identifier copied from a sibling', () => {
      const copied = comp('B', { gaiaSourceId: '7', gaiaOrigin: inheritedFrom('A', 'partner') });
      expect(resolveSpect(copied, null, NOBODY, own)).toEqual(type('', 'none'));
    });

    it('takes an ESP-ELS letter as the type but never as a mass, which stays AT-HYG\'s or none', () => {
      expect(resolveSpect(comp('A', { gaiaSourceId: '8' }), row, NOBODY, own)).toEqual(type('K', 'gspspec', { spect: 'F0V', via: 'athyg' }));
      expect(resolveSpect(comp('A', { gaiaSourceId: '8' }), null, NOBODY, own)).toEqual(type('K', 'gspspec', { spect: '', via: 'none' }));
    });

    it('tags a type found through a source another star of the system holds as shared, its own parts apart', () => {
      const letters = (...tokens: string[]): SourceLetters => new Map([[W, new Map([['7', tokens], ['8', tokens]])]]);
      const via = (sourceId: string, held: SourceLetters) => resolveSpect(comp('A', { gaiaSourceId: sourceId }), null, held, own).spectVia;
      expect(via('7', letters('A', 'B'))).toBe('simbad_source_shared');
      expect(via('8', letters('A', 'B'))).toBe('gspspec_shared');
      expect(via('7', letters('A', 'Aa', 'Ab', 'AB'))).toBe('simbad_source');
    });

    it('tags a type found by the GJ of a shared source\'s record as shared, and one by its own HIP\'s record as its own', () => {
      const gj = { tyc: null, gl: 'Gl 1' };
      const ix = indices({
        manifestDesignations: { bySource: new Map([['5', gj]]), byHip: new Map([[9, gj]]) },
        spectral: { simbad: { ...emptySimbadSpectralIndex(), byGj: new Map([['1', simbadRow('M1V', null)]]) } },
      });
      const held: SourceLetters = new Map([[W, new Map([['5', ['A', 'B']]])]]);
      expect(resolveSpect(comp('A', { gaiaSourceId: '5' }), null, held, ix).spectVia).toBe('simbad_gj_shared');
      expect(resolveSpect(comp('A', { gaiaSourceId: '6', hip: 9 }), null, held, ix).spectVia).toBe('simbad_gj');
    });
  });
});

describe('athygRowFor', () => {
  const byGaia = athygRow({ gaia: '7', spect: 'G' });
  const byHip = athygRow({ hip: 9, spect: 'H' });
  const ix = indices({ athyg: [byGaia, byHip] });
  const own = athygRow({ spect: 'own' });

  it('takes the position-matched row, then the Gaia source\'s, then the HIP\'s', () => {
    expect(athygRowFor(resolved({ athygRow: own, gaiaSourceId: '7', hip: 9 }), ix)).toBe(own);
    expect(athygRowFor(resolved({ gaiaSourceId: '7', hip: 9 }), ix)).toBe(byGaia);
    expect(athygRowFor(resolved({ gaiaSourceId: '8', hip: 9 }), ix)).toBe(byHip);
    expect(athygRowFor(resolved({ gaiaSourceId: '8' }), ix)).toBeNull();
  });
});
