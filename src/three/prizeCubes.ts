/**
 * The prize tracks as one cube of ice per track, arranged on a horizontal ring
 * — a carousel — with the track's icon frozen inside each cube.
 *
 * This is the registration section's specimen (`snowScene.ts`, the `igloo`
 * variant) reused: the same chipped `buildIceGeometry`, the same
 * `MeshPhysicalMaterial` with transmission, and the same grain map for
 * roughness and bump — see `ice.ts`, where both scenes now get them from. The
 * difference is that each cube carries something inside it, and there are five
 * of them rather than one.
 *
 * **What is inside.** A real object, one per track — a trophy, a seedling, a
 * pointer, a stack of coins, a book — built from primitives in `prizeTokens.ts`
 * and frozen near the middle of each block. Ice transmits rather than blocks,
 * so the item is seen *through* the frost and refracted by it, and the object
 * is what makes each block read as its own track at a glance.
 *
 * Each item's meshes share one `MeshStandardMaterial`, opaque and lit, not
 * transparent: three.js draws transmissive surfaces from the scene with
 * transmissive materials hidden, so anything transparent would be drawn after
 * the ice and lose to its depth. An opaque object is part of that scene and is
 * seen through the ice, which is the whole point. The chosen block's item is
 * also given a little emissive lift, because it sits behind less ice than the
 * ones at the back of the ring and would otherwise look dimmer than them.
 *
 * **The ring.** The cubes orbit a vertical axis through the middle of the box,
 * on the horizontal plane y = 0:
 *
 *     x = R sin θ,   z = R cos θ,   θ = spin(seconds) + phase
 *
 * and the camera stands above and in front of it, looking down at the middle.
 * That tilt is what makes the orbit read as a ring rather than a line: the
 * near side of the circle is low in the frame and large, the far side high and
 * small. Turning θ upwards runs a cube left-to-right across the front and
 * away to the right, coming back toward the viewer on the left; the spin is
 * positive (clockwise seen from above), so on screen the ring turns clockwise.
 *
 * The chosen cube leaves its slot and sits in the middle of the ring, on the
 * axis, a little above the plane so it floats clear of the cubes passing behind
 * it, and larger than any cube on the orbit.
 *
 * **Placement is reported, not measured.** The section's buttons have to sit
 * exactly on the cubes — they are the click targets, the focus rings and the
 * text a screen reader reads — and the cubes are never still. So this scene
 * does the projection: `positions()` returns each cube's centre and its edge in
 * CSS pixels, and `PrizeCubesCanvas` writes them onto the buttons with
 * transforms. Each cube is projected through the same camera that draws it, so
 * the buttons land on the ice to the pixel. (In the 3D state the buttons' own
 * text is transparent — see `.ice-cubes[data-3d]` in src/index.css — so a cube
 * near the back of the ring, drawn small, still keeps its accessible name.)
 *
 * Like the other scenes this is a dynamic import, so three.js stays off the
 * critical path, and everything it allocates is freed in `dispose()`.
 */
import {
  BackSide,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NoToneMapping,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from 'three'
import { ICE_EXTENT, buildIceGeometry, buildIceGrain } from './ice'
import type { SnowPalette } from './snowScene'
import { buildTrackItem, type TrackItem } from './prizeTokens'

/** One track's cube, and the object frozen inside it. */
export type PrizeCube = {
  name: string
  number: string
  item: TrackItem
}

/**
 * Where a cube is on screen, in CSS pixels from the canvas's top-left: its
 * centre, and the width and height of the block's face. `PrizeCubesCanvas` puts
 * a button there — a block is taller than it is wide, so the two are not equal.
 */
export type CubePlacement = {
  x: number
  y: number
  width: number
  height: number
}

export type PrizeCubesHandle = {
  /** Resolves once the font is in, so the first frame is not laid out twice. */
  ready: Promise<void>
  resize: (width: number, height: number, dpr: number) => void
  setState: (chosen: number | null, hovered: number | null) => void
  /** Draw a frame; true while anything is still moving. */
  render: (seconds: number) => boolean
  /** Where every cube was on the last frame. */
  positions: () => readonly CubePlacement[]
  dispose: () => void
}

type Disposable = { dispose: () => void }

const FAMILY = '"IBM Plex Mono", ui-monospace, monospace'
/**
 * A long lens, on purpose. A wide one makes the near side of the ring much
 * larger than the far side, and it is that near cube — big and low in the
 * frame — that forces the empty band above the others. At 16° the five cubes
 * are closer in size, the ellipse is even, and the ring can fill the box.
 */
const FOV = 16
/** The ring's radius, in world units. */
const RING_RADIUS = 1.85
/**
 * One cube's width, as a share of the ring's radius. At five cubes 72° apart
 * the chord between neighbours is 1.18 radii, so a block 0.19 radii wide leaves
 * a clear gap all the way round. Expressed against the ring, it holds at any
 * box size.
 */
const CUBE_WIDTH = RING_RADIUS * 0.19
/**
 * The ice is **not** a cube, and does not want to be: the block in the
 * registration section is the raw geometry, whose face is `2*ICE_EXTENT.x` wide
 * by `2*ICE_EXTENT.y` tall — about 1.4× taller than wide, like a chunk cut from
 * a bigger block. These blocks keep that shape, so they read as the same ice.
 */
const BLOCK_ASPECT = ICE_EXTENT.y / ICE_EXTENT.x
/**
 * How full the box should be, as a share of its width, at the blocks' own
 * widest point (not the ring's). Kept well under 1: the row should sit inside
 * the section with air on either side, not run to the edges — at anything near
 * 1 the end blocks are clipped, because the box is only as wide as the section
 * and a block that overhangs its own centre has nowhere to go.
 */
const FILL = 0.8
/**
 * The same, vertically. The row is wide and short, so in a box shaped like this
 * one width usually binds first; this is the guard for the shapes where it does
 * not — a narrow phone, or a short wide window — so the tops of the blocks are
 * never cropped.
 */
const FILL_HEIGHT = 0.86
/**
 * The block's depth as a share of its width — how far it reaches behind its own
 * face. `silhouette` needs it to bound a *turned* block: yaw swings that depth
 * out sideways, and the framing has to leave room for the widest angle the
 * blocks ever reach, or the corners clip.
 */
const BLOCK_DEPTH = ICE_EXTENT.z / ICE_EXTENT.x
/**
 * The camera's distance is solved per resize from `FILL` (see `aim`), and its
 * height is this share of that distance. A very small share is close to eye
 * level, which is what the row wants: the five blocks sit on almost one
 * horizontal line, and only the faintest tilt is left — just enough that the
 * ring is a shallow ellipse rather than a straight line of overlapping ice.
 * Turning this up again tips the side blocks up the frame, which reads as the
 * row being skewed rather than level.
 */
const CAMERA_TILT = 0.11
/**
 * Where the camera looks, in world units relative to the ring's plane. A low
 * camera still puts the near blocks slightly below the far ones, so aiming a
 * little below the plane centres the shallow ellipse in the box.
 */
const CAMERA_AIM = -0.06
/**
 * The chosen cube: how far it comes out of the ring toward the camera, its
 * height above the ring's plane, and how much bigger it is drawn. It stops at
 * the front of the ring, nearest the viewer, and stands proud of the orbit —
 * but not so far forward that it leaves the box, which is framed to the orbit.
 */
const CHOSEN = { forward: 0.1, lift: 0.1, scale: 1.22 }
/**
 * How close the chosen cube has to be to the front for the ring to stop
 * turning, in radians: a few degrees, so it settles dead centre.
 */
const SETTLED = 0.004
/**
 * How fast the ring turns when a choice is made, in radians per second: fast
 * enough that the turn is a clear, short move rather than a long wait.
 */
const TURN_SPEED = 2.4
/**
 * Radians per second of the idle ring, when nothing is chosen: slow enough to
 * read each track's icon as it comes round, and never stopping on its own.
 */
const SPIN = 0.22
/** How far the cubes that are not chosen darken (0 none, 1 black). */
const DIM_DEPTH = 0.34
/** How much of that shade the chosen cube keeps, so its pale ice is not white. */
const CHOSEN_SHADE = 0.3
/** Ease toward the target state, per 60 Hz frame. */
const EASE = 0.1
/** Ease toward a new place on the ring, per 60 Hz frame. */
const GLIDE = 0.12
/** How far the chosen cube turns as it floats, in radians. */
const TURN = { y: 0.08, x: 0.04 } as const
/** The sway every block's face wanders by, in radians. */
const SWAY = { y: 0.1, x: 0.04 } as const
/**
 * The most a block's face ever turns away from the viewer, in radians: the
 * sway, plus what `TURN` adds when a block is chosen. `silhouette` grows the
 * framing by these, so a turned block still fits its box; `render` must never
 * swing past them.
 */
const MAX_YAW = SWAY.y + TURN.y
const MAX_PITCH = SWAY.x + TURN.x
/**
 * How far forward the frozen item sits, in the block's local units, measured
 * from the block's centre. The block's front surface is near 0.8 and is chipped
 * inward in places, so this leaves the deepest item (the coin stack, which
 * leans back into its own depth) just clear of it.
 */
const ITEM_DEPTH = 0.2
/**
 * The item's size. Close to the largest that still leaves ice on every side:
 * at 1.22 the coin stack's radius reaches z 0.72 of the block's ~0.8, and the
 * pointer is 1.85 tall inside a 2.78-tall block. Bigger than this and the
 * items start to fill the block, which flattens them against its faces.
 */
const ITEM_SCALE = 1.22
/**
 * How brightly an item glows from within, per unit of its own colour. High, and
 * deliberately so: everything about this scene is stacked against the items
 * being seen — a transmissive block in front, frost, refraction, and a shade
 * over the blocks that are not chosen. At anything much below this the four at
 * the back of the ring read as stains in the ice rather than as objects.
 */
const ITEM_EMISSIVE = 0.85

type Cube = {
  group: Group
  /** The ice itself: what the shader lights and dims. */
  ice: Mesh
  /** The object frozen inside, and the one material that shades all of it. */
  item: Group
  itemMaterial: MeshStandardMaterial
  uniforms: {
    uLit: { value: number }
    uDim: { value: number }
  }
  /** The point on the ring this cube owns, in radians from the front. */
  phase: number
  /** Where it is drawn, eased toward where it belongs. */
  at: { x: number; y: number; z: number; scale: number }
  /** Where it was on the last frame, in CSS pixels, for the section's buttons. */
  placement: CubePlacement
  lift: number
  lit: number
  dim: number
}

export function createPrizeCubes(
  canvas: HTMLCanvasElement,
  context: WebGL2RenderingContext,
  palette: SnowPalette,
  cubes: readonly PrizeCube[],
  { animate }: { animate: boolean },
): PrizeCubesHandle {
  const colour = {
    cloud: new Color(palette.cloud),
    frost: new Color(palette.frost),
    horizon: new Color(palette.horizon),
    haze: new Color(palette.haze),
    ink: new Color(palette.ink),
    sky: new Color(palette.sky),
  }
  const bin: Disposable[] = []
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true })
  renderer.setClearColor(colour.frost, 0)
  // As in the section vignettes' scenes: no tone mapping, so a cube is the same
  // ice the registration section's specimen is, pixel for pixel.
  renderer.toneMapping = NoToneMapping

  const scene = new Scene()
  const camera = new PerspectiveCamera(FOV, 1, 1, 100)

  /*
   * A backdrop, because ice transmits rather than blocks: the transmission pass
   * renders the scene *behind* each cube and refracts it. With nothing behind
   * them the cubes refract the clear colour and go nearly black. The section
   * they sit on is `frost`, and this sphere is a flat `frost` too, so it is
   * invisible in place while giving the ice something to bend — the same trick
   * the vignette scenes use, with their own backdrop.
   */
  const backdropGeometry = new SphereGeometry(1, 24, 12)
  const backdropMaterial = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: colour.frost },
      uBottom: { value: colour.frost.clone().lerp(colour.horizon, 0.12) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uBottom;
      varying vec3 vDirection;
      void main() {
        float t = smoothstep(-0.5, 0.35, normalize(vDirection).y);
        gl_FragColor = vec4(mix(uBottom, uTop, t), 1.0);
        #include <colorspace_fragment>
      }
    `,
  })
  const backdropMesh = new Mesh(backdropGeometry, backdropMaterial)
  scene.add(backdropMesh)
  bin.push(backdropGeometry, backdropMaterial)

  // A small studio, rendered once into an environment map: a bright cloud panel
  // up and left, a horizon panel to the right, ink below — the same lighting
  // the section vignettes use, so the cubes belong with them.
  const studio = new Scene()
  studio.background = colour.frost.clone().lerp(colour.haze, 0.45)
  const panelGeometry = new PlaneGeometry(1, 1)
  const addPanel = (tone: Color, x: number, y: number, z: number, size: number) => {
    const material = new MeshBasicMaterial({ color: tone, side: DoubleSide })
    const panel = new Mesh(panelGeometry, material)
    panel.position.set(x, y, z)
    panel.scale.setScalar(size)
    panel.lookAt(0, 0, 0)
    studio.add(panel)
    bin.push(material)
  }
  addPanel(colour.cloud.clone().multiplyScalar(5), -5, 6, 5, 6)
  addPanel(colour.horizon.clone().multiplyScalar(3), 7, 1, 3, 5)
  addPanel(colour.ink.clone().multiplyScalar(0.5), 0, -7, 2, 9)
  const generator = new PMREMGenerator(renderer)
  const environment = generator.fromScene(studio, 0.03)
  generator.dispose()
  bin.push(panelGeometry, environment)

  scene.add(new HemisphereLight(colour.frost, colour.haze, 2.2))
  const key = new DirectionalLight(colour.cloud, 2.2)
  key.position.set(-3, 5, 6)
  scene.add(key, key.target)

  // One geometry and one grain map for every cube: the ice is the same ice, so
  // nothing is rebuilt per track but the object frozen inside it.
  const grain = buildIceGrain()
  const geometry = buildIceGeometry(22)
  bin.push(grain, geometry)

  const glow = colour.horizon.clone().lerp(colour.cloud, 0.35).multiplyScalar(1.4)
  /**
   * The items' own colour: ink pulled most of the way toward the night sky, so
   * they read as dark shapes inside pale ice — high contrast, the way anything
   * frozen in a block is — rather than as more ice.
   */
  const itemTint = colour.ink.clone().lerp(colour.sky, 0.42)

  const built: Cube[] = cubes.map((cube, index) => {
    const uniforms = {
      uLit: { value: 0 },
      uDim: { value: 0 },
    }
    const material = new MeshPhysicalMaterial({
      color: colour.cloud.clone().lerp(colour.horizon, 0.1 + (index % 3) * 0.04),
      /*
       * Frostier than clear, but not so frosted that what is inside dissolves.
       * Roughness is what blurs the transmission: the specimen's 0.55 is right
       * for a block on its own, where there is nothing behind it to lose, and
       * far too much here — it was what turned a trophy inside into a smudge.
       */
      roughness: 0.14,
      roughnessMap: grain,
      metalness: 0,
      transmission: 1,
      /*
       * Thickness and attenuation are world units, so both are the specimen's
       * own numbers: this scene is built at the specimen's scale (a cube about
       * a world unit across), which is what keeps the ice bending light the
       * way the registration section's block does. Only the thickness is eased
       * well off, because the item sits in the front of the block and a thinner
       * block in front of it refracts it less.
       */
      thickness: CUBE_WIDTH * 2 * 0.3,
      /*
       * Below the specimen's 1.31, and deliberately: at that index the chipped
       * surface bends the item behind it so far that its outline stops being
       * readable. Ice that is a little less dense still looks like ice, and it
       * is the difference between five objects and five shadows.
       */
      ior: 1.16,
      attenuationColor: colour.horizon.clone().lerp(colour.sky, 0.25),
      attenuationDistance: CUBE_WIDTH * 2 * 3.5,
      envMap: environment.texture,
      envMapIntensity: 1.7,
      specularIntensity: 1,
      bumpMap: grain,
      // Half the specimen's bump: this ice has to stay legible enough to read
      // an object through, and heavy bump is the other thing that shreds it.
      bumpScale: 1.2,
      side: DoubleSide,
    })
    // Light caught inside the chosen cube along its edges, so its move to the
    // middle reads as being picked up rather than only moved; and the shade the
    // cubes that are not chosen sit in. Both hook `outgoingLight`, which the
    // physical shader declares after its emissive terms — hence `opaque_fragment`.
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms, { uGlow: { value: glow } })
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uLit;
          uniform float uDim;
          uniform vec3 uGlow;`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          float rim = 1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);
          totalEmissiveRadiance += uGlow * pow(rim, 1.6) * (0.08 + uLit * 0.42);`,
        )
        .replace(
          '#include <opaque_fragment>',
          `outgoingLight *= 1.0 - ${DIM_DEPTH.toFixed(2)} * uDim;
          #include <opaque_fragment>`,
        )
    }
    material.customProgramCacheKey = () => 'prize-ice-cube'
    bin.push(material)

    const ice = new Mesh(geometry, material)
    // Normalised to a block whose width is 2 local units and whose height is
    // 2 * BLOCK_ASPECT — the specimen's proportions, not a cube's.
    ice.scale.set(
      1 / ICE_EXTENT.x,
      (BLOCK_ASPECT / ICE_EXTENT.y) * 1,
      1 / ICE_EXTENT.z,
    )

    /*
     * The object frozen inside. One opaque material for the whole item — every
     * part of a trophy or a coin stack is the same "frozen thing" — set a shade
     * warmer than the ice so it separates from it.
     *
     * The emissive floor is not decoration: the item is seen *through* the ice,
     * and the ice both refracts it and shades what is behind it. A purely lit
     * material comes out as a smudge — worst of all at the back of the ring,
     * where there is most ice in the way. Lighting it a little from within
     * (which is also what light scattering in ice looks like) keeps its
     * silhouette readable at every position on the ring.
     */
    const itemMaterial = new MeshStandardMaterial({
      color: itemTint,
      roughness: 0.42,
      metalness: 0,
      emissive: itemTint,
      emissiveIntensity: ITEM_EMISSIVE,
      envMap: environment.texture,
      envMapIntensity: 0.9,
    })
    bin.push(itemMaterial)
    const item = buildTrackItem(cube.item, itemMaterial, bin)
    /*
     * Forward, into the front third of the block, and centred vertically.
     *
     * Forward is about visibility: an item centred in the block's *depth* sits
     * behind half of it, which is where the refraction stops resolving it —
     * from here there is only a thin slab in front, so its outline survives.
     * It is not pushed further, though: the block's surface is chipped inward
     * in places, and an item that reached those places would appear to pierce
     * the ice. `ITEM_DEPTH` is the limit the deepest item (the coin stack, which
     * leans back into its own depth) stays within.
     *
     * Vertically it is centred, because `buildTrackItem` authors each item
     * about its own middle: a lift would push the tall ones — the pointer is
     * the tallest — up against the top of the ice.
     */
    item.position.set(0, 0.02, ITEM_DEPTH)
    item.scale.setScalar(ITEM_SCALE)

    const group = new Group()
    group.add(ice, item)
    group.scale.setScalar(CUBE_WIDTH)
    scene.add(group)

    return {
      group,
      ice,
      item,
      itemMaterial,
      uniforms,
      // Evenly spaced around the ring, the first at the front.
      phase: (index / Math.max(1, cubes.length)) * Math.PI * 2,
      // Placed at rest, as if the ring had already stopped with this block at
      // the front: `render` eases from wherever these are.
      at: {
        x: Math.sin((index / Math.max(1, cubes.length)) * Math.PI * 2) * RING_RADIUS,
        y: 0,
        z: Math.cos((index / Math.max(1, cubes.length)) * Math.PI * 2) * RING_RADIUS,
        scale: CUBE_WIDTH,
      },
      placement: { x: 0, y: 0, width: 0, height: 0 },
      // Nothing is chosen at first, so every cube starts on the orbit, at full
      // brightness: the ring idles rather than opening with one cube out front.
      lift: 0,
      lit: 0,
      dim: 0,
    }
  })

  let width = 1
  let height = 1
  /** The chosen cube's index, or null when nothing is chosen and the ring idles. */
  let chosen: number | null = null
  let hovered: number | null = null
  let lastSeconds: number | null = null
  /**
   * The ring's angle and the angle it is turning toward. A choice sets the
   * target so the chosen cube's own phase puts it at θ = 0 — the front, nearest
   * the viewer — and the ring turns until it gets there, then stops.
   */
  let angle = 0
  let targetAngle = 0
  let settled = true
  /**
   * A clock that runs only while the ring is in motion. The cubes' bob and the
   * ice's tumble are read from it, so when the ring stops they freeze in place
   * instead of snapping back to a fixed pose.
   */
  let motionClock = 0

  /** Project a world point into the canvas's CSS pixels, through `camera`. */
  const project = (x: number, y: number, z: number) => {
    const v = new Vector3(x, y, z).project(camera)
    return {
      x: ((v.x + 1) / 2) * width,
      y: ((1 - v.y) / 2) * height,
    }
  }
  /** How many CSS pixels one world unit spans at a point, for a block's edge. */
  const pixelsPerUnit = (x: number, y: number, z: number) => {
    const a = project(x, y, z)
    const b = project(x + 1, y, z)
    return Math.hypot(b.x - a.x, b.y - a.y)
  }

  /**
   * The ring's projected bounds, in the camera's CSS pixels, over a full turn.
   *
   * The ring turns, so the framing is set for every angle it passes through:
   * this walks a fine sweep of ring angles, projects each block's centre at
   * that angle, and adds its half-width and half-height in pixels. The result
   * is the silhouette the whole animation will occupy — not the ring's circle,
   * which no block's edge actually reaches (a block at θ = ±72° is the widest,
   * and it overhangs its own centre besides).
   */
  const silhouette = () => {
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    const count = Math.max(1, cubes.length)
    const steps = 72
    /*
     * The block's half-extents on screen, at the widest angle it ever turns to.
     * A block's face is squared to the viewer (`rotation.y` cancels its angle
     * on the orbit, see `render`), so it shows its width plus a little of its
     * depth from the sway — the depth swings out sideways as it yaws, and the
     * small pitch swings it out vertically. Bounding the *un*turned block would
     * let the corners of the end blocks clip at the edges of the box, which is
     * exactly what a wider sway used to do.
     *
     * `per` is measured at the block's centre, so it understates the size of
     * the corners nearer the camera; the small `EDGE_SLACK` covers that.
     */
    const EDGE_SLACK = 1.04
    const yaw = Math.cos(MAX_YAW) + BLOCK_DEPTH * Math.sin(MAX_YAW)
    const pitch = BLOCK_ASPECT * Math.cos(MAX_PITCH) + BLOCK_DEPTH * Math.sin(MAX_PITCH)
    const consider = (cx: number, cy: number, cz: number, scale: number) => {
      const centre = project(cx, cy, cz)
      const per = pixelsPerUnit(cx, cy, cz) * EDGE_SLACK
      const halfX = scale * per * yaw
      const halfY = scale * per * pitch
      minX = Math.min(minX, centre.x - halfX)
      maxX = Math.max(maxX, centre.x + halfX)
      minY = Math.min(minY, centre.y - halfY)
      maxY = Math.max(maxY, centre.y + halfY)
    }
    for (let step = 0; step < steps; step += 1) {
      const ring = (step / steps) * Math.PI * 2
      for (let index = 0; index < count; index += 1) {
        const theta = ring + (index / count) * Math.PI * 2
        consider(Math.sin(theta) * RING_RADIUS, 0, Math.cos(theta) * RING_RADIUS, CUBE_WIDTH)
      }
    }
    /*
     * And the chosen block, which leaves the ring for the front and is drawn
     * larger: the animation is framed for the states it passes through, and the
     * chosen one is the largest thing it ever shows.
     */
    consider(
      0,
      CHOSEN.lift,
      RING_RADIUS + CHOSEN.forward,
      CUBE_WIDTH * CHOSEN.scale,
    )
    return { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY }
  }

  /**
   * Point the camera at the middle of the ring and frame it to the box.
   *
   * Two things are solved, not guessed:
   *
   *   - **Distance** by bisection: place the camera, measure the silhouette, and
   *     move until it is `FILL` of the box's width — or `FILL_HEIGHT` of its
   *     height, whichever binds first. The near blocks project much larger than
   *     the far ones, so the relationship between distance and apparent size is
   *     not a simple ratio; bisection lands on it in two dozen steps, once per
   *     resize.
   *   - **Height** by lens offset: the tilt that makes a horizontal ring read
   *     as a ring also pushes the near blocks low in the frame. `setViewOffset`
   *     slides the window by however far the silhouette's centre sits from the
   *     box's, which centres the animation without changing its scale.
   */
  const aim = () => {
    camera.aspect = width / height
    const place = (distance: number) => {
      const eyeHeight = distance * CAMERA_TILT
      camera.position.set(0, eyeHeight, distance)
      camera.near = Math.max(0.1, distance * 0.1)
      camera.far = distance + eyeHeight + 20
      camera.lookAt(0, CAMERA_AIM, 0)
      camera.setViewOffset(width, height, 0, 0, width, height)
      camera.updateProjectionMatrix()
    }
    // Bisect the distance: nearer is too tight, farther too loose. Both axes
    // are constraints — whichever binds first sets the size, so a short box
    // cannot let the row run off the top or bottom either.
    let near = Math.max(0.5, RING_RADIUS * 0.5)
    let far = RING_RADIUS * 40
    const targetWidth = width * FILL
    const targetHeight = height * FILL_HEIGHT
    for (let step = 0; step < 24; step += 1) {
      const mid = (near + far) / 2
      place(mid)
      const bounds = silhouette()
      if (bounds.width > targetWidth || bounds.height > targetHeight) near = mid
      else far = mid
    }
    place((near + far) / 2)
    // Then slide the window so the silhouette's centre is the box's centre.
    const bounds = silhouette()
    camera.setViewOffset(
      width,
      height,
      (bounds.minX + bounds.maxX) / 2 - width / 2,
      (bounds.minY + bounds.maxY) / 2 - height / 2,
      width,
      height,
    )
    camera.updateProjectionMatrix()
  }

  const ready = document.fonts
    .load(`600 64px ${FAMILY}`)
    .then(
      () => undefined,
      () => undefined,
    )

  return {
    ready,
    resize(nextWidth, nextHeight, dpr) {
      width = Math.max(1, nextWidth)
      height = Math.max(1, nextHeight)
      renderer.setPixelRatio(Math.min(dpr, 1.75))
      renderer.setSize(width, height, false)
      aim()
      key.position.set(-2.5, 4, 4)
      key.target.position.set(0, 0, 0)
      // The backdrop is a sphere around the camera and the cubes: big enough to
      // enclose everything, small enough to sit inside the far plane.
      backdropMesh.position.set(0, 0, 0)
      backdropMesh.scale.setScalar(40)
    },
    setState(nextChosen, nextHovered) {
      hovered = nextHovered
      if (nextChosen === chosen) return
      chosen = nextChosen
      /*
       * Nothing chosen: the ring lets go. It spins from wherever it is, and
       * every cube drops back onto the orbit — `lift` eases to 0 in `render`,
       * so the one that was at the front rejoins the ring as it turns.
       */
      if (nextChosen === null) {
        settled = true
        return
      }
      const cube = built[nextChosen]
      if (!cube) return
      /*
       * The shortest turn that puts this cube at the front. `-phase` is the
       * angle the ring would need if it started from zero; the difference from
       * where it is now is wrapped into (-π, π] so the ring always turns the
       * short way round rather than backing up through the others.
       */
      const wrap = (value: number) =>
        ((((value + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI
      const delta = wrap(-cube.phase - angle)
      targetAngle = angle + delta
      settled = false
    },
    render(seconds) {
      let moving = false
      const frames =
        lastSeconds === null ? 1 : Math.min(6, Math.max(0, (seconds - lastSeconds) * 60))
      lastSeconds = seconds
      const ease = animate ? 1 - (1 - EASE) ** frames : 1
      const glide = animate ? 1 - (1 - GLIDE) ** frames : 1

      /*
       * The ring's turn, in two modes.
       *
       * With something chosen, the ring turns toward the angle that brings that
       * cube to θ = 0, the front, at a steady rate; within `SETTLED` it stops
       * dead. With nothing chosen, it idles: `angle` advances forever at SPIN,
       * so every cube comes round in turn and the ring never rests.
       *
       * Under reduced motion there is no idling and no turning — geometry only:
       * a choice jumps straight to the front, and releasing it shows the ring
       * at rest instead of an endless drift.
       */
      const step = Math.min(0.05, frames / 60)
      if (chosen === null) {
        if (animate) {
          angle += SPIN * step
          motionClock += step
          moving = true
        }
      } else if (!settled) {
        const delta = targetAngle - angle
        if (!animate || Math.abs(delta) <= SETTLED) {
          angle = targetAngle
          settled = true
        } else {
          angle += Math.sign(delta) * Math.min(Math.abs(delta), TURN_SPEED * step)
          motionClock += step
          moving = true
        }
      }

      built.forEach((cube, index) => {
        const isChosen = index === chosen
        const liftTarget = isChosen ? 1 : 0
        const litTarget = isChosen ? 1 : 0
        const dimTarget = isChosen ? CHOSEN_SHADE : index === hovered ? 0.5 : 1
        const liftStep = liftTarget - cube.lift
        const litStep = litTarget - cube.lit
        const dimStep = dimTarget - cube.dim
        if (
          Math.abs(liftStep) > 0.001 ||
          Math.abs(litStep) > 0.005 ||
          Math.abs(dimStep) > 0.005
        ) {
          moving = true
        }
        cube.lift += liftStep * ease
        cube.lit += litStep * ease
        cube.dim += dimStep * ease

        /*
         * Where the cube belongs. Every cube rides the orbit, with the ring's
         * angle added to its own phase; the ring turns until the chosen cube's
         * θ is 0, so that cube is the one at the front — nearest the viewer,
         * largest, lowest in the frame. Choosing it also lifts it a little and
         * pushes it forward, so it stands proud of the four behind it.
         */
        const theta = angle + cube.phase
        const orbit = {
          x: Math.sin(theta) * RING_RADIUS,
          z: Math.cos(theta) * RING_RADIUS,
        }
        // A slight bob, each cube out of phase, so the ring floats while it
        // turns — kept small so the blocks stay on one line rather than drifting
        // up and down independently. It reads from the motion clock, so it stops
        // with the ring.
        const bob = Math.sin(motionClock * 0.55 + index * 1.7) * 0.018
        const target = {
          x: orbit.x,
          y: bob + cube.lift * CHOSEN.lift,
          z: orbit.z + cube.lift * CHOSEN.forward,
          scale: CUBE_WIDTH * (1 + cube.lift * (CHOSEN.scale - 1)),
        }
        const at = cube.at
        const dx = target.x - at.x
        const dy = target.y - at.y
        const dz = target.z - at.z
        const ds = target.scale - at.scale
        if (
          Math.abs(dx) > 1e-4 ||
          Math.abs(dy) > 1e-4 ||
          Math.abs(dz) > 1e-4 ||
          Math.abs(ds) > 1e-4
        ) {
          moving = true
        }
        at.x += dx * glide
        at.y += dy * glide
        at.z += dz * glide
        at.scale += ds * glide
        cube.group.position.set(at.x, at.y, at.z)
        cube.group.scale.setScalar(at.scale)

        /*
         * Facing. Every block's face stays square to the viewer, whichever side
         * of the ring it is on: the yaw cancels its angle on the orbit, so the
         * row reads as five blocks standing side by side rather than five
         * blocks seen from different angles, the far ones turned away. Only a
         * faint sway is left, out of phase per block, and the small extra turn
         * a block makes as it is chosen.
         *
         * There is no roll, and almost no pitch: the blocks are meant to read
         * as a level row of upright ice, so their tops stay level. A rolling
         * wobble here — and the index-dependent yaw this replaced, which had
         * each block showing its side by a different amount — was what made
         * them look tilted on their own axes.
         */
        const sway = Math.sin(motionClock * 0.45 + index * 1.7) * SWAY.y
        cube.ice.rotation.y = -theta + sway + cube.lift * TURN.y
        cube.ice.rotation.x =
          Math.sin(motionClock * 0.37 + index * 2.3) * SWAY.x + cube.lift * TURN.x
        cube.ice.rotation.z = 0

        cube.uniforms.uLit.value = cube.lit
        cube.uniforms.uDim.value = cube.dim
        /*
         * The item is *not* dimmed with its block, deliberately. Dimming the
         * ice already darkens what is seen through it, and dimming the item on
         * top of that is two layers of shading over the same object — which is
         * what left the four unchosen items unreadable. It keeps its own value
         * instead, and is lit from within, so it stays legible as the block it
         * is frozen in recedes and the chosen one comes forward.
         */
        cube.itemMaterial.color.copy(itemTint)
        cube.itemMaterial.emissive.copy(itemTint)
        cube.itemMaterial.emissiveIntensity = ITEM_EMISSIVE + cube.lit * 0.5

        // Where that puts it on the canvas, for the button that sits on it.
        // The block's local box is 2 wide and 2 * BLOCK_ASPECT tall, so those
        // are the two spans to project.
        const centre = project(at.x, at.y, at.z)
        const perUnit = pixelsPerUnit(at.x, at.y, at.z)
        cube.placement = {
          x: centre.x,
          y: centre.y,
          width: at.scale * 2 * perUnit,
          height: at.scale * 2 * BLOCK_ASPECT * perUnit,
        }
      })

      renderer.render(scene, camera)
      return moving
    },
    positions() {
      return built.map((cube) => cube.placement)
    },
    dispose() {
      for (const item of bin) item.dispose()
      renderer.dispose()
    },
  }
}
