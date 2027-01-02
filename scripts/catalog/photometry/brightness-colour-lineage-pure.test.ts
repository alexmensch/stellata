import { describe, expect, it } from 'vitest';

import {
  BRIGHTNESS_COLOUR_CODES,
  brightnessColourLineageLines,
  brightnessColourLineageRows,
  brightnessColourSummary,
  type BrightnessColour,
} from './brightness-colour-lineage-pure';
import { PHOTOMETRY_REF } from './photometry-fixture';
import { GAIA_GSPC } from './colour-index/gspc-source';
import { HIP_PHOTOMETRY } from './hip-photometry-source';
import { GAIA_APSIS } from '../record/gaia-apsis-source';
import { GCVS } from '../parse/gcvs/gcvs-source';
import { GLIESE } from '../gliese-source';
import { TYCHO2 } from '../tycho2-source';
import { SIMBAD_SPTYPE } from '../spectral/simbad-sptype-source';
import { curatedSpectralValue } from '../spectral/spectral-resolve';
import { decodeLineageLine, foldStageLines, paramsOf } from '../lineage/lineage-row-pure';
import { SEEDED_BRANCH, seededCodeCheck } from '../lineage/count-block-fixture';
import { sourceRowRef, sourceRowRefText } from '../../util/sources/row-ref-pure';

const KEY = 'gaia-dr3-astrometry:1000';
const HIP_REF = sourceRowRef(HIP_PHOTOMETRY, 7);
const SIMBAD_REF = sourceRowRef(SIMBAD_SPTYPE, 42);
const OTHER_SIMBAD_REF = sourceRowRef(SIMBAD_SPTYPE, 43);
const APSIS_REF = sourceRowRef(GAIA_APSIS, '1000');
const GSPC_REF = sourceRowRef(GAIA_GSPC, '1000');
const GLIESE_REF = sourceRowRef(GLIESE, '423A');
const GCVS_REF = sourceRowRef(GCVS, 'R CrB');
const TYCHO2_REF = sourceRowRef(TYCHO2, '1-1-1');
const G2V = curatedSpectralValue('G2V', (m) => { throw new Error(m); });

const summary = (b: BrightnessColour) => brightnessColourLineageRows(b).map((r) => ({
  role: r.role, code: r.code.slice(`${BRIGHTNESS_COLOUR_CODES.stage}.`.length), params: paramsOf(r), evidence: r.evidence,
}));

describe('brightnessColourLineageRows', () => {
  it('writes the V cascade alone for a row a later placement step parked, refusals first', () => {
    expect(summary({
      kind: 'v-only', key: 'i259:9',
      v: { via: 'none', refusals: [{ tier: 'gaia_riello', reason: 'uncalibrated', ref: PHOTOMETRY_REF }] },
    })).toEqual([
      {
        role: 'refused', code: 'v.refused.uncalibrated', params: { tier: 'gaia_riello' },
        evidence: [sourceRowRefText(PHOTOMETRY_REF)],
      },
      { role: 'outcome', code: 'v.none', params: {}, evidence: [] },
    ]);
  });

  it('names the reading a dust-dimmed star took and each one dust had dimmed', () => {
    expect(summary({
      kind: 'v-only', key: 'i259:9',
      v: {
        via: 'gcvs_max', value: { vMag: 5.71 }, evidence: [GCVS_REF],
        refusals: [{ tier: 'printed_hip', reason: 'dimmed_by_dust', ref: HIP_REF }],
      },
    })).toEqual([
      { role: 'refused', code: 'v.refused.dimmed-by-dust', params: { tier: 'printed_hip' }, evidence: [sourceRowRefText(HIP_REF)] },
      { role: 'outcome', code: 'v.gcvs-max', params: {}, evidence: ['gcvs:R CrB'] },
    ]);
  });

  it('codes the printed Hipparcos V by why it answered', () => {
    const code = (brightestOfDustDimmed: boolean) => summary({
      kind: 'v-only', key: KEY, v: { via: 'printed_hip', value: { vMag: 9.24, brightestOfDustDimmed }, evidence: [HIP_REF], refusals: [] },
    }).map((r) => r.code);
    expect([code(false), code(true)]).toEqual([['v.printed-hip.gaia-not-applicable'], ['v.printed-hip.brightest-of-dust-dimmed']]);
  });

  it('writes every step of a shipped record, each citing its rows and never the origin row', () => {
    expect(summary({
      kind: 'shipped', key: KEY,
      v: {
        via: 'printed_hip', value: { vMag: 2.5, brightestOfDustDimmed: false }, evidence: [HIP_REF],
        refusals: [{ tier: 'gaia_riello', reason: 'colour_out_of_range', ref: PHOTOMETRY_REF }],
      },
      spectral: {
        via: 'simbad', value: { ...G2V, namespace: 'hip' }, evidence: [SIMBAD_REF],
        refusals: [{ tier: 'simbad', reason: 'gaia_id_contradicts', ref: OTHER_SIMBAD_REF, namespace: 'source_id' }],
      },
      ci: {
        via: 'spectral_derived', value: { bMinusV: 0.65 }, evidence: [SIMBAD_REF],
        refusals: [{ tier: 'gspc', reason: 'colour_out_of_range', ref: GSPC_REF }],
      },
      dust: { av: 0.123456, ciDereddened: false },
    })).toEqual([
      // The Gaia row IS the origin row here, so the refusal cites nothing else.
      { role: 'refused', code: 'v.refused.colour-out-of-range', params: { tier: 'gaia_riello' }, evidence: [] },
      { role: 'outcome', code: 'v.printed-hip.gaia-not-applicable', params: {}, evidence: [sourceRowRefText(HIP_REF)] },
      {
        role: 'refused', code: 'spectral.refused.gaia-id-contradicts',
        params: { tier: 'simbad', namespace: 'source_id' }, evidence: [sourceRowRefText(OTHER_SIMBAD_REF)],
      },
      { role: 'outcome', code: 'spectral.simbad.hip', params: {}, evidence: [sourceRowRefText(SIMBAD_REF)] },
      { role: 'refused', code: 'ci.refused.colour-out-of-range', params: { tier: 'gspc' }, evidence: [sourceRowRefText(GSPC_REF)] },
      { role: 'outcome', code: 'ci.spectral-derived', params: {}, evidence: [sourceRowRefText(SIMBAD_REF)] },
      { role: 'outcome', code: 'dust.edenhofer2024.absmag-only', params: { av: '0.1235' }, evidence: [] },
    ]);
  });

  it('names the de-reddened colour, and writes no dust row where no grid ran', () => {
    const shipped = (dust: { av: number; ciDereddened: boolean } | null): BrightnessColour => ({
      kind: 'shipped', key: KEY,
      v: { via: 'curated', value: { vMag: -26.74 }, evidence: [], refusals: [] },
      spectral: { via: 'gspspec', value: G2V, evidence: [APSIS_REF], refusals: [] },
      ci: {
        via: 'printed_hip_bv', value: { bMinusV: 0.65 }, evidence: [HIP_REF],
        refusals: [{ tier: 'gaia_relation', reason: 'uncalibrated', ref: PHOTOMETRY_REF }],
      },
      dust,
    });
    expect(summary(shipped({ av: 0, ciDereddened: true })).at(-1))
      .toEqual({ role: 'outcome', code: 'dust.edenhofer2024.absmag-and-ci', params: { av: '0.0000' }, evidence: [] });
    expect(summary(shipped(null)).map((r) => r.code)).toEqual([
      'v.curated', 'spectral.gspspec', 'ci.refused.uncalibrated', 'ci.printed-hip-bv',
    ]);
  });

  it('writes the outcome codes of a record nothing classifies or colours', () => {
    expect(summary({
      kind: 'shipped', key: KEY,
      v: { via: 'gliese', value: { vMag: 11 }, evidence: [GLIESE_REF], refusals: [] },
      spectral: {
        via: 'none',
        refusals: [{ tier: 'gspspec', reason: 'unclassifiable', ref: APSIS_REF }],
      },
      ci: {
        via: 'none',
        refusals: [{ tier: 'spectral_derived', reason: 'apsis_teff_renders', ref: APSIS_REF }],
      },
      dust: null,
    })).toEqual([
      { role: 'outcome', code: 'v.gliese', params: {}, evidence: [sourceRowRefText(GLIESE_REF)] },
      { role: 'refused', code: 'spectral.refused.unclassifiable', params: { tier: 'gspspec' }, evidence: [sourceRowRefText(APSIS_REF)] },
      { role: 'outcome', code: 'spectral.none', params: {}, evidence: [] },
      {
        role: 'refused', code: 'ci.refused.apsis-teff-renders', params: { tier: 'spectral_derived' },
        evidence: [sourceRowRefText(APSIS_REF)],
      },
      { role: 'outcome', code: 'ci.none', params: {}, evidence: [] },
    ]);
  });

  it('codes a Tycho-2 V by whether BT−VT sat inside the range the reduction is counted against', () => {
    const tycho2 = (outsideRange: boolean) => summary({
      kind: 'v-only', key: 'i259:9',
      v: { via: 'tycho2', value: { vMag: 9, outsideRange }, evidence: [TYCHO2_REF], refusals: [] },
    }).map((r) => r.code);
    expect(tycho2(false)).toEqual(['v.tycho2.inside-bt-vt-range']);
    expect(tycho2(true)).toEqual(['v.tycho2.outside-bt-vt-range']);
  });

  it('codes the Gaia relations by whether Tycho-2\'s colour was weighed in, with its share', () => {
    const codes = (tycho2Weight: number | null) => summary({
      kind: 'shipped', key: KEY,
      v: { via: 'gaia_riello', value: { vMag: 9, tycho2Weight }, evidence: [PHOTOMETRY_REF, TYCHO2_REF], refusals: [] },
      spectral: { via: 'gspspec', value: G2V, evidence: [APSIS_REF], refusals: [] },
      ci: { via: 'gaia_relation', value: { bMinusV: 0.5, tycho2Weight }, evidence: [TYCHO2_REF], refusals: [] },
      dust: null,
    }).map((r) => (r.params.tycho2_weight === undefined ? r.code : `${r.code} ${r.params.tycho2_weight}`));
    expect(codes(null)).toEqual(['v.gaia-riello.gaia-colour', 'spectral.gspspec', 'ci.gaia-relation.gaia-colour']);
    expect(codes(0.87654)).toEqual(['v.gaia-riello.combined-colour 0.877', 'spectral.gspspec', 'ci.gaia-relation.combined-colour 0.877']);
  });

  it('encodes its rows as stage lines that decode back', () => {
    const b: BrightnessColour = { kind: 'v-only', key: 'i259:9', v: { via: 'tycho2', value: { vMag: 9, outsideRange: false }, evidence: [TYCHO2_REF], refusals: [] } };
    const [line] = brightnessColourLineageLines(b);
    expect(decodeLineageLine(line)).toEqual(brightnessColourLineageRows(b)[0]);
    expect(decodeLineageLine(line).stage).toBe(BRIGHTNESS_COLOUR_CODES.stage);
  });
});

describe('the brightness-colour count block', () => {
  const tycho2 = (outsideRange: boolean): BrightnessColour => ({
    kind: 'v-only', key: 'i259:9',
    v: { via: 'tycho2', value: { vMag: 9, outsideRange }, evidence: [TYCHO2_REF], refusals: [] },
  });
  const shipped: BrightnessColour = {
    kind: 'shipped', key: KEY,
    v: { via: 'printed_hip', value: { vMag: 2.5, brightestOfDustDimmed: false }, evidence: [HIP_REF], refusals: [] },
    spectral: { via: 'simbad', value: { ...G2V, namespace: 'tyc' }, evidence: [SIMBAD_REF], refusals: [] },
    ci: { via: 'gspc', value: { bMinusV: 1.9 }, evidence: [GSPC_REF], refusals: [] },
    dust: null,
  };
  const lines = [tycho2(true), tycho2(false), shipped].flatMap(brightnessColourLineageLines);

  it('keys every live code, zeros included, and no retired one', () => {
    const counts = foldStageLines(BRIGHTNESS_COLOUR_CODES, lines);
    expect(Object.keys(counts)).toEqual(BRIGHTNESS_COLOUR_CODES.live);
    expect(counts).toMatchObject({
      'brightness-colour.v.tycho2.inside-bt-vt-range': 1,
      'brightness-colour.v.tycho2.outside-bt-vt-range': 1,
      'brightness-colour.spectral.simbad.tyc': 1,
      'brightness-colour.ci.refused.non-finite': 0,
    });
    expect(Object.keys(counts)).not.toContain('brightness-colour.v.tycho2');
    expect(Object.keys(counts)).not.toContain('brightness-colour.spectral.simbad');
  });

  it('logs the cascades from the block, the Tycho-2 and SIMBAD tiers summed over their codes', () => {
    const summaryLines = brightnessColourSummary(foldStageLines(BRIGHTNESS_COLOUR_CODES, lines)).split('\n');
    expect(summaryLines[0]).toContain('tycho2 2 (1 outside the counted BT−VT range)');
    expect(summaryLines[0]).toContain('gliese 0, gcvs_max 0, gcvs_middle 0, published 0, curated 0, none 0');
    expect(summaryLines[1]).toContain('gspc 1');
    expect(summaryLines[2]).toContain('SIMBAD 1 (100.0%; by source_id 0, HIP 0, TYC 1, GJ 0)');
  });

  it('a new code reaches the snapshot as a key, and fails the check until the snapshot is refreshed', () => {
    const { drift, refreshed } = seededCodeCheck(BRIGHTNESS_COLOUR_CODES, lines);
    expect(drift.drifted).toBe(true);
    expect(drift.report).toContain(`brightness-colour.${SEEDED_BRANCH}`);
    expect(refreshed.drifted).toBe(false);
  });
});
