import { describe, expect, it } from 'vitest';
import type { WgsnNameRow } from '../../catalog/naming/wgsn-index-pure';
import { inheritedFrom } from '../multiples-record-pure';
import { resolved } from '../resolve/resolve-fixture';
import { approvedNamesByHip, componentName } from './component-name-pure';

const nameRow = (name: string, hip: number | null): WgsnNameRow => ({
  name, aliases: [], hip, hipComponent: null, hr: null, hd: null, hdComponent: null, vmag: null, source: 'nec', srcId: name,
});

describe('componentName', () => {
  const names = approvedNamesByHip([nameRow('Albireo A', 95947), nameRow('Albireo', 95947), nameRow('Mizar', 65378), nameRow('Kaewkosin', null)]);

  it('is the approved name on the component\'s own HIP, bare over lettered', () => {
    expect(componentName(resolved({ hip: 95947 }), names)).toBe('Albireo');
    expect(componentName(resolved({ hip: 65378 }), names)).toBe('Mizar');
  });

  it('is empty on a HIP copied from a sibling, on one no name keys, and without one', () => {
    expect(componentName(resolved({ component: 'B', hip: 65378, hipOrigin: inheritedFrom('A', 'partner') }), names)).toBe('');
    expect(componentName(resolved({ hip: 1 }), names)).toBe('');
    expect(componentName(resolved(), names)).toBe('');
  });
});
