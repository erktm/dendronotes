# Installation and operation

dendronotes is one program: a Go binary with the web interface built in. It keeps the notes as
plain files in a folder (the *somas*, one subfolder per soma) and its own state (accounts,
shares, histories, search indexes) in a data folder. There are three ways to run it:

| Way | For | Artifact |
|-----|-----|----------|
| [Binary](#binary) | a single server or your own computer | `dendronotes_<version>_<os>_<arch>.tar.gz` from the [releases](https://github.com/erktm/dendronotes/releases) |
| [Container](#container) | Docker, Podman, Docker Compose | `ghcr.io/erktm/dendronotes:<version>` (linux/amd64, linux/arm64) |
| [Helm chart](#kubernetes-with-helm) | Kubernetes | `oci://ghcr.io/erktm/charts/dendronotes` |

Whatever the way, dendronotes needs:

- a **somas folder** (`DENDRONOTES_SOMAS_DIR`) and a **data folder** (`DENDRONOTES_DATA_DIR`),
  both writable, the data folder outside the somas;
- on the first start an **admin password**, given by one of `DENDRONOTES_ADMIN_PASSWORD_FILE` (a file
  with the password, at least 10 characters), `DENDRONOTES_ADMIN_PASSWORD_HASH` or
  `DENDRONOTES_ADMIN_PASSWORD_HASH_FILE` (an argon2id hash from `dendronotes hash-password`).
  Once the admin account exists, they are ignored;
- for anything beyond your own computer: **HTTPS** in front (a reverse proxy, ingress or
  gateway) and `DENDRONOTES_PUBLIC_URL` set to the address people use.

Then follow what you need: [reverse proxy](#reverse-proxy), [e-mail](#e-mail),
[backups, monitoring and upgrades](#operation), and [troubleshooting](#troubleshooting) when
something does not work.

All settings are `DENDRONOTES_*` environment variables, listed in the
[README](../README.md#configuration). Signing in through Keycloak or Active Directory is
described in [authentication](authentication.md).

## Binary

Releases provide binaries for Linux and macOS on amd64 and arm64, with a `checksums.txt` and a
software bill of materials. They need nothing else: no runtime, no database server.

```bash
# the newest release; or set a version from the releases page yourself
VERSION=$(curl -s https://api.github.com/repos/erktm/dendronotes/releases/latest | sed -n 's/.*"tag_name": "v\(.*\)".*/\1/p')
curl -LO https://github.com/erktm/dendronotes/releases/download/v$VERSION/dendronotes_${VERSION}_linux_amd64.tar.gz
curl -LO https://github.com/erktm/dendronotes/releases/download/v$VERSION/checksums.txt
sha256sum --check --ignore-missing checksums.txt
tar -xzf dendronotes_${VERSION}_linux_amd64.tar.gz
sudo install dendronotes /usr/local/bin/
```

Try it in a folder of your own:

```bash
mkdir -p ~/dendronotes/somas ~/dendronotes/data
head -c 18 /dev/urandom | base64 > ~/dendronotes/admin-password   # or write your own
chmod 600 ~/dendronotes/admin-password

DENDRONOTES_SOMAS_DIR=~/dendronotes/somas \
DENDRONOTES_DATA_DIR=~/dendronotes/data \
DENDRONOTES_ADMIN_PASSWORD_FILE=~/dendronotes/admin-password \
DENDRONOTES_LOG_FORMAT=text \
dendronotes serve
```

Then open <http://localhost:8080> and sign in as `admin` with that password. On macOS a
downloaded binary is quarantined; allow it once with `xattr -d com.apple.quarantine
dendronotes`.

An existing folder of Markdown files, for example one you use with Obsidian, becomes the admin's
first soma with `DENDRONOTES_SOMA_DIR=/path/to/notes`; the files stay where they are.

### As a service (systemd)

```ini
# /etc/systemd/system/dendronotes.service
[Unit]
Description=dendronotes
After=network-online.target
Wants=network-online.target

[Service]
User=dendronotes
Group=dendronotes
Environment=DENDRONOTES_SOMAS_DIR=/var/lib/dendronotes/somas
Environment=DENDRONOTES_DATA_DIR=/var/lib/dendronotes/data
Environment=DENDRONOTES_ADMIN_PASSWORD_FILE=/etc/dendronotes/admin-password
Environment=DENDRONOTES_PUBLIC_URL=https://notes.example.org
Environment=DENDRONOTES_TRUSTED_PROXIES=127.0.0.1/32
ExecStart=/usr/local/bin/dendronotes serve
Restart=on-failure
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=/var/lib/dendronotes

[Install]
WantedBy=multi-user.target
```

```bash
sudo useradd --system --home /var/lib/dendronotes dendronotes
sudo install -d -o dendronotes -g dendronotes /var/lib/dendronotes/somas /var/lib/dendronotes/data
sudo install -d /etc/dendronotes
head -c 18 /dev/urandom | base64 | sudo install -m 600 -o dendronotes /dev/stdin /etc/dendronotes/admin-password
sudo systemctl daemon-reload && sudo systemctl enable --now dendronotes
```

Put a reverse proxy with TLS in front (see [reverse proxy](#reverse-proxy)).

## Container

The image has a distroless base (no shell, no package manager) and runs as UID 65532 with a
read-only root file system and without capabilities.

```bash
mkdir -p somas && sudo chown 65532:65532 somas    # the container's user must be able to write
head -c 18 /dev/urandom | base64 > admin-password && chmod 644 admin-password

docker run -d --name dendronotes -p 8080:8080 \
  --read-only --cap-drop ALL --security-opt no-new-privileges \
  -v "$PWD/somas:/somas" -v dendronotes-data:/data \
  -v "$PWD/admin-password:/run/secrets/admin-password:ro" \
  -e DENDRONOTES_ADMIN_PASSWORD_FILE=/run/secrets/admin-password \
  ghcr.io/erktm/dendronotes:latest
```

`/somas` holds the notes (one folder per soma), `/data` the account database `state.db`, the
histories and the search indexes. Instead of a password file you can pass a hash:
`docker run --rm -it ghcr.io/erktm/dendronotes:latest hash-password` prints one for
`DENDRONOTES_ADMIN_PASSWORD_HASH`.

`latest` is the newest release. To decide yourself when to upgrade, name a version instead, for
example `ghcr.io/erktm/dendronotes:0.8.0`; the
[releases](https://github.com/erktm/dendronotes/releases) list them all.

### Docker Compose

```yaml
services:
  dendronotes:
    image: ghcr.io/erktm/dendronotes:latest   # or a fixed version
    restart: unless-stopped
    ports:
      - "8080:8080"
    read_only: true
    cap_drop: [ALL]
    security_opt: ["no-new-privileges:true"]
    environment:
      DENDRONOTES_ADMIN_PASSWORD_FILE: /run/secrets/admin_password
      DENDRONOTES_PUBLIC_URL: https://notes.example.org
      DENDRONOTES_TRUSTED_PROXIES: 172.16.0.0/12
    volumes:
      - ./somas:/somas
      - data:/data
    secrets:
      - admin_password

secrets:
  admin_password:
    file: ./admin-password

volumes:
  data:
```

## Kubernetes with Helm

The chart lives in [`deploy/helm/dendronotes`](../deploy/helm/dendronotes) and is published
with every release:

```bash
helm install dendronotes oci://ghcr.io/erktm/charts/dendronotes \
  --namespace dendronotes --create-namespace -f my-values.yaml
```

This takes the newest chart; `--version` picks a certain one. The chart has the same version as
the image it installs.

It creates a Deployment `dendronotes` (one pod, `Recreate`, because dendronotes is the only writer of
its files), a Service, the PersistentVolumeClaims `dendronotes-somas` and `dendronotes-data`
(kept on uninstall), the Secret `dendronotes-auth` and, if asked for, an Ingress or a Gateway
API HTTPRoute. The pod runs as UID 65532 with a read-only root file system, no capabilities
and no service links (Kubernetes would otherwise inject `DENDRONOTES_PORT`).

Without an admin password in the values the chart generates one and keeps it across
upgrades; the notes after `helm install` show how to read it:

```bash
kubectl -n dendronotes get secret dendronotes-auth -o jsonpath='{.data.admin-password}' | base64 -d; echo
```

An example with Keycloak, Longhorn and Envoy Gateway:

```yaml
# my-values.yaml
config:
  DENDRONOTES_PUBLIC_URL: https://notes.example.org
  DENDRONOTES_OIDC_ISSUER: https://sso.example.org/realms/main
  DENDRONOTES_OIDC_CLIENT_ID: dendronotes
  DENDRONOTES_OIDC_ADMIN_GROUPS: dendronotes-admins
  DENDRONOTES_OIDC_LOGIN_LABEL: Keycloak
  DENDRONOTES_TRUSTED_PROXIES: 10.0.0.0/8

auth:
  # A Secret you manage yourself (e.g. a Sealed Secret) with the keys
  # admin-password and oidc-client-secret.
  existingSecret: dendronotes-auth
  oidcClientSecretKey: oidc-client-secret

persistence:
  somas:
    storageClass: longhorn
    size: 20Gi
  data:
    storageClass: longhorn

httpRoute:
  enabled: true
  parentRefs:
    - name: eg
      namespace: envoy-gateway-system
  hostnames:
    - notes.example.org
```

With an Ingress instead, set `ingress.enabled: true` with your class and host; for
ingress-nginx turn buffering off and allow long reads for the live updates (the commented
annotations in [`values.yaml`](../deploy/helm/dendronotes/values.yaml)). `metrics.enabled: true`
adds the Prometheus port and a Service `dendronotes-metrics`. All values are documented in
`values.yaml`; `helm show values oci://ghcr.io/erktm/charts/dendronotes` prints them.

Behind a registry mirror or with an image of your own, set `image.repository` and, if it needs
credentials, `imagePullSecrets`.

### Nightly backups

`backup.enabled: true` adds a CronJob `dendronotes-backup` and a PersistentVolumeClaim
`dendronotes-backups` (kept on uninstall). Every run writes a folder `dendronotes-<UTC time>`
with `state.zip` (`dendronotes backup`, see [Operation](#operation)), `somas.tar.gz` and
`SHA256SUMS`, and keeps the newest `backup.keep` folders. The job uses the server's image, so
both always have the same version; it runs on the node of the server pod, where ReadWriteOnce
volumes are attached, and a NetworkPolicy gives it no network at all.

```yaml
backup:
  enabled: true
  schedule: "30 2 * * *"
  timeZone: Europe/Berlin
  keep: 14
persistence:
  backups:
    storageClass: longhorn
```

Copy that volume off the cluster as well, for example with your storage's backups. Longhorn's
recurring jobs skip detached volumes unless `allow-recurring-job-while-volume-detached` is on;
`backup.mountInServer: true` mounts the volume read-only in the server pod, so it stays
attached. To run a backup right away:

```bash
kubectl -n dendronotes create job --from=cronjob/dendronotes-backup dendronotes-backup-now
```

## Reverse proxy

dendronotes speaks plain HTTP; TLS belongs to the proxy, ingress or gateway in front of it.

- Set `DENDRONOTES_PUBLIC_URL` to the external address and `DENDRONOTES_TRUSTED_PROXIES` to the
  proxy's address range, so client addresses and HTTPS are recognized (cookies are then sent
  with `Secure` and the `__Host-` prefix).
- The live updates are Server-Sent Events on `/api/somas/{soma}/events`: no buffering for that
  path, idle reads of at least 30 seconds (a heartbeat comes every 25 seconds) and no limit on
  the whole request. dendronotes sets `X-Accel-Buffering: no` (nginx) and
  `Cache-Control: no-transform` (CDNs such as Cloudflare must not compress or hold back the
  stream).
- Where something on the way holds the stream back anyway (a company proxy or security
  software that inspects responses), browsers fall back to long polling on
  `/api/somas/{soma}/poll` after eight seconds. Those requests end after at most 25 seconds.
- Gateways with a total request timeout end the stream when it runs out: Envoy (also Envoy
  Gateway and Istio) uses 15 seconds unless the route says otherwise. The Helm chart's HTTPRoute
  sets `timeouts.request: "0s"`; do the same in a route of your own. If the status in the app
  keeps switching to "Connecting", this is the first thing to check.
- Uploads are limited by `DENDRONOTES_MAX_UPLOAD_MB` (25 MB); allow at least that body size.

A minimal Caddy configuration does all of this: `notes.example.org { reverse_proxy
localhost:8080 }`.

## E-mail

With an SMTP relay, dendronotes sends e-mails:

- to people a soma was shared with;
- about mentions and replies that are still unread after a while, bundled into one message;
- a morning reminder of tasks due soon or overdue, for those who turn it on;
- security notices, for example about a changed password, two-factor sign-in, a new API token or a
  changed e-mail address (this one to the old address);
- welcome e-mails for accounts an admin creates, the links of "forgot password" and, with
  [sign-up](#sign-up), the one that confirms an address;
- broadcasts, which admins write to everyone, to groups or to single people (*Admin Area →
  Broadcasts*). They are sent after everything else, so a link for a password never waits behind
  them.

Without `DENDRONOTES_SMTP_HOST` all of this stays off and invisible. `DENDRONOTES_PUBLIC_URL` is
required with it, for the links.

An example with Mailjet (port 587 with STARTTLS; the API key is the user name, the secret key
the password):

```bash
DENDRONOTES_PUBLIC_URL=https://notes.example.org
DENDRONOTES_SMTP_HOST=in-v3.mailjet.com
DENDRONOTES_SMTP_PORT=587
DENDRONOTES_SMTP_TLS=starttls
DENDRONOTES_SMTP_USERNAME=<API key>
DENDRONOTES_SMTP_PASSWORD_FILE=/run/secrets/smtp-password
DENDRONOTES_MAIL_FROM="dendronotes <no-reply@example.org>"
```

With Helm, the same goes into `mail` and the password into the Secret:

```yaml
mail:
  host: in-v3.mailjet.com
  username: <API key>
  from: "dendronotes <no-reply@example.org>"
auth:
  smtpPassword: <secret key>   # or existingSecret with smtpPasswordKey: smtp-password
```

The relay must accept the sender: confirm the address or the whole domain at your provider and
publish its SPF and DKIM records in DNS, otherwise the messages are refused or end up as spam.

Other relays work the same way; `DENDRONOTES_SMTP_TLS=tls` is for implicit TLS (port 465),
`none` only for a relay without a password in your own network. Every message asks Mailjet not
to track opens and clicks (`X-Mailjet-TrackOpen: 0`, `X-Mailjet-TrackClick: 0`), so links reach
dendronotes directly; other relays ignore these headers. For good delivery, also publish a
DMARC record (for example `_dmarc` TXT `v=DMARC1; p=none`).

Messages wait in an outbox in `state.db` until the relay took them; failed attempts are repeated
after 1, 5 and 30 minutes, then hourly, and given up after a day (or at once when the relay
refuses a recipient for good). Sent messages are deleted. *Admin Area → Server → E-mail* shows the
relay, the waiting messages and the last error, and sends a test e-mail to your own address.
Everyone chooses in the profile which notifications they also get by e-mail; security notices
always go out. `DENDRONOTES_MAIL_DIGEST_DELAY` (10 minutes) sets how long a mention may stay
unread before it is mailed.

### Sign-up

With `DENDRONOTES_SIGNUP=true` the sign-in page offers "Create an account": people choose a
user name, e-mail address and password, and the account exists once they open the link from
the confirmation e-mail (it works for 24 hours). It needs the e-mail settings above and password
sign-in for everyone; details are in
[authentication](authentication.md#further-accounts-and-sign-up).
`DENDRONOTES_SIGNUP_DOMAINS` limits it to some e-mail domains, comma-separated:

```bash
DENDRONOTES_SIGNUP=true
DENDRONOTES_SIGNUP_DOMAINS=example.org,team.example
```

With Helm, both go into `config`.

## Operation

### Backups

Backups need both: the somas directory and what in `/data` is not a cache, namely `state.db`
(accounts, shares, groups, profile pictures, the trash records) and the note histories in
`/data/history/`. The indexes in `/data/index` are caches and can be left out. The databases
are written while running, so copy them consistently: *Admin Area → Server → Download backup*, or

```bash
docker exec dendronotes dendronotes backup /data/backup-$(date +%F).zip
```

Both make a ZIP of consistent copies while dendronotes keeps running. The somas directory is
plain files: back it up as such (or use volume snapshots for everything). The Helm chart does
both every night with [`backup.enabled`](#nightly-backups).

**To restore**, stop dendronotes. In `/data` delete `state.db` together with `state.db-wal` and
`state.db-shm`, the folder `history` and the folder `index`, then unpack the ZIP into `/data`
(`manifest.json` only describes the backup and can go) and the somas into the somas directory.
A leftover `-wal` file belongs to the old database and must not meet the restored one; the
search indexes rebuild on start. On Kubernetes, scale the Deployment to 0 and do this in a
helper pod that mounts the volumes and runs as UID 65532.

Before a new release changes the database format, dendronotes copies `state.db` to
`state.db.v<n>.bak`; it refuses to open a database written by a newer release.

### Monitoring

With `DENDRONOTES_METRICS_PORT` (e.g. `9090`) dendronotes serves Prometheus
metrics on that port. It serves only `/metrics`, nothing else; keep the port internal (a separate
container port, not routed through the ingress): requests by route pattern, method and status
with durations, sign-ins by way and result, accounts, sessions, somas, open somas, live
connections, notes being edited, disk usage, whether the OpenID Connect provider and the
directory answer, the last directory sync, and Go runtime figures. Note paths never become
labels.

### Locked out

`dendronotes reset-password [user]` sets a new password for a local account
(by default the admin account), enables it, turns off its two-factor sign-in and ends its
sessions, also while the server runs:

```bash
docker exec -it dendronotes dendronotes reset-password
```

### Health

`/healthz` answers while the process runs (liveness), `/readyz` only when the
account database and the somas folder are reachable (readiness; 503 while starting or shutting
down). The container image uses `dendronotes healthcheck`.

### Upgrading

Replace the binary or the image tag (`helm upgrade` with the new chart version)
and start again; there is one process, so expect a few seconds without service. Database
changes migrate on start after a backup copy (`state.db.v<n>.bak`); the search indexes rebuild
themselves when their format changes.

### Search index and changes on disk

dendronotes keeps a search index per soma in `$DENDRONOTES_DATA_DIR/index/<soma id>/index.db`
(SQLite with FTS5, compiled into the binary, no extra service). It is a cache: delete it at
any time and it is rebuilt from the soma the next time the soma is opened, as it is when its
format changes or the file is damaged. Somas are opened on first use and closed after 30
minutes without connected browsers.

Changes on disk are picked up through file system events (inotify on Linux). Every
`DENDRONOTES_RESCAN_INTERVAL` (default 5 minutes) the whole soma is compared as well, which
covers file systems without events, such as some network volumes. A very large soma may need
a higher inotify limit on the host (`fs.inotify.max_user_watches`); without it, changes are
still found by the rescans.

## Troubleshooting

**The sign-in page says "Can't reach the server".** The page itself may come from the browser's
cache (dendronotes works offline), so it can open although the server is out of reach. Open
`https://notes.example.org/api/auth/methods` with your address in the same browser; this answer
is never kept:

| You see | Meaning |
|---------|---------|
| JSON such as `{"mode":"local","local":true,…}` | The server can be reached again. Reload the sign-in page. |
| A page of someone else (blocked, sign in to the network) | A network filter, a proxy or a public Wi-Fi answers in place of the server. Only whoever runs it can let the address through. |
| An error of the browser, or nothing | The name does not resolve, the network blocks the address, or the proxy in front of dendronotes is down. |
| `502`, `503` or `504` | The proxy runs but does not reach dendronotes: check the process or pod and its log. |

If it fails in one network only, compare with another one, for example a phone's mobile data. A
request that is missing in the access log of dendronotes and of the proxy in front never got
there.

**The button for single sign-on is missing**, but the password form shows. Then the server
answered and offers no provider: `DENDRONOTES_OIDC_ISSUER` is not set for the running process, or
`DENDRONOTES_AUTH_MODE` is `proxy`. The field `sso` in the answer above names the provider when it
is configured; *Admin Area → Server* shows the effective configuration and whether the
provider can be reached.

**The status keeps switching to "Connecting".** Something ends the live updates early, mostly a
request timeout of the gateway; see [reverse proxy](#reverse-proxy).

**Changes made on disk show up late.** File system events do not arrive (a network volume, or the
inotify limit); the comparison every `DENDRONOTES_RESCAN_INTERVAL` finds them. See
[search index and changes on disk](#search-index-and-changes-on-disk).

**E-mails do not arrive.** *Admin Area → Server* shows the relay, the waiting messages and the
last error, and sends a test e-mail; see [e-mail](#e-mail).

**Nobody can sign in as admin.** See [locked out](#locked-out).

## Building from source

Requirements: Go (see `go.mod`), Node 26 with npm, Docker for the image.

```bash
make build        # bin/dendronotes with the embedded web interface
make image        # the container image for this machine, loaded into Docker
make test         # all tests and checks
helm package deploy/helm/dendronotes
```

### Air gap and reproducible builds

```bash
make vendor          # vendor/ (Go) + .offline/npm-cache (npm, Linux binaries for amd64/arm64)
make image-offline   # rebuild without cache and without network in the build steps
```

- Base images are pinned by digest in the `Dockerfile`. In an air gap, mirror them into a local
  registry and pass `--build-arg NODE_IMAGE=… GO_IMAGE=… RUNTIME_IMAGE=…`.
- `make image` also writes `bin/dendronotes-<version>-<platform>.oci.tar` for transfer.
- Same source ⇒ same image digest (`SOURCE_DATE_EPOCH`, `rewrite-timestamp`, no provenance
  attestation with timestamps).
- `npm run build` fails if the bundle contains unexpected external URLs.
