package server

import (
	"context"
	"encoding/base32"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"dendronotes/internal/store"
	"dendronotes/internal/totp"
)

// clientAt is a client with an address of its own (limits count per IP).
func clientAt(t *testing.T, s *Server, n int) *client {
	c := newClient(t, s)
	c.remote = fmt.Sprintf("198.51.100.%d:4000", n)
	return c
}

// signIn sends the password and returns the challenge of the second step.
func signIn(t *testing.T, c *client, user, password string) string {
	t.Helper()
	rec := c.do("POST", "/api/auth/login", fmt.Sprintf(`{"username":%q,"password":%q}`, user, password))
	expect(t, rec, 200, "")
	if len(rec.Result().Cookies()) != 0 {
		t.Fatal("a session before the second factor")
	}
	ch := decode[struct {
		TwoFactor bool
		Challenge string
	}](t, rec)
	if !ch.TwoFactor || len(ch.Challenge) < 40 {
		t.Fatalf("challenge %+v", ch)
	}
	return ch.Challenge
}

func codeBody(challenge, code string) string {
	return fmt.Sprintf(`{"challenge":%q,"code":%q}`, challenge, code)
}

// enableTwoFactor turns it on directly with a known secret and codes.
func enableTwoFactor(t *testing.T, s *Server, id int64, secret []byte, codes ...string) {
	t.Helper()
	ctx := context.Background()
	var stored []string
	for _, c := range codes {
		stored = append(stored, totp.NormalizeRecovery(c))
	}
	if err := s.store.StartTwoFactor(ctx, id, secret); err != nil {
		t.Fatal(err)
	}
	if err := s.store.EnableTwoFactor(ctx, id, 1, stored); err != nil {
		t.Fatal(err)
	}
}

func TestTwoFactor(t *testing.T) {
	s, relay := newMailServer(t)
	admin := newClient(t, s)
	admin.login()
	ben, _ := newMailUser(t, s, admin, "ben")
	const pw = "ben password long"
	delivered(s, relay)

	state := decode[twoFactorState](t, ben.do("GET", "/api/me/two-factor", ""))
	if !state.Available || state.On {
		t.Fatalf("state %+v", state)
	}

	// Setup: password first, then the first code turns it on.
	expect(t, ben.do("POST", "/api/me/two-factor/setup", `{"password":"wrong"}`), 403, "wrong_password")
	expect(t, ben.do("POST", "/api/me/two-factor/enable", `{"code":"123456"}`), 409, "no_setup")
	rec := ben.do("POST", "/api/me/two-factor/setup", fmt.Sprintf(`{"password":%q}`, pw))
	expect(t, rec, 200, "")
	setup := decode[twoFactorSetup](t, rec)
	secret, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(setup.Secret)
	if err != nil || len(secret) != totp.SecretSize {
		t.Fatalf("secret %q: %v", setup.Secret, err)
	}
	if !strings.Contains(setup.URI, "secret="+setup.Secret) || !strings.HasPrefix(setup.URI, "otpauth://totp/dendronotes:ben?") {
		t.Errorf("uri %s", setup.URI)
	}
	if setup.QR.Size < 29 || !strings.HasPrefix(setup.QR.Path, "M4 4h7v1h-7z") {
		t.Errorf("qr %d %.30s", setup.QR.Size, setup.QR.Path)
	}
	step := totp.Step(time.Now())
	expect(t, ben.do("POST", "/api/me/two-factor/enable", `{"code":"000000"}`), 400, "invalid_code")
	rec = ben.do("POST", "/api/me/two-factor/enable", fmt.Sprintf(`{"code":%q}`, totp.Code(secret, step)))
	expect(t, rec, 200, "")
	codes := decode[struct{ RecoveryCodes []string }](t, rec).RecoveryCodes
	if len(codes) != totp.RecoveryCount {
		t.Fatalf("recovery codes %v", codes)
	}
	expect(t, ben.do("POST", "/api/me/two-factor/setup", fmt.Sprintf(`{"password":%q}`, pw)), 409, "two_factor_on")
	if me := decode[struct{ User store.User }](t, ben.do("GET", "/api/auth/me", "")); !me.User.TwoFactor {
		t.Error("me does not show it")
	}
	// The secret never comes back.
	for _, p := range []string{"/api/me/two-factor", "/api/auth/me"} {
		if body := ben.do("GET", p, "").Body.String(); strings.Contains(body, setup.Secret) {
			t.Errorf("%s shows the secret", p)
		}
	}
	if body := admin.do("GET", "/api/admin/users", "").Body.String(); strings.Contains(body, setup.Secret) || !strings.Contains(body, `"twoFactor":true`) {
		t.Errorf("admin list: %s", body)
	}
	if got := subjects(delivered(s, relay)); len(got) != 1 || got[0] != "ben@example.org: Two-factor sign-in is on for your dendronotes account" {
		t.Errorf("mails %v", got)
	}

	// The session that turned it on goes on; a new sign-in needs a code.
	expect(t, ben.do("GET", "/api/somas", ""), 200, "")
	c := clientAt(t, s, 1)
	ch := signIn(t, c, "ben", pw)
	expect(t, c.do("POST", "/api/auth/login/code", codeBody("nope", "123456")), 401, "challenge_expired")
	expect(t, c.do("POST", "/api/auth/login/code", codeBody(ch, "000000")), 401, "invalid_code")
	// The code that turned it on is used up.
	expect(t, c.do("POST", "/api/auth/login/code", codeBody(ch, totp.Code(secret, step))), 401, "invalid_code")
	rec = c.do("POST", "/api/auth/login/code", codeBody(ch, totp.Code(secret, step+1)))
	expect(t, rec, 200, "")
	c.cookie = rec.Result().Cookies()[0]
	expect(t, c.do("GET", "/api/somas", ""), 200, "")
	expect(t, c.do("POST", "/api/auth/login/code", codeBody(ch, totp.Code(secret, step+1))), 401, "challenge_expired")

	// A recovery code works once, typed any way.
	c = clientAt(t, s, 2)
	ch = signIn(t, c, "ben", pw)
	expect(t, c.do("POST", "/api/auth/login/code", codeBody(ch, strings.ToUpper(strings.ReplaceAll(codes[0], "-", " ")))), 200, "")
	if st := decode[twoFactorState](t, ben.do("GET", "/api/me/two-factor", "")); st.RecoveryCodes != totp.RecoveryCount-1 || st.Since == nil {
		t.Errorf("state %+v", st)
	}

	// A wrong password never reaches the second step.
	expect(t, clientAt(t, s, 3).do("POST", "/api/auth/login", `{"username":"ben","password":"wrong one"}`), 401, "invalid_credentials")

	// API tokens never reach it.
	rec = ben.do("POST", "/api/me/tokens", `{"name":"script","scope":"write","expiresInDays":0}`)
	expect(t, rec, 201, "")
	tok := decode[struct{ Token string }](t, rec).Token
	for _, r := range [][2]string{{"GET", "/api/me/two-factor"}, {"POST", "/api/me/two-factor/disable"}} {
		expect(t, newClient(t, s).do(r[0], r[1], "{}", "Authorization", "Bearer "+tok), 403, "token_not_allowed")
	}

	// New recovery codes and turning it off take the password and a code.
	cara, caraUser := newMailUser(t, s, admin, "cara")
	const caraPW = "cara password long"
	old := []string{"aaaa-aaaa-aaaa-aaaa", "bbbb-bbbb-bbbb-bbbb"}
	enableTwoFactor(t, s, caraUser.ID, []byte("12345678901234567890"), old...)
	delivered(s, relay)
	rec = cara.do("POST", "/api/me/two-factor/recovery-codes", fmt.Sprintf(`{"password":%q,"code":%q}`, caraPW, old[0]))
	expect(t, rec, 200, "")
	fresh := decode[struct{ RecoveryCodes []string }](t, rec).RecoveryCodes
	expect(t, cara.do("POST", "/api/me/two-factor/disable", fmt.Sprintf(`{"password":%q,"code":%q}`, caraPW, old[1])), 403, "invalid_code")
	expect(t, cara.do("POST", "/api/me/two-factor/disable", fmt.Sprintf(`{"password":"wrong","code":%q}`, fresh[0])), 403, "wrong_password")
	expect(t, cara.do("POST", "/api/me/two-factor/disable", fmt.Sprintf(`{"password":%q,"code":%q}`, caraPW, fresh[0])), 200, "")
	expect(t, cara.do("POST", "/api/me/two-factor/disable", fmt.Sprintf(`{"password":%q,"code":%q}`, caraPW, fresh[1])), 409, "two_factor_off")
	clientAt(t, s, 4).loginAs("cara", caraPW)
	if got := subjects(delivered(s, relay)); len(got) != 2 || !strings.HasSuffix(got[0], "New recovery codes for your dendronotes account") ||
		!strings.HasSuffix(got[1], "Two-factor sign-in is off for your dendronotes account") {
		t.Errorf("mails %v", got)
	}

	// An admin switches it off for someone locked out.
	_, dave := newMailUser(t, s, admin, "dave")
	enableTwoFactor(t, s, dave.ID, []byte("12345678901234567890"))
	delivered(s, relay)
	path := fmt.Sprintf("/api/admin/users/%d/two-factor", dave.ID)
	expect(t, ben.do("DELETE", path, ""), 403, "")
	expect(t, admin.do("DELETE", path, ""), 200, "")
	expect(t, admin.do("DELETE", path, ""), 409, "two_factor_off")
	ctx := context.Background()
	if u, _ := s.store.UserByID(ctx, dave.ID); u.TwoFactor {
		t.Error("still on")
	}
	if got := delivered(s, relay); len(got) != 1 || !strings.Contains(got[0].text, "an administrator, turned off two-factor sign-in") {
		t.Errorf("mails %+v", got)
	}
	entries, _ := s.store.AuditLog(ctx, 0, 500)
	actions := map[string]bool{}
	for _, e := range entries {
		actions[e.Action+" "+e.Detail] = true
	}
	for _, want := range []string{"two_factor.on ", "two_factor.off ", "two_factor.recovery_codes ", "user.two_factor.off ",
		"login password, code", "login password, recovery code", "login.failed two-factor code", "two_factor.failed on: password",
		"two_factor.failed off: code"} {
		if !actions[want] {
			t.Errorf("no audit entry %q", want)
		}
	}

	// Accounts without a password here cannot turn it on.
	sso, err := s.store.CreateUser(ctx, store.User{Username: "sso", Role: store.RoleUser, Source: store.SourceOIDC, OIDCIssuer: "i", OIDCSubject: "s"})
	if err != nil {
		t.Fatal(err)
	}
	token, _ := s.store.CreateSession(ctx, sso.ID, time.Hour, "", "")
	ssoClient := newClient(t, s)
	ssoClient.cookie = &http.Cookie{Name: "dendronotes_session", Value: token}
	if st := decode[twoFactorState](t, ssoClient.do("GET", "/api/me/two-factor", "")); st.Available {
		t.Error("available for single sign-on")
	}
	expect(t, ssoClient.do("POST", "/api/me/two-factor/setup", `{"password":"x"}`), 400, "not_local")
}

// Wrong codes end a challenge and slow the account down.
func TestTwoFactorLimits(t *testing.T) {
	s := newTestServer(t, testFS())
	admin := newClient(t, s)
	admin.login()
	_, ben := newUser(t, s, admin, "ben")
	secret := []byte("12345678901234567890")
	enableTwoFactor(t, s, ben.ID, secret)
	now := func() string { return totp.Code(secret, totp.Step(time.Now())) }

	c := clientAt(t, s, 1)
	ch := signIn(t, c, "ben", "ben password long")
	for range 5 {
		expect(t, c.do("POST", "/api/auth/login/code", codeBody(ch, "000000")), 401, "invalid_code")
	}
	// The address has no attempts left.
	limited(t, c.do("POST", "/api/auth/login/code", codeBody(ch, now())))
	// The challenge is gone.
	c = clientAt(t, s, 2)
	expect(t, c.do("POST", "/api/auth/login/code", codeBody(ch, now())), 401, "challenge_expired")
	// The account has no attempts left either, from any address.
	ch = signIn(t, c, "ben", "ben password long")
	limited(t, clientAt(t, s, 3).do("POST", "/api/auth/login/code", codeBody(ch, now())))
}

func limited(t *testing.T, rec *httptest.ResponseRecorder) {
	t.Helper()
	if rec.Code != 429 || rec.Header().Get("Retry-After") == "" || decode[map[string]any](t, rec)["error"] != "rate_limited" {
		t.Errorf("not limited: %d %s", rec.Code, rec.Body)
	}
}
