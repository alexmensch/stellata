# The visible step

The smallest brightness change a viewer can see on a display. Every render
decision that asks "would anyone notice?" about brightness takes its answer
here, so the app holds one threshold.

```
src/client/visible-step/
  visible-step-pure.ts (+ test)   visibleStep(widthPx), visibleSteps, and the
                                  floor in flux and in magnitudes. Pure.
```

## The rule

A change is visible once it reaches **40 % divided by the drawn width in CSS
px, and never less than 1 %** of the thing's own flux. The two meet at 40 px.

| drawn width | visible step |
| --- | --- |
| 2.6 px, a star at the limit | 15 % |
| 5 px | 8 % |
| 10 px | 4 % |
| 20 px | 2 % |
| 40 px and wider | 1 % |

It is a statement about a **screen**, not about the sky: an observer comparing
two real stars does worse, and that comparison has no bearing here.

## Where it comes from

- **Wide patches**: the DICOM grayscale display function
  ([PS3.14 Annex B](https://dicom.nema.org/medical/dicom/2024c/output/chtml/part14/chapter_B.html))
  tabulates the just-noticeable luminance step for a 2° patch: 0.82 % at
  50 cd/m², 0.75 % at 100, 0.71 % at 200, 0.68 % at 400. The tone curve
  compresses a star's flux on its way to the screen, so over most of its range
  1 % of flux displays as about that.
- **Narrower things**: Barten's 1999 contrast-sensitivity model, which that
  standard rests on, as implemented in
  [colour-science](https://colour.readthedocs.io/en/master/_modules/colour/contrast/barten1999.html).
  Run for a disc of each width at 50–500 cd/m², its threshold follows
  40 % / width to within a fifth from 5 to 40 px.
- **The pixel** is the CSS reference pixel, 0.0213° at arm's length.

Both describe a steady side-by-side comparison. How much easier a sudden step
between two frames is to notice is not in either.

## Who takes it

- [The clock cadence](../render-gate/cadence/README.md#the-thresholds) — every
  brightness rate a layer reports, at the width it draws: pulsating stars,
  eclipse dips on stars and on planets.
- **Whole-screen decisions take the floor**, as `VISIBLE_STEP_FLOOR_MAG`: the
  render gate's wake on an exposure change
  ([Render gate](../render-gate/README.md#the-decision-in-priority-order)), and
  the exposure shift a skipped diffuse emitter may cause
  ([§ 3.5](/docs/science-hdr-pipeline.md#35-skipping-a-diffuse-emitter-the-display-cannot-show--the-share-bound)).
