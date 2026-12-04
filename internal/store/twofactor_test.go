package store

import (
	"context"
	"errors"
	"testing"
)

func TestTwoFactor(t *testing.T) {
	s := open(t, t.TempDir())
	ctx := context.Background()
	anna := user(t, s, "anna", RoleUser)
	ben := user(t, s, "ben", RoleUser)

	if tf, err := s.TwoFactorOf(ctx, anna.ID); err != nil || tf.On {
		t.Fatalf("new account: %+v %v", tf, err)
	}
	if _, _, _, err := s.TwoFactorSecret(ctx, anna.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("secret without setup: %v", err)
	}
	if err := s.EnableTwoFactor(ctx, anna.ID, 5, nil); !errors.Is(err, ErrNoSetup) {
		t.Errorf("enabled without setup: %v", err)
	}

	// A setup can be started again; the newest secret counts.
	if err := s.StartTwoFactor(ctx, anna.ID, []byte("first")); err != nil {
		t.Fatal(err)
	}
	if err := s.StartTwoFactor(ctx, anna.ID, []byte("second")); err != nil {
		t.Fatal(err)
	}
	secret, last, on, err := s.TwoFactorSecret(ctx, anna.ID)
	if err != nil || string(secret) != "second" || last != 0 || on {
		t.Fatalf("waiting setup: %q %d %v %v", secret, last, on, err)
	}
	if u, _ := s.UserByID(ctx, anna.ID); u.TwoFactor {
		t.Error("on before the first code")
	}

	codes := []string{"aaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbb", "cccccccccccccccc"}
	if err := s.EnableTwoFactor(ctx, anna.ID, 100, codes); err != nil {
		t.Fatal(err)
	}
	if err := s.EnableTwoFactor(ctx, anna.ID, 101, codes); !errors.Is(err, ErrNoSetup) {
		t.Errorf("enabled twice: %v", err)
	}
	if err := s.StartTwoFactor(ctx, anna.ID, []byte("third")); !errors.Is(err, ErrTwoFactorOn) {
		t.Errorf("new setup while on: %v", err)
	}
	u, _ := s.UserByID(ctx, anna.ID)
	if !u.TwoFactor {
		t.Error("user does not show two-factor sign-in")
	}
	if all, _ := s.Users(ctx); !all[0].TwoFactor || all[1].TwoFactor {
		t.Errorf("users list: %+v", all)
	}
	tf, _ := s.TwoFactorOf(ctx, anna.ID)
	if !tf.On || tf.Since.IsZero() || tf.RecoveryCodes != 3 {
		t.Errorf("state: %+v", tf)
	}

	// Steps work once and only forward.
	for _, c := range []struct {
		step int64
		ok   bool
	}{{100, false}, {99, false}, {101, true}, {101, false}, {103, true}} {
		if ok, err := s.UseTwoFactorStep(ctx, anna.ID, c.step); err != nil || ok != c.ok {
			t.Errorf("step %d: %v %v, want %v", c.step, ok, err, c.ok)
		}
	}

	// Recovery codes work once, only for their account.
	if ok, _ := s.UseRecoveryCode(ctx, ben.ID, "aaaaaaaaaaaaaaaa"); ok {
		t.Error("another account's code worked")
	}
	if ok, _ := s.UseRecoveryCode(ctx, anna.ID, "aaaaaaaaaaaaaaaa"); !ok {
		t.Error("code did not work")
	}
	if ok, _ := s.UseRecoveryCode(ctx, anna.ID, "aaaaaaaaaaaaaaaa"); ok {
		t.Error("code worked twice")
	}
	var stored string
	if err := s.db.QueryRow(`SELECT code_hash FROM recovery_codes WHERE user_id = ? LIMIT 1`, anna.ID).Scan(&stored); err != nil ||
		stored == "bbbbbbbbbbbbbbbb" || len(stored) != 64 {
		t.Errorf("stored code %q %v", stored, err)
	}
	if err := s.ReplaceRecoveryCodes(ctx, anna.ID, []string{"dddddddddddddddd"}); err != nil {
		t.Fatal(err)
	}
	if ok, _ := s.UseRecoveryCode(ctx, anna.ID, "bbbbbbbbbbbbbbbb"); ok {
		t.Error("replaced code worked")
	}
	if tf, _ := s.TwoFactorOf(ctx, anna.ID); tf.RecoveryCodes != 1 {
		t.Errorf("codes left %d", tf.RecoveryCodes)
	}
	if err := s.ReplaceRecoveryCodes(ctx, ben.ID, codes); !errors.Is(err, ErrTwoFactorOff) {
		t.Errorf("codes for an account without two-factor sign-in: %v", err)
	}

	// Sessions and tokens see the flag too.
	token, _ := s.CreateSession(ctx, anna.ID, 3600e9, "", "")
	if u, _, ok := s.LookupSession(ctx, token, 3600e9); !ok || !u.TwoFactor {
		t.Errorf("session user %+v", u)
	}

	if was, err := s.DisableTwoFactor(ctx, anna.ID); err != nil || !was {
		t.Errorf("disable: %v %v", was, err)
	}
	if was, _ := s.DisableTwoFactor(ctx, anna.ID); was {
		t.Error("disabled twice")
	}
	if _, _, _, err := s.TwoFactorSecret(ctx, anna.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("secret kept: %v", err)
	}
	if ok, _ := s.UseRecoveryCode(ctx, anna.ID, "dddddddddddddddd"); ok {
		t.Error("code kept")
	}
	if u, _ := s.UserByID(ctx, anna.ID); u.TwoFactor {
		t.Error("still on")
	}
	// Deleting an account takes everything with it.
	_ = s.StartTwoFactor(ctx, ben.ID, []byte("x"))
	_ = s.EnableTwoFactor(ctx, ben.ID, 1, codes)
	if err := s.DeleteUser(ctx, ben.ID); err != nil {
		t.Fatal(err)
	}
	var n int
	_ = s.db.QueryRow(`SELECT (SELECT COUNT(*) FROM two_factor) + (SELECT COUNT(*) FROM recovery_codes)`).Scan(&n)
	if n != 0 {
		t.Errorf("%d rows left after deleting the account", n)
	}
}
