import { describe, expect, it } from 'vitest'
import { classify, keep, keepOnlySomas, keyOf, MAX_FILE_BYTES, MAX_NOTES, noteKey, trim } from './cache'

/** Just enough of the Cache API: entries in the order they were put. */
class FakeCache {
  entries = new Map<string, Response>()
  async put(key: string, res: Response) {
    this.entries.delete(key)
    this.entries.set(key, res)
  }
  async delete(key: string | Request) {
    return this.entries.delete(typeof key === 'string' ? key : keyOf(key.url))
  }
  async match(key: string) {
    return this.entries.get(key)?.clone()
  }
  async keys() {
    return [...this.entries.keys()].map((k) => ({ url: `https://notes.test${k}` }) as Request)
  }
}
const asCache = (c: FakeCache) => c as unknown as Cache

describe('offline cache', () => {
  it('keeps only what reading needs', () => {
    expect(classify('/api/auth/me')).toBe('me')
    expect(classify('/api/somas')).toBe('somas')
    expect(classify('/api/somas/k3x/tree')).toBe('tree')
    expect(classify('/api/somas/k3x/notes/Plans/Idea.md')).toBe('note')
    expect(classify('/api/somas/k3x/files/photo.png')).toBe('file')
    expect(classify('/api/somas/k3x/drawings/Plan.drawing.svg')).toBe('file')
    for (const p of ['/api/somas/k3x/tree/x', '/api/somas/k3x/notes', '/api/somas/k3x/search', '/api/somas/k3x/export', '/api/me/tokens', '/api/admin/users', '/api/public/t/files/a.png']) {
      expect(classify(p)).toBeNull()
    }
    expect(noteKey('k3x', 'Plans/Big idea#1.md')).toBe('/api/somas/k3x/notes/Plans/Big%20idea%231.md')
    expect(keyOf('https://notes.test/api/somas/k3x/files/a.png?v=2')).toBe('/api/somas/k3x/files/a.png?v=2')
  })

  it('drops the least recently used notes and attachments beyond the limits', async () => {
    const c = new FakeCache()
    for (let i = 0; i < MAX_NOTES + 3; i++) await keep(asCache(c), noteKey('s', `n${i}.md`), new Response('{}'))
    // Opening n0 again makes it the most recent one.
    await keep(asCache(c), noteKey('s', 'n0.md'), new Response('{}'))
    await keep(asCache(c), '/api/somas/s/files/huge.bin', new Response(new Uint8Array(MAX_FILE_BYTES + 1)))
    // 12 × 9 MiB is over the 100 MiB for all attachments: the oldest one goes.
    const big = new Uint8Array(9 << 20)
    for (let i = 0; i < 12; i++) await keep(asCache(c), `/api/somas/s/files/f${i}.png`, new Response(big))
    await trim(asCache(c))
    const keys = [...c.entries.keys()]
    expect(keys.filter((k) => k.includes('/notes/'))).toHaveLength(MAX_NOTES)
    expect(keys).toContain(noteKey('s', 'n0.md'))
    expect(keys).not.toContain(noteKey('s', 'n1.md'))
    expect(keys.filter((k) => k.includes('/files/'))).toEqual(Array.from({ length: 11 }, (_, i) => `/api/somas/s/files/f${i + 1}.png`))
    expect(c.entries.get('/api/somas/s/files/f11.png')?.headers.get('X-Dendronotes-Kept')).toBeTruthy()
  })

  it('forgets somas the account can no longer open', async () => {
    const c = new FakeCache()
    for (const k of ['/api/somas', '/api/somas/keep/tree', '/api/somas/gone/tree', '/api/somas/gone/notes/a.md']) await c.put(k, new Response('x'))
    await keepOnlySomas(asCache(c), new Set(['keep']))
    expect([...c.entries.keys()]).toEqual(['/api/somas', '/api/somas/keep/tree'])
  })
})
