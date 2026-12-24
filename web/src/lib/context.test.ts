import { describe, expect, it } from 'vitest'
import { MARK_END, MARK_START } from './api/soma'
import { contextParts } from './context'

const show = (line: string, target = 'Plan') =>
  contextParts(line, (ref) => ref.target.replace(/\.md$/, '') === target)
    .map((p) => (p.mark ? `<${p.text}>` : p.text))
    .join('')

describe('contextParts', () => {
  it('shows synapses by their label and marks the chosen ones', () => {
    expect(show('Start with [[Plan]] and the [[Runbook deploy]].')).toBe('Start with <Plan> and the Runbook deploy.')
    expect(show('See [[Plan#Phases|the phases]] or [the plan](Plan.md)')).toBe('See <the phases> or <the plan>')
  })
  it('leaves out what starts the line and how words look', () => {
    expect(show('- [ ] **Ask** about [[Plan]] 📅 2026-12-30')).toBe('Ask about <Plan> 📅 2026-12-30')
    expect(show('> 1. `make` the [[Plan]]')).toBe('make the <Plan>')
    expect(show('## [[Plan]]')).toBe('<Plan>')
  })
  it('reads a row of a table cell by cell', () => {
    expect(show('| [[Plan]] | nightly | 30 days |')).toBe('<Plan>, nightly, 30 days')
    expect(show('| data |  | [the plan](Plan.md) |')).toBe('data, <the plan>')
  })
  it('keeps the matches of a snippet', () => {
    expect(show(`* the ${MARK_START}plan${MARK_END} of [[Anna Berg]]`)).toBe('the <plan> of Anna Berg')
  })
  it('keeps text that only looks like Markdown', () => {
    expect(show('2026 was -1 degrees, a * b')).toBe('2026 was -1 degrees, a * b')
    expect(contextParts('')).toEqual([])
  })
})
