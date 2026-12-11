import { describe, expect, it } from 'vitest';
import { componentKey } from '../component-tokens-pure';
import { orb6Entry, wdsPair } from '../../wds/wds-fixture';
import { componentsOf, type DecomposedPair } from './components-pure';
import { decomposed, indices, xid } from './resolve-fixture';
import {
  HIPPARCOS_REFERENCE_MATCH_ARCSEC, placeHipsOnHipparcosReference, refuseCrosswalkHipsTheManifestPlaces, refuseHipsOfDisjointStars,
} from './sibling-identity-pure';

const WDS = '08159-3056';
const A_SOURCE = '5548310466041819392';
const B_SOURCE = '5548310466056188416';
const HIP = 40476;
const row = (components: string) => wdsPair({ wdsId: WDS, discoverer: 'BU  454', components });
const parentB = { kind: 'inherited', from: 'B', how: 'parent' } as const;

function hd69445(b: { gaiaSourceId: string | null; hip: number | null; hd?: number }) {
  return [
    decomposed(row('AB'), {
      primary: { gaiaSourceId: A_SOURCE },
      secondary: { ...b, hipOrigin: { kind: 'inherited', from: 'Bb', how: 'letter' } },
    }),
    decomposed(row('Ba,Bb'), {
      primary: { gaiaSourceId: B_SOURCE, resolveVia: 'position_pm' },
      secondary: { gaiaSourceId: b.gaiaSourceId, gaiaOrigin: parentB, hip: b.hip, hipOrigin: parentB },
    }),
  ];
}

const hips = (pairs: readonly DecomposedPair[]) =>
  componentsOf(pairs).map((c) => `${c.component}:${c.hip?.value ?? '-'}`);

describe('refuseHipsOfDisjointStars', () => {
  it('takes HIP 40476 off HD 69445 B and Bb, which hold B\'s own source while A holds the HIP\'s', () => {
    const r = refuseHipsOfDisjointStars(
      hd69445({ gaiaSourceId: B_SOURCE, hip: HIP }), indices({ hipToGaia: new Map([[HIP, A_SOURCE]]) }), new Map(), [],
    );
    expect(hips(r.pairs)).toEqual(['A:-', 'B:-', 'Ba:-', 'Bb:-']);
    expect(r.refused.map((x) => [x.gate, x.pair.components, x.component, x.hip])).toEqual([
      ['hip_of_disjoint_star', 'AB', 'B', HIP],
      ['hip_of_disjoint_star', 'Ba,Bb', 'Bb', HIP],
    ]);
  });

  it('takes the HD ORB6 printed for the HIP with it', () => {
    const r = refuseHipsOfDisjointStars(
      hd69445({ gaiaSourceId: B_SOURCE, hip: HIP, hd: 69445 }), indices({ hipToGaia: new Map([[HIP, A_SOURCE]]) }), new Map(), [],
    );
    expect(componentsOf(r.pairs).find((c) => c.component === 'B')!.hd).toBeNull();
  });

  it('reads the manifest\'s source for a HIP the cross-walk misses', () => {
    const r = refuseHipsOfDisjointStars(
      hd69445({ gaiaSourceId: B_SOURCE, hip: HIP }), indices({ hipToManifestGaia: new Map([[HIP, A_SOURCE]]) }), new Map(), [],
    );
    expect(r.refused).toHaveLength(2);
  });

  it('keeps the HIP where SIMBAD puts it on the component\'s parent letter', () => {
    const r = refuseHipsOfDisjointStars(
      hd69445({ gaiaSourceId: B_SOURCE, hip: HIP }), indices({ hipToGaia: new Map([[HIP, A_SOURCE]]) }),
      new Map([[componentKey(WDS, 'B'), xid(WDS, 'B', B_SOURCE, HIP)]]), [],
    );
    expect(r.refused).toEqual([]);
  });

  it('counts no SIMBAD witness for a HIP SIMBAD gives to A and B both (θ¹ Ori\'s HIP 26220)', () => {
    const r = refuseHipsOfDisjointStars(
      hd69445({ gaiaSourceId: B_SOURCE, hip: HIP }), indices({ hipToGaia: new Map([[HIP, A_SOURCE]]) }),
      new Map([
        [componentKey(WDS, 'A'), xid(WDS, 'A', A_SOURCE, HIP)],
        [componentKey(WDS, 'B'), xid(WDS, 'B', B_SOURCE, HIP)],
      ]), [],
    );
    expect(hips(r.pairs)).toEqual(['A:-', 'B:-', 'Ba:-', 'Bb:-']);
  });

  it('keeps 36 Oph A\'s HIP, which ORB6 names on A while Gaia\'s cross-walk puts it on B\'s source', () => {
    const oph = '17153-2636';
    const pairs = [decomposed(wdsPair({ wdsId: oph, components: 'AB' }), {
      primary: { gaiaSourceId: '4109030160308320128', hip: 84405 }, secondary: { gaiaSourceId: '4109030160308317312' },
    })];
    const r = refuseHipsOfDisjointStars(
      pairs, indices({ hipToGaia: new Map([[84405, '4109030160308317312']]) }), new Map(),
      [orb6Entry({ wdsId: oph, components: 'AB', hip: 84405 })],
    );
    expect(r.refused).toEqual([]);
  });

  describe('s Eri (02398-4254): ORB6 prints A\'s HIP 12413 on its Ba,Bb orbit, SIMBAD gives it to A', () => {
    const SERI = '02398-4254';
    const SERI_A = '4946915263923114368';
    const SERI_B = '4946915641880235904';
    const SERI_HIP = 12413;
    const baBb = [decomposed(wdsPair({ wdsId: SERI, components: 'Ba,Bb' }), {
      primary: { gaiaSourceId: SERI_B, gaiaOrigin: parentB, hip: SERI_HIP },
      secondary: { gaiaSourceId: SERI_B, gaiaOrigin: parentB },
    })];
    const orb6 = [orb6Entry({ wdsId: SERI, components: 'Ba,Bb', hip: SERI_HIP })];
    const simbadA = new Map([[componentKey(SERI, 'A'), xid(SERI, 'A', SERI_A, SERI_HIP)]]);
    const crosswalk = indices({ hipToGaia: new Map([[SERI_HIP, SERI_A]]) });

    it('takes the HIP off Ba: SIMBAD names A, which sits in no pair row, as holding the HIP\'s source', () => {
      const r = refuseHipsOfDisjointStars(baBb, crosswalk, simbadA, orb6);
      expect(hips(r.pairs)).toEqual(['Ba:-', 'Bb:-']);
      expect(r.refused.map((x) => [x.component, x.hip])).toEqual([['Ba', SERI_HIP]]);
    });

    describe('with an AB row whose A holds the HIP\'s source', () => {
      const withAb = [
        decomposed(wdsPair({ wdsId: SERI, components: 'AB' }), {
          primary: { gaiaSourceId: SERI_A }, secondary: { gaiaSourceId: SERI_B },
        }),
        ...baBb,
      ];

      it('refuses Ba\'s HIP once SIMBAD gives it to A, whatever ORB6 prints', () => {
        const r = refuseHipsOfDisjointStars(withAb, crosswalk, simbadA, orb6);
        expect(r.refused.map((x) => [x.component, x.hip])).toEqual([['Ba', SERI_HIP]]);
      });

      it('keeps Ba\'s HIP on ORB6\'s witness where SIMBAD gives the HIP to no letter', () => {
        const r = refuseHipsOfDisjointStars(withAb, crosswalk, new Map(), orb6);
        expect(r.refused).toEqual([]);
      });

      it('keeps ORB6\'s witness where SIMBAD gives the HIP to A and B both, no witness for either', () => {
        const both = new Map([
          [componentKey(SERI, 'A'), xid(SERI, 'A', SERI_A, SERI_HIP)],
          [componentKey(SERI, 'B'), xid(SERI, 'B', SERI_B, SERI_HIP)],
        ]);
        const r = refuseHipsOfDisjointStars(withAb, crosswalk, both, orb6);
        expect(r.refused).toEqual([]);
      });
    });
  });

  it('keeps the HIP on a component Gaia does not separate from the HIP\'s star', () => {
    const r = refuseHipsOfDisjointStars(
      hd69445({ gaiaSourceId: A_SOURCE, hip: HIP }), indices({ hipToGaia: new Map([[HIP, A_SOURCE]]) }), new Map(), [],
    );
    expect(r.refused).toEqual([]);
  });

  it('keeps the HIP on a component with no Gaia source', () => {
    const r = refuseHipsOfDisjointStars(
      hd69445({ gaiaSourceId: null, hip: HIP }), indices({ hipToGaia: new Map([[HIP, A_SOURCE]]) }), new Map(), [],
    );
    expect(hips(r.pairs)).toEqual(['A:-', 'B:40476', 'Ba:-', 'Bb:40476']);
  });

  it('keeps the HIP when only a compound containing the component holds its source', () => {
    const pairs = [
      decomposed(row('AB,C'), { primary: { gaiaSourceId: A_SOURCE }, secondary: { gaiaSourceId: '7' } }),
      decomposed(row('AB'), { primary: { gaiaSourceId: '8' }, secondary: { gaiaSourceId: B_SOURCE, hip: HIP } }),
    ];
    const r = refuseHipsOfDisjointStars(pairs, indices({ hipToGaia: new Map([[HIP, A_SOURCE]]) }), new Map(), []);
    expect(r.refused).toEqual([]);
  });

  it('reads a letter a pair row names by its rows, not by the source SIMBAD gives it', () => {
    const pairs = [decomposed(row('AB'), {
      primary: { gaiaSourceId: '9' }, secondary: { gaiaSourceId: B_SOURCE, hip: HIP },
    })];
    const r = refuseHipsOfDisjointStars(
      pairs, indices({ hipToGaia: new Map([[HIP, A_SOURCE]]) }),
      new Map([[componentKey(WDS, 'A'), xid(WDS, 'A', A_SOURCE)]]), [],
    );
    expect(r.refused).toEqual([]);
  });

  it('keeps the HIP when no letter of the system holds its source', () => {
    const r = refuseHipsOfDisjointStars(
      hd69445({ gaiaSourceId: B_SOURCE, hip: HIP }), indices({ hipToGaia: new Map([[HIP, '9']]) }), new Map(), [],
    );
    expect(r.refused).toEqual([]);
  });
});

describe('refuseCrosswalkHipsTheManifestPlaces', () => {
  const SYSTEM = '03424-8001';
  const CROSSWALK = '4625495029774048000';
  const MANIFEST = '4625495029775798656';
  const HIP_B = 17321;
  const pairs = (bVia: 'ccdm_hip' | 'simbad_xid') => {
    const ccdm = { gaiaSourceId: CROSSWALK, resolveVia: bVia, hip: HIP_B };
    return [
      decomposed(wdsPair({ wdsId: SYSTEM, components: 'AB' }), { secondary: ccdm }),
      decomposed(wdsPair({ wdsId: SYSTEM, components: 'Ba,Bb' }), {
        primary: ccdm, secondary: { gaiaSourceId: MANIFEST, resolveVia: 'position_pm', hip: HIP_B },
      }),
    ];
  };
  const ix = indices({ hipToGaia: new Map([[HIP_B, CROSSWALK]]), hipToManifestGaia: new Map([[HIP_B, MANIFEST]]) });

  it('takes HIP 17321 off B and Ba, bound through the cross-walk, while Bb holds the manifest\'s source', () => {
    const r = refuseCrosswalkHipsTheManifestPlaces(pairs('ccdm_hip'), ix);
    expect(r.refused.map((x) => [x.gate, x.pair.components, x.component])).toEqual([
      ['hip_manifest_elsewhere', 'AB', 'B'], ['hip_manifest_elsewhere', 'Ba,Bb', 'Ba'],
    ]);
    expect(componentsOf(r.pairs).find((c) => c.component === 'Bb')?.hip?.value).toBe(HIP_B);
  });

  it('leaves a component another tier bound, and one whose system holds no manifest source', () => {
    expect(refuseCrosswalkHipsTheManifestPlaces(pairs('simbad_xid'), ix).refused).toEqual([]);
    const elsewhere = indices({ hipToGaia: new Map([[HIP_B, CROSSWALK]]), hipToManifestGaia: new Map([[HIP_B, '1']]) });
    expect(refuseCrosswalkHipsTheManifestPlaces(pairs('ccdm_hip'), elsewhere).refused).toEqual([]);
  });
});

describe('placeHipsOnHipparcosReference', () => {
  const OPH = '17153-2636';
  const A = '4109030160308320128';
  const B = '4109030160308317312';
  const C = '4109034455276324608';
  const HIP_OPH = 84405;
  const oph = (bSource: string = B) => [
    decomposed(wdsPair({ wdsId: OPH, components: 'AB' }), {
      primary: { gaiaSourceId: A, resolveVia: 'simbad_xid', hip: HIP_OPH, hd: 155885 },
      secondary: { gaiaSourceId: bSource, resolveVia: 'simbad_xid' },
    }),
    decomposed(wdsPair({ wdsId: OPH, components: 'AC' }), {
      primary: { gaiaSourceId: A, resolveVia: 'simbad_xid', hip: HIP_OPH, hd: 155885 },
      secondary: { gaiaSourceId: C, resolveVia: 'simbad_xid', hip: 84478, hd: 156026 },
    }),
  ];
  const reference = (letter: string, matchArcsec: number) => indices({
    hipToGaia: new Map([[HIP_OPH, B]]),
    hipMatchArcsec: new Map([[HIP_OPH, matchArcsec]]),
    hipReferenceComponent: new Map([[HIP_OPH, letter]]),
  });
  const labels = (pairs: readonly DecomposedPair[]) =>
    componentsOf(pairs).map((c) => `${c.component}:${c.hip?.value ?? '-'}:${c.hd ?? '-'}`);

  it('moves HIP 84405 and HD 155885 off 36 Oph A onto B, which Hipparcos names and Gaia matches at 0.015″', () => {
    const r = placeHipsOnHipparcosReference(oph(), reference('B', 0.0148));
    expect(labels(r.pairs)).toEqual(['A:-:-', 'B:84405:155885', 'A:-:-', 'C:84478:156026']);
    expect(r.refused.map((x) => [x.gate, x.pair.components, x.component, x.hip])).toEqual([
      ['hip_not_hipparcos_reference', 'AB', 'A', HIP_OPH], ['hip_not_hipparcos_reference', 'AC', 'A', HIP_OPH],
    ]);
  });

  it('leaves the HIP where the match is not tight, or Gaia gives the source to two letters', () => {
    expect(placeHipsOnHipparcosReference(oph(), reference('B', HIPPARCOS_REFERENCE_MATCH_ARCSEC)).refused).toEqual([]);
    expect(placeHipsOnHipparcosReference(oph(A), indices({
      hipToGaia: new Map([[HIP_OPH, A]]), hipMatchArcsec: new Map([[HIP_OPH, 0.01]]), hipReferenceComponent: new Map([[HIP_OPH, 'B']]),
    })).refused).toEqual([]);
  });

  it('throws rather than drop a HIP whose reference letter already holds another', () => {
    const clash = oph().map((p, i) => (i === 0 ? { ...p, secondary: { ...p.secondary, hip: { value: 1, origin: p.primary.hip!.origin } } } : p));
    expect(() => placeHipsOnHipparcosReference(clash, reference('B', 0.0148))).toThrow(/HIP 84405 arrives on a component holding HIP 1/);
  });

  it('drops B and Ba\'s copies of HIP 14194 and its HD while A, the reference letter, keeps them', () => {
    const SYS = '03030-0205';
    const A_SRC = '5186859453068675456';
    const B_SRC = '5186859453068675712';
    const copy = { hip: 14194, hd: 18975 };
    const pairs = [
      decomposed(wdsPair({ wdsId: SYS, components: 'AB' }), {
        primary: { gaiaSourceId: A_SRC, resolveVia: 'simbad_xid', ...copy },
        secondary: { gaiaSourceId: B_SRC, resolveVia: 'simbad_xid', ...copy },
      }),
      decomposed(wdsPair({ wdsId: SYS, components: 'Ba,Bb' }), {
        primary: { gaiaSourceId: B_SRC, resolveVia: 'simbad_xid', ...copy },
        secondary: { gaiaSourceId: B_SRC, resolveVia: 'position_pm' },
      }),
    ];
    const r = placeHipsOnHipparcosReference(pairs, indices({
      hipToGaia: new Map([[14194, A_SRC]]), hipMatchArcsec: new Map([[14194, 0.0007]]), hipReferenceComponent: new Map([[14194, 'A']]),
    }));
    expect(labels(r.pairs)).toEqual(['A:14194:18975', 'B:-:-', 'Ba:-:-', 'Bb:-:-']);
    expect(r.refused.map((x) => x.component)).toEqual(['B', 'Ba']);
  });

  it('leaves the HIP where a blend token holds the reference source', () => {
    const blend = [...oph(), decomposed(wdsPair({ wdsId: OPH, components: 'AB,C' }), {
      primary: { gaiaSourceId: B, resolveVia: 'simbad_xid' },
      secondary: { gaiaSourceId: C, resolveVia: 'simbad_xid' },
    })];
    expect(placeHipsOnHipparcosReference(blend, reference('B', 0.0148)).refused).toEqual([]);
  });

  it('leaves a HIP already on the reference letter', () => {
    expect(placeHipsOnHipparcosReference(oph(), indices({
      hipToGaia: new Map([[HIP_OPH, A]]), hipMatchArcsec: new Map([[HIP_OPH, 0.01]]), hipReferenceComponent: new Map([[HIP_OPH, 'A']]),
    })).refused).toEqual([]);
  });
});
