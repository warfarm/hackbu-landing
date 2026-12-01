/**
 * The seeded randomness the ice scenes share: a small PRNG, smooth value noise
 * and three octaves of it.
 *
 * Shared by `snowScene.ts` (the hero and the section vignettes) and `ice.ts`
 * (the ice cube geometry and grain), so the two build their ice from the same
 * noise rather than two subtly different flavours of it.
 */

/** mulberry32 — a tiny seeded PRNG, good enough for scattering trees. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value
}

export function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** A repeatable 0..1 value for an integer lattice point. */
function latticeHash(ix: number, iz: number, seed: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/**
 * Smooth value noise, 0..1. With a `period` the lattice wraps, so the result
 * tiles — which is what the snow-grain texture needs.
 */
export function valueNoise(x: number, z: number, seed: number, period = 0): number {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = x - ix
  const fz = z - iz
  const u = fx * fx * (3 - 2 * fx)
  const v = fz * fz * (3 - 2 * fz)
  const wrap = (n: number) => (period > 0 ? ((n % period) + period) % period : n)
  const a = latticeHash(wrap(ix), wrap(iz), seed)
  const b = latticeHash(wrap(ix + 1), wrap(iz), seed)
  const c = latticeHash(wrap(ix), wrap(iz + 1), seed)
  const d = latticeHash(wrap(ix + 1), wrap(iz + 1), seed)
  return mix(mix(a, b, u), mix(c, d, u), v)
}

/** Three octaves of value noise, 0..1. */
export function fbm(x: number, z: number, seed: number): number {
  return (
    valueNoise(x, z, seed) * 0.58 +
    valueNoise(x * 2.1, z * 2.1, seed + 1) * 0.28 +
    valueNoise(x * 4.3, z * 4.3, seed + 2) * 0.14
  )
}
