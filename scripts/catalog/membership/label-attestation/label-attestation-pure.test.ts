import { describe, expect, it } from 'vitest';

import { glieseTsv } from '../../gliese-fixture';
import { parseGlieseTsv } from '../../gliese-parse-pure';
import { GLIESE } from '../../gliese-source';
import { indexPrimaries } from '../../primaries/primaries-index-pure';
import { primaryTables } from '../../primaries/primaries-tables-fixture';
import { tycho2Row } from '../../tycho2-fixture';
import { attestIdentifiers, type Identifiers } from './label-attestation-pure';

const tables = primaryTables({
  iv25: [
    { tyc: '1-1-1', hd: 100001, nHd: 1, nTyc: 1, statedBy: 'iv25' },
    { tyc: '1-1-2', hd: 100002, nHd: 1, nTyc: 1, statedBy: 'hd_rekeyed' },
  ],
  v50: [{ hr: 1, hd: 100001, name: null }, { hr: 50, hd: 123456, name: null }],
  cns5: [{ cns5: 1, gj: '551.0', gjComp: null, gaiaSourceId: '555', hip: null, astrometry: null }],
  gliese: parseGlieseTsv(glieseTsv('NN 3001\t\t12.1\t\t\t\t\t\t', 'Gl 165\tAB\t9.0\t\t\t\t\t\t'), GLIESE),
  hipI239: new Set([10]),
  hdI239: new Set([330122]),
  tycho2: new Map([['1-1-1', tycho2Row('1-1-1', { vtMag: 8.5, hip: 10 })]]),
});
const idx = indexPrimaries(tables);
const attest = (ids: Partial<Identifiers>) =>
  attestIdentifiers({ tyc: null, hip: null, hd: null, hr: null, gl: null, ...ids }, tables, idx);

describe('attestIdentifiers', () => {
  it('names the primary behind every cell of a fully attested row', () => {
    expect(attest({ tyc: '1-1-1', hip: 10, hd: 100001, hr: 1 })).toEqual({
      attestation: { hd: 'iv25', hr: 'v50', hip: 'i239', gl: null, tyc: 'tycho2' },
      unattested: [],
    });
  });

  it('lists a carried cell no primary publishes, and no empty one', () => {
    expect(attest({ hd: 77777, hr: 999 }).unattested).toEqual(['hd', 'hr']);
    expect(attest({}).unattested).toEqual([]);
  });

  it('attests a Gliese cell through CNS5 first, then V/70A, folding CNS5\'s trailing .0', () => {
    expect(attest({ gl: 'Gl 551' }).attestation.gl).toBe('cns5');
    expect(attest({ gl: 'GJ 3001' }).attestation.gl).toBe('v70a');
    expect(attest({ gl: 'Gl 165A' }).attestation.gl).toBe('v70a');
  });

  it('names the correction, not IV/25, behind an HD a curated row states', () => {
    expect(attest({ hd: 100002 }).attestation.hd).toBe('hd_rekeyed');
  });

  it('attests an HD IV/25 lacks by V/50, then by I/239\'s own HD column', () => {
    expect(attest({ hd: 123456 }).attestation.hd).toBe('v50');
    expect(attest({ hd: 330122 }).attestation.hd).toBe('i239');
  });
});
