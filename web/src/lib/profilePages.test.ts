import { expect, it } from 'vitest'
import { profilePages } from './profilePages'

it('offers the pages an account can use', () => {
  expect(profilePages({ source: 'local' }, true)).toEqual(['picture', 'account', 'mail', 'security', 'tokens'])
  expect(profilePages({ source: 'local' }, false)).toEqual(['picture', 'account', 'security', 'tokens'])
  // Single sign-on and directory accounts have no password here.
  expect(profilePages({ source: 'oidc' }, true)).toEqual(['picture', 'account', 'mail', 'tokens'])
  expect(profilePages({ source: 'ldap' }, false)).toEqual(['picture', 'account', 'tokens'])
})
