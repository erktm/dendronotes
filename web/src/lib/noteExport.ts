// A note on its own, outside dendronotes: its title (the file name) comes
// along as the first heading, as it shows above the text in the app.

import { findFrontMatter } from './frontmatter'

/** The note's Markdown with the title as a level-1 heading on top (below its front matter). */
export function markdownWithTitle(title: string, content: string): string {
  const text = content.replace(/^﻿/, '')
  // Front matter only counts at the very start, so it stays there.
  const fm = findFrontMatter(text)
  const head = fm ? text.slice(0, fm.to) + (text.slice(0, fm.to).endsWith('\n') ? '' : '\n') : ''
  const body = text.slice(fm?.to ?? 0).replace(/^(\s*\n)+/, '')
  // A note that starts with exactly this heading keeps it once.
  if (body.split('\n', 1)[0]!.trim() === `# ${title}`) return head + body
  return head + (body ? `# ${title}\n\n${body}` : `# ${title}\n`)
}
