package totp

import (
	"crypto/rand"
	"strings"
)

// Recovery codes sign in once each when the app is lost: 16 characters of
// lowercase base32 (80 bits), shown in groups of four.

const (
	// RecoveryCount is how many recovery codes an account gets at a time.
	RecoveryCount = 10
	recoveryLen   = 16
)

// RecoveryCodes returns n new codes in the form they are shown in
// (xxxx-xxxx-xxxx-xxxx).
func RecoveryCodes(n int) ([]string, error) {
	out := make([]string, 0, n)
	raw := make([]byte, recoveryLen*5/8)
	for range n {
		if _, err := rand.Read(raw); err != nil {
			return nil, err
		}
		s := strings.ToLower(b32.EncodeToString(raw))
		out = append(out, s[0:4]+"-"+s[4:8]+"-"+s[8:12]+"-"+s[12:16])
	}
	return out, nil
}

// NormalizeRecovery turns a typed recovery code into its stored form
// (lowercase, without dashes and spaces); "" if it cannot be one.
func NormalizeRecovery(s string) string {
	s = strings.Map(func(r rune) rune {
		switch {
		case r == '-' || r == ' ' || r == '\t' || r == ' ':
			return -1
		case r >= 'A' && r <= 'Z':
			return r + ('a' - 'A')
		}
		return r
	}, s)
	if len(s) != recoveryLen {
		return ""
	}
	for _, r := range s {
		if !(r >= 'a' && r <= 'z') && !(r >= '2' && r <= '7') {
			return ""
		}
	}
	return s
}
