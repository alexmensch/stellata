import { describe, expect, it } from 'vitest';

import { pair, type PairOver } from '../../../binaries/pair-fixture';
import type { CatalogRowIndexMap } from './catalog-row-index-map-pure';
import { resolvePairs } from './pair-resolution-pure';

const A = 98630;
const B = 179304;
const BB = 321187;
const BA1 = 400000;

/** Castor: Ba carries A's blended source, so its own resolve lands on A; AB
 *  resolves B onto its synth record. */
const castor: CatalogRowIndexMap = {
  byGaia: { 10: A, 11: BB, 12: BA1 },
  byHip: {},
  bySynth: { 'synth-07346+3153-B': B },
};
const ab = pair('07346+3153-AB', { primaryGaia: '10', secondaryGaia: null });
const baBb = pair('07346+3153-Ba,Bb', { primaryGaia: '10', secondaryGaia: '11' });

describe('resolvePairs', () => {
  it('re-homes an inner primary onto its parent component slot, and keeps its own resolve', () => {
    const [outer, inner] = resolvePairs([ab, baBb], castor);
    expect([outer.parent, inner.parent]).toEqual([null, 0]);
    expect(inner.own).toEqual({ primary: A, secondary: BB });
    expect(inner.rendered).toEqual({ primary: B, secondary: BB });
  });

  it('leaves an inner primary already on its parent slot', () => {
    const aaAb = pair('07346+3153-Aa,Ab', { primaryGaia: '10', secondaryGaia: '11' });
    expect(resolvePairs([ab, aaAb], castor)[1].rendered.primary).toBe(A);
  });

  it('leaves top-level pairs alone', () => {
    expect(resolvePairs([ab], castor)[0].rendered).toEqual({ primary: A, secondary: B });
  });

  it('a deeper nest inherits its parent’s re-homed slot, whatever the input order', () => {
    const ba1Ba2 = pair('07346+3153-Ba1,Ba2', { primaryGaia: '10', secondaryGaia: '12' });
    const resolved = resolvePairs([ba1Ba2, baBb, ab], castor);
    expect(resolved.map((r) => r.rendered.primary)).toEqual([B, B, A]);
    expect(resolved.map((r) => r.parent)).toEqual([1, 2, null]);
  });

  it('leaves an inner primary that has a record of its own on it', () => {
    const BA = 500000;
    const withBa = { ...castor, bySynth: { ...castor.bySynth, 'synth-07346+3153-Ba': BA } };
    expect(resolvePairs([ab, baBb], withBa)[1].rendered).toEqual({ primary: BA, secondary: BB });
    const keyed = pair('07346+3153-Ba,Bb', { primaryGaia: '13', primaryOwnGaia: '13', secondaryGaia: '11' });
    expect(resolvePairs([ab, keyed], { ...castor, byGaia: { ...castor.byGaia, 13: BA } })[1].rendered.primary).toBe(BA);
  });

  it('re-homes onto nothing when the parent slot does not resolve', () => {
    const unresolvedB = pair('07346+3153-AB', { primaryGaia: '10', secondaryGaia: null });
    const [, inner] = resolvePairs([unresolvedB, baBb], { ...castor, bySynth: {} });
    expect(inner.rendered.primary).toBe(A);
  });

  it('an unresolved end is null, not a record index', () => {
    const [r] = resolvePairs([pair(undefined, { primaryGaia: '999' })], castor);
    expect(r.own).toEqual({ primary: null, secondary: null });
  });

  describe('through a component’s own synth record', () => {
    const rendered = (systemId: string, over: PairOver, m: Partial<CatalogRowIndexMap>) =>
      resolvePairs([pair(systemId, over)], { byGaia: {}, byHip: {}, bySynth: {}, ...m })[0].rendered;

    it('a secondary sharing the primary’s id takes its own, by gaia or by HIP', () => {
      const bySynth = { 'synth-00000+0000-B': 555 };
      expect(rendered('00000+0000-AB', { secondaryGaia: '1' }, { byGaia: { 1: 100 }, bySynth })).toEqual({ primary: 100, secondary: 555 });
      const sharedHip = { primaryGaia: null, primaryHip: 36850, secondaryGaia: null, secondaryHip: 36850 };
      expect(rendered('00000+0000-AB', sharedHip, { byHip: { 36850: 100 }, bySynth })).toEqual({ primary: 100, secondary: 555 });
    });

    it('a secondary carrying a pair-mate’s source, not its primary’s, takes its own (04049-3527 BC)', () => {
      expect(rendered('00000+0000-BC', { primaryGaia: '2', secondaryGaia: '1' }, {
        byGaia: { 1: 100, 2: 200 }, bySynth: { 'synth-00000+0000-C': 340 },
      })).toEqual({ primary: 200, secondary: 340 });
    });

    it('a blended wide-pair primary takes its own (Castor BC), the same where its id names that record', () => {
      const bySynth = { 'synth-00000+0000-B': 179 };
      for (const blend of [100, 179]) {
        expect(rendered('00000+0000-BC', {}, { byGaia: { 1: blend, 2: 320 }, bySynth })).toEqual({ primary: 179, secondary: 320 });
      }
    });

    it('a secondary with no identifier is found, its WDS-truncated token re-anchored (Algol Aa,Ab and Aa1,2)', () => {
      const algol = { primaryGaia: null, primaryHip: 14576, secondaryGaia: null };
      const byHip = { 14576: 100 };
      expect(rendered('03082+4057-Aa,Ab', algol, { byHip, bySynth: { 'synth-03082+4057-Ab': 200 } })).toEqual({ primary: 100, secondary: 200 });
      expect(rendered('03082+4057-Aa1,2', algol, { byHip, bySynth: { 'synth-03082+4057-Aa2': 200 } })).toEqual({ primary: 100, secondary: 200 });
    });
  });
});
