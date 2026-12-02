// The boundary-shell ObjectKindModule — one module, two instances
// (heliopause + Local Bubble) over the internal ShellRegistry. See
// ./README.md#boundary-shells-as-focus-targets.

import * as THREE from 'three';
import { softOrbitFloor } from '../camera/focus/focus-controller';
import { EVERY_OBJECT_FOCUSABLE, type FocusableProvider } from '../camera/focus/focus-target';
import { createShellFocusProvider } from '../focus-card/shell-focus-provider';
import type { FocusCardProvider } from '../focus-card/focus-card-types';
import { formatShellHover } from '../hover/formatters/shell-hover-format';
import type { HoverHit, HoverProvider } from '../hover/hover-types';
import type {
  KindContext,
  KindSearchEntry,
  ObjectKindModule,
} from '../kinds/kind-module';
import { createLocalBubbleLabel, LocalBubbleShell, LOCAL_BUBBLE_CARD, LOCAL_BUBBLE_LABEL } from '../local-bubble/local-bubble';
import { loadLocalBubble, type LocalBubbleMesh } from '../local-bubble/local-bubble-loader';
import type { SceneLayer } from '../scene/scene-layer';
import {
  createHeliopauseLabel,
  Heliopause,
  HELIOPAUSE_CARD,
  HELIOPAUSE_EXTENT_PC,
  HELIOPAUSE_LABEL,
} from '../solar-system/heliopause/heliopause';
import type { RimParams } from './fresnel-shell';
import { SHELL_OBJECT_SIDS } from './shell-object-sids';
import { bestHitBy } from '../hover/hover-pick-disambiguator';
import { pickShellSilhouette } from './shell-pick';
import { SHELL_KEYS, ShellRegistry } from './shell-registry';
import { arrayDomain } from '../util/sid-resolver';
import { PUBLIC_FILES } from '../../catalog-format/public-artifacts/public-artifacts';

export interface ShellKindModule extends ObjectKindModule<'shell'> {
  /** The per-instance registry — the kind's internal runtime, exposed
   *  for tests and cross-shell reads. Populated by `attach`. */
  readonly registry: ShellRegistry;
  /** Dev-console rim levers, applied to both shells (
   *  /src/client/molecular-clouds/README.md#dev-console-levers). The depth-dim pair has to be swept here and on
   *  `kinds.cloud.layer` together — one absolute scale spans both. */
  setRimParams(p: RimParams): void;
}

export function createShellKindModule(): ShellKindModule {
  const registry = new ShellRegistry();
  let mesh: LocalBubbleMesh | null = null;
  let ctx: KindContext | null = null;
  let heliopause: Heliopause | null = null;
  let localBubble: LocalBubbleShell | null = null;
  const disposeLabels: (() => void)[] = [];
  const tmpSolAbs = new THREE.Vector3();

  const shellPark = (idx: number): number => registry.focusParkDistancePc(idx);

  const pick = (
    clientX: number,
    clientY: number,
    pixelThreshold: number,
  ): HoverHit | null => {
    if (!ctx) return null;
    const rect = ctx.canvas.getBoundingClientRect();
    const worldOffset = ctx.getWorldOffset();
    const cameraPos = ctx.camera.position;
    const angularToPx = ctx.angularToPx();
    const hits: (HoverHit | null)[] = [];
    for (let idx = 0; idx < registry.count; idx++) {
      const shell = registry.at(idx);
      if (!shell || !shell.pick.visible()) continue;
      hits.push(pickShellSilhouette({
        camera: ctx.camera,
        rect,
        clientX,
        clientY,
        surface: shell.pick,
        cameraDistancePc: registry.cameraDistancePc(idx, worldOffset, cameraPos),
        idx,
        renderedSizePx: registry.renderedSizePx(idx, worldOffset, cameraPos, angularToPx),
        pixelThreshold,
      }));
    }
    return bestHitBy(hits, (h) => h);
  };

  return {
    kind: 'shell',

    get registry(): ShellRegistry {
      return registry;
    },

    setRimParams(p: RimParams): void {
      heliopause?.setRimParams(p);
      localBubble?.setRimParams(p);
    },

    async load(baseUrl: string): Promise<void> {
      // Never rejects (module contract): a fetch failure or a corrupt
      // buffer (parseLocalBubble throws) degrades to an absent shell.
      try {
        mesh = await loadLocalBubble(`${baseUrl}${PUBLIC_FILES.localBubble}`);
      } catch (err) {
        console.warn(`${PUBLIC_FILES.localBubble} failed to load; shell absent`, err);
        mesh = null;
      }
    },

    attach(kindCtx: KindContext): SceneLayer {
      ctx = kindCtx;
      // Heliopause: Sol-anchored, mesh built in its ctor — registered
      // whenever a Sol record exists. Visibility is the declutter
      // cycle's call, never focus-coupled.
      heliopause = new Heliopause(kindCtx.webgpu.shellMaterials);
      kindCtx.scene.add(heliopause.group);
      if (kindCtx.solAbsInto(tmpSolAbs)) {
        const solAbs = tmpSolAbs.clone();
        registry.register('heliopause', {
          label: HELIOPAUSE_LABEL,
          sid: SHELL_OBJECT_SIDS.heliopause,
          card: HELIOPAUSE_CARD,
          centerAbsInto: (out) => {
            out.copy(solAbs);
            return true;
          },
          extentPc: () => HELIOPAUSE_EXTENT_PC,
          pick: heliopause.shellPickSurface(),
        });
      }
      // Local Bubble: the layer exists either way; the mesh (and the
      // registry slot) only with the artifact — an absent shell leaves
      // its slot empty and every dispatch falls through to null.
      localBubble = new LocalBubbleShell(kindCtx.webgpu.shellMaterials);
      kindCtx.scene.add(localBubble.group);
      localBubble.recenter(kindCtx.getWorldOffset());
      if (mesh) {
        const data = mesh;
        localBubble.attach(data);
        localBubble.setMonochrome(kindCtx.getMonochrome());
        registry.register('local_bubble', {
          label: LOCAL_BUBBLE_LABEL,
          sid: SHELL_OBJECT_SIDS.local_bubble,
          card: LOCAL_BUBBLE_CARD,
          centerAbsInto: (out) => {
            out.set(data.centroidAbs[0], data.centroidAbs[1], data.centroidAbs[2]);
            return true;
          },
          extentPc: () => data.extentPc,
          pick: localBubble.shellPickSurface(),
        });
      }
      return {
        // Fixed boundary geometry; visibility is event-driven, not timed.
        timeBehaviour: { kind: 'static' },
        contribution: {
          kind: 'gated',
          skip: (fc) => registry.anyLegible(
            fc.worldOffset, fc.camera.position, fc.pxPerRadian) ? null : 'legibility',
          setContributing: (on) => {
            heliopause!.setContributing(on);
            localBubble!.setContributing(on);
          },
        },
        setMonochrome: (on) => {
          heliopause!.setMonochrome(on);
          localBubble!.setMonochrome(on);
        },
        recenter: (newOrigin) => {
          heliopause!.recenter(newOrigin);
          localBubble!.recenter(newOrigin);
        },
        dispose: () => {
          for (const stop of disposeLabels) stop();
          disposeLabels.length = 0;
          heliopause!.dispose();
          localBubble!.dispose();
        },
      };
    },

    focusable: (): FocusableProvider => ({
      focusable: EVERY_OBJECT_FOCUSABLE,
      anchorInto: (idx, out) => registry.at(idx)?.centerAbsInto(out) ?? false,
      localPositionInto: (idx, out) =>
        registry.localPositionInto(idx, ctx!.getWorldOffset(), out),
      focusParkDistance: shellPark,
      orbitFloor: softOrbitFloor(shellPark),
      arrivalRadiusPc: () => null,
      renderedSizePx: (idx) =>
        registry.renderedSizePx(
          idx,
          ctx!.getWorldOffset(),
          ctx!.camera.position,
          ctx!.angularToPx(),
        ),
      peakDiscSizePx: () => 0,
      chartPlateauDistance: () => null,
      planetSystemHost: () => null,
    }),

    card: (): FocusCardProvider<'shell'> => createShellFocusProvider({
      shellAt: (idx) => registry.at(idx),
      cameraDistancePc: (idx) =>
        registry.cameraDistancePc(idx, ctx!.getWorldOffset(), ctx!.camera.position),
    }),

    hover: (): HoverProvider<'shell'> => ({
      kind: 'shell',
      pick,
      format: (hit) => {
        const shell = registry.at(hit.idx);
        return shell ? formatShellHover(shell, hit.cameraDistancePc) : null;
      },
    }),

    pinnable: (idx) => (registry.at(idx)?.sid ?? 0) !== 0,

    searchEntries: (): KindSearchEntry[] => {
      const out: KindSearchEntry[] = [];
      for (let i = 0; i < registry.count; i++) {
        const s = registry.at(i);
        if (!s) continue;
        out.push({ index: i, label: s.label, primary: s.label, displayCon: s.card.typeLine });
      }
      return out;
    },

    displayName: (idx) => registry.at(idx)?.label ?? '',

    // Both shells carry static, always-known SIDs (generated / curated
    // objects, /docs/sid.md#7-storage--sid-in-every-artifact) — the domain attaches even when a layer
    // is absent, and focus/pin fall through to null via the empty slot.
    sidDomain: () => arrayDomain(SHELL_KEYS.map((k) => SHELL_OBJECT_SIDS[k])),

    labels: () => {
      if (!ctx) return;
      disposeLabels.push(createHeliopauseLabel(ctx, registry));
      if (localBubble) disposeLabels.push(createLocalBubbleLabel(ctx, localBubble, registry));
    },

    detailBinds: () => ({
      heliopauseShell: (on) => heliopause?.setPermitted(on),
      localBubbleShell: (on) => localBubble?.setPermitted(on),
    }),
  };
}
