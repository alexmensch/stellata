// Test-only builders for the Stage 1 row types.

import type { AthygRow } from './athyg-pure';
import { ATHYG_CLASSIC_IDS } from '../../catalog/spine/athyg-classic-ids-source';
import { GAIA_ASTROMETRY, type GaiaAstrometryRow } from '../../catalog/sources/gaia-astrometry-source';
import type { MscLookup, MscOrbitRow, MscSystemRow } from './msc-pure';
import { gaiaAstrometryRow } from '../../catalog/sources/gaia-astrometry-fixture';
import { groupRowRef, sourceRowRef } from '../../util/sources/row-ref-pure';
import { MSC_ORBITS } from './msc-source';

export const FIXTURE = { file: 'fixture/binaries.tsv', hint: 'h' } as const;

export function mscSystem(over: Partial<MscSystemRow> = {}): MscSystemRow {
  return {
    wdsId: '10000+0000', prim: 'A', sec: 'B', parent: '*', periodDays: null, obsType: '',
    vmag1: null, spt1: '', vmag2: null, spt2: '', masses: null,
    ...over,
  };
}

/** An MSC holding only what `over` names. */
export function mscLookup(over: Partial<MscLookup> = {}): MscLookup {
  return { orbitsByPair: new Map(), pairMags: new Map(), massesBySystem: new Map(), spectByComp: new Map(), nOrbitsUnmapped: 0, ...over };
}

/** Founded on its own key's group unless `over.origin` names another. */
export function mscOrbit(over: Partial<MscOrbitRow> = {}): MscOrbitRow {
  const fields = {
    wdsId: '10000+0000', syst: 'Aa,Ab', per: 6.0663, perUnit: 'd', t0: 40087.19, e: 0.25,
    a: null, nodeDeg: null, longpDeg: 31.4, inclDeg: null, velocities: null, note: '',
    ...over,
  };
  return { ...fields, origin: over.origin ?? groupRowRef(MSC_ORBITS, fields, [1]) };
}

export function athygRow(over: Partial<AthygRow> = {}): AthygRow {
  return {
    ref: sourceRowRef(ATHYG_CLASSIC_IDS, 1),
    hip: null, tyc: null, gaia: null, hd: null, raDeg: 0, decDeg: 0, xPc: 0, yPc: 0, zPc: 0,
    distPc: 1, vMag: null, absmag: 5, ci: null, spect: '', proper: '', pmRaMasyr: null, pmDecMasyr: null,
    ...over,
  };
}

/** A 5p row; `sourceId` keys its ref. */
export function gaia5pRow(
  { sourceId = '1', ...over }: Partial<GaiaAstrometryRow> & { readonly sourceId?: string } = {},
): GaiaAstrometryRow {
  return gaiaAstrometryRow({
    ref: sourceRowRef(GAIA_ASTROMETRY, sourceId), parallaxMas: 10, parallaxErrorMas: 0.05,
    pmraMasyr: 0, pmdecMasyr: 0, ruwe: 1.0, ipdFracMultiPeak: 0,
    ...over,
  });
}
