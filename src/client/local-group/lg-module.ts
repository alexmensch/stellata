// The Local Group ObjectKindModule — load/attach for the wireframe +
// emission layer pair plus every capability leg. See ./README.md.

import * as THREE from 'three';
import { softOrbitFloor } from '../camera/focus/focus-controller';
import { EVERY_OBJECT_FOCUSABLE, type FocusableProvider } from '../camera/focus/focus-target';
import { parkDistance } from '../camera/focus/focus-transition';
import { createLgFocusProvider } from '../focus-card/lg-focus-provider';
import type { FocusCardProvider } from '../focus-card/focus-card-types';
import { formatLocalGroupHover } from '../hover/formatters/local-group-hover-format';
import type { HoverHit, HoverProvider } from '../hover/hover-types';
import { absCameraDistancePc } from '../kinds/kind-geometry';
import type {
  KindContext,
  KindSearchEntry,
  ObjectKindModule,
} from '../kinds/kind-module';
import {
  cameraAbsInto,
  updateWarpGatedRefLayer,
  type SceneLayer,
} from '../scene/scene-layer';
import {
  createLocalGroupLabels,
  lgWireframeOpacity,
  LocalGroupLayer,
} from './local-group';
import { LocalGroupEmission } from './emission/local-group-emission';
import { emissionComponents } from './emission/local-group-emission-pure';
import {
  lgViewingDistancePc,
  loadLocalGroup,
  maxSemiAxisPc,
  type LgCatalog,
} from './local-group-loader';
import { arrayDomain } from '../util/sid-resolver';
import { PUBLIC_FILES } from '../../catalog-format/public-artifacts/public-artifacts';

/** Spellings of a designation a user might type that the catalog doesn't
 *  carry — it emits one conventional form per designation ("M31"), and
 *  the spaced and long Messier forms only ever exist here. */
export function designationVariants(label: string): string[] {
  const messier = /^M(\d+)$/.exec(label);
  return messier ? [`M ${messier[1]}`, `Messier ${messier[1]}`] : [];
}

export interface LgGlow {
  readonly centreAbs: Readonly<THREE.Vector3>;
  /** Bounds the whole emission envelope, not the outline's `axes`. */
  readonly radiusPc: number;
}

export interface LgKindModule extends ObjectKindModule<'lg'> {
  /** The wireframe layer, for label wiring + dev-console reads. Null
   *  before attach and when local-group.json is absent. */
  readonly layer: LocalGroupLayer | null;
  /** The volumetric emission layer (dev-console brightness levers). */
  readonly emission: LocalGroupEmission | null;
  /** Where each object's light lies, in catalog order; empty without
   *  local-group.json. */
  readonly glows: readonly LgGlow[];
  /** Effective emission visibility — the shell ANDs the `lgEmissionGlow`
   *  declutter permission with the user's `showLgEmission` toggle and
   *  pushes the result here on either change. */
  setEmissionEnabled(on: boolean): void;
}

// Contribution-test scratch — valid only inside one `skip()` call.
const tmpCameraAbs = /*@__PURE__*/ new THREE.Vector3();

export function createLgKindModule(): LgKindModule {
  let catalog: LgCatalog | null = null;
  let glows: readonly LgGlow[] = [];
  let ctx: KindContext | null = null;
  let layer: LocalGroupLayer | null = null;
  let emission: LocalGroupEmission | null = null;
  let disposeLabels: (() => void) | null = null;

  const pick = (
    clientX: number,
    clientY: number,
    pxThreshold: number,
  ): HoverHit | null => {
    if (!ctx || !layer) return null;
    return layer.pick(
      ctx.camera,
      ctx.getWorldOffset(),
      ctx.canvas.getBoundingClientRect(),
      clientX,
      clientY,
      pxThreshold,
    );
  };

  const lgPark = (idx: number): number => {
    const obj = catalog?.objects[idx];
    if (!obj) return 0;
    return parkDistance({
      R_pc: maxSemiAxisPc(obj),
      dMinFloor: lgViewingDistancePc(obj),
    });
  };

  return {
    kind: 'lg',

    get layer(): LocalGroupLayer | null {
      return layer;
    },
    get emission(): LocalGroupEmission | null {
      return emission;
    },
    get glows(): readonly LgGlow[] {
      return glows;
    },
    setEmissionEnabled: (on) => emission?.setEnabled(on),

    async load(baseUrl: string): Promise<void> {
      catalog = await loadLocalGroup(`${baseUrl}${PUBLIC_FILES.localGroup}`);
      glows = (catalog?.objects ?? []).map((o) => ({
        centreAbs: o.centerAbs,
        radiusPc: Math.max(...emissionComponents(o.emission).flatMap((c) => c.axesPc)),
      }));
    },

    attach(kindCtx: KindContext): SceneLayer | null {
      ctx = kindCtx;
      if (!catalog || catalog.objects.length === 0) return null;
      layer = new LocalGroupLayer(catalog, kindCtx.webgpu.chromeLineMaterials);
      layer.setMonochrome(kindCtx.getMonochrome());
      kindCtx.scene.add(layer.group);
      emission = new LocalGroupEmission(catalog.objects, kindCtx.webgpu.lgEmissionMaterials);
      emission.setChartHidden(kindCtx.getMonochrome());
      kindCtx.scene.add(emission.group);
      return {
        // Fixed extragalactic positions — no proper motion is modelled.
        timeBehaviour: { kind: 'static' },
        // One registration draws both halves, so the verdict is the
        // conjunction: the wireframe's distance fade has to have reached
        // zero AND the glow's peak has to be under the display floor. The
        // reason reported is the glow's, which is the half that costs a
        // whole-frame raymarch and two whole-frame writes.
        contribution: {
          kind: 'gated',
          skip: (fc) => {
            if (fc.exposure === null) return null;
            if (lgWireframeOpacity(fc.distFromSol) > 0) return null;
            return emission!.contributionSkip(
              fc.exposure, cameraAbsInto(fc, tmpCameraAbs), fc.warpActive);
          },
          setContributing: (on) => {
            // The wireframe's own `update` rewrites `group.visible` on
            // every drawn frame, so hiding on the way out is the whole
            // reset — and it closes the pick, which reads that flag.
            if (!on) layer!.group.visible = false;
            emission!.setContributing(on);
          },
        },
        update: (fc) => {
          updateWarpGatedRefLayer(layer, fc, kindCtx.detailPermits('lgWireframes'));
        },
        setMonochrome: (on) => {
          layer!.setMonochrome(on);
          emission!.setChartHidden(on);
        },
        dispose: () => {
          disposeLabels?.();
          disposeLabels = null;
          kindCtx.scene.remove(layer!.group);
          kindCtx.scene.remove(emission!.group);
          layer!.dispose();
          emission!.dispose();
        },
      };
    },

    focusable: (): FocusableProvider => ({
      focusable: EVERY_OBJECT_FOCUSABLE,
      anchorInto: (idx, out) => {
        const obj = catalog?.objects[idx];
        if (!obj) return false;
        out.copy(obj.centerAbs);
        return true;
      },
      localPositionInto: (idx, out) =>
        layer?.lgLocalPositionInto(idx, ctx!.getWorldOffset(), out) ?? false,
      focusParkDistance: lgPark,
      orbitFloor: softOrbitFloor(lgPark),
      arrivalRadiusPc: () => null,
      renderedSizePx: (idx) =>
        layer?.renderedLgSizePx(idx, ctx!.camera, ctx!.getWorldOffset(), () =>
          ctx!.angularToPx()) ?? 0,
      peakDiscSizePx: () => 0,
      chartPlateauDistance: () => null,
      planetSystemHost: () => null,
    }),

    card: (): FocusCardProvider<'lg'> => createLgFocusProvider({
      objects: catalog?.objects ?? null,
      cameraDistancePc: (idx) => absCameraDistancePc(ctx!, catalog!.objects[idx].centerAbs),
      constellationName: (idx) => ctx?.constellationOf('lg', idx) ?? null,
    }),

    hover: (): HoverProvider<'local-group'> => ({
      kind: 'local-group',
      pick,
      format: (hit) =>
        catalog
          ? formatLocalGroupHover(hit.idx, hit.cameraDistancePc, { objects: catalog.objects })
          : null,
    }),

    pinnable: (idx) => (catalog?.objects[idx]?.sid ?? 0) !== 0,

    searchEntries: (): KindSearchEntry[] => {
      if (!catalog) return [];
      const out: KindSearchEntry[] = [];
      catalog.objects.forEach((o, index) => {
        const names = [o.name, ...(o.aliases ?? [])];
        for (const label of [...names, ...names.flatMap(designationVariants)]) {
          out.push({ index, label, primary: o.name, displayCon: o.type });
        }
      });
      return out;
    },

    displayName: (idx) => catalog?.objects[idx]?.name ?? '',

    sidDomain: () => (catalog ? arrayDomain(catalog.objects.map((o) => o.sid)) : null),

    labels: () => {
      if (ctx && layer) disposeLabels = createLocalGroupLabels(ctx, layer);
    },
  };
}
