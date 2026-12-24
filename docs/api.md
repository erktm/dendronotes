# API

Everything that works on a soma lives below `/api/somas/{soma}/` (`{soma}` is the soma's id, also
in the address bar of the app: `/s/{soma}/…`); paths inside the soma are soma-relative and
URL-encoded per segment. The full description is in [`openapi.yaml`](openapi.yaml), which a test
keeps in sync with the server; this page is the overview.

- [Requests and answers](#requests-and-answers), [errors](#errors), [API tokens](#api-tokens)
- [Endpoints](#endpoints)
- [Quick capture](#quick-capture), with [a shortcut for iPhone and iPad](#a-shortcut-for-iphone-and-ipad)

## Requests and answers

- Requests with a body send JSON (`Content-Type: application/json`), uploads the file itself.
  Answers are JSON, except files, pictures, ZIP downloads and the event stream. A web page in
  place of the JSON did not come from dendronotes but from something in between, such as a proxy
  or a network filter.
- Browsers sign in with a session cookie, and requests that change something must come from the
  same origin. Scripts use an [API token](#api-tokens).
- Notes and drawings come with an `ETag`. Saving sends it back as `If-Match`: without it the
  answer is `428`, and when the file changed in the meantime `412` with the current `etag`.
  Nothing is overwritten silently.

## Errors

Errors carry a stable, machine-readable code: `{"error": "not_found"}`. The status says what kind
it is:

| Status | Meaning |
|--------|---------|
| `400` | The request is not valid; the code says why (`invalid_path`, `weak_password`, …) |
| `401` | Not signed in, or the session or token has ended |
| `403` | Signed in, but the role is too low (`forbidden`), a token may not do this (`token_not_allowed`), or the request came from another origin (`cross_origin_request`) |
| `404` | It does not exist, or the account has no access to the soma |
| `409` | It clashes with something that exists or just changed (`exists`, `task_changed`, `busy`) |
| `412`, `428` | The file changed since it was read; `If-Match` is missing |
| `413`, `415` | Too large; a type that is not allowed |
| `429` | Too many attempts; wait for `Retry-After` seconds (also `retryAfter` in the answer) |
| `503` | Starting, shutting down (`shutting_down`) or the directory cannot be reached (`directory_unavailable`) |

## API tokens

Personal API tokens (profile → *API tokens*) let scripts use the API as their account:
"Read" tokens only read, "Read and write" tokens also change notes and files. No token manages
anything: the Admin Area, sharing, renaming or deleting somas, the account and its tokens
answer `403 token_not_allowed`. A token is shown once; only its hash is stored.

```bash
curl -H "Authorization: Bearer dn_…" https://notes.example.org/api/somas
```

A token may expire after a number of days; an account has at most 20. Revoking it in the profile
ends it at once.

## Endpoints

Below, `…` stands for `/api/somas/{soma}`. The role in brackets is the lowest one that may do it;
without one, reading needs *viewer*.

### Signing in

| Method and path | Purpose |
|-----------------|---------|
| `GET /api/auth/methods` | Which ways to sign in the server offers (public) |
| `POST /api/auth/login`, `POST /api/auth/login/code` | Sign in with a password; with two-factor sign-in, then the code |
| `GET /api/auth/oidc/login`, `GET /api/auth/oidc/callback` | The OpenID Connect flow |
| `GET /api/auth/me`, `POST /api/auth/logout` | Who is signed in; sign out |
| `POST /api/auth/password/forgot`, `POST /api/auth/password/reset` | "Forgot password": a link by e-mail; setting a password with its token (also from welcome e-mails) |
| `POST /api/auth/signup`, `POST /api/auth/signup/confirm` | Sign up (with `DENDRONOTES_SIGNUP`): a link to confirm by e-mail, then the account with a first soma |
| `GET /api/auth/banners` | Banners on the sign-in page |

### The own account

| Method and path | Purpose |
|-----------------|---------|
| `PATCH /api/me`, `POST /api/me/password` | Profile (with the e-mail notifications) and password |
| `GET /api/me/two-factor`, `POST /api/me/two-factor/setup`, `/enable`, `/disable`, `/recovery-codes` | Two-factor sign-in |
| `GET`/`POST /api/me/tokens`, `DELETE /api/me/tokens/{id}` | API tokens |
| `PUT /api/me/avatar`, `PUT`/`DELETE /api/me/avatar/photo`, `GET /api/users/{id}/avatar` | Profile picture: design, photo |
| `GET /api/me/notifications`, `POST /api/me/notifications/read` | Mentions and replies; mark them read |
| `GET /api/me/banners`, `POST /api/me/banners/{id}/dismiss` | Banners in the app; close one |

### Somas and sharing

| Method and path | Purpose |
|-----------------|---------|
| `GET /api/somas`, `POST /api/somas` | The account's somas; create one |
| `PATCH …`, `DELETE …` | Rename, hand over or delete a soma (owner) |
| `GET …/settings`, `PUT …/settings` | Templates and daily notes: folders, name format, template; whether the soma shows tasks and calendar (changing: editor) |
| `GET …/members` | Who has access (people and groups), with roles |
| `PUT`/`DELETE …/members/{id}`, `PUT`/`DELETE …/groups/{id}` | Share with an account or a group, change its role, take access away (owner) |
| `DELETE …/membership` | Leave a soma shared with you personally |
| `GET …/people` | People who can be mentioned in comments |
| `GET /api/users/search?q=` | Find people to share with (two characters or more) |
| `GET …/export` | The soma as a ZIP |

### Notes, files and folders

| Method and path | Purpose |
|-----------------|---------|
| `GET …/tree` | All visible files and folders, and the orders made by hand (`orders`) |
| `PUT …/order` | The order of a folder made by hand, for everyone: `{"folder": …, "names": […]}` (editor) |
| `GET`/`PUT`/`POST …/notes/{path}` | Read a note; save it with `If-Match` (writer); create it (contributor) |
| `POST …/append/{path}` | [Quick capture](#quick-capture): add an entry to the end of a note (writer; contributor when the note is missing) |
| `POST …/folders/{path}` | Create a folder (contributor) |
| `GET …/files/{path}`, `POST …/files/{path}` | Download a file; upload one (contributor; raw body, `?unique=1` avoids name clashes) |
| `POST …/move` | Rename or move: `{"from": …, "to": …, "updateSynapses": true}` (editor) |
| `POST …/copy` | Copy into a folder of a soma where you are a contributor: `{"from": …, "soma": …, "to": …}` |
| `DELETE …/entries/{path}` | Move a file or folder to the trash (editor) |
| `GET …/trash`, `GET`/`POST`/`DELETE …/trash/{path}`, `DELETE …/trash` | The trash, an entry in it, restoring it (editor); deleting it or everything for good (owner) |
| `GET …/history/{path}`, `GET …/versions/{id}`, `POST …/versions/{id}/restore` | Versions of a note; read one, bring it back (writer) |

### Drawings and icons

| Method and path | Purpose |
|-----------------|---------|
| `GET`/`POST`/`PUT …/drawings/{path}` | Read a drawing (`*.drawing.svg`); create an empty one (contributor); save it with `If-Match` (writer; checked SVG) |
| `GET …/icons`, `GET …/icons/{id}` | The icon library with its sections, and the server's; one picture |
| `POST …/icons`, `POST …/icons/pack`, `PATCH`/`DELETE …/icons/{id}` | Add a picture (raw body, `?name=`, `?section=`) or a ZIP pack, move one (contributor); delete one (whoever added it, or an editor) |
| `POST …/icon-sections`, `PUT …/icon-sections/order`, `PATCH`/`DELETE …/icon-sections/{id}` | Add, order and rename sections (contributor); delete them with their icons (editor) |
| `GET /api/icons/{id}` | A picture of the server's icon library (everyone signed in) |

### Links

| Method and path | Purpose |
|-----------------|---------|
| `POST …/links`, `GET …/links/{id}` | The internal link of a file (everyone with access); where it points now |
| `GET`/`POST …/shares`, `DELETE …/shares/{id}` | Public read-only links to notes and drawings (editor, no API tokens); the token is in the answer once |
| `GET /api/public/{token}`, `GET /api/public/{token}/files/{path}` | What a public link shows, without sign-in (limited per client address) |

### Search, synapses, tasks and comments

| Method and path | Purpose |
|-----------------|---------|
| `GET …/search?q=`, `GET …/tags` | Full-text search (words, "phrases", #tags); all tags with their number of notes |
| `GET …/backlinks/{path}` | Notes with synapses to a note |
| `GET …/mentions/{path}`, `POST …/mentions/{path}` | Notes that name a note as plain text without a synapse to it; turn one mention into a synapse (writer) |
| `GET …/graph` | All notes and drawings, the synapses and the embeds between them |
| `GET …/tasks`, `POST …/tasks`, `POST …/tasks/toggle` | All task items with due date and tags; add one, tick one (`{"path", "line", "raw"}`) (writer) |
| `GET …/comments?path=`, `POST …/comments` | Comments on a note; add one or a reply |
| `PATCH`/`DELETE …/comments/{id}`, `POST …/comments/{id}/resolve` | Change or delete a comment (its author; editors delete any); mark a thread as done (writer) |

### Live updates and editing together

| Method and path | Purpose |
|-----------------|---------|
| `GET …/events` | Live updates (Server-Sent Events) |
| `GET …/poll` | The same events by long polling, where a network holds the stream back |
| `POST …/collab/join`, `/leave`, `/push`, `/presence`, `GET …/collab/pull` | Open a note with the stream's id, send changes (CodeMirror change sets) and cursors, catch up |

### Admin Area (admins only)

| Path below `/api/admin` | Purpose |
|-------------------------|---------|
| `/users`, `/groups`, `/sessions` | Accounts with passwords, sessions, tokens and two-factor sign-in; groups and members; who is signed in |
| `/somas`, `/somas/deleted` | Every soma; deleted ones to restore or purge |
| `/banners`, `/icons`, `/icon-sections` | Banners; the icon library for everyone |
| `/broadcasts`, `/broadcasts/recipients` | Messages by e-mail to everyone, groups or people (`{"subject", "message", "to"}`); how many an audience reaches |
| `/server`, `/audit`, `/backup` | State and configuration; the audit log; a backup as a ZIP |
| `/settings` | What applies to everyone: whether the app offers its tutorials |
| `/sso/check`, `/ldap/check`, `/ldap/sync`, `/mail/test` | Check the provider and the directory, sync the directory now, send a test e-mail |

`GET /healthz` and `GET /readyz` answer without signing in; see
[installation](installation.md#health).

## Quick capture

`POST /api/somas/{soma}/append/{path}` adds one list entry to the end of a note: the date and
time, then the title as a link to the URL, then the text with every further line indented.
At least one of `text`, `title` and `url` is needed; together they may be up to 256 KB.

```json
{"text": "Read this later", "title": "Soil guide", "url": "https://example.org/soil", "time": "2026-12-04T14:56:00+01:00"}
```

```markdown
- 2026-12-04 14:56 [Soil guide](<https://example.org/soil>)
  Read this later
```

`time` (RFC 3339) is when it was captured; its offset decides the time zone of the stamp.
Without it the server's clock and time zone are used. Adding to an existing note needs the role
*Can write* and answers `200`; a missing note is created (with its folders), which needs *Can
add* and answers `201`. Both answer `{"path": …, "created": …}`. Someone who has the note open
gets the entry as a live change; the history records it like any save. Errors: `400
text_required` or `invalid_time`, `403 forbidden` (creating without *Can add*), `415` for a
path that is not a note, `409 busy` when the note kept changing during five attempts. A
"Read and write" API token may use it.

```bash
curl -H "Authorization: Bearer dn_…" -H "Content-Type: application/json" \
  -d '{"text": "Buy carrot seeds"}' \
  https://notes.example.org/api/somas/SOMA_ID/append/Inbox.md
```

The soma's id is in the address bar of the app: `/s/SOMA_ID/…`. Paths are URL-encoded per
segment, for example `Capture/My%20inbox.md`.

### A shortcut for iPhone and iPad

Safari does not offer installed web apps in its share menu, so on iOS and iPadOS a shortcut
sends what you share to the inbox:

1. Create a token: profile → *API tokens*, permission "Read and write". Copy it; it is shown
   once.
2. In the Shortcuts app create a shortcut named, say, *To dendronotes*. Under its details (ⓘ)
   turn on *Show in Share Sheet*.
3. At the top set the input: *Receive* **Text** and **URLs** from the *Share Sheet*; *If
   there's no input*: **Ask For** Text (so the shortcut also works from the home screen).
4. Add *Format Date*: date *Current Date*, format **ISO 8601**, with time.
5. Add *Get Contents of URL*:
   - URL: `https://notes.example.org/api/somas/SOMA_ID/append/Inbox.md`
   - Method: **POST**
   - Headers: `Authorization` with the value `Bearer dn_…` (your token)
   - Request Body: **JSON**, with the text fields `text` set to *Shortcut Input* and `time` set
     to *Formatted Date*
6. Optionally add *Show Notification* with "Added to the inbox".

Share a page from Safari or text from any app and pick *To dendronotes*: the entry appears in
the note with the link or the text. The token reads and changes notes and files but manages
nothing; revoke it in the profile if the device gets lost.
