// The model clock's window: the Standish 1992 (/data/papers/index.md#standish1992)
// ephemeris', 3000 BC to 3000 AD (/docs/science-solar-system.md#solar-system).

// Outside it planet positions are garbage and linear star propagation has long
// since degraded, so `t` never leaves it.
export const CLOCK_MIN_JYEAR = -2999.0;
export const CLOCK_MAX_JYEAR = 3001.0;
