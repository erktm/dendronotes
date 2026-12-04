// Package totp implements time-based one-time passwords (RFC 6238 on top of
// HOTP, RFC 4226) as authenticator apps use them: HMAC-SHA-1, 30-second
// steps, six digits. It also makes the secrets, the otpauth:// URIs that
// carry them to an app and the recovery codes that stand in for a lost app.
package totp

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"crypto/subtle"
	"encoding/base32"
	"encoding/binary"
	"net/url"
	"strings"
	"time"
)

const (
	// Period is the length of a time step.
	Period = 30 * time.Second
	// Digits is the length of a code.
	Digits = 6
	// SecretSize is the length of a secret in bytes (160 bits, RFC 4226).
	SecretSize = 20
	// Skew is how many steps before and after the current one still count,
	// for clocks that drift and codes typed at the end of their step.
	Skew = 1
)

// b32 is the alphabet of secrets as people and apps see them.
var b32 = base32.StdEncoding.WithPadding(base32.NoPadding)

// NewSecret returns a random secret.
func NewSecret() ([]byte, error) {
	s := make([]byte, SecretSize)
	if _, err := rand.Read(s); err != nil {
		return nil, err
	}
	return s, nil
}

// Encode writes a secret in base32 (no padding), the form apps accept when
// it is typed in.
func Encode(secret []byte) string { return b32.EncodeToString(secret) }

// URI is the otpauth:// address of a secret for an account, the content of
// the QR code an authenticator app scans.
func URI(secret []byte, issuer, account string) string {
	q := url.Values{}
	q.Set("secret", Encode(secret))
	q.Set("issuer", issuer)
	q.Set("algorithm", "SHA1")
	q.Set("digits", "6")
	q.Set("period", "30")
	label := url.PathEscape(issuer) + ":" + url.PathEscape(account)
	return "otpauth://totp/" + label + "?" + q.Encode()
}

// Step returns the time step t falls into.
func Step(t time.Time) int64 { return t.Unix() / int64(Period/time.Second) }

// Code returns the code of a secret for a time step.
func Code(secret []byte, step int64) string { return hotp(secret, step, Digits) }

// hotp is RFC 4226 with a counter and a number of digits.
func hotp(secret []byte, counter int64, digits int) string {
	var msg [8]byte
	binary.BigEndian.PutUint64(msg[:], uint64(counter))
	mac := hmac.New(sha1.New, secret)
	mac.Write(msg[:])
	sum := mac.Sum(nil)
	off := sum[len(sum)-1] & 0x0f
	v := binary.BigEndian.Uint32(sum[off:off+4]) & 0x7fffffff
	out := make([]byte, digits)
	for i := digits - 1; i >= 0; i-- {
		out[i] = byte('0' + v%10)
		v /= 10
	}
	return string(out)
}

// Match checks a code against the steps around now and returns the step it
// belongs to. Steps up to after are never accepted again: the caller keeps
// the last step used, so a code works only once.
func Match(secret []byte, code string, now time.Time, after int64) (int64, bool) {
	code = Clean(code)
	if len(code) != Digits {
		return 0, false
	}
	cur := Step(now)
	for d := int64(-Skew); d <= Skew; d++ {
		step := cur + d
		if step <= after {
			continue
		}
		if subtle.ConstantTimeCompare([]byte(Code(secret, step)), []byte(code)) == 1 {
			return step, true
		}
	}
	return 0, false
}

// Clean removes the spaces people type or paste between groups of digits.
func Clean(code string) string {
	return strings.Map(func(r rune) rune {
		if r == ' ' || r == '\t' || r == ' ' {
			return -1
		}
		return r
	}, strings.TrimSpace(code))
}

// IsCode reports whether s looks like a code of an app (six digits) rather
// than a recovery code.
func IsCode(s string) bool {
	s = Clean(s)
	if len(s) != Digits {
		return false
	}
	for _, r := range s {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}
