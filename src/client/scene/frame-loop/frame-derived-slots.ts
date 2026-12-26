// The shared-uniform slots derived from the camera or the exposure, each with
// the source it must equal wherever the frame reads it. See README.md#derived-slots.

import type * as THREE from 'three';
import { MathUtils } from 'three';
import { pixelSolidAngleArcsec2 } from '../../../astro-core/emission/emission-pure';
import type { FilterController } from '../../filters/filter-controller';
import type { SharedUniforms } from '../../frame/shared-uniforms';
import type { ExposureController, ExposureUniforms } from '../../hdr/exposure/exposure-controller';
import type { StarFrame } from '../../star-pipeline/star-frame/star-frame';

export interface FrameDerivedSources {
  readonly camera: Readonly<Pick<THREE.PerspectiveCamera, 'position' | 'fov'>>;
  readonly exposure: Pick<ExposureController, 'slotValues'>;
  readonly filters: Pick<FilterController, 'starPxSizes'>;
  readonly pxPerRadian: () => number;
  readonly starFrame: Pick<StarFrame, 'physSizeWindowPc'>;
}

type SlotSource<K extends keyof SharedUniforms> =
  (src: FrameDerivedSources, u: SharedUniforms) => SharedUniforms[K]['value'];

export const CAMERA_DERIVED_SLOTS = {
  uCameraPos: (src) => src.camera.position,
  uFovYRad: (src) => MathUtils.degToRad(src.camera.fov),
  uSizeMin: (src) => src.filters.starPxSizes().sizeMinPx,
  uSizeMax: (src) => src.filters.starPxSizes().sizeMaxPx,
  uOmegaPxArcsec2: (src) => pixelSolidAngleArcsec2(src.pxPerRadian()),
  uPhysSizeWindowPc: (src) => src.starFrame.physSizeWindowPc(),
} satisfies { [K in keyof SharedUniforms]?: SlotSource<K> };

const exposureSlot = <K extends keyof ExposureUniforms>(k: K): SlotSource<K> =>
  (src) => src.exposure.slotValues()[k];

const EXPOSURE_DERIVED_SLOTS = {
  uExposure: exposureSlot('uExposure'),
  uOmegaSummationArcsec2: exposureSlot('uOmegaSummationArcsec2'),
  uLimitMag: exposureSlot('uLimitMag'),
  uThresholdMag: exposureSlot('uThresholdMag'),
  uCullMag: exposureSlot('uCullMag'),
} satisfies { [K in keyof ExposureUniforms]: SlotSource<K> };

export const FRAME_DERIVED_SLOTS = { ...CAMERA_DERIVED_SLOTS, ...EXPOSURE_DERIVED_SLOTS };

export type FrameDerivedSlot = keyof typeof FRAME_DERIVED_SLOTS;
