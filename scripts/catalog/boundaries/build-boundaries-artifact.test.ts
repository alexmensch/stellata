import { describe, expect, it } from 'vitest';

import type { BoundaryArtifact } from '../../../src/catalog-format/boundaries/boundaries-artifact-pure';
import { FLAG_NO_LIGHT } from '../../../src/catalog-format/record/catalog-pure';
import { boundaryArtifactSummary, collectFadeSamples } from './build-boundaries-artifact';

describe('collectFadeSamples', () => {
  const lit = { x: 10, y: 0, z: 0, absmag: 0, flags: 0 };
  const sample = (flags: number) =>
    collectFadeSamples([lit, { x: 0, y: 20, z: 0, absmag: 1, flags }], () => 1);

  it('samples every lit record off Sol', () => {
    expect(sample(0)).toHaveLength(2);
  });

  it('skips a no-light record, whose absmag measures nothing', () => {
    const samples = sample(FLAG_NO_LIGHT);
    expect(samples).toHaveLength(1);
    expect(samples[0].appMag).toBe(0);
  });
});

describe('boundaryArtifactSummary', () => {
  it('states the counts, the size and the faintest fade row', () => {
    const artifact = {
      labels: [{}, {}],
      fade: { magLimits: [4, 6], quantilePcts: [50, 90], offsetsPc: [[1, 2], [0.125, 3.5]] },
    } as unknown as BoundaryArtifact;
    const counts = { boundarySegments: 781, boundaryDirections: 10110, boundaryRegionRuns: 2961, boundaryArtifactKb: 359 };
    expect(boundaryArtifactSummary({ json: '', bytes: 367_616, counts, artifact })).toBe(
      '(781 arcs, 10110 directions, 2 labels, 2961 region runs, 359.0 KB); fade window at V<=6: 50%=0.13 pc, 90%=3.50 pc',
    );
  });
});
