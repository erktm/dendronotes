package totp

import (
	"net/url"
	"strings"
	"testing"
	"time"
)

// The SHA-1 vectors of RFC 6238, appendix B (eight digits).
func TestRFC6238(t *testing.T) {
	secret := []byte("12345678901234567890")
	for _, c := range []struct {
		unix int64
		want string
	}{
		{59, "94287082"},
		{1111111109, "07081804"},
		{1111111111, "14050471"},
		{1234567890, "89005924"},
		{2000000000, "69279037"},
		{20000000000, "65353130"},
	} {
		step := Step(time.Unix(c.unix, 0))
		if got := hotp(secret, step, 8); got != c.want {
			t.Errorf("T=%d: %s, want %s", c.unix, got, c.want)
		}
		if got := Code(secret, step); got != c.want[2:] {
			t.Errorf("T=%d six digits: %s, want %s", c.unix, got, c.want[2:])
		}
	}
}

func TestMatch(t *testing.T) {
	secret := []byte("12345678901234567890")
	now := time.Unix(1111111111, 0)
	cur := Step(now)
	for d := int64(-1); d <= 1; d++ {
		code := Code(secret, cur+d)
		step, ok := Match(secret, code[:3]+" "+code[3:], now, 0)
		if !ok || step != cur+d {
			t.Errorf("step %+d: %d %v", d, step, ok)
		}
		// Used once, never again.
		if _, ok := Match(secret, code, now, cur+d); ok {
			t.Errorf("step %+d matched again", d)
		}
	}
	for _, d := range []int64{-2, 2} {
		if _, ok := Match(secret, Code(secret, cur+d), now, 0); ok {
			t.Errorf("step %+d is outside the window but matched", d)
		}
	}
	for _, bad := range []string{"", "12345", "1234567", "abcdef"} {
		if _, ok := Match(secret, bad, now, 0); ok {
			t.Errorf("%q matched", bad)
		}
	}
}

func TestURI(t *testing.T) {
	secret := []byte("12345678901234567890")
	u, err := url.Parse(URI(secret, "dendronotes", "anna maria"))
	if err != nil {
		t.Fatal(err)
	}
	if u.Scheme != "otpauth" || u.Host != "totp" || u.Path != "/dendronotes:anna maria" {
		t.Errorf("uri %s", u)
	}
	q := u.Query()
	if q.Get("secret") != "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ" || q.Get("issuer") != "dendronotes" ||
		q.Get("digits") != "6" || q.Get("period") != "30" || q.Get("algorithm") != "SHA1" {
		t.Errorf("query %v", q)
	}
}

func TestSecret(t *testing.T) {
	a, err := NewSecret()
	if err != nil {
		t.Fatal(err)
	}
	b, _ := NewSecret()
	if len(a) != SecretSize || string(a) == string(b) {
		t.Errorf("secrets %x %x", a, b)
	}
	if len(Encode(a)) != 32 || strings.Contains(Encode(a), "=") {
		t.Errorf("encoded %q", Encode(a))
	}
}

func TestRecoveryCodes(t *testing.T) {
	codes, err := RecoveryCodes(RecoveryCount)
	if err != nil {
		t.Fatal(err)
	}
	seen := map[string]bool{}
	for _, c := range codes {
		if len(c) != 19 || strings.Count(c, "-") != 3 {
			t.Errorf("code %q", c)
		}
		n := NormalizeRecovery(c)
		if n == "" || seen[n] {
			t.Errorf("code %q normalized to %q", c, n)
		}
		seen[n] = true
		if NormalizeRecovery(" "+strings.ToUpper(strings.ReplaceAll(c, "-", " "))+" ") != n {
			t.Errorf("typed variants of %q", c)
		}
	}
	for _, bad := range []string{"", "abcd-efgh", "abcd-efgh-ijkl-mno1", "abcd-efgh-ijkl-mnop-q"} {
		if NormalizeRecovery(bad) != "" {
			t.Errorf("%q accepted", bad)
		}
	}
	if IsCode("abcd-efgh-ijkl-mnop") || !IsCode("123 456") || IsCode("12345a") {
		t.Error("IsCode")
	}
}
