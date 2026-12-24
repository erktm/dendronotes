# Security

How dendronotes protects notes and accounts. To report a vulnerability, see
[SECURITY.md](../SECURITY.md); the software bill of materials and the vulnerability statements
are described under [supply chain](#supply-chain).

## Access

- Somas are separated per account: requests for a soma the account has no access to (neither
  personally nor through a group) are answered with 404, as if it did not exist; members with
  too low a role get 403. The Admin Area needs the admin role. A test runs every route as
  non-member and with every role, given personally and through a group.
- The search for people to share with needs two characters and shows only user and display names
  (and group names).
- Every file access goes through Go's `os.Root`: paths with `..`, absolute paths and symlinks
  pointing out of the soma are refused by the kernel-level lookup. API paths are validated
  beforehand and can never address hidden entries (`.git`, `.trash`, …). Symlinks inside the
  soma are shown read-only.
- Saving requires the version the client started from (`If-Match`); changes made elsewhere in
  the meantime are never overwritten silently.
- `change` events on the event stream carry only paths and versions. Note content travels
  only to the tabs that joined that note for editing together, which needs read access to the
  soma; pushing changes needs edit access. The server checks every change set (structure,
  length against the document, size limit) before applying it, and limits how many updates
  and cursor moves a tab may send. Streams end when the session ends or the account loses
  access to the soma. Search snippets mark matches with control characters, not HTML.
- Public links to notes and drawings carry a random token; `state.db` keeps only its SHA-256, and
  the token is left out of the request log. Editors create and revoke them, API tokens never. A
  link delivers the one note or drawing and the files it shows, nothing else of the soma; other
  notes it names stay plain text. Requests are limited per client address, answers tell search
  engines not to index them (`X-Robots-Tag`) and send no referrer, and a link may expire.

## Accounts and sign-in

- Passwords are argon2id hashes; sign-in attempts are limited per client address, per account and
  in total. Sessions are stored only as SHA-256 hashes and sent as `HttpOnly`, `SameSite=Strict`
  cookies.
- OpenID Connect uses the authorization code flow with PKCE (S256), a random state bound to
  the browser by a short-lived cookie (no login CSRF, each state works once) and a nonce; the
  ID token's signature, issuer, audience, expiry and nonce are checked. After sign-in the
  browser only returns to paths within dendronotes.
- Two-factor sign-in (see [authentication](authentication.md)): a correct password alone gives
  no session, only a challenge (256 random bits, in memory, five minutes, five wrong codes).
  Codes are compared in constant time and each time step works once per account; wrong codes
  are limited per client address and per account. The secret (160 bits) is shown once while it
  is set up and never leaves the server again; recovery codes (80 bits each) are kept only as
  SHA-256 hashes. API tokens cannot reach these routes. The QR code is drawn by dendronotes
  itself (`internal/qr`), so the secret never passes a third-party library.
- "Forgot password" and welcome links carry a token of 256 random bits; `state.db` keeps only
  its SHA-256. A token works once, for one hour (a welcome link for seven days), and a new one
  ends the older ones. Only accounts that sign in with a password of their own in dendronotes
  get one, at most every five minutes, and requests are limited per client address. The
  answer to a request is the same whether the account exists or not. The token travels in the
  URL fragment (`/reset-password#…`), so it never reaches a server log or a `Referer` header,
  and the page removes it from the address bar at once. Setting the password ends every
  session of the account and sends a security notice.
- API tokens are stored only as SHA-256 hashes and shown once. A token works as its account, only
  reading or also changing notes and files, and never manages anything: the Admin Area, sharing,
  the account itself and its tokens stay out of reach. Every route decides this in one place,
  checked by a test.
- E-mails are rendered from fixed templates; names and comment texts are escaped in the HTML
  part, header values with line breaks are refused, and addresses are checked before
  sending. Passwords for the relay only travel over TLS (STARTTLS or implicit TLS with a
  verified certificate). Messages wait in an outbox in `state.db` and are deleted once the
  relay took them. Security notices (password, two-factor sign-in, API tokens, e-mail
  address) cannot be turned off.

## Browser

- State-changing requests from other origins are rejected (`Sec-Fetch-Site`/`Origin`); the API
  only accepts JSON bodies.
- Strict Content-Security-Policy with per-response nonce; no inline scripts, no `eval`, no
  external hosts. The only inline style allowed is the exact `tab-size: 4` attribute the
  editor sets (by hash).
- The service worker (`worker-src 'self'`) fetches only from the server's own origin. What it
  keeps for reading offline belongs to the account signed in: signing out, an ended session
  (`401`) and another account in the same browser empty the cache, and answers that lose
  access (`403`, `404`) are removed. It works only over HTTPS or on `localhost`.
- An answer that is not from the server is never taken for one: when a network filter or a proxy
  sends a page in place of the API's JSON, the app treats the server as out of reach.

## Content

- Note content is untrusted: the reading view renders it with markdown-it and sanitizes the
  result with DOMPurify (no scripts, event handlers, style attributes, forms, frames, SVG or
  `javascript:` URLs). External links open with `rel="noopener noreferrer"`. A test corpus of
  XSS payloads guards this.
- Diagrams (`mermaid` code blocks) are drawn in the browser by Mermaid, which loads only when
  a note has one, with `securityLevel: strict`; directives and front matter in a diagram cannot
  change that or any other security, theme or font setting. While Mermaid lays a diagram out,
  the style attributes it sets go through the CSSOM and its style sheet is left out, so the
  CSP needs no exception. The SVG is sanitized again with DOMPurify: no scripts, event
  handlers, style attributes, `foreignObject`, links, images or animation, and references only
  to ids inside the diagram (`href="#id"`, `url(#id)`). Colors come from the app's style
  sheet. The XSS corpus covers diagrams as well.
- Uploads must have an allowed extension and content that matches it (a `.png` must be a
  PNG); HTML, scripts and executables are refused. Files are served with the type of their
  extension, `nosniff`, and a sandboxing Content-Security-Policy, so a file opened directly in
  the browser (an SVG, say) can never run scripts. Notes show media only from the soma.
- Drawings are SVG that the server checks on every save (`internal/drawing`): a short list of
  elements and attributes, pictures only as `data:image` URLs, no scripts, event handlers,
  `foreignObject`, external references or CSS `url()`. SVG icons pass the same check, PNG icons
  are decoded and encoded anew. In the app drawings are drawn from their stored scene, which is
  checked again (known fields, numbers in range, colors from the slots), never from the file's
  markup; files changed outside dendronotes are shown as plain images until they have a valid
  scene.
- Comments are plain text; only mentions and `http(s)` links in them are made clickable. Banner
  texts are a small subset of Markdown without HTML, sanitized like notes. Broadcasts by
  e-mail use the same subset; the server escapes every piece of it.

## Supply chain

- **Pinned dependencies.** Go modules are vendored (`vendor/`), npm packages are locked
  (`web/package-lock.json`, installed with `npm ci`, install scripts off), base images are
  pinned by digest. Builds need no network (`make vendor`, `make image-offline`).
- **Reproducible image.** The same source yields the same image digest.
- **SBOM.** [`security/sbom.cdx.json`](../security/sbom.cdx.json) lists every component that
  ends up in the binary and image (the Go modules, the Go standard library and the npm
  packages bundled into the web interface) with version, package URL and license, in
  CycloneDX 1.6. `make sbom` writes it (`scripts/sbom.mjs`); releases attach it, and the
  container image carries an SBOM attestation as well.
- **Vulnerability statements (VEX).** [`security/vex.openvex.json`](../security/vex.openvex.json)
  says, in OpenVEX, why findings of the scanners do not affect dendronotes, for example a
  vulnerable package of a module that dendronotes does not import. `make vulncheck` runs
  govulncheck and `npm audit` and fails when a finding has no statement there
  (`scripts/vex-check.mjs`); the CI does the same on every change and every week.
- **License notices.** [`THIRD_PARTY_LICENSES.txt`](../THIRD_PARTY_LICENSES.txt) holds the license
  texts and copyright notices of everything in the binary and the web interface (`make licenses`,
  `scripts/licenses.mjs`); release archives and the image (`/usr/share/doc/dendronotes/`) include
  it.
- **Reporting.** See [SECURITY.md](../SECURITY.md).
