import { domAnimation, LazyMotion } from 'motion/react'
import { SiteHeader } from '../components/SiteHeader'
import { SiteFooter } from '../components/SiteFooter'
import { SnowdriftDivider } from '../components/SnowdriftDivider'
import { Eyebrow, Section, SectionHeader } from '../components/Layout'
import { Reveal, RevealGroup, RevealItem } from '../components/Reveal'
import { ExternalLink, LINK_ON_CLOUD } from '../components/ExternalLink'
import {
  ABOUT_PATH,
  GOOGLE_CALENDAR_EMBED_URL,
  GOOGLE_CALENDAR_URL,
  ICAL_URL,
} from '../lib/links'
import { ABOUT_WORKSHOP_PHOTOS, ORGANIZERS_TEAM_PHOTO } from '../lib/images'
import { PhotoCarousel } from './PhotoCarousel'
import { OrganizersSection } from './OrganizersSection'

/**
 * About us, in the order a visitor wants it: a short intro with the group
 * photo, then the people (senior organizers and the team, each portrait frozen
 * in ice), then what the club does: the Monday workshops and the event
 * calendar. This page absorbed the retired Schedule and Organizers pages.
 *
 * The tree sits inside one `<LazyMotion features={domAnimation} strict>`, for
 * the reason written out in `src/App.tsx`: every `<Reveal>` below renders `m.*`
 * components, which carry no features of their own and take them from a
 * provider instead, and `strict` makes a stray `motion.*` throw rather than
 * quietly pulling motion's whole ~50 KB feature set back into the shared chunk.
 * The wrapper is *inside* this component and not around it in `main.tsx`, so
 * the client tree and `renderAbout()` in `src/entry-server.tsx` are the same
 * tree and hydration has nothing to disagree about.
 */

const INLINE_LINK = `${LINK_ON_CLOUD} underline underline-offset-4`

/* Display-sized calendar links on cloud, same treatment as ContactSection. */
const CALENDAR_LINK_CLASSES =
  'font-display text-display-md font-semibold underline underline-offset-8 ' +
  LINK_ON_CLOUD

export function AboutPage() {
  return (
    <LazyMotion features={domAnimation} strict>
      <div className="font-sans text-ink min-h-screen">
        <a
          href="#main"
          className="bg-frost text-ink focus:outline-ink sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-[60] focus:rounded-none focus:px-4 focus:py-2 focus:outline-2"
        >
          Skip to content
        </a>

        <SiteHeader currentHref={ABOUT_PATH} />

        <main id="main" className="pt-16 sm:pt-20">
          <Section id="about" labelledBy="about-page-title">
            <div className="grid items-center gap-10 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-14">
              <Reveal>
                <header>
                  <Eyebrow>About Us</Eyebrow>
                  <h1
                    id="about-page-title"
                    className="font-display text-display-lg text-ink mt-4 font-semibold text-balance"
                  >
                    A few Binghamton students who like building things
                  </h1>
                  <p className="text-lede text-ink mt-5">
                    HackBU runs Binghamton's hackathon once a year, and in
                    between we hold a workshop most Mondays. Anyone can come, whatever
                    their major.
                  </p>
                  <p className="text-lede text-ink mt-5">
                    You don't need to know how to code. Plenty of us showed up
                    as beginners. If you'd like to help organize, say hi to{' '}
                    <a href="#organizers" className={INLINE_LINK}>
                      one of the organizers
                    </a>{' '}
                    or email us.
                  </p>
                </header>
              </Reveal>

              <Reveal delay={0.1}>
                <figure className="ice-portrait mx-auto w-full max-w-lg md:max-w-none">
                  <div
                    className="ice-portrait__window"
                    style={{ aspectRatio: '4 / 3' }}
                  >
                    <picture>
                      <source
                        type="image/avif"
                        srcSet={ORGANIZERS_TEAM_PHOTO.avif}
                      />
                      <source
                        type="image/webp"
                        srcSet={ORGANIZERS_TEAM_PHOTO.webp}
                      />
                      <img
                        src={ORGANIZERS_TEAM_PHOTO.jpg}
                        alt={ORGANIZERS_TEAM_PHOTO.alt}
                        width={ORGANIZERS_TEAM_PHOTO.width}
                        height={ORGANIZERS_TEAM_PHOTO.height}
                        decoding="async"
                        className="h-full w-full object-cover object-center"
                      />
                    </picture>
                  </div>
                </figure>
              </Reveal>
            </div>
          </Section>

          <SnowdriftDivider variant="drift-a" />

          <OrganizersSection />

          <SnowdriftDivider variant="cloud-to-frost" />

          <Section
            id="workshops"
            labelledBy="workshops-title"
          >
            <div className="grid items-center gap-10 md:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-14">
              <Reveal className="order-last md:order-none">
                <PhotoCarousel
                  photos={ABOUT_WORKSHOP_PHOTOS}
                  label="Photos from HackBU workshops"
                  lazy
                />
              </Reveal>

              <Reveal delay={0.1}>
                <SectionHeader
                  eyebrow="Mondays, 7:30 PM"
                  titleId="workshops-title"
                  title="Weekly workshops"
                  lede="Every Monday evening we build something together. One week it's a website, the next it's a mobile app. We've worked with Python, PyTorch, HTML/CSS and SQL."
                />
                <p className="text-lede text-ink mt-5 max-w-2xl">
                  There's no sign-up and no dues, and organizers stay in the
                  room the whole time. Every so often we run a one-off event on
                  another day, sometimes with other CS clubs on campus.
                </p>
              </Reveal>
            </div>

            <Reveal delay={0.1}>
              <div id="calendar" className="mt-16 scroll-mt-24 sm:mt-20">
                <Eyebrow>Calendar</Eyebrow>
                <p className="text-lede text-ink mt-4 max-w-2xl">
                  Workshops and one-off events are all on this calendar. Times
                  and rooms do change now and then, so check it before you
                  head over.
                </p>
                <div className="hud-panel mt-8 overflow-hidden rounded-2xl border">
                  <iframe
                    title="HackBU event calendar"
                    src={GOOGLE_CALENDAR_EMBED_URL}
                    className="block h-[32rem] w-full sm:h-[40rem]"
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                </div>
              </div>
            </Reveal>

            <RevealGroup className="mt-12 grid gap-10 sm:grid-cols-2">
              <RevealItem>
                <Eyebrow>Google Calendar</Eyebrow>
                <ExternalLink
                  href={GOOGLE_CALENDAR_URL}
                  className={`${CALENDAR_LINK_CLASSES} mt-4 inline-block`}
                >
                  Add to Google Calendar
                </ExternalLink>
                <p className="text-caption text-ink mt-4">
                  Subscribe and events show up in your Google account.
                </p>
              </RevealItem>

              <RevealItem>
                <Eyebrow>Other calendar apps</Eyebrow>
                <ExternalLink
                  href={ICAL_URL}
                  className={`${CALENDAR_LINK_CLASSES} mt-4 inline-block`}
                >
                  Add with iCalendar
                </ExternalLink>
                <p className="text-caption text-ink mt-4">
                  Works with Apple Calendar, Outlook, and anything else that
                  takes an .ics link.
                </p>
              </RevealItem>
            </RevealGroup>
          </Section>

        </main>

        <SnowdriftDivider variant="cloud-to-frost" />
        <SiteFooter />
      </div>
    </LazyMotion>
  )
}
