import { describe, expect, it } from 'vitest';

import { closePairHdVerdict, iv25HdSets, type ClosePairWitnesses } from './close-pair-hd-pure';

const TYC = '1-1-1';
const OWN = 7;

function witnesses(iv25: number[] | null, simbad: number[] | 'no-hd' | 'unasked', objectOfSource: number | null): ClosePairWitnesses {
  return {
    iv25Hds: (tyc) => (tyc === TYC && iv25 !== null ? new Set(iv25) : undefined),
    simbadTycHd: simbad === 'unasked' ? new Map() : new Map([[TYC, simbad === 'no-hd' ? simbad : { hdIdents: simbad.map(String), simbadOid: OWN, mainId: null }]]),
    simbadObjectOf: (s) => (s === 'S' && objectOfSource !== null ? objectOfSource : undefined),
  };
}

const record = (hd: number | null, tyc: string | null = TYC) => ({ tyc, gaiaSourceId: 'S', hd });

describe('iv25HdSets', () => {
  it('collects every row an n_hd=2 entry prints into one set', () => {
    const sets = iv25HdSets([{ tyc: TYC, hd: 1 }, { tyc: TYC, hd: 2 }, { tyc: '2-2-2', hd: 3 }]);
    expect([...sets.get(TYC)!]).toEqual([1, 2]);
    expect([...sets.get('2-2-2')!]).toEqual([3]);
  });
});

describe('closePairHdVerdict', () => {
  it('says an entry was never asked about where IV/25 prints another HD for it, and nothing where it prints the record\'s', () => {
    expect(closePairHdVerdict(record(2), witnesses([1], 'unasked', OWN))).toEqual({ kind: 'unasked' });
    expect(closePairHdVerdict(record(1), witnesses([1], 'unasked', OWN))).toEqual({ kind: 'unanswered' });
    expect(closePairHdVerdict(record(2), witnesses(null, 'unasked', OWN))).toEqual({ kind: 'unanswered' });
  });

  it('is unanswered without a Tycho entry or either TYC witness', () => {
    expect(closePairHdVerdict(record(1, null), witnesses([1], [1], OWN))).toEqual({ kind: 'unanswered' });
    expect(closePairHdVerdict(record(1), witnesses(null, [1], OWN))).toEqual({ kind: 'unanswered' });
    expect(closePairHdVerdict(record(1), witnesses([1], 'no-hd', OWN))).toEqual({ kind: 'unanswered' });
    expect(closePairHdVerdict(record(2), witnesses([1], 'no-hd', OWN))).toEqual({ kind: 'unanswered' });
  });

  it('splits where the TYC witnesses share no HD, whichever the record ships', () => {
    expect(closePairHdVerdict(record(1), witnesses([1], [2], OWN))).toEqual({ kind: 'split' });
  });

  it('leaves a row uncontested where either TYC witness names the shipped HD', () => {
    expect(closePairHdVerdict(record(1), witnesses([1], [1], 99))).toEqual({ kind: 'uncontested' });
    expect(closePairHdVerdict(record(2), witnesses([1, 2], [1], OWN))).toEqual({ kind: 'uncontested' });
  });

  it('moves a contested row only where the source is the TYC\'s own object', () => {
    expect(closePairHdVerdict(record(2), witnesses([1], [1], OWN))).toEqual({ kind: 'move', hd: 1 });
    expect(closePairHdVerdict(record(null), witnesses([1], [1], OWN))).toEqual({ kind: 'move', hd: 1 });
    expect(closePairHdVerdict(record(2), witnesses([1], [1], 99))).toEqual({ kind: 'refuse' });
    expect(closePairHdVerdict(record(2), witnesses([1], [1], null))).toEqual({ kind: 'source-silent' });
  });

  it('is ambiguous where the witnesses share two HDs, naming no one HD to move to', () => {
    expect(closePairHdVerdict(record(3), witnesses([1, 2], [1, 2], OWN))).toEqual({ kind: 'ambiguous' });
    expect(closePairHdVerdict(record(3), witnesses([1, 2], [1, 2], 99))).toEqual({ kind: 'refuse' });
  });
});
