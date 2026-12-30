import { describe, expect, it } from 'vitest';

import { tycho2Row } from '../../tycho2-fixture';
import { printedMisfit, type PrintedFit } from './printed-fit-pure';

const entry = (tyc: string, vtMag: number, btMag: number, hip: number) =>
  [tyc, { ...tycho2Row(tyc, { raDeg: 0, decDeg: 0 }), vtMag, btMag, hip }] as const;
const evidence = { tycho2: new Map([entry('1-1-1', 8.4, 8.5, 1), entry('1-1-2', 9.0, 10.2, 2), entry('1-1-3', 8.5, 8.6, 3)]), wdsPrimaryHips: new Set([1]) };
const fit = (authority: PrintedFit['authority'], printed: string, to: string, off: string) => printedMisfit({ authority, printed, to, off }, evidence);

describe('printedMisfit', () => {
  it('hd_magnitude wants the brighter entry by the margin, and the nearer to the printed V', () => {
    expect(fit('hd_magnitude', '8.3', '1-1-1', '1-1-2')).toBeNull();
    expect(fit('hd_magnitude', '8.3', '1-1-1', '1-1-3')).toMatch(/not 0.13 brighter/);
    expect(fit('hd_magnitude', '9.1', '1-1-1', '1-1-2')).toMatch(/nearer VT 9/);
  });
  it('hd_spectral_type wants the entry on the type\'s side of the pair', () => {
    expect(fit('hd_spectral_type', 'A0', '1-1-1', '1-1-2')).toBeNull();
    expect(fit('hd_spectral_type', 'Nb', '1-1-1', '1-1-2')).toMatch(/does not suit Nb/);
    expect(fit('hd_spectral_type', 'G5', '1-1-1', '1-1-2')).toMatch(/no side/);
  });
  it('hd_combined_light wants the pair\'s light and WDS A', () => {
    expect(fit('hd_combined_light', '7.7', '1-1-1', '1-1-3')).toBeNull();
    expect(fit('hd_combined_light', '8.4', '1-1-1', '1-1-3')).toMatch(/not the pair's combined/);
    expect(fit('hd_combined_light', '7.7', '1-1-3', '1-1-1')).toMatch(/HIP 3 is not WDS A/);
  });
  it('an entry with no magnitude fits nothing', () => {
    expect(fit('hd_magnitude', '8.3', '9-9-9', '1-1-2')).not.toBeNull();
    expect(fit('hd_combined_light', '8.3', '9-9-9', '1-1-2')).not.toBeNull();
  });
});
