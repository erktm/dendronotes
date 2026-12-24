<p align="center">
  <img src="docs/assets/logo.svg" width="96" height="96" alt="dendronotes logo">
</p>

<h1 align="center">dendronotes</h1>

Self-hosted Markdown notes for one person or a team. Your notes stay plain `.md` files in
folders, the **somas**, readable and editable with any other tool; dendronotes adds editing
together in real time, synapses between notes with backlinks and a graph, full-text search,
drawings, comments, a history of every note, and sharing with people and groups.

One program, no database server, no external requests: it runs as a binary, a container or in
Kubernetes, also in an air gap.

<p align="center">
  <img src="docs/assets/screenshots/editor.png" width="900" alt="A note in the editor between its neighbors: the notes that lead to it on the left, the ones it leads to on the right, joined by lines; in the note synapses, an embedded drawing and tasks with due dates">
</p>

## Features

- **A quiet window**: the note in the middle, its neighbors beside it, everything else one key away
  (`⌘K`). On a phone the columns become pages to swipe.
- **Editor** with live preview, optional Vim key bindings and a reading view; tasks, tables,
  code with syntax highlighting, Mermaid diagrams, images, audio and video, embedded notes. The
  title above the text renames the note; a right-click inserts headings, lists, tasks, code and
  more, and a Markdown cheat sheet explains the rest. The front matter shows as a form of
  properties (text, numbers, checkboxes, dates, tags and other lists), written back as plain
  YAML. Notes export as Markdown or print as PDF.
- **Synapses**: `[[Note]]`, `[[Note|Alias]]`, `[[Note#Heading]]` with suggestions; every note
  stands between the notes that lead to it and the ones it leads to, so you can walk from one to
  the next; unlinked mentions that become synapses with one click, a graph of all notes, synapses
  that follow renamed notes.
- **Editing together**: everyone in a note sees the others' changes and cursors at once;
  changes made on disk (Obsidian, git, a sync tool) are taken over live.
- **Drawings**: shapes, text, freehand strokes and built-in icons for project management,
  software, cloud and networking, turned to any angle; arrows that stick to shapes and run
  straight, curved or at right angles, with labels you can move and turn; frames, groups, and icon
  packs (ZIP) per soma and for the whole server. They show in notes, where a click opens a large
  view to look closer, and download as SVG or PNG.
- **Files**: several entries moved or deleted at once, folders sorted by name, date or by hand for
  everyone, and whole folders dropped in from the computer.
- **Links** to notes and drawings that keep working when they move, for people in the soma or
  public and read-only, with an optional expiry.
- **Search** across all notes with phrases and `#tags`.
- **Tasks and calendar**: checkboxes with `#task` or a due date (`📅 2026-12-24`, as in Obsidian)
  in one list and in a calendar by day, week and month; overdue, today and due soon show in the
  list, the calendar and the note itself, with a count of the overdue ones in the sidebar and, if
  you like, a reminder by e-mail each morning. A soma that needs neither switches them off.
- **Daily notes and templates** as in Obsidian: today's note with one shortcut, notes started from
  templates with `{{date}}`, `{{time}}` and `{{title}}` filled in; folders and formats per soma.
- **Eight colors**, each light, dark and in pure black for OLED screens. Beside your notes
  dendrites grow and their synapses fire, quietly enough to read.
- **Tutorials** for the essentials, one click away at the bottom of the sidebar; admins can switch
  them off.
- **Comments** with `@mentions`, a **history** of every note, a **trash** with restore.
- **E-mail** through any SMTP relay: somas shared with you, mentions and replies you have not read
  yet, tasks due soon or overdue, security notices, welcome e-mails and "forgot password"; admins
  send messages to everyone, groups or single people.
- **Banners** for announcements such as updates or maintenance, on the sign-in page and in the
  app, for everyone, the admins or a group, with an optional time window; closable or not.
- **Sign-up** when switched on, confirmed by e-mail and optionally limited to some e-mail domains.
- **Accounts and sharing**: every account has its own somas, shared with people and groups in
  five roles; sign-in with passwords (optionally with two-factor codes from an authenticator
  app), Keycloak or another OpenID Connect provider, Active Directory / LDAP, or an
  authenticating proxy; personal API tokens.
- **Offline reading and quick capture**: installed as an app, dendronotes keeps the notes opened
  lately readable without a connection, and takes text and links shared from other apps into an
  inbox note.
- **Operation**: Admin Area, audit log, backups while running (nightly with the Helm
  chart), Prometheus metrics, reproducible images, SBOM and vulnerability statements with every
  release.

## Screenshots

<table>
  <tr>
    <td><img src="docs/assets/screenshots/drawing.png" width="430" alt="The drawing editor with tools at the bottom, a selected shape and its colors, line styles and fonts"></td>
    <td><img src="docs/assets/screenshots/graph.png" width="430" alt="The graph of all notes in a soma on pure black, with the connections of the chosen note on the right"></td>
  </tr>
  <tr>
    <td align="center">Drawings: shapes, arrows that stick to them, built-in icons</td>
    <td align="center">The graph of a soma, here in Blue for OLED screens</td>
  </tr>
  <tr>
    <td><img src="docs/assets/screenshots/calendar.png" width="430" alt="The calendar with a month of due tasks and those of the chosen day on the right"></td>
    <td><img src="docs/assets/screenshots/search.png" width="430" alt="Full-text search in the sidebar with matches from several notes and their tags"></td>
  </tr>
  <tr>
    <td align="center">Tasks with a due date in the calendar</td>
    <td align="center">Full-text search across all notes</td>
  </tr>
  <tr>
    <td><img src="docs/assets/screenshots/reading-dark.png" width="430" alt="A note in the reading view, dark, with a highlighted code block and a task"></td>
    <td><img src="docs/assets/screenshots/links.png" width="430" alt="The share dialog of a note: a link for people in the soma and public read-only links with an expiry"></td>
  </tr>
  <tr>
    <td align="center">Reading view, here in Teal and dark</td>
    <td align="center">Links that follow a note, also public and read-only</td>
  </tr>
  <tr>
    <td><img src="docs/assets/screenshots/phone.png" width="430" alt="Three pictures of a phone: the sidebar, a note, and the notes it leads to"></td>
    <td><img src="docs/assets/screenshots/tutorials.png" width="430" alt="A tutorial with numbered steps about synapses"></td>
  </tr>
  <tr>
    <td align="center">On a phone the columns are pages to swipe</td>
    <td align="center">Tutorials for the essentials</td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/assets/screenshots/colors.png" width="870" alt="The same note in eight colors, four of them light and four dark"></td>
  </tr>
  <tr>
    <td colspan="2" align="center">Eight colors, each light, dark and for OLED screens</td>
  </tr>
</table>

## Vocabulary

| Term        | Meaning                                                                          |
|-------------|----------------------------------------------------------------------------------|
| **soma**    | A folder that holds notes. Plural: somas. Every account has its own.             |
| **note**    | A Markdown file in the soma.                                                     |
| **synapse** | A connection between two notes, e.g. the wiki link `[[Note]]`. Plural: synapses. |
| backlinks   | The synapses pointing *to* a note (the column "leads here").                      |

Files in a soma remain plain, Obsidian-compatible Markdown; the wiki link syntax is the usual
`[[Note]]`, `[[Note|Alias]]` and `[[Note#Heading]]`. Obsidian vaults can be opened as a soma.

## Getting started

The quickest way is the container:

```bash
mkdir -p somas && sudo chown 65532:65532 somas
head -c 18 /dev/urandom | base64 > admin-password && chmod 644 admin-password
docker run -d --name dendronotes -p 8080:8080 \
  -v "$PWD/somas:/somas" -v dendronotes-data:/data \
  -v "$PWD/admin-password:/run/secrets/admin-password:ro" \
  -e DENDRONOTES_ADMIN_PASSWORD_FILE=/run/secrets/admin-password \
  ghcr.io/erktm/dendronotes:latest
```

Open <http://localhost:8080> and sign in as `admin` with the password in `admin-password`.

| Way | Get it | Guide |
|-----|--------|-------|
| Binary (Linux, macOS; amd64, arm64) | [Releases](https://github.com/erktm/dendronotes/releases) | [installation → binary](docs/installation.md#binary) |
| Container | `ghcr.io/erktm/dendronotes` | [installation → container](docs/installation.md#container) |
| Kubernetes | `helm install dendronotes oci://ghcr.io/erktm/charts/dendronotes` | [installation → Helm](docs/installation.md#kubernetes-with-helm) |

## Documentation

- [User guide](docs/guide.md): the window, notes, synapses, tasks, search, files, drawings,
  working together, offline reading, the Admin Area, settings, shortcuts
- [Installation and operation](docs/installation.md): binary, container, Helm, reverse proxy,
  e-mail, backups, monitoring, upgrades, [troubleshooting](docs/installation.md#troubleshooting),
  air gap
- [Authentication](docs/authentication.md): passwords, two-factor sign-in, Keycloak / OpenID
  Connect, Active Directory / LDAP, authenticating proxy, the sign-in page
- [Architecture](docs/architecture.md): parts, data, request flow, editing together, decisions
- [Security](docs/security.md): design, supply chain, SBOM and VEX; reporting in
  [SECURITY.md](SECURITY.md)
- [API](docs/api.md) and its description in [`docs/openapi.yaml`](docs/openapi.yaml)

## Configuration

All variables carry the `DENDRONOTES_` prefix. Variables without it are ignored.

| Variable                               | Default            | Meaning                                                    |
|----------------------------------------|--------------------|------------------------------------------------------------|
| `DENDRONOTES_SOMAS_DIR`                | `/somas`           | One folder per soma: the notes (source of truth); created if missing |
| `DENDRONOTES_SOMA_DIR`                 |                    | An existing soma folder, registered once as the first admin's soma (for upgrades) |
| `DENDRONOTES_DATA_DIR`                 | `/data`            | Account database `state.db` and search indexes; must be writable and outside the somas |
| `DENDRONOTES_HTTP_PORT`                | `8080`             | HTTP port                                                  |
| `DENDRONOTES_METRICS_PORT`             |                    | Port that serves only `/metrics` (Prometheus); empty: off. Keep it internal |
| `DENDRONOTES_LOG_LEVEL`                | `info`             | `debug`, `info`, `warn`, `error`                           |
| `DENDRONOTES_LOG_FORMAT`               | `json`             | `json` (stdout) or `text`                                  |
| `DENDRONOTES_SHUTDOWN_TIMEOUT`         | `20s`              | Maximum time for in-flight requests after SIGTERM          |
| `DENDRONOTES_MAX_NOTE_MB`              | `5`                | Largest note the editor opens or saves                     |
| `DENDRONOTES_MAX_UPLOAD_MB`            | `25`               | Largest file that can be uploaded (images, PDFs, media …)  |
| `DENDRONOTES_IGNORE`                   |                    | Extra name patterns hidden from the tree, e.g. `node_modules,*.tmp` (dot entries are always hidden) |
| `DENDRONOTES_RESCAN_INTERVAL`          | `5m`               | How often the whole soma is compared with the index, in addition to file system events; `0` turns it off |
| `DENDRONOTES_TRASH_DAYS`               | `7`                | Entries in a soma's trash are deleted for good after this many days (with their history and comments); `0` keeps them |
| `DENDRONOTES_HISTORY_DAYS`             | `90`               | How long earlier versions of notes are kept (the newest version of every note always stays); `0` keeps everything |
| `DENDRONOTES_TRUSTED_PROXIES`          |                    | IPs/CIDRs of reverse proxies whose `X-Forwarded-*` headers are believed |
| `DENDRONOTES_AUTH_MODE`                | `local`            | `local` (accounts with passwords) or `proxy`               |
| `DENDRONOTES_ADMIN_USERNAME`           | `admin`            | The first admin account, created at start while no admin exists |
| `DENDRONOTES_ADMIN_PASSWORD_HASH`      |                    | Its argon2id hash (see below), only used to create it      |
| `DENDRONOTES_ADMIN_PASSWORD_HASH_FILE` |                    | File containing that hash (e.g. a mounted secret)          |
| `DENDRONOTES_ADMIN_PASSWORD_FILE`      |                    | File containing the plain password, hashed at start        |
| `DENDRONOTES_SESSION_TTL`              | `720h`             | Session lifetime, extended while in use                    |
| `DENDRONOTES_COOKIE_SECURE`            | `auto`             | `auto` (secure over HTTPS), `true` or `false`              |
| `DENDRONOTES_AUTH_PROXY_HEADER`        | `X-Forwarded-User` | Header carrying the user name in proxy mode                |
| `DENDRONOTES_AUTH_PROXY_ALLOWED_USERS` |                    | Optional comma-separated allow list for proxy mode         |
| `DENDRONOTES_AUTH_PROXY_LOGOUT_URL`    |                    | Where "Sign out" leads in proxy mode, e.g. `/oauth2/sign_out` |
| `DENDRONOTES_PUBLIC_URL`               |                    | External address, e.g. `https://notes.example.org` (needed for OIDC) |
| `DENDRONOTES_LOCAL_LOGIN`              | `true`             | `false`: only the admin account may sign in with a local password (needs OIDC or LDAP) |
| `DENDRONOTES_OIDC_ISSUER`              |                    | Issuer URL of the provider, e.g. `https://sso.example.org/realms/main`; turns OIDC on |
| `DENDRONOTES_OIDC_CLIENT_ID`           |                    | Client ID registered for dendronotes                       |
| `DENDRONOTES_OIDC_CLIENT_SECRET_FILE`  |                    | File containing the client secret (none for a public client) |
| `DENDRONOTES_OIDC_SCOPES`              | `openid profile email` | Scopes to request (`openid` is always added)           |
| `DENDRONOTES_OIDC_USERNAME_CLAIM`      | `preferred_username` | Claim that becomes the user name                         |
| `DENDRONOTES_OIDC_GROUPS_CLAIM`        | `groups`           | Claim with the groups; dotted paths work, e.g. `realm_access.roles` |
| `DENDRONOTES_OIDC_ADMIN_GROUPS`        |                    | Comma-separated groups whose members are admins (synced on every sign-in) |
| `DENDRONOTES_OIDC_ALLOWED_GROUPS`      |                    | Comma-separated groups allowed to sign in (empty: everyone the provider lets through) |
| `DENDRONOTES_OIDC_LOGIN_LABEL`         | `SSO`              | Provider name on the sign-in button ("Continue with …")   |
| `DENDRONOTES_OIDC_CA_FILE`             |                    | PEM file with extra CA certificates for the provider (own CA, air gap) |
| `DENDRONOTES_LDAP_URL`                 |                    | Active Directory / LDAP server, `ldaps://dc1.example.org` (enables directory sign-in) |
| `DENDRONOTES_LDAP_START_TLS`           | `false`            | Encrypt an `ldap://` connection with StartTLS (plain `ldap://` works only for localhost) |
| `DENDRONOTES_LDAP_CA_FILE`             |                    | PEM file with extra CA certificates for the directory (own CA) |
| `DENDRONOTES_LDAP_BIND_DN`             |                    | Read-only service account that searches accounts and groups (empty: anonymous) |
| `DENDRONOTES_LDAP_BIND_PASSWORD_FILE`  |                    | File with that account's password                         |
| `DENDRONOTES_LDAP_BASE_DN`             |                    | Where accounts and groups are searched, e.g. `DC=example,DC=org` (required) |
| `DENDRONOTES_LDAP_USER_FILTER`         | AD: `sAMAccountName`, `userPrincipalName` or `mail` = `{login}` | Filter that finds the account; `{login}` is what was typed |
| `DENDRONOTES_LDAP_USERNAME_ATTR`       | `sAMAccountName`   | Attribute that becomes the user name                       |
| `DENDRONOTES_LDAP_NAME_ATTR`           | `displayName`      | Attribute with the display name                            |
| `DENDRONOTES_LDAP_EMAIL_ATTR`          | `mail`             | Attribute with the e-mail address                          |
| `DENDRONOTES_LDAP_ID_ATTR`             | `objectGUID`       | Stable id of accounts and groups (`entryUUID` for OpenLDAP) |
| `DENDRONOTES_LDAP_GROUP_BASE_DN`       |                    | Groups below this DN become dendronotes groups (empty: none) |
| `DENDRONOTES_LDAP_GROUP_FILTER`        | AD: groups with the account as (nested) `member` | Filter for an account's groups; `{dn}` is the account's DN |
| `DENDRONOTES_LDAP_GROUP_NAME_ATTR`     | `cn`               | Attribute with a group's name                              |
| `DENDRONOTES_LDAP_ADMIN_GROUPS`        |                    | Semicolon-separated groups (names or DNs) whose members are admins, synced on every sign-in |
| `DENDRONOTES_LDAP_ALLOWED_GROUPS`      |                    | Semicolon-separated groups (names or DNs) allowed to sign in (empty: every account found) |
| `DENDRONOTES_LDAP_SYNC_INTERVAL`       | `15m`              | How often all directory accounts are checked in the background (gone, disabled, groups); `0` turns it off |
| `DENDRONOTES_SMTP_HOST`                |                    | SMTP relay for e-mail (e.g. `in-v3.mailjet.com`); empty: no e-mail. Needs `DENDRONOTES_PUBLIC_URL` |
| `DENDRONOTES_SMTP_PORT`                | `587`              | Port of the relay                                          |
| `DENDRONOTES_SMTP_TLS`                 | `starttls`         | `starttls`, `tls` (implicit, usually port 465) or `none` (only for a relay without a password) |
| `DENDRONOTES_SMTP_USERNAME`            |                    | User name at the relay (Mailjet: the API key)              |
| `DENDRONOTES_SMTP_PASSWORD_FILE`       |                    | File containing the relay password (Mailjet: the secret key) |
| `DENDRONOTES_MAIL_FROM`                |                    | Sender, e.g. `dendronotes <no-reply@example.org>`; required with `DENDRONOTES_SMTP_HOST` |
| `DENDRONOTES_MAIL_DIGEST_DELAY`        | `10m`              | How long a mention or reply may stay unread before it is sent by e-mail |
| `DENDRONOTES_SIGNUP`                   | `false`            | `true`: people create their own accounts from the sign-in page, confirmed by e-mail (needs e-mail and password sign-in for everyone) |
| `DENDRONOTES_SIGNUP_DOMAINS`           |                    | Only these e-mail domains may sign up, comma-separated (e.g. `example.org`); empty: every address |

In local mode, one of the three admin password variables is required while no enabled admin
account exists; without it, the server does not start. Once an admin exists, they are ignored
(the server says so in its log). Should no enabled admin be left, the next start with one of them
makes `DENDRONOTES_ADMIN_USERNAME` an enabled admin again with that password.

The port variable is deliberately not called `DENDRONOTES_PORT`: Kubernetes injects
`DENDRONOTES_PORT` and `DENDRONOTES_SERVICE_*` into every pod when a Service named
`dendronotes` exists. On Kubernetes, also set `enableServiceLinks: false` in the pod spec.

Operational endpoints: `/healthz` (liveness), `/readyz` (readiness; 503 while starting,
while shutting down, or when the account database or the somas directory is unreachable).

## Development

Requirements: Go (see `go.mod`), Node 26 with npm, Docker for the image, Helm for the chart.

```bash
make dev          # Go server :8080 + Vite dev server :5173 (somas in ./dev)
make test         # go vet, Go tests (-race), Svelte type check, frontend unit tests (Vitest)
make build        # bin/dendronotes with the embedded web interface
make image        # the container image (reproducible), loaded into Docker
make sbom         # security/sbom.cdx.json
make vulncheck    # govulncheck and npm audit against security/vex.openvex.json
make help         # all targets
```

`make dev` creates a random password for the account `admin` in `dev/password` on first start
and prints it.
To try e-mail in development, put the `DENDRONOTES_SMTP_*` and `DENDRONOTES_MAIL_*` settings
and `DENDRONOTES_PUBLIC_URL=http://localhost:5173` into `dev/mail.env`; `make dev` reads it.

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/), and
releases follow from them: on every push to `main`, semantic-release reads the commits since
the last tag (`feat:` gives a new minor version, `fix:` a patch, a `BREAKING CHANGE` a major
one), tags the version and writes its GitHub release with the notes. The workflow then
publishes the binaries, the image and the chart for it. Commits such as `docs:`, `ci:` or
`chore:` release nothing.

## License

dendronotes is licensed under the [Apache License 2.0](LICENSE). The third-party components it
contains are listed in the [SBOM](security/sbom.cdx.json); their license texts are in
[THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt), which binaries and the image carry as well
(`/usr/share/doc/dendronotes/` in the image).

## Transparency Note

Developed with AI assistance (Claude)
