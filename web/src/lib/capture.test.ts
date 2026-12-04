import { describe, expect, it } from 'vitest'
import { inboxPath, localTime, readShare } from './capture'

describe('quick capture', () => {
  it('reads what the share target passes', () => {
    const at = new Date(2026, 11, 3, 14, 5, 9)
    expect(readShare('/share', '?title=Soil%20guide&text=+Read+later+&url=https%3A%2F%2Fexample.org', at)).toEqual({
      title: 'Soil guide',
      text: 'Read later',
      url: 'https://example.org',
      time: localTime(at),
    })
    expect(readShare('/share', '?title=&text=%20', at)).toBeNull()
    expect(readShare('/s/abc', '?text=x', at)).toBeNull()
  })

  it('writes local times with the offset', () => {
    const d = new Date(2026, 11, 3, 4, 5, 6)
    const t = localTime(d)
    expect(t).toMatch(/^2026-12-03T04:05:06[+-]\d\d:\d\d$/)
    expect(new Date(t).getTime()).toBe(d.getTime())
  })

  it('turns the setting into a note path', () => {
    expect(inboxPath('')).toBe('Inbox.md')
    expect(inboxPath('  ')).toBe('Inbox.md')
    expect(inboxPath('Inbox')).toBe('Inbox.md')
    expect(inboxPath('/Capture//Phone ')).toBe('Capture/Phone.md')
    expect(inboxPath('Journal/Inbox.txt')).toBe('Journal/Inbox.txt')
    expect(inboxPath('.trash/Inbox')).toBeNull()
    expect(inboxPath('a:b')).toBeNull()
  })
})
