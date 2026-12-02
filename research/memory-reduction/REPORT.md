# Memory reduction: what changed, what it saved, what it cost

Branch `memory-reduction`, 2026-12-01. It starts from `snow` at 34c8a2b and touches only
`src/three/`, plus this report and one README paragraph.

## Result

Landing page, headless Edge with a real GPU (ANGLE on D3D11), 1440×900 window. The 2x screen
is emulated, not real hardware.

| | before | after |
| --- | --- | --- |
| GPU memory, page loaded, 1x | 475 MB | 260–295 MB |
| GPU memory, page loaded, 2x | 776 MB | 390–400 MB |
| GPU memory, page loaded, phone (390×844 @3x) | 176 MB | 128–134 MB |
| GPU memory, scrolled down and back to the top, 1x / 2x | 594 / 1,039 MB | 282–308 / 415 MB |
| All Edge processes, back at the top, 1x / 2x | 1,196 / 1,636 MB | 812–841 / 946–960 MB |
| The scenes' own buffers, hero on screen, 1x / 2x | 297 / 556 MB | 124 / 222 MB |
| The scenes' own buffers, scrolled to the bottom, 1x / 2x | 394 / 784 MB | 61 / 61 MB |
| JavaScript copies of vertex arrays and 2D canvases | about 50 MB | about 2 MB |

Ranges are from repeat runs of the same build. See "How it was measured" for the noise.

**What it cost in looks.** The figures below are still frames scored against the starting
build.

- **1x:** the hero and the ice block are unchanged: the hero to within one 8-bit level
  (SSIM 0.9994), the ice block pixel for pixel.
- **Prize wall:** unchanged (0.99992).
- **Above 1x:** the ice block is the one visible change (0.994–0.996 at 2x). Its
  refraction is now sized to the CSS box, so it is exactly as soft as on a 1x screen: about
  1.2x softer than before at 125% scaling, 1.4x at 150% and 1.6x at 2x. At 1.5x and up its
  edge is also not multisampled.
- **Phones:** the hero is unchanged and the ice block scores 0.9991.

The crops beside this report show before, after and the difference ×6, at the spot where
the frames differ most:

- `compare-ice-block-2x.jpg`: an intermediate version, with refraction at half resolution
  everywhere; the final 2x frame scores slightly closer to the original.
- `compare-ice-edge-2x-zoom3.jpg`: the edge without antialiasing, zoomed 3x.
- `compare-hero-1x.jpg` and `compare-prize-wall-1x.jpg`.

**Verify passes.** `check-build: 54/54 passed` and `smoke: 30/30 passed`.

## How it was measured

- **The scenes' own buffers.** A script injected before the page loads wraps every WebGL
  allocation call (textures, renderbuffers, buffers) and tallies bytes per canvas. The figure
  is exact and repeats to the byte, but it does not see driver overhead.
- **GPU and process memory.** These come from Windows counters for the Edge process tree:
  dedicated GPU memory and private bytes, which is what Task Manager sees. Repeat runs of one
  build differ by up to about 30 MB at page load, and by up to about 120 MB just after a long
  scroll, because the GPU process frees released memory lazily. Readings taken a few seconds
  after returning to the top hold steady to within about 25 MB.
- **Looks.**
  - Still frames are taken with `prefers-reduced-motion`, where each scene draws one
    deterministic frame. Two runs of the same build match pixel for pixel.
  - Frames are scored with PSNR and SSIM against the starting build, and the crop with the
    biggest difference is checked by eye.
  - The hero, the prize wall and the ice block are captured at 1x, 2x and on a phone.
  - The hero and both sections are captured again after a scroll to the bottom and back,
    which checks the parking.
  - Animated frames of the hero, contrast-stretched, were checked for banding.

## What changed

Savings are per scene, from the allocation tally, as 1x / 2x.

| Change | Saves | Looks |
| --- | --- | --- |
| **Park far scenes.** A scene more than a viewport away shrinks every canvas-sized buffer to 4×4 and hides its canvas. It is redrawn at full size when it comes back within a viewport; the 300 px pause margin is unchanged. | Hero 124 → 46 MB and 222 → 46 MB once scrolled away; the sections drop to 5–10 MB | Identical after a round trip |
| **Hero: no multisampling or depth on the composer's output buffer.** `EffectComposer` clones its target, so both buffers were 4x MSAA half float with depth. Only the read buffer, which the scene draws into, needs that. | 64 / 133 MB | Identical |
| **Hero: canvas not multisampled on desktop.** The post-processing antialiases. A desktop GPU that falls behind now drops only the bloom and keeps drawing through the multisampled scene buffer. Phones, which skip post-processing, keep canvas MSAA. | 34 / 78 MB | Identical. The fallback tier is checked: same frame without the bloom. |
| **Hero: no shadow map.** Nothing in the hero casts a shadow: the snow's relief is made in its vertex shader, and the cover had `castShadow = false`. The 2048² map was always empty. | 32 MB (phones 8 MB) | Identical |
| **Hero: packed float scene buffer.** R11F_G11F_B10F instead of RGBA16F, used only where the GPU reports 4x multisampling for that format. Otherwise it stays half float. | 30 / 67 MB | Within 1 level (mean shift −0.5 R/G, −0.9 B). No banding seen. |
| **Hero: 8-bit output buffer.** It only holds display-ready colour. | 5 / 11 MB | Within 1 level |
| **Single-channel masks.** The logo, etching and prize-face masks are R8 instead of RGBA8. The slab's emissive read uses `.r`. | 12.6 MB (hero) + 11.6 MB (prize wall) | Identical |
| **Ice refraction at about one texel per CSS pixel.** Was the drawing buffer's size. Phones keep their old half. | 0 at 1x; about 60 MB per ice block at 2x | 1x identical. Above 1x it is as soft as 1x: 1.2x softer than before at 1.25x, 1.4x at 1.5x, 1.6x at 2x |
| **Ice block: no canvas antialiasing at 1.5x and up.** The prize wall keeps it. | 22 MB per block at 2x | SSIM 0.9992; slight stair-steps on the silhouette when zoomed |
| **Prize wall: shadow map 512², blur radius 2.** Was 1024², radius 4; the radius counts texels. | 6 MB | SSIM 0.99992 |
| **Free the JavaScript copies.** Static canvases are emptied after upload, and the snow and terrain vertex arrays are dropped after upload. | About 48 MB of CPU memory | Identical |

## Tried and not adopted

| Experiment | Saves | Looks | Why not |
| --- | --- | --- | --- |
| Refraction at half resolution everywhere (this branch's first version) | 23 / 70 MB per block | Everything seen through the ice about 1.6–2x blurrier, at 1x too | Replaced by the per-CSS-pixel rule after review: 1x unchanged, most of the 2x saving kept |
| Refraction at a quarter | 9 MB more per block at 2x | Softer again | Small saving |
| Hero render scale capped at 1.25x (was 1.5x) | 74 MB at 2x | SSIM 0.982, visibly softer | Too visible |
| Hero scene buffer at 2x MSAA (was 4x) | 30 / 67 MB before packing; about 20 / 46 MB on top of it | 0.9955, rougher edges | The packed buffer saves as much and looks better |
| Section scenes capped at 1.5x (was 1.75x) | 12 MB per block at 2x | 0.992–0.995 | Small saving, visible softening |
| Prize wall without canvas antialiasing at 1.5x and up | About 29 MB at 2x | Phone 0.989, aliased lettering | Lettering suffers |
| Packed float in both composer buffers | Same as adopted | Uniform darkening of 1–3 levels | Display colour rounds down in packed float; the 8-bit output buffer fixes it |

**About page photos (simulated).** The workshop photos are 1440×1080 and the portraits 1024²,
but they are drawn at about 350×440. I re-encoded the build's copies at half size, which is
roughly what a 1x `srcset` would pick. After scrolling, /about used about 50 MB less GPU
memory and about 75 MB less in total. This is not implemented; see question 8.

## What is left

With the hero on screen at 1x, the scenes hold 124 MB:

- 44 MB: the multisampled scene buffer and its depth
- 36 MB: render targets (the bloom chain, two resolve textures, the brush mask (12.6 MB) and the environment map (4 MB))
- 20 MB: the snow mesh's GPU vertex buffers (a 760×403 grid with 32-bit indices)
- 15 MB: the canvas
- 10 MB: textures

Parked, the hero keeps 46 MB: the mesh, the brush mask, the textures and the environment map.

## Not covered

- **Safari and iPad are untested.** This machine has an RTX 3070. The packed buffer has a
  capability check with a half-float fallback, but no Apple GPU has run it.
- **2x is emulated.** It used `deviceScaleFactor` in a 1440×900 headless window, not a real
  Retina panel.
- **Motion was not scored.** Still frames cannot show shimmer. The ice block's
  unmultisampled edge could flicker faintly as it turns at 1.5x and up.
- **The jump gap is reasoned, not observed.** An instant jump straight onto a parked scene
  (an anchor link, a scrollbar drag, find-in-page) shows what is behind its box for one
  frame. On the prize wall, that frame shows the bare buttons without their ice.
- **Production.** Nothing was deployed.

## Decisions (2026-12-01)

- **Hero shadows:** stay removed.
- **Mac and iPad:** to be tried later. The branch is pushed as it is, without a check on
  Apple hardware.
- **Background frame on jumps:** showing what is behind the box for a frame on an instant
  jump is fine.
- **Measuring harness:** kept as a check. It is `.claude/skills/verify/scripts/memory.mjs`,
  step 5 of the verify skill. It runs the scenarios above, fails a scene over its memory
  budget or a parked scene that does not come back identical, and with `--compare` scores
  the frames against an earlier run.
- **Prize wall:** its ice blocks will probably be replaced. Its savings here are small,
  about 18 MB (the shadow map and the masks). When it changes, update the check's expected
  scenes (`EXPECTED` in `memory.mjs`).
- **About page `srcset`:** the extra image files do not add memory. A browser downloads and
  decodes only the one file `srcset` picks for its screen; the rest sit unused on the server.
  A 1x screen would pick the smaller file and decode about 50 MB less on /about, while a 2x
  screen picks the same files as today. The cost is repository and deploy size. Whether to
  do it is still open.

## Still open

1. **Merge target.** The branch is pushed but not merged. It starts from `snow`'s last
   commit and does not include the uncommitted Lenis, Hero, SiteHeader, `index.css`,
   `vite.config.ts`, `package.json` and README edits sitting in the main checkout. Those
   touch nothing in `src/three/`, but both sides edit `README.md`. Merge into `snow` now, or
   after those edits are committed?
2. **Ice block above 1x.** It now refracts at 1x sharpness on every screen above 1x:
   125% and 150% Windows scaling as well as 2x. From 1.5x up its edge is also not
   multisampled (`compare-ice-edge-2x-zoom3.jpg`). Together that saves about 80 MB per block
   at 2x. Keep both, or restore either one? Refraction would cost about 60 MB per block back,
   the edge about 22 MB. Someone watching a real Retina or 150% screen while the block turns
   would settle the shimmer question.
3. **Any of the rejected trade-offs?** The biggest is the hero at 1.25x on 2x screens:
   −74 MB, visibly softer. Next is 2x MSAA on top of the packed buffer: roughly −20 / −46 MB,
   with rougher edges.
4. **Remaining hero memory.** Smaller cuts are left: 16-bit indices would need a coarser or
   split snow mesh, and a half-float brush mask would save 6 MB. Worth pursuing?
5. **About page `srcset`.** Should `npm run images` generate 1x variants of the about and
   organizer photos, with `srcset` and `sizes` added (see Decisions)?
