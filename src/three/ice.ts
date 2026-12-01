/**
 * The one recipe for a block of ice, shared by every scene that shows one: the
 * hero's and the section vignettes' specimen (`snowScene.ts`) and the prize
 * tracks' cube per track (`prizeCubes.ts`).
 *
 * The geometry is a chipped, boxy blob with vertical striations, so a cube
 * reads as something cut and then left out in the cold rather than as a
 * polished box. The grain is a tiling striation map used as both roughness and
 * bump, which is what breaks the reflections up into ice.
 */
import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  IcosahedronGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  Vector3,
} from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { fbm, valueNoise } from './noise'

/**
 * A tiling striation map: long vertical streaks with a little cross-grain,
 * used to rough up the ice's surface and break its reflections.
 */
export function buildIceGrain(): DataTexture {
  const size = 256
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const streak = valueNoise(x / 4, y / 64, 61, size / 4)
      const fine = valueNoise(x / 2, y / 16, 62, size / 2)
      const blotch = valueNoise(x / 32, y / 32, 63, size / 32)
      const value = Math.round((streak * 0.55 + fine * 0.2 + blotch * 0.25) * 255)
      const offset = (y * size + x) * 4
      data[offset] = value
      data[offset + 1] = value
      data[offset + 2] = value
      data[offset + 3] = 255
    }
  }
  const texture = new DataTexture(data, size, size)
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.colorSpace = NoColorSpace
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

/**
 * A rough block of ice: a boxy blob, chipped, with vertical striations.
 *
 * The result spans about ±1.02 in x, ±1.42 in y and ±0.82 in z, so a caller
 * that wants a cube divides each axis by its own extent (see `prizeCubes.ts`).
 */
export function buildIceGeometry(detail: number): BufferGeometry {
  const base = new IcosahedronGeometry(1, detail)
  base.deleteAttribute('uv')
  base.deleteAttribute('normal')
  const geometry = mergeVertices(base, 1e-4)
  base.dispose()
  const position = geometry.getAttribute('position')
  const uv = new BufferAttribute(new Float32Array(position.count * 2), 2)
  const p = new Vector3()
  for (let i = 0; i < position.count; i += 1) {
    p.fromBufferAttribute(position, i).normalize()
    const around = Math.atan2(p.z, p.x)
    uv.setXY(i, (around / Math.PI) * 1.5, p.y * 0.8)
    const chip = fbm(p.x * 2.4 + p.y * 1.3 + 5, p.z * 2.4 - p.y * 1.1 + 5, 52)
    const streak = fbm(around * 7 + 9, p.y * 0.9 + 4, 53)
    const boxy = (n: number) => Math.sign(n) * Math.abs(n) ** 0.42
    const radius = 1 + (chip - 0.5) * 0.36 + (streak - 0.5) * 0.09
    position.setXYZ(
      i,
      boxy(p.x) * 1.02 * radius,
      boxy(p.y) * 1.42 * radius,
      boxy(p.z) * 0.82 * radius,
    )
  }
  geometry.setAttribute('uv', uv)
  geometry.computeVertexNormals()
  return geometry
}

/** The extents `buildIceGeometry` occupies on each axis, for scaling it. */
export const ICE_EXTENT = { x: 1.02, y: 1.42, z: 0.82 } as const
