import { describe, expect, it } from 'vitest';

import type { Erratum } from './erratum-pure';
import { buildRegister, type HeldCells } from './register-pure';
import { draftReport } from './report-pure';
import type { Verdict } from './verdicts-pure';

const PAPERS = new Map([['esa1997', 'ESA 1997'], ['fabricius2002a', 'Fabricius 2002a'], ['wenger2000', 'Wenger 2000']]);
const erratum = (catalogue: 'iv25' | 'simbad', e: Partial<Pick<Erratum, 'printed' | 'statedIn'>> = {}): Erratum => ({
  catalogue, object: 'TYC 1-1-1', column: 'HD', error: 'TYC 1-1-1 HD', printed: ['11'], corrected: ['10'], evidence: 'why', statedIn: 'fixture/c.tsv', ...e,
});
const verdict = (v: Partial<Verdict>): Verdict => ({
  id: 'iv25/TYC 1-1-1/HD', verified: { against: 'esa1997', note: 'prints HD 10' }, approved: null, sent: null, outcome: null, ...v,
});
const SENT = { approved: '2027-01-02', sent: { on: '2027-01-03', text: 'as sent' } };
const build = (errata: readonly Erratum[], verdicts: readonly Verdict[] = [], held: HeldCells = new Map()) => buildRegister(errata, verdicts, PAPERS, held);

describe('buildRegister', () => {
  it('enters an erratum nobody has decided as suspected', () => {
    expect(build([erratum('iv25')])).toMatchObject([{ id: 'iv25/TYC 1-1-1/HD', status: 'suspected', verifiedAgainst: null }]);
  });

  it('fails one error stated twice', () => {
    expect(() => build([erratum('iv25'), erratum('iv25', { statedIn: 'fixture/d.tsv' })])).toThrow(/stated in fixture\/c\.tsv and again in fixture\/d\.tsv/);
  });

  it('fails an error its catalogue no longer prints', () => {
    const held = (hds: string[]): HeldCells => new Map([['iv25/HD', () => hds]]);
    expect(build([erratum('iv25')], [], held(['11']))).toHaveLength(1);
    expect(() => build([erratum('iv25')], [], held(['10']))).toThrow(/no longer prints 11 \(it prints 10\): close the entry in fixture\/c\.tsv/);
    expect(() => build([erratum('iv25')], [], held([]))).toThrow(/it prints \(absent\)/);
    expect(() => build([erratum('iv25')], [], held(['11', '12']))).toThrow(/it prints 11\|12/);
  });

  it('holds a cell that prints nothing, or several values, to what it reads', () => {
    const held = (hds: string[]): HeldCells => new Map([['iv25/HD', () => hds]]);
    expect(build([erratum('iv25', { printed: [] })], [], held([]))).toHaveLength(1);
    expect(() => build([erratum('iv25', { printed: [] })], [], held(['10']))).toThrow(/no longer prints \(absent\) \(it prints 10\)/);
    expect(build([erratum('iv25', { printed: ['11', '12'] })], [], held(['12', '11']))).toHaveLength(1);
  });

  it('fails a verification naming no cited source, the catalogue itself, or another that prints the error', () => {
    const against = (source: string, errata = [erratum('iv25')]) => () => build(errata, [verdict({ verified: { against: source, note: 'x' } })]);
    expect(against('esa1997')()[0].status).toBe('verified');
    expect(against('hearsay')).toThrow(/"hearsay", no key of the citation index/);
    expect(against('fabricius2002a')).toThrow(/is IV\/25 \(Tycho-2 to HD\) itself/);
    expect(against('wenger2000')()).toHaveLength(1);
    expect(against('wenger2000', [erratum('iv25'), erratum('simbad')])).toThrow(/is SIMBAD itself and prints the error/);
  });

  it('fails an error marked fixed while a correction still states it', () => {
    expect(() => build([erratum('iv25')], [verdict({ outcome: { kind: 'fixed', note: 'in 2028' } })])).toThrow(/is marked fixed, and fixture\/c\.tsv still corrects it/);
  });

  it('fails a reported error whose correction is gone without an outcome', () => {
    expect(() => build([], [verdict(SENT)])).toThrow(/was reported and its correction is gone/);
    expect(build([], [verdict({ ...SENT, outcome: { kind: 'fixed', note: 'in 2028' } })])).toEqual([]);
    expect(() => build([], [verdict({})])).toThrow(/no correction states this error/);
  });
});

describe('draftReport', () => {
  const check = () => ({ source: 'ESA 1997', note: 'prints HD 10' });
  const draft = (verdicts: readonly Verdict[]) => draftReport(build([erratum('iv25'), erratum('simbad')], verdicts), 'cds-vizier', check);

  it('keeps our own evidence on a line of its own, and says a value is wrong where the right one is not stated', () => {
    const [sent, ours] = draftReport(build([{ ...erratum('iv25'), corrected: null }], [verdict({})]), 'cds-vizier', check).split('\n').slice(2);
    expect(sent).toBe('- IV/25 (Tycho-2 to HD), TYC 1-1-1, column HD: wrongly prints "11". Checked against ESA 1997: prints HD 10.');
    expect(ours).toBe('  (ours, not for sending) iv25/TYC 1-1-1/HD: why');
  });

  it("drafts only the recipient's verified rows not yet sent", () => {
    expect(draft([verdict({})])).toContain('- IV/25 (Tycho-2 to HD), TYC 1-1-1, column HD: prints "11" and should print "10". Checked against ESA 1997: prints HD 10.\n');
    expect(draft([verdict({})])).not.toContain('SIMBAD');
    for (const v of [[], [verdict(SENT)], [verdict({ outcome: { kind: 'withdrawn', note: 'ours' } })]]) {
      expect(draft(v)).toBe('Nothing verified and unsent for VizieR, CDS.\n');
    }
  });
});
