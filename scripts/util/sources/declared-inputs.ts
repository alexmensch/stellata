// The sources, artifacts and snapshots an import closure reaches, each classified by how the closure uses it. See README.md#reached-means-read.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { escapeRegExp } from '../escape-regexp';
import type { Artifact } from '../tsv/artifact-pure';
import type { JsonArtifact } from './json-artifact-pure';
import type { Snapshot } from './snapshot-pure';
import { REPO_ROOT } from '../paths';
import { listingFiles, type Source } from './source';

/** A call to a declaration factory, type arguments allowed. */
export const DECLARATION_CALL = /(?<!function )\b(defineSource|defineFolder|defineArtifact|defineJsonArtifact|defineSnapshot)\s*[<(]/;

/** The only module names a `DECLARATION_CALL` may live in: the closure walk imports no other to find declarations. */
export const DECLARING_MODULE = /-(source|tsv|json)\.ts$/;

export type DeclaredValue =
  | Source<unknown, unknown[], unknown> | Artifact<string, unknown, unknown> | JsonArtifact<unknown, unknown>
  | Snapshot<unknown>;

export type DeclaredUse = 'read' | 'written' | 'both' | 'unused';

export interface DeclaredInput {
  /** Repo-relative path of the declaring module. */
  readonly module: string;
  /** The exported constant's name; `NAME.key` for an entry of a declaration map. */
  readonly name: string;
  readonly value: DeclaredValue;
  readonly use: DeclaredUse;
}

function isDeclared(value: unknown): value is DeclaredValue {
  if (typeof value !== 'object' || value === null) return false;
  const { kind } = value as { kind?: unknown };
  return kind === 'source' || kind === 'artifact' || kind === 'snapshot';
}

/** An exported declaration, or each entry of an exported record whose values are all declarations, which a read through the record reads as one. */
function declaredEntries(name: string, value: unknown): [string, DeclaredValue][] {
  if (isDeclared(value)) return [[name, value]];
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return [];
  const entries = Object.entries(value);
  if (entries.length === 0 || !entries.every(([, v]) => isDeclared(v))) return [];
  return entries.map(([key, v]) => [`${name}.${key}`, v as DeclaredValue]);
}

function useOf(name: string, value: DeclaredValue, texts: readonly string[]): DeclaredUse {
  const n = escapeRegExp(name);
  const read = {
    source: new RegExp(`\\b${n}\\.read\\(|\\bsourceText\\(\\s*${n}\\b`),
    artifact: new RegExp(`\\b(readArtifact|artifactRows|artifactText|streamArtifact)\\(\\s*${n}\\b`),
    snapshot: new RegExp(`\\b${n}\\b`),
  }[value.kind];
  const written = value.kind === 'artifact' ? new RegExp(`\\b${n}\\.(serialize|encodeLine)\\(`) : null;
  const isRead = texts.some((t) => read.test(t));
  const isWritten = written !== null && texts.some((t) => written.test(t));
  if (isRead && isWritten) return 'both';
  if (isRead) return 'read';
  return isWritten ? 'written' : 'unused';
}

/** Classified by the read and write calls in the closure's other modules. */
export async function declaredInputs(closure: Iterable<string>): Promise<DeclaredInput[]> {
  const modules = [...closure].filter((m) => m.endsWith('.ts')).sort();
  const texts = new Map(modules.map((m) => [m, readFileSync(resolve(REPO_ROOT, m), 'utf8')]));
  const out: DeclaredInput[] = [];
  for (const module of modules.filter((m) => DECLARING_MODULE.test(m))) {
    const exports = await import(resolve(REPO_ROOT, module)) as Record<string, unknown>;
    const others = modules.filter((m) => m !== module).map((m) => texts.get(m)!);
    for (const [name, exported] of Object.entries(exports)) {
      for (const [entry, value] of declaredEntries(name, exported)) {
        out.push({ module, name: entry, value, use: useOf(name, value, others) });
      }
    }
  }
  return out;
}

export function isRead({ use }: DeclaredInput): boolean {
  return use === 'read' || use === 'both';
}

/** Repo-relative files, sorted and distinct. */
export function declaredFiles(inputs: readonly DeclaredInput[]): string[] {
  const files = new Set<string>();
  for (const { value } of inputs) {
    for (const file of value.kind === 'source' ? listingFiles(value.files()) : [value.file]) files.add(file);
  }
  return [...files].sort();
}
