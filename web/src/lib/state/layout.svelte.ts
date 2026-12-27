// How the window is laid out: whether the sidebar with the files and places
// is there, which columns there is room for beside it, how wide they are and
// which of them are put away, and the page a phone is on. Only its button (and
// the search, which lives in it) shows or hides the sidebar; opening something
// never does, except on a phone, where it covers everything.

import type { Snippet } from 'svelte'
import { innerWidth } from 'svelte/reactivity/window'
import { columnWidth, pulledTo, readColumns, type List, type Side } from '../columns'
import { router } from '../router.svelte'

const KEY = 'dendronotes.sidebar'
const COLUMNS = 'dendronotes.columns'
/** As wide as --sidebar-width in styles/tokens.css. */
const SIDEBAR = 240

export type Page = 'left' | 'main' | 'right'

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function keep(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // private mode: not kept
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
  private kept = $state(read(KEY) !== 'false')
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

  private columns = $state.raw(readColumns(read(COLUMNS)))
  /** The column someone moves right now, and how wide (null: about to close). */
  private pulled = $state.raw<{ side: Side; width: number | null } | null>(null)
  /** What the columns share. */
  private room = $derived((innerWidth.current ?? 1280) - (this.docked ? SIDEBAR : 0))
  left = $derived(this.widthOf('left'))
  right = $derived(this.widthOf('right'))

  /** An open drawing has the whole screen, or the whole window where browsers do not give that. */
  full = $state(false)

  /** Shows or hides the sidebar. */
  showPlaces(on: boolean): void {
    if (!this.docks.matches) {
      if (this.phone) router.setCover(on ? 'places' : '')
      else this.floating = on
      return
    }
    this.kept = on
    keep(KEY, String(on))
  }

  private widthOf(side: Side): number {
    if (this.pulled?.side === side) return this.pulled.width ?? 0
    return columnWidth(this.columns[side], side, this.room, this.wide)
  }

  private setColumns(change: Partial<typeof this.columns>): void {
    this.columns = { ...this.columns, ...change }
    keep(COLUMNS, JSON.stringify(this.columns))
  }

  /** Whether a list beside notes or drawings is shown (phones have a page for each). */
  shows(list: List): boolean {
    return this.phone || this.columns[list]
  }

  showLists(lists: List[], on: boolean): void {
    this.setColumns(Object.fromEntries(lists.map((l) => [l, on])))
  }

  /** Moves the edge of a column; pulled together far enough a list closes on release. */
  pull(side: Side, width: number, mayClose: boolean): void {
    this.pulled = { side, width: pulledTo(width, side, this.room, this.wide, mayClose) }
  }

  /** Keeps the width it was pulled to. False when it was pulled shut: then it opens as wide as before. */
  release(): boolean {
    const done = this.pulled
    this.pulled = null
    if (done?.width) this.setColumns({ [done.side]: done.width })
    return !done || done.width !== null
  }

  /** Back to the width it had before anyone moved it. */
  resetWidth(side: Side): void {
    this.setColumns({ [side]: null })
  }

  /** Gives an open drawing the whole screen, and takes it back. */
  async showFull(on: boolean): Promise<void> {
    this.full = on
    try {
      if (on) await document.documentElement.requestFullscreen?.()
      else if (document.fullscreenElement) await document.exitFullscreen()
    } catch {
      // Refused: then it fills the window.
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
