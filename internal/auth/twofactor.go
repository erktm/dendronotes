package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"math"
	"net/http"
	"strconv"
	"sync"
	"time"

	"dendronotes/internal/httpx"
	"dendronotes/internal/store"
	"dendronotes/internal/totp"
)

// Two-factor sign-in for accounts with a password in dendronotes: after
// the password, the sign-in waits for a code of the authenticator app (or a
// recovery code) under a challenge, a random token that lives in memory for
// challengeTTL and allows maxCodeTries wrong codes. Codes are limited per
// client IP like passwords, and per account wrong codes (and wrong
// passwords where a code is asked for, too) count against codes. SSO,
// directory and
// proxy accounts are not affected, and sessions and API tokens work as
// before once they exist.

const (
	challengeTTL  = 5 * time.Minute
	maxCodeTries  = 5
	maxChallenges = 10_000
)

// The second factors an account can use.
const (
	FactorCode     = "code"          // from the authenticator app
	FactorRecovery = "recovery code" // used up by signing in
)

// TwoFactorIssuer names dendronotes in authenticator apps.
const TwoFactorIssuer = "dendronotes"

type challenge struct {
	userID  int64
	expires time.Time
	tries   int
}

type challenges struct {
	mu sync.Mutex
	m  map[string]*challenge // by SHA-256 of the token
}

func challengeKey(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

// add starts a challenge for an account and returns its token.
func (c *challenges) add(userID int64, now time.Time) (string, error) {
	var raw [32]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return "", err
	}
	token := base64.RawURLEncoding.EncodeToString(raw[:])
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.m == nil {
		c.m = map[string]*challenge{}
	}
	if len(c.m) >= maxChallenges {
		for k, ch := range c.m {
			if now.After(ch.expires) {
				delete(c.m, k)
			}
		}
		if len(c.m) >= maxChallenges {
			clear(c.m) // a flood: those waiting sign in again
		}
	}
	c.m[challengeKey(token)] = &challenge{userID: userID, expires: now.Add(challengeTTL)}
	return token, nil
}

// get returns the account of a valid challenge.
func (c *challenges) get(token string, now time.Time) (int64, bool) {
	if token == "" || len(token) > 128 {
		return 0, false
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	ch, ok := c.m[challengeKey(token)]
	if !ok || now.After(ch.expires) {
		delete(c.m, challengeKey(token))
		return 0, false
	}
	return ch.userID, true
}

// failed counts a wrong code; the challenge ends after maxCodeTries.
func (c *challenges) failed(token string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if ch, ok := c.m[challengeKey(token)]; ok {
		if ch.tries++; ch.tries >= maxCodeTries {
			delete(c.m, challengeKey(token))
		}
	}
}

func (c *challenges) drop(token string) {
	c.mu.Lock()
	delete(c.m, challengeKey(token))
	c.mu.Unlock()
}

// ChallengeResponse answers a correct password of an account with
// two-factor sign-in: the code comes next (POST /api/auth/login/code).
type ChallengeResponse struct {
	TwoFactor bool   `json:"twoFactor"`
	Challenge string `json:"challenge"`
}

// askSecondFactor answers a correct password with a challenge.
func (a *Authenticator) askSecondFactor(w http.ResponseWriter, r *http.Request, u store.User, ip string) {
	token, err := a.pending.add(u.ID, time.Now())
	if err != nil {
		a.log.Error("starting a two-factor challenge", "err", err)
		httpx.Error(w, http.StatusInternalServerError, "internal_error")
		return
	}
	a.log.Info("password accepted, waiting for the second factor", "ip", ip, "user", u.Username)
	httpx.WriteJSON(w, http.StatusOK, ChallengeResponse{TwoFactor: true, Challenge: token})
}

// HandleLoginCode completes a sign-in with the code of the authenticator
// app or a recovery code.
func (a *Authenticator) HandleLoginCode(w http.ResponseWriter, r *http.Request) {
	if a.cfg.Mode != ModeLocal {
		httpx.Error(w, http.StatusNotFound, "not_available")
		return
	}
	ip := a.ips.ClientIP(r).String()
	var body struct {
		Challenge string `json:"challenge"`
		Code      string `json:"code"`
	}
	if err := httpx.DecodeJSON(w, r, &body, 4096); err != nil {
		httpx.WriteDecodeError(w, err)
		return
	}
	if ok, wait := a.codeIPs.allow(ip); !ok {
		a.log.Warn("two-factor code rate limited", "ip", ip)
		writeRateLimited(w, wait)
		return
	}
	ctx := r.Context()
	userID, ok := a.pending.get(body.Challenge, time.Now())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "challenge_expired")
		return
	}
	u, err := a.store.UserByID(ctx, userID)
	if err != nil || u.Source != store.SourceLocal || !u.TwoFactor {
		a.pending.drop(body.Challenge)
		httpx.Error(w, http.StatusUnauthorized, "challenge_expired")
		return
	}
	if !a.LimitSecondFactor(w, u) {
		return
	}
	factor, ok, err := a.CheckSecondFactor(ctx, u, body.Code)
	if err != nil {
		a.log.Error("checking a two-factor code", "err", err)
		httpx.Error(w, http.StatusInternalServerError, "internal_error")
		return
	}
	if !ok {
		a.pending.failed(body.Challenge)
		a.SecondFactorFailed(u)
		a.counted("password", false)
		a.log.Warn("login failed", "ip", ip, "user", u.Username, "reason", "two-factor code")
		a.store.Audit(ctx, store.AuditEntry{ActorID: u.ID, Actor: u.Username, Action: "login.failed", Detail: "two-factor code", IP: ip})
		httpx.Error(w, http.StatusUnauthorized, "invalid_code")
		return
	}
	a.pending.drop(body.Challenge)
	a.startSessionAs(w, r, u, ip, "password", "password, "+factor)
}

// LimitSecondFactor refuses checks of two-factor codes (and of the
// passwords around them) for an account with too many failures (see
// SecondFactorFailed); false means the answer was written.
func (a *Authenticator) LimitSecondFactor(w http.ResponseWriter, u store.User) bool {
	if ok, wait := a.codes.check(codesKey(u)); !ok {
		a.log.Warn("two-factor checks rate limited", "user", u.Username)
		writeRateLimited(w, wait)
		return false
	}
	return true
}

// SecondFactorFailed counts a wrong code or password against the account.
func (a *Authenticator) SecondFactorFailed(u store.User) { a.codes.spend(codesKey(u)) }

func codesKey(u store.User) string { return "u:" + strconv.FormatInt(u.ID, 10) }

// CheckSecondFactor checks a code of the authenticator app (six digits,
// each time step works once) or spends a recovery code. It returns which
// of the two it was.
func (a *Authenticator) CheckSecondFactor(ctx context.Context, u store.User, code string) (string, bool, error) {
	if totp.IsCode(code) {
		secret, last, on, err := a.store.TwoFactorSecret(ctx, u.ID)
		if errors.Is(err, store.ErrNotFound) || (err == nil && !on) {
			return FactorCode, false, nil
		}
		if err != nil {
			return FactorCode, false, err
		}
		step, ok := totp.Match(secret, code, time.Now(), last)
		if !ok {
			return FactorCode, false, nil
		}
		ok, err = a.store.UseTwoFactorStep(ctx, u.ID, step)
		return FactorCode, ok, err
	}
	ok, err := a.store.UseRecoveryCode(ctx, u.ID, totp.NormalizeRecovery(code))
	return FactorRecovery, ok, err
}

// MayUseTwoFactor reports whether an account can turn on two-factor
// sign-in: it signs in with a password of its own in dendronotes.
func (a *Authenticator) MayUseTwoFactor(u store.User) bool {
	return a.cfg.Mode == ModeLocal && a.mayUsePassword(u)
}

func writeRateLimited(w http.ResponseWriter, wait time.Duration) {
	secs := int(math.Ceil(wait.Seconds()))
	w.Header().Set("Retry-After", strconv.Itoa(secs))
	httpx.WriteJSON(w, http.StatusTooManyRequests, map[string]any{"error": "rate_limited", "retryAfter": secs})
}
