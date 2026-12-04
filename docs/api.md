# API

All endpoints return JSON. Everything that works on a soma lives below
`/api/somas/{soma}/` (`{soma}` is the soma's id); paths inside the soma are soma-relative and
URL-encoded per segment. The full description is in [`openapi.yaml`](openapi.yaml),
which a test keeps in sync with the server.

| Method & path                           | Purpose                                              |
|-----------------------------------------|------------------------------------------------------|
| `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` | Session handling         |
| `GET /api/auth/banners`, `GET /api/me/banners`, `POST /api/me/banners/{id}/dismiss` | Banners on the sign-in page and in the app; closing one |
| `POST /api/auth/password/forgot`, `POST /api/auth/password/reset` | "Forgot password": a link by e-mail; setting a password with its token (also from welcome e-mails) |
| `POST /api/auth/signup`, `POST /api/auth/signup/confirm` | Sign up (with `DENDRONOTES_SIGNUP`): a link to confirm by e-mail, then the account with a first soma |
| `PATCH /api/me`, `POST /api/me/password` | Own profile (with the e-mail notifications) and password |
| `PUT /api/me/avatar`, `PUT`/`DELETE /api/me/avatar/photo`, `GET /api/users/{id}/avatar` | Profile picture: design, photo |
| `GET /api/somas`, `POST /api/somas`     | The account's somas; create one                      |
| `PATCH /api/somas/{soma}`, `DELETE /api/somas/{soma}` | Rename, hand over or delete a soma (owner) |
| `GET /api/somas/{soma}/tree`            | All visible files and folders, and the orders made by hand (`orders`) |
| `PUT /api/somas/{soma}/order`           | The order of a folder made by hand, for everyone: `{"folder": …, "names": […]}` (editor) |
| `GET`/`PUT /api/somas/{soma}/settings`  | The soma's settings for templates and daily notes: folders, name format, template (changing them: editor) |
| `POST /api/somas/{soma}/links`, `GET …/links/{id}` | The internal link of a file (everyone with access); where it points now |
| `GET`/`POST /api/somas/{soma}/shares`, `DELETE …/shares/{id}` | Public read-only links to notes and drawings (editor, no API tokens); the token is in the answer once |
| `GET /api/public/{token}`, `GET /api/public/{token}/files/{path}` | What a public link shows, without sign-in (limited per client address) |
| `GET /api/somas/{soma}/notes/{path}`    | Read a note (with `ETag`)                            |
| `PUT /api/somas/{soma}/notes/{path}`    | Save a note; requires `If-Match`, `412` on conflict  |
| `POST /api/somas/{soma}/notes/{path}`   | Create a note                                        |
| `POST /api/somas/{soma}/append/{path}`  | Quick capture: add an entry with date and time to the end of a note, which is created when missing (see below) |
| `POST /api/somas/{soma}/folders/{path}` | Create a folder                                      |
| `POST /api/somas/{soma}/move`           | Rename or move: `{"from": …, "to": …, "updateSynapses": true}` |
| `POST /api/somas/{soma}/copy`           | Copy into a folder of a soma where you are a contributor: `{"from": …, "soma": …, "to": …}` |
| `DELETE /api/somas/{soma}/entries/{path}` | Move a file or folder to `.trash/` in the soma     |
| `GET /api/somas/{soma}/trash`           | The trash; `POST …/trash/{path}` restores, `DELETE` deletes for good (owner) |
| `GET /api/somas/{soma}/history/{path}`  | Versions of a note; `GET …/versions/{id}`, `POST …/versions/{id}/restore` |
| `GET /api/somas/{soma}/export`          | The soma as a ZIP                                    |
| `GET /api/somas/{soma}/comments?path=`  | Comments on a note; `POST` adds one (or a reply), `PATCH`/`DELETE …/comments/{id}`, `POST …/{id}/resolve` |
| `GET /api/me/notifications`             | Mentions and replies; `POST …/read` marks them read  |
| `GET /api/somas/{soma}/drawings/{path}` | Read a drawing (`*.drawing.svg`, with `ETag`); `POST` creates an empty one, `PUT` saves (`If-Match`, `412` on conflict, checked SVG) |
| `GET /api/somas/{soma}/icons`           | The icon library with its sections and the server's; `POST` adds a picture (raw body, `?name=`, `?section=`), `POST …/icons/pack` a ZIP pack, `GET`/`PATCH`/`DELETE …/icons/{id}`, `…/icon-sections` to add, order, rename and delete sections |
| `GET /api/icons/{id}`                   | A picture of the server's icon library (everyone signed in) |
| `GET /api/somas/{soma}/files/{path}`    | Download a file (attachments, images, media)         |
| `POST /api/somas/{soma}/files/{path}`   | Upload a file (raw body; `?unique=1` avoids name clashes) |
| `GET /api/somas/{soma}/search?q=`       | Full-text search (words, "phrases", #tags)           |
| `GET /api/somas/{soma}/backlinks/{path}` | Notes with synapses to a note                       |
| `GET /api/somas/{soma}/mentions/{path}` | Notes that name a note as plain text without a synapse to it; `POST` turns one mention into a synapse (writer) |
| `GET /api/somas/{soma}/tags`            | All tags with their number of notes                  |
| `GET /api/somas/{soma}/tasks`          | All task items with due date and tags; `POST …/tasks/toggle` ticks one (`{"path", "line", "raw"}`) |
| `GET /api/somas/{soma}/graph`           | All notes and the synapses between them              |
| `GET /api/somas/{soma}/events`          | Live updates (Server-Sent Events)                    |
| `POST /api/somas/{soma}/collab/join`, `/leave`, `/push`, `/presence`; `GET …/collab/pull` | Editing together: open a note with the stream's id, send changes (CodeMirror change sets), cursors, catch up |
| `GET /api/somas/{soma}/members`         | Who has access (people and groups), with roles     |
| `PUT`, `DELETE /api/somas/{soma}/members/{id}` | Share with an account or change its role; take access away (owner) |
| `PUT`, `DELETE /api/somas/{soma}/groups/{id}` | Share with a group or change its role; take access away (owner) |
| `DELETE /api/somas/{soma}/membership`   | Leave a soma shared with you personally              |
| `GET /api/users/search?q=`              | Find people to share with (two characters or more)   |
| `GET /api/auth/methods`, `/api/auth/oidc/login`, `/api/auth/oidc/callback` | Sign-in options and the OpenID Connect flow |
| `/api/admin/users`, `/groups`, `/somas`, `/banners`, `/icons`, `/icon-sections`, `/sessions`, `/server`, `/sso/check`, `/mail/test`, `/audit` | Administration (admins only) |

**Personal API tokens** (profile → *API tokens*) let scripts use the API as their account:
"Read" tokens only read, "Read and write" tokens also change notes and files. No token manages
anything: administration, sharing, renaming or deleting somas, the account and its tokens
answer `403 token_not_allowed`. A token is shown once; only its hash is stored.

```bash
curl -H "Authorization: Bearer dn_…" https://notes.example.org/api/somas
```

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
