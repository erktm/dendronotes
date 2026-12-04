package server

import (
	"errors"
	"net/http"
	"time"

	"dendronotes/internal/auth"
	"dendronotes/internal/httpx"
	"dendronotes/internal/qr"
	"dendronotes/internal/store"
	"dendronotes/internal/totp"
)

// Two-factor sign-in of the own account (/api/me/two-factor, never for API
// tokens) and the admins' way to switch it off. Turning it on takes the
// password, then the first code of the app; turning it off or making new
// recovery codes takes the password and a code. The secret is shown once,
// during the setup, and never again.

// twoFactorState is GET /api/me/two-factor.
type twoFactorState struct {
	Available     bool       `json:"available"` // the account signs in with a password here
	On            bool       `json:"on"`
	Since         *time.Time `json:"since,omitempty"`
	RecoveryCodes int        `json:"recoveryCodes"` // left unused
}

func (s *Server) handleTwoFactor(w http.ResponseWriter, r *http.Request) {
	me, _ := auth.UserFrom(r.Context())
	tf, err := s.store.TwoFactorOf(r.Context(), me.ID)
	if err != nil {
		s.internalError(w, r, "reading two-factor state", err)
		return
	}
	out := twoFactorState{Available: s.auth.MayUseTwoFactor(me), On: tf.On, RecoveryCodes: tf.RecoveryCodes}
	if tf.On {
		out.Since = &tf.Since
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// twoFactorSetup carries a new secret to the app: as text and as the QR
// code of its otpauth:// address (SVG path data in a view box of
// qr.size×qr.size, quiet zone included).
type twoFactorSetup struct {
	Secret string `json:"secret"`
	URI    string `json:"uri"`
	QR     struct {
		Size int    `json:"size"`
		Path string `json:"path"`
	} `json:"qr"`
}

const qrQuiet = 4 // modules of quiet zone around a QR code

// handleTwoFactorSetup checks the password and makes a new secret that
// waits for its first code.
func (s *Server) handleTwoFactorSetup(w http.ResponseWriter, r *http.Request) {
	me, _ := auth.UserFrom(r.Context())
	var body struct {
		Password string `json:"password"`
	}
	if err := httpx.DecodeJSON(w, r, &body, 4096); err != nil {
		httpx.WriteDecodeError(w, err)
		return
	}
	if !s.auth.MayUseTwoFactor(me) {
		httpx.Error(w, http.StatusBadRequest, "not_local")
		return
	}
	if me.TwoFactor {
		httpx.Error(w, http.StatusConflict, "two_factor_on")
		return
	}
	if !s.auth.LimitSecondFactor(w, me) {
		return
	}
	if !s.auth.CheckPassword(me, body.Password) {
		s.auth.SecondFactorFailed(me)
		s.audit(r, "two_factor.failed", me.Username, "on: password")
		httpx.Error(w, http.StatusForbidden, "wrong_password")
		return
	}
	secret, err := totp.NewSecret()
	if err != nil {
		s.internalError(w, r, "making a two-factor secret", err)
		return
	}
	if err := s.store.StartTwoFactor(r.Context(), me.ID, secret); errors.Is(err, store.ErrTwoFactorOn) {
		httpx.Error(w, http.StatusConflict, "two_factor_on")
		return
	} else if err != nil {
		s.internalError(w, r, "starting two-factor setup", err)
		return
	}
	var out twoFactorSetup
	out.Secret = totp.Encode(secret)
	out.URI = totp.URI(secret, auth.TwoFactorIssuer, me.Username)
	code, err := qr.Encode([]byte(out.URI))
	if err != nil {
		s.internalError(w, r, "drawing the QR code", err)
		return
	}
	out.QR.Size, out.QR.Path = code.Size+2*qrQuiet, code.Path(qrQuiet)
	w.Header().Set("Cache-Control", "no-store")
	httpx.WriteJSON(w, http.StatusOK, out)
}

// handleTwoFactorEnable turns two-factor sign-in on with the first code of
// the waiting setup and answers with the recovery codes (shown once).
func (s *Server) handleTwoFactorEnable(w http.ResponseWriter, r *http.Request) {
	me, _ := auth.UserFrom(r.Context())
	var body struct {
		Code string `json:"code"`
	}
	if err := httpx.DecodeJSON(w, r, &body, 4096); err != nil {
		httpx.WriteDecodeError(w, err)
		return
	}
	if !s.auth.MayUseTwoFactor(me) {
		httpx.Error(w, http.StatusBadRequest, "not_local")
		return
	}
	if !s.auth.LimitSecondFactor(w, me) {
		return
	}
	ctx := r.Context()
	secret, _, on, err := s.store.TwoFactorSecret(ctx, me.ID)
	switch {
	case errors.Is(err, store.ErrNotFound):
		httpx.Error(w, http.StatusConflict, "no_setup")
		return
	case err != nil:
		s.internalError(w, r, "reading two-factor setup", err)
		return
	case on:
		httpx.Error(w, http.StatusConflict, "two_factor_on")
		return
	}
	step, ok := totp.Match(secret, body.Code, time.Now(), 0)
	if !ok {
		s.auth.SecondFactorFailed(me)
		httpx.Error(w, http.StatusBadRequest, "invalid_code")
		return
	}
	codes, stored, ok := s.newRecoveryCodes(w, r)
	if !ok {
		return
	}
	if err := s.store.EnableTwoFactor(ctx, me.ID, step, stored); errors.Is(err, store.ErrNoSetup) {
		httpx.Error(w, http.StatusConflict, "no_setup")
		return
	} else if err != nil {
		s.internalError(w, r, "turning on two-factor sign-in", err)
		return
	}
	s.audit(r, "two_factor.on", me.Username, "")
	s.mailTwoFactor(ctx, me, "on", nil)
	w.Header().Set("Cache-Control", "no-store")
	httpx.WriteJSON(w, http.StatusOK, map[string][]string{"recoveryCodes": codes})
}

// newRecoveryCodes makes the codes to show and their stored form.
func (s *Server) newRecoveryCodes(w http.ResponseWriter, r *http.Request) (shown, stored []string, ok bool) {
	shown, err := totp.RecoveryCodes(totp.RecoveryCount)
	if err != nil {
		s.internalError(w, r, "making recovery codes", err)
		return nil, nil, false
	}
	for _, c := range shown {
		stored = append(stored, totp.NormalizeRecovery(c))
	}
	return shown, stored, true
}

// confirmTwoFactor checks the password and a code (of the app or a
// recovery code) of an account with two-factor sign-in; false means the
// answer was written.
func (s *Server) confirmTwoFactor(w http.ResponseWriter, r *http.Request, action string) (store.User, bool) {
	me, _ := auth.UserFrom(r.Context())
	var body struct {
		Password string `json:"password"`
		Code     string `json:"code"`
	}
	if err := httpx.DecodeJSON(w, r, &body, 4096); err != nil {
		httpx.WriteDecodeError(w, err)
		return me, false
	}
	if !me.TwoFactor {
		httpx.Error(w, http.StatusConflict, "two_factor_off")
		return me, false
	}
	if !s.auth.LimitSecondFactor(w, me) {
		return me, false
	}
	if !s.auth.CheckPassword(me, body.Password) {
		s.auth.SecondFactorFailed(me)
		s.audit(r, "two_factor.failed", me.Username, action+": password")
		httpx.Error(w, http.StatusForbidden, "wrong_password")
		return me, false
	}
	_, ok, err := s.auth.CheckSecondFactor(r.Context(), me, body.Code)
	if err != nil {
		s.internalError(w, r, "checking a two-factor code", err)
		return me, false
	}
	if !ok {
		s.auth.SecondFactorFailed(me)
		s.audit(r, "two_factor.failed", me.Username, action+": code")
		httpx.Error(w, http.StatusForbidden, "invalid_code")
		return me, false
	}
	return me, true
}

// handleTwoFactorDisable turns the own two-factor sign-in off (password and
// code).
func (s *Server) handleTwoFactorDisable(w http.ResponseWriter, r *http.Request) {
	me, ok := s.confirmTwoFactor(w, r, "off")
	if !ok {
		return
	}
	if _, err := s.store.DisableTwoFactor(r.Context(), me.ID); err != nil {
		s.internalError(w, r, "turning off two-factor sign-in", err)
		return
	}
	s.audit(r, "two_factor.off", me.Username, "")
	s.mailTwoFactor(r.Context(), me, "off", nil)
	httpx.WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// handleTwoFactorRecoveryCodes replaces the recovery codes (password and
// code); the new ones are in the answer only.
func (s *Server) handleTwoFactorRecoveryCodes(w http.ResponseWriter, r *http.Request) {
	me, ok := s.confirmTwoFactor(w, r, "recovery codes")
	if !ok {
		return
	}
	codes, stored, ok := s.newRecoveryCodes(w, r)
	if !ok {
		return
	}
	if err := s.store.ReplaceRecoveryCodes(r.Context(), me.ID, stored); errors.Is(err, store.ErrTwoFactorOff) {
		httpx.Error(w, http.StatusConflict, "two_factor_off")
		return
	} else if err != nil {
		s.internalError(w, r, "replacing recovery codes", err)
		return
	}
	s.audit(r, "two_factor.recovery_codes", me.Username, "")
	s.mailTwoFactor(r.Context(), me, "codes", nil)
	w.Header().Set("Cache-Control", "no-store")
	httpx.WriteJSON(w, http.StatusOK, map[string][]string{"recoveryCodes": codes})
}

// handleAdminDisableTwoFactor switches an account's two-factor sign-in off
// (the way back in for someone who lost the app and the recovery codes).
func (s *Server) handleAdminDisableTwoFactor(w http.ResponseWriter, r *http.Request) {
	u, ok := s.pathUser(w, r)
	if !ok {
		return
	}
	was, err := s.store.DisableTwoFactor(r.Context(), u.ID)
	if err != nil {
		s.internalError(w, r, "turning off two-factor sign-in", err)
		return
	}
	if !was {
		httpx.Error(w, http.StatusConflict, "two_factor_off")
		return
	}
	s.audit(r, "user.two_factor.off", u.Username, "")
	me, _ := auth.UserFrom(r.Context())
	s.mailTwoFactor(r.Context(), u, "off", &me)
	httpx.WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
}
