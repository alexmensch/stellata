import { describe, it, expect } from 'vitest';

import { parseHipPhotometryTsv, printedByHip } from './hip-photometry-parse-pure';
import { HIP_PHOTOMETRY as SOURCE } from './hip-photometry-source';
import { sourceRowRef } from '../../util/sources/row-ref-pure';
import { ascending } from '../../../src/astro-core/order-pure';

const FROM = { ...SOURCE, file: 'fixture.tsv', hint: 'h' };

describe('hip-photometry-parse-pure / parseHipPhotometryTsv', () => {
  const HIP_PHOTOMETRY = [
    'hip\tvmag\tbv\thd\tm_hip\ttheta\trho',
    '32349\t-1.440\t0.009\t48915\t\t\t',
    '71681\t1.330\t0.900\t\t\t\t',
    '84405\t4.330\t0.855\t155885\tBA\t330\t4.736',
    '99999\t\t1.100\t\t\t\t',
    '88888\t7.200\t\t\tA\t\t',
    '25\t\t\t\tAB\t\t',
    '0\t4.000\t0.500\t\t\t\t',
  ].join('\n');

  it('maps HIP to printed V, dropping null-V and non-positive HIP rows', () => {
    const { vmag } = parseHipPhotometryTsv(HIP_PHOTOMETRY, FROM);
    expect(vmag.get(32349)).toEqual({ value: -1.44, ref: sourceRowRef(FROM, 32349) });
    expect(vmag.get(71681)?.value).toBe(1.33);
    expect(vmag.has(99999)).toBe(false);
    expect(vmag.has(0)).toBe(false);
    expect(vmag.size).toBe(4);
  });

  it('maps HIP to printed B−V independently of V', () => {
    const { bv } = parseHipPhotometryTsv(HIP_PHOTOMETRY, FROM);
    expect(bv.get(32349)?.value).toBe(0.009);
    // A row with no V still contributes its colour, and vice versa — the
    // 1,281 null-B−V rows must not cost the V map an entry.
    expect(bv.get(99999)?.value).toBe(1.1);
    expect(bv.has(88888)).toBe(false);
    expect(bv.has(0)).toBe(false);
    expect(bv.size).toBe(4);
  });

  it('reads a value for a record HIP, and null for both kinds of miss', () => {
    const { bv } = parseHipPhotometryTsv(HIP_PHOTOMETRY, FROM);
    expect(printedByHip(bv, 32349)).toEqual({ value: 0.009, ref: sourceRowRef(FROM, 32349) });
    expect(printedByHip(bv, 88888)).toBeNull();
    expect(printedByHip(bv, null)).toBeNull();
  });

  it('lists every published HIP and HD, and pairs them where a row carries both', () => {
    const { hips, hds, hdByHip } = parseHipPhotometryTsv(HIP_PHOTOMETRY, FROM);
    expect([...hips].sort(ascending)).toEqual([0, 25, 32349, 71681, 84405, 88888, 99999]);
    expect([...hds]).toEqual([48915, 155885]);
    expect([...hdByHip]).toEqual([[32349, 48915], [84405, 155885]]);
  });

  it('reads the component a double-star entry\'s astrometry refers to, only where m_hip names two or more, with its measured offset', () => {
    const { referenceComponent } = parseHipPhotometryTsv(HIP_PHOTOMETRY, FROM);
    expect([...referenceComponent]).toEqual([
      [84405, { letter: 'B', offset: { rhoArcsec: 4.736, thetaDeg: 330 } }],
      [25, { letter: 'A', offset: null }],
    ]);
  });

  it('throws on an empty file rather than yielding an empty gate', () => {
    // An empty map would silently disable the binding gate, which is the
    // failure this parser exists to make loud.
    expect(() => parseHipPhotometryTsv('', FROM)).toThrow(/has no header row/);
  });
});
