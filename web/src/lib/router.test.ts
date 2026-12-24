// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { noteURL, parse, router } from './router.svelte'

describe('router', () => {
  it('reads soma, note, graph and admin URLs', () => {
    expect(parse('/s/k3xq7m2a9b/n/Projects/Garden%20plan.md')).toEqual({
      soma: 'k3xq7m2a9b',
      notePath: 'Projects/Garden plan.md',
      view: 'soma',
      adminTab: '',
    })
    expect(parse('/s/k3xq7m2a9b')).toMatchObject({ soma: 'k3xq7m2a9b', notePath: null, view: 'soma' })
    expect(parse('/s/k3xq7m2a9b/graph')).toMatchObject({ soma: 'k3xq7m2a9b', view: 'graph' })
    expect(parse('/s/k3xq7m2a9b/calendar')).toMatchObject({ soma: 'k3xq7m2a9b', view: 'calendar', notePath: null })
    expect(parse('/s/k3xq7m2a9b/tasks')).toMatchObject({ soma: 'k3xq7m2a9b', view: 'tasks', notePath: null })
    expect(parse('/admin')).toMatchObject({ view: 'admin', adminTab: 'users' })
    expect(parse('/admin/audit')).toMatchObject({ view: 'admin', adminTab: 'audit' })
  })

  it('ignores what it does not know', () => {
    for (const p of ['/', '/n/Old.md', '/s/UPPER/n/x.md', '/s/a b/n/x.md', '/s/abc/n/%E0%A4%A.md']) {
      expect(parse(p).notePath).toBeNull()
    }
  })

  it('builds note URLs that parse back', () => {
    const url = noteURL('abc123', 'Ünïcode/50% done #1.md')
    expect(parse(url).notePath).toBe('Ünïcode/50% done #1.md')
  })

  it('remembers the way walked, for back, forward and the path bar', async () => {
    const back = () => new Promise<void>((r) => window.addEventListener('popstate', () => r(), { once: true }))
    router.goNote('abc', 'A.md')
    const first = router.at
    router.go('B.md')
    router.goTasks()
    expect(location.pathname).toBe('/s/abc/tasks')
    expect(router.trail.slice(first)).toEqual(['/s/abc/n/A.md', '/s/abc/n/B.md', '/s/abc/tasks'])
    expect([router.canBack, router.canForward]).toEqual([true, false])

    let moved = back()
    router.walk(first)
    await moved
    expect(router.notePath).toBe('A.md')
    expect(router.canForward).toBe(true)

    // A renamed note replaces its stop; the stops ahead stay.
    router.go('A2.md', true)
    expect(router.trail.slice(first)).toEqual(['/s/abc/n/A2.md', '/s/abc/n/B.md', '/s/abc/tasks'])

    moved = back()
    router.walk(first + 1)
    await moved
    expect(router.notePath).toBe('B.md')

    // Going somewhere else from here drops the stops ahead.
    router.go('C.md')
    expect(router.trail.slice(first)).toEqual(['/s/abc/n/A2.md', '/s/abc/n/B.md', '/s/abc/n/C.md'])
    expect(router.canForward).toBe(false)
  })
  it('lets "back" put away what covers the note on a phone', async () => {
    const back = () => new Promise<void>((r) => window.addEventListener('popstate', () => r(), { once: true }))
    router.goNote('abc', 'A.md')
    router.go('B.md')
    const at = router.at

    // The files open over the note; the browser's back closes them.
    router.setCover('places')
    expect([router.cover, router.notePath, router.at]).toEqual(['places', 'B.md', at])
    let moved = back()
    history.back()
    await moved
    expect([router.cover, router.notePath, router.at]).toEqual(['', 'B.md', at])

    // A note opened from them takes their place: back leads to the one before.
    router.setCover('places')
    router.go('C.md')
    expect([router.cover, router.at]).toEqual(['', at + 1])
    moved = back()
    history.back()
    await moved
    expect([router.cover, router.notePath, router.at]).toEqual(['', 'B.md', at])

    // Put away by the app, then right on to the next note.
    router.setCover('right')
    router.setCover('')
    moved = back()
    router.go('D.md')
    expect(router.notePath).toBe('D.md')
    await moved
    expect([router.cover, router.at, location.pathname]).toEqual(['', at + 1, '/s/abc/n/D.md'])

    // The comments take the place of the column beside the note; back leads to the note.
    router.setCover('right')
    router.setCover('comments')
    expect(history.state).toMatchObject({ cover: 'comments' })
    moved = back()
    history.back()
    await moved
    expect([router.cover, router.at, location.pathname]).toEqual(['', at + 1, '/s/abc/n/D.md'])

    // Renamed below the open files: closing them shows the new address.
    router.setCover('places')
    router.go('E.md', true)
    moved = back()
    router.setCover('')
    await moved
    expect([router.notePath, location.pathname]).toEqual(['E.md', '/s/abc/n/E.md'])
  })
})
