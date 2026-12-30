import { describe, expect, it } from 'vitest';
import { ARCSEC_TO_RAD, J2000_JD } from '../../../../src/astro-core/astronomy-constants';
import { evaluateOrbitOffsetPc } from '../../../../src/astro-core/binary-orbit-pure';
import { multiplesRow } from '../multiples-fixture';
import { parseStage6Offset } from './anchor-offset-pure';
import { measuredPlace, resolveEscapePosition, resolvePosition, type FrameStar, type PlaceSources, type ProjectionAnchor } from './placement';

const off = (pairOrigin: ProjectionAnchor | null, frame: FrameStar | null = null): PlaceSources => ({ pairOrigin, frame });
const ANCHOR = { x: 0, y: 0, z: 100 };
// At RA 0, Dec 0 the tangent plane's north is +z and its east +y.
const ON_EQUATOR = { x: 100, y: 0, z: 0 };

describe('resolvePosition', () => {
  it('takes an own per-component fit, else projects off the anchor record', () => {
    const primary = multiplesRow({ comp: 'A', orbitRole: 'primary', gaiaSourceId: '1' });
    const ownFit = multiplesRow({ gaiaSourceId: '2', x_pc: 1, y_pc: 2, z_pc: 3, distPc: 3.74 });
    expect(resolvePosition(ownFit, primary, off(ANCHOR))).toEqual({ x: 1, y: 2, z: 3, distPc: 3.74, witness: 'own-fit' });
    const north = resolvePosition(multiplesRow({ sepArcsec: 10, paDeg: 0 }), primary, off(ON_EQUATOR));
    const east = resolvePosition(multiplesRow({ sepArcsec: 10, paDeg: 90 }), primary, off(ON_EQUATOR));
    const offsetPc = 10 * ARCSEC_TO_RAD * 100;
    expect(north).toMatchObject({ x: 100, y: 0 });
    expect(north).toHaveProperty('z', expect.closeTo(offsetPc, 12));
    expect(east).toHaveProperty('y', expect.closeTo(offsetPc, 12));
    expect(east).toHaveProperty('z', expect.closeTo(0, 12));
  });

  it('projects a position-only Gaia row, whose depth is another catalogue\'s', () => {
    const primary = multiplesRow({ comp: 'A', orbitRole: 'primary', gaiaSourceId: '1' });
    const own = multiplesRow({ astrometryVia: 'gaia_2p', gaiaSourceId: '2', x_pc: 1, y_pc: 2, z_pc: 3, distPc: 3.74, sepArcsec: 10, paDeg: 0 });
    expect(resolvePosition(own, primary, off(ON_EQUATOR))).toMatchObject({ x: 100, y: 0 });
  });

  it('refuses a projection past the tidal limit, and a sub-resolution pair with no renderable orbit', () => {
    expect(resolvePosition(multiplesRow({ sepArcsec: 3600, paDeg: 0 }), null, off(ANCHOR))).toBe('beyond-tidal');
    expect(resolvePosition(multiplesRow({ sepArcsec: 0 }), null, off(ANCHOR))).toBe('no-position');
  });
});

describe('resolvePosition, off what it was measured from', () => {
  const primary = multiplesRow({ comp: 'B', orbitRole: 'primary', astrometryVia: 'system_inherited' });
  const ORBIT = { orbitVia: 'orb6', aVia: 'catalog', pDays: 3650, tJd: 2451000, e: 0.3, aAU: 12, iRad: 1.1, omegaRad: 0.4, OmegaRad: 2, q: 0.4 } as const;
  const elements = { P: 3650, T: 2451000, e: 0.3, a: 12, i: 1.1, omega: 0.4, Omega: 2, q: 0.4 };
  const offsetOf = (row: ReturnType<typeof multiplesRow>) => {
    const placed = resolvePosition(row, primary, off(ON_EQUATOR));
    if (typeof placed === 'string') throw new Error('not placed');
    return { witness: placed.witness, d: [placed.x - ON_EQUATOR.x, placed.y, placed.z] };
  };

  it.each([
    ['a measured separation', { sepArcsec: 0.5, paDeg: 90, sepPaEpochJd: 2455000 }, 1, 2455000],
    ['an unresolved pair', { sepArcsec: 0, paDeg: 0 }, 1, J2000_JD],
    ['a pair with no inclination', { sepArcsec: null, iRad: null }, 2, J2000_JD],
  ] as const)('places an orbit pair at R, in 3D, over %s', (_, cells, tier, jd) => {
    const { witness, d } = offsetOf(multiplesRow({ comp: 'C', ...ORBIT, ...cells }));
    const r = evaluateOrbitOffsetPc({ ...elements, i: tier === 1 ? 1.1 : 0 }, tier, jd, ON_EQUATOR);
    expect(witness).toBe('orbit');
    [r.x, r.y, r.z].forEach((v, i) => { expect(d[i]).toBeCloseTo(v, 12); });
  });

  it.each([
    ['whose size was estimated', { aVia: 'kepler_mass_estimate' }],
    ['no resolved position went into', { orbitVia: 'orb6_spectroscopic' }],
    ['from Gaia\'s non-single-star fits', { orbitVia: 'gaia_nss', iRad: null }],
  ] as const)('places a pair by its WDS separation over an orbit %s, and by that orbit without one', (_, cells) => {
    const row = { comp: 'C', ...ORBIT, ...cells, paDeg: 90 };
    const { witness, d } = offsetOf(multiplesRow({ ...row, sepArcsec: 6 }));
    expect(witness).toBe('wds-pair');
    expect(d[1]).toBeCloseTo(6 * ARCSEC_TO_RAD * 100, 12);
    expect(offsetOf(multiplesRow({ ...row, sepArcsec: 0 })).witness).toBe('orbit');
    expect(offsetOf(multiplesRow({ ...row, sepArcsec: null })).witness).toBe('orbit');
  });

  it('keeps an own fit over the orbit', () => {
    const own = multiplesRow({ comp: 'C', gaiaSourceId: '2', x_pc: 1, y_pc: 2, z_pc: 3, distPc: 3.74, ...ORBIT });
    expect(resolvePosition(own, primary, off(ON_EQUATOR))).toMatchObject({ x: 1, witness: 'own-fit' });
  });

  it('re-bases its own offset where the pair\'s primary has no place, and is not placed without one', () => {
    const at = (comp: string, sep: number | null) => multiplesRow({
      comp, astrometryVia: 'system_inherited', anchorComp: 'A', anchorOffset: parseStage6Offset(comp, 'A', sep, sep === null ? null : 90), sepArcsec: 3, paDeg: 0,
    });
    const frame = { row: at('B', 4), at: ON_EQUATOR };
    const placed = resolvePosition(at('D', 10), primary, off(null, frame));
    expect(placed).toMatchObject({ witness: 'root-offset' });
    expect(placed).toHaveProperty('y', expect.closeTo(6 * ARCSEC_TO_RAD * 100, 12));
    const nss = multiplesRow({ comp: 'D', gaiaSourceId: '2', astrometryVia: 'gaia_nss_systemic', x_pc: 1, y_pc: 2, z_pc: 3, distPc: 3.74 });
    expect(resolvePosition(nss, primary, off(null, frame))).toMatchObject({ x: 1, witness: 'own-fit' });
    expect(resolvePosition(multiplesRow({ comp: 'D' }), primary, off(null))).toBe('no-measured-place');
    expect(resolvePosition(at('D', null), primary, off(null, frame))).toBe('no-measured-place');
    expect(resolvePosition(at('D', 10), primary, off(null))).toBe('no-measured-place');
  });
});

describe('measuredPlace', () => {
  it('is the row\'s own place, and none for one lent its system\'s or reached through another star\'s identifiers', () => {
    expect(measuredPlace(multiplesRow({ astrometryVia: 'gaia_2p', x_pc: 1, y_pc: 2, z_pc: 3, distPc: 3.74 }))).toEqual({ x: 1, y: 2, z: 3, distPc: 3.74 });
    expect(measuredPlace(multiplesRow({ astrometryVia: 'system_inherited' }))).toBeNull();
    expect(measuredPlace(multiplesRow({ x_pc: null }))).toBeNull();
    expect(measuredPlace(multiplesRow({ gaiaSourceId: '1', gaiaOrigin: { kind: 'inherited', how: 'blend', from: 'A' } }))).toBeNull();
  });
});

describe('resolveEscapePosition', () => {
  it('projects a re-based Stage 6 offset off the root anchor, and places nothing without one', () => {
    const anchorRow = multiplesRow({ comp: 'A', orbitRole: 'primary', anchorComp: 'A' });
    const reached = multiplesRow({
      comp: 'B', orbitRole: 'primary', anchorComp: 'A', anchorOffset: parseStage6Offset('B', 'A', 3.5, 114),
    });
    const placed = resolveEscapePosition(reached, { row: anchorRow, at: ON_EQUATOR });
    const pa = 114 * Math.PI / 180;
    expect(placed).toHaveProperty('y', expect.closeTo(3.5 * Math.sin(pa) * ARCSEC_TO_RAD * 100, 12));
    expect(placed).toHaveProperty('z', expect.closeTo(3.5 * Math.cos(pa) * ARCSEC_TO_RAD * 100, 12));
    expect(resolveEscapePosition(multiplesRow({ comp: 'B', orbitRole: 'primary', anchorComp: 'A' }), { row: anchorRow, at: ANCHOR })).toBeNull();
  });
});
