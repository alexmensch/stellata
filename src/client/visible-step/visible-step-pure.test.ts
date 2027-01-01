import { describe, expect, it } from 'vitest';
import {
  VISIBLE_STEP_FLOOR,
  VISIBLE_STEP_FLOOR_MAG,
  VISIBLE_STEP_WIDTH_PX,
  visibleStep,
  visibleSteps,
} from './visible-step-pure';

describe('visibleStep', () => {
  it('a wide patch takes the floor, and the two rules meet at 40 px', () => {
    expect(VISIBLE_STEP_FLOOR).toBe(0.01);
    expect(VISIBLE_STEP_WIDTH_PX / VISIBLE_STEP_FLOOR).toBe(40);
    expect(visibleStep(40)).toBe(0.01);
    expect(visibleStep(2000)).toBe(0.01);
  });

  it('a star dot needs a larger change the smaller it is drawn', () => {
    expect(visibleStep(20)).toBe(0.02);
    expect(visibleStep(10)).toBe(0.04);
    expect(visibleStep(5)).toBe(0.08);
  });

  it('the floor in magnitudes is the same 1 %', () => {
    expect(VISIBLE_STEP_FLOOR_MAG).toBeCloseTo(0.010857, 6);
  });
});

describe('visibleSteps', () => {
  it('counts a change in just-visible steps at its drawn width', () => {
    expect(visibleSteps(0.01, 100)).toBe(1);
    expect(visibleSteps(0.04, 10)).toBe(1);
    expect(visibleSteps(0.04, 100)).toBe(4);
  });

  it('something drawn at no width changes by nothing visible', () => {
    expect(visibleSteps(0.5, 0)).toBe(0);
  });
});
