import { describe, expect, it } from 'vitest';

import { HENRY_DRAPER, parseHenryDraperTsv } from '../../henry-draper/henry-draper-source';
import { henryDraperTsv } from '../../henry-draper/henry-draper-fixture';
import { checkHdCell, type HdCellCheck } from './hd-catalogue-cell-pure';

const CATALOGUE = parseHenryDraperTsv(henryDraperTsv(
  '1\t\t1\t2\t7.7\t0\t\t8.7\t1\t\tK0\t4\t',
  '4\t\t1\t2\t8.9\t1\t\t8.9\t0\t\tA2\t\t',
  '5\t\t1\t2\t7.4\t0\tC\t7.4\t0\tC\tA2\t\t',
  '2\t\t1\t2\t30.0\t0\t\t30.0\t0\t\tNb\t\tR',
), HENRY_DRAPER);

const check = (hd: number, authority: Parameters<typeof checkHdCell>[0]['authority'], printed: string): HdCellCheck => checkHdCell({ hd, authority, printed }, CATALOGUE);
const mismatch = (why: string): HdCellCheck => ({ kind: 'mismatch', why });

describe('checkHdCell', () => {
  it('passes the printed magnitude and type, and names what the catalogue prints instead', () => {
    expect(check(1, 'hd_magnitude', '7.70')).toEqual({ kind: 'agrees' });
    expect(check(1, 'hd_spectral_type', 'K0')).toEqual({ kind: 'agrees' });
    expect(check(1, 'hd_combined_light', '8.7')).toEqual(mismatch('HD 1 prints V 7.7, not 8.7'));
    expect(check(1, 'hd_spectral_type', 'A0')).toEqual(mismatch('HD 1 prints type K0, not A0'));
  });

  it('reads no magnitude off a word the catalogue prints in its place, nor off a number it lacks', () => {
    expect(check(2, 'hd_magnitude', '30')).toEqual(mismatch('HD 2 prints no magnitude (variable), not 30'));
    expect(check(3, 'hd_magnitude', '8')).toEqual(mismatch('HD 3 is not in the catalogue'));
  });

  it('tells a computed magnitude from a measured one, and refuses a pair\'s combined light as one star\'s', () => {
    expect(check(4, 'hd_magnitude', '8.9')).toEqual({ kind: 'agrees_computed' });
    expect(check(5, 'hd_combined_light', '7.4')).toEqual({ kind: 'agrees' });
    expect(check(5, 'hd_magnitude', '7.4')).toEqual(mismatch('HD 5 prints V 7.4 for two entries combined, which is no one star\'s'));
  });
});
