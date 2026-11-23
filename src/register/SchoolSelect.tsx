import { useEffect, useMemo, useRef, useState } from 'react'
import { findSchools } from './schoolOptions'
import { INPUT } from './styles'

// WAI-ARIA editable combobox: focus and keyboard handling stay on the input;
// its popup uses listbox/option roles, not a second native select control.
/* oxlint-disable jsx-a11y/prefer-tag-over-role, jsx-a11y/no-noninteractive-element-to-interactive-role, jsx-a11y/click-events-have-key-events */

/** One editable combobox; only an explicitly chosen MLH value is submitted. */
export function SchoolSelect({
  id,
  name,
  required,
  helpId,
}: {
  id: string
  name: string
  required?: boolean
  helpId?: string
}) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const matches = useMemo(() => findSchools(query), [query])
  const visibleMatches = matches.slice(0, 50)
  const resultsId = `${id}-results`
  const listId = `${id}-options`

  useEffect(() => {
    if (open && activeIndex >= 0) {
      listRef.current?.children[activeIndex]?.scrollIntoView({ block: 'nearest' })
    }
  }, [open, activeIndex])

  function choose(school: (typeof matches)[number]) {
    setQuery(school.label)
    setSelected(school.value)
    setOpen(false)
    setActiveIndex(-1)
    inputRef.current?.setCustomValidity('')
  }

  return (
    <div className="relative min-w-0">
      <input type="hidden" name={name} value={selected} />
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        required={required}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && activeIndex >= 0 ? `${id}-option-${activeIndex}` : undefined}
        aria-describedby={helpId}
        autoComplete="off"
        spellCheck={false}
        placeholder="Type to search schools"
        value={query}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => {
          setOpen(false)
          setActiveIndex(-1)
        }}
        onChange={(event) => {
          setQuery(event.target.value)
          setSelected('')
          setActiveIndex(-1)
          setOpen(true)
          event.target.setCustomValidity(event.target.value ? 'Choose a school from the suggestions.' : '')
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            setOpen(true)
            const last = visibleMatches.length - 1
            setActiveIndex((previous) => {
              if (!open || previous < 0) return event.key === 'ArrowDown' ? Math.min(0, last) : last
              return event.key === 'ArrowDown' ? Math.min(previous + 1, last) : Math.max(previous - 1, 0)
            })
          } else if (event.key === 'Enter' && open) {
            event.preventDefault()
            const school = visibleMatches[activeIndex]
            if (school) choose(school)
          } else if (event.key === 'Escape' && open) {
            event.preventDefault()
            setOpen(false)
            setActiveIndex(-1)
          }
        }}
        className={INPUT}
      />
      {open ? (
        <div className="border-pine bg-cloud absolute top-full z-20 mt-1 w-full overflow-hidden rounded-lg border shadow-lg">
          <ul ref={listRef} id={listId} role="listbox" aria-label="Schools" className="max-h-64 overflow-y-auto overscroll-contain">
            {visibleMatches.map((school, index) => (
              <li
                key={school.value}
                id={`${id}-option-${index}`}
                role="option"
                aria-selected={activeIndex === index}
                // Keep focus on the input while clicking or tapping a result.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(school)}
                className={`text-body cursor-pointer px-4 py-3 break-words hover:bg-frost ${activeIndex === index ? 'bg-pine text-cloud hover:bg-pine' : 'text-pine'}`}
              >
                {school.label}
              </li>
            ))}
          </ul>
          {matches.length === 0 || matches.length > visibleMatches.length ? (
            <p className="text-caption text-pine/90 px-4 py-3">
              {matches.length === 0
                ? 'No schools found. Try a different name or a shorter search.'
                : 'Type more to narrow the results.'}
            </p>
          ) : null}
        </div>
      ) : null}
      <output id={resultsId} className="sr-only">
        {open
          ? matches.length === 0
            ? 'No schools found.'
            : `${matches.length.toLocaleString('en-US')} schools found. Showing ${visibleMatches.length}.`
          : ''}
      </output>
    </div>
  )
}
