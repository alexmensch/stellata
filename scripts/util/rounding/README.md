# Rounding — one rounding, and a number's decimal text

- `round-pure.ts` (+ test) — one rounding, half to even on the double's
  exact decimal value as a `BigInt`, behind its spellings:
  `roundHalfEven(x, digits)`, Python's `round`;
  `roundEach`, the same over each element of a tuple;
  `formatFixed(x, digits)`, Python's `f"{x:.{digits}f}"` text (a refresh
  pull's fixed-decimal column format);
  `formatExponent(x, digits)`, Python's `f"{x:.{digits}e}"` (the exponent
  format); and
  `roundSignificant(v, digits)`, significant figures through
  `toPrecision`. Every number a TypeScript build rounds into a JSON
  artifact goes through one of them, never `Math.round(x · 10ⁿ) / 10ⁿ`,
  whose multiply moves near-ties. Beside them, `formatRepr(x, width)`,
  Python's `repr(x)` of a double or numpy's `str` of a float32: the
  shortest digits that read back to `x`, no rounding (a refresh pull's
  shortest-digits column format); and `formatDeclared(x, digits, width)`,
  a VizieR value at its catalogue's declared `Fw.d`: those shortest digits
  rounded half away from zero, which reproduces CDS's printed values where
  rounding the exact binary value does not
  ([FITS replies](../../refresh/pull/fits/README.md#fits-replies)).
