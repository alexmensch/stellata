import { describe, expect, it } from 'vitest';

import type { IdentityRow } from '../lineage/identity/identity-pure';
import {
  componentsOfBindingLineage, identityLookup, membershipLedgers, membershipLineageRow, multiplesComponentJoin, type MembershipOutcome,
} from './membership-lineage-pure';
import { paramsOf, type LineageRow } from '../lineage/lineage-row-pure';

const identity = (key: string, hip: string): IdentityRow =>
  ({ key, tyc: '', hip, hd: '', gl: '', gaia_source_id: '', designations: [] });

describe('identityLookup', () => {
  it('answers from the current build, reading the baseline only for a key the build lacks, once', () => {
    let reads = 0;
    const lookup = identityLookup([identity('i259:1', '10')], () => {
      reads++;
      return [identity('i259:1', '99'), identity('i259:2', '20')];
    });
    expect(lookup('i259:1')?.hip).toBe('10');
    expect(reads).toBe(0);
    expect(lookup('i259:2')?.hip).toBe('20');
    expect(lookup('i259:3')).toBeUndefined();
    expect(reads).toBe(1);
  });
});

describe('multiplesComponentJoin', () => {
  it('names the multiples components on the key\'s HIP, empty for a key with none', () => {
    const join = multiplesComponentJoin(
      identityLookup([identity('i259:1', '10'), identity('i259:2', '')], () => []),
      [{ systemId: '00057+4549', comp: 'A', hip: 10 }, { systemId: '00057+4549', comp: 'B', hip: 10 }],
    );
    expect(join.of('i259:1')).toBe('00057+4549/A|00057+4549/B');
    expect(join.of('i259:2')).toBe('');
    expect(join.of('i259:9')).toBe('');
  });
});

describe('componentsOfBindingLineage', () => {
  const row = (key: string, code: string, params: string): LineageRow =>
    ({ stage: 'component-binding', key, role: 'outcome', code, params, evidence: [] });

  it('reads each component binding a HIP, own or inherited, off its key and params', () => {
    expect(componentsOfBindingLineage([
      row('multiples:00057+4549-AB/A', 'component-binding.hip.own', '{"hip":"hip:10"}'),
      row('multiples:00057+4549-AB/B', 'component-binding.hip.inherited.partner', '{"from":"A","hip":"hip:10"}'),
      row('multiples:00057+4549-AB/B', 'component-binding.gaia.own', '{"gaia":"7"}'),
      row('multiples:00058+0000-AB/A', 'component-binding.hip.unbound', ''),
    ])).toEqual([
      { systemId: '00057+4549-AB', comp: 'A', hip: 10 },
      { systemId: '00057+4549-AB', comp: 'B', hip: 10 },
    ]);
  });
});

describe('a placement row', () => {
  const placement = { kind: 'placement', sourceId: '7', separationArcsec: 0.02, gMag: 7.008, vMag: null, over: null, refused: null } as const;

  it('omits the magnitudes and the displaced source it has none of', () => {
    const row = membershipLineageRow({ key: 'k', outcome: placement });
    expect(row.code).toBe('membership.binding.position-placement');
    expect(paramsOf(row)).toEqual({ source_id: '7', separation_arcsec: '0.020', g_mag: '7.008' });
  });

  it('names the gate on a refusal', () => {
    const row = membershipLineageRow({ key: 'k', outcome: { ...placement, over: '8', refused: 'mag' } });
    expect(row.code).toBe('membership.binding.position-placement-refused');
    expect(paramsOf(row)).toEqual({ source_id: '7', separation_arcsec: '0.020', g_mag: '7.008', over: '8', refused: 'mag' });
  });
});

describe('a cell with no value', () => {
  const review = {
    tyc: '', hip: '10', hd: '', hr: '', gl: '', derived_source_id: '', derived_via: '', candidates: 'hip:7', rejected: '7:mag',
    v_mag: '5.000', v_via: 'hip', derived_g: '', derived_simbad: '', identity_source_id: '7', identity_g: '8.000', identity_separation_arcsec: '',
  };
  const flip = { label: 'HIP 10', field: 'hd', spine: '', overlay: '5', applied: '', disposition: 'suppressed-collision' } as const;
  const written = (outcome: MembershipOutcome) => membershipLineageRow({ key: 'i259:1', outcome });
  const ledgersOf = (outcome: MembershipOutcome) => membershipLedgers([written(outcome)], new Map([['i259:1', identity('i259:1', '10')]]));
  const reviewParams = {
    hip: '10', candidates: 'hip:7', rejected: '7:mag', v_mag: '5.000', v_via: 'hip', identity_source_id: '7', identity_g: '8.000',
  };

  it('is left out of a binding, a witness and a seeded HD', () => {
    expect(paramsOf(written({ kind: 'binding', outcome: 'refused', sourceId: '', via: '', sourceLetters: '', hipLetters: 'W1:A' }))).toEqual({ hip_letters: 'W1:A' });
    expect(paramsOf(written({ kind: 'identity-witness', sourceId: '7', separationArcsec: null, gMag: null, vMag: 5 }))).toEqual({ source_id: '7', v_mag: '5.000' });
    expect(paramsOf(written({ kind: 'seed-hd', why: 'of-hip', hd: 5, holder: null }))).toEqual({ hd: '5' });
  });

  it('is left out of a queued row and empty in its ledger row', () => {
    const outcome = { kind: 'identity-queued', review, sourceLetters: '', hipLetters: '' } as const;
    expect(paramsOf(written(outcome))).toEqual(reviewParams);
    expect(ledgersOf(outcome).bindingReview).toEqual([{ ...review, verdict: 'unconfirmed' }]);
  });

  it('is left out of a disposition that ships none and empty in its ledger row', () => {
    const outcome = { kind: 'disposition', outcome: 'none', queue: 'settled', keep: '', basis: 'pair_component', review } as const;
    expect(paramsOf(written(outcome))).toEqual({ ...reviewParams, basis: 'pair_component' });
    expect(ledgersOf(outcome).bindingReview).toEqual([{ ...review, verdict: 'disposed' }]);
  });

  it('is left out of a label flip and empty in its ledger row', () => {
    const outcome = { kind: 'label-flip', flip } as const;
    expect(paramsOf(written(outcome))).toEqual({ label: 'HIP 10', overlay: '5' });
    expect(ledgersOf(outcome).flips).toEqual([{ sourceId: '', ...flip }]);
  });

  it('is left out of a listed V/70A row and empty in its ledger row', () => {
    const listed = { name: 'Gl 1', comp: '', reason: 'unidentified', evidence: '' } as const;
    expect(paramsOf(written({ kind: 'v70a-listed', ...listed }))).toEqual({ name: 'Gl 1' });
    expect(ledgersOf({ kind: 'v70a-listed', ...listed }).v70aListed).toEqual([listed]);
  });
});
