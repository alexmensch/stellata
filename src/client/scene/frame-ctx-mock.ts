// FrameCtx / CadenceCtx test fixture builders shared by the scene-layer
// and per-layer cadence suites.

import * as THREE from 'three';
import { FrameFrustum } from './contribution/frame-frustum';
import type { CadenceCtx, FrameCtx } from './scene-layer';
import type { FrameExposure } from '../hdr/exposure/visibility/emitter-visibility-pure';
import { pixelSolidAngleArcsec2 } from '../../astro-core/emission/emission-pure';
import { tonemapWhitePoint } from '../../astro-core/tonemap/tonemap-pure';
import { exposureForMagLimit } from '../hdr/exposure/exposure-epoch';
import { summationSolidAngleFor, instrumentLimitMag } from '../../astro-core/instruments';
import { DEFAULT_ADAPTATION_TUNING } from '../hdr/exposure/scene-adaptation-pure';

/** The pinned acceptance plate scale: a 900 CSS-px-tall viewport at the
 *  default 50° vertical FOV, which is what
 *  `../render-gate/cadence/README.md#pinned-vantages` quotes every rate
 *  against.
 *  `angularToPx` is viewport height over FOV in radians. */
export const ACCEPTANCE_PX_PER_RADIAN = 900 / ((50 * Math.PI) / 180);

/** The shipped instrument at zero cut and zero trim, with one landed
 *  statistic that measures exactly that — the neutral exposure a layer's
 *  `skip` sees, where no emitter is under the display floor. Override
 *  `statistic.meanL` for a cut: `/docs/science-hdr-pipeline.md#35-skipping-a-diffuse-emitter-the-display-cannot-show--the-share-bound`
 *  quotes the app default view at `L̄` = 68.6, which the display floor
 *  turns into −6.29 mag. */
export function makeFrameExposure(overrides: Partial<FrameExposure> = {}): FrameExposure {
  const baseExposure = exposureForMagLimit(instrumentLimitMag('unaided-eye'));
  return {
    exposure: baseExposure,
    baseExposure,
    omegaSummationArcsec2: summationSolidAngleFor('unaided-eye'),
    omegaPxArcsec2: pixelSolidAngleArcsec2(ACCEPTANCE_PX_PER_RADIAN),
    whitePoint: tonemapWhitePoint(),
    statistic: { meanL: 0, coverage: 0, discL: 0 },
    tuning: DEFAULT_ADAPTATION_TUNING,
    ...overrides,
  };
}

/** A camera parked at Sol on the model clock's zero, no warp, the
 *  acceptance plate scale and a frustum already refreshed from `camera`
 *  — the neutral frame a layer's `update` or `skip` sees. Override the
 *  field the test is actually about (`distFromSol` for a fade gate,
 *  `warpActive` for a warp gate). */
export function makeFrameCtx(
  camera: THREE.PerspectiveCamera,
  overrides: Partial<FrameCtx> = {},
): FrameCtx {
  const frustum = new FrameFrustum();
  frustum.refresh(camera);
  return {
    camera,
    worldOffset: new THREE.Vector3(),
    distFromSol: 0,
    t: 0,
    warpActive: false,
    pxPerRadian: ACCEPTANCE_PX_PER_RADIAN,
    frustum,
    exposure: makeFrameExposure(),
    ...overrides,
  };
}

/** A still camera on a one-second sim step, its frustum refreshed, nothing riding — the neutral
 *  frame a layer's cadence report sees. Override `cameraVelPcPerSimS` for
 *  a ride, `simDtS` for a different step. */
export function makeCadenceCtx(
  camera: THREE.PerspectiveCamera,
  overrides: Partial<CadenceCtx> = {},
): CadenceCtx {
  const frustum = new FrameFrustum();
  frustum.refresh(camera);
  return {
    camera,
    frustum,
    frameId: 1,
    pxPerRadian: ACCEPTANCE_PX_PER_RADIAN,
    simDtS: 1,
    cameraVelPcPerSimS: new THREE.Vector3(),
    ...overrides,
  };
}
