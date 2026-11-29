import { Eyebrow, Section, SectionHeader } from '../components/Layout'
import { Reveal, RevealGroup, RevealItem } from '../components/Reveal'
import { MailLink, LINK_ON_FROST } from '../components/ExternalLink'
import { SnowdriftDivider } from '../components/SnowdriftDivider'
import {
  ORGANIZER_PHOTOS,
  type OrganizerPhoto as OrganizerPhotoData,
} from '../lib/images'

const EMAIL_ON_FROST = `${LINK_ON_FROST} underline underline-offset-4`

const SENIOR_ORGANIZERS: {
  role: string
  name: string
  /** Omit until known — no mailto is rendered without an address. */
  email?: string
  photo: keyof typeof ORGANIZER_PHOTOS
}[] = [
  {
    role: 'President',
    name: 'Matthew Ham',
    email: 'mham1@binghamton.edu',
    photo: 'matthew-ham',
  },
  {
    role: 'Vice President of Communications',
    name: 'Samuel Yu',
    email: 'syu12@binghamton.edu',
    photo: 'samuel-yu',
  },
  {
    role: 'Vice President of Outreach',
    name: 'Carinna Lee',
    email: 'clee91@binghamton.edu',
    photo: 'carinna-lee',
  },
  {
    role: 'Vice President of Software',
    name: 'Daniel Zheng',
    email: 'dzheng19@binghamton.edu',
    photo: 'daniel-zheng',
  },
  {
    role: 'Vice President of Logistics',
    name: 'Gianni Zaccarelli',
    email: 'gzaccarelli@binghamton.edu',
    photo: 'gianni-zaccarelli',
  },
  {
    role: 'Vice President of Event Planning',
    name: 'Joseph Costa',
    email: 'jcosta2@binghamton.edu',
    photo: 'joseph-costa',
  },
]

const ORGANIZERS = [
  { name: 'Tianna Balkam', photo: 'tianna-balkam' },
  { name: 'Zak Sujkovic', photo: 'zak-sujkovic' },
  { name: 'Hewitt Wang', photo: 'hewitt-wang' },
  { name: 'Rijaa Zaidi', photo: 'rijaa-zaidi' },
  { name: 'Raymond Chen', photo: 'raymond-chen' },
  { name: 'Thomas Mandel', photo: 'thomas-mandel' },
  { name: 'Aditya Kumar', photo: 'aditya-kumar' },
  { name: 'Jessica Ha', photo: 'jessica-ha' },
  { name: 'Adam Babayev', photo: 'adam-babayev' },
  { name: 'Zuri Chan', photo: 'zuri-chan' },
] as const

/**
 * The organizer rosters, first thing on the About us page after the intro: the
 * senior organizers, then the rest of the team. Every portrait is frozen into
 * a slab of ice (`.ice-portrait` in src/index.css); the seniors get a larger
 * slab with a name plate frozen to its foot, the team a smaller one.
 *
 * `/about#organizers` lands here; ContactSection and the sponsors page link to
 * it via ORGANIZERS_ANCHOR in src/lib/links.ts.
 */
export function OrganizersSection() {
  return (
    <>
      <Section id="organizers" labelledBy="senior-organizers-title">
        <Reveal>
          <SectionHeader
            eyebrow="Leadership"
            titleId="senior-organizers-title"
            title="Senior organizers"
            lede="These six run the club and the hackathon. Email any of them if you want to help out or just have a question."
          />
        </Reveal>

        <RevealGroup
          as="ul"
          className="mt-12 grid gap-x-6 gap-y-12 sm:grid-cols-2 md:grid-cols-3 2xl:grid-cols-6"
        >
          {SENIOR_ORGANIZERS.map((person) => (
            <RevealItem as="li" key={person.name}>
              <OrganizerPhoto photo={ORGANIZER_PHOTOS[person.photo]} lazy />
              <div className="ice-plate">
                <Eyebrow>{person.role}</Eyebrow>
                <p className="font-display text-display-md text-ink mt-2 font-semibold">
                  {person.name}
                </p>
                {person.email ? (
                  <MailLink
                    email={person.email}
                    className={`${EMAIL_ON_FROST} text-caption mt-2 inline-block break-all`}
                  />
                ) : null}
              </div>
            </RevealItem>
          ))}
        </RevealGroup>
      </Section>

      <SnowdriftDivider variant="frost-to-cloud" />

      <Section
        id="organizer-team"
        labelledBy="organizers-title"
        className="relative overflow-hidden"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_85%_20%,color-mix(in_srgb,var(--color-horizon)_55%,transparent),transparent_55%),radial-gradient(ellipse_at_10%_90%,color-mix(in_srgb,var(--color-frost)_70%,transparent),transparent_50%)]"
        />
        <div className="relative">
          <Reveal>
            <SectionHeader
              eyebrow="The rest of the team"
              titleId="organizers-title"
              title="Organizers"
              lede="They staff the Monday workshops and put in the hours that make the hackathon happen."
            />
          </Reveal>

          <RevealGroup
            as="ul"
            className="mt-12 grid grid-cols-2 gap-x-5 gap-y-10 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5"
          >
            {ORGANIZERS.map((person) => (
              <RevealItem as="li" key={person.name}>
                <OrganizerPhoto
                  photo={ORGANIZER_PHOTOS[person.photo]}
                  size="sm"
                  lazy
                />
                <p className="font-display text-display-md text-ink mt-4 font-semibold">
                  {person.name}
                </p>
              </RevealItem>
            ))}
          </RevealGroup>
        </div>
      </Section>
    </>
  )
}

/**
 * A portrait frozen in ice. When `ready` is false the window shows bare ice
 * and a screen-reader note, with no broken `<img>` request.
 */
function OrganizerPhoto({
  photo,
  lazy = false,
  size = 'md',
}: {
  photo: OrganizerPhotoData
  lazy?: boolean
  size?: 'md' | 'sm'
}) {
  return (
    <figure className="ice-portrait" data-size={size}>
      <div className="ice-portrait__window">
        {photo.ready ? (
          <picture>
            <source type="image/avif" srcSet={photo.avif} />
            <source type="image/webp" srcSet={photo.webp} />
            <img
              src={photo.jpg}
              alt={photo.alt}
              width={photo.width}
              height={photo.height}
              decoding="async"
              loading={lazy ? 'lazy' : undefined}
              className="h-full w-full object-cover"
            />
          </picture>
        ) : (
          <span className="sr-only">Photo coming soon</span>
        )}
      </div>
    </figure>
  )
}
