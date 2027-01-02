import { describe, expect, it } from 'vitest';
import { makeStar } from '../../parse/star-fixture';
import { multiplesRow } from '../multiples-fixture';
import { parseStage6Offset } from '../placement/anchor-offset-pure';
import { SystemIndex } from './system-index';

describe('SystemIndex', () => {
  const primary = makeStar({ gaiaSourceId: '100', hip: 32349, x: 2.6 });
  const secondary = makeStar({ gaiaSourceId: '200', x: 2.6 });

  it('matches a cursor primary on HIP even with an unmatched Gaia source', () => {
    const index = new SystemIndex([], [primary, secondary]);
    expect(index.findExistingPrimary(multiplesRow({ gaiaSourceId: '999', hip: 32349, orbitRole: 'primary' }))).toBe(0);
  });

  it('takes the more canonical held primary as the root anchor, and groups rows per system', () => {
    const rows = [
      multiplesRow({ systemId: '00001+0001-AaAb', comp: 'Aa', orbitRole: 'primary', gaiaSourceId: '200' }),
      multiplesRow({ systemId: '00001+0001-AaAb', comp: 'Ab' }),
      multiplesRow({ systemId: '00001+0001-AB', comp: 'A', orbitRole: 'primary', gaiaSourceId: '100' }),
      multiplesRow({ systemId: '00001+0001-AB', comp: 'B' }),
    ];
    const index = new SystemIndex(rows, [primary, secondary]);
    expect(index.anchorOf({ systemId: '00001+0001-AB' })?.catalogIdx).toBe(0);
    expect([...index.groups.keys()]).toEqual(['00001+0001-AaAb', '00001+0001-AB']);
    expect(index.groups.get('00001+0001-AB')?.secondaries.map((r) => r.comp)).toEqual(['B']);
  });

  describe('where a component was measured', () => {
    const ROOT = '00001+0001';
    const row = (over: Parameters<typeof multiplesRow>[0]) => multiplesRow({ astrometryVia: 'gaia_2p', ...over, orbitRole: 'standalone', pairSource: null, systemId: `${ROOT}-_${over!.comp}` });
    const offset = (comp: string) => ({ anchorComp: 'A', anchorOffset: parseStage6Offset(comp, 'A', 4, 90) });

    it('is its held record over any row\'s own place, else the first measured row, never a lent place', () => {
      const index = new SystemIndex([
        row({ comp: 'A', gaiaSourceId: '100', x_pc: 7 }),
        row({ comp: 'B', x_pc: 8, astrometryVia: 'system_inherited' }), row({ comp: 'B', x_pc: 9 }), row({ comp: 'B', x_pc: 10 }),
        row({ comp: 'C', x_pc: 11, astrometryVia: 'system_inherited' }),
      ], [primary]);
      expect(index.componentPlace(ROOT, 'A')).toBe(primary);
      expect(index.componentPlace(ROOT, 'B')).toMatchObject({ x: 9 });
      expect(index.componentPlace(ROOT, 'C')).toBeNull();
      expect(index.componentPlace(null, 'A')).toBeNull();
    });

    it('frames the root on its anchor record, else its most canonical measured row with a reached offset', () => {
      const measured = [row({ comp: 'D', x_pc: 4, ...offset('D') }), row({ comp: 'C', x_pc: 3, ...offset('C') }), row({ comp: 'B', x_pc: 2 })];
      expect(new SystemIndex(measured, []).frameStar({ systemId: `${ROOT}-_B` })).toMatchObject({ row: { comp: 'C' }, at: { x: 3 } });
      const anchor = multiplesRow({ systemId: `${ROOT}-AB`, comp: 'A', orbitRole: 'primary', gaiaSourceId: '100' });
      expect(new SystemIndex([...measured, anchor], [primary]).frameStar({ systemId: `${ROOT}-_B` })).toEqual({ row: anchor, at: primary });
      expect(new SystemIndex([row({ comp: 'B', x_pc: 2 })], []).frameStar({ systemId: `${ROOT}-_B` })).toBeNull();
    });

    it('frames each system of an anchorless root on its own star', () => {
      const pair = (comps: string, near: string, far: string, distPc: number) => [near, far].map((comp, i) => multiplesRow({
        systemId: `${ROOT}-${comps}`, comp, orbitRole: i === 0 ? 'primary' : 'secondary', astrometryVia: 'gaia_2p', distPc, x_pc: distPc, ...offset(comp),
      }));
      const index = new SystemIndex([...pair('BC', 'B', 'C', 90), ...pair('DE', 'D', 'E', 400)], []);
      expect(index.frameStar({ systemId: `${ROOT}-BC` })).toMatchObject({ row: { comp: 'B' }, at: { x: 90 } });
      expect(index.frameStar({ systemId: `${ROOT}-DE` })).toMatchObject({ row: { comp: 'D' }, at: { x: 400 } });
    });
  });

  it('orders each pair after the pairs whose secondary its primary stands on, whatever the file order', () => {
    const root = '19456+1655';
    const pairRows = (comps: string, p: string, s: string) => [
      multiplesRow({ systemId: `${root}-${comps}`, comp: p, orbitRole: 'primary' }), multiplesRow({ systemId: `${root}-${comps}`, comp: s }),
    ];
    const rows = [...pairRows('Ca,Cb', 'Ca', 'Cb'), ...pairRows('BC', 'B', 'C'), ...pairRows('AB', 'A', 'B')];
    expect([...new SystemIndex(rows, []).groups.keys()]).toEqual([`${root}-AB`, `${root}-BC`, `${root}-Ca,Cb`]);
  });

  it('confirms a compound only from single letters resolved elsewhere in its root', () => {
    const rows = [
      multiplesRow({ systemId: '04153-0739-AB', comp: 'A', orbitRole: 'primary' }),
      multiplesRow({ systemId: '04153-0739-AB', comp: 'B' }),
      multiplesRow({ systemId: '04153-0739-BC', comp: 'B', orbitRole: 'primary' }),
      multiplesRow({ systemId: '04153-0739-BC', comp: 'C' }),
    ];
    const index = new SystemIndex(rows, []);
    expect(index.isUnresolvedCompound('BC', '04153-0739')).toBe(true);
    expect(index.isUnresolvedCompound('BD', '04153-0739')).toBe(false);
    expect(index.isUnresolvedCompound('Aa', '04153-0739')).toBe(false);
  });
});
