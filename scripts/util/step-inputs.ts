// Every file a step reads: its import closure and the declarations it reads. See README.md.

import { resolve } from 'node:path';

import { STEPS } from '../pipeline/step-table/steps';
import { tsxEntries } from './import-closure-pure';
import { entryClosure, packageScripts } from './import-closure';
import { REPO_ROOT } from './paths';
import { declaredFiles, declaredInputs, isRead, type DeclaredInput } from './sources/declared-inputs';

/** Repo-relative: a build step's entry, or every tsx entry an
 *  off-table package.json script chains. */
export function stepEntries(name: string): string[] {
  const step = STEPS.steps.find((s) => s.name === name);
  if (step === undefined) return tsxEntries(packageScripts(), name);
  return step.kind === 'build' ? [step.entry] : [];
}

/** Absolute paths. */
export async function stepInputPaths(name: string): Promise<string[]> {
  return entryInputPaths(stepEntries(name));
}

/** The declarations a closure reads, by the one rule for what counts as read. */
async function readDeclarations(closure: ReadonlySet<string>): Promise<DeclaredInput[]> {
  return (await declaredInputs(closure)).filter(isRead);
}

/** Whether a folder the entry reads takes in a repo-relative path, on disk or not. */
export async function folderReads(entry: string): Promise<(file: string) => boolean> {
  const sources = (await readDeclarations(await entryClosure([entry])))
    .flatMap(({ value }) => (value.kind === 'source' ? [value] : []));
  return (file) => sources.some((source) => source.takesIn(file));
}

/** Absolute paths, over the given entry files. */
export async function entryInputPaths(entries: readonly string[]): Promise<string[]> {
  const closure = await entryClosure(entries);
  return [
    ...declaredFiles(await readDeclarations(closure)),
    ...[...closure].sort(),
  ].map((path) => resolve(REPO_ROOT, path));
}
