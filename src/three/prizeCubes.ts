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
 * **What is inside.** For now, the icon the ice wall used to etch into each
 * block's face: the same 24-unit SVG path data, stroked into a canvas mask
 * which is alpha-tested onto a thin slab set into the cube's front third.
 * Ice transmits rather than blocks, so the icon reads through the frost the way
 * something frozen in a block does. The slab is alpha-tested, not transparent:
 * three.js draws transmissive surfaces from the scene with transmissive
 * materials hidden, so anything that is itself transparent would be drawn after
 * the ice and lose to its depth. An opaque, alpha-tested object is part of that
 * scene and is seen *through* the ice, which is the whole point. Swapping the
 * placeholder for real geometry later means changing only `paintInclusion` and
 * the slab it paints.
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
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NoColorSpace,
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

/** One track's cube. `icon` is a list of SVG path strings in a 24x24 box. */
export type PrizeCube = {
  name: string
  number: string
  icon: readonly string[]
}

/**
 * Where a cube is on screen, in CSS pixels from the canvas's top-left: its
 * centre and the length of its edge. `PrizeCubesCanvas` puts a button there.
 */
export type CubePlacement = { x: number; y: number; size: number }

export type PrizeCubesHandle = {
  /** Resolves once the font is in and every inclusion has been painted. */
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
const FOV = 42
/** The ring's radius, in world units. */
const RING_RADIUS = 1.85
/**
 * One cube's edge, in world units, before the perspective scales it. At five
 * cubes 72° apart the chord between neighbours is 2.2 units — and the near side
 * of the ring is drawn at roughly twice the far side — so the cube has to stay
 * well under that chord for the ring to read as five separate blocks.
 */
const CUBE_EDGE = 0.38
/**
 * The camera's height above the ring's plane, and its distance along +z. The
 * tilt is what makes a horizontal orbit read as a ring: the near side is low in
 * the frame and large, the far side high and small. The distance is set so the
 * 3-unit-wide ring fills the box with a little air around it.
 */
const CAMERA = { height: 1.35, distance: 5.4 }
/**
 * The chosen cube: how far it comes out of the ring toward the camera, its
 * height above the ring's plane, and how much bigger it is drawn. It stops at
 * the front of the ring, nearest the viewer, and stands proud of the orbit.
 */
const CHOSEN = { forward: 0.55, lift: 0.2, scale: 1.55 }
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
const TURN = { y: 0.14, x: 0.08 } as const
/** Width and height of an inclusion's mask, in texels. */
const INCLUSION_SIZE = 512

type Cube = {
  group: Group
  /** The ice itself: what the shader lights and dims. */
  ice: Mesh
  /** The icon frozen inside, on its own thin slab. */
  inclusion: Mesh
  mask: HTMLCanvasElement
  texture: CanvasTexture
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

/**
 * Paint one track's inclusion: the icon, stroked white on black. The mask
 * becomes the slab's `alphaMap`, and `alphaTest` turns it into a cut-out, so
 * only the strokes exist — the black background is discarded.
 */
function paintInclusion(canvas: HTMLCanvasElement, cube: PrizeCube): void {
  const size = INCLUSION_SIZE
  if (canvas.width !== size) canvas.width = size
  if (canvas.height !== size) canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) return
  context.fillStyle = '#000'
  context.fillRect(0, 0, size, size)
  context.strokeStyle = '#fff'
  // Thicker than the button's own 1.5, because the strokes are seen through
  // ice: hairline cuts disappear in the frost and the refraction.
  context.lineWidth = 2.6
  context.lineCap = 'round'
  context.lineJoin = 'round'
  const iconSize = size * 0.66
  context.save()
  context.translate((size - iconSize) / 2, (size - iconSize) / 2)
  context.scale(iconSize / 24, iconSize / 24)
  for (const d of cube.icon) context.stroke(new Path2D(d))
  context.restore()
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
  // nothing is rebuilt per track but the inclusion's mask.
  const grain = buildIceGrain()
  const geometry = buildIceGeometry(22)
  const slabGeometry = new PlaneGeometry(1, 1)
  bin.push(grain, geometry, slabGeometry)

  const glow = colour.horizon.clone().lerp(colour.cloud, 0.35).multiplyScalar(1.4)
  const inclusionTint = colour.ink.clone().lerp(colour.sky, 0.28)

  const built: Cube[] = cubes.map((cube, index) => {
    const uniforms = {
      uLit: { value: 0 },
      uDim: { value: 0 },
    }
    const material = new MeshPhysicalMaterial({
      color: colour.cloud.clone().lerp(colour.horizon, 0.1 + (index % 3) * 0.04),
      roughness: 0.55,
      roughnessMap: grain,
      metalness: 0,
      transmission: 1,
      /*
       * Thickness and attenuation are world units, so both are the specimen's
       * own numbers: this scene is built at the specimen's scale (a cube about
       * a world unit across), which is what keeps the ice bending light the
       * way the registration section's block does.
       */
      thickness: 0.82,
      ior: 1.31,
      attenuationColor: colour.horizon.clone().lerp(colour.sky, 0.25),
      attenuationDistance: 3.6,
      envMap: environment.texture,
      envMapIntensity: 1.7,
      specularIntensity: 1,
      bumpMap: grain,
      bumpScale: 2.5,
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
    // The geometry is a tall blob; scale each axis to make it a cube of edge 1.
    ice.scale.set(1 / ICE_EXTENT.x, 1 / ICE_EXTENT.y, 1 / ICE_EXTENT.z)

    const mask = document.createElement('canvas')
    paintInclusion(mask, cube)
    const texture = new CanvasTexture(mask)
    texture.colorSpace = NoColorSpace
    texture.anisotropy = 8
    const inclusionMaterial = new MeshStandardMaterial({
      color: inclusionTint,
      roughness: 0.55,
      metalness: 0,
      alphaMap: texture,
      alphaTest: 0.5,
      side: DoubleSide,
      emissive: inclusionTint,
      emissiveIntensity: 0.25,
    })
    const inclusion = new Mesh(slabGeometry, inclusionMaterial)
    // A quarter of an edge forward of the cube's centre: inside the front
    // third, with ice in front of it to refract.
    inclusion.position.z = 0.24
    inclusion.scale.setScalar(0.74)
    bin.push(inclusionMaterial, texture)

    const group = new Group()
    group.add(ice, inclusion)
    group.scale.setScalar(CUBE_EDGE)
    scene.add(group)

    return {
      group,
      ice,
      inclusion,
      mask,
      texture,
      uniforms,
      // Evenly spaced around the ring, the first at the front.
      phase: (index / Math.max(1, cubes.length)) * Math.PI * 2,
      // Placed at rest, as if the ring had already stopped with this cube at
      // the front: `render` eases from wherever these are.
      at: {
        x: Math.sin((index / Math.max(1, cubes.length)) * Math.PI * 2) * RING_RADIUS,
        y: 0,
        z: Math.cos((index / Math.max(1, cubes.length)) * Math.PI * 2) * RING_RADIUS,
        scale: CUBE_EDGE,
      },
      placement: { x: 0, y: 0, size: 0 },
      // The first track starts chosen, at rest at the front of the ring; every
      // other cube starts out on the orbit in its slot.
      lift: index === 0 ? 1 : 0,
      lit: index === 0 ? 1 : 0,
      dim: index === 0 ? CHOSEN_SHADE : 1,
    }
  })

  let width = 1
  let height = 1
  /** The chosen cube's index, or null when nothing is chosen and the ring idles. */
  let chosen: number | null = 0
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

  /** Point the camera at the middle of the ring. */
  const aim = () => {
    camera.aspect = width / height
    camera.position.set(0, CAMERA.height, CAMERA.distance)
    camera.near = 0.1
    camera.far = CAMERA.distance + CAMERA.height + 20
    // Look at the middle of the ring, a little above its plane: that aims the
    // orbit across the frame with the far side higher than the near.
    camera.lookAt(0, CHOSEN.lift * 0.6, 0)
    camera.updateProjectionMatrix()
  }

  /** Project a world point into the canvas's CSS pixels, through `camera`. */
  const project = (x: number, y: number, z: number) => {
    const v = new Vector3(x, y, z).project(camera)
    return {
      x: ((v.x + 1) / 2) * width,
      y: ((1 - v.y) / 2) * height,
    }
  }
  /** How many CSS pixels one world unit spans at a point, for a cube's edge. */
  const pixelsPerUnit = (x: number, y: number, z: number) => {
    const a = project(x, y, z)
    const b = project(x + 1, y, z)
    return Math.hypot(b.x - a.x, b.y - a.y)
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
        // turns. It reads from the motion clock, so it stops with the ring.
        const bob = Math.sin(motionClock * 0.55 + index * 1.7) * 0.05
        const target = {
          x: orbit.x,
          y: bob + cube.lift * CHOSEN.lift,
          z: orbit.z + cube.lift * CHOSEN.forward,
          scale: CUBE_EDGE * (1 + cube.lift * (CHOSEN.scale - 1)),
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
         * The ice's slow tumble, each cube out of phase, plus a little more turn
         * as one is chosen. It reads from the motion clock, so it turns with the
         * ring and stops when the ring stops. The *ice* turns, not the group:
         * the icon stays square to the viewer, so it reads the whole time
         * instead of swinging edge-on every few seconds.
         */
        const spin = motionClock * 0.3 + index * 1.3
        cube.ice.rotation.y = spin + cube.lift * TURN.y
        cube.ice.rotation.x = spin * 0.45 + cube.lift * TURN.x
        cube.ice.rotation.z = Math.sin(motionClock * 0.22 + index * 2) * 0.04

        cube.uniforms.uLit.value = cube.lit
        cube.uniforms.uDim.value = cube.dim
        // The icon is behind ice that darkens when it is not chosen; its own
        // tint follows, so it does not stay bright inside a dimmed cube.
        const inclusionMaterial = cube.inclusion.material as MeshStandardMaterial
        const shade = 1 - DIM_DEPTH * cube.dim
        inclusionMaterial.color.copy(inclusionTint).multiplyScalar(shade)
        inclusionMaterial.emissive.copy(inclusionTint).multiplyScalar(shade)

        // Where that puts it on the canvas, for the button that sits on it.
        // The geometry spans ±1, so a scale of `at.scale` draws an edge of
        // 2 * at.scale world units.
        const centre = project(at.x, at.y, at.z)
        cube.placement = {
          x: centre.x,
          y: centre.y,
          size: at.scale * 2 * pixelsPerUnit(at.x, at.y, at.z),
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
