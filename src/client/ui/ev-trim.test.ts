import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Stellata } from '../stellata';
import { evTrimFrozen, trimEv } from './ev-trim';

function makeStub(chart: boolean) {
  const setEv = vi.fn();
  const stub = {
    filters: { getFilter: () => ({ chart }) },
    exposure: { setEv },
  } as unknown as Stellata;
  return { stub, setEv };
}

describe('trimEv', () => {
  it('writes the trim outside chart mode', () => {
    const s = makeStub(false);
    trimEv(s.stub, 1 / 3);
    expect(s.setEv).toHaveBeenCalledWith(1 / 3);
  });

  it('leaves the trim untouched in chart mode', () => {
    const s = makeStub(true);
    trimEv(s.stub, 1 / 3);
    trimEv(s.stub, 0);
    expect(s.setEv).not.toHaveBeenCalled();
  });

  it('freezes exactly when chart is on', () => {
    expect(evTrimFrozen({ chart: true })).toBe(true);
    expect(evTrimFrozen({ chart: false })).toBe(false);
  });
});

const CLIENT_ROOT = join(__dirname, '..');
const SET_EV_WRITERS = ['ui/ev-trim.ts', 'util/url-state/url-state.ts'];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return name.endsWith('.ts') && !name.endsWith('.test.ts') ? [path] : [];
  });
}

describe('user-facing EV writes', () => {
  it('reach the exposure controller only through trimEv, or as URL restore', () => {
    const writers = sourceFiles(CLIENT_ROOT)
      .filter((path) => /\bexposure\.setEv\(/.test(readFileSync(path, 'utf8')))
      .map((path) => relative(CLIENT_ROOT, path).split('\\').join('/'))
      .sort();
    expect(writers).toEqual(SET_EV_WRITERS);
  });
});
