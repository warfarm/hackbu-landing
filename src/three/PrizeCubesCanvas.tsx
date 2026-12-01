import { useEffect, useRef, useState, type RefObject } from 'react'
import { usePrefersReducedMotion } from '../lib/motion'
import { readPalette } from './palette'
import type { PrizeCube, PrizeCubesHandle } from './prizeCubes'

/**
 * The prize tracks' ring of ice cubes (src/three/prizeCubes.ts), and the
 * buttons that sit on them.
 *
 * **The buttons follow the cubes, not the other way round.** The ring turns
 * forever and the chosen cube moves to the middle, so the cubes' places on
 * screen are known only to the scene — it is the thing that projects them. Each
 * frame the scene reports where every cube was, and this file writes that onto
 * the buttons as a transform. The buttons stay exactly the controls (the click
 * target, the focus ring, the text a screen reader reads) while the ice is what
 * decides where they are.
 *
 * That is why the button is moved with `translate` + `scale` on a wrapper and
 * not by `left`/`top`: a transform each frame is compositor work and does not
 * reflow the section, which a moving `left` would, sixty times a second.
 *
 * `onReady` reports whether the 3D ring is drawing, so the section can drop the
 * buttons' own CSS ice (which is what anyone without WebGL, or before the scene
 * boots, sees instead). In that state the buttons place themselves, in the same
 * ring, by CSS (`src/index.css`); a lost context reports false and it returns.
 */
export function PrizeCubesCanvas({
  cubes,
  chosen,
  rowRef,
  onReady,
}: {
  cubes: readonly PrizeCube[]
  /** The chosen cube's index, or null when the ring is idling. */
  chosen: number | null
  /** The tab list; its `[role="tab"]` children are the buttons on the cubes. */
  rowRef: RefObject<HTMLElement | null>
  onReady: (ready: boolean) => void
}) {
  const reducedMotion = usePrefersReducedMotion()
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [ready, setReady] = useState(false)
  // The latest choice, for the scene to pick up when it boots; a booted scene
  // takes changes through `chooseRef`.
  const chosenRef = useRef(chosen)
  const chooseRef = useRef<((index: number | null) => void) | null>(null)
  /**
   * The scene's own view of the ring turns on its own clock, so a change of
   * selection does not need to re-measure anything: the chosen cube glides to
   * the middle and every button follows its cube next frame. This only wakes
   * the loop when it has parked.
   */
  const wakeRef = useRef<(() => void) | null>(null)
  useEffect(() => {
    chosenRef.current = chosen
    chooseRef.current?.(chosen)
    wakeRef.current?.()
  }, [chosen])

  useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    const row = rowRef.current
    if (!wrap || !canvas || !row) return
    const palette = readPalette(wrap)
    if (!palette) return

    let handle: PrizeCubesHandle | null = null
    let disposed = false
    let booted = false
    let visible = false
    let raf = 0
    let hovered: number | null = null
    let swap = 0
    const started = performance.now()
    /** The last placement written to each button, so a still frame writes nothing. */
    const written = cubes.map(() => ({ x: NaN, y: NaN, width: NaN, height: NaN }))
    const tabs = () => [...row.querySelectorAll<HTMLElement>('[role="tab"]')]

    /**
     * Put each button on its block. Called after every draw, because the ring
     * never stops; skips a button whose block has not moved.
     *
     * The block is taller than it is wide — the ice's own proportions, the same
     * as the registration section's specimen — so the button is scaled on both
     * axes: each span over the button's own CSS box. Only the 3D state scales
     * this way, and only the 3D state has a button whose text is transparent
     * (`.ice-cubes[data-3d] .ice-brick` in src/index.css), so the stretch is
     * invisible; the CSS fallback keeps its square buttons and its readable
     * text, and the ring it draws is its own layout.
     */
    const placeButtons = () => {
      if (!handle) return
      const placements = handle.positions()
      tabs().forEach((tab, index) => {
        const placement = placements[index]
        const last = written[index]
        if (!placement || !last) return
        if (
          Math.abs(placement.x - last.x) < 0.25 &&
          Math.abs(placement.y - last.y) < 0.25 &&
          Math.abs(placement.width - last.width) < 0.25 &&
          Math.abs(placement.height - last.height) < 0.25
        ) {
          return
        }
        last.x = placement.x
        last.y = placement.y
        last.width = placement.width
        last.height = placement.height
        /*
         * Each axis over its own box, not one over a square: a button's height
         * is set by its content, so `offsetWidth` and `offsetHeight` are not
         * equal, and dividing both by the width would leave the block's
         * proportions wrong by exactly that difference.
         */
        const baseX = tab.offsetWidth || placement.width
        const baseY = tab.offsetHeight || placement.height
        tab.style.transform =
          `translate3d(${placement.x.toFixed(2)}px, ${placement.y.toFixed(2)}px, 0) ` +
          `translate(-50%, -50%) scale(${(placement.width / baseX).toFixed(4)}, ${(
            placement.height / baseY
          ).toFixed(4)})`
      })
    }

    const draw = () => {
      if (!handle) return false
      const animating = handle.render((performance.now() - started) / 1000)
      placeButtons()
      return animating
    }
    const frame = () => {
      raf = 0
      if (draw() && visible && !document.hidden) raf = requestAnimationFrame(frame)
    }
    /** Run frames until the scene settles (or for good, when it animates). */
    const wake = () => {
      if (!handle) return
      if (reducedMotion) {
        // No loop: settle in one step, then place once.
        draw()
        return
      }
      if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame)
    }
    const pause = () => {
      cancelAnimationFrame(raf)
      raf = 0
    }

    const boot = async () => {
      if (booted) return
      booted = true
      const context = canvas.getContext('webgl2', {
        alpha: true,
        antialias: true,
        powerPreference: 'default',
        // A software renderer would drag the page with it: keep the CSS ice.
        failIfMajorPerformanceCaveat: true,
      })
      if (!context) return
      try {
        const { createPrizeCubes } = await import('./prizeCubes')
        if (disposed) return
        const created = createPrizeCubes(canvas, context, palette, cubes, {
          animate: !reducedMotion,
        })
        await created.ready
        if (disposed) {
          created.dispose()
          return
        }
        handle = created
      } catch {
        return
      }
      // Sized before the first draw: the projection needs the box.
      handle.resize(wrap.clientWidth, wrap.clientHeight, window.devicePixelRatio || 1)
      handle.setState(chosenRef.current, hovered)
      chooseRef.current = (index) => {
        handle?.setState(index, hovered)
        wake()
      }
      wakeRef.current = wake
      draw()
      setReady(true)
      // Hand over once the canvas has faded in (500ms), so the CSS ice is never
      // gone before the 3D ice is there.
      swap = window.setTimeout(() => onReady(true), reducedMotion ? 0 : 520)
      wake()
    }

    const onResize = () => {
      const box = wrap.getBoundingClientRect()
      if (box.width < 1 || box.height < 1) return
      handle?.resize(box.width, box.height, window.devicePixelRatio || 1)
      wake()
    }

    const intersection = new IntersectionObserver(
      (entries) => {
        visible = entries.at(-1)?.isIntersecting ?? false
        if (visible) {
          void boot()
          wake()
        } else {
          pause()
        }
      },
      { rootMargin: '300px 0px' },
    )
    intersection.observe(wrap)

    // The box reflows with the window (and the panel beside it): follow.
    const resizeObserver = new ResizeObserver(() => onResize())
    resizeObserver.observe(wrap)

    const onContextLost = () => {
      window.clearTimeout(swap)
      pause()
      handle = null
      setReady(false)
      onReady(false)
      tabs().forEach((tab) => {
        tab.style.transform = ''
      })
    }
    canvas.addEventListener('webglcontextlost', onContextLost)

    const onVisibility = () => {
      if (document.hidden) pause()
      else wake()
    }
    document.addEventListener('visibilitychange', onVisibility)

    // Hover brightens a cube a little; read from the buttons, not the canvas.
    const indexOf = (target: EventTarget | null) => {
      const tab = target instanceof Element ? target.closest('[role="tab"]') : null
      return tab ? tabs().indexOf(tab as HTMLElement) : -1
    }
    const onOver = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      const index = indexOf(event.target)
      hovered = index >= 0 ? index : null
      handle?.setState(chosenRef.current, hovered)
      wake()
    }
    const onLeave = () => {
      hovered = null
      handle?.setState(chosenRef.current, hovered)
      wake()
    }
    row.addEventListener('pointerover', onOver)
    row.addEventListener('pointerleave', onLeave)

    return () => {
      disposed = true
      window.clearTimeout(swap)
      chooseRef.current = null
      wakeRef.current = null
      pause()
      intersection.disconnect()
      resizeObserver.disconnect()
      canvas.removeEventListener('webglcontextlost', onContextLost)
      document.removeEventListener('visibilitychange', onVisibility)
      row.removeEventListener('pointerover', onOver)
      row.removeEventListener('pointerleave', onLeave)
      handle?.dispose()
      handle = null
    }
    // The section passes a module-level `cubes` and a state setter, so neither
    // changes and the scene is built once.
  }, [reducedMotion, rowRef, cubes, onReady])

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      data-prize-cubes-scene
      className="snow-scene ice-canvas pointer-events-none absolute inset-0 z-0"
    >
      <canvas
        ref={canvasRef}
        className={`absolute inset-0 h-full w-full transition-opacity duration-500 motion-reduce:transition-none ${
          ready ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  )
}
