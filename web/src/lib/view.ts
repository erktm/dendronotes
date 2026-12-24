// Edit or read: the stored choice, except that notes you can't change
// (viewers, symbolic links) always open in the reading view, and a page
// nothing is written on yet in the editor.

import { settings, type ViewMode } from './state/settings.svelte'

export function viewOf(note: { readOnly: boolean; draft?: boolean }): ViewMode {
  if (note.readOnly) return 'read'
  return note.draft ? 'edit' : settings.view
}
