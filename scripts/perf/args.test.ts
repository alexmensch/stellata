import { describe, expect, it } from 'vitest';
import {
  ARG_DEFAULTS, ArgError, MODES, ROUNDTRIP_IDLE,
  parsePinArgs, parseRunArgs, parseSurvivorsArgs, pinUsage, usage,
} from './args';
import { DEFAULT_SWEEP_SCALES } from './sweep/sweep-pure';
import { DEFAULT_DWELL_PACING, DWELL_READBACK_EVERY_FRAMES, THROUGHPUT_WINDOW_FRAMES } from './dwell/dwell-pure';
import { BACKENDS, SCENARIO_NAMES } from './scenarios';

describe('parseRunArgs', () => {
  it('fills every default from ARG_DEFAULTS and leaves priceFrame knobs unset', () => {
    const a = parseRunArgs([]);
    expect(a).toEqual({
      help: false,
      url: ARG_DEFAULTS.url,
      scenarios: [ARG_DEFAULTS.scenario],
      backend: ARG_DEFAULTS.backend,
      mode: ARG_DEFAULTS.mode,
      passes: undefined,
      preDisable: undefined,
      noPark: false,
      forceRecompute: false,
      method: undefined,
      budgetMs: ARG_DEFAULTS.budgetMs,
      dwellFrames: undefined,
      warmupFrames: undefined,
      settleFrames: undefined,
      interleave: true,
      headed: false,
      width: ARG_DEFAULTS.width,
      height: ARG_DEFAULTS.height,
      dpr: ARG_DEFAULTS.dpr,
      quietMs: ARG_DEFAULTS.quietMs,
      chromeArgs: [],
      hash: '',
      frames: ARG_DEFAULTS.frames,
      readbackEvery: [DWELL_READBACK_EVERY_FRAMES],
      pacing: DEFAULT_DWELL_PACING,
      roundtrip: undefined,
      scales: [...DEFAULT_SWEEP_SCALES],
      json: undefined,
      baseline: undefined,
      pin: undefined,
      againstPin: undefined,
      accept: [],
      cooldownMs: ARG_DEFAULTS.cooldownMs,
    });
  });

  const PIN_RUN = ['--mode', 'dwell', '--scenario', 'all', '--json', 'run.json.gz', '--pin', 'scripts/perf/pins/x.json'];

  it('takes the pin flags in dwell mode, --accept as key:bead pairs, and a zero cool-down', () => {
    const a = parseRunArgs([
      ...PIN_RUN,
      '--accept', 'sol|webgpu:bead-1', '--accept', 'mw50|webgpu: bead-2', '--accept', 'mw120|webgpu|compute:bead-3',
      '--accept', 'mw50|webgpu|cpu:bead-4',
      '--against-pin', 'scripts/perf/pins/y.json', '--cooldown-ms', '120000',
    ]);
    expect(a.pin).toBe('scripts/perf/pins/x.json');
    expect(a.againstPin).toBe('scripts/perf/pins/y.json');
    expect(a.accept).toEqual([
      { key: 'sol|webgpu', bead: 'bead-1' },
      { key: 'mw50|webgpu', bead: 'bead-2' },
      { key: 'mw120|webgpu|compute', bead: 'bead-3' },
      { key: 'mw50|webgpu|cpu', bead: 'bead-4' },
    ]);
    expect(a.cooldownMs).toBe(120000);
    expect(parseRunArgs(['--cooldown-ms', '0']).cooldownMs).toBe(0);
  });

  it('refuses --pin without --json, --accept without --pin, a malformed --accept, and a negative cool-down', () => {
    expect(() => parseRunArgs(['--mode', 'dwell', '--pin', 'p.json'])).toThrow(/needs --json/);
    expect(() => parseRunArgs(['--mode', 'dwell', '--accept', 'sol|webgpu:bead-1'])).toThrow(/needs --pin/);
    expect(() => parseRunArgs([...PIN_RUN, '--accept', 'sol:bead-1']))
      .toThrow(/<scenario>\|<backend>\[\|compute\|cpu\]:<bead-id>/);
    expect(() => parseRunArgs([...PIN_RUN, '--accept', 'sol|webgpu|render:bead-1'])).toThrow(ArgError);
    expect(() => parseRunArgs([...PIN_RUN, '--accept', 'sol|webgpu']))
      .toThrow(ArgError);
    expect(() => parseRunArgs(['--cooldown-ms=-1'])).toThrow(/zero or a positive/);
  });

  // A pin summarises whatever the run measured, so a two-context run would
  // write a two-row pin and every later comparison would silently lose the
  // other three. A PERMUTED run covers the canon and is refused all the same:
  // its rows sit at positions no later run visits them at, so the pin it
  // writes refuses every row of the next comparison instead.
  it('refuses --pin unless the run is the whole canon, in canon order', () => {
    const pinned = (...flags: string[]): string[] =>
      ['--mode', 'dwell', ...flags, '--json', 'r.json.gz', '--pin', 'p.json'];
    for (const flags of [
      [],
      ['--scenario', 'mw120,sol'],
      ['--scenario', 'lg,mw50,earth,sol,mw120'],
      ['--scenario', 'mw120,sol,earth,mw50,lg,lg'],
    ]) {
      expect(() => parseRunArgs(pinned(...flags))).toThrow(/--pin needs --scenario all/);
    }
    expect(parseRunArgs(pinned('--scenario', 'all')).pin).toBe('p.json');
    const spelled = pinned('--scenario', 'mw120,sol,earth,mw50,lg');
    expect(parseRunArgs(spelled).pin).toBe('p.json');
    expect(parseRunArgs(['--mode', 'dwell', '--scenario', 'mw120,sol', '--against-pin', 'p.json']).againstPin)
      .toBe('p.json');
  });

  it('takes --hash with or without the leading #, in every mode', () => {
    expect(parseRunArgs(['--hash', 'webgpu-gate=force']).hash).toBe('webgpu-gate=force');
    expect(parseRunArgs(['--mode', 'probe', '--hash', '#webgpu-gate=force']).hash).toBe('webgpu-gate=force');
  });

  it('refuses the pin flags outside dwell mode', () => {
    expect(() => parseRunArgs(['--json', 'r.json.gz', '--pin', 'p.json'])).toThrow(/--mode dwell only/);
    expect(() => parseRunArgs(['--against-pin', 'p.json'])).toThrow(/--mode dwell only/);
  });

  it('takes a pass key or the idle control as --roundtrip, in dwell mode', () => {
    expect(parseRunArgs(['--mode', 'dwell', '--roundtrip', 'localDepth']).roundtrip).toBe('localDepth');
    expect(parseRunArgs(['--mode', 'dwell', '--roundtrip', ROUNDTRIP_IDLE]).roundtrip).toBe('idle');
  });

  it('takes --pacing in dwell and sweep', () => {
    expect(parseRunArgs(['--mode', 'dwell', '--pacing', 'raf']).pacing).toBe('raf');
    expect(parseRunArgs(['--mode', 'sweep', '--pacing', 'gpu']).pacing).toBe('gpu');
  });

  it(`refuses a GPU-paced dwell shorter than one ${THROUGHPUT_WINDOW_FRAMES}-frame throughput window`, () => {
    const short = String(THROUGHPUT_WINDOW_FRAMES - 1);
    expect(() => parseRunArgs(['--mode', 'dwell', '--frames', short])).toThrow(ArgError);
    expect(parseRunArgs(['--mode', 'dwell', '--frames', short, '--pacing', 'raf']).frames)
      .toBe(THROUGHPUT_WINDOW_FRAMES - 1);
  });

  it('takes --readback-every as whole frames, in dwell and sweep', () => {
    expect(parseRunArgs(['--mode', 'dwell', '--readback-every', '1']).readbackEvery).toEqual([1]);
    expect(parseRunArgs(['--mode', 'sweep', '--readback-every', '8']).readbackEvery).toEqual([8]);
  });

  it('takes a cadence list, which a probe run visits one context per value at', () => {
    expect(parseRunArgs(['--mode', 'dwell', '--readback-every', '4,1,2, 8']).readbackEvery)
      .toEqual([4, 1, 2, 8]);
  });

  // Each cadence revisits the same scenario|backend, so the rows share a
  // diff key and none of them is another's comparison.
  it('refuses a cadence list wherever the run is read against another table', () => {
    for (const flags of [
      [...PIN_RUN, '--readback-every', '1,4'],
      ['--mode', 'dwell', '--against-pin', 'p.json', '--readback-every', '1,4'],
      ['--mode', 'dwell', '--baseline', 'b.json', '--readback-every', '1,4'],
    ]) {
      expect(() => parseRunArgs(flags)).toThrow(/needs a single cadence/);
    }
    expect(parseRunArgs([...PIN_RUN, '--readback-every', '4']).readbackEvery).toEqual([4]);
  });

  it('parses comma lists and repeated flags', () => {
    const a = parseRunArgs([
      '--scenario', 'sol, mw120',
      '--passes', 'localDepth,reduction',
      '--chrome-arg=--use-angle=metal',
      '--chrome-arg=--foo',
    ]);
    expect(a.scenarios).toEqual(['sol', 'mw120']);
    expect(a.passes).toEqual(['localDepth', 'reduction']);
    expect(a.chromeArgs).toEqual(['--use-angle=metal', '--foo']);
  });

  it('takes --pre-disable as pass keys and --no-park, in differential mode', () => {
    const a = parseRunArgs([
      '--passes', 'statisticWrites', '--pre-disable', 'mwBand, lgEmission', '--no-park',
    ]);
    expect(a.passes).toEqual(['statisticWrites']);
    expect(a.preDisable).toEqual(['mwBand', 'lgEmission']);
    expect(a.noPark).toBe(true);
  });

  it('takes --force-recompute in differential mode and in dwell mode', () => {
    expect(parseRunArgs(['--force-recompute']).forceRecompute).toBe(true);
    expect(parseRunArgs(['--mode', 'dwell', '--force-recompute']).forceRecompute).toBe(true);
  });

  it('refuses --force-recompute outside the two modes that read it', () => {
    expect(() => parseRunArgs(['--mode', 'sweep', '--force-recompute']))
      .toThrow(/force-recompute/);
  });

  it('refuses a pass that is both held off and priced', () => {
    expect(() => parseRunArgs(['--passes', 'mwBand,statisticWrites', '--pre-disable', 'mwBand']))
      .toThrow(/also in --passes/);
  });

  it('drops the -- that pnpm run forwards ahead of the flags', () => {
    expect(parseRunArgs(['--', '--scenario', 'lg']).scenarios).toEqual(['lg']);
  });

  it('expands all to the five canon vantages in canon order', () => {
    expect(parseRunArgs(['--scenario', 'all']).scenarios).toEqual(SCENARIO_NAMES);
  });

  it('coerces the numeric knobs and the two booleans', () => {
    const a = parseRunArgs([
      '--budget-ms', '90000', '--dwell-frames', '240', '--warmup-frames', '60',
      '--settle-frames', '12', '--empty-passes', '4',
      '--width', '1920', '--height', '1080', '--dpr', '1',
      '--quiet-ms', '2000', '--no-interleave', '--headed', '--method', 'raf-delta',
      '--backend', 'webgpu', '--mode', 'differential',
    ]);
    expect(a.budgetMs).toBe(90000);
    expect(a.dwellFrames).toBe(240);
    expect(a.warmupFrames).toBe(60);
    expect(a.settleFrames).toBe(12);
    expect(a.emptyPasses).toBe(4);
    expect([a.width, a.height, a.dpr]).toEqual([1920, 1080, 1]);
    expect(a.quietMs).toBe(2000);
    expect(a.interleave).toBe(false);
    expect(a.headed).toBe(true);
    expect(a.method).toBe('raf-delta');
    expect(a.backend).toBe('webgpu');
    expect(a.mode).toBe('differential');
  });

  it('takes a bare probe run, which reads none of the mode-only knobs', () => {
    const a = parseRunArgs(['--mode', 'probe', '--backend', 'webgpu', '--headed']);
    expect([a.mode, a.backend, a.headed]).toEqual(['probe', 'webgpu', true]);
  });

  it('lets --warmup-frames through in every mode, since every mode absorbs the same ramp', () => {
    for (const mode of ['differential', 'probe', 'dwell', 'sweep']) {
      expect(parseRunArgs(['--mode', mode, '--warmup-frames', '90']).warmupFrames).toBe(90);
    }
  });

  it('refuses a --json path that is not .json.gz, so the archive stays one format', () => {
    for (const path of ['r.json', 'r.gz', 'r']) {
      expect(() => parseRunArgs(['--json', path])).toThrow(ArgError);
      expect(() => parseRunArgs(['--json', path])).toThrow(`--json ${path}: `);
    }
  });

  it('takes the new modes and the two paths', () => {
    const a = parseRunArgs([
      '--mode', 'sweep', '--frames', '480',
      '--scales', '0.25, 1, 3', '--json', '/tmp/a.json.gz', '--baseline', '/tmp/b.json.gz',
    ]);
    expect(a.mode).toBe('sweep');
    expect(a.backend).toBe('webgpu');
    expect(a.frames).toBe(480);
    expect(a.scales).toEqual([0.25, 1, 3]);
    expect(a.json).toBe('/tmp/a.json.gz');
    expect(a.baseline).toBe('/tmp/b.json.gz');
  });

  it('accepts every mode and backend request it advertises', () => {
    for (const mode of MODES) expect(parseRunArgs(['--mode', mode]).mode).toBe(mode);
    for (const backend of BACKENDS) {
      expect(parseRunArgs(['--backend', backend]).backend).toBe(backend);
    }
  });

  it.each([
    [['--scenario', 'mars'], /--scenario/],
    [['--backend', 'metal'], /--backend/],
    [['--backend', 'both'], /--backend/],
    [['--backend', 'webgl2'], /--backend/],
    [['--mode', 'stopwatch'], /--mode/],
    [['--method', 'stopwatch'], /--method/],
    [['--mode', 'differential', '--method', 'timer-query'], /--method/],
    [['--mode', 'dwell', '--frames', '0'], /--frames/],
    [['--mode', 'sweep', '--scales', '0'], /--scales/],
    [['--mode', 'sweep', '--scales', 'half'], /--scales/],
    [['--mode', 'sweep', '--scales', ' , '], /names nothing/],
    [['--mode', 'dwell', '--method', 'raf-delta'], /--mode dwell, which would ignore it/],
    [['--mode', 'sweep', '--passes', 'localDepth'], /--mode sweep, which would ignore it/],
    [['--mode', 'probe', '--no-interleave'], /--mode probe, which would ignore it/],
    [['--mode', 'differential', '--frames', '120'], /--mode differential, which would ignore it/],
    [['--mode', 'dwell', '--scales', '1,2'], /--mode dwell, which would ignore it/],
    [['--mode', 'dwell', '--empty-passes', '4'], /--mode dwell, which would ignore it/],
    [['--empty-passes', 'four'], /--empty-passes/],
    [['--passes', 'localDepht'], /no such pass/],
    [['--passes', 'localDepth,mwBnad'], /no such pass/],
    [['--pre-disable', 'mwBnad'], /--pre-disable names no such pass/],
    [['--mode', 'dwell', '--pre-disable', 'mwBand'], /--mode dwell, which would ignore it/],
    [['--mode', 'dwell', '--no-park'], /--mode dwell, which would ignore it/],
    [['--mode', 'differential', '--readback-every', '4'], /--mode differential, which would ignore it/],
    [['--mode', 'dwell', '--readback-every', '0'], /--readback-every/],
    [['--mode', 'dwell', '--readback-every', '2.5'], /counts frames/],
    [['--mode', 'differential', '--pacing', 'raf'], /--mode differential, which would ignore it/],
    [['--mode', 'dwell', '--pacing', 'vsync'], /--pacing must be one of gpu, raf/],
    [['--mode', 'dwell', '--roundtrip', 'localDepht'], /--roundtrip names no such pass/],
    [['--mode', 'differential', '--roundtrip', 'localDepth'], /--mode differential, which would ignore it/],
    [['--mode', 'sweep', '--roundtrip', 'idle'], /--mode sweep, which would ignore it/],
    [['--budget-ms', 'soon'], /--budget-ms/],
    [['--dpr', '0'], /--dpr/],
    [['--scenario', ' , '], /names nothing/],
    [['--bogus'], /bogus/],
    [['stray'], /stray/],
  ])('rejects %j as an ArgError', (argv, message) => {
    expect(() => parseRunArgs(argv)).toThrow(ArgError);
    expect(() => parseRunArgs(argv)).toThrow(message);
  });

  it('prints every flag in the usage text', () => {
    const text = usage();
    for (const flag of [
      '--scenario', '--backend', '--mode', '--passes', '--pre-disable', '--no-park', '--method', '--budget-ms',
      '--dwell-frames', '--warmup-frames', '--settle-frames', '--empty-passes',
      '--no-interleave', '--readback-every', '--pacing',
      '--headed', '--width', '--height', '--dpr', '--quiet-ms', '--url', '--chrome-arg', '--hash',
      '--frames', '--roundtrip', '--scales', '--json', '--baseline', '--pin', '--against-pin', '--accept', '--cooldown-ms',
    ]) {
      expect(text).toContain(flag);
    }
    for (const mode of MODES) expect(text).toContain(mode);
    for (const backend of BACKENDS) expect(text).toContain(backend);
  });
});

describe('parsePinArgs — the pin from saved runs', () => {
  it('takes the run files as positionals, in the order given, with the pin flags', () => {
    const a = parsePinArgs([
      '--', '.perf-runs/a.json.gz', '.perf-runs/b.json.gz', '--pin', 'scripts/perf/pins/x.json',
      '--accept', 'mw120|webgpu:bead-1', '--dry-run',
    ]);
    expect(a).toEqual({
      help: false,
      runs: ['.perf-runs/a.json.gz', '.perf-runs/b.json.gz'],
      pin: 'scripts/perf/pins/x.json',
      accept: [{ key: 'mw120|webgpu', bead: 'bead-1' }],
      dryRun: true,
    });
    expect(parsePinArgs(['a.json'])).toEqual({ help: false, runs: ['a.json'], pin: undefined, accept: [], dryRun: false });
  });

  it('needs a run file unless asked for help, and refuses a malformed --accept or an unknown flag', () => {
    expect(() => parsePinArgs([])).toThrow(/at least one saved run file/);
    expect(parsePinArgs(['--help']).help).toBe(true);
    expect(() => parsePinArgs(['a.json', '--accept', 'sol:bead-1'])).toThrow(/<scenario>\|<backend>\[\|compute\|cpu\]:<bead-id>/);
    expect(() => parsePinArgs(['a.json', '--json', 'b.json'])).toThrow(ArgError);
  });

  it('prints every flag in the usage text', () => {
    for (const flag of ['--pin', '--accept', '--dry-run']) expect(pinUsage()).toContain(flag);
  });
});

describe('parseSurvivorsArgs', () => {
  it('defaults the url and writes no file unless asked', () => {
    expect(parseSurvivorsArgs([])).toEqual({ url: ARG_DEFAULTS.url, json: null });
  });

  it('drops the -- that pnpm run forwards ahead of the flags', () => {
    expect(parseSurvivorsArgs(['--', '--url', 'http://localhost:5199', '--json', 'a.json.gz']))
      .toEqual({ url: 'http://localhost:5199', json: 'a.json.gz' });
  });

  it('refuses a --json path that is not .json.gz, so the archive stays one format', () => {
    expect(() => parseSurvivorsArgs(['--json', 'a.json'])).toThrow(/--json a\.json: .*must end \.json\.gz/);
  });

  it('refuses an unknown flag rather than ignoring it', () => {
    expect(() => parseSurvivorsArgs(['--scenario', 'lg'])).toThrow(ArgError);
  });
});
