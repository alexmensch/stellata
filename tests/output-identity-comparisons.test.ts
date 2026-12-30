// See /scripts/util/README.md#proving-a-restructuring-byte-identical.
import { readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { LINEAGE_STAGES } from '../scripts/catalog/lineage/lineage-stages';
import { COMPARABLE_HASHES } from '../scripts/util/output-identity';
import { hashBytes } from '../scripts/util/stamp-hash';
import { LINEAGE_REPO_LAYOUT, stageHeaderFile } from '../src/catalog-format/pipeline-outputs/lineage-files';
import { CATALOGUE_STORE_FILE } from '../src/catalogue-interface/declarations';
import { SAMPLE_ROWS, withFolder, writeStore } from '../src/catalogue-interface/store/store-fixture';

describe('identity:diff over the catalogue store', () => {
  const compared = COMPARABLE_HASHES.get(CATALOGUE_STORE_FILE)!;

  it('compares the canonical dump: a rewrite of the same rows is identical, one changed row is not', () => {
    withFolder((dir) => {
      const [a, b] = ['a.sqlite', 'b.sqlite'].map((name) => join(dir, name));
      for (const path of [a, b]) writeStore(path, SAMPLE_ROWS);
      const edit = (sql: string) => {
        const db = new DatabaseSync(b);
        db.exec(sql);
        db.close();
      };
      edit('PRAGMA page_size = 8192; VACUUM;');
      expect(hashBytes(readFileSync(b))).not.toBe(hashBytes(readFileSync(a)));
      expect(compared(b)).toBe(compared(a));
      edit('UPDATE star SET x_pc = 2 WHERE sid = 1');
      expect(compared(b)).not.toBe(compared(a));
    });
  });

  it('compares a store of another interface version by its bytes', () => {
    withFolder((dir) => {
      const path = join(dir, 'other.sqlite');
      writeStore(path, SAMPLE_ROWS, '9.0');
      expect(compared(path)).toBe(hashBytes(readFileSync(path)));
    });
  });
});

describe('identity:diff over lineage stage headers', () => {
  it('compares every stage\'s without the commit that built it', () => {
    withFolder((dir) => {
      const written = (commit: string, input: string) => {
        const path = join(dir, `${commit}-${input}.json`);
        writeFileSync(path, JSON.stringify({ stage: 's', commit, inputs: { 'data/a.tsv': input }, files: {} }));
        return path;
      };
      for (const { spec } of LINEAGE_STAGES) {
        const compared = COMPARABLE_HASHES.get(stageHeaderFile(LINEAGE_REPO_LAYOUT.current, spec.stage));
        expect(compared?.(written('c1', 'x')), spec.stage).toBe(compared?.(written('c2', 'x')));
        expect(compared?.(written('c1', 'x')), spec.stage).not.toBe(compared?.(written('c1', 'y')));
      }
    });
  });
});
