// CLI parsing for the perf runner. Flag reference: README.md#invocation.

import { parseArgs, type ParseArgsConfig } from 'node:util';
import {
  REQUESTABLE_GPU_FRAME_METHODS,
  type GpuFrameMethod,
} from '../../src/client/debug/frame-cost/frame-cost-pure';
import {
  EMPTY_PASSES_DEFAULT,
  PRICED_PASS_KEYS,
  type PricedPassKey,
} from '../../src/client/debug/frame-cost/passes/passes-pure';
import type { FramePacing } from '../../src/client/scene/frame-loop/frame-loop';
import {
  COMPUTE_ROW, CPU_ROW, DEFAULT_DWELL_FRAMES, DEFAULT_DWELL_PACING, DWELL_PACINGS, DWELL_READBACK_EVERY_FRAMES,
  THROUGHPUT_WINDOW_FRAMES,
} from './dwell/dwell-pure';
import { DEFAULT_SWEEP_SCALES } from './sweep/sweep-pure';
import { RUN_FILE_SUFFIX, parseRunFilePath, type RunFilePath } from './run-file/run-file';
import { DEFAULT_QUIET_MS } from './settle-pure';
import { BACKENDS, SCENARIO_NAMES, isScenarioName, type Backend, type ScenarioName } from './scenarios';

export const MODES = ['differential', 'probe', 'dwell', 'sweep'] as const;
export type Mode = (typeof MODES)[number];

/** `--roundtrip idle`: the same frames between the two dwells with nothing
 *  toggled — the time-matched control for a pass round trip. */
export const ROUNDTRIP_IDLE = 'idle';
export type RoundTrip = PricedPassKey | typeof ROUNDTRIP_IDLE;

/** `--accept <scenario>|<backend>[|compute|cpu]:<bead>` — a mark the PR
 *  accepted, recorded in the pin as provenance for the value now pinned. */
export interface AcceptedMark {
  readonly key: string;
  readonly bead: string;
}

export interface RunArgs {
  readonly help: boolean;
  readonly url: string;
  readonly scenarios: readonly ScenarioName[];
  readonly backend: Backend;
  readonly mode: Mode;
  readonly passes: readonly string[] | undefined;
  /** differential: roster passes switched OFF before the sweep and restored
   *  after it, so the priced rows describe a frame without them. */
  readonly preDisable: readonly PricedPassKey[] | undefined;
  /** differential: keep the adaptation measurement unparked for the sweep
   *  (`/src/client/hdr/exposure/park/README.md#the-lever`). */
  readonly noPark: boolean;
  /** differential and dwell: refill the per-star A_V cache every frame, which
   *  the camera-displacement gate skips at every canon vantage
   *  (`/src/client/debug/frame-cost/passes/README.md#the-extinction-rows`). */
  readonly forceRecompute: boolean;
  readonly method: GpuFrameMethod | undefined;
  readonly budgetMs: number;
  readonly dwellFrames: number | undefined;
  readonly emptyPasses: number | undefined;
  readonly warmupFrames: number | undefined;
  readonly settleFrames: number | undefined;
  readonly interleave: boolean;
  readonly headed: boolean;
  readonly width: number;
  readonly height: number;
  readonly dpr: number;
  readonly quietMs: number;
  readonly chromeArgs: readonly string[];
  /** URL-fragment switches appended to every scenario's boot URL, after the
   *  backend's own; the leading `#` is optional. */
  readonly hash: string;
  /** dwell and sweep: frames whose deltas count, per dwell. */
  readonly frames: number;
  /** dwell and sweep: rendered frames between statistic readbacks, held
   *  there for each dwell's duration. Several values run the scenario once
   *  per cadence, which is a probe rather than a comparable run
   *  (`dwell/README.md`). */
  readonly readbackEvery: readonly number[];
  /** dwell and sweep: what schedules the next frame (`dwell/README.md#pacing`). */
  readonly pacing: FramePacing;
  /** dwell: a priceFrame pass key, or `idle`, applied between two dwells. */
  readonly roundtrip: RoundTrip | undefined;
  readonly scales: readonly number[];
  readonly json: RunFilePath | undefined;
  readonly baseline: string | undefined;
  /** dwell: write this run as the pin (needs --json, the run it cites). */
  readonly pin: string | undefined;
  /** dwell: compare this run against a pin; any ✗ fails the run. */
  readonly againstPin: string | undefined;
  readonly accept: readonly AcceptedMark[];
  /** Idle time between contexts, so each starts cold. */
  readonly cooldownMs: number;
}

export const ARG_DEFAULTS = {
  url: 'http://localhost:5173',
  scenario: 'sol',
  backend: 'webgpu',
  mode: 'differential',
  budgetMs: 180_000,
  width: 1280,
  height: 800,
  dpr: 2,
  quietMs: DEFAULT_QUIET_MS,
  frames: DEFAULT_DWELL_FRAMES,
  readbackEvery: String(DWELL_READBACK_EVERY_FRAMES),
  pacing: DEFAULT_DWELL_PACING,
  scales: DEFAULT_SWEEP_SCALES.join(','),
  cooldownMs: 0,
} as const;

export class ArgError extends Error {}

function runFileFlag(path: string | undefined): RunFilePath | undefined {
  if (path === undefined) return undefined;
  const parsed = parseRunFilePath('--json', path);
  if (parsed.error !== null) throw new ArgError(parsed.error);
  return parsed.path;
}

const OPTIONS = {
  help: { type: 'boolean', short: 'h', default: false },
  url: { type: 'string', default: ARG_DEFAULTS.url },
  scenario: { type: 'string', default: ARG_DEFAULTS.scenario },
  backend: { type: 'string', default: ARG_DEFAULTS.backend },
  mode: { type: 'string', default: ARG_DEFAULTS.mode },
  passes: { type: 'string' },
  'pre-disable': { type: 'string' },
  'no-park': { type: 'boolean', default: false },
  'force-recompute': { type: 'boolean', default: false },
  method: { type: 'string' },
  'budget-ms': { type: 'string', default: String(ARG_DEFAULTS.budgetMs) },
  'dwell-frames': { type: 'string' },
  'empty-passes': { type: 'string' },
  'warmup-frames': { type: 'string' },
  'settle-frames': { type: 'string' },
  'no-interleave': { type: 'boolean', default: false },
  headed: { type: 'boolean', default: false },
  width: { type: 'string', default: String(ARG_DEFAULTS.width) },
  height: { type: 'string', default: String(ARG_DEFAULTS.height) },
  dpr: { type: 'string', default: String(ARG_DEFAULTS.dpr) },
  'quiet-ms': { type: 'string', default: String(ARG_DEFAULTS.quietMs) },
  'chrome-arg': { type: 'string', multiple: true, default: [] },
  hash: { type: 'string', default: '' },
  frames: { type: 'string', default: String(ARG_DEFAULTS.frames) },
  'readback-every': { type: 'string', default: ARG_DEFAULTS.readbackEvery },
  pacing: { type: 'string', default: ARG_DEFAULTS.pacing },
  roundtrip: { type: 'string' },
  scales: { type: 'string', default: ARG_DEFAULTS.scales },
  json: { type: 'string' },
  baseline: { type: 'string' },
  pin: { type: 'string' },
  'against-pin': { type: 'string' },
  accept: { type: 'string', multiple: true, default: [] },
  'cooldown-ms': { type: 'string', default: String(ARG_DEFAULTS.cooldownMs) },
} satisfies ParseArgsConfig['options'];

export function usage(): string {
  return [
    'Usage: pnpm run perf -- [flags]',
    `  --scenario <names>       comma list of ${SCENARIO_NAMES.join('|')}, or all   (default ${ARG_DEFAULTS.scenario})`,
    `  --backend <name>         ${BACKENDS.join('|')}                         (default ${ARG_DEFAULTS.backend})`,
    `  --mode <name>            ${MODES.join('|')}   (default ${ARG_DEFAULTS.mode})`,
    '  --passes <keys>          comma list of priceFrame pass keys        (default: every present pass)',
    '  --pre-disable <keys>     differential: switch these passes OFF for the whole sweep (restored after)',
    '  --no-park                differential: keep the adaptation measurement unparked for the sweep',
    '  --force-recompute        differential and dwell: run the extinction kernel every frame (a parked camera skips it)',
    `  --method <clock>         ${REQUESTABLE_GPU_FRAME_METHODS.join('|')}       (default: the adapter\'s best)`,
    `  --budget-ms <n>          whole-sweep wall-clock ceiling            (default ${ARG_DEFAULTS.budgetMs})`,
    '  --dwell-frames <n>  --warmup-frames <n>  --settle-frames <n>       (default: priceFrame\'s own)',
    `  --empty-passes <n>       emptyPass row: empty passes added; savedMs bounds all n, never n× one (default ${EMPTY_PASSES_DEFAULT})`,
    '  --no-interleave          single-baseline sweep (drift-exposed)',
    '  --headed                 headed Chrome; headed and headless never compare',
    `  --width <px> --height <px> --dpr <n>                               (default ${ARG_DEFAULTS.width}x${ARG_DEFAULTS.height} @ ${ARG_DEFAULTS.dpr})`,
    `  --quiet-ms <n>           render-gate idle required before measuring (default ${ARG_DEFAULTS.quietMs})`,
    `  --url <base>             a RUNNING dev server                       (default ${ARG_DEFAULTS.url})`,
    '  --chrome-arg=<switch>    extra Chromium switch, repeatable (the = form, since the value starts with a dash)',
    '  --hash <fragment>        URL-fragment switches for every boot, e.g. webgpu-gate=force',
    `  --frames <n>             dwell and sweep: frames per dwell         (default ${ARG_DEFAULTS.frames})`,
    `  --readback-every <list>  dwell and sweep: frames between statistic readbacks, pinned per dwell; several = one context each (default ${ARG_DEFAULTS.readbackEvery})`,
    `  --pacing <${DWELL_PACINGS.join('|')}>     dwell and sweep: next frame when the GPU has room, or on rAF (default ${ARG_DEFAULTS.pacing})`,
    `  --roundtrip <pass|${ROUNDTRIP_IDLE}>  dwell: dwell, hold the pass off for --frames then restore it, dwell again`,
    `  --scales <list>          sweep: viewport scales                    (default ${ARG_DEFAULTS.scales})`,
    `  --json <path>            write the whole run as stellata-perf/2, gzipped (the path ends ${RUN_FILE_SUFFIX})`,
    '  --baseline <path>        diff this run against a saved one and print the verdicts',
    '  --pin <path>             dwell: write this run as the perf pin (with --json; /RELEASING.md#perf-pin)',
    '  --against-pin <path>     dwell: verdicts against a pin; a ✗ or a refused row exits 1',
    '  --accept <scenario>|<backend>[|compute|cpu]:<bead>  dwell, with --pin: accept a ✗ and pin its value, repeatable',
    `  --cooldown-ms <n>        idle between contexts so each starts cold    (default ${ARG_DEFAULTS.cooldownMs})`,
    'Contexts run in the scenario order given; all = the canon order.',
    'Exit codes: 0 ok · 1 scenario failed / refused / software adapter · 2 bad flags or unreachable url · 3 not armed',
  ].join('\n');
}

/**
 * A flag the chosen mode ignores is an
 * error rather than a no-op: the in-app instrument refuses a pin it cannot
 * honour rather than switching clocks underneath the caller
 * (`/src/client/debug/frame-cost/README.md#preconditions`), and a table
 * stamped `raf-delta` after `--method timestamp` was asked for is the same
 * lie with a typed command line in front of it.
 */
const MODE_ONLY_FLAGS: Readonly<Record<string, readonly Mode[]>> = {
  passes: ['differential'],
  'pre-disable': ['differential'],
  'no-park': ['differential'],
  'force-recompute': ['differential', 'dwell'],
  method: ['differential'],
  'budget-ms': ['differential'],
  'dwell-frames': ['differential'],
  'empty-passes': ['differential'],
  'settle-frames': ['differential'],
  'no-interleave': ['differential'],
  frames: ['dwell', 'sweep'],
  'readback-every': ['dwell', 'sweep'],
  pacing: ['dwell', 'sweep'],
  roundtrip: ['dwell'],
  scales: ['sweep'],
  pin: ['dwell'],
  'against-pin': ['dwell'],
  accept: ['dwell'],
};

const ACCEPT_KEY = new RegExp(`^(${SCENARIO_NAMES.join('|')})\\|(${BACKENDS.join('|')})(\\|(?:${COMPUTE_ROW}|${CPU_ROW}))?$`);

/** The whole canon in canon order. Order, not membership: a pin's rows are
 *  only ever compared against a row taken at the same position, so a
 *  permutation pins ten rows no later run reaches
 *  (`pins/README.md#run-position`). */
function isCanonOrder(scenarios: readonly ScenarioName[]): boolean {
  return scenarios.length === SCENARIO_NAMES.length
    && scenarios.every((name, i) => name === SCENARIO_NAMES[i]);
}

export function parseAccept(raw: string): AcceptedMark {
  const at = raw.indexOf(':');
  const key = at < 0 ? raw : raw.slice(0, at);
  const bead = at < 0 ? '' : raw.slice(at + 1).trim();
  if (!ACCEPT_KEY.test(key) || bead.length === 0) {
    throw new ArgError(`--accept takes <scenario>|<backend>[|${COMPUTE_ROW}|${CPU_ROW}]:<bead-id>; got '${raw}'`);
  }
  return { key, bead };
}

/** `pnpm run <script> -- <flags>` hands the script the `--` itself, which a
 *  strict parseArgs reads as a positional. */
export function withoutPassthroughDash(argv: readonly string[]): string[] {
  return argv[0] === '--' ? argv.slice(1) : [...argv];
}

export function parseRunArgs(argv: readonly string[]): RunArgs {
  let values: Record<string, unknown>;
  // Which flags were actually typed, as against which carry a default. Only
  // the typed set can be checked for mode compatibility.
  let supplied: Set<string>;
  const args = withoutPassthroughDash(argv);
  try {
    const parsed = parseArgs({ args, options: OPTIONS, strict: true, tokens: true });
    values = parsed.values;
    supplied = new Set(
      parsed.tokens.flatMap((t) => (t.kind === 'option' ? [t.name] : [])),
    );
  } catch (e) {
    throw new ArgError((e as Error).message);
  }

  const str = (name: string): string | undefined => values[name] as string | undefined;

  const oneOf = <T extends string>(name: string, allowed: readonly T[]): T => {
    const v = str(name) as T;
    if (!allowed.includes(v)) {
      throw new ArgError(`--${name} must be one of ${allowed.join(', ')}; got '${v}'`);
    }
    return v;
  };

  const optionalOneOf = <T extends string>(name: string, allowed: readonly T[]): T | undefined =>
    str(name) === undefined ? undefined : oneOf(name, allowed);

  const num = (name: string): number => {
    const raw = str(name)!;
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) throw new ArgError(`--${name} must be a positive number; got '${raw}'`);
    return n;
  };

  const optionalNum = (name: string): number | undefined =>
    str(name) === undefined ? undefined : num(name);

  const nonNegativeNum = (name: string): number => {
    const raw = str(name)!;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) throw new ArgError(`--${name} must be zero or a positive number; got '${raw}'`);
    return n;
  };

  const list = (name: string): string[] | undefined =>
    str(name)?.split(',').map((s) => s.trim()).filter((s) => s.length > 0);

  const numberList = (name: string): number[] => {
    const parsed = (list(name) ?? []).map((raw) => {
      const n = Number(raw);
      if (!Number.isFinite(n) || n <= 0) {
        throw new ArgError(`--${name} takes positive numbers; got '${raw}'`);
      }
      return n;
    });
    if (parsed.length === 0) throw new ArgError(`--${name} names nothing`);
    return parsed;
  };

  const wholeNumberList = (name: string): number[] => {
    const parsed = numberList(name);
    for (const n of parsed) {
      if (!Number.isInteger(n)) throw new ArgError(`--${name} counts frames; got '${n}'`);
    }
    return parsed;
  };

  const isPassKey = (key: string): key is PricedPassKey =>
    PRICED_PASS_KEYS.includes(key as PricedPassKey);

  const passKeys = (flag: string): PricedPassKey[] | undefined => {
    const keys = list(flag);
    for (const key of keys ?? []) {
      if (!isPassKey(key)) {
        throw new ArgError(`--${flag} names no such pass: '${key}'. Known: ${PRICED_PASS_KEYS.join(', ')}`);
      }
    }
    return keys as PricedPassKey[] | undefined;
  };
  const passes = passKeys('passes');
  const preDisable = passKeys('pre-disable');
  for (const key of preDisable ?? []) {
    if (passes?.includes(key)) {
      throw new ArgError(`--pre-disable '${key}' is also in --passes: a pass held off cannot be priced`);
    }
  }

  const requestedRoundTrip = str('roundtrip');
  if (requestedRoundTrip !== undefined
    && requestedRoundTrip !== ROUNDTRIP_IDLE && !isPassKey(requestedRoundTrip)) {
    throw new ArgError(
      `--roundtrip names no such pass: '${requestedRoundTrip}'. `
      + `Known: ${PRICED_PASS_KEYS.join(', ')}, or ${ROUNDTRIP_IDLE}`);
  }
  const roundtrip: RoundTrip | undefined = requestedRoundTrip;

  const requested = list('scenario') ?? [];
  const scenarios = requested.includes('all') ? [...SCENARIO_NAMES] : requested.map((name) => {
    if (!isScenarioName(name)) {
      throw new ArgError(`--scenario must name ${SCENARIO_NAMES.join(', ')} or all; got '${name}'`);
    }
    return name;
  });
  if (scenarios.length === 0) throw new ArgError('--scenario names nothing');

  const mode = oneOf('mode', MODES);
  for (const [flag, modes] of Object.entries(MODE_ONLY_FLAGS)) {
    if (supplied.has(flag) && !modes.includes(mode)) {
      throw new ArgError(
        `--${flag} is read by --mode ${modes.join(' and ')} only; this run is --mode ${mode}, ` +
        'which would ignore it. Drop the flag or change the mode.',
      );
    }
  }

  // A cadence list runs the same scenario|backend more than once, so its
  // rows share a diff key and no two of them are each other's comparison.
  // A probe, and refused wherever a run is read against another table.
  const readbackEvery = wholeNumberList('readback-every');
  if (readbackEvery.length > 1) {
    for (const flag of ['pin', 'against-pin', 'baseline']) {
      if (str(flag) !== undefined) {
        throw new ArgError(
          `--readback-every names ${readbackEvery.length} cadences, so a scenario is visited `
          + `once per cadence and its rows share a diff key: --${flag} needs a single cadence`);
      }
    }
  }

  const pacing = oneOf('pacing', DWELL_PACINGS);
  const frames = num('frames');
  if (pacing === 'gpu' && (mode === 'dwell' || mode === 'sweep') && frames < THROUGHPUT_WINDOW_FRAMES) {
    throw new ArgError(
      `--frames ${frames} under GPU pacing: the gated throughput is read in windows of `
      + `${THROUGHPUT_WINDOW_FRAMES} frames, so a shorter dwell has nothing to gate on`);
  }

  const accept = (values.accept as string[]).map(parseAccept);
  if (str('pin') !== undefined && str('json') === undefined) {
    throw new ArgError('--pin needs --json: the pin cites the run file its rows were summarised from');
  }
  const backend = oneOf('backend', BACKENDS);
  if (str('pin') !== undefined && !isCanonOrder(scenarios)) {
    throw new ArgError(
      '--pin needs --scenario all, in canon order: a pin missing a row narrows the gate '
      + 'silently, and a reordered one pins every row at a position no later run visits it at',
    );
  }
  if (accept.length > 0 && str('pin') === undefined) {
    throw new ArgError('--accept records a mark into the pin being written; it needs --pin');
  }

  return {
    help: values.help as boolean,
    url: str('url')!,
    scenarios,
    backend,
    mode,
    passes,
    preDisable,
    noPark: values['no-park'] as boolean,
    forceRecompute: values['force-recompute'] as boolean,
    method: optionalOneOf('method', REQUESTABLE_GPU_FRAME_METHODS),
    budgetMs: num('budget-ms'),
    dwellFrames: optionalNum('dwell-frames'),
    emptyPasses: optionalNum('empty-passes'),
    warmupFrames: optionalNum('warmup-frames'),
    settleFrames: optionalNum('settle-frames'),
    interleave: !(values['no-interleave'] as boolean),
    headed: values.headed as boolean,
    width: num('width'),
    height: num('height'),
    dpr: num('dpr'),
    quietMs: num('quiet-ms'),
    chromeArgs: values['chrome-arg'] as string[],
    hash: (str('hash') ?? '').replace(/^#/, ''),
    frames,
    readbackEvery,
    pacing,
    roundtrip,
    scales: numberList('scales'),
    json: runFileFlag(str('json')),
    baseline: str('baseline'),
    pin: str('pin'),
    againstPin: str('against-pin'),
    accept,
    cooldownMs: nonNegativeNum('cooldown-ms'),
  };
}

/** `pnpm run perf:pin` — the pin from saved run files, offline. */
export interface PinArgs {
  readonly help: boolean;
  /** Run files; a row comes from the newest one holding it sound, whatever
   *  order they were named in. */
  readonly runs: readonly string[];
  /** Destination; defaults to `pinPathFor(<adapter slug of the runs>)`. */
  readonly pin: string | undefined;
  readonly accept: readonly AcceptedMark[];
  readonly dryRun: boolean;
}

const PIN_OPTIONS = {
  help: { type: 'boolean', short: 'h', default: false },
  pin: { type: 'string' },
  accept: { type: 'string', multiple: true, default: [] },
  'dry-run': { type: 'boolean', default: false },
} satisfies ParseArgsConfig['options'];

export function pinUsage(): string {
  return [
    'Usage: pnpm run perf:pin -- <run.json.gz>... [flags]',
    '  <run.json.gz>...         saved --json runs of ONE commit, any order; a row comes from the newest holding it sound',
    '  --pin <path>             the pin to write                          (default scripts/perf/pins/<adapter slug>.json)',
    '  --accept <scenario>|<backend>[|compute|cpu]:<bead>  accept a ✗ against the pin being replaced, repeatable',
    '  --dry-run                print the rows, their runs and the verdicts; write nothing',
    'Exit codes: 0 written (or a clean dry run) · 1 refused · 2 bad flags or an unreadable run file',
  ].join('\n');
}

export function parsePinArgs(argv: readonly string[]): PinArgs {
  const args = withoutPassthroughDash(argv);
  let values: Record<string, unknown>;
  let runs: string[];
  try {
    ({ values, positionals: runs } = parseArgs({ args, options: PIN_OPTIONS, strict: true, allowPositionals: true }));
  } catch (e) {
    throw new ArgError((e as Error).message);
  }
  const help = values.help as boolean;
  if (!help && runs.length === 0) throw new ArgError('name at least one saved run file');
  return {
    help,
    runs,
    pin: values.pin as string | undefined,
    accept: (values.accept as string[]).map(parseAccept),
    dryRun: values['dry-run'] as boolean,
  };
}

/** `pnpm run survivors` — the canon-vantage survivor counts, no clock. */
export interface SurvivorsArgs {
  readonly url: string;
  readonly json: RunFilePath | null;
}

/** Here rather than beside the instrument so a test can reach it: survivors.ts
 *  imports Playwright as a value (README.md#files). */
export function parseSurvivorsArgs(argv: readonly string[]): SurvivorsArgs {
  try {
    const { values } = parseArgs({
      args: withoutPassthroughDash(argv),
      options: { url: { type: 'string' }, json: { type: 'string' } },
      strict: true,
    });
    return { url: values.url ?? ARG_DEFAULTS.url, json: runFileFlag(values.json) ?? null };
  } catch (e) {
    throw new ArgError(e instanceof Error ? e.message : String(e));
  }
}
