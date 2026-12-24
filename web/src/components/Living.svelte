<script lang="ts">
  // What grows behind the whole app (lib/living). It stays whatever opens,
  // and answers the mouse, writing, opened and saved notes.
  import { onMount } from 'svelte'
  import { run, type Run } from '../lib/living/stage'
  import growth from '../lib/living/growth'
  import { app } from '../lib/state/app.svelte'

  let canvas = $state<HTMLCanvasElement>()
  let world = $state.raw<Run | null>(null)

  $effect(() => {
    if (!canvas) return
    const running = run(canvas, growth())
    world = running
    return () => {
      running.stop()
      world = null
    }
  })
  let last = ''
  $effect(() => {
    const now = app.note?.path ?? ''
    if (now && last && now !== last) world?.opened()
    last = now || last
  })
  let savedVersion = 0
  $effect(() => {
    const now = app.note?.savedVersion ?? 0
    if (now > savedVersion) world?.saved()
    savedVersion = now
  })

  /** Where the text cursor is in the window. */
  function caret(): { x: number; y: number } | null {
    const el = document.activeElement
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      const r = el.getBoundingClientRect()
      return { x: Math.min(r.left + 14 + el.value.length * 7.5, r.right - 8), y: r.top + Math.min(r.height / 2, 20) }
    }
    const s = getSelection()
    if (!s?.focusNode) return null
    const range = document.createRange()
    range.setStart(s.focusNode, s.focusOffset)
    const r = range.getBoundingClientRect()
    if (r.height) return { x: r.left, y: r.top + r.height / 2 }
    const around = (s.focusNode instanceof Element ? s.focusNode : s.focusNode.parentElement)?.getBoundingClientRect()
    return around?.height ? { x: around.left, y: around.top + Math.min(around.height / 2, 14) } : null
  }

  onMount(() => {
    let waiting = false
    // Once per frame, after the editor put the character in.
    const type = () => {
      if (waiting) return
      waiting = true
      requestAnimationFrame(() => {
        waiting = false
        const at = caret()
        if (at) world?.typed(at.x, at.y)
      })
    }
    const listen = new AbortController()
    const on = <K extends keyof WindowEventMap>(kind: K, heard: (e: WindowEventMap[K]) => void) =>
      window.addEventListener(kind, heard, { passive: true, capture: true, signal: listen.signal })
    on('pointermove', (e) => world?.move(e.clientX, e.clientY))
    on('pointerup', (e) => e.pointerType !== 'mouse' && world?.leave())
    on('scroll', () => world?.scrolled())
    on('input', type)
    // The editor of some browsers reports no input events.
    on('keydown', (e) => {
      const writes = e.key.length === 1 || e.key === 'Enter' || e.key === 'Backspace'
      if (writes && !e.metaKey && !e.ctrlKey && e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.matches('input, textarea'))) type()
      else world?.touch()
    })
    document.documentElement.addEventListener('pointerleave', () => world?.leave(), { signal: listen.signal })
    return () => listen.abort()
  })
</script>

<canvas bind:this={canvas} class="living" aria-hidden="true"></canvas>

<style>
  canvas {
    position: fixed;
    z-index: -1;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    animation: appear 0.9s ease-out;
  }
  @keyframes appear {
    from {
      opacity: 0;
    }
  }
</style>
