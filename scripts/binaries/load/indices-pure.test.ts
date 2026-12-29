import { describe, expect, it } from 'vitest';

import { columnTable } from '../../util/tsv/table-pure';
import { buildMscLookup } from './msc-pure';
import { buildIndices, parseCcdmIndex, scrubAthygGaia, type IndexInputs } from './indices-pure';
import { FIXTURE, athygRow, gaia5pRow } from './load-fixture';
import type { AthygRow } from './athyg-pure';
import type { GaiaAstrometryRow } from '../../catalog/sources/gaia-astrometry-source';
import { emptyGlieseIndex } from '../../catalog/gliese-parse-pure';
import { emptySimbadValueIndex } from '../../catalog/simbad/simbad-values-parse';
import { astrometryMap, hip2At } from '../resolve/resolve-fixture';

function indices(over: Partial<IndexInputs> = {}) {
  return buildIndices({
    athyg: [], hip2: new Map(), hipToGaia: new Map(), hipMatchArcsec: new Map(), hipReferenceComponent: new Map(), hipToManifestGaia: new Map(), manifestHds: { bySource: new Map(), bySourcelessHip: new Map() }, manifestDesignations: { bySource: new Map(), byHip: new Map() }, manifestMotions: new Map(), manifestHips: new Set(),
    values: {
      directions: { gaiaAstrometry: over.srcToAstrometry ?? new Map(), hip2: over.hip2 ?? new Map(), nss: new Map(), tycho2: new Map(), cns5: new Map() },
      gliese: emptyGlieseIndex(), simbadValues: emptySimbadValueIndex(), excludedGaiaFits: new Set(),
    },
    tycToGaia: new Map(), srcToNss: new Map(),
    srcToAstrometry: new Map(), excludedSources: new Set(), ccdm: { hipToCcdm: new Map(), ccdmToHips: new Map(), rows: 0 },
    simbadWdsSpectra: new Map(), componentSptypeOverrides: new Map(), athygGaiaMagRejected: [],
    msc: buildMscLookup([], [], []),
    ...over,
  });
}

function withGate(athyg: AthygRow[], hipToGaia: Map<number, string>, astrometry: GaiaAstrometryRow[]) {
  const srcToAstrometry = astrometryMap(astrometry);
  const scrubbed = scrubAthygGaia(athyg, srcToAstrometry);
  return { scrubbed, idx: indices({ athyg: scrubbed.rows, hipToGaia, srcToAstrometry, athygGaiaMagRejected: scrubbed.rejected }) };
}

describe('buildIndices', () => {
  it('keeps every Hipparcos reference letter, with the gated cross-match and its distance only where both exist', () => {
    const offset = { rhoArcsec: 4.736, thetaDeg: 330 };
    const idx = indices({
      hipToGaia: new Map([[84405, '4109030160308317312'], [7, '70']]),
      hipMatchArcsec: new Map([[84405, 0.0148], [9, 0.5]]),
      hipReferenceComponent: new Map([[84405, { letter: 'B', offset }], [7, { letter: 'A', offset: null }], [9, { letter: 'A', offset: null }]]),
    });
    expect([...idx.hipparcosReference]).toEqual([
      [84405, { letter: 'B', offset, match: { source: '4109030160308317312', arcsec: 0.0148 } }],
      [7, { letter: 'A', offset: null, match: null }],
      [9, { letter: 'A', offset: null, match: null }],
    ]);
  });

  it('inverts the HIP cross-walk, a shared source keeping its first HIP', () => {
    expect(indices({ hipToGaia: new Map([[1, '100'], [2, '200']]) }).srcToHip).toEqual(new Map([['100', 1], ['200', 2]]));
    expect(indices({ hipToGaia: new Map([[1, '100'], [2, '100']]) }).srcToHip.get('100')).toBe(1);
  });
});

describe('motionlessSources', () => {
  const still = { ...gaia5pRow({ sourceId: '100' }), parallaxMas: null, parallaxErrorMas: null, pmraMasyr: null, pmdecMasyr: null };
  const motionOf = (over: Partial<IndexInputs>) => indices({
    srcToAstrometry: astrometryMap([still]), hipToGaia: new Map([[7, '100']]), hip2: hip2At({ hip: 7, ra: 10, dec: 0, pmRaMasyr: 50, pmDeMasyr: 0 }), ...over,
  }).motionlessSources.get('100')?.motion;

  it('takes a source no record binds to the HIP Gaia cross-walks to it', () => {
    expect(motionOf({})).toMatchObject({ pmRaMasyr: 50 });
  });

  it('never reads a HIP the manifest gives another star', () => {
    expect(motionOf({ manifestHips: new Set([7]) })).toBeNull();
  });
});

describe('parseCcdmIndex', () => {
  it('keys every HIP with a CCDM identifier and gathers its siblings (α Cen)', () => {
    const { hipToCcdm, ccdmToHips, rows } = parseCcdmIndex(columnTable(FIXTURE, [
      'HIP\tCCDM\tMultFlag', '71683\t14396-6050\t', '71681\t14396-6050\t', '70890\t14396-6050\t', '99999\t          \tO',
    ].join('\n')));
    expect(hipToCcdm.get(71683)).toBe('14396-6050');
    expect(ccdmToHips.get('14396-6050')).toEqual([71683, 71681, 70890]);
    expect(hipToCcdm.has(99999)).toBe(false);
    expect(rows).toBe(4);
  });
});

describe('the magnitude gate on HIP-anchored Gaia bindings', () => {
  it('rejects a cross-walk binding fainter than the star can be (Castor A)', () => {
    const { idx } = withGate([athygRow({ hip: 36850, vMag: 1.58 })], new Map([[36850, '892']]), [gaia5pRow({ sourceId: '892', gMag: 2.92 })]);
    expect(idx.hipToGaia.has(36850)).toBe(false);
    expect(idx.srcToHip.has('892')).toBe(false);
    expect(idx.xwalkMagRejected).toEqual([{ hip: 36850, sourceId: '892' }]);
  });

  it('keeps a binding inside the blend ceiling and a red star brighter in G', () => {
    const { idx } = withGate(
      [athygRow({ hip: 93506, vMag: 2.60 }), athygRow({ hip: 1, vMag: 8.0 })],
      new Map([[93506, '77'], [1, '5']]),
      [gaia5pRow({ sourceId: '77', gMag: 3.25 }), gaia5pRow({ sourceId: '5', gMag: 6.0 })],
    );
    expect(idx.hipToGaia).toEqual(new Map([[93506, '77'], [1, '5']]));
    expect(idx.xwalkMagRejected).toEqual([]);
  });

  it('trusts what it cannot weigh: no V, an unpulled source, no G', () => {
    const { idx } = withGate(
      [athygRow({ hip: 1 }), athygRow({ hip: 2, vMag: 5 }), athygRow({ hip: 3, vMag: 5 })],
      new Map([[1, '10'], [2, '20'], [3, '30']]),
      [gaia5pRow({ sourceId: '30', gMag: null })],
    );
    expect(idx.hipToGaia.size).toBe(3);
  });

  it('empties an AT-HYG gaia cell it refuses and keeps the bare HIP (α Cen B)', () => {
    const { idx, scrubbed } = withGate(
      [athygRow({ hip: 71681, gaia: '587', vMag: 1.35 })], new Map(), [gaia5pRow({ sourceId: '587', gMag: 20.95 })],
    );
    expect(scrubbed.rows[0].gaia).toBeNull();
    expect(idx.athygGaiaMagRejected).toEqual([{ hip: 71681, sourceId: '587' }]);
  });
});
