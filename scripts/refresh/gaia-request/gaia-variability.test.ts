import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { EmissionRefused, declareOutputs } from '../../util/emit-artifacts';
import { runPhasedPull } from '../pull/pull';
import { QUIET_DEPS, recordedTableCases } from '../pull/recorded-reply';
import { textReply, type TapClientDeps } from '../pull/tap/tap-pure';
import { PERIOD_WRITTEN, SUMMARY_TABLE, variabilityPull } from './gaia-variability-pure';

/** Replies recorded from ARI on 2027-01-02, which writes a boolean 1/0, and its first line as ESA writes it. */
const SUMMARY_REPLY = [
  '1126344079477001344,8.404442,10.064874,8.841472,8.866386,7.759033,7.7736225,false,false,true,false,false,false',
  '6445351288172816000,11.8475485,12.841933,11.830994,13.134482,11.630242,12.389143,0,1,0,0,0,0',
  '6629467186007019648,11.435325,12.524968,11.498592,13.073097,10.640891,11.816713,1,0,0,0,0,0',
  '5443610673880147200,6.626298,6.981903,8.691356,9.860264,5.2346625,5.549876,0,0,0,1,0,0',
];

const PERIOD_REPLIES = [
  ['eclipsing_binary', DATA_FILES.gaiaVariEclipsingBinary, ['1126344079477001344,0.19083056384639902', '3126838656528601344,4.997905361615105']],
  ['long_period_variable', DATA_FILES.gaiaVariLongPeriodVariable, ['5443610673880147200,9.960290354858702E-4', '1000020398288501504,']],
  ['ms_oscillator', DATA_FILES.gaiaVariMsOscillator, ['1808904744629830144,0.10014259706494338', '5120140194142281984,24.99221709566029']],
  ['rotation_modulation', DATA_FILES.gaiaVariRotationModulation, ['2985736370827234688,0.3176026577567841', '6432154021906797184,48.55438328643808']],
] as const;

describe('summary', () => recordedTableCases('summary', DATA_FILES.gaiaVariSummary, SUMMARY_TABLE, SUMMARY_REPLY));
describe.each(PERIOD_REPLIES)('%s', (table, file, reply) => recordedTableCases(table, file, PERIOD_WRITTEN[table], reply));

describe('the variability pull', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'vari-')); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const SUMMARY = 'source_id,min_mag_g_fov,max_mag_g_fov,min_mag_bp,max_mag_bp,min_mag_rp,max_mag_rp,'
    + 'in_vari_cepheid,in_vari_rrlyrae,in_vari_eclipsing_binary,in_vari_long_period_variable,in_vari_ms_oscillator,in_vari_rotation_modulation\n';

  /** Source 1 is an eclipsing binary, 2 a Cepheid, 3 both an eclipsing binary and a rotator; every other id is steady. */
  const FLAGS: Readonly<Record<string, string>> = { 1: '0,0,1,0,0,0', 2: '1,0,0,0,0,0', 3: '0,0,1,0,0,1' };

  async function run(missing: readonly string[] = []) {
    const asked: string[] = [];
    const deps: TapClientDeps = {
      ...QUIET_DEPS,
      transport: async (_url, form) => {
        if (!form) return textReply(200, 'text/xml', '<capabilities/>');
        const adql = form.get('QUERY') ?? '';
        const [, column, table, list] = /^SELECT source_id, (\w+).* FROM gaiadr3\.(\w+) .*source_id IN \(([^)]*)\)$/.exec(adql) ?? [];
        asked.push(`${table}: ${list}`);
        const ids = list.split(', ');
        const body = table === 'vari_summary'
          ? SUMMARY + ids.filter((id) => id in FLAGS).map((id) => `${id},8,9,8,9,8,9,${FLAGS[id]}\n`).join('')
          : `source_id,${column}\n${ids.filter((id) => !missing.includes(id)).map((id) => `${id},0.5\n`).join('')}`;
        return textReply(200, 'text/csv', body);
      },
    };
    const names = ['summary', 'eclipsing_binary', 'long_period_variable', 'ms_oscillator', 'rotation_modulation', 'asked'] as const;
    const outputs = declareOutputs(Object.fromEntries(names.map((n) => [n, join(dir, `${n}.tsv`)])) as Record<(typeof names)[number], string>);
    const pull = { ...variabilityPull({ magnitude: async () => ['1', '2', '9'], request: [2n, 3n, 4n] }), outputs };
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(runPhasedPull(pull, deps)).rejects.toThrow(EmissionRefused);
    const refused = errors.mock.calls.join('\n');
    errors.mockRestore();
    return { asked, refused };
  }

  it('asks the request only for ids the magnitude pull lacks, and each period table only for the sources flagged in it', async () => {
    const { asked } = await run();
    expect(asked).toEqual(['vari_summary: 1, 2, 9', 'vari_summary: 3, 4', 'vari_eclipsing_binary: 1, 3', 'vari_rotation_modulation: 3']);
  });

  it('refuses a flagged source its table has no row for, and a leg outside its own band', async () => {
    const { refused } = await run(['3']);
    expect(refused).toContain('eclipsing_binary: 1 of 2 sources vari_summary flags have no row, first 3');
    expect(refused).toContain('summary request leg: 1 rows');
    expect(readdirSync(dir).filter((f) => f.endsWith('.tsv'))).toEqual([]);
  });

  it('states the magnitude bound its first leg is selected by', () => {
    expect(variabilityPull({ magnitude: async () => [], request: [] }).parameters).toEqual({ magnitudeFloor: 11 });
  });
});
