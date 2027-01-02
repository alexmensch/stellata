import { describe, expect, it } from 'vitest';

import { orb6Entry } from '../../wds/wds-fixture';
import { ORB6 } from '../../wds/orb6-source';
import { parseOrb6 } from '../../wds/wds-pure';
import { orb6Periods } from './orb6-periods-pure';

const LINE = '073435.86+315317.8 07346+3153 STF1110AB       6175  60178  36850   1.93   2.97    459.1     y   2.3        6.722  a  0.021   115.107    0.060   41.304     0.085   1959.59    y   0.021    0.3382   0.0023   251.84     0.38   2000 2021 3 n CIA2022d wds07346+3153r.png';
const PERIOD = '    459.1     y';
const printing = (cell: string): string => LINE.replace(PERIOD, cell);
const STF1110 = '07346+3153 STF1110 AB CIA2022d';
const periodsOf = (...lines: readonly string[]) => (
  orb6Periods(parseOrb6(`${lines.join('\n')}\n`, { ...ORB6, file: 'fixture/orb6.txt' }).entries));

describe('orb6Periods', () => {
  it.each([['    459.1     y', '459.1 y'], ['    290.0     y', '290.0 y'], ['    761.      y', '761. y']])('reads %j as ORB6 prints it', (cell, printed) => {
    expect(periodsOf(printing(cell))(STF1110)).toEqual([printed]);
  });

  it('reads a blank period as a cell that prints nothing', () => {
    const filled = Array.from({ length: 19 }, () => LINE);
    const blank = printing('              y').replace('CIA2022d', 'Nul2022 ');
    expect(periodsOf(...filled, blank)('07346+3153 STF1110 AB Nul2022')).toEqual([]);
  });

  it('names an orbit with no components by the rest, and tells two orbits of one pair apart by their work', () => {
    const periods = orb6Periods([
      orb6Entry({ wdsId: '1+1', discoverer: 'TST  1', components: '', ref: 'A2020', pPrinted: '1.0 y' }),
      orb6Entry({ wdsId: '1+1', discoverer: 'TST  1', components: 'AB', ref: 'A2020', pPrinted: '2.0 y' }),
      orb6Entry({ wdsId: '1+1', discoverer: 'TST  1', components: 'AB', ref: 'B2021', pPrinted: '3.0 y' }),
    ]);
    expect(['1+1 TST 1 A2020', '1+1 TST 1 AB A2020', '1+1 TST 1 AB B2021'].map(periods)).toEqual([['1.0 y'], ['2.0 y'], ['3.0 y']]);
  });
});
