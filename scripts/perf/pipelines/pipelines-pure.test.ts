import { describe, expect, it } from 'vitest';
import { ARG_DEFAULTS, ArgError } from '../args';
import {
  bootFailed, describeOutcome, distinctLines, isRendererDiagnostic, judgeVisit, pageErrorDiagnostic, parsePipelinesArgs,
  pipelineExitCode, type VisitResult,
} from './pipelines-pure';
import { describeWebGpu } from '../run-pure';
import type { AdapterProbe, WebGpuProbe } from '../schema';

describe('parsePipelinesArgs', () => {
  it('defaults to the dev server on whatever adapter the host gives', () => {
    expect(parsePipelinesArgs([])).toEqual({ url: ARG_DEFAULTS.url, software: false });
  });

  it('drops the -- that pnpm run forwards and reads --software', () => {
    expect(parsePipelinesArgs(['--', '--url', 'http://localhost:5199', '--software']))
      .toEqual({ url: 'http://localhost:5199', software: true });
  });

  it('refuses an unknown flag rather than ignoring it', () => {
    expect(() => parsePipelinesArgs(['--scenario', 'lg'])).toThrow(ArgError);
  });
});

const FAILED = 'THREE.WebGPURenderer: Compute pipeline creation failed (computePipeline_compute_x): bad';
const UNCAPTURED = 'THREE.WebGPURenderer: Uncaptured WebGPU GPUValidationError: [Invalid ComputePipeline]';
function webgpu(vendor: string, architecture: string): WebGpuProbe {
  return { vendor, architecture, device: '', description: '', isFallbackAdapter: false, timestampsAvailable: null };
}
const SOFTWARE_GL = { renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))', vendor: 'Google', timerQuery: false };
const HARDWARE_GL = { renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2)', vendor: 'Apple', timerQuery: false };
const METAL: AdapterProbe = { webgl: HARDWARE_GL, webgpu: webgpu('apple', 'metal-3') };
const SWIFTSHADER: AdapterProbe = { webgl: SOFTWARE_GL, webgpu: webgpu('google', 'swiftshader') };
const METAL_NAME = describeWebGpu(METAL.webgpu);
const SWIFTSHADER_NAME = describeWebGpu(SWIFTSHADER.webgpu);

describe('isRendererDiagnostic', () => {
  it('takes three’s pipeline failures and uncaptured device errors', () => {
    expect(isRendererDiagnostic('error', FAILED)).toBe(true);
    expect(isRendererDiagnostic('error', UNCAPTURED)).toBe(true);
  });

  it('takes the node-graph and binding errors three reports under its other prefixes', () => {
    for (const text of [
      'THREE.TSL: Unsupported type "vec5".',
      'THREE.WebGPUBindingUtils: Unsupported binding "x".',
      'THREE.WebGPUPipelineUtils: Invalid depth function.',
      'THREE.WebGPUNodes: bad node',
      'THREE.WebGPUUniformsGroup: bad group',
    ]) expect(isRendererDiagnostic('error', text)).toBe(true);
  });

  it('leaves other errors and the same text at other levels alone', () => {
    expect(isRendererDiagnostic('warning', FAILED)).toBe(false);
    expect(isRendererDiagnostic('error', 'Failed to load resource: 404')).toBe(false);
    expect(isRendererDiagnostic('error', ` ${FAILED}`)).toBe(false);
  });
});

describe('pageErrorDiagnostic', () => {
  it('marks an uncaught page exception as a diagnostic line', () => {
    expect(pageErrorDiagnostic('Invalid node chaining')).toBe('uncaught: Invalid node chaining');
  });
});

describe('judgeVisit', () => {
  it('is clean with no diagnostics on the adapter it was asked for', () => {
    expect(judgeVisit([], SWIFTSHADER, true)).toEqual({ kind: 'clean', adapter: SWIFTSHADER_NAME });
    expect(judgeVisit([], METAL, false)).toEqual({ kind: 'clean', adapter: METAL_NAME });
  });

  it('carries every diagnostic line', () => {
    expect(judgeVisit([FAILED, UNCAPTURED], METAL, false))
      .toEqual({ kind: 'diagnostics', adapter: METAL_NAME, lines: [FAILED, UNCAPTURED] });
  });

  it('refuses a hardware adapter when SwiftShader was required, diagnostics or not', () => {
    expect(judgeVisit([], METAL, true)).toEqual({ kind: 'not-software', adapter: METAL_NAME });
    expect(judgeVisit([FAILED], METAL, true).kind).toBe('not-software');
  });

  it('judges software-ness on the WebGPU adapter alone, whatever WebGL fell back to', () => {
    const glFellBack: AdapterProbe = { webgl: SOFTWARE_GL, webgpu: webgpu('apple', 'metal-3') };
    expect(judgeVisit([], glFellBack, true)).toEqual({ kind: 'not-software', adapter: METAL_NAME });
  });
});

describe('pipelineExitCode', () => {
  const clean: VisitResult = { scenario: 'sol', outcome: { kind: 'clean', adapter: METAL_NAME } };

  it('is 0 only when every vantage is clean', () => {
    expect(pipelineExitCode([clean, { ...clean, scenario: 'lg' }])).toBe(0);
  });

  it('is 1 on any other outcome', () => {
    for (const outcome of [
      { kind: 'diagnostics', adapter: METAL_NAME, lines: [FAILED] },
      { kind: 'boot-failed', reason: 'gate: no-adapter', consoleTail: [] },
      { kind: 'not-software', adapter: METAL_NAME },
    ] as const) {
      expect(pipelineExitCode([clean, { scenario: 'lg', outcome }])).toBe(1);
    }
  });
});

describe('describeOutcome', () => {
  it('prints each repeated diagnostic once, with the total', () => {
    const text = describeOutcome({
      scenario: 'sol',
      outcome: { kind: 'diagnostics', adapter: METAL_NAME, lines: [UNCAPTURED, FAILED, UNCAPTURED] },
    });
    expect(text.split('\n')).toEqual([
      `sol: 3 renderer diagnostic(s), 2 distinct, on ${METAL_NAME}`,
      `  ${UNCAPTURED}`,
      `  ${FAILED}`,
    ]);
  });

  it('prints a boot failure with the last console lines the page logged', () => {
    const lines = Array.from({ length: 25 }, (_, i) => `[log] line ${i}`);
    const text = describeOutcome({ scenario: 'sol', outcome: bootFailed('not booted after 120000 ms', lines) });
    expect(text.split('\n')).toEqual([
      'sol: boot failed — not booted after 120000 ms',
      ...lines.slice(5).map((l) => `  ${l}`),
    ]);
  });

  it('keeps first-seen order when collapsing', () => {
    expect(distinctLines(['b', 'a', 'b'])).toEqual(['b', 'a']);
  });
});
