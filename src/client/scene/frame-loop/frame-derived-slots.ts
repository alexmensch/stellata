// The shared-uniform slots derived from the camera or the exposure, each with
// the source it must equal wherever the frame reads it. See README.md#derived-slots.

import type * as THREE from 'three';
import { MathUtils } from 'three';
import { pixelSolidAngleArcsec2 } from '../../../astro-core/emission/emission-pure';
import { summationSolidAngleFor } from '../../../astro-core/instruments';
import { angularToPx } from '../../camera/controls/star-geometry';
import type { FilterController } from '../../filters/filter-controller';
import { starPxSizes } from '../../filters/filter-state';
import type { SharedUniforms } from '../../frame/shared-uniforms';
import type { ExposureController } from '../../hdr/exposure/exposure-controller';
import { cullMagFor } from '../../hdr/exposure/exposure-epoch';
import type { StarFrame } from '../../star-pipeline/star-frame/star-frame';

export interface FrameDerivedSources {
  readonly camera: Readonly<Pick<THREE.PerspectiveCamera, 'position' | 'fov'>>;
  readonly exposure: Pick<ExposureController, 'getExposure' | 'getLimitMag' | 'getThresholdMag' | 'getInstrument'>;
  readonly filters: Pick<FilterController, 'getFilter'>;
  readonly starFrame: Pick<StarFrame, 'physSizeWindowPc'>;
}

type SlotSource<K extends keyof SharedUniforms> =
  (src: FrameDerivedSources, u: SharedUniforms) => SharedUniforms[K]['value'];

const starPxSizesOf = (src: FrameDerivedSources, u: SharedUniforms) =>
  starPxSizes(src.filters.getFilter().instrument, src.camera.fov, u.uViewport.value.y);

export const FRAME_DERIVED_SLOTS = {
  uCameraPos: (src) => src.camera.position,
  uFovYRad: (src) => MathUtils.degToRad(src.camera.fov),
  uSizeMin: (src, u) => starPxSizesOf(src, u).sizeMinPx,
  uSizeMax: (src, u) => starPxSizesOf(src, u).sizeMaxPx,
  uOmegaPxArcsec2: (src, u) =>
    pixelSolidAngleArcsec2(angularToPx(u.uViewport.value.y, MathUtils.degToRad(src.camera.fov))),
  uPhysSizeWindowPc: (src) => src.starFrame.physSizeWindowPc(),
  uExposure: (src) => src.exposure.getExposure(),
  uLimitMag: (src) => src.exposure.getLimitMag(),
  uThresholdMag: (src) => src.exposure.getThresholdMag(),
  uCullMag: (src) => cullMagFor(src.exposure.getLimitMag()),
  uOmegaSummationArcsec2: (src) => summationSolidAngleFor(src.exposure.getInstrument()),
} satisfies { [K in keyof SharedUniforms]?: SlotSource<K> };

export type FrameDerivedSlot = keyof typeof FRAME_DERIVED_SLOTS;
