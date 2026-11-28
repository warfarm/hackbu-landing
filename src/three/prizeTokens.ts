/**
 * The object frozen inside each prize track's block of ice.
 *
 * Not a drawing on the block's face — an actual thing in the block: a trophy, a
 * seedling, a pointer, a stack of coins, a book. Each is built from three.js
 * primitives and a couple of extruded shapes, so there is no model to load and
 * nothing to fetch; `prizeCubes.ts` calls this once per cube and shares one
 * material across the item's meshes, which is what lets it dim the whole object
 * as one.
 *
 * **Why it is opaque.** Ice here is `transmission: 1`, and three.js draws
 * transmissive surfaces from the scene with other transmissive materials
 * hidden. So an opaque item is part of what the ice refracts and is seen
 * *through* it, which is the whole effect; anything transparent would be drawn
 * after the ice instead and lose to its depth.
 *
 * **Why the proportions are odd.** These are built in the block's own local
 * units — the block spans ±1 in x, ±1.39 in y and ±0.8 in z — so an item's
 * numbers are literal fractions of the ice around it. Every item is authored to
 * fill roughly ±0.55 in x, ±0.6 in y and sit near z = 0, leaving ice on all
 * sides. Turning an item up to about 1.3× is safe; past that the corners of a
 * tall one start to reach the chipped surface of the block.
 *
 * Everything allocated here is pushed onto the caller's disposal list.
 */
import {
  BoxGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  Mesh,
  Shape,
  TorusGeometry,
  Vector2,
  type MeshStandardMaterial,
} from 'three'

/**
 * Which object goes in a track's cube. The same name labels the track's glyph
 * in the section's buttons, so the fallback (no WebGL) and the scene agree.
 */
export type TrackItem = 'trophy' | 'sprout' | 'cursor' | 'coin' | 'book'

type Bin = { dispose: () => void }[]

/** Extrude a flat shape with slightly soft edges, in the block's units. */
function extrude(shape: Shape, depth: number): ExtrudeGeometry {
  const geometry = new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.25,
    bevelSize: depth * 0.22,
    bevelSegments: 2,
    curveSegments: 6,
  })
  geometry.center()
  return geometry
}

/** The cup of the trophy: a solid of revolution, hollowed at the rim. */
function trophyBowl(): LatheGeometry {
  const profile = [
    new Vector2(0.02, 0.0),
    new Vector2(0.14, 0.0),
    new Vector2(0.17, 0.05),
    new Vector2(0.25, 0.20),
    new Vector2(0.31, 0.40),
    new Vector2(0.32, 0.52),
    new Vector2(0.29, 0.56),
    new Vector2(0.25, 0.46),
    new Vector2(0.17, 0.28),
    new Vector2(0.02, 0.20),
  ]
  return new LatheGeometry(profile, 32)
}

/** One leaf, as a flat blade that curves up and out from its own origin. */
function leafShape(): Shape {
  const shape = new Shape()
  shape.moveTo(0, 0)
  shape.bezierCurveTo(0.24, 0.0, 0.44, 0.16, 0.5, 0.46)
  shape.bezierCurveTo(0.46, 0.52, 0.36, 0.55, 0.28, 0.5)
  shape.bezierCurveTo(0.14, 0.4, 0.04, 0.2, 0, 0)
  return shape
}

/** The pointer arrow, apex at the top, tail down to the right. */
function cursorShape(): Shape {
  const shape = new Shape()
  shape.moveTo(0, 0.9)
  shape.lineTo(0, -0.35)
  shape.lineTo(0.22, -0.1)
  shape.lineTo(0.34, -0.42)
  shape.lineTo(0.5, -0.34)
  shape.lineTo(0.38, -0.02)
  shape.lineTo(0.66, -0.02)
  shape.closePath()
  return shape
}

/**
 * Build one item, standing in the block's local units with its centre on the
 * block's centre line. `material` is shared by every mesh so the caller can
 * tint, glow and dim the object as one thing.
 */
export function buildTrackItem(
  item: TrackItem,
  material: MeshStandardMaterial,
  bin: Bin,
): Group {
  const group = new Group()
  const add = (geometry: { dispose: () => void }, x = 0, y = 0, z = 0) => {
    const mesh = new Mesh(geometry as never, material)
    mesh.position.set(x, y, z)
    group.add(mesh)
    bin.push(geometry)
    return mesh
  }

  switch (item) {
    case 'trophy': {
      add(new CylinderGeometry(0.22, 0.26, 0.11, 26), 0, -0.5)
      add(new CylinderGeometry(0.13, 0.19, 0.1, 22), 0, -0.4)
      add(new CylinderGeometry(0.05, 0.07, 0.26, 16), 0, -0.24)
      const bowl = trophyBowl()
      bowl.translate(0, -0.11, 0)
      add(bowl)
      // A handle either side, bowed out from the bowl and turned to face it.
      for (const side of [-1, 1]) {
        const handle = new TorusGeometry(0.115, 0.03, 10, 22, Math.PI * 1.15)
        const mesh = add(handle, side * 0.28, 0.31)
        mesh.rotation.z = side > 0 ? -Math.PI * 0.55 : Math.PI * 0.55
      }
      break
    }
    case 'sprout': {
      add(new CylinderGeometry(0.18, 0.14, 0.24, 22), 0, -0.47)
      add(new CylinderGeometry(0.03, 0.045, 0.82, 12), 0, -0.02)
      const blade = leafShape()
      for (const side of [-1, 1]) {
        // Turned about its own stalk rather than mirrored with a negative
        // scale: a negative scale flips the triangle winding, and a
        // single-sided material then draws the leaf inside out.
        const mesh = add(extrude(blade, 0.1), 0, 0.16, 0)
        mesh.rotation.y = side > 0 ? 0 : Math.PI
        mesh.rotation.z = side * 0.12
      }
      const top = add(extrude(blade, 0.1), 0, 0.34, 0)
      top.scale.setScalar(0.8)
      top.rotation.z = 0.9
      break
    }
    case 'cursor': {
      // A click ring behind the pointer: the pointer alone reads as a cursor,
      // the ring makes it read as an interaction.
      const ring = add(new TorusGeometry(0.34, 0.028, 10, 34), -0.1, -0.05, -0.16)
      ring.rotation.z = 0.4
      const pointer = add(extrude(cursorShape(), 0.16), 0.03, 0.05, 0)
      pointer.rotation.z = -0.18
      break
    }
    case 'coin': {
      // A short stack, with one coin stood up and leaning back on it.
      for (let index = 0; index < 3; index += 1) {
        const stack = add(
          new CylinderGeometry(0.3, 0.3, 0.09, 34),
          index * 0.03 - 0.03,
          -0.5 + index * 0.1,
        )
        stack.rotation.y = index * 0.4
      }
      const standing = add(new CylinderGeometry(0.4, 0.4, 0.075, 34), 0.02, 0.1)
      standing.rotation.x = Math.PI / 2 - 0.18
      standing.rotation.z = 0.14
      break
    }
    case 'book': {
      const height = 1.06
      const width = 0.74
      add(new BoxGeometry(width, height, 0.05), 0, 0, 0.13)
      add(new BoxGeometry(width, height, 0.05), 0, 0, -0.13)
      add(new BoxGeometry(0.1, height, 0.31), -width / 2 + 0.04, 0)
      add(new BoxGeometry(width - 0.12, height - 0.07, 0.22), 0.05, 0)
      group.rotation.y = -0.42
      group.rotation.z = 0.05
      break
    }
  }

  return group
}
