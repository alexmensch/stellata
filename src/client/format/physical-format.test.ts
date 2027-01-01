import { describe, expect, it } from 'vitest';
import { RELIEF_BODIES } from '../../astro-core/baker-constants';
import {
  appMagCameraDisplay,
  coarseProvenance,
  formatEarthRadii,
  formatKm,
  formatMagnitude,
  formatSolarRadii,
  formatVariability,
} from './physical-format';
import * as catalogRecord from '../../catalog-format/record/catalog-pure';

const { VAR_TYPE_ECLIPSING, VAR_TYPE_ELLIPSOIDAL, VAR_TYPE_MIRA, VAR_TYPE_RR_LYRAE, VAR_TYPE_UNKNOWN } = catalogRecord;

const INTRINSIC_VAR_TYPES = Object.entries(catalogRecord)
  .filter(([name]) => name.startsWith('VAR_TYPE_'))
  .map(([, code]) => code as number)
  .filter((code) => !catalogRecord.isPairVariable(code));

describe('formatSolarRadii', () => {
  it('widens precision as the value shrinks', () => {
    expect(formatSolarRadii(695.5)).toBe('696 R☉');
    expect(formatSolarRadii(2.362)).toBe('2.4 R☉');
    expect(formatSolarRadii(0.0084)).toBe('0.01 R☉');
  });
});

describe('formatEarthRadii', () => {
  it('keeps the km figure in parens', () => {
    expect(formatEarthRadii(71492)).toBe('11.2 R⊕ (71,492 km)');
    expect(formatEarthRadii(2439.7)).toBe('0.38 R⊕ (2,440 km)');
  });

  it("measures in Earth's model radius, so Earth reads exactly 1", () => {
    expect(formatEarthRadii(RELIEF_BODIES.earth.radiusKm)).toBe('1.00 R⊕ (6,378 km)');  });
});

describe('formatKm', () => {
  it('thousands-separates deterministically', () => {
    expect(formatKm(69911)).toBe('69,911');
    expect(formatKm(999)).toBe('999');
  });
});

describe('appMagCameraDisplay', () => {
  it('renders the signed value at any distance (equals absMag at 10 pc)', () => {
    expect(appMagCameraDisplay(0.58, 10)).toBe('+0.6');
    expect(appMagCameraDisplay(0.58, 1)).toBe('-4.4');
    expect(appMagCameraDisplay(0.58, 100)).toBe('+5.6');
  });

  it('the Sun from 1 AU reads -26.7 (the real solar apparent magnitude)', () => {
    expect(appMagCameraDisplay(4.83, 1 / 206264.80624709636)).toBe('-26.7');
  });

  it('renders "—" for degenerate distances', () => {
    expect(appMagCameraDisplay(0.58, 0)).toBe('—');
    expect(appMagCameraDisplay(0.58, NaN)).toBe('—');
  });
});

describe('formatVariability', () => {
  it('formats period + amplitude, day precision widening below 10d', () => {
    expect(formatVariability(VAR_TYPE_MIRA, 332, 7.6, null)?.value).toBe('Period 332d · Δmag 7.6');
    expect(formatVariability(VAR_TYPE_RR_LYRAE, 0.567, 1.0, null)?.value).toBe('Period 0.57d · Δmag 1.0');
  });

  it('labels each pair class by name and every other type "Variable"', () => {
    expect(formatVariability(VAR_TYPE_ECLIPSING, 2.867, 1.3, null)).toEqual({
      label: 'Eclipsing binary',
      value: 'Period 2.87d · Δmag 1.3',
    });
    expect(formatVariability(VAR_TYPE_ELLIPSOIDAL, 4.0146, 0.1, null)).toEqual({
      label: 'Ellipsoidal variable',
      value: 'Period 4.01d · Δmag 0.1',
    });
    expect(INTRINSIC_VAR_TYPES).toContain(VAR_TYPE_MIRA);
    for (const varType of INTRINSIC_VAR_TYPES) {
      expect(formatVariability(varType, 332, 7.6, null)?.label).toBe('Variable');
    }
  });

  it('ends with the eclipsing companion where one is known', () => {
    const alone = formatVariability(VAR_TYPE_ECLIPSING, 2.867, 1.3, null)!.value;
    expect(formatVariability(VAR_TYPE_ECLIPSING, 2.867, 1.3, 'Algol Aa2')?.value).toBe(`${alone} · with Algol Aa2`);
  });

  it('returns null for non-variables', () => {
    expect(formatVariability(VAR_TYPE_UNKNOWN, 0, 0, null)).toBeNull();
    expect(formatVariability(VAR_TYPE_MIRA, 332, 0, null)).toBeNull();
    expect(formatVariability(VAR_TYPE_ECLIPSING, 0, 0, null)).toBeNull();
  });
});

describe('formatMagnitude', () => {
  it('always carries an explicit sign', () => {
    expect(formatMagnitude(4.42)).toBe('+4.4');
    expect(formatMagnitude(-4.42)).toBe('-4.4');
    expect(formatMagnitude(0)).toBe('+0.0');
  });
});

describe('coarseProvenance', () => {
  it('lists each populated id source in fixed order', () => {
    expect(
      coarseProvenance({ gaiaSourceId: 123n, hip: 91262, hd: 172167, gl: 'Gl 721' }),
    ).toEqual(['Gaia DR3', 'Hipparcos', 'HD', 'Gliese']);
    expect(coarseProvenance({ hd: 1 })).toEqual(['HD']);
  });

  it('a synthetic promoted companion is known from WDS alone', () => {
    expect(
      coarseProvenance({ gaiaSourceId: 0n, syntheticCompanion: true }),
    ).toEqual(['WDS']);
  });

  it('no ids at all → Tycho-2 (the AT-HYG rows with no other identifiers)', () => {
    expect(coarseProvenance({ gaiaSourceId: 0n, hip: 0 })).toEqual(['Tycho-2']);
  });
});
