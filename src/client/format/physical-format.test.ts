import { describe, expect, it } from 'vitest';
import { RELIEF_BODIES } from '../../astro-core/baker-constants';
import {
  appMagCameraDisplay,
  coarseProvenance,
  formatEarthRadii,
  formatKm,
  formatMagnitude,
  formatSolarRadii,
  formatPeriod,
  formatVariability,
} from './physical-format';
import {
  isPairVariable, VAR_TYPE_ECLIPSING, VAR_TYPE_ELLIPSOIDAL, VAR_TYPE_MIRA, VAR_TYPE_UNKNOWN, VAR_TYPES,
} from '../../catalog-format/record/catalog-pure';

const INTRINSIC_VAR_TYPES = Object.values(VAR_TYPES).filter((code) => !isPairVariable(code));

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
  const value = (periodDays: number, amplitudeMag: number) =>
    formatVariability(VAR_TYPE_MIRA, Math.fround(periodDays), Math.fround(amplitudeMag), null)?.value;

  it.each([
    ['Alpha Circini', 0.004737, 0.03, 'Period 6.8 min · Δmag 0.03'],
    ['Gamma Equulei', 0.00868, 0.19, 'Period 12.5 min · Δmag 0.19'],
    ['Altair', 0.0634, 0.004, 'Period 1.5 h · Δmag 0.004'],
    ['a swing of exactly 0.01', 0.0542, 0.01, 'Period 1.3 h · Δmag 0.01'],
    ['RR Lyrae', 0.56686776, 1.06, 'Period 13.6 h · Δmag 1.06'],
    ['Delta Cephei', 5.366, 0.89, 'Period 5.37 d · Δmag 0.89'],
    ['Mira', 329, 8.5, 'Period 329 d · Δmag 8.50'],
    ['Epsilon Aurigae', 9884, 0.96, 'Period 27.1 yr · Δmag 0.96'],
  ])('%s', (_, periodDays, amplitudeMag, expected) => {
    expect(value(periodDays, amplitudeMag)).toBe(expected);
  });

  it('a period that rounds up to the next unit is written in it', () => {
    expect(value(59.97 / 1440, 1)).toBe('Period 1.0 h · Δmag 1.00');
    expect(value(23.97 / 24, 1)).toBe('Period 1.00 d · Δmag 1.00');
    expect(value(9.997, 1)).toBe('Period 10 d · Δmag 1.00');
    expect(value(365.2, 1)).toBe('Period 365 d · Δmag 1.00');
    expect(value(365.6, 1)).toBe('Period 1.0 yr · Δmag 1.00');
  });

  it('writes the longest orbits in years', () => {
    expect(formatPeriod(79.91 * 365.25)).toBe('79.9 yr');
  });

  it('labels each pair class by name and every other type "Variable"', () => {
    expect(formatVariability(VAR_TYPE_ECLIPSING, 2.867, 1.3, null)).toEqual({
      label: 'Eclipsing binary',
      value: 'Period 2.87 d · Δmag 1.30',
    });
    expect(formatVariability(VAR_TYPE_ELLIPSOIDAL, 4.0146, 0.1, null)).toEqual({
      label: 'Ellipsoidal variable',
      value: 'Period 4.01 d · Δmag 0.10',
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
