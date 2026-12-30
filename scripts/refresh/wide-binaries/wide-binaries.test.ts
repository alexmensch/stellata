import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { declareOutputs } from '../../util/emit-artifacts';
import { REPO_ROOT } from '../../util/paths';
import { describePhasedPull, phaseQueries, type Ask } from '../pull/pull';
import { recordedTableCases } from '../pull/recorded-reply';
import { VIZIER } from '../pull/tap-pure';
import { bandPhase, CATALOG_ROWS, recnoBands, RECNO_BAND_ROWS, WIDE_BINARIES_TABLE, wideBinariesPull } from './wide-binaries-pure';

const OUTPUTS = declareOutputs({ pairs: 'wide_binaries.tsv' });
const SPOT_BAND = [807967, 807967] as const;

describe('the committed table', () => {
  const { scope } = bandPhase(SPOT_BAND);
  if (scope.kind !== 'whole-table' || scope.asu === undefined) throw new Error('no ASU form');
  recordedTableCases('pairs', DATA_FILES.wideBinaries, WIDE_BINARIES_TABLE, {
    stem: join(REPO_ROOT, 'scripts/refresh/wide-binaries/spot.cfa'), asu: scope.asu,
  });
});

describe('the record bands', () => {
  it('cover every record exactly once, the last clamped to the catalogue\'s size', () => {
    const bands = recnoBands();
    expect(bands[0][0]).toBe(1);
    expect(bands.at(-1)![1]).toBe(CATALOG_ROWS);
    expect(bands.slice(1).every(([lo], i) => lo === bands[i][1] + 1)).toBe(true);
    expect(bands.every(([lo, hi]) => hi - lo < RECNO_BAND_ROWS)).toBe(true);
  });

  it('ask one quoted range query per band, and the same range of CfA\'s ASU', () => {
    const phase = bandPhase([1, 50_000]);
    expect(phaseQueries(phase, undefined, VIZIER.quote)[0]).toContain('FROM "J/MNRAS/506/2269/catalog" WHERE "recno" BETWEEN 1 AND 50000');
    expect(phase.scope.kind === 'whole-table' && phase.scope.asu?.constraints).toEqual({ recno: '1..50000' });
  });
});

describe('the run', () => {
  const pull = wideBinariesPull(OUTPUTS, { bindable: new Set(['10', '9', '30']), requestFrom: [{ file: 'request.tsv', hint: 'h' }, { file: 'pull.tsv', hint: 'h' }] });
  const run = (first: readonly (readonly string[])[]) => {
    let asked = 0;
    const ask: Ask = async () => (asked++ === 0 ? first.map((row) => [...row]) : []);
    return pull.run(ask, () => {});
  };

  it('keeps a pair only where both sources are bindable, whatever its ratio', async () => {
    const { rows } = await run([['10', '9', '1e-08'], ['30', '10', '1.7'], ['10', '20', '0.01'], ['20', '9', '0.01']]);
    expect(rows.pairs).toEqual([['10', '9', '1e-08'], ['30', '10', '1.7']]);
  });

  it('fails a scan that did not see the whole catalogue', async () => {
    expect((await run([['10', '9', '1e-08']])).checks.map((c) => c.kind)).toEqual(['fail']);
  });

  it('describes a query per band and the bindable sources as its request', () => {
    const described = describePhasedPull(pull);
    expect(Object.keys(JSON.parse(described.query).phases)).toHaveLength(recnoBands().length);
    expect(described.request).toEqual(['10', '30', '9']);
  });
});
