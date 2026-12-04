import { describe, expect, it } from 'vitest'
import { parser } from '@lezer/markdown'
import { EditorState } from '@codemirror/state'
import { FrontMatterSyntax, frontMatterOf } from './properties'

const md = parser.configure([FrontMatterSyntax])
const top = (src: string) => {
  const names: string[] = []
  const c = md.parse(src).cursor()
  if (c.firstChild()) do names.push(c.name)
  while (c.nextSibling())
  return names
}

describe('FrontMatterSyntax', () => {
  it('parses front matter as one block, not as a rule and a heading', () => {
    expect(top('---\ntitle: A\n# comment\ntags:\n  - x\n---\n# Heading\n')).toEqual(['FrontMatter', 'ATXHeading1'])
  })

  it('leaves everything else alone', () => {
    expect(top('---\nno closing line\n')).toEqual(['HorizontalRule', 'Paragraph'])
    expect(top('Text\n\n---\na: 1\n---\n')).toEqual(['Paragraph', 'HorizontalRule', 'SetextHeading2'])
  })
})

describe('frontMatterOf', () => {
  it('reads the front matter from the first lines of a document', () => {
    const doc = EditorState.create({ doc: '---\na: 1\n---\nBody\n---\n' }).doc
    expect(frontMatterOf(doc)?.to).toBe(13)
    expect(frontMatterOf(doc)?.properties?.map((p) => p.key)).toEqual(['a'])
    expect(frontMatterOf(EditorState.create({ doc: 'Body\n---\na: 1\n---' }).doc)).toBeNull()
  })
})
