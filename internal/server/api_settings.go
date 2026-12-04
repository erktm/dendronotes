package server

import (
	"context"
	"net/http"
	"strings"
	"unicode/utf8"

	"dendronotes/internal/auth"
	"dendronotes/internal/events"
	"dendronotes/internal/httpx"
	"dendronotes/internal/soma"
)

// maxDailyFormat bounds the length of a daily note's name format.
const maxDailyFormat = 100

// handleSomaSettings returns the soma's settings for templates and daily
// notes (everyone with access uses them).
func (s *Server) handleSomaSettings(w http.ResponseWriter, r *http.Request) {
	sm, _ := somaOf(r)
	v, err := s.store.SomaSettingsOf(r.Context(), sm.ID)
	if err != nil {
		s.internalError(w, r, "reading soma settings", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, v)
}

// handleSetSomaSettings changes the soma's settings for templates and daily
// notes (editor). Fields left out keep their value. Nothing is created in the
// soma: the folders appear when a daily note or template is first used.
func (s *Server) handleSetSomaSettings(w http.ResponseWriter, r *http.Request) {
	sm, _ := somaOf(r)
	var body struct {
		TemplatesFolder *string `json:"templatesFolder"`
		DailyFolder     *string `json:"dailyFolder"`
		DailyFormat     *string `json:"dailyFormat"`
		DailyTemplate   *string `json:"dailyTemplate"`
	}
	if err := httpx.DecodeJSON(w, r, &body, 8<<10); err != nil {
		httpx.WriteDecodeError(w, err)
		return
	}
	v, err := s.store.SomaSettingsOf(r.Context(), sm.ID)
	if err != nil {
		s.internalError(w, r, "reading soma settings", err)
		return
	}
	if body.TemplatesFolder != nil {
		p, err := soma.CleanPath(strings.Trim(*body.TemplatesFolder, "/"))
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, "invalid_folder")
			return
		}
		v.TemplatesFolder = p
	}
	if body.DailyFolder != nil {
		p := strings.Trim(*body.DailyFolder, "/")
		if p != "" {
			if p, err = soma.CleanPath(p); err != nil {
				httpx.Error(w, http.StatusBadRequest, "invalid_folder")
				return
			}
		}
		v.DailyFolder = p
	}
	if body.DailyFormat != nil {
		f := strings.TrimSpace(*body.DailyFormat)
		if !validDailyFormat(f) {
			httpx.Error(w, http.StatusBadRequest, "invalid_format")
			return
		}
		v.DailyFormat = f
	}
	if body.DailyTemplate != nil {
		p := *body.DailyTemplate
		if p != "" {
			if p, err = soma.CleanPath(p); err != nil || !soma.IsNote(p) {
				httpx.Error(w, http.StatusBadRequest, "invalid_template")
				return
			}
		}
		v.DailyTemplate = p
	}
	me, _ := auth.UserFrom(r.Context())
	if err := s.store.SetSomaSettings(r.Context(), sm.ID, v, me.ID); err != nil {
		s.internalError(w, r, "storing soma settings", err)
		return
	}
	s.audit(r, "soma.settings", sm.ID, "")
	// Open clients load the settings again.
	runtimeOf(r).Hub.Publish(events.Event{Name: "settings", Data: map[string]string{"soma": sm.ID}})
	httpx.WriteJSON(w, http.StatusOK, v)
}

// validDailyFormat accepts a name format whose results are valid soma paths:
// slashes separate folders, every part is a name that may be created (none
// hidden, none empty, none of the characters Windows refuses).
func validDailyFormat(f string) bool {
	if f == "" || len(f) > maxDailyFormat || !utf8.ValidString(f) {
		return false
	}
	for part := range strings.SplitSeq(f, "/") {
		if part == "" || part[0] == '.' || strings.TrimSpace(part) != part {
			return false
		}
		for _, c := range part {
			if c < 0x20 || c == 0x7f || strings.ContainsRune(`\:*?"<>|`, c) {
				return false
			}
		}
	}
	return true
}

// followSettings lets the soma's settings follow a folder or template that
// was renamed or moved; moves into or out of the trash leave them alone, so a
// deleted daily notes folder is made anew when the daily note is used.
func (s *Server) followSettings(somaID, from, to string) error {
	inTrash := func(p string) bool { return p == soma.TrashDir || strings.HasPrefix(p, soma.TrashDir+"/") }
	if inTrash(from) || inTrash(to) {
		return nil
	}
	return s.store.MoveSomaSettings(context.Background(), somaID, from, to)
}
