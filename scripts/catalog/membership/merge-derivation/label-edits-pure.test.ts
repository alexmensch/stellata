import { describe, expect, it } from 'vitest';

import { applyLabelEdits, derivedLabelEdits, withoutDepartedGjs } from './label-edits-pure';
import type { HolderCells, MergeDivergence, ShippedCells } from './merge-derivation-pure';
import { A, B, row, shippedAsIs } from './merge-links-fixture';

describe('derivedLabelEdits', () => {
  const record = (originKey: string, cells: Partial<ShippedCells>) => ({
    tyc: null, hip: null, hd: null, hdAlt: [], hr: null, hrAlt: [], gl: null, gaiaSourceId: null, originKey, ...cells,
  });
  const derivedOnly = (cell: 'hd' | 'hr' | 'gl', value: string, verdict: unknown) =>
    ({ kind: 'derived-only', cell, value, verdict }) as MergeDivergence;

  it('puts a fill on its record and a move on its record, off the one it leaves', () => {
    const edits = derivedLabelEdits([
      { key: 'a', divergence: derivedOnly('hd', '300', { fills: 'close-pair-uncontested' }) },
      { key: 'b', divergence: derivedOnly('gl', 'GJ 854', { moves: 'cns5-source', from: 'c' }) },
      { key: 'd', divergence: derivedOnly('hr', '9', { moves: 'v50-pair', from: 'e' }) },
      { key: 'a', divergence: derivedOnly('gl', 'GJ 1', { queued: 'no-rule', held: false }) },
      { key: 'f', divergence: derivedOnly('hd', '7', { disposed: 'issuer_record', from: 'g' }) },
      { key: 'a', divergence: derivedOnly('hd', '8', { disposed: 'undecided', queued: 'no-rule', held: true }) },
    ], [record('a', {}), record('b', {}), record('c', { gl: 'Gl 854' }), record('d', {}), record('e', { hr: 9, hrAlt: [10] }), record('f', {}), record('g', { hd: 7 })]);
    expect(Object.fromEntries(edits)).toEqual({
      a: [{ cell: 'hd', change: 'add', value: '300' }],
      f: [{ cell: 'hd', change: 'add', value: '7' }],
      g: [{ cell: 'hd', change: 'remove', value: '7' }],
      b: [{ cell: 'gl', change: 'add', value: 'GJ 854' }],
      c: [{ cell: 'gl', change: 'remove', value: 'GJ 854' }],
      d: [{ cell: 'hr', change: 'add', value: '9' }],
      e: [{ cell: 'hr', change: 'remove', value: '9' }],
    });
    expect(applyLabelEdits(record('e', { hr: 9, hrAlt: [10] }), edits.get('e')!, 'e')).toMatchObject({ hr: 10, hrAlt: [] });
  });

  it('replaces a renumbered GJ', () => {
    const edits = derivedLabelEdits(
      [{ key: 'a', divergence: { kind: 'renumbered', cell: 'gl', ships: 'Gl 508.1', value: 'GJ 9441', rule: 'cns5-hip' } }], [record('a', { gl: 'Gl 508.1' })],
    );
    expect(applyLabelEdits(record('a', { gl: 'Gl 508.1' }), edits.get('a')!, 'a').gl).toBe('GJ 9441');
  });

  it('changes only the edited cell, so a label attestation will drop is still there for it to drop', () => {
    const merged = record('a', { hd: 5, hdAlt: [6], hr: 7 });
    expect(applyLabelEdits(merged, [{ cell: 'gl', change: 'add', value: 'GJ 1' }], 'a'))
      .toEqual({ ...merged, gl: 'GJ 1' });
  });

  it('refuses a fill into a filled cell, and a move off a record not shipping the value', () => {
    expect(() => derivedLabelEdits([{ key: 'a', divergence: derivedOnly('hd', '300', { fills: 'close-pair-uncontested' }) }], [record('a', { hd: 5 })]))
      .toThrow(/a takes hd 300 into a cell it already fills/);
    expect(() => derivedLabelEdits([{ key: 'b', divergence: derivedOnly('gl', 'GJ 854', { moves: 'cns5-source', from: 'c' }) }], [record('b', {}), record('c', {})]))
      .toThrow(/moving gl GJ 854 off a record that does not ship it/);
    expect(() => derivedLabelEdits([
      { key: 'a', divergence: derivedOnly('hr', '9', { fills: 'v50-pair' }) },
      { key: 'b', divergence: derivedOnly('hr', '9', { fills: 'v50-pair' }) },
    ], [record('a', {}), record('b', {})])).toThrow(/hr 9 lands on both a and b/);
  });
});

describe('a departing GJ', () => {
  it('moves a departing GJ onto the entry it names, two records exchanging theirs included', () => {
    const at = (tyc: string, gl: string | null): HolderCells => ({ ...shippedAsIs(row({ tyc })), gl });
    const departure = (tyc: string, ships: string, onto: string | null) => ({
      key: `spine:${tyc}`,
      divergence: {
        kind: 'unlinked', cell: 'gl', witnessed: '', published: '', separations: [], verdict: { leaves: 'disposed', onto, ships },
      } as const satisfies MergeDivergence,
    });
    const swap = derivedLabelEdits([departure(A, 'GJ 5A', B), departure(B, 'GJ 5B', A)], [at(A, 'GJ 5A'), at(B, 'GJ 5B')]);
    expect(applyLabelEdits(at(A, 'GJ 5A'), swap.get(`spine:${A}`)!, 'a').gl).toBe('GJ 5B');
    expect(applyLabelEdits(at(B, 'GJ 5B'), swap.get(`spine:${B}`)!, 'b').gl).toBe('GJ 5A');
    expect([...derivedLabelEdits([departure(A, 'GJ 5A', null)], [at(A, 'GJ 5A')]).keys()]).toEqual([`spine:${A}`]);
    expect(() => derivedLabelEdits([departure(A, 'GJ 5A', B)], [at(A, 'GJ 5A')])).toThrow(/onto TYC 1-1-2, which 0/);
    expect(() => derivedLabelEdits([departure(A, 'GJ 5A', A)], [at(A, 'GJ 5A')])).toThrow(/label edit: gl GJ 5A moves onto TYC 1-1-1, the record it leaves/);
    expect(() => derivedLabelEdits([departure(A, 'GJ 5A', B)], [at(A, 'GJ 5A'), at(B, 'GJ 9')])).toThrow(/^label edit: .* already fills/);
  });

  it('frees a departed GJ for the additions only where no spine record takes it', () => {
    const left = (onto: string | null): MergeDivergence => ({
      kind: 'unlinked', cell: 'gl', witnessed: '', published: '', separations: [], verdict: { leaves: 'disposed', onto, ships: 'GJ 5A' },
    });
    const rows = [row({ tyc: A, gl: 'GJ 5A' }), row({ tyc: B, gl: 'GJ 5B' })];
    expect(withoutDepartedGjs(rows, [[left(null)], [left(A)]]).map((r) => r.gl)).toEqual(['', 'GJ 5B']);
  });
});
