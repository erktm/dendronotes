// A note's YAML front matter as properties, the way Obsidian shows them.
//
// Only the part of YAML that properties use is understood: keys at the top
// level with a plain or quoted value, and lists of such values (one item per
// line, or [a, b] on one line). A property that is more than that (a nested
// map, text over several lines) is shown as its YAML and left alone; front
// matter that cannot be read safely (anchors, tags, multi-line quoted text,
// duplicate keys, anything that is not YAML) is not shown as a form at all.
//
// Changes are text edits of exactly the property they are about, so the
// order, quoting and comments of everything else stay as they are. They are
// computed against the current text and applied by the editor in one
// transaction (editing together and undo keep working); the server never
// writes front matter.

export type PropertyType = 'text' | 'number' | 'checkbox' | 'date' | 'datetime' | 'list'

export const PROPERTY_TYPES: readonly PropertyType[] = ['text', 'list', 'number', 'checkbox', 'date', 'datetime']

export interface Property {
  key: string
  /** 'yaml': more than a form can show; only its YAML text is shown. */
  type: PropertyType | 'yaml'
  /** Without a value (null in YAML). */
  empty: boolean
  /** text, number, date, datetime: the value; yaml: the YAML of the value. */
  text: string
  /** checkbox: the value. */
  checked: boolean
  /** list: the values. */
  items: string[]
}

export interface FrontMatterRange {
  /** Where the YAML starts (after the opening line). */
  yamlFrom: number
  /** Where the YAML ends: the start of the closing line. */
  yamlTo: number
  /** Where the body starts: after the closing line and its line break. */
  to: number
}

export interface FrontMatter extends FrontMatterRange {
  /** The YAML between the delimiter lines. */
  yaml: string
  /** null: the YAML cannot be read safely, so it is shown as text. */
  properties: Property[] | null
}

/** A text change: replace from..to of the text the edit was made for. */
export interface TextChange {
  from: number
  to: number
  insert: string
}

export type PropertyEdit =
  | { kind: 'set'; key: string; type: PropertyType; value: string | boolean | readonly string[] }
  | { kind: 'add'; key: string; type: PropertyType; value?: string | boolean | readonly string[] }
  | { kind: 'rename'; key: string; to: string }
  | { kind: 'remove'; key: string }

/** Keys Obsidian treats as lists. */
const LIST_KEYS = new Set(['tags', 'aliases', 'cssclasses'])

const DELIMITER_TRIM = /[ \t\r]+$/

/**
 * Finds the front matter: a first line "---" and a closing line "---" or
 * "..." (trailing white space allowed), the same rule as mdparse.FrontMatter
 * on the server.
 */
export function findFrontMatter(src: string): FrontMatterRange | null {
  const firstEnd = src.indexOf('\n')
  if (firstEnd < 0 || src.slice(0, firstEnd).replace(DELIMITER_TRIM, '') !== '---') return null
  let pos = firstEnd + 1
  for (;;) {
    const nl = src.indexOf('\n', pos)
    const end = nl < 0 ? src.length : nl
    const t = src.slice(pos, end).replace(DELIMITER_TRIM, '')
    if (t === '---' || t === '...') return { yamlFrom: firstEnd + 1, yamlTo: pos, to: nl < 0 ? end : end + 1 }
    if (nl < 0) return null
    pos = nl + 1
  }
}

/** The number of lines the front matter takes (0 without front matter). */
export function frontMatterLines(src: string): number {
  const fm = findFrontMatter(src)
  if (!fm) return 0
  let n = 0
  for (let i = src.indexOf('\n'); i >= 0 && i < fm.to; i = src.indexOf('\n', i + 1)) n++
  // The closing line ends the text without a line break.
  return fm.to === src.length && !src.endsWith('\n') ? n + 1 : n
}

// --- Reading ----------------------------------------------------------------

type Style = 'plain' | 'single' | 'double'

interface Scalar {
  text: string
  style: Style
  from: number
  to: number
}

interface Item {
  scalar: Scalar
  /** Block list: the item's line including its line break. */
  lineFrom: number
  lineTo: number
}

interface Entry {
  key: string
  keyFrom: number
  keyTo: number
  /** The start of the key line. */
  lineFrom: number
  /** After the line break of the entry's last line. */
  end: number
  /** The end of the entry's last line (before its line break). */
  contentEnd: number
  /** Right after the colon. */
  colon: number
  /** The end of the key line (before its line break). */
  lineEnd: number
  /** The value on the key line, without a comment after it. */
  valueFrom: number
  valueTo: number
  /** Where a comment after the value starts (-1: none). */
  comment: number
  kind: 'empty' | 'scalar' | 'block' | 'flow' | 'yaml'
  scalar?: Scalar
  items?: Item[]
  /** Block list: the text before each item's value ("  - "). */
  prefix?: string
}

interface Parsed {
  range: FrontMatterRange
  entries: Entry[] | null
  /** Text other than entries (comments) in the YAML. */
  comments: boolean
}

class Unsafe extends Error {}

const unsafe = (): never => {
  throw new Unsafe()
}

interface Line {
  from: number
  /** The end of the text (before "\r\n" or "\n"). */
  end: number
  /** The start of the next line. */
  next: number
  text: string
  indent: number
  blank: boolean
  comment: boolean
}

function splitLines(src: string, from: number, to: number): Line[] {
  const lines: Line[] = []
  let pos = from
  while (pos < to) {
    const nl = src.indexOf('\n', pos)
    const next = nl < 0 || nl >= to ? to : nl + 1
    let end = nl < 0 || nl >= to ? to : nl
    if (end > pos && src.charCodeAt(end - 1) === 13) end--
    const text = src.slice(pos, end)
    const indent = /^ */.exec(text)![0].length
    const rest = text.slice(indent)
    const blank = rest.trim() === ''
    // Tabs are not allowed as indentation in YAML.
    if (!blank && rest.startsWith('\t')) unsafe()
    lines.push({ from: pos, end, next, text, indent, blank, comment: !blank && rest.startsWith('#') })
    pos = next
  }
  return lines
}

const ESCAPES: Record<string, string> = {
  '0': '\0',
  a: '\x07',
  b: '\b',
  t: '\t',
  '\t': '\t',
  n: '\n',
  v: '\v',
  f: '\f',
  r: '\r',
  e: '\x1b',
  ' ': ' ',
  '"': '"',
  '/': '/',
  '\\': '\\',
  N: '\x85',
  _: '\xa0',
  L: '\u2028',
  P: '\u2029',
}
const HEX_LENGTH: Record<string, number> = { x: 2, u: 4, U: 8 }

function decodeDouble(inner: string): string {
  let out = ''
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i]!
    if (c !== '\\') {
      out += c
      continue
    }
    const e = inner[++i] ?? ''
    if (e in ESCAPES) {
      out += ESCAPES[e]
    } else if (e in HEX_LENGTH) {
      const hex = inner.slice(i + 1, i + 1 + HEX_LENGTH[e]!)
      if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length !== HEX_LENGTH[e]) unsafe()
      const code = parseInt(hex, 16)
      if (code > 0x10ffff) unsafe()
      out += String.fromCodePoint(code)
      i += hex.length
    } else {
      unsafe()
    }
  }
  return out
}

/** The end of a quoted scalar starting at text[p] (after its closing quote), or -1. */
function quotedEnd(text: string, p: number): number {
  const q = text[p]
  for (let i = p + 1; i < text.length; i++) {
    if (q === '"' && text[i] === '\\') i++
    else if (text[i] === q) {
      if (q === "'" && text[i + 1] === "'") i++
      else return i + 1
    }
  }
  return -1
}

/** Reads a quoted scalar at text[p..end) (end after the closing quote). */
function quoted(text: string, p: number, end: number, base: number): Scalar {
  const inner = text.slice(p + 1, end - 1)
  const style: Style = text[p] === '"' ? 'double' : 'single'
  return { text: style === 'double' ? decodeDouble(inner) : inner.replace(/''/g, "'"), style, from: base + p, to: base + end }
}

/** Only white space and a comment may follow a value. */
function restOfLine(text: string, from: number): number {
  const rest = text.slice(from)
  if (/^[ \t]*$/.test(rest)) return -1
  const m = /^[ \t]+#/.exec(rest)
  if (!m) unsafe()
  return from + m![0].length - 1
}

const PAIR = /:([ \t]|$)/
const COMMENT = /[ \t]#/

interface InlineValue {
  kind: 'empty' | 'scalar' | 'flow' | 'yaml' | 'block-scalar'
  scalar?: Scalar
  items?: Item[]
  valueFrom: number
  valueTo: number
  comment: number
}

/** The value after a key's colon (or after a list item's dash). */
function inlineValue(text: string, start: number, base: number, item: boolean): InlineValue {
  let p = start
  while (p < text.length && (text[p] === ' ' || text[p] === '\t')) p++
  const at = (kind: InlineValue['kind'], end: number, extra: Partial<InlineValue> = {}): InlineValue => {
    const comment = restOfLine(text, end)
    return { kind, valueFrom: base + p, valueTo: base + end, comment: comment < 0 ? -1 : base + comment, ...extra }
  }
  if (p === text.length) return { kind: 'empty', valueFrom: base + p, valueTo: base + p, comment: -1 }
  const c = text[p]!
  if (c === '#') return { kind: 'empty', valueFrom: base + p, valueTo: base + p, comment: base + p }
  if (c === '"' || c === "'") {
    const end = quotedEnd(text, p)
    if (end < 0) unsafe() // quoted text over several lines
    return at('scalar', end, { scalar: quoted(text, p, end, base) })
  }
  if (c === '[' || c === '{') {
    const end = flowEnd(text, p)
    if (end < 0) unsafe() // a collection over several lines
    const items = c === '[' ? flowItems(text, p, end, base) : null
    return items ? at('flow', end, { items }) : at('yaml', end)
  }
  if (c === '|' || c === '>') {
    const m = /^[|>]([1-9][-+]?|[-+][1-9]?)?/.exec(text.slice(p))!
    return at(item ? 'yaml' : 'block-scalar', p + m[0].length)
  }
  // Anchors, aliases, tags, directives and reserved indicators.
  if ('&*!%@`'.includes(c)) unsafe()
  if (/^[-?:]([ \t]|$)/.test(text.slice(p))) {
    if (item && c === '-') return at('yaml', text.length) // a list in a list
    unsafe()
  }
  // A plain scalar up to a comment.
  const m = COMMENT.exec(text.slice(p))
  const raw = (m ? text.slice(p, p + m.index) : text.slice(p)).replace(/[ \t]+$/, '')
  if (PAIR.test(raw)) {
    // "a: b" in a list item is a map; after a key it is an error.
    if (item) return at('yaml', p + raw.length)
    unsafe()
  }
  return at('scalar', p + raw.length, { scalar: { text: raw, style: 'plain', from: base + p, to: base + p + raw.length } })
}

/** The end of a flow collection starting at text[p] on this line (after its bracket), or -1. */
function flowEnd(text: string, p: number): number {
  let depth = 0
  // A quote starts quoted text only where a value starts (it's is plain text).
  let start = true
  for (let i = p; i < text.length; i++) {
    const c = text[i]!
    const atStart = start
    if (c !== ' ' && c !== '\t') start = '[{,:'.includes(c)
    if ((c === '"' || c === "'") && atStart) {
      const end = quotedEnd(text, i)
      if (end < 0) return -1
      i = end - 1
    } else if (c === '#' && (text[i - 1] === ' ' || text[i - 1] === '\t')) {
      return -1
    } else if (c === '[' || c === '{') {
      depth++
    } else if (c === ']' || c === '}') {
      if (--depth === 0) return i + 1
    }
  }
  return -1
}

/** The items of a one-line flow list [a, "b"], or null when it holds more than scalars. */
function flowItems(text: string, open: number, end: number, base: number): Item[] | null {
  const items: Item[] = []
  let p = open + 1
  const close = end - 1
  for (;;) {
    while (p < close && (text[p] === ' ' || text[p] === '\t')) p++
    if (p >= close) break
    const c = text[p]!
    let scalar: Scalar
    let after: number
    if (c === '"' || c === "'") {
      after = quotedEnd(text, p)
      scalar = quoted(text, p, after, base)
    } else if (c === '[' || c === '{') {
      return null
    } else if (c === ',') {
      unsafe() // an empty item
      return null
    } else {
      if ('&*!%@`|>'.includes(c)) unsafe()
      let q = p
      while (q < close && text[q] !== ',') q++
      const raw = text.slice(p, q).replace(/[ \t]+$/, '')
      if (/^[-?:]([ \t]|$)/.test(raw) || /:([ \t,]|$)/.test(raw) || /[\]}{[]/.test(raw)) return null
      scalar = { text: raw, style: 'plain', from: base + p, to: base + p + raw.length }
      after = p + raw.length
    }
    items.push({ scalar, lineFrom: -1, lineTo: -1 })
    p = after
    while (p < close && (text[p] === ' ' || text[p] === '\t')) p++
    if (p >= close) break
    if (text[p] !== ',') unsafe()
    p++
  }
  return items
}

const isDash = (l: Line) => /^-([ \t]|$)/.test(l.text.slice(l.indent))

/** A key at the start of a line: its text, where it ends and where the value starts. */
function readKey(text: string): { key: string; keyEnd: number; colon: number } | null {
  const c = text[0]
  if (c === '"' || c === "'") {
    const end = quotedEnd(text, 0)
    if (end < 0) return null
    const m = /^[ \t]*:([ \t]|$)/.exec(text.slice(end))
    if (!m) return null
    const key = c === '"' ? decodeDouble(text.slice(1, end - 1)) : text.slice(1, end - 1).replace(/''/g, "'")
    return { key, keyEnd: end, colon: end + m[0].length - m[1]!.length }
  }
  if (/^[-?:]([ \t]|$)/.test(text) || /^[,[\]{}#&*!|>%@`]/.test(text)) return null
  const m = PAIR.exec(text)
  if (!m) return null
  const key = text.slice(0, m.index).replace(/[ \t]+$/, '')
  if (!key || COMMENT.test(key)) return null
  return { key, keyEnd: key.length, colon: m.index + 1 }
}

function parse(src: string): Parsed | null {
  const range = findFrontMatter(src)
  if (!range) return null
  try {
    return { range, ...parseEntries(src, range) }
  } catch (err) {
    if (err instanceof Unsafe) return { range, entries: null, comments: true }
    throw err
  }
}

function parseEntries(src: string, range: FrontMatterRange): { entries: Entry[]; comments: boolean } {
  const lines = splitLines(src, range.yamlFrom, range.yamlTo)
  const entries: Entry[] = []
  const keys = new Set<string>()
  let comments = false
  let i = 0
  while (i < lines.length) {
    const line = lines[i]!
    if (line.blank || line.comment) {
      comments ||= line.comment
      i++
      continue
    }
    if (line.indent > 0) unsafe() // indented text without a key
    const key = readKey(line.text)
    if (!key || key.key === '<<' || keys.has(key.key)) unsafe()
    keys.add(key!.key)
    const v = inlineValue(line.text, key!.colon, line.from, false)

    // The lines that belong to this entry.
    let last = i
    const more: Line[] = []
    for (let j = i + 1; j < lines.length; j++) {
      const l = lines[j]!
      if (v.kind === 'block-scalar') {
        // Everything indented is text, also lines that look like comments.
        if (l.blank) continue
        if (l.indent === 0) break
      } else {
        if (l.blank || l.comment) continue
        if (l.indent === 0 && !isDash(l)) break
      }
      more.push(l)
      last = j
    }

    const entry: Entry = {
      key: key!.key,
      keyFrom: line.from,
      keyTo: line.from + key!.keyEnd,
      lineFrom: line.from,
      end: lines[last]!.next,
      contentEnd: lines[last]!.end,
      colon: line.from + key!.colon,
      lineEnd: line.end,
      valueFrom: v.valueFrom,
      valueTo: v.valueTo,
      comment: v.comment,
      kind: 'empty',
    }
    if (more.length > 0 && v.kind !== 'empty' && more.some((l) => l.indent === 0)) unsafe() // "- x" after a value
    if (v.kind === 'block-scalar') {
      entry.kind = 'yaml'
    } else if (more.length === 0) {
      entry.kind = v.kind === 'flow' ? 'flow' : v.kind === 'yaml' ? 'yaml' : v.kind === 'scalar' ? 'scalar' : 'empty'
      entry.scalar = v.scalar
      entry.items = v.items
    } else if (v.kind === 'scalar' && v.scalar!.style === 'plain') {
      entry.kind = 'yaml' // plain text over several lines
    } else if (v.kind !== 'empty') {
      unsafe() // indented text after a value that ended on its line
    } else {
      blockList(entry, more)
    }
    entries.push(entry)
    i = last + 1
  }
  return { entries, comments }
}

/** An empty value followed by lines: a list of scalars, or YAML the form leaves alone. */
function blockList(entry: Entry, more: Line[]): void {
  entry.kind = 'yaml'
  const indent = more[0]!.indent
  const items: Item[] = []
  for (const l of more) {
    if (l.indent !== indent || !isDash(l)) return
    const v = inlineValue(l.text, l.indent + 1, l.from, true)
    if (v.kind !== 'scalar') return
    items.push({ scalar: v.scalar!, lineFrom: l.from, lineTo: l.next })
  }
  const first = more[0]!
  entry.kind = 'block'
  entry.items = items
  entry.prefix = first.text.slice(0, items[0]!.scalar.from - first.from)
}

const NULL = /^(~|null|Null|NULL)$/
const BOOL = /^(true|True|TRUE|false|False|FALSE)$/
const DECIMAL = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/

/** The YAML of a value to show: its lines without their common indentation. */
function dedent(yaml: string): string {
  const [first = '', ...rest] = yaml.replace(/\r/g, '').split('\n')
  const indent = Math.min(...rest.filter((l) => l.trim()).map((l) => /^ */.exec(l)![0].length))
  const lines = rest.map((l) => l.slice(Number.isFinite(indent) ? indent : 0))
  return (first.trim() ? [first.trim(), ...lines] : lines).join('\n')
}

/** tags: a, b (or a b) as Obsidian once wrote them: a list in a plain value. */
function legacyList(key: string, text: string): string[] {
  if (key !== 'tags') return [text]
  return text
    .split(text.includes(',') ? ',' : ' ')
    .map((s) => s.trim())
    .filter(Boolean)
}

function toProperty(src: string, e: Entry): Property {
  const p: Property = { key: e.key, type: 'text', empty: false, text: '', checked: false, items: [] }
  const listKey = LIST_KEYS.has(e.key.toLowerCase())
  switch (e.kind) {
    case 'empty':
      p.empty = true
      p.type = listKey ? 'list' : 'text'
      return p
    case 'block':
    case 'flow':
      p.type = 'list'
      p.items = e.items!.map((it) => it.scalar.text)
      return p
    case 'yaml':
      p.type = 'yaml'
      p.text = dedent(src.slice(e.valueFrom, e.contentEnd))
      return p
  }
  const s = e.scalar!
  const plain = s.style === 'plain'
  if (plain && NULL.test(s.text)) {
    p.empty = true
    p.type = listKey ? 'list' : 'text'
  } else if (listKey) {
    p.type = 'list'
    p.items = legacyList(e.key.toLowerCase(), s.text)
  } else if (plain && BOOL.test(s.text)) {
    p.type = 'checkbox'
    p.checked = s.text.toLowerCase() === 'true'
  } else if (plain && DECIMAL.test(s.text)) {
    p.type = 'number'
    p.text = s.text
  } else if (DATE.test(s.text)) {
    p.type = 'date'
    p.text = s.text
  } else if (DATETIME.test(s.text)) {
    p.type = 'datetime'
    p.text = s.text
  } else {
    p.text = s.text
  }
  return p
}

/** Reads the front matter of a note; null when it has none. */
export function readFrontMatter(src: string): FrontMatter | null {
  const parsed = parse(src)
  if (!parsed) return null
  const { range, entries } = parsed
  return {
    ...range,
    yaml: src.slice(range.yamlFrom, range.yamlTo),
    properties: entries ? entries.map((e) => toProperty(src, e)) : null,
  }
}

// --- Writing ----------------------------------------------------------------

/** Strings YAML (1.1 or 1.2) would read as something else than text. */
const RESERVED = [
  /^(~|null|Null|NULL)$/,
  /^(true|True|TRUE|false|False|FALSE|y|Y|yes|Yes|YES|n|N|no|No|NO|on|On|ON|off|Off|OFF)$/,
  /^[-+]?(\d[\d_]*\.?[\d_]*|\.\d[\d_]*)([eE][-+]?\d+)?$/,
  /^[-+]?0[box][0-9a-fA-F_]+$/,
  /^[-+]?\d[\d_]*(:[0-5]?\d)+(\.[\d_]*)?$/,
  /^[-+]?\.(inf|Inf|INF)$/,
  /^\.(nan|NaN|NAN)$/,
  /^\d{4}-\d\d?-\d\d?/,
  /^(=|<<)$/,
]

function plainSafe(s: string, flow: boolean): boolean {
  if (s === '' || s !== s.trim()) return false
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f\x85\u2028\u2029\ufeff]/.test(s)) return false
  if (/^[-?:,[\]{}#&*!|>'"%@`]/.test(s)) return false
  if (PAIR.test(s) || COMMENT.test(s)) return false
  if (flow && /[,[\]{}]/.test(s)) return false
  return !RESERVED.some((re) => re.test(s))
}

function doubleQuoted(s: string): string {
  // eslint-disable-next-line no-control-regex
  const escaped = s.replace(/[\\"\x00-\x1f\x7f\x85\u2028\u2029\ufeff]/g, (c) => {
    switch (c) {
      case '\\':
        return '\\\\'
      case '"':
        return '\\"'
      case '\n':
        return '\\n'
      case '\t':
        return '\\t'
      case '\r':
        return '\\r'
      default:
        return `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`
    }
  })
  return `"${escaped}"`
}

/** Text as a YAML scalar: in the style it had where possible, plain when safe, else double-quoted. */
export function yamlString(s: string, prefer: Style = 'plain', flow = false): string {
  // eslint-disable-next-line no-control-regex
  if (prefer === 'single' && !/[\x00-\x1f\x7f\x85\u2028\u2029\ufeff]/.test(s)) return `'${s.replace(/'/g, "''")}'`
  if (prefer === 'double') return doubleQuoted(s)
  return plainSafe(s, flow) ? s : doubleQuoted(s)
}

/** A value of a type as YAML for after "key: " ('' for none); null when it is not valid. */
function encodeScalar(type: Exclude<PropertyType, 'list'>, value: string | boolean, prefer: Style): string | null {
  if (type === 'checkbox') return value === true || value === 'true' ? 'true' : 'false'
  const s = String(value).trim()
  if (s === '') return type === 'text' && prefer !== 'plain' ? yamlString('', prefer) : ''
  switch (type) {
    case 'number':
      return DECIMAL.test(s) ? s : null
    case 'date':
      return DATE.test(s) ? (prefer === 'plain' ? s : yamlString(s, prefer)) : null
    case 'datetime':
      return DATETIME.test(s) ? (prefer === 'plain' ? s : yamlString(s, prefer)) : null
    default:
      return yamlString(String(value), prefer)
  }
}

const listOf = (value: string | boolean | readonly string[] | undefined): string[] =>
  Array.isArray(value) ? value.map(String) : typeof value === 'string' && value.trim() ? [value] : []

/** The longest common subsequence of a and b, as pairs of indexes. */
function common(a: readonly string[], b: readonly string[]): [number, number][] {
  const n = a.length
  const m = b.length
  const len: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) len[i]![j] = a[i] === b[j] ? len[i + 1]![j + 1]! + 1 : Math.max(len[i + 1]![j]!, len[i]![j + 1]!)
  const pairs: [number, number][] = []
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (a[i] === b[j]) {
      pairs.push([i, j])
      i++
      j++
    } else if (len[i + 1]![j]! >= len[i]![j + 1]!) i++
    else j++
  }
  return pairs
}

/** The prefix for a new item of a block list: as other lists in the front matter, or "  - ". */
function itemPrefix(entries: readonly Entry[]): string {
  return entries.find((e) => e.kind === 'block')?.prefix ?? '  - '
}

/** The value of an entry from its colon on, replaced (for a change of kind). */
function replaceValue(e: Entry, insert: string): TextChange {
  return { from: e.colon, to: e.contentEnd, insert }
}

function blockItems(items: readonly string[], prefix: string): string {
  return items.map((it) => `\n${prefix}${yamlString(it)}`).join('')
}

function setList(src: string, e: Entry, entries: readonly Entry[], items: readonly string[]): TextChange[] {
  const old = e.items ?? []
  if (e.kind === 'flow' && old.length > 0 && items.length > 0) {
    // Kept items keep their exact text, new ones are added in the list's spacing.
    const kept = new Map(common(old.map((it) => it.scalar.text), items).map(([i, j]) => [j, i]))
    const pad = old[0]!.scalar.from > e.valueFrom + 1 ? ' ' : ''
    const parts = items.map((it, j) => {
      const i = kept.get(j)
      return i !== undefined ? src.slice(old[i]!.scalar.from, old[i]!.scalar.to) : yamlString(it, 'plain', true)
    })
    return [{ from: e.valueFrom, to: e.valueTo, insert: `[${pad}${parts.join(', ')}${pad}]` }]
  }
  if (e.kind === 'block' && items.length > 0) {
    const pairs = common(old.map((it) => it.scalar.text), items)
    const keptOld = new Set(pairs.map(([i]) => i))
    const changes: TextChange[] = []
    for (let i = 0; i < old.length; i++) if (!keptOld.has(i)) changes.push({ from: old[i]!.lineFrom, to: old[i]!.lineTo, insert: '' })
    // New items go before the next kept one, or after the last item.
    const inserts = new Map<number, string>()
    let next = 0
    for (let j = 0; j < items.length; j++) {
      while (next < pairs.length && pairs[next]![1] < j) next++
      if (next < pairs.length && pairs[next]![1] === j) continue
      const at = next < pairs.length ? old[pairs[next]![0]]!.lineFrom : old[old.length - 1]!.lineTo
      inserts.set(at, (inserts.get(at) ?? '') + `${e.prefix}${yamlString(items[j]!)}\n`)
    }
    for (const [at, insert] of inserts) changes.push({ from: at, to: at, insert })
    return changes
  }
  // Anything else (also an empty list) becomes a list with one item per line, as Obsidian writes it.
  return [replaceValue(e, items.length ? blockItems(items, itemPrefix(entries)) : ' []')]
}

function setScalar(e: Entry, encoded: string): TextChange[] {
  if (e.kind === 'scalar') {
    if (encoded !== '') return [{ from: e.valueFrom, to: e.valueTo, insert: encoded }]
    return e.comment >= 0 ? [{ from: e.valueFrom, to: e.comment, insert: '' }] : [{ from: e.colon, to: e.lineEnd, insert: '' }]
  }
  if (e.kind === 'empty') {
    if (encoded === '') return []
    return e.comment >= 0 ? [{ from: e.comment, to: e.comment, insert: `${encoded} ` }] : [{ from: e.colon, to: e.lineEnd, insert: ` ${encoded}` }]
  }
  return [replaceValue(e, encoded === '' ? '' : ` ${encoded}`)]
}

/** The line(s) of a new property. */
function newEntry(key: string, type: PropertyType, value: string | boolean | readonly string[] | undefined, prefix: string): string | null {
  const k = yamlString(key)
  if (type === 'list') {
    const items = listOf(value)
    return items.length ? `${k}:${blockItems(items, prefix)}` : `${k}: []`
  }
  const encoded = encodeScalar(type, (value as string | boolean | undefined) ?? (type === 'checkbox' ? false : ''), 'plain')
  if (encoded === null) return null
  return encoded === '' ? `${k}:` : `${k}: ${encoded}`
}

/**
 * The text changes for an edit of the properties, relative to src; null when
 * the edit is not possible (front matter that is not shown as a form, a key
 * that is missing or already taken, a value that does not fit its type).
 */
export function editProperties(src: string, edit: PropertyEdit): TextChange[] | null {
  const parsed = parse(src)
  if (edit.kind === 'add') {
    const key = edit.key.trim()
    if (!key) return null
    if (!parsed) {
      const line = newEntry(key, edit.type, edit.value, '  - ')
      return line === null ? null : [{ from: 0, to: 0, insert: `---\n${line}\n---\n` }]
    }
    if (!parsed.entries || parsed.entries.some((e) => e.key === key)) return null
    const line = newEntry(key, edit.type, edit.value, itemPrefix(parsed.entries))
    return line === null ? null : [{ from: parsed.range.yamlTo, to: parsed.range.yamlTo, insert: `${line}\n` }]
  }
  if (!parsed?.entries) return null
  const entries = parsed.entries
  const e = entries.find((x) => x.key === edit.key)
  if (!e) return null
  switch (edit.kind) {
    case 'rename': {
      const to = edit.to.trim()
      if (!to || entries.some((x) => x !== e && x.key === to)) return null
      if (to === e.key) return []
      const quote = src[e.keyFrom] === "'" ? 'single' : src[e.keyFrom] === '"' ? 'double' : 'plain'
      return [{ from: e.keyFrom, to: e.keyTo, insert: yamlString(to, quote) }]
    }
    case 'remove': {
      // The last property goes with the whole front matter (unless comments stay).
      if (entries.length === 1 && !parsed.comments) return [{ from: 0, to: parsed.range.to, insert: '' }]
      return [{ from: e.lineFrom, to: e.end, insert: '' }]
    }
    case 'set': {
      if (edit.type === 'list') {
        return setList(src, e, entries, listOf(edit.value))
      }
      const prefer = e.kind === 'scalar' ? e.scalar!.style : 'plain'
      const encoded = encodeScalar(edit.type, edit.value as string | boolean, prefer)
      return encoded === null ? null : setScalar(e, encoded)
    }
  }
}

/** Applies text changes (relative to src, not overlapping) to src. */
export function applyChanges(src: string, changes: readonly TextChange[]): string {
  let out = ''
  let pos = 0
  for (const c of [...changes].sort((a, b) => a.from - b.from || a.to - b.to)) {
    out += src.slice(pos, c.from) + c.insert
    pos = c.to
  }
  return out + src.slice(pos)
}

/** A property's value for another type (for a change of type in the form). */
export function convertValue(p: Property, to: PropertyType): string | boolean | string[] {
  const text = p.type === 'list' ? p.items.join(', ') : p.type === 'checkbox' ? String(p.checked) : p.empty ? '' : p.text
  switch (to) {
    case 'list':
      return p.type === 'list' ? p.items : text ? [text] : []
    case 'checkbox':
      return p.type === 'checkbox' ? p.checked : /^(true|yes|on|1)$/i.test(text.trim())
    case 'number':
      return DECIMAL.test(text.trim()) ? text.trim() : ''
    case 'date':
      return /^\d{4}-\d{2}-\d{2}/.exec(text)?.[0] ?? ''
    case 'datetime':
      return DATETIME.test(text) ? text : DATE.test(text) ? `${text}T00:00` : ''
    case 'text':
      return p.type === 'yaml' ? '' : text
  }
}
