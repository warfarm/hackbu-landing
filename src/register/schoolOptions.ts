// Complete MLH school list; source and refresh notes in google-apps-script/README.md.
import SCHOOLS from './schools.json'

const BINGHAMTON = 'State University of New York at Binghamton'

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

const SCHOOL_OPTIONS = SCHOOLS.map((value) => {
  return {
    value,
    label: value,
    search: normalize(value),
  }
}).sort((a, b) => {
  // Keep the host university easy to find without hiding the high school.
  if (a.value === BINGHAMTON) return -1
  if (b.value === BINGHAMTON) return 1
  return a.label.localeCompare(b.label, 'en')
})

export function findSchools(query: string) {
  const words = normalize(query).trim().split(/\s+/).filter(Boolean)
  return SCHOOL_OPTIONS.filter((school) => words.every((word) => school.search.includes(word)))
}
