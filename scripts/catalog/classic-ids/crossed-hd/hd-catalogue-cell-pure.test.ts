import { describe, expect, it } from 'vitest';

import { HENRY_DRAPER, parseHenryDraperTsv } from '../../henry-draper/henry-draper-source';
import { HENRY_DRAPER_HEADER } from '../../henry-draper/henry-draper-fixture';
import { hdCatalogueMismatch } from './hd-catalogue-cell-pure';

const CATALOGUE = parseHenryDraperTsv([
  HENRY_DRAPER_HEADER,
  '1\t\t1\t2\t7.7\t0\t\t8.7\t1\t\tK0\t4\t',
  '2\t\t1\t2\t30.0\t0\t\t30.0\t0\t\tNb\t\tR',
].join('\n'), HENRY_DRAPER);

describe('hdCatalogueMismatch', () => {
  it('passes the printed magnitude and type, and names what the catalogue prints instead', () => {
    expect(hdCatalogueMismatch({ hd: 1, authority: 'hd_magnitude', printed: '7.70' }, CATALOGUE)).toBeNull();
    expect(hdCatalogueMismatch({ hd: 1, authority: 'hd_spectral_type', printed: 'K0' }, CATALOGUE)).toBeNull();
    expect(hdCatalogueMismatch({ hd: 1, authority: 'hd_combined_light', printed: '8.7' }, CATALOGUE)).toBe('HD 1 prints V 7.7, not 8.7');
    expect(hdCatalogueMismatch({ hd: 1, authority: 'hd_spectral_type', printed: 'A0' }, CATALOGUE)).toBe('HD 1 prints type K0, not A0');
  });

  it('reads no magnitude off a word the catalogue prints in its place, nor off a number it lacks', () => {
    expect(hdCatalogueMismatch({ hd: 2, authority: 'hd_magnitude', printed: '30' }, CATALOGUE)).toBe('HD 2 prints no magnitude (variable), not 30');
    expect(hdCatalogueMismatch({ hd: 3, authority: 'hd_magnitude', printed: '8' }, CATALOGUE)).toBe('HD 3 is not in the catalogue');
  });
});
