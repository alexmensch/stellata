// The real step table loads, orders and stales as README.md#the-step-table--stepsts says.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

import { MULTIPLES_TSV } from '../../binaries/multiples-tsv';
import { CNS5 as CNS5_SOURCE } from '../../catalog/classic-ids/cns5-source';
import { REASON_CODES } from '../../catalog/lineage/reason-codes/reason-codes-tsv';
import { PAIRS_IDENTITY, PAIRS_STAGE_LINES } from '../../catalog/lineage/stage-lineage-source';
import { MEMBERSHIP_MANIFEST } from '../../catalog/membership/membership-manifest-tsv';
import { entryClosure, packageScripts } from '../../util/import-closure';
import { LAUNCHER } from '../../util/import-closure-pure';
import { lfsContentReadable, publicRepoPath, PUBLIC_DIR, REPO_ROOT } from '../../util/paths';
import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { PUBLIC_FILES } from '../../../src/catalog-format/public-artifacts/public-artifacts';
import { CATALOG_MANIFEST_FILENAME } from '../../../src/catalog-format/record/catalog-pure';
import { SIMBAD, VIZIER, pullArchive } from '../../refresh/pull/tap/tap-pure';
import { describeStep, mayOwe, readManualRecord } from '../freshness';
import type { LoadedTable } from './load-table';
import { MANUAL_STEPS } from './manual-step-outputs';
import { pipelineTree } from '../pipeline-tree';
import { pullInputProblems } from './pull-inputs';
import { deriveRepoInputs, loadedRepoTable } from './repo-table';
import { describesItself, isBuild, isRerunBake, selectSteps, type Edge } from './step-table-pure';
import { MIRROR_STEPS, STEPS } from './steps';

const CNS5 = CNS5_SOURCE.file;
const MANIFEST = resolve(REPO_ROOT, MEMBERSHIP_MANIFEST.file);

let loaded: LoadedTable;

beforeAll(async () => {
  loaded = await loadedRepoTable();
});

const edgeFiles = (from: string, to: string): string[] => loaded.graph.edges
  .filter((e: Edge) => e.from === from && e.to === to)
  .flatMap((e) => e.files.map((f) => relative(REPO_ROOT, f)));

const isBuildStep = (name: string): boolean => isBuild(loaded.steps.get(name)!.step);

describe('the step table', () => {
  it('hands every TypeScript step its input hashes: no step\'s import closure reaches util/step-inputs.ts', async () => {
    const reaching: string[] = [];
    for (const { step } of loaded.steps.values()) {
      if (step.language !== 'ts') continue;
      if ((await entryClosure([step.entry])).has('scripts/util/step-inputs.ts')) reaching.push(step.name);
    }
    expect(reaching).toEqual([]);
  });

  it('runs the build steps in their data-flow order', () => {
    expect(loaded.graph.order.filter(isBuildStep)).toEqual([
      'lineage:codes', 'build:clouds', 'build:local-group', 'build:wgsn', 'build:classic-ids',
      'build:membership', 'build:astrometry-request', 'build:binaries', 'build:errata', 'build:probes-sync', 'build:ephemerides-sync',
      'build:catalog', 'build:binaries-runtime', 'build:dust-sync', 'build:local-bubble-sync', 'build:cloud-surfaces-sync',
      'build:textures-sync',
    ]);
  });

  it('derives each TypeScript edge from a file the reader declares and the writer reads', () => {
    expect(edgeFiles('build:membership', 'build:catalog')).toEqual(expect.arrayContaining([
      MEMBERSHIP_MANIFEST.file, 'build/lineage/membership.tsv.gz',
    ]));
    expect(edgeFiles('lineage:codes', 'build:catalog')).toEqual([REASON_CODES.file]);
    expect(edgeFiles('build:membership', 'build:binaries')).toEqual([MEMBERSHIP_MANIFEST.file]);
    expect(edgeFiles('build:binaries', 'build:catalog')).toEqual([
      PAIRS_IDENTITY.file, PAIRS_STAGE_LINES.file, MULTIPLES_TSV.file,
    ]);
  });

  it('orders a describing bake after the writer of the file it projects', () => {
    expect(edgeFiles('build:clouds', 'build:cloud-surfaces')).toEqual([publicRepoPath(PUBLIC_FILES.clouds)]);
    expect(edgeFiles('build:catalog', 'measure:band-resolved')).toEqual([publicRepoPath(CATALOG_MANIFEST_FILENAME)]);
  });

  it('is the one place a table step\'s entry is named: no package.json script or workflow runs one directly', () => {
    const workflows = join(REPO_ROOT, '.github/workflows');
    const texts = [
      ...Object.values(packageScripts()),
      ...readdirSync(workflows).filter((f) => f.endsWith('.yml')).map((f) => readFileSync(join(workflows, f), 'utf8')),
    ];
    expect(STEPS.steps.map((s) => s.entry).filter((entry) => texts.some((text) => text.includes(entry)))).toEqual([]);
  });

  it('has every workflow that builds the data check the committed records: no CI run re-runs a stale bake', () => {
    const workflows = join(REPO_ROOT, '.github/workflows');
    const building = readdirSync(workflows).filter((f) => f.endsWith('.yml'))
      .flatMap((f) => readFileSync(join(workflows, f), 'utf8').split('\n').filter((line) => /pnpm run (build|build:data|dev|deploy)(?![:\w])/.test(line)));
    expect(building.length).toBeGreaterThan(0);
    expect(building.filter((line) => !/pnpm run build:data --verify-committed/.test(line))).toEqual([]);
  });

  it('keeps loops only through a manual step, and sets aside exactly the registry edges between the three allocating steps', () => {
    expect(loaded.graph.keptLoops.filter((e) => isBuildStep(e.from))).toEqual([]);
    const allocating = ['build:catalog', 'build:clouds', 'build:local-group'];
    expect(loaded.graph.registryEdges.map((e) => `${e.from} → ${e.to}`).sort()).toEqual(
      allocating.flatMap((from) => allocating.filter((to) => to !== from).map((to) => `${from} → ${to}`)).sort(),
    );
  });

  it('keeps the astrometry request ↔ pull loop, and reads the pull into binaries on a plain edge', () => {
    const astrometry = DATA_FILES.gaiaAstrometry;
    expect(loaded.graph.keptLoops
      .filter((e) => e.from === 'refresh:gaia-astrometry' && e.to === 'build:astrometry-request')
      .flatMap((e) => e.files.map((f) => relative(REPO_ROOT, f)))).toEqual([astrometry]);
    expect(edgeFiles('build:astrometry-request', 'refresh:gaia-astrometry'))
      .toEqual([DATA_FILES.astrometryRequest]);
    expect(edgeFiles('refresh:gaia-astrometry', 'build:binaries')).toEqual([astrometry]);
  });

  it('selects the whole catalogue chain upstream of build:binaries-runtime, so build:data never reads a stale row-index map', () => {
    const selected = selectSteps(loaded.graph, ['build:binaries-runtime']);
    expect(selected.indexOf('build:catalog')).toBeLessThan(selected.indexOf('build:binaries-runtime'));
    expect(selected).toEqual(expect.arrayContaining(['build:binaries', 'build:membership', 'build:catalog']));
  });

  it('gives each mirror its family folders alone, none of them public/ itself', () => {
    const shared = MIRROR_STEPS.flatMap(({ name }) => {
      const owned = new Set(loaded.steps.get(name)!.outputs.families.map((f) => f.dir));
      const others = [...loaded.steps.values()].filter(({ step }) => step.name !== name);
      return [
        ...[...owned].filter((dir) => dir === resolve(REPO_ROOT, PUBLIC_DIR)).map((dir) => `${name} owns ${dir}`),
        ...others.flatMap(({ step, outputs }) => [...outputs.files.map(dirname), ...outputs.families.map((f) => f.dir)]
          .filter((dir) => owned.has(dir))
          .map((dir) => `${step.name} writes into ${name}'s ${relative(REPO_ROOT, dir)}`)),
      ];
    });
    expect(shared).toEqual([]);
  });

  it('stales build:membership and build:catalog on an edit to cns5.tsv, membership first', () => {
    for (const name of ['build:membership', 'build:catalog']) {
      expect(loaded.steps.get(name)!.reads.map((p) => relative(REPO_ROOT, p)), name).toContain(CNS5);
    }
    expect(loaded.graph.order.indexOf('build:membership')).toBeLessThan(loaded.graph.order.indexOf('build:catalog'));
  });

  it('runs every manual step by hand through record.ts, under its own name', () => {
    const scripts = packageScripts();
    const manual = STEPS.steps.filter((s) => !isBuild(s));
    expect(manual.map((s) => [s.name, scripts[s.name]])).toEqual(
      manual.map((s) => [s.name, `tsx ${LAUNCHER} scripts/pipeline/record.ts ${s.name}`]),
    );
  });

  const tree = pipelineTree(REPO_ROOT);
  const pulls = MANUAL_STEPS.filter((s) => s.kind === 'pull');

  it.skipIf(!lfsContentReadable(MANIFEST)).each(pulls.map((step) => [step.name, step] as const))(
    'describes the pull %s (Python under python3 -I -S, TypeScript through tsx), whose inputs are the declared ones',
    async (name, step) => {
      const described = describeStep(step, tree);
      expect(described).toMatchObject({ kind: 'pull', query: expect.any(String) });
      const { outputs } = loaded.steps.get(name)!;
      expect(await pullInputProblems({ step, outputs, described }, deriveRepoInputs, tree)).toEqual([]);
    },
  );

  it('marks owable only the pulls whose readers fall through on an unasked key or name it, or whose shipped keys the build checks', () => {
    expect(pulls.filter(mayOwe).map((s) => s.name)).toEqual(['refresh:tycho2', 'refresh:simbad-sptype', 'refresh:simbad-values', 'refresh:simbad-tyc-hd']);
  });

  it.skipIf(!lfsContentReadable(MANIFEST)).each(pulls.filter(mayOwe).map((step) => [step.name, step] as const))(
    'the owable %s derives its request and asks one archive alone',
    (_, step) => {
      expect(describeStep(step, tree)).toMatchObject({ request: expect.any(Array), services: pullArchive(step.name === 'refresh:tycho2' ? VIZIER : SIMBAD).mirrors.map((m) => m.name) });
    },
  );

  const describingBakes = MANUAL_STEPS.filter((s) => s.kind === 'bake' && describesItself(s));

  it('lets the runner run one bake', () => {
    expect(MANUAL_STEPS.filter(isRerunBake).map((s) => s.name)).toEqual(['measure:band-resolved']);
  });

  it('lists the describing bakes', () => {
    expect(describingBakes.map((s) => s.name)).toEqual(['measure:band-resolved', 'build:cloud-surfaces']);
  });

  describe.each(describingBakes.map((step) => [step.name, step] as const))('%s', (_, step) => {
    const read = readManualRecord(step, tree.manualStamp(step.name));
    const projected = read.kind === 'read' ? read.record.requestFrom : [];

    it('records the file it projects', () => {
      expect(projected.length).toBeGreaterThan(0);
    });

    it.skipIf(!projected.every((path) => existsSync(tree.abs(path))))(
      'describes itself: Python under python3 -I -S, TypeScript through tsx',
      () => {
        expect(describeStep(step, tree)).toMatchObject({
          kind: 'bake', request: expect.any(Array),
          ...(step.kind === 'bake' && step.rerunAfter !== undefined ? { requestFrom: step.rerunAfter } : {}),
        });
      },
    );
  });
});
