import { ApiError } from './api/client'
import { strings } from './strings'

/** A human-readable message for an error from the API. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return strings.errors.byCode[err.code] ?? strings.errors.withCode(err.code)
  return strings.errors.generic
}

/**
 * Why the sign-in page has nothing to offer: the server is out of reach,
 * something in between answered in its place (an error without the server's
 * JSON), or the server itself reports a problem.
 */
export function unreachableMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 0) return strings.auth.unreachableNetwork
    if (err.code === 'foreign_answer' || err.code.startsWith('http_')) return strings.auth.unreachableForeign
  }
  return errorMessage(err)
}
