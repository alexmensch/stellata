// No module of either pipeline ranks sources for a measured quantity outside its one shared order. See /docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers.

import { relative, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { isShippedSource } from './import-specifiers';
import { walkFiles } from './walk-files';
import type * as sourcePositions from '../scripts/catalog/measured-position/source-positions-pure';

const ROOT = resolve(__dirname, '..');

/** Per quantity, the field each source's row states it in, as `<interface>.<property>`. */
const MEASURED = {
  position: {
    gaia: ['GaiaAstrometryRow.raDeg'], hip2: ['Hip2AstrometryRow.raDeg'], tycho2: ['Tycho2Row.mean'], cns5: ['Cns5Astrometry.raDeg'],
    simbad: ['SimbadAstrometry.raDeg'], gliese: ['V70aAstrometry.raB1950Deg'],
  },
  parallax: {
    gaia: ['GaiaAstrometryRow.parallaxMas'], hip2: ['Hip2AstrometryRow.plxMas'], cns5: ['Cns5Astrometry.parallax'],
    simbad: ['SimbadValueRow.parallax'], gliese: ['GlieseRow.parallax'],
  },
  'proper motion': {
    gaia: ['GaiaAstrometryRow.pmraMasyr'], hip2: ['Hip2AstrometryRow.pmRaMasyr'], tycho2: ['Tycho2Row.pmRaMasyr'], cns5: ['Cns5Astrometry.pm'],
    simbad: ['SimbadAstrometry.pm'], gliese: ['V70aAstrometry.pmArcsecYr'],
  },
  V: {
    gaia: ['GaiaAstrometryRow.gMag', 'GaiaPhotometry.gMag', 'CalibratedPhotometry.gMag'], hip: ['HipPhotometryTables.vmag', 'IndexInputs.hipVMag'], tycho2: ['Tycho2Row.vtMag'],
    gliese: ['GlieseRow.vMag'], gcvs: ['GcvsEntry.maxV', 'DustDimmed.maxV', 'VarStarData.middleV'],
  },
  'B−V': {
    gaia: ['GaiaPhotometry.bpMag', 'GaiaAstrometryRow.bpMag', 'CalibratedPhotometry.bpMag'], hip: ['HipPhotometryTables.bv', 'PhotometrySources.hipBv'], gspc: ['GspcColour.bMinusV'],
    tycho2: ['Tycho2Row.btMag'], gliese: ['GlieseRow.bMinusV'],
  },
  'spectral type': {
    simbad: ['SimbadSpectralRow.spType'], simbadWds: ['IdentifierIndices.simbadWdsSpectra', 'TypedWdsObject.spType'], msc: ['MscLookup.spectByComp'],
    curated: ['IdentifierIndices.componentSptypeOverrides', 'SpectralSources.sptypeOverrides'], esphs: ['ApsisRow.spectraltypeEsphs'],
    gliese: ['GlieseRow.spectral'],
  },
  'radial velocity': { gaia: ['GaiaAstrometryRow.radialVelocityKmS'], simbad: ['SimbadValueRow.rv'] },
} as const satisfies Record<string, Record<string, readonly string[]>>;

const HANDS_OVER = 'reads each source to hand it to the shared order';
const STATES_EACH = 'states each source\'s place and motion apart; chooses between none';
const IDENTITY = 'tests whether an identifier names this star; ships no value';

const SOURCE_POSITIONS = 'scripts/catalog/measured-position/source-positions-pure.ts';

/** The calls that read a source's place and motion for a module, by the source they answer from. */
const POSITION_CALLS = {
  gaiaPosition: 'gaia', hip2Position: 'hip2', tycho2Position: 'tycho2', tycho2ObservedPosition: 'tycho2', cns5Position: 'cns5', simbadPosition: 'simbad',
} as const satisfies Partial<Record<keyof typeof sourcePositions, string>>;

/** Every module reading one quantity from two or more sources, and why it may. */
const ALLOWED: Record<string, string> = {
  'position | scripts/catalog/distance/direction-cascade.ts': 'the shared order',
  'proper motion | scripts/catalog/distance/direction-cascade.ts': 'the shared order: the motion of the source that placed the star',
  'proper motion | scripts/catalog/distance/space-motion.ts': HANDS_OVER,
  'parallax | scripts/catalog/distance/parallax/parallax-cascade.ts': 'the shared order',
  'parallax | scripts/catalog/parse/stars-parse.ts': HANDS_OVER,
  'V | scripts/catalog/photometry/v-magnitude-pure.ts': 'the shared order',
  'V | scripts/catalog/photometry/gaia-photometry/star-colour-pure.ts': 'the shared order: whose colour the Gaia relations read',
  'B−V | scripts/catalog/photometry/gaia-photometry/star-colour-pure.ts': 'the shared order: whose colour the Gaia relations read',
  'V | scripts/catalog/membership/binding/binding-evidence.ts': IDENTITY,
  'proper motion | scripts/catalog/membership/positional-witness/positional-witness-pure.ts': IDENTITY,
  'position | scripts/catalog/membership/positional-witness/positional-witness-pure.ts': IDENTITY,
  'position | scripts/catalog/membership/binding/binding-evidence.ts': IDENTITY,
  'proper motion | scripts/catalog/membership/binding/binding-evidence.ts': IDENTITY,
  [`position | ${SOURCE_POSITIONS}`]: STATES_EACH,
  [`proper motion | ${SOURCE_POSITIONS}`]: STATES_EACH,
  'spectral type | scripts/catalog/spectral/spectral-resolve.ts': 'the shared order',
  'position | scripts/binaries/resolve/identifier-position-pure.ts': IDENTITY,
  'proper motion | scripts/binaries/resolve/identifier-position-pure.ts': IDENTITY,
  'V | scripts/binaries/load/indices-pure.ts': IDENTITY,
  'parallax | scripts/binaries/astrometry/routes-pure.ts': HANDS_OVER,
  'parallax | scripts/binaries/placement/star-measurements-pure.ts': 'averages every measurement of a system, starting from each star\'s by the shared order',
  'proper motion | scripts/binaries/placement/star-measurements-pure.ts': 'averages every measurement of a system',
  'spectral type | scripts/binaries/components/component-light.ts': 'fills one SIMBAD object\'s type from its other pull, and hands each source to the shared order',
  'spectral type | scripts/binaries/components/component-spect-pure.ts': 'the component-letter types, then the shared order',
};

type Reading = { readonly quantity: string; readonly source: string };
const FIELD_READINGS = new Map<string, readonly Reading[]>(Object.entries(MEASURED).flatMap(([quantity, sources]) =>
  Object.entries(sources).flatMap(([source, fields]) => (fields as readonly string[]).map((field) => [field, [{ quantity, source }]] as const))));
const READINGS = new Map<string, readonly Reading[]>([
  ...FIELD_READINGS,
  ...Object.entries(POSITION_CALLS).map(([call, source]) => [`${call}()`, [{ quantity: 'position', source }, { quantity: 'proper motion', source }]] as const),
]);

function compilerOptions(): ts.CompilerOptions {
  const config = ts.getParsedCommandLineOfConfigFile(resolve(ROOT, 'tsconfig.json'), {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} });
  return { ...config!.options, noEmit: true };
}

/** The measured fields a file reads, by dot access, destructuring or a call in `POSITION_CALLS`. */
function measuredFields(file: ts.SourceFile, checker: ts.TypeChecker): Set<string> {
  const found = new Set<string>();
  const add = (symbol: ts.Symbol | undefined): void => {
    for (const { parent } of symbol?.declarations ?? []) {
      const field = ts.isInterfaceDeclaration(parent) ? `${parent.name.text}.${symbol!.name}` : '';
      if (READINGS.has(field)) found.add(field);
    }
  };
  const addCall = (callee: ts.Expression): void => {
    const local = checker.getSymbolAtLocation(callee);
    const symbol = local !== undefined && local.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(local) : local;
    const from = symbol?.declarations?.[0]?.getSourceFile().fileName;
    if (symbol !== undefined && from === resolve(ROOT, SOURCE_POSITIONS) && READINGS.has(`${symbol.name}()`)) found.add(`${symbol.name}()`);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) addCall(node.expression);
    if (ts.isPropertyAccessExpression(node)) add(checker.getSymbolAtLocation(node.name));
    if (ts.isObjectBindingPattern(node)) {
      const type = checker.getTypeAtLocation(node);
      for (const { propertyName, name } of node.elements) {
        const key = propertyName ?? name;
        if (ts.isIdentifier(key)) add(type.getProperty(key.text));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** `<quantity> | <path>` for each quantity a file reads from two or more sources. */
function rankings(path: string, fields: ReadonlySet<string>): string[] {
  const sources = new Map<string, Set<string>>();
  for (const field of fields) {
    for (const { quantity, source } of READINGS.get(field)!) sources.set(quantity, (sources.get(quantity) ?? new Set()).add(source));
  }
  return [...sources].filter(([, s]) => s.size > 1).map(([quantity]) => `${quantity} | ${path}`);
}

/** Each module's measured fields, and every listed field an interface declares. */
function readPipelines(extra?: { readonly path: string; readonly text: string }): { readonly read: Map<string, Set<string>>; readonly declared: Set<string> } {
  const files = ['scripts/catalog', 'scripts/binaries'].flatMap((dir) => [...walkFiles(resolve(ROOT, dir), { include: isShippedSource })])
    .filter((path) => path.endsWith('.ts'));
  const options = compilerOptions();
  const host = ts.createCompilerHost(options);
  if (extra !== undefined) {
    const { getSourceFile, fileExists } = host;
    host.fileExists = (f) => f === extra.path || fileExists(f);
    host.getSourceFile = (f, lang, ...rest) => (f === extra.path ? ts.createSourceFile(f, extra.text, lang, true) : getSourceFile(f, lang, ...rest));
  }
  const roots = extra === undefined ? files : [extra.path];
  const program = ts.createProgram(roots, options, host);
  const declared = new Set(program.getSourceFiles().flatMap((file) => file.statements.filter(ts.isInterfaceDeclaration)
    .flatMap((i) => i.members.map((m) => `${i.name.text}.${m.name?.getText(file) ?? ''}`))).filter((field) => FIELD_READINGS.has(field)));
  return { read: new Map(roots.map((path) => [relative(ROOT, path), measuredFields(program.getSourceFile(path)!, program.getTypeChecker())])), declared };
}

describe('source ranking', () => {
  it('finds a module reading one quantity from two sources, by access, destructuring or a position call', () => {
    const path = resolve(ROOT, 'scripts/binaries/probe.ts');
    const text = `
      import type { Hip2AstrometryRow } from '../catalog/sources/hip2-source';
      import type { GlieseRow } from '../catalog/gliese-parse-pure';
      import type { CalibratedGaiaRow } from '../catalog/distance/gaia-calibration/calibrated-row-pure';
      export const pick = (g: CalibratedGaiaRow, { plxMas }: Hip2AstrometryRow) => g.parallaxMas ?? plxMas;
      export const colour = (g: CalibratedGaiaRow, v: GlieseRow) => (g.bpMag === null ? v.bMinusV : g.bpMag);
      import { gaiaPosition, hip2Position } from '../catalog/measured-position/source-positions-pure';
      export const place = (g: CalibratedGaiaRow, h: Hip2AstrometryRow) => [gaiaPosition(g), hip2Position(h)];`;
    expect([...readPipelines({ path, text }).read].flatMap(([p, fields]) => rankings(p, fields)).sort()).toEqual([
      'B−V', 'parallax', 'position', 'proper motion',
    ].map((quantity) => `${quantity} | scripts/binaries/probe.ts`));
  });

  const { read, declared } = readPipelines();

  it('holds every such module to the declared list', () => {
    const found = [...read].flatMap(([path, fields]) => rankings(path, fields)).sort();
    expect(found, 'call the quantity\'s shared order (/docs/catalog-driver.md#5-per-field-cascades-and-rescue-tiers)').toEqual(Object.keys(ALLOWED).sort());
  });

  it('names only fields their interfaces declare, so a renamed field cannot leave the scan blind', () => {
    expect([...FIELD_READINGS.keys()].filter((field) => !declared.has(field))).toEqual([]);
  });
});
