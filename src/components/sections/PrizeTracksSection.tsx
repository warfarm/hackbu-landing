import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { Eyebrow, Section, SectionHeader } from '../Layout'
import { Reveal } from '../Reveal'
import { PrizeCubesCanvas } from '../../three/PrizeCubesCanvas'
import type { PrizeCube } from '../../three/prizeCubes'
import type { TrackItem } from '../../three/prizeTokens'

/**
 * "Prize tracks" — last year's five categories, one cube of ice each, floating
 * on a circle with the track's icon frozen inside. Choosing a cube sends it to
 * the middle of the ring, dims the four still on the circle, and shows the
 * track in full in the panel beside the ring.
 *
 * **What the copy is.** The five tracks and their wording come from HackBU
 * 2026 — the event-information post on hackbu.org
 * (hackbu.org/blog/2026/03/04/hackbu-2026-information.html) and the Devpost
 * page (hackbu2026.devpost.com), which is also where the five judging
 * criteria under the wall come from. 2027's tracks are not confirmed, so the
 * lede says these are last year's, and no sponsor is named: the two tracks
 * that were sponsored carry a "Sponsored track" label and nothing more. No
 * prize amounts either — they belong to the year that pays them. Best Harpur
 * had no qualifying winner in 2026 (four winners across five tracks on the
 * Devpost gallery), and says so, as an invitation.
 *
 * **Semantics.** The ring is a tab list and the panel its one tab panel
 * (WAI-ARIA tabs, automatic activation): Tab reaches the chosen cube, the
 * arrow keys, Home and End move between cubes and show each as they land, and
 * Tab again moves into the panel. A pointer just clicks. Nothing is chosen at
 * first, so the ring opens idling with no panel; the first cube is the tab
 * stop, so the list is still reachable by keyboard. Choosing the cube at the
 * front again — or pressing Escape — releases it, and the ring turns on.
 *
 * **Look.** Where WebGL runs, each cube is real 3D ice
 * (src/three/prizeCubes.ts, booted by <PrizeCubesCanvas>): the same chipped
 * block and transmissive material as the registration section's specimen, with
 * a real object frozen inside it — a trophy, a seedling, a pointer, a coin
 * stack, a book, built in src/three/prizeTokens.ts — and the ring turning
 * slowly and forever. The chosen cube leaves its place on the circle for the
 * ring's centre, comes toward the viewer and lights from within; the other four
 * dim and keep turning. The buttons stay on top as the controls, their own look
 * dropped (`.ice-cubes[data-3d]` in src/index.css) once the scene draws. Before
 * that, and without WebGL or under forced colours, the buttons are pure CSS —
 * layered gradients of `cloud`, `frost` and `horizon` for the ice, pale
 * striations, a bevel of inset shadows and chamfered corners — in the `.ice-*`
 * block of src/index.css, with a line drawing of the track's subject on the
 * face standing in for the object inside. Text on them is `ink` and stays above
 * 4.5:1 on the darkest part of the gradient. The chosen button slides to the
 * centre and gets an `ink` ring, and the panel's text rises in; the slide is
 * `left`/`top`, because the scene measures buttons by their layout offsets —
 * which is also why a hover, a transform, never moves a cube. All of it is
 * dropped under reduced motion (in CSS, so the prerendered page already obeys
 * it), where every cube sits still and the ring shows the choice.
 *
 * **The ring, geometrically.** `.ice-courses` is a square (capped at 32rem and
 * centred), and the five buttons are absolutely positioned on it: equal angles
 * from the top, and a cube width small enough that no cube crosses the box's
 * edge. That square is what makes the "circle" a circle at any width, and it is
 * what a cube's angle is read from when it is sent to the centre.
 */

type TrackTag = 'sponsored' | 'unclaimed'

type TrackIconName = 'trophy' | 'sprout' | 'interface' | 'coin' | 'book'

type Track = {
  /** Stable key and id fragment. */
  id: string
  /** Every track is a "Best …"; the block sets "Best" small above this. */
  name: string
  /** One line under the name, in the panel. */
  kicker: string
  /** The full description, in the panel. */
  description: string
  tag?: TrackTag
  /** The glyph on the button, for the CSS (no-WebGL) ice. */
  icon: TrackIconName
  /** What is frozen inside the cube, in the 3D scene. */
  item: TrackItem
}

/**
 * HackBU 2026's five tracks, in the order the event post lists them after
 * Best Overall. Descriptions paraphrase that post's eligibility rules; see the
 * doc comment above for the sources.
 */
const TRACKS: readonly Track[] = [
  {
    id: 'overall',
    name: 'Overall',
    kicker: 'No theme, and every team is eligible',
    icon: 'trophy',
    item: 'trophy',
    description:
      'Awarded to the best-scoring project of the weekend. There’s no theme, so build whatever you like — every team is eligible.',
  },
  {
    id: 'beginner',
    name: 'Beginner',
    kicker: 'Everyone’s first hackathon',
    icon: 'sprout',
    item: 'sprout',
    description:
      'For teams where this is every member’s first hackathon and everyone is an undergraduate. The best-scoring of those teams takes it, so you’re up against people who are new to this too.',
  },
  {
    id: 'user-interface',
    name: 'User Interface',
    kicker: 'Creative interfaces and experiences',
    icon: 'interface',
    item: 'cursor',
    tag: 'sponsored',
    description:
      'For creative, unique and innovative interfaces and experiences. Judges nominate projects for this track, so if the interface is the point of yours, say so in your demo.',
  },
  {
    id: 'personal-finance',
    name: 'Personal Finance',
    kicker: 'Money tools and financial literacy',
    icon: 'coin',
    item: 'coin',
    tag: 'sponsored',
    description:
      'For projects that teach people about money, or are a personal finance tool in their own right — an automatic receipt scanner, anyone? Judges nominate projects for it, so make the money angle clear when you demo.',
  },
  {
    id: 'harpur',
    name: 'Harpur',
    kicker: 'Teams mostly from outside Watson',
    icon: 'book',
    item: 'book',
    tag: 'unclaimed',
    description:
      'For teams made up mostly of students from outside the Watson College of Engineering: if more than half your team is from another college, you’re eligible automatically. No team claimed it last year — yours could be the first.',
  },
]

const TAG_LABEL: Record<TrackTag, string> = {
  sponsored: 'Sponsored track',
  unclaimed: 'Still unclaimed',
}

/** HackBU 2026's judging criteria, as the Devpost page lists them. */
const CRITERIA = [
  'Originality',
  'Design & execution',
  'Utility & impact',
  'Clarity & understanding',
  'Technical complexity',
] as const

export function PrizeTracksSection() {
  const baseId = useId()
  /**
   * The chosen track's index, or null when nothing is chosen. Null is where it
   * starts, and the ring's resting state: it turns on its own and no panel is
   * open until a cube is picked.
   */
  const [chosen, setChosen] = useState<number | null>(null)
  /** True while the 3D cubes are drawing (never in the prerender). */
  const [cubes3d, setCubes3d] = useState(false)
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])
  const rowRef = useRef<HTMLDivElement>(null)
  const panelId = `${baseId}-panel`
  const tabId = (index: number) => `${baseId}-tab-${index}`

  /** Choose a track, or release the ring if the chosen cube is clicked again. */
  function select(index: number) {
    setChosen((current) => (current === index ? null : index))
    tabRefs.current[index]?.focus()
  }

  function choose(index: number) {
    const next = (index + TRACKS.length) % TRACKS.length
    setChosen(next)
    tabRefs.current[next]?.focus()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        choose(index + 1)
        break
      case 'ArrowLeft':
      case 'ArrowUp':
        choose(index - 1)
        break
      case 'Home':
        choose(0)
        break
      case 'End':
        choose(TRACKS.length - 1)
        break
      case 'Escape':
        // Releases the ring, the same as clicking the chosen cube again.
        setChosen(null)
        break
      default:
        return
    }
    event.preventDefault()
  }

  const track = chosen === null ? null : TRACKS[chosen]

  return (
    <Section id="prizes" labelledBy="prizes-title">
      <Reveal>
        <SectionHeader
          eyebrow="Prize tracks"
          titleId="prizes-title"
          title="Five ways to win."
          lede="These were the five tracks at HackBU 2026; 2027’s will be confirmed closer to the weekend. You don’t sign up for a track — judges do the nominating, and each project can win in one."
        />
      </Reveal>

      <Reveal delay={0.05} className="mt-8 sm:mt-10">
        <div className="ice-cubes" data-3d={cubes3d ? '' : undefined}>
          <PrizeCubesCanvas
            cubes={CUBES}
            chosen={chosen}
            rowRef={rowRef}
            onReady={setCubes3d}
          />
          <div
            ref={rowRef}
            role="tablist"
            aria-label="Prize tracks"
            aria-orientation="horizontal"
            className="ice-courses"
          >
            {TRACKS.map((item, index) => {
              const selected = index === chosen
              return (
                <button
                  key={item.id}
                  ref={(element) => {
                    tabRefs.current[index] = element
                  }}
                  id={tabId(index)}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={track ? panelId : undefined}
                  tabIndex={selected || (chosen === null && index === 0) ? 0 : -1}
                  data-chosen={selected ? '' : undefined}
                  onClick={() => select(index)}
                  onKeyDown={(event) => handleKeyDown(event, index)}
                  className="ice-brick text-ink cursor-pointer text-left"
                >
                  <span className="flex items-start justify-between gap-3">
                    <TrackIcon name={item.icon} />
                    <span aria-hidden="true" className="text-[0.6875rem] font-medium tracking-[0.12em]">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                  </span>
                  <span className="mt-auto block pt-4">
                    <span className="block text-[0.6875rem] font-medium tracking-[0.12em] uppercase">
                      Best
                    </span>
                    <span className="font-display block text-lg leading-tight font-semibold sm:text-xl">
                      {item.name}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/*
         * The chosen track, under the ring: the cube at the front of the ring
         * and this panel are the same answer, so they sit on the same axis.
         * With nothing chosen there is no panel at all — the ring is idling, and
         * a hint says how to open one.
         */}
        {track ? (
          <div
            id={panelId}
            role="tabpanel"
            aria-labelledby={tabId(chosen ?? 0)}
            tabIndex={0}
            className="hud-panel bg-frost focus-visible:outline-ink mx-auto mt-10 max-w-3xl p-6 focus-visible:outline-2 focus-visible:outline-offset-4 sm:p-8"
          >
            {/*
             * Keyed, so each new track rises in. Gated in CSS, not with the
             * hook: the hook cannot answer before hydration, and under reduced
             * motion the panel must not animate in on the first choice either.
             */}
            <div
              key={track.id}
              className="animate-intro-rise motion-reduce:animate-none"
            >
              <p className="hud-label text-eyebrow text-ink font-medium uppercase">
                Track {String((chosen ?? 0) + 1).padStart(2, '0')} / {String(TRACKS.length).padStart(2, '0')}
              </p>
              <h3 className="font-display text-ink mt-4 text-2xl leading-tight font-semibold sm:text-3xl">
                Best {track.name}
              </h3>
              <p className="text-caption text-ink mt-2 font-medium uppercase">
                {track.kicker}
              </p>
              {track.tag ? (
                <p className="border-ink text-ink mt-4 inline-block border px-2 py-0.5 text-[0.6875rem] font-medium tracking-[0.12em] uppercase">
                  {TAG_LABEL[track.tag]}
                </p>
              ) : null}
              <p className="text-body text-ink mt-5">{track.description}</p>
            </div>
          </div>
        ) : (
          <p className="text-caption text-ink mx-auto mt-10 max-w-3xl text-center">
            Choose a cube to see what its track is about. Choose it again to let
            the ring turn.
          </p>
        )}

        <div className="mt-10">
          <Eyebrow>What judges scored in 2026</Eyebrow>
          <ul className="mt-4 flex flex-wrap gap-2">
            {CRITERIA.map((criterion) => (
              <li
                key={criterion}
                className="border-ink/30 text-caption text-ink rounded-none border px-3 py-1"
              >
                {criterion}
              </li>
            ))}
          </ul>
        </div>
      </Reveal>
    </Section>
  )
}

/* -------------------------------------------------------------------------- */
/* Glyphs                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * One small line drawing per track, as SVG path data in a 24-unit box — the
 * button draws them as <path>s, standing in for the object frozen in the ice
 * when there is no WebGL. (The rectangle and the circle are written out as paths
 * so both can share them.) Decorative.
 */
const ICON_SHAPES: Record<TrackIconName, readonly string[]> = {
  trophy: [
    'M7.5 4h9v4.5a4.5 4.5 0 0 1-9 0V4z',
    'M7.5 6H5.25a2.25 2.25 0 0 0 2.6 3.2',
    'M16.5 6h2.25a2.25 2.25 0 0 1-2.6 3.2',
    'M12 13v3.5',
    'M9.5 16.5h5l.75 3.5h-6.5z',
  ],
  sprout: [
    'M12 20v-7',
    'M12 13c0-3.9-2.9-6.5-6.5-6.5 0 3.9 2.9 6.5 6.5 6.5z',
    'M12 15.5c0-3.3 2.3-5.5 5.5-5.5 0 3.3-2.3 5.5-5.5 5.5z',
    'M8 20h8',
  ],
  interface: [
    'M5.5 4.5h13a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z',
    'M3.5 8.5h17',
    'M12.5 11.5l5.5 2.2-2.3.9-.9 2.3z',
    'M9 20.5h6',
  ],
  coin: [
    'M20.25 12a8.25 8.25 0 1 1-16.5 0a8.25 8.25 0 1 1 16.5 0z',
    'M14.6 9.6c-.4-.9-1.4-1.5-2.6-1.5-1.5 0-2.6.8-2.6 1.95 0 2.7 5.3 1.3 5.3 4 0 1.15-1.2 1.95-2.7 1.95-1.25 0-2.3-.6-2.7-1.55',
    'M12 6.6v1.5M12 15.9v1.5',
  ],
  book: [
    'M12 6.8C10.2 5.4 7.5 4.8 4.5 5.2v12.6c3-.4 5.7.2 7.5 1.6 1.8-1.4 4.5-2 7.5-1.6V5.2c-3-.4-5.7.2-7.5 1.6z',
    'M12 6.8v12.6',
  ],
}

/** The 3D scene's cubes: the tracks again, as the scene needs them. */
const CUBES: readonly PrizeCube[] = TRACKS.map((track, index) => ({
  name: track.name,
  number: String(index + 1).padStart(2, '0'),
  item: track.item,
}))

function TrackIcon({ name }: { name: TrackIconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      className="text-ink size-7 shrink-0 sm:size-8"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ICON_SHAPES[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  )
}

