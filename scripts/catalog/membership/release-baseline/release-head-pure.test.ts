import { describe, expect, it } from 'vitest';

import { baselineProblems, headText, parseHead, type BaselineFacts } from './release-head-pure';

const facts = (over: Partial<BaselineFacts>): BaselineFacts => ({
  head: { release: '1.0.0', sha256: 'a' }, tagged: 'a', copy: 'a', manifest: 'a', manifestAtBase: 'a', newest: { release: '1.0.0', sha256: 'a' }, ...over,
});

describe('the head file', () => {
  it('round-trips, and refuses a missing or malformed field', () => {
    const head = { release: '1.0.0', sha256: 'a'.repeat(64) };
    expect(parseHead(headText(head))).toEqual(head);
    for (const bad of [{ release: '1.0.0' }, { ...head, sha256: 'a' }, { sha: head.sha256, release: '1.0.0' }]) {
      expect(() => parseHead(JSON.stringify(bad))).toThrow(/names no release and sha256/);
    }
  });
});

describe('baselineProblems', () => {
  it('passes the newest release\'s own manifest, whatever this checkout changes', () => {
    expect(baselineProblems(facts({}))).toEqual([]);
    expect(baselineProblems(facts({ manifest: 'b' }))).toEqual([]);
  });

  it('refuses a head or a copy that is not what the release holds', () => {
    expect(baselineProblems(facts({ tagged: 'b' }))).toEqual(['release 1.0.0\'s manifest is b, not the head\'s a']);
    expect(baselineProblems(facts({ copy: 'b' }))).toEqual(['the baseline copy is b, not the head\'s a']);
    expect(baselineProblems(facts({ tagged: null }))).toEqual(['no release 1.0.0 holds a manifest']);
  });

  it('names a wrong head once where it already names the newest release', () => {
    expect(baselineProblems(facts({ head: { release: '1.0.0', sha256: 'b' }, copy: 'b', manifest: 'c' })))
      .toEqual(['release 1.0.0\'s manifest is a, not the head\'s b']);
  });

  it('refuses an older baseline only on a branch that changes the manifest', () => {
    const newest = { release: '1.1.0', sha256: 'b' };
    expect(baselineProblems(facts({ newest, manifest: 'c' }))).toEqual([expect.stringMatching(/release 1\.0\.0's, not 1\.1\.0's/)]);
    expect(baselineProblems(facts({ newest, manifest: 'b', manifestAtBase: 'b' }))).toEqual([]);
  });

  it('owes nothing where main\'s own manifest is ahead of the newest release and this branch leaves it alone', () => {
    expect(baselineProblems(facts({ newest: { release: '1.1.0', sha256: 'b' }, manifest: 'c', manifestAtBase: 'c' }))).toEqual([]);
  });

  it('takes an older release whose manifest the newest left alone', () => {
    expect(baselineProblems(facts({ newest: { release: '1.1.0', sha256: 'a' }, manifest: 'c' }))).toEqual([]);
  });
});
