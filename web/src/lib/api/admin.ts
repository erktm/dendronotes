import { request } from './client'
import type { Group, Person, ShareRole, User } from './soma'

export interface AdminSoma {
  id: string
  name: string
  folder: string
  ownerId: number
  createdAt: string
  owner: Person
  members: number
  /** Groups the soma is shared with. */
  groups: number
  path: string
  bytes: number
  files: number
}

export interface Session {
  id: number
  userId: number
  username: string
  createdAt: string
  expiresAt: string
  seenAt: string
  ip: string
  userAgent: string
}

export interface AuditEntry {
  id: number
  at: string
  actorId: number
  actor: string
  action: string
  target: string
  detail: string
  ip: string
}

export interface ServerInfo {
  version: string
  goVersion: string
  platform: string
  startedAt: string
  uptime: string
  authMode: string
  counts: { users: number; somas: number; sessions: number; openSomas: number }
  open: { id: string; name: string; notes: number; streams: number; editing: number; ready: boolean }[]
  storage: { somasDir: string; somasBytes: number; somasFiles: number; dataDir: string; dataBytes: number }
  limits: { maxNoteBytes: number; maxUploadBytes: number }
  settings: Record<string, string>
  localLogin: boolean
  sso: SSOStatus | null
  ldap: LDAPStatus | null
  mail: MailStatus
}

/** What the admins set for everyone on the server. */
export interface ServerSettings {
  tutorials: boolean
}

export const setServerSettings = (s: Partial<ServerSettings>) => request<ServerSettings>('PUT', '/api/admin/settings', { body: s })

export interface MailStatus {
  enabled: boolean
  host?: string
  port?: number
  tls?: string
  from?: string
  /** Messages in the outbox. */
  waiting: number
  lastError?: string
  lastErrorAt?: string
  lastSentAt?: string
}

export interface SSOStatus {
  issuer: string
  clientId: string
  redirectUrl: string
  ready: boolean
  checkedAt: string
  error?: string
  logout: boolean
}

export interface LDAPSyncStatus {
  /** Empty: no sync in the background. */
  interval: string
  running: boolean
  lastRun?: string
  lastSuccess?: string
  accounts: number
  updated: number
  signedOut: number
  error?: string
}

export interface LDAPStatus {
  sync: LDAPSyncStatus
  url: string
  baseDN: string
  bindDN: string
  groupBaseDN: string
  ready: boolean
  /** Zero time until the first check has finished. */
  checkedAt: string
  error?: string
}

export interface NewUser {
  username: string
  displayName: string
  email: string
  /** May stay empty with a welcome e-mail: the person chooses it. */
  password: string
  role: 'admin' | 'user'
  sendWelcome?: boolean
}

export const users = () => request<{ users: User[] }>('GET', '/api/admin/users').then((r) => r.users)
/** The accounts with how many API tokens each has (by id; none: missing). */
export const usersWithTokens = () => request<{ users: User[]; tokens: Record<string, number> }>('GET', '/api/admin/users')
export const revokeUserTokens = (id: number) => request<{ revoked: number }>('DELETE', `/api/admin/users/${id}/tokens`)
/** Turns off an account's two-factor sign-in (lost phone and recovery codes). */
export const disableUserTwoFactor = (id: number) => request<{ ok: boolean }>('DELETE', `/api/admin/users/${id}/two-factor`)
export const createUser = (u: NewUser) => request<User>('POST', '/api/admin/users', { body: u })
export const updateUser = (id: number, body: Partial<Pick<User, 'displayName' | 'email' | 'role' | 'disabled'>>) =>
  request<User>('PATCH', `/api/admin/users/${id}`, { body })
export const setPassword = (id: number, password: string) =>
  request<{ ok: boolean }>('POST', `/api/admin/users/${id}/password`, { body: { password } })
export const deleteUser = (id: number, transferTo?: number) =>
  request<{ somas: number }>('DELETE', `/api/admin/users/${id}${transferTo ? `?transferTo=${transferTo}` : ''}`)
export const endUserSessions = (id: number) => request<{ ok: boolean }>('DELETE', `/api/admin/users/${id}/sessions`)

export const somas = () => request<{ somas: AdminSoma[] }>('GET', '/api/admin/somas').then((r) => r.somas)

export const groups = () => request<{ groups: Group[] }>('GET', '/api/admin/groups').then((r) => r.groups)
export const createGroup = (name: string) => request<Group>('POST', '/api/admin/groups', { body: { name } })
export const renameGroup = (id: number, name: string) => request<Group>('PATCH', `/api/admin/groups/${id}`, { body: { name } })
export const deleteGroup = (id: number) => request<{ id: number }>('DELETE', `/api/admin/groups/${id}`)
export interface GroupMembers {
  group: Group
  members: Person[]
}
export const groupMembers = (id: number) => request<GroupMembers>('GET', `/api/admin/groups/${id}/members`)
export const addGroupMember = (id: number, userId: number) =>
  request<GroupMembers>('PUT', `/api/admin/groups/${id}/members/${userId}`)
export const removeGroupMember = (id: number, userId: number) =>
  request<GroupMembers>('DELETE', `/api/admin/groups/${id}/members/${userId}`)
export interface NewSoma {
  name: string
  ownerId: number
  /** Shared with this group right away. */
  group?: { id: number; role: ShareRole }
}
export const createSoma = (s: NewSoma) => request<AdminSoma>('POST', '/api/admin/somas', { body: s })
export const transferSoma = (id: string, ownerId: number) =>
  request<{ id: string }>('PATCH', `/api/admin/somas/${encodeURIComponent(id)}`, { body: { ownerId } })
export const deleteSoma = (id: string) => request<{ id: string }>('DELETE', `/api/admin/somas/${encodeURIComponent(id)}`)

/** A deleted soma an admin can bring back. */
export interface DeletedSoma {
  id: string
  name: string
  folder: string
  originalFolder: string
  /** null when the owner's account is gone (choose another to restore). */
  owner: Person | null
  members: number
  groups: number
  createdAt: string
  deletedBy: Person | null
  deletedAt: string
}

export const deletedSomas = () => request<{ somas: DeletedSoma[] }>('GET', '/api/admin/somas/deleted').then((r) => r.somas)
export const restoreSoma = (id: string, ownerId?: number) =>
  request<{ id: string }>('POST', `/api/admin/somas/deleted/${encodeURIComponent(id)}/restore`, { body: ownerId ? { ownerId } : {} })
export const purgeSoma = (id: string) => request<{ id: string }>('DELETE', `/api/admin/somas/deleted/${encodeURIComponent(id)}`)

/** Where the backup of state.db and the histories downloads. */
export const backupURL = '/api/admin/backup'

export const sessions = () => request<{ sessions: Session[]; current: number }>('GET', '/api/admin/sessions')
export const endSession = (id: number) => request<{ ok: boolean }>('DELETE', `/api/admin/sessions/${id}`)

export const server = () => request<ServerInfo>('GET', '/api/admin/server')
export const checkSSO = () => request<SSOStatus>('POST', '/api/admin/sso/check')
export const checkLDAP = () => request<LDAPStatus>('POST', '/api/admin/ldap/check')
export const syncLDAP = () => request<LDAPSyncStatus>('POST', '/api/admin/ldap/sync')
export type BannerKind = 'info' | 'warning' | 'critical'
export type BannerAudience = 'everyone' | 'admins' | 'group'

/** What the administration sends for a new or changed banner. */
export interface BannerInput {
  message: string
  kind: BannerKind
  onLogin: boolean
  inApp: boolean
  audience: BannerAudience
  groupId?: number
  dismissible: boolean
  /** ISO times; null: from now on / until deleted. */
  startsAt: string | null
  endsAt: string | null
}

export interface Banner {
  id: number
  message: string
  kind: BannerKind
  onLogin: boolean
  inApp: boolean
  audience: BannerAudience
  groupId?: number
  groupName?: string
  dismissible: boolean
  /** Zero time (year 1) when open. */
  startsAt: string
  endsAt: string
  revision: number
  createdBy?: { id: number; username: string; displayName: string }
  createdAt: string
  updatedAt: string
}

export const banners = () => request<{ banners: Banner[] }>('GET', '/api/admin/banners').then((r) => r.banners)
export const createBanner = (b: BannerInput) => request<Banner>('POST', '/api/admin/banners', { body: b })
export const updateBanner = (id: number, b: BannerInput) => request<Banner>('PATCH', `/api/admin/banners/${id}`, { body: b })
export const deleteBanner = (id: number) => request<{ id: number }>('DELETE', `/api/admin/banners/${id}`)

/** Who a broadcast goes to: everyone, or groups and people together. */
export interface BroadcastAudience {
  everyone: boolean
  groups: number[]
  users: number[]
}
/** How many people it reaches, and who has no e-mail address. */
export interface BroadcastReach {
  recipients: number
  withoutAddress: string[]
}
export interface Broadcast {
  id: number
  subject: string
  message: string
  /** Names of groups and people when it was sent. */
  to: { everyone: boolean; groups: string[]; people: string[] }
  recipients: number
  /** Still in the outbox. */
  waiting: number
  /** Given up. */
  failed: number
  createdBy?: { id: number; username: string; displayName: string }
  createdAt: string
}

export const broadcasts = () => request<{ broadcasts: Broadcast[] }>('GET', '/api/admin/broadcasts').then((r) => r.broadcasts)
export const broadcastReach = (to: BroadcastAudience) => request<BroadcastReach>('POST', '/api/admin/broadcasts/recipients', { body: to })
export const sendBroadcast = (b: { subject: string; message: string; to: BroadcastAudience }) =>
  request<Broadcast>('POST', '/api/admin/broadcasts', { body: b })

/** Sends a test e-mail to the admin's own address at once. */
export const testMail = () => request<{ ok: boolean }>('POST', '/api/admin/mail/test')

export const audit = (before = 0, limit = 100) =>
  request<{ entries: AuditEntry[] }>('GET', `/api/admin/audit?limit=${limit}${before ? `&before=${before}` : ''}`).then((r) => r.entries)

/** "Nov 6, 2026, 10:24 AM" – English like the rest of the UI. */
const dateTime = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' })
export function formatDate(iso: string): string {
  const d = new Date(iso)
  return isNaN(d.getTime()) || d.getTime() <= 0 ? '' : dateTime.format(d)
}
