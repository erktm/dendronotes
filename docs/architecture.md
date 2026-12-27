# Architecture

This document describes how dendronotes is built: its parts, where data lives, how a request is
handled, how people edit together, and the decisions behind it. For using and running it see
the [user guide](guide.md) and [installation](installation.md).

## Goals and constraints

- **The notes stay plain files.** A soma is a folder of Markdown files that stays readable and
  editable with any other tool: Obsidian, an editor, git, a sync tool. dendronotes adds no
  syntax, no front matter and no sidecar files; everything it knows beyond the files lives in its
  own data folder.
- **One process, no external services.** A single Go binary with the web interface built in.
  SQLite (pure Go) for state and search; no database server, no message broker, no cache.
- **No external requests.** No CDNs, fonts or telemetry; images from other hosts are never
  loaded. It runs in an air gap.
- **Several people at once.** Accounts, sharing with roles, editing the same note together in
  real time, changes made on disk picked up live.
- **Secure by default.** Strict Content-Security-Policy, sanitized rendering, files only through
  a rooted file system API, access checked on every route.

## Context

```mermaid
flowchart LR
  user([People in a browser]) -->|HTTPS| proxy[Reverse proxy / ingress / gateway]
  proxy -->|HTTP :8080| app[dendronotes]
  app --> somas[(Somas folder<br/>plain Markdown files)]
  app --> data[(Data folder<br/>state.db · histories · indexes)]
  app -. optional .-> oidc[OpenID Connect provider<br/>e.g. Keycloak]
  app -. optional .-> ldap[Active Directory / LDAP]
  prom[Prometheus] -. optional, :9090 .-> app
  tools([Obsidian, editors, git, sync]) --> somas
```

The somas folder is shared with whatever else edits the files; dendronotes watches it and takes
over changes made elsewhere. The data folder belongs to dendronotes alone.

## Building blocks

```mermaid
flowchart TB
  subgraph browser[Browser]
    ui[Svelte 5 app<br/>state, views, CodeMirror editor,<br/>reading view, graph, drawings]
  end
  subgraph server[dendronotes process]
    http[internal/server<br/>routes · middleware · API handlers]
    auth[internal/auth · sso · ldap<br/>sign-in, sessions, tokens]
    store[internal/store<br/>state.db]
    mgr[internal/somas<br/>soma runtimes]
    subgraph rt[soma runtime, one per open soma]
      fs[internal/soma<br/>files via os.Root]
      idx[internal/index<br/>SQLite FTS5 cache]
      w[internal/watch<br/>file events + rescan]
      hub[internal/events<br/>live updates]
      collab[internal/collab<br/>live documents]
    end
    hist[internal/history<br/>versions of notes]
    mail[internal/mail<br/>templates, SMTP]
  end
  relay[(SMTP relay)]
  ui -- JSON / SSE --> http
  http --> auth --> store
  http --> mgr --> rt
  http --> hist
  http -- outbox in state.db --> mail --> relay
  collab --> fs
  w --> idx
  w --> hub
  collab --> hub
```

| Part | Responsibility |
|------|----------------|
| `cmd/dendronotes` | Commands: `serve`, `hash-password`, `reset-password`, `backup`, `healthcheck`, `version` |
| `internal/config` | Reads and checks every `DENDRONOTES_*` variable |
| `internal/server` | The route table with an access level per route, middleware, all API handlers, the embedded web interface |
| `internal/auth`, `internal/sso`, `internal/ldap` | Passwords (argon2id), two-factor sign-in, sessions, API tokens, rate limits; OpenID Connect; Active Directory / LDAP |
| `internal/totp`, `internal/qr` | Time-based one-time passwords (RFC 6238) and recovery codes; QR codes for authenticator apps |
| `internal/store` | `state.db`: accounts, sessions, somas, members and groups, comments, trash records, icon libraries, sort orders, links, sign-ups and settings, audit log, with versioned migrations |
| `internal/somas` | Opens a soma on first use (files, index, watcher, live updates, live documents) and closes it after 30 idle minutes |
| `internal/soma` | Every file operation, through Go's `os.Root`: paths cannot leave the soma, hidden entries are unreachable, writes are atomic |
| `internal/index` | Per soma: synapses, file references, tags and full-text search in SQLite FTS5; a cache, rebuilt when missing |
| `internal/mdparse`, `internal/relink` | Synapses, attachment references and tags of a note; rewriting them when notes or files move |
| `internal/collab` | Notes being edited: the document, the change sets that led to it, saving, three-way merge with changes from disk |
| `internal/history` | Earlier versions of notes, one SQLite database per soma |
| `internal/drawing`, `internal/attach`, `internal/avatar` | What may be stored: drawings and icons (SVG allow list), uploads (type allow list), profile photos (re-encoded) |
| `internal/watch`, `internal/events` | File system events and periodic rescans; fan-out of live updates to connected browsers |
| `internal/metrics`, `internal/backup` | Prometheus text on its own port; consistent ZIP copies of `state.db` and the histories |
| `internal/mail` | E-mail: messages from fixed templates (text and HTML), sent through an SMTP relay with STARTTLS or TLS |
| `web/` | The Svelte 5 single-page app, built with Vite and embedded into the binary |

## Data

| Where | What | Kind |
|-------|------|------|
| `SOMAS_DIR/<soma>/…` | The notes, attachments and drawings (`*.drawing.svg`) | Source of truth: plain files |
| `SOMAS_DIR/<soma>/.trash/` | Deleted files and folders (the place Obsidian uses too) | Files, records in `state.db` |
| `SOMAS_DIR/.trash/` | Deleted somas, until an admin restores or purges them | Files, records in `state.db` |
| `DATA_DIR/state.db` | Accounts, sessions (hashed), API tokens and password links (hashed), somas, members, groups, comments, notifications, trash records, icon libraries with their sections (per soma and for the server), sort orders of folders, the somas' settings for templates, daily notes and what they show, links to notes and drawings (public tokens hashed), sign-ups waiting for confirmation (tokens hashed), server settings, profile photos, e-mails waiting to be sent, broadcasts sent by e-mail, banners and who closed them, audit log | Not a cache: back it up |
| `DATA_DIR/history/<soma id>.db` | Earlier versions of notes | Not a cache: back it up |
| `DATA_DIR/index/<soma id>/index.db` | Synapses, file references, tags, full-text index | Cache: deleted, it is rebuilt |

`state.db` changes only through migrations appended to a list (`PRAGMA user_version`); before
migrating, the store copies the file. The index carries a schema version and is rebuilt when it
differs. dendronotes never creates folders in a soma on its own; the only folder it manages
there is `.trash`.

What dendronotes keeps about notes (history, comments, sort orders, links) follows them when
they are renamed, moved, trashed or restored. Moves made outside dendronotes, for example in
Obsidian, are recognized by the index when a note vanishes and one with the same content
appears in the same sync, and are followed the same way.

E-mails never hold up a request: handlers render a message and put it into the outbox table of
`state.db`; one worker hands the messages to the relay, retries with growing pauses and deletes
them once sent. A broadcast of the admins becomes one message per address, all of them put into
the outbox in one transaction and sent after everything else.

Every minute the worker also turns comment notifications that stayed unread for
`DENDRONOTES_MAIL_DIGEST_DELAY` into one e-mail per person and marks them as handled. Every 15
minutes it looks for accounts that asked for task reminders and whose morning (7:00 in their time
zone) has come without a run that day: it reads the open tasks with a date from the index of each
soma they may write in (each soma once per run; a closed one is opened and its index brought up to
date first) and mails those that became due soon or overdue. `task_reminders` remembers each task
(SHA-256 of path and text, without date) with its date and stage, so it is named once per stage;
entries older than 60 days go.

## A request

```mermaid
sequenceDiagram
  participant B as Browser
  participant M as Middleware
  participant A as Auth
  participant S as Soma access
  participant H as Handler
  B->>M: GET /api/somas/k3x…/notes/Plan.md
  M->>M: access log · panic recovery · security headers (CSP with nonce)
  M->>M: cross-origin protection (state-changing requests)
  M->>A: session cookie or API token
  A->>S: role of the account in this soma (personal or through groups)
  S-->>B: 404 if not a member · 403 if the role is too low
  S->>H: soma runtime (opened if needed)
  H->>H: path cleaned · file read through os.Root
  H-->>B: JSON (+ ETag)
```

Every route in `internal/server/api.go` names its access level: `public`, `signedIn`,
`adminOnly` or the lowest soma role it needs (viewer, writer, contributor, editor, owner). A
test calls every route as a non-member and with every role; another keeps
`docs/openapi.yaml` equal to the route table; a third decides for every route what API tokens
may do.

## Live updates and editing together

Each browser tab holds one event stream per soma (Server-Sent Events). Changes in the soma,
through dendronotes or on disk, reach it as `change` events, which only say *what* changed;
the tab then reloads what it shows.

Some networks hold a stream back until it ends: proxies or security software that pass on only
complete responses. When a tab gets no `hello` within eight seconds, it falls back to long
polling (`/api/somas/{soma}/poll`): one request after the other, each answered with the events
since the last one, or empty after 25 seconds. A polled stream is a subscriber like any other;
between two polls its events wait on the server, and it ends when nobody polls it for a minute.
The browser remembers the fallback for a week and polls at once.

A note that someone has open is a live document on the server: its text, its version and the
change sets (CodeMirror's format) that led there.

The properties form above a note (its YAML front matter) is part of this too: the browser
turns a change in the form into a text change of just that property
(`web/src/lib/frontmatter.ts`) and applies it to the editor's document like typing, so it
travels as an ordinary change set. The server never reads or writes properties.

```mermaid
sequenceDiagram
  participant A as Tab A
  participant S as Server (collab)
  participant B as Tab B
  participant D as Disk
  A->>S: join(note) → text, version
  B->>S: join(note) → text, version
  A->>S: push(version 7, changes)
  S->>S: check · apply → version 8
  S-->>B: collab event (changes 7→8)
  B->>S: push(version 7, changes) ✗ not based on 8
  B->>B: rebase on 7→8 (client side) · push(version 8, …)
  S->>D: save about 1 s after the last change (at the latest every 5 s), with the ETag
  D-->>S: file changed elsewhere → three-way merge, nothing dropped
```

- The server only validates and applies change sets; rebasing is the client's job
  (`@codemirror/collab`). Positions are UTF-16 code units on both sides; a shared catalog of
  change sets keeps the Go and the CodeMirror rules equal.
- Saving goes through `soma.WriteNote` with the ETag; a file changed meanwhile is merged
  (three-way), never overwritten. That includes a change arriving while the save is being
  written: the file is checked again after the slow flush, the new content takes its place by
  exchanging the two names in one step where the system can, and a file that changed in that
  moment is put back and merged. Every save is recorded in the history with its authors.
- Cursors, selections and changes go only to the tabs that joined that note.

Drawings are not live documents: the editor saves the whole file about a second after the last
change, guarded by the ETag, and asks before replacing someone else's version.

## The web interface

- **The window** (`Shell.svelte`) is a grid: the sidebar, and beside it the view in the middle with a
  list on its left and right. For a note these are its neighbors, for tasks, calendar, graph,
  drawings and the Admin Area what there is to choose from and the details. The lines between the
  columns are one SVG over them (`Wires.svelte`, geometry in `lib/wires.ts`), measured from where the
  rows and the synapses in the text stand.
- **Widths** of the columns, and which lists beside a note or a drawing are put away, are the
  reader's own (`lib/columns.ts`, kept in `localStorage`); the view in the middle always keeps the
  larger part. An open drawing starts without its list, and with the Fullscreen API it gets the
  whole screen (`layout.full`); where a browser has none, it fills the window.
- **Opening a note** changes everything in one step: the note on screen stays until the next one
  has loaded. A daily note that does not exist yet is a draft (`NoteSession.draft`) and becomes a
  file with the first change.
- **On phones** the same columns are pages to swipe. What lies over a note (sidebar, the pages
  beside it, the sheet with comments or headings, a drawing shown large) is an entry in the
  browser's history (`router.setCover`), so "back" closes it before it leaves the note.
- **Svelte 5** with state in classes (`app`, `NoteSession`, `DrawingDoc`), **CodeMirror 6** for
  the editor with live preview, Vim mode, comments and the cursors of others.
- **Rendering notes** goes only through `renderMarkdown` (markdown-it, then DOMPurify). Media
  load only from the soma's file API; embedded notes, drawings and comment marks are added
  without changing the sanitized HTML.
- **Drawings** are plain SVG files with the editable scene as JSON inside; the app draws them from
  the (re-checked) scene, never from the file's markup. The elements stay one flat list in
  stacking order: groups, locks and frames are fields of the elements (the groups an element
  belongs to, whether it is locked, the frame it lies in), and a frame always lies below what is
  in it. In a note a click shows a drawing large (`DrawingLightbox.svelte`): the same drawn scene,
  moved and scaled through its `viewBox`. The editor, the large view and the drawing code load on
  demand.
- **Synapse rules exist twice** (TypeScript for the editor, Go for backlinks, search and the
  graph) and share a test catalog, as do attachment references and the drawing file format.
- **Unlinked mentions** come from the server: the full-text index finds notes containing a
  note's title or aliases as a phrase, `mdparse.FindMentions` keeps whole words outside code,
  synapses and links (found with the same expressions as synapses), and notes among the
  backlinks are left out. Linking one is a write like a restore: pending edits are saved first,
  the line is compared with the one the client saw, the file is written with its ETag, and the
  history and the index follow.
- **Tasks** come from the server's index (`GET …/tasks`). One store (`lib/state/tasks.svelte.ts`)
  holds them for the open soma and loads them again after change events; the task list, the
  calendar (loaded on demand) and the count in the sidebar read it, and ticking goes through it.
  The stages (overdue, today, due within 3 days, later) are worked out in `lib/tasks.ts` against
  the local day, which moves on at midnight; the editor and the reading view mark dates with them.
  The label of a task (text without date and `#task`) exists in TypeScript and Go with a shared
  test catalog, like synapses. Each soma can switch off tasks and calendar, and the admins the
  tutorials for the whole server: the app then hides the ways to them, while the API stays as it
  is.
- All texts are in `web/src/lib/strings.ts` (English). Colors come only from design tokens, with
  eight palettes, each light, dark and for OLED screens. What grows behind the app is in
  `lib/living`: `growth.ts` draws it from the time each tree has, `stage.ts` runs it on a canvas
  behind the app and `Living.svelte` tells it about the mouse, writing and the notes.
- **Offline** comes from a service worker (`web/src/sw.ts`, built as `sw.js` with the list of
  hashed assets). It keeps the app shell, and the answers of the account (`/api/auth/me`, the
  somas, trees, notes and files fetched lately) in one cache that belongs to that account: it
  answers from there only when the network fails, marks such answers, and empties the cache on
  sign-out, a `401` or another account. Quick capture is a share target in the manifest
  (`/share`) and the append route; captures made offline wait in `localStorage` per account.
- **Out of reach.** Every request goes through `request` in `lib/api/client.ts`, which tells three
  cases apart: no answer, an answer of the server (also an error with its code), and a page that
  something in between sent in its place (a success that is not JSON). The first and the last
  count as offline (`lib/state/connectivity.svelte.ts`). At the start, `/api/auth/me` decides
  whether someone is signed in. When it or `/api/auth/methods` gets no answer of the server, the
  sign-in page says so and offers a reload, because the page can come from the service worker's
  cache while the server cannot be reached.

## Security

The short version; details are in [security](security.md):

- **Isolation of files**: every file access goes through `os.Root`; `..`, absolute paths and
  symlinks leaving the soma fail at the kernel-level lookup. Hidden entries are unreachable.
- **Access**: non-members get 404 (a soma's existence is not revealed), a too low role 403;
  admins have no implicit access to other people's somas.
- **Browser**: strict CSP with per-response nonce, no inline scripts or style attributes,
  sanitized Markdown, cross-origin state changes refused, cookies `HttpOnly`, `SameSite=Strict`,
  `__Host-` prefixed over HTTPS.
- **Accounts**: argon2id passwords, rate-limited sign-in, sessions and API tokens stored only as
  SHA-256 hashes; OpenID Connect with PKCE, state and nonce; LDAP over TLS only.
- **Content checks**: uploads by type allow list and content sniffing; drawings and SVG icons by
  an element and attribute allow list; profile photos and PNG icons decoded and encoded anew.
- **Supply chain**: dependencies pinned and vendored, reproducible image builds, an SBOM and
  vulnerability statements (VEX) with every release.

## Deployment

The same binary runs everywhere:

- **Binary**: on a server (systemd) or a desktop, behind a reverse proxy for TLS.
- **Container**: distroless, non-root (UID 65532), read-only root file system; built
  reproducibly (same source, same digest) for linux/amd64 and linux/arm64.
- **Kubernetes**: the Helm chart, one pod with `Recreate` (dendronotes is the only writer of its
  files), two volumes, a Secret, Ingress or Gateway API route.

dendronotes is a single writer by design: one process owns the somas and the databases. It does
not scale out; it scales up, and a soma that nobody uses costs nothing (it is closed after 30
idle minutes).

## Decisions

| Decision | Why |
|----------|-----|
| Files as the source of truth, everything else in an own data folder | Notes outlive the application; other tools keep working on them |
| SQLite as pure Go (ncruces/go-sqlite3, translated from SQLite's WebAssembly build) for state, history and search | One process, no database server, no cgo, so it cross-compiles to every platform |
| The search index is a cache | It can always be rebuilt from the files, so it needs no backup and no migrations |
| Live editing with change sets and server-side validation only | Simple, deterministic server; CodeMirror's collab protocol does the rebasing |
| Server-Sent Events instead of WebSockets | Plain HTTP, works through proxies, reconnects by itself |
| Roles checked on every route, listed in one table | One place to read and test who may do what |
| No external requests, vendored dependencies | Privacy, reproducibility, air gaps |
| Drawings as SVG with the scene inside | Every image viewer shows them; dendronotes edits them; no extra files |

## Code layout

```
cmd/dendronotes/   entry point: serve, hash-password, reset-password, backup, healthcheck, version
internal/config/   read and validate DENDRONOTES_* environment variables
internal/soma/     soma access exclusively through os.Root (tree, notes, move, trash)
internal/mdparse/  synapses and tags of a note (same rules as web/src/lib/synapses.ts)
internal/store/    state.db: accounts, sessions, avatars, somas and members, audit log (versioned migrations)
internal/avatar/   checks uploaded profile photos and encodes them anew (square PNG, no metadata)
internal/drawing/  checks drawings (*.drawing.svg) and SVG icons against an allow list; PNG icons anew
internal/somas/    soma manager: opens somas on demand (index, watcher, live updates), closes idle ones
internal/collab/   editing together: live documents, change sets (UTF-16), saving, 3-way merge
internal/index/    SQLite cache per soma: versions, synapses, tags, full-text search
internal/history/  earlier versions of notes, one SQLite database per soma (not a cache)
internal/backup/   consistent copies of state.db and the histories as a ZIP
internal/metrics/  Prometheus metrics on a port of their own
internal/mail/     e-mail templates (text and HTML), MIME messages, the SMTP client
internal/watch/    file system events (fsnotify) for changes made outside dendronotes
internal/events/   fan-out of live updates to connected browsers
internal/relink/   rewrites synapses when notes are renamed or moved
internal/attach/   which files may be uploaded (type allow list, content check) and how they are served
internal/auth/     sign-in (argon2id, two-factor codes, OIDC accounts, proxy header), sessions, rate limits, first admin
internal/totp/     time-based one-time passwords (RFC 6238), otpauth:// addresses, recovery codes
internal/qr/       QR codes (byte mode, level M) for authenticator apps, without dependencies
internal/sso/      OpenID Connect client: discovery, PKCE, ID token checks, groups
internal/ldap/     Active Directory / LDAP: service-account search, bind, nested groups
internal/clientip/ client address behind trusted proxies
internal/httpx/    JSON helpers
internal/server/   route table with access levels, API and admin handlers, middleware (CSP with nonce,
                   logging, recovery), health, assets
web/               Svelte 5 frontend (Vite), embedded into the binary via go:embed
  src/lib/editor/  CodeMirror 6 setup, live preview, synapse syntax
  src/lib/drawing/ drawings: scene, courses of lines (path.ts), SVG file format, sketchy strokes, rendering, editor state
  src/lib/living/  what grows behind the app
  src/lib/state/   state of the app, the open note, tasks, layout, connection and settings
  src/lib/         Markdown rendering + sanitizing, synapse resolution, UI strings
  src/components/  the views, lists and dialogs
  src/styles/      design tokens (light, dark, OLED; eight colors) and shared styles
docs/              guides, architecture, API description (openapi.yaml)
deploy/helm/       the Helm chart
scripts/           SBOM and VEX generation
security/          the software bill of materials and vulnerability statements of a release
```
