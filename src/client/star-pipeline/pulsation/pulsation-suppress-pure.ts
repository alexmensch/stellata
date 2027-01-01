// Pulsation-suppress mask for the star vertex shader's iSuppressPulsation
// attribute. See /src/client/binaries/eclipse/README.md#pulsation-gate-for-eclipsing-binaries.
import { isPairVariable } from '../../../catalog-format/record/catalog-pure';

/** Per-instance pulsation-suppress mask: 1.0 on every pair variable, 0.0
 *  elsewhere, whether or not the record carries a renderable orbit. */
export function buildPulsationSuppressMask(varType: Uint8Array): Float32Array {
  const mask = new Float32Array(varType.length);
  writePulsationSuppressMask(varType, mask, 0, varType.length);
  return mask;
}

/** `buildPulsationSuppressMask` over one record window, into a mask the
 *  caller owns. Zero reads as "not suppressed", so an undecoded pair
 *  variable would pulsate cosmetically until its window lands. */
export function writePulsationSuppressMask(
  varType: Uint8Array,
  mask: Float32Array,
  first: number,
  end: number,
): void {
  for (let i = first; i < end; i++) {
    if (isPairVariable(varType[i])) mask[i] = 1;
  }
}
