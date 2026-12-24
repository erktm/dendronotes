// How the window is laid out: whether the sidebar with the files and places
// is there, which columns there is room for beside it, and the page a phone
// is on. Only its button (and the search, which lives in it) shows or hides
// the sidebar; opening something never does, except on a phone, where it
// covers everything.

import type { Snippet } from 'svelte'
import { router } from '../router.svelte'

const KEY = 'dendronotes.sidebar'

export type Page = 'left' | 'main' | 'right'

function remembered(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'false'
  } catch {
    return true
  }
}

/** A media query as state. */
class Media {
  matches = $state(false)

  constructor(query: string) {
    const list = window.matchMedia(query)
    this.matches = list.matches
    list.addEventListener('change', () => (this.matches = list.matches))
  }
}

class Layout {
  /** Details a view shows in the right column (a user in the administration). */
  detail = $state.raw<Snippet | null>(null)

  private phoneWide = new Media('(max-width: 760px)')
  /** Room for the sidebar beside the columns; below it floats over them. */
  private docks = new Media('(min-width: 1100px)')
  private three = new Media('(min-width: 1200px)')
  private threeAndSidebar = new Media('(min-width: 1360px)')
  /** The choice for windows with room for the sidebar, kept in the browser. */
  private kept = $state(remembered())
  private floating = $state(false)

  /** One column at a time, the others a swipe away. */
  phone = $derived(this.phoneWide.matches)
  /** The page a phone shows. */
  page = $derived<Page>(this.phone && (router.cover === 'left' || router.cover === 'right') ? router.cover : 'main')
  /** The comments or the headings lie over the note of a phone, on a sheet of their own. */
  sheet = $derived(this.phone && (router.cover === 'comments' || router.cover === 'details') ? router.cover : null)
  /** Something lies over the open view of a phone: "back" puts it away. */
  covered = $derived(this.phone && router.cover !== '')
  /** The sidebar with the files and places is shown. */
  places = $derived(this.docks.matches ? this.kept : this.phone ? router.cover === 'places' : this.floating)
  /** It has a column of its own; otherwise it lies over the others. */
  docked = $derived(this.docks.matches && this.kept)
  /** Room for all three columns and the lines between them. */
  wide = $derived(this.docked ? this.threeAndSidebar.matches : this.three.matches)

  /** Shows or hides the sidebar. */
  showPlaces(on: boolean): void {
    if (!this.docks.matches) {
      if (this.phone) router.setCover(on ? 'places' : '')
      else this.floating = on
      return
    }
    this.kept = on
    try {
      localStorage.setItem(KEY, String(on))
    } catch {
      // private mode: not kept
    }
  }

  /** Slides to a page of a phone; wider windows show the columns side by side. */
  show(page: Page): void {
    if (this.phone) router.setCover(page === 'main' ? '' : page)
  }

  /** Something was opened: on a phone it takes the place of what covered it. */
  opened(): void {
    if (this.phone) router.setCover('')
  }

  /** Puts away a sidebar that covers the columns. */
  uncover(): void {
    this.floating = false
    if (this.phone && router.cover === 'places') router.setCover('')
  }
}

export const layout = new Layout()
