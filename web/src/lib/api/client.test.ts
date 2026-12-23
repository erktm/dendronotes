import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, request } from './client'
import { OFFLINE_HEADER } from '../offline/cache'
import { connectivity } from '../state/connectivity.svelte'
import { errorMessage, unreachableMessage } from '../errors'
import { strings } from '../strings'

function answer(body: string | null, init: ResponseInit = {}) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(body, init)))
}

async function failure(p: Promise<unknown>): Promise<ApiError> {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  )
  expect(err).toBeInstanceOf(ApiError)
  return err as ApiError
}

afterEach(() => {
  vi.unstubAllGlobals()
  connectivity.reached(true)
})

describe('request', () => {
  it('returns the JSON of an answer and nothing for an empty one', async () => {
    answer('{"local":true}')
    expect(await request('GET', '/api/auth/methods')).toEqual({ local: true })
    answer(null, { status: 204 })
    expect(await request('DELETE', '/api/x')).toBeUndefined()
    expect(connectivity.unreachable).toBe(false)
  })

  it('takes a page sent as a success for the answer of something in between', async () => {
    answer('<!doctype html><title>Blocked</title>', { status: 200, headers: { 'Content-Type': 'text/html' } })
    const err = await failure(request('GET', '/api/auth/methods'))
    expect([err.status, err.code]).toEqual([200, 'foreign_answer'])
    expect(connectivity.unreachable).toBe(true)
    // The next answer of the server itself ends that.
    answer('{}')
    await request('GET', '/api/auth/methods')
    expect(connectivity.unreachable).toBe(false)
  })

  it('keeps the codes of the server’s errors', async () => {
    answer('{"error":"shutting_down"}', { status: 503 })
    expect((await failure(request('GET', '/api/x'))).code).toBe('shutting_down')
    expect(connectivity.unreachable).toBe(false)
    answer('<h1>Forbidden</h1>', { status: 403 })
    expect((await failure(request('GET', '/api/x'))).code).toBe('http_403')
  })

  it('knows when the service worker answered from what it kept', async () => {
    answer('{}', { headers: { [OFFLINE_HEADER]: '1' } })
    await request('GET', '/api/auth/me')
    expect(connectivity.unreachable).toBe(true)
  })

  it('counts a request that timed out as not reaching the server, but not an aborted one', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new DOMException('', 'TimeoutError'))))
    const err = await failure(request('GET', '/api/auth/methods'))
    expect([err.status, err.code]).toEqual([0, 'network'])
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new DOMException('', 'AbortError'))))
    await expect(request('GET', '/api/x')).rejects.toBeInstanceOf(DOMException)
  })
})

describe('unreachableMessage', () => {
  it('tells a missing connection, an answer from in between and a problem of the server apart', () => {
    expect(unreachableMessage(new ApiError(0, 'network'))).toBe(strings.auth.unreachableNetwork)
    expect(unreachableMessage(new ApiError(200, 'foreign_answer'))).toBe(strings.auth.unreachableForeign)
    expect(unreachableMessage(new ApiError(403, 'http_403'))).toBe(strings.auth.unreachableForeign)
    const down = new ApiError(503, 'shutting_down')
    expect(unreachableMessage(down)).toBe(errorMessage(down))
    expect(unreachableMessage(new Error('x'))).toBe(strings.errors.generic)
  })
})
