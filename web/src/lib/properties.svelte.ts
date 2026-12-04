// What the properties form shows and how it changes the note. The editor
// and the reading view each keep one: the front matter comes from the text
// they show, and changes go to the editor's document (see frontmatter.ts).

import { SvelteMap } from 'svelte/reactivity'
import type { FrontMatter, Property, PropertyEdit, PropertyType } from './frontmatter'

export interface PropertiesActions {
  /** Applies an edit to the note; false when it was not possible. */
  apply(edit: PropertyEdit): boolean
  /** Shows a message (an edit that was refused). */
  toast?(text: string): void
  /** Opens the search for a tag. */
  searchTag?(tag: string): void
  /** Opens the note a synapse in a value points to. */
  openSynapse?(target: string): void
  /** Resolves a synapse target (null: no such note), for showing it as a link. */
  resolve?(target: string): string | null
  /** Shows the front matter as YAML or as the form. */
  setText?(on: boolean): void
  /** The row for a new property opened or closed (the editor shows the form for it). */
  addingChanged?(adding: boolean): void
}

export class PropertiesModel {
  /** The note's front matter (null: none). */
  fm = $state.raw<FrontMatter | null>(null)
  readOnly = $state(false)
  /** The front matter is shown as YAML instead of the form. */
  asText = $state(false)
  /** The row for a new property is open. */
  adding = $state(false)
  /** A property whose value should take the focus once it is shown. */
  focusKey = $state<string | null>(null)
  /**
   * Types chosen for properties without a value. YAML has no type for an
   * empty value, so the choice lasts while the note is open.
   */
  readonly hints = new SvelteMap<string, PropertyType>()

  constructor(readonly actions: PropertiesActions) {}

  /** The type the form shows a property with. */
  typeOf(p: Property): Property['type'] {
    return p.empty ? (this.hints.get(p.key) ?? p.type) : p.type
  }

  apply(edit: PropertyEdit): boolean {
    if (this.readOnly) return false
    return this.actions.apply(edit)
  }

  startAdding(): void {
    if (this.readOnly) return
    this.adding = true
    this.actions.addingChanged?.(true)
  }

  stopAdding(): void {
    if (!this.adding) return
    this.adding = false
    this.actions.addingChanged?.(false)
  }
}
