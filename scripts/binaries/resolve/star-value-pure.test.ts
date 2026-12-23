import { describe, expect, it } from 'vitest';

import { wdsPair } from '../../wds/wds-fixture';
import { OWN, inheritedFrom } from '../multiples-record-pure';
import { unresolvedComponent, type Draft } from './components-pure';
import { astrometryMap, biAstro, binderOver, indices } from './resolve-fixture';
import { dropHip, dropSource } from './star-value-pure';

const WDS = '12000+0000';
const at = (rho: number) => wdsPair({
  wdsId: WDS, discoverer: 'X 1', components: 'AB', dateLast: 2016, rhoLast: rho, thetaLast: 90,
  magPri: null, magSec: null, precise: { raDeg: 180, decDeg: 0 },
});
const srcs = astrometryMap([biAstro('1', 0, 0), biAstro('2', 5, 0)]);

function fixture(pair = at(5)) {
  const { binder, refusals } = binderOver([pair], indices({ srcToAstrometry: srcs, hipToGaia: new Map([[7, '1']]) }));
  const draft = (token: string, isPrimary: boolean) => ({ ...unresolvedComponent(pair, token, isPrimary) }) as Draft;
  return { binder, refusals, draft, site: (component: string) => ({ pair, component }) };
}

describe('starBinder.bind', () => {
  it('binds a source, its HIP and the HD riding it as one own star', () => {
    const { binder, draft, site } = fixture();
    const a = draft('A', true);
    expect(binder.bind(a, { gaia: '1', via: 'orb6_hip', hip: 7, hd: 48915 }, site('A'))).toBe(true);
    expect([a.gaia, a.hip, a.hd]).toEqual([{ value: '1', origin: OWN, via: 'orb6_hip' }, { value: 7, origin: OWN }, 48915]);
  });

  const ownerA = { letter: 'A', rank: 'position', confirmed: true };

  it('refuses the whole star, recording the owner and route, when its source is another letter\'s', () => {
    const { binder, refusals, draft, site } = fixture();
    const b = draft('B', false);
    expect(binder.bind(b, { gaia: '1', via: 'ccdm_hip', hip: 7 }, site('B'))).toBe(false);
    expect([b.gaia, b.hip]).toEqual([null, null]);
    expect(refusals).toEqual([{
      gate: 'star_of_other_letter', pair: at(5), component: 'B', gaia: '1', hip: 7, owner: ownerA, route: 'ccdm_hip',
    }]);
  });

  it('binds the letter\'s own source without another star\'s HIP, now or later, recording the HIP refused', () => {
    const { binder, refusals, draft, site } = fixture();
    const b = draft('B', false);
    expect(binder.bind(b, { gaia: '2', via: 'simbad_xid', hip: 7, hd: 1 }, site('B'))).toBe(true);
    expect([b.gaia, b.hip, b.hd]).toEqual([{ value: '2', origin: OWN, via: 'simbad_xid' }, null, null]);
    expect(binder.bind(b, { gaia: null, route: 'ccdm_hip', hip: 7 }, site('B'))).toBe(false);
    binder.bind(b, { gaia: null, route: 'ccdm_hip', hip: 7 }, site('B'));
    expect(refusals.map((r) => r.gate === 'star_of_other_letter' && [r.gaia, r.hip, r.owner, r.route]))
      .toEqual([[null, 7, ownerA, 'simbad_xid'], [null, 7, ownerA, 'ccdm_hip']]);
  });

  it('binds only what the component lacks', () => {
    const { binder, draft, site } = fixture();
    const a = draft('A', true);
    binder.bind(a, { gaia: null, route: 'orb6_hip', hip: 7 }, site('A'));
    binder.bind(a, { gaia: '1', via: 'simbad_xid', hip: 99 }, site('A'));
    expect([a.gaia?.value, a.hip?.value]).toEqual(['1', 7]);
  });

  it('drops a HIP held bare once the letter\'s own source shows it is another star\'s', () => {
    const { binder, draft, site } = fixture();
    const b = { ...draft('B', false), hip: { value: 7, origin: OWN }, hd: 1 } as Draft;
    binder.bind(b, { gaia: '2', via: 'position_pm', hip: null }, site('B'));
    expect([b.gaia?.value, b.hip, b.hd]).toEqual(['2', null, null]);
  });

  it('gives a companion inside its primary\'s unsplit star a marked copy', () => {
    const { binder, draft, site } = fixture(at(1));
    const b = draft('B', false);
    expect(binder.bind(b, { gaia: '1', via: 'simbad_xid', hip: null }, site('B'))).toBe(true);
    expect(b.gaia).toEqual({ value: '1', origin: inheritedFrom('A', 'blend'), via: 'simbad_xid' });
  });
});

describe('starBinder.inherit', () => {
  it('copies what the heir lacks under the given origin, refusing another letter\'s star', () => {
    const { binder, refusals, draft, site } = fixture();
    const origin = inheritedFrom('A', 'partner');
    const b = draft('B', false);
    expect(binder.inherit(b, { gaia: { value: '1', origin: OWN, via: 'orb6_hip' }, hip: null }, origin, site('B'))).toBe(false);
    expect(refusals.map((r) => r.gate === 'star_of_other_letter' && r.route)).toEqual(['partner']);
    const aa = draft('Aa', true);
    expect(binder.inherit(aa, { gaia: { value: '1', origin: OWN, via: 'orb6_hip' }, hip: { value: 7, origin: OWN } }, origin, site('Aa'))).toBe(true);
    expect([aa.gaia?.origin, aa.hip?.origin]).toEqual([origin, origin]);
  });
});

describe('starBinder.attachHip', () => {
  it('adds the HIP of the held source under the source\'s origin, only where none is held', () => {
    const { binder, draft, site } = fixture();
    const a = draft('A', true);
    binder.bind(a, { gaia: '1', via: 'simbad_xid', hip: null }, site('A'));
    expect(binder.attachHip(a, 7, site('A'))).toBe(true);
    expect(a.hip).toEqual({ value: 7, origin: OWN });
    expect(binder.attachHip(a, 8, site('A'))).toBe(false);
  });
});

describe('starBinder.rebind of a component holding a HIP', () => {
  it('drops a HIP of the star it leaves', () => {
    const { binder, draft, site } = fixture();
    const b = { ...draft('B', false), gaia: { value: '1', origin: OWN, via: 'ccdm_hip' }, hip: { value: 7, origin: OWN } } as Draft;
    expect(binder.rebind(b, '2', 'simbad_xid', site('B'))).toBe(true);
    expect([b.gaia?.value, b.hip]).toEqual(['2', null]);
  });
});

describe('starBinder.rebind', () => {
  it('replaces the source with the winner\'s, through the assignment', () => {
    const { binder, draft, site } = fixture();
    const a = draft('A', true);
    binder.bind(a, { gaia: '2', via: 'simbad_xid', hip: null }, site('A'));
    expect(binder.rebind(a, '1', 'orb6_hip', site('A'))).toBe(true);
    expect(a.gaia).toEqual({ value: '1', origin: OWN, via: 'orb6_hip' });
    expect(binder.rebind(a, '2', 'orb6_hip', site('A'))).toBe(false);
  });
});

describe('dropHip / dropSource', () => {
  it('takes the HIP with its HD, or the source alone', () => {
    const { binder, draft, site } = fixture();
    const a = draft('A', true);
    binder.bind(a, { gaia: '1', via: 'orb6_hip', hip: 7, hd: 1 }, site('A'));
    dropSource(a);
    expect([a.gaia, a.hip?.value, a.hd]).toEqual([null, 7, 1]);
    dropHip(a);
    expect([a.hip, a.hd]).toEqual([null, null]);
  });
});

