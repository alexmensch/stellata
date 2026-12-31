import { describe, expect, it } from 'vitest';
import { evidence } from './evidence-fixture';
import { CHANCE_ALIGNMENT_RATIO_MAX, parseWideBinaries, wideBinaryTestimony } from './wide-binary-pure';

const table = (...rows: string[]) => parseWideBinaries(
  `${['source_id_1\tsource_id_2\tchance_alignment_ratio', ...rows].join('\n')}\n`, { file: 'wide.tsv', hint: 're-pull' }, new Set(['98', '99', '100']),
);
const ask = (primaryGaia: string | null, secondaryGaia: string | null, ratio: number) =>
  wideBinaryTestimony(evidence({ primaryGaia, secondaryGaia, wideBinaries: table(`100\t99\t${ratio}`) }));

describe('wideBinaryTestimony', () => {
  it('keeps a listed pair under the ratio, whichever side is named first', () => {
    expect(ask('100', '99', 0.09)).toBe('physical');
    expect(ask('99', '100', 0.09)).toBe('physical');
  });

  it('is silent at the ratio, for an unlisted pair and for a side with no source', () => {
    expect(ask('100', '99', CHANCE_ALIGNMENT_RATIO_MAX)).toBe('silent');
    expect(ask('100', '98', 0.01)).toBe('silent');
    expect(ask('100', null, 0.01)).toBe('silent');
    expect(ask(null, '99', 0.01)).toBe('silent');
  });
});

it('leaves out a pair with a source it was not read for, and throws when asked about one', () => {
  const read = table('100\t99\t0.1', '100\t7\t0.2');
  expect(read.get('100|99')).toBe(0.1);
  expect(() => read.get('100|7')).toThrow('100|7 names a source it was not read for');
});

it('refuses a table listing one pair twice, in either order', () => {
  expect(() => table('100\t99\t0.1', '99\t100\t0.2')).toThrow(/99\|100|100\|99/);
});
