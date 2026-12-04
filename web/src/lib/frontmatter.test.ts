import { describe, expect, it } from 'vitest'
import { applyChanges, convertValue, editProperties, findFrontMatter, frontMatterLines, readFrontMatter, yamlString, type PropertyEdit } from './frontmatter'

const props = (src: string) => readFrontMatter(src)?.properties
const one = (yaml: string) => props(`---\n${yaml}\n---\nBody`)![0]!

/** The note after an edit (null: the edit was refused). */
function edit(src: string, e: PropertyEdit): string | null {
  const changes = editProperties(src, e)
  return changes === null ? null : applyChanges(src, changes)
}

describe('findFrontMatter', () => {
  it('finds the block between the delimiter lines', () => {
    const src = '---\ntitle: A\n---\nBody'
    expect(findFrontMatter(src)).toEqual({ yamlFrom: 4, yamlTo: 13, to: 17 })
    expect(src.slice(17)).toBe('Body')
  })

  it('accepts "..." as the closing line and trailing white space', () => {
    expect(findFrontMatter('--- \na: 1\n... \nx')?.to).toBe(15)
    expect(findFrontMatter('---\r\na: 1\r\n---\r\nx')).toEqual({ yamlFrom: 5, yamlTo: 11, to: 16 })
  })

  it('ends at the end of the text without a line break', () => {
    expect(findFrontMatter('---\na: 1\n---')).toEqual({ yamlFrom: 4, yamlTo: 9, to: 12 })
    expect(findFrontMatter('---\n---\n')).toEqual({ yamlFrom: 4, yamlTo: 4, to: 8 })
  })

  it('needs both delimiters at the very start', () => {
    expect(findFrontMatter('---\na: 1\n')).toBeNull()
    expect(findFrontMatter('\n---\na: 1\n---\n')).toBeNull()
    expect(findFrontMatter('----\na: 1\n---\n')).toBeNull()
    expect(findFrontMatter('# Title\n---\n')).toBeNull()
    expect(findFrontMatter('---')).toBeNull()
  })

  it('counts its lines', () => {
    expect(frontMatterLines('---\na: 1\n---\nBody')).toBe(3)
    expect(frontMatterLines('---\na: 1\n---')).toBe(3)
    expect(frontMatterLines('Body')).toBe(0)
  })
})

describe('readFrontMatter', () => {
  it('returns null without front matter', () => {
    expect(readFrontMatter('# Note\n')).toBeNull()
  })

  it('reads the types Obsidian shows', () => {
    const src = [
      '---',
      'title: Hello world',
      'count: 42',
      'ratio: -1.5e3',
      'done: true',
      'Archived: FALSE',
      'due: 2026-12-03',
      'meeting: 2026-12-03T14:30',
      'tags:',
      '  - project',
      '  - "two words"',
      'aliases: [Hi, \'there\']',
      'empty:',
      'nothing: null',
      '---',
      '',
    ].join('\n')
    expect(props(src)).toEqual([
      { key: 'title', type: 'text', empty: false, text: 'Hello world', checked: false, items: [] },
      { key: 'count', type: 'number', empty: false, text: '42', checked: false, items: [] },
      { key: 'ratio', type: 'number', empty: false, text: '-1.5e3', checked: false, items: [] },
      { key: 'done', type: 'checkbox', empty: false, text: '', checked: true, items: [] },
      { key: 'Archived', type: 'checkbox', empty: false, text: '', checked: false, items: [] },
      { key: 'due', type: 'date', empty: false, text: '2026-12-03', checked: false, items: [] },
      { key: 'meeting', type: 'datetime', empty: false, text: '2026-12-03T14:30', checked: false, items: [] },
      { key: 'tags', type: 'list', empty: false, text: '', checked: false, items: ['project', 'two words'] },
      { key: 'aliases', type: 'list', empty: false, text: '', checked: false, items: ['Hi', 'there'] },
      { key: 'empty', type: 'text', empty: true, text: '', checked: false, items: [] },
      { key: 'nothing', type: 'text', empty: true, text: '', checked: false, items: [] },
    ])
  })

  it('reads quoted values as text', () => {
    expect(one('a: "42"')).toMatchObject({ type: 'text', text: '42' })
    expect(one("a: 'true'")).toMatchObject({ type: 'text', text: 'true' })
    expect(one('a: "say \\"hi\\"\\n\\u00e9"')).toMatchObject({ type: 'text', text: 'say "hi"\né' })
    expect(one("a: 'it''s'")).toMatchObject({ type: 'text', text: "it's" })
    expect(one('a: "2026-01-02"')).toMatchObject({ type: 'date', text: '2026-01-02' })
  })

  it('keeps text that only looks special as text', () => {
    expect(one('a: yes')).toMatchObject({ type: 'text', text: 'yes' })
    expect(one('a: 0x1F')).toMatchObject({ type: 'text', text: '0x1F' })
    expect(one('a: https://example.com/a#b')).toMatchObject({ type: 'text', text: 'https://example.com/a#b' })
    expect(one('a: C# and F#')).toMatchObject({ type: 'text', text: 'C# and F#' })
    expect(one('a: value # a comment')).toMatchObject({ type: 'text', text: 'value' })
    expect(one('a: "[[Other note]]"')).toMatchObject({ type: 'text', text: '[[Other note]]' })
  })

  it('gives empty tags, aliases and cssclasses the list type', () => {
    expect(one('tags:')).toMatchObject({ type: 'list', empty: true, items: [] })
    expect(one('aliases: ~')).toMatchObject({ type: 'list', empty: true })
    expect(one('cssclasses: []')).toMatchObject({ type: 'list', empty: false, items: [] })
  })

  it('reads tags written as one value', () => {
    expect(one('tags: a, b')).toMatchObject({ type: 'list', items: ['a', 'b'] })
    expect(one('tags: a b')).toMatchObject({ type: 'list', items: ['a', 'b'] })
    expect(one('aliases: Smith, John')).toMatchObject({ type: 'list', items: ['Smith, John'] })
  })

  it('reads lists in every indentation, with comments between items', () => {
    expect(one('tags:\n- a\n- b')).toMatchObject({ type: 'list', items: ['a', 'b'] })
    expect(one('tags:\n    - a # first\n    # between\n    - b')).toMatchObject({ type: 'list', items: ['a', 'b'] })
  })

  it('shows more than a form can hold as YAML', () => {
    expect(one('author:\n  name: Ada\n  born: 1815')).toMatchObject({ type: 'yaml', text: '\n  name: Ada\n  born: 1815' })
    expect(one('text: |\n  line one\n  # not a comment\n')).toMatchObject({ type: 'yaml', text: '|\n  line one\n  # not a comment' })
    expect(one('a: one\n  two')).toMatchObject({ type: 'yaml', text: 'one\n  two' })
    expect(one('a: {x: 1}')).toMatchObject({ type: 'yaml', text: '{x: 1}' })
    expect(one('a: [[Note]]')).toMatchObject({ type: 'yaml', text: '[[Note]]' })
    expect(one("a: [it's, x]")).toMatchObject({ type: 'list', items: ["it's", 'x'] })
    expect(one('a:\n  - x: 1')).toMatchObject({ type: 'yaml' })
    expect(one('a:\n  - - x')).toMatchObject({ type: 'yaml' })
    expect(one('a:\n  -\n  - b')).toMatchObject({ type: 'yaml' })
  })

  it('keeps the properties after a property shown as YAML', () => {
    const p = props('---\nauthor:\n  name: Ada\ntitle: X\n---\n')!
    expect(p.map((x) => [x.key, x.type])).toEqual([
      ['author', 'yaml'],
      ['title', 'text'],
    ])
  })

  it('reads quoted keys', () => {
    expect(one('"my: key": 1')).toMatchObject({ key: 'my: key', type: 'number' })
    expect(one("'it''s' : x")).toMatchObject({ key: "it's", text: 'x' })
  })

  it('does not read front matter it cannot handle safely', () => {
    const unsafe = [
      'a: &anchor 1\nb: *anchor',
      'a: !!str 1',
      'a: 1\na: 2',
      'a: "two\n  lines"',
      'a: [one,\n  two]',
      '\ta: 1',
      'a:\n\t- x',
      '  a: 1',
      '- a',
      'a: 1\n- b',
      'a: "x" y',
      'a: "\\q"',
      'just text',
      'a: b: c',
      'a: [b, , c]',
      '<<: {x: 1}',
      '%YAML 1.2',
      'a: @x',
      'a: "x"\n  more',
    ]
    for (const yaml of unsafe) expect(props(`---\n${yaml}\n---\n`), yaml).toBeNull()
  })

  it('reads empty front matter and comments', () => {
    expect(props('---\n---\n')).toEqual([])
    expect(props('---\n# just a comment\n\n---\n')).toEqual([])
  })
})

describe('editProperties', () => {
  const note = [
    '---',
    '# Written by hand',
    'title: "Old title" # keep me',
    'count: 3',
    'done: false',
    'tags:',
    '  - one',
    '  # a comment',
    '  - two',
    'aliases: [First, "Second"]',
    'empty:',
    '---',
    'Body',
  ].join('\n')

  it('changes only the value and keeps quoting and comments', () => {
    expect(edit(note, { kind: 'set', key: 'title', type: 'text', value: 'New "title"' })).toBe(
      note.replace('"Old title"', '"New \\"title\\""'),
    )
    expect(edit(note, { kind: 'set', key: 'count', type: 'number', value: '4.5' })).toBe(note.replace('count: 3', 'count: 4.5'))
    expect(edit(note, { kind: 'set', key: 'done', type: 'checkbox', value: true })).toBe(note.replace('done: false', 'done: true'))
  })

  it('quotes plain text only when YAML would read it differently', () => {
    const src = '---\na: plain\n---\n'
    expect(edit(src, { kind: 'set', key: 'a', type: 'text', value: 'still plain' })).toBe('---\na: still plain\n---\n')
    expect(edit(src, { kind: 'set', key: 'a', type: 'text', value: '42' })).toBe('---\na: "42"\n---\n')
    expect(edit(src, { kind: 'set', key: 'a', type: 'text', value: 'yes' })).toBe('---\na: "yes"\n---\n')
    expect(edit(src, { kind: 'set', key: 'a', type: 'text', value: 'a: b' })).toBe('---\na: "a: b"\n---\n')
    expect(edit(src, { kind: 'set', key: 'a', type: 'text', value: '#tag' })).toBe('---\na: "#tag"\n---\n')
    expect(edit(src, { kind: 'set', key: 'a', type: 'text', value: 'two\nlines' })).toBe('---\na: "two\\nlines"\n---\n')
    expect(edit("---\na: 'x'\n---\n", { kind: 'set', key: 'a', type: 'text', value: "it's" })).toBe("---\na: 'it''s'\n---\n")
  })

  it('fills and clears empty values', () => {
    expect(edit(note, { kind: 'set', key: 'empty', type: 'text', value: 'now' })).toBe(note.replace('empty:', 'empty: now'))
    expect(edit('---\na: # why\n---\n', { kind: 'set', key: 'a', type: 'date', value: '2026-12-03' })).toBe(
      '---\na: 2026-12-03 # why\n---\n',
    )
    expect(edit(note, { kind: 'set', key: 'count', type: 'number', value: '' })).toBe(note.replace('count: 3', 'count:'))
    expect(edit('---\na: x # why\n---\n', { kind: 'set', key: 'a', type: 'text', value: '' })).toBe('---\na: # why\n---\n')
    expect(edit('---\na: "x"\n---\n', { kind: 'set', key: 'a', type: 'text', value: '' })).toBe('---\na: ""\n---\n')
    expect(edit(note, { kind: 'set', key: 'empty', type: 'text', value: '' })).toEqual(note)
  })

  it('refuses values that do not fit their type', () => {
    expect(edit(note, { kind: 'set', key: 'count', type: 'number', value: 'many' })).toBeNull()
    expect(edit(note, { kind: 'set', key: 'empty', type: 'date', value: '3.12.2026' })).toBeNull()
  })

  it('adds and removes list items line by line', () => {
    expect(edit(note, { kind: 'set', key: 'tags', type: 'list', value: ['one', 'two', 'three'] })).toBe(
      note.replace('  - two\n', '  - two\n  - three\n'),
    )
    expect(edit(note, { kind: 'set', key: 'tags', type: 'list', value: ['two'] })).toBe(note.replace('  - one\n', ''))
    expect(edit(note, { kind: 'set', key: 'tags', type: 'list', value: ['zero', 'one', 'two'] })).toBe(
      note.replace('  - one\n', '  - zero\n  - one\n'),
    )
    expect(edit(note, { kind: 'set', key: 'tags', type: 'list', value: ['one', 'a: b'] })).toBe(
      note.replace('  - two\n', '').replace('  # a comment\n', '  # a comment\n  - "a: b"\n'),
    )
  })

  it('writes an emptied list as [] and fills it one item per line', () => {
    const emptied = edit(note, { kind: 'set', key: 'tags', type: 'list', value: [] })!
    expect(emptied).toBe(note.replace('tags:\n  - one\n  # a comment\n  - two', 'tags: []'))
    expect(edit(emptied, { kind: 'set', key: 'tags', type: 'list', value: ['new'] })).toBe(note.replace('tags:\n  - one\n  # a comment\n  - two', 'tags:\n  - new'))
    expect(edit('---\ntags:\n---\n', { kind: 'set', key: 'tags', type: 'list', value: ['a', 'b'] })).toBe('---\ntags:\n  - a\n  - b\n---\n')
  })

  it('rewrites a one-line list keeping the text of kept items', () => {
    expect(edit(note, { kind: 'set', key: 'aliases', type: 'list', value: ['First', 'Second', 'Third, too'] })).toBe(
      note.replace('[First, "Second"]', '[First, "Second", "Third, too"]'),
    )
    expect(edit('---\na: [ x, y ]\n---\n', { kind: 'set', key: 'a', type: 'list', value: ['y'] })).toBe('---\na: [ y ]\n---\n')
  })

  it('turns tags written as one value into a list', () => {
    expect(edit('---\ntags: a, b\n---\n', { kind: 'set', key: 'tags', type: 'list', value: ['a', 'b', 'c'] })).toBe(
      '---\ntags:\n  - a\n  - b\n  - c\n---\n',
    )
  })

  it('uses the item indentation of the note for new lists', () => {
    const src = '---\nx:\n- a\ny: 1\n---\n'
    expect(edit(src, { kind: 'set', key: 'y', type: 'list', value: ['1', '2'] })).toBe('---\nx:\n- a\ny:\n- "1"\n- "2"\n---\n')
  })

  it('changes the type of a property', () => {
    expect(edit(note, { kind: 'set', key: 'title', type: 'list', value: ['Old title'] })).toBe(
      note.replace('title: "Old title" # keep me', 'title:\n  - Old title'),
    )
    expect(edit(note, { kind: 'set', key: 'tags', type: 'text', value: 'one, two' })).toBe(
      note.replace('tags:\n  - one\n  # a comment\n  - two', 'tags: one, two'),
    )
    expect(edit('---\na:\n  b: 1\n---\n', { kind: 'set', key: 'a', type: 'checkbox', value: true })).toBe('---\na: true\n---\n')
  })

  it('renames keys and keeps their values', () => {
    expect(edit(note, { kind: 'rename', key: 'title', to: 'heading' })).toBe(note.replace('title:', 'heading:'))
    expect(edit(note, { kind: 'rename', key: 'count', to: 'my: count' })).toBe(note.replace('count:', '"my: count":'))
    expect(edit(note, { kind: 'rename', key: 'count', to: 'done' })).toBeNull()
    expect(edit(note, { kind: 'rename', key: 'count', to: ' ' })).toBeNull()
    expect(edit(note, { kind: 'rename', key: 'missing', to: 'x' })).toBeNull()
  })

  it('removes a property with all its lines', () => {
    expect(edit(note, { kind: 'remove', key: 'tags' })).toBe(note.replace('tags:\n  - one\n  # a comment\n  - two\n', ''))
    expect(edit(note, { kind: 'remove', key: 'title' })).toBe(note.replace('title: "Old title" # keep me\n', ''))
  })

  it('removes the front matter with its last property, unless comments stay', () => {
    expect(edit('---\na: 1\n---\nBody', { kind: 'remove', key: 'a' })).toBe('Body')
    expect(edit('---\n# note\na: 1\n---\nBody', { kind: 'remove', key: 'a' })).toBe('---\n# note\n---\nBody')
  })

  it('adds properties at the end, and front matter where there is none', () => {
    expect(edit(note, { kind: 'add', key: 'status', type: 'text' })).toBe(note.replace('empty:\n', 'empty:\nstatus:\n'))
    expect(edit(note, { kind: 'add', key: 'flag', type: 'checkbox' })).toBe(note.replace('empty:\n', 'empty:\nflag: false\n'))
    expect(edit(note, { kind: 'add', key: 'list', type: 'list' })).toBe(note.replace('empty:\n', 'empty:\nlist: []\n'))
    expect(edit(note, { kind: 'add', key: 'title', type: 'text' })).toBeNull()
    expect(edit('Body', { kind: 'add', key: 'tags', type: 'list', value: ['x'] })).toBe('---\ntags:\n  - x\n---\nBody')
    expect(edit('', { kind: 'add', key: 'count', type: 'number', value: '1' })).toBe('---\ncount: 1\n---\n')
    // YAML 1.1 reads a key n as false.
    expect(edit('', { kind: 'add', key: 'n', type: 'text', value: 'x' })).toBe('---\n"n": x\n---\n')
  })

  it('changes nothing in front matter it cannot read safely', () => {
    const src = '---\na: &x 1\n---\n'
    expect(editProperties(src, { kind: 'set', key: 'a', type: 'text', value: 'y' })).toBeNull()
    expect(editProperties(src, { kind: 'add', key: 'b', type: 'text' })).toBeNull()
    expect(editProperties(src, { kind: 'remove', key: 'a' })).toBeNull()
  })

  it('reads back what it wrote', () => {
    const values = ['plain', '42', 'true', 'null', '~', '- x', 'a: b', 'a #b', "it's", 'say "hi"', '\ttab', ' lead', 'é ✓', '[x]', '{x}', '2026-01-01', '']
    for (const v of values) {
      const out = edit('---\na: x\n---\n', { kind: 'set', key: 'a', type: 'text', value: v })!
      const p = props(out)![0]!
      expect(p.empty ? '' : p.type === 'date' ? p.text : p.text, v).toBe(v === '' ? '' : v)
      const list = edit('---\na: [x]\n---\n', { kind: 'set', key: 'a', type: 'list', value: ['x', v || 'y'] })!
      expect(props(list)![0]!.items, v).toEqual(['x', v || 'y'])
    }
  })
})

describe('yamlString', () => {
  it('quotes in flow lists what would end an item', () => {
    expect(yamlString('a, b', 'plain', true)).toBe('"a, b"')
    expect(yamlString('a, b')).toBe('a, b')
    expect(yamlString('[x]')).toBe('"[x]"')
    expect(yamlString('x]', 'plain', true)).toBe('"x]"')
  })

  it('escapes control characters', () => {
    expect(yamlString('a\u0001b')).toBe('"a\\u0001b"')
  })
})

describe('convertValue', () => {
  it('carries a value over to another type where it fits', () => {
    expect(convertValue(one('a: hello'), 'list')).toEqual(['hello'])
    expect(convertValue(one('a: [x, y]'), 'text')).toBe('x, y')
    expect(convertValue(one('a: 12'), 'text')).toBe('12')
    expect(convertValue(one('a: " 12 "'), 'number')).toBe('12')
    expect(convertValue(one('a: twelve'), 'number')).toBe('')
    expect(convertValue(one('a: yes'), 'checkbox')).toBe(true)
    expect(convertValue(one('a: true'), 'text')).toBe('true')
    expect(convertValue(one('a: 2026-12-03'), 'datetime')).toBe('2026-12-03T00:00')
    expect(convertValue(one('a: 2026-12-03T09:15'), 'date')).toBe('2026-12-03')
    expect(convertValue(one('a:'), 'list')).toEqual([])
    expect(convertValue(one('a:\n  b: 1'), 'text')).toBe('')
  })
})
