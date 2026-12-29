import { describe, expect, it } from 'vitest';

import { componentKey } from '../component-tokens-pure';
import type { IdentifierIndices } from '../load/indices-pure';
import { orb6Entry, wdsPair } from '../../wds/wds-fixture';
import type { BindingVerdict } from './binding-audit/binding-audit-pure';
import { componentsOf, resolveViaOf, type DecomposedPair } from './components-pure';
import { astrometryRequestIds, resolveCascade, type Stage2Result } from './resolve-pairs';
import { astrometryMap, biAstro, decomposed, indices, ids, xid, type Side, binderOver } from './resolve-fixture';

describe('resolveCascade', () => {
  it('emits the primary and secondary of each decomposing pair', () => {
    const pair = wdsPair({ components: 'AB' });
    const { pairs } = resolveCascade({
      pairs: [pair], orb6: [orb6Entry({ wdsId: pair.wdsId, components: 'AB', hip: 1 })],
      indices: indices({ hipToGaia: new Map([[1, '1001']]) }), manifestStars: [], simbadWdsXids: new Map(),
    }, binderOver());
    expect(pairs).toHaveLength(1);
    expect(ids(pairs[0].primary)).toMatchObject({ isPrimary: true, resolveVia: 'orb6_hip', gaiaSourceId: '1001' });
    expect(ids(pairs[0].secondary)).toMatchObject({ isPrimary: false, resolveVia: 'unresolved', gaiaSourceId: null });
  });

  it('skips a blank components row', () => {
    const { pairs } = resolveCascade({
      pairs: [wdsPair({ components: '' })], orb6: [], indices: indices(), manifestStars: [], simbadWdsXids: new Map(),
    }, binderOver());
    expect(pairs).toEqual([]);
  });

  it('binds through SIMBAD where no identifier signal reaches', () => {
    const { pairs } = resolveCascade({
      pairs: [wdsPair({ wdsId: '00491+5749', components: 'AB' })], orb6: [], indices: indices(), manifestStars: [],
      simbadWdsXids: new Map([[componentKey('00491+5749', 'B'), xid('00491+5749', 'B', '425040000962497792')]]),
    }, binderOver());
    expect(resolveViaOf(pairs[0].primary)).toBe('unresolved');
    expect(ids(pairs[0].secondary)).toMatchObject({ resolveVia: 'simbad_xid', gaiaSourceId: '425040000962497792' });
  });

  it('binds a source SIMBAD gives the wrong letter to the letter its position decides (05295+3540)', () => {
    const wdsId = '05295+3540';
    const pair = wdsPair({ wdsId, components: 'AB', rhoLast: 10, thetaLast: 0, precise: { raDeg: 180, decDeg: 0 } });
    const idx = indices({ srcToAstrometry: astrometryMap([biAstro('77', 0, 10), biAstro('88', 0, 0)]) });
    const xids = new Map([[componentKey(wdsId, 'A'), xid(wdsId, 'A', '77')], [componentKey(wdsId, 'B'), xid(wdsId, 'B', '88')]]);
    const { pairs } = resolveCascade({ pairs: [pair], orb6: [], indices: idx, manifestStars: [], simbadWdsXids: xids }, binderOver([pair], idx, xids));
    expect(ids(pairs[0].primary)).toMatchObject({ gaiaSourceId: '88', resolveVia: 'position_reassigned' });
    expect(ids(pairs[0].secondary)).toMatchObject({ gaiaSourceId: '77', resolveVia: 'position_reassigned' });
  });
});

describe('resolveCascade over a pair Gaia splits', () => {
  it('binds a letter no route reached to the star its offset seats it on', () => {
    const wdsId = '12000+0000';
    const pair = wdsPair({ wdsId, components: 'AB', rhoLast: 1.4, thetaLast: 90, precise: { raDeg: 180, decDeg: 0 } });
    const idx = indices({ srcToAstrometry: astrometryMap([biAstro('1', 0, 0), biAstro('2', 1.4, 0)]) });
    const xids = new Map([[componentKey(wdsId, 'A'), xid(wdsId, 'A', '1')]]);
    const { pairs } = resolveCascade({ pairs: [pair], orb6: [], indices: idx, manifestStars: [], simbadWdsXids: xids }, binderOver([pair], idx, xids));
    expect(ids(pairs[0].primary)).toMatchObject({ gaiaSourceId: '1', resolveVia: 'simbad_xid' });
    expect(ids(pairs[0].secondary)).toMatchObject({ gaiaSourceId: '2', resolveVia: 'position_reassigned' });
  });
});

describe('resolveCascade binding the star the assignment knows', () => {
  const wdsId = '12000+0000';
  const cascade = (pairs: ReturnType<typeof wdsPair>[], idx: IdentifierIndices, xids: Parameters<typeof binderOver>[2]) => (
    resolveCascade({ pairs, orb6: [], indices: idx, manifestStars: [], simbadWdsXids: xids! }, binderOver(pairs, idx, xids)).pairs
  );

  it('binds a letter SIMBAD alone names under simbad_xid, never as a measurement (γ And B)', () => {
    const pairs = [
      wdsPair({ wdsId, components: 'A,BC', rhoLast: 9.5, thetaLast: 63 }), wdsPair({ wdsId, components: 'BC', rhoLast: 0.4, thetaLast: 117 }),
    ];
    const out = cascade(pairs, indices(), new Map([[componentKey(wdsId, 'BC'), xid(wdsId, 'BC', '5')]]));
    expect(ids(out[1]!.primary)).toMatchObject({ gaiaSourceId: '5', resolveVia: 'simbad_xid' });
  });

  it('binds the primary the star its companion holds only as a copy', () => {
    const pair = wdsPair({ wdsId, components: 'AB', rhoLast: 0.8, thetaLast: 90, precise: { raDeg: 180, decDeg: 0 } });
    const idx = indices({ srcToAstrometry: astrometryMap([biAstro('1', 0.8, 0)]) });
    const run = binderOver([pair], idx);
    const [out] = resolveCascade({
      pairs: [pair], orb6: [], indices: idx, manifestStars: [], simbadWdsXids: new Map([[componentKey(wdsId, 'B'), xid(wdsId, 'B', '1')]]),
    }, run).pairs;
    expect([out.primary.gaia, out.secondary.gaia].map((g) => [g?.value, g?.origin.kind])).toEqual([['1', 'own'], ['1', 'inherited']]);
  });
});

describe('astrometryRequestIds', () => {
  const result = (pairs: DecomposedPair[], verdicts: BindingVerdict[] = []): Stage2Result =>
    ({ pairs, refusals: [], synthesizedSeeds: [], verdicts, touches: [], splitCopies: [], unconfirmedHips: [], heldSources: new Set(), simbad: { xids: new Map(), spectra: new Map(), displaced: [] } });
  const pair = (wdsId: string, primary: Side, secondary: Side) => decomposed(wdsPair({ wdsId, components: 'AB' }), { primary, secondary });
  const withRejects = (xwalk: IdentifierIndices['xwalkMagRejected'], athyg: IdentifierIndices['athygGaiaMagRejected']) =>
    ({ ...indices(), xwalkMagRejected: xwalk, athygGaiaMagRejected: athyg });

  it('is every bound source once, an unbound component adding nothing', () => {
    const pairs = [
      pair('X', { gaiaSourceId: '222', resolveVia: 'orb6_hip' }, { gaiaSourceId: '111', resolveVia: 'manifest_hip' }),
      pair('Y', { gaiaSourceId: '222', resolveVia: 'manifest_hip' }, {}),
    ];
    expect(componentsOf(pairs).filter((c) => c.gaia === null)).toHaveLength(1);
    expect(astrometryRequestIds(result(pairs), indices())).toEqual(new Set(['111', '222']));
  });

  it('keeps every source a gate weighed', () => {
    const verdict: BindingVerdict = {
      wdsId: 'X', shape: 'letter_sources', verdict: 'unbound_ambiguous', contested: 'A', weighed: [{ token: 'A', sourceId: '555' }], reference: null, winner: null,
      candidates: [{ label: '555', tokens: ['A'], sourceId: '555', errArcsec: Infinity, predictedSepArcsec: 0 }],
      action: { kind: 'unbind', targets: [{ token: 'A', sourceId: '555' }] },
    };
    const ids = astrometryRequestIds(
      result([pair('X', { gaiaSourceId: '111', resolveVia: 'orb6_hip' }, {})], [verdict]),
      withRejects([{ hip: 1, sourceId: '333' }, { hip: 2, sourceId: '111' }], [{ hip: null, sourceId: '444' }]),
    );
    expect([...ids].sort()).toEqual(['111', '333', '444', '555']);
    expect(ids.size).toBe(4);
  });
});
