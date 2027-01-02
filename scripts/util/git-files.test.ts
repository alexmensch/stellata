import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { filesChangedSince, gitFiles, presentFiles } from './git-files';

describe('filesChangedSince', () => {
  it('lists edited, deleted and untracked files, names git would quote included, narrowed by literal paths', () => {
    const root = mkdtempSync(join(tmpdir(), 'git-changed-'));
    try {
      const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'ignore' });
      git('init', '-q');
      for (const name of ['same.md', 'é.md', 'deleted.md']) writeFileSync(join(root, name), 'a');
      git('add', '.');
      git('-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'base');
      writeFileSync(join(root, 'é.md'), 'b');
      unlinkSync(join(root, 'deleted.md'));
      writeFileSync(join(root, 'new.md'), 'c');
      expect(filesChangedSince(root, 'HEAD').sort()).toEqual(['deleted.md', 'new.md', 'é.md']);
      expect(filesChangedSince(root, 'HEAD', ['new.md', '*.md'])).toEqual(['new.md']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('gitFiles + presentFiles', () => {
  let root: string;
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'ignore' });

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'git-files-'));
    git('init', '-q');
    writeFileSync(join(root, 'kept.md'), 'a');
    writeFileSync(join(root, 'deleted.md'), 'b');
    symlinkSync('kept.md', join(root, 'link.md'));
    git('add', '.');
    unlinkSync(join(root, 'deleted.md'));
    writeFileSync(join(root, 'untracked.md'), 'c');
  });

  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('lists a tracked file deleted but not staged, and untracked files only on request', () => {
    expect(gitFiles(root).sort()).toEqual(['deleted.md', 'kept.md', 'link.md']);
    expect(gitFiles(root, [], { untracked: true }).sort()).toEqual(['deleted.md', 'kept.md', 'link.md', 'untracked.md']);
  });

  it('keeps only regular files that exist on disk', () => {
    expect(presentFiles(root, gitFiles(root, [], { untracked: true })).sort()).toEqual(['kept.md', 'untracked.md']);
  });
});
