/**
 * Deterministic seeded PRNG (Mulberry32) and deterministic sequence helpers.
 */

const UINT32_STEP = 0x6d2b79f5;
const SHIFT_FIFTEEN = 15;
const SHIFT_SEVEN = 7;
const SHIFT_FOURTEEN = 14;
const MULT_ONE = 61;
const UINT32_SCALE = 4_294_967_296;

/** Creates a deterministic pseudo-random generator returning values in [0, 1). */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return (): number => {
    state = (state + UINT32_STEP) | 0;
    let t = Math.imul(state ^ (state >>> SHIFT_FIFTEEN), 1 | state);
    t = (t + Math.imul(t ^ (t >>> SHIFT_SEVEN), MULT_ONE | t)) ^ t;
    return ((t ^ (t >>> SHIFT_FOURTEEN)) >>> 0) / UINT32_SCALE;
  };
}

/** Returns a deterministic integer in [min, max] inclusive. */
export function nextInt(rng: () => number, min: number, max: number): number {
  const span = max - min + 1;
  return min + Math.floor(rng() * span);
}
