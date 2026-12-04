package store

import (
	"context"
	"database/sql"
	"errors"
	"strconv"
	"time"
)

// Two-factor sign-in: a secret shared with an authenticator app
// (two_factor) and one-use recovery codes (recovery_codes, SHA-256 only).
// It is on when users.two_factor_at is set; a two_factor row without it is
// a setup waiting for its first code. The secret leaves the store only for
// checking codes, never through the API.

// Errors of two-factor changes.
var (
	ErrTwoFactorOn  = errors.New("two-factor sign-in is on already")
	ErrTwoFactorOff = errors.New("two-factor sign-in is off")
	ErrNoSetup      = errors.New("no two-factor setup waiting")
)

// TwoFactor describes an account's two-factor sign-in.
type TwoFactor struct {
	On            bool      `json:"on"`
	Since         time.Time `json:"since"`
	RecoveryCodes int       `json:"recoveryCodes"` // left unused
}

// recoveryHash is what is kept of a recovery code (normalized, see
// totp.NormalizeRecovery); the account is part of it.
func recoveryHash(userID int64, code string) string {
	return tokenHash("recovery:" + strconv.FormatInt(userID, 10) + ":" + code)
}

// TwoFactorOf returns the state of an account's two-factor sign-in.
func (s *Store) TwoFactorOf(ctx context.Context, userID int64) (TwoFactor, error) {
	var since int64
	var tf TwoFactor
	err := s.db.QueryRowContext(ctx, `SELECT u.two_factor_at,
		(SELECT COUNT(*) FROM recovery_codes r WHERE r.user_id = u.id) FROM users u WHERE u.id = ?`, userID).
		Scan(&since, &tf.RecoveryCodes)
	if errors.Is(err, sql.ErrNoRows) {
		return TwoFactor{}, ErrNotFound
	}
	tf.On, tf.Since = since != 0, fromUnix(since)
	if !tf.On {
		tf.RecoveryCodes = 0
	}
	return tf, err
}

// StartTwoFactor keeps a new secret for an account whose two-factor sign-in
// is off, replacing a setup that was not finished.
func (s *Store) StartTwoFactor(ctx context.Context, userID int64, secret []byte) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var since int64
	err = tx.QueryRowContext(ctx, `SELECT two_factor_at FROM users WHERE id = ?`, userID).Scan(&since)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if since != 0 {
		return ErrTwoFactorOn
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO two_factor (user_id, secret, last_step, created_at) VALUES (?, ?, 0, ?)
		ON CONFLICT (user_id) DO UPDATE SET secret = excluded.secret, last_step = 0, created_at = excluded.created_at`,
		userID, secret, s.unixNow()); err != nil {
		return err
	}
	return tx.Commit()
}

// TwoFactorSecret returns an account's secret, the newest time step used
// with it and whether two-factor sign-in is on (false: a setup waiting).
// ErrNotFound if there is neither.
func (s *Store) TwoFactorSecret(ctx context.Context, userID int64) ([]byte, int64, bool, error) {
	var (
		secret []byte
		last   int64
		since  int64
	)
	err := s.db.QueryRowContext(ctx, `SELECT t.secret, t.last_step, u.two_factor_at
		FROM two_factor t JOIN users u ON u.id = t.user_id WHERE t.user_id = ?`, userID).Scan(&secret, &last, &since)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, 0, false, ErrNotFound
	}
	return secret, last, since != 0, err
}

// UseTwoFactorStep records that a code of a time step was used; false if
// that step or a later one was used before (the code was replayed).
func (s *Store) UseTwoFactorStep(ctx context.Context, userID, step int64) (bool, error) {
	res, err := s.db.ExecContext(ctx, `UPDATE two_factor SET last_step = ? WHERE user_id = ? AND last_step < ?`,
		step, userID, step)
	if err != nil {
		return false, err
	}
	n, _ := res.RowsAffected()
	return n == 1, nil
}

// EnableTwoFactor turns two-factor sign-in on after the first code (of
// step) matched the waiting setup, with new recovery codes (normalized).
func (s *Store) EnableTwoFactor(ctx context.Context, userID, step int64, codes []string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	res, err := tx.ExecContext(ctx, `UPDATE two_factor SET last_step = ? WHERE user_id = ?
		AND EXISTS (SELECT 1 FROM users WHERE id = ? AND two_factor_at = 0)`, step, userID, userID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNoSetup
	}
	if _, err := tx.ExecContext(ctx, `UPDATE users SET two_factor_at = ? WHERE id = ?`, s.unixNow(), userID); err != nil {
		return err
	}
	if err := replaceRecoveryCodes(ctx, tx, userID, codes); err != nil {
		return err
	}
	return tx.Commit()
}

// ReplaceRecoveryCodes gives an account new recovery codes (normalized);
// the old ones stop working.
func (s *Store) ReplaceRecoveryCodes(ctx context.Context, userID int64, codes []string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var since int64
	if err := tx.QueryRowContext(ctx, `SELECT two_factor_at FROM users WHERE id = ?`, userID).Scan(&since); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return ErrNotFound
		}
		return err
	}
	if since == 0 {
		return ErrTwoFactorOff
	}
	if err := replaceRecoveryCodes(ctx, tx, userID, codes); err != nil {
		return err
	}
	return tx.Commit()
}

func replaceRecoveryCodes(ctx context.Context, tx *sql.Tx, userID int64, codes []string) error {
	if _, err := tx.ExecContext(ctx, `DELETE FROM recovery_codes WHERE user_id = ?`, userID); err != nil {
		return err
	}
	for _, c := range codes {
		if _, err := tx.ExecContext(ctx, `INSERT OR IGNORE INTO recovery_codes (user_id, code_hash) VALUES (?, ?)`,
			userID, recoveryHash(userID, c)); err != nil {
			return err
		}
	}
	return nil
}

// UseRecoveryCode spends a recovery code (normalized); false if the account
// has no such code.
func (s *Store) UseRecoveryCode(ctx context.Context, userID int64, code string) (bool, error) {
	if code == "" {
		return false, nil
	}
	res, err := s.db.ExecContext(ctx, `DELETE FROM recovery_codes WHERE user_id = ? AND code_hash = ?
		AND EXISTS (SELECT 1 FROM users WHERE id = ? AND two_factor_at != 0)`, userID, recoveryHash(userID, code), userID)
	if err != nil {
		return false, err
	}
	n, _ := res.RowsAffected()
	return n == 1, nil
}

// DisableTwoFactor turns two-factor sign-in off and forgets the secret, a
// waiting setup and the recovery codes. It reports whether it was on.
func (s *Store) DisableTwoFactor(ctx context.Context, userID int64) (bool, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	res, err := tx.ExecContext(ctx, `UPDATE users SET two_factor_at = 0 WHERE id = ? AND two_factor_at != 0`, userID)
	if err != nil {
		return false, err
	}
	n, _ := res.RowsAffected()
	for _, q := range []string{`DELETE FROM two_factor WHERE user_id = ?`, `DELETE FROM recovery_codes WHERE user_id = ?`} {
		if _, err := tx.ExecContext(ctx, q, userID); err != nil {
			return false, err
		}
	}
	return n == 1, tx.Commit()
}
