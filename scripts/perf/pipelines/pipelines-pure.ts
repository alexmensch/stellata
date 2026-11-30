// The pipeline check's flags and verdicts. See README.md.

import { parseArgs } from 'node:util';
import { ARG_DEFAULTS, ArgError, withoutPassthroughDash } from '../args';
import type { Viewport } from '../schema';
import type { ScenarioName } from '../scenarios';

export interface PipelinesArgs {
  readonly url: string;
  readonly software: boolean;
}

export function parsePipelinesArgs(argv: readonly string[]): PipelinesArgs {
  try {
    const { values } = parseArgs({
      args: withoutPassthroughDash(argv),
      options: { url: { type: 'string' }, software: { type: 'boolean', default: false } },
      strict: true,
    });
    return { url: values.url ?? ARG_DEFAULTS.url, software: values.software };
  } catch (e) {
    throw new ArgError(e instanceof Error ? e.message : String(e));
  }
}

const THREE_ERROR = /^THREE\./;

export const PIPELINE_VIEWPORT: Viewport = { width: 640, height: 400, dpr: 1 };

/** Puts Chromium on SwiftShader, its CPU WebGPU adapter, whatever GPU the
 *  host has. */
export const SOFTWARE_ADAPTER_ARGS = ['--use-webgpu-adapter=swiftshader'];

export function isRendererDiagnostic(type: string, text: string): boolean {
  return type === 'error' && THREE_ERROR.test(text);
}

/** An uncaught exception in the page: a node-graph build throws before any
 *  WGSL reaches the device. */
export function pageErrorDiagnostic(message: string): string {
  return `uncaught: ${message}`;
}

export type VisitOutcome =
  | { readonly kind: 'clean'; readonly adapter: string }
  | { readonly kind: 'diagnostics'; readonly adapter: string; readonly lines: readonly string[] }
  | { readonly kind: 'boot-failed'; readonly reason: string }
  | { readonly kind: 'not-software'; readonly adapter: string };

export interface VisitResult {
  readonly scenario: ScenarioName;
  readonly outcome: VisitOutcome;
}

export interface AdapterSeen {
  /** What the page's WebGPU adapter calls itself. */
  readonly name: string;
  readonly isSoftware: boolean;
}

export function judgeVisit(
  diagnostics: readonly string[],
  adapter: AdapterSeen,
  requireSoftware: boolean,
): VisitOutcome {
  if (requireSoftware && !adapter.isSoftware) return { kind: 'not-software', adapter: adapter.name };
  if (diagnostics.length > 0) return { kind: 'diagnostics', adapter: adapter.name, lines: diagnostics };
  return { kind: 'clean', adapter: adapter.name };
}

export function pipelineExitCode(results: readonly VisitResult[]): 0 | 1 {
  return results.every((r) => r.outcome.kind === 'clean') ? 0 : 1;
}

/** Each distinct diagnostic once: a broken pipeline re-reports every frame. */
export function distinctLines(lines: readonly string[]): readonly string[] {
  return [...new Set(lines)];
}

export function describeOutcome({ scenario, outcome }: VisitResult): string {
  switch (outcome.kind) {
    case 'clean':
      return `${scenario}: clean on ${outcome.adapter}`;
    case 'diagnostics': {
      const distinct = distinctLines(outcome.lines);
      return `${scenario}: ${outcome.lines.length} renderer diagnostic(s), ${distinct.length} distinct, `
        + `on ${outcome.adapter}\n${distinct.map((l) => `  ${l}`).join('\n')}`;
    }
    case 'boot-failed':
      return `${scenario}: boot failed — ${outcome.reason}`;
    case 'not-software':
      return `${scenario}: --software asked for SwiftShader and the page got ${outcome.adapter}`;
  }
}
