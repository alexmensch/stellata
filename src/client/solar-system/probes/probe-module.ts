// The probe ObjectKindModule — load/attach plus every capability leg of
// the deep-space-probe kind. See ./README.md.

import type * as THREE from 'three';
import { EVERY_OBJECT_FOCUSABLE, type FocusableProvider } from '../../camera/focus/focus-target';
import {
  discHitRadiusPx,
  pickFromCandidates,
  type PickCandidate,
} from '../../camera/controls/star-geometry';
import { createProbeFocusProvider } from '../../focus-card/probe-focus-provider';
import type { FocusCardProvider } from '../../focus-card/focus-card-types';
import { formatProbeHover } from '../../hover/formatters/probe-hover-format';
import type { HoverHit, HoverProvider } from '../../hover/hover-types';
import type {
  KindContext,
  KindSearchEntry,
  ObjectKindModule,
} from '../../kinds/kind-module';
import { projectToScreenInto } from '../../overlays/overlay-project';
import type { SceneLayer } from '../../scene/scene-layer';
import { SOL_OBJECT_SIDS } from '../sol-object-sids';
import { PROBE_MARKER_PX, ProbeField } from './probe-field';
import { PROBE_ORBIT_FLOOR_PC, PROBE_PARK_DIST_PC } from './probe-focus-geometry';
import { createProbeLabels } from './probe-labels';
import { loadProbes } from './probe-loader';
import { ProbePathLayer } from './probe-path-layer';
import type { ProbeTrajectory } from './probe-trajectory';
import { arrayDomain } from '../../util/sid-resolver';

export interface ProbeKindModule extends ObjectKindModule<'probe'> {
  /** The marker field — the shell's solar-system cluster mirrors its
   *  draws through the local depth pass. Valid after `attach`. */
  readonly field: ProbeField;
  readonly pathLayer: ProbePathLayer;
}

export function createProbeKindModule(): ProbeKindModule {
  let trajectories: readonly ProbeTrajectory[] = [];
  let ctx: KindContext | null = null;
  let field: ProbeField | null = null;
  let paths: ProbePathLayer | null = null;
  let disposeLabels: (() => void) | null = null;

  const pick = (
    clientX: number,
    clientY: number,
    pixelThreshold: number,
  ): HoverHit | null => {
    if (!ctx || !field) return null;
    const rect = ctx.canvas.getBoundingClientRect();
    const cursorX = clientX - rect.left;
    const cursorY = clientY - rect.top;
    const camPos = ctx.camera.position;
    // Mirrors the marker draw predicate exactly (the field's own per-frame
    // `visible` verdict) with the glyph's fixed pixel size as the hit
    // radius — a probe is never focus-gated on the pick side, unlike its
    // trail.
    const hitRadius = discHitRadiusPx(PROBE_MARKER_PX);
    const candidates: Array<PickCandidate & {
      cameraDistancePc: number;
      anchorLocal: THREE.Vector3;
    }> = [];
    const screen: [number, number] = [0, 0];
    for (let idx = 0; idx < field.probeCount(); idx++) {
      const sample = field.sampleFor(idx);
      if (sample === null || !sample.visible) continue;
      if (!projectToScreenInto(
        sample.localPc, ctx.camera, rect.width, rect.height, screen)) continue;
      candidates.push({
        idx,
        pxDist: Math.hypot(cursorX - screen[0], cursorY - screen[1]),
        hitRadius,
        cameraDistancePc: camPos.distanceTo(sample.localPc),
        anchorLocal: sample.localPc.clone(),
      });
    }
    const r = pickFromCandidates(candidates, pixelThreshold);
    if (r === null) return null;
    return {
      idx: r.candidate.idx,
      cameraDistancePc: r.candidate.cameraDistancePc,
      enclosureRadiusPx: r.enclosureRadiusPx,
      depthScore: r.depthScore,
      anchorLocal: r.candidate.anchorLocal,
    };
  };

  const sampledFor = (idx: number) => {
    const s = field?.sampleFor(idx);
    return s && s.sampled ? s : null;
  };

  return {
    kind: 'probe',

    get field(): ProbeField {
      if (!field) throw new Error('probe module read before attach');
      return field;
    },
    get pathLayer(): ProbePathLayer {
      if (!paths) throw new Error('probe module read before attach');
      return paths;
    },

    async load(baseUrl: string): Promise<void> {
      trajectories = await loadProbes(baseUrl);
    },

    attach(kindCtx: KindContext): SceneLayer {
      ctx = kindCtx;
      field = new ProbeField(kindCtx.webgpu.probeMaterial);
      paths = new ProbePathLayer(kindCtx.sharedUniforms, kindCtx.webgpu.chromeLineMaterials);
      // The trail's local-depth mirror is a third group the solar-system
      // cluster parents into the pass scene.
      kindCtx.scene.add(field.group);
      kindCtx.scene.add(paths.group);
      field.recenter(kindCtx.getWorldOffset());
      field.attach(trajectories, kindCtx.getT());
      paths.attach(trajectories);
      const focusedProbeIdx = (): number => {
        const t = kindCtx.getFocusedTarget();
        return t?.kind === 'probe' ? t.idx : -1;
      };
      return {
        timeBehaviour: {
          kind: 'clock',
          rate: (cc) => field!.cadenceReport(cc),
        },
        contribution: {
          kind: 'gated',
          skip: (fc) =>
            field!.fleetLegible(fc.camera.position, fc.pxPerRadian) ? null : 'legibility',
          setContributing: (on) => {
            field!.setContributing(on);
            paths!.setContributing(on);
          },
        },
        update: (fc) => {
          field!.update(fc.t);
          // After the field wrote this frame's samples: each trail's last
          // vertex IS the marker position it just resolved. Only the
          // focused probe's trail draws.
          paths!.update(field!, fc.t, fc.camera, focusedProbeIdx());
        },
        setMonochrome: (on) => {
          field!.setMonochrome(on);
          paths!.setMonochrome(on);
        },
        recenter: (newOrigin) => field!.recenter(newOrigin),
        dispose: () => {
          disposeLabels?.();
          disposeLabels = null;
          field!.dispose();
          paths!.dispose();
        },
      };
    },

    focusable: (): FocusableProvider => ({
      focusable: EVERY_OBJECT_FOCUSABLE,
      anchorInto: (idx, out) => {
        if (!field?.localPositionInto(idx, out)) return false;
        out.add(ctx!.getWorldOffset());
        return true;
      },
      localPositionInto: (idx, out) => field?.localPositionInto(idx, out) ?? false,
      focusParkDistance: () => PROBE_PARK_DIST_PC,
      orbitFloor: () => PROBE_ORBIT_FLOOR_PC,
      arrivalRadiusPc: () => null,
      renderedSizePx: () => PROBE_MARKER_PX,
      peakDiscSizePx: () => PROBE_MARKER_PX,
      chartPlateauDistance: () => null,
      planetSystemHost: () => (ctx ? ctx.solIndex : null),
    }),

    card: (): FocusCardProvider<'probe'> => createProbeFocusProvider({
      probeAt: (idx) => field?.probeAt(idx) ?? null,
      cameraDistancePc: (idx) => {
        const s = sampledFor(idx);
        return s === null ? null : ctx!.camera.position.distanceTo(s.localPc);
      },
      solDistancePc: (idx) => sampledFor(idx)?.solRelPc.length() ?? null,
      speedPcPerSec: (idx) => sampledFor(idx)?.velPcPerSec.length() ?? null,
      signalLost: (idx) => field?.sampleFor(idx)?.signalLost ?? false,
      constellationName: (idx) => ctx?.constellationOf('probe', idx) ?? null,
    }),

    hover: (): HoverProvider<'probe'> => ({
      kind: 'probe',
      pick,
      format: (hit) => {
        const traj = field?.probeAt(hit.idx);
        const sample = sampledFor(hit.idx);
        if (!traj || sample === null) return null;
        return formatProbeHover({
          label: traj.label,
          cameraDistancePc: hit.cameraDistancePc,
          solDistancePc: sample.solRelPc.length(),
          speedPcPerSec: sample.velPcPerSec.length(),
          signalLost: sample.signalLost,
          lastContactT: traj.lastContactT,
        });
      },
    }),

    pinnable: (idx) => (field?.probeAt(idx) ?? null) !== null,

    searchEntries: (): KindSearchEntry[] => {
      const out: KindSearchEntry[] = [];
      const count = field?.probeCount() ?? 0;
      for (let i = 0; i < count; i++) {
        const traj = field!.probeAt(i);
        if (!traj) continue;
        out.push({
          index: i,
          label: traj.label,
          primary: traj.label,
          displayCon: 'Probe · Interstellar',
        });
      }
      return out;
    },

    displayName: (idx) => field?.probeAt(idx)?.label ?? '',

    sidDomain: () => arrayDomain(trajectories.map((p) => SOL_OBJECT_SIDS[p.id] ?? 0)),

    labels: () => {
      if (ctx && field) disposeLabels = createProbeLabels(ctx, field);
    },

    detailBinds: () => ({
      probeMarkers: (on) => field?.setPermitted(on),
      probeTrails: (on) => paths?.setPermitted(on),
    }),

    clockJumped: (t) => field?.resampleAt(t),

    setFocalHidden: (idx) => field?.setHiddenInstance(idx),
  };
}
