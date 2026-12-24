// The pages of the profile: the menu behind the own picture lists them, the
// dialog shows one at a time.
import type { User } from './api/soma'
import type { IconName } from '../components/Icon.svelte'

export type ProfilePage = 'picture' | 'account' | 'mail' | 'security' | 'tokens'

export const PROFILE_ICONS: Record<ProfilePage, IconName> = {
  picture: 'face',
  account: 'user',
  mail: 'bell',
  security: 'lock',
  tokens: 'key',
}

/** What there is for this account: e-mails only with a mail server, a password only for local ones. */
export function profilePages(user: Pick<User, 'source'>, mail: boolean): ProfilePage[] {
  const all: ProfilePage[] = ['picture', 'account', 'mail', 'security', 'tokens']
  return all.filter((p) => (p === 'mail' ? mail : p === 'security' ? user.source === 'local' : true))
}
