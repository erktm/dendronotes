package server

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"dendronotes/internal/auth"
	"dendronotes/internal/httpx"
	"dendronotes/internal/mail"
	"dendronotes/internal/store"
)

// Broadcasts: messages the admins send by email to everyone, to groups or
// to single accounts (store/broadcasts.go). Only with email configured.

const broadcastsListed = 100

// broadcastTo is the audience the administration sends.
type broadcastTo struct {
	Everyone bool    `json:"everyone"`
	Groups   []int64 `json:"groups"`
	Users    []int64 `json:"users"`
}

// recipient is an account a broadcast reaches.
type recipient struct {
	user store.User
	addr string
}

func (s *Server) handleAdminBroadcasts(w http.ResponseWriter, r *http.Request) {
	if s.mail == nil {
		httpx.Error(w, http.StatusNotFound, "not_available")
		return
	}
	list, err := s.store.Broadcasts(r.Context(), broadcastsListed)
	if err != nil {
		s.internalError(w, r, "listing broadcasts", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"broadcasts": list})
}

// audienceOf checks the chosen groups and accounts and names them; false
// means the answer was written.
func (s *Server) audienceOf(w http.ResponseWriter, r *http.Request, to broadcastTo) (store.Audience, store.BroadcastTo, bool) {
	a := store.Audience{Everyone: to.Everyone}
	names := store.BroadcastTo{Everyone: to.Everyone, Groups: []string{}, People: []string{}}
	refuse := func(what, code string, err error) (store.Audience, store.BroadcastTo, bool) {
		if errors.Is(err, store.ErrNotFound) {
			httpx.Error(w, http.StatusBadRequest, code)
		} else {
			s.internalError(w, r, what, err)
		}
		return store.Audience{}, store.BroadcastTo{}, false
	}
	for _, id := range to.Groups {
		g, err := s.store.GroupByID(r.Context(), id)
		if err != nil {
			return refuse("group lookup", "unknown_group", err)
		}
		if g.Everyone {
			a.Everyone, names.Everyone = true, true
			continue
		}
		a.Groups, names.Groups = append(a.Groups, g.ID), append(names.Groups, g.Name)
	}
	for _, id := range to.Users {
		u, err := s.store.UserByID(r.Context(), id)
		if err != nil {
			return refuse("account lookup", "unknown_user", err)
		}
		a.Users, names.People = append(a.Users, u.ID), append(names.People, u.Name())
	}
	if a.Everyone {
		a.Groups, a.Users = nil, nil
		names.Groups, names.People = []string{}, []string{}
	}
	return a, names, true
}

// recipientsOf lists who an audience reaches, every address once, and the
// names of those without a usable one.
func (s *Server) recipientsOf(ctx context.Context, a store.Audience) ([]recipient, []string, error) {
	users, err := s.store.AudienceUsers(ctx, a)
	if err != nil {
		return nil, nil, err
	}
	var out []recipient
	without := []string{}
	seen := map[string]bool{}
	for _, u := range users {
		addr, err := mail.Recipient(u.Email)
		if u.Email == "" || err != nil {
			without = append(without, u.Name())
			continue
		}
		if key := strings.ToLower(addr); !seen[key] {
			seen[key] = true
			out = append(out, recipient{user: u, addr: addr})
		}
	}
	return out, without, nil
}

// handleAdminBroadcastRecipients tells how many people an audience reaches
// and who has no address, before anything is sent.
func (s *Server) handleAdminBroadcastRecipients(w http.ResponseWriter, r *http.Request) {
	if s.mail == nil {
		httpx.Error(w, http.StatusNotFound, "not_available")
		return
	}
	var body broadcastTo
	if err := httpx.DecodeJSON(w, r, &body, 64<<10); err != nil {
		httpx.WriteDecodeError(w, err)
		return
	}
	a, _, ok := s.audienceOf(w, r, body)
	if !ok {
		return
	}
	list, without, err := s.recipientsOf(r.Context(), a)
	if err != nil {
		s.internalError(w, r, "listing recipients", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"recipients": len(list), "withoutAddress": without})
}

func (s *Server) handleAdminSendBroadcast(w http.ResponseWriter, r *http.Request) {
	if s.mail == nil {
		httpx.Error(w, http.StatusNotFound, "not_available")
		return
	}
	var body struct {
		Subject string      `json:"subject"`
		Message string      `json:"message"`
		To      broadcastTo `json:"to"`
	}
	if err := httpx.DecodeJSON(w, r, &body, 128<<10); err != nil {
		httpx.WriteDecodeError(w, err)
		return
	}
	subject, message, ok := store.CleanBroadcast(body.Subject, body.Message)
	if !ok {
		httpx.Error(w, http.StatusBadRequest, "invalid_broadcast_text")
		return
	}
	a, names, ok := s.audienceOf(w, r, body.To)
	if !ok {
		return
	}
	list, _, err := s.recipientsOf(r.Context(), a)
	if err != nil {
		s.internalError(w, r, "listing recipients", err)
		return
	}
	if len(list) == 0 {
		httpx.Error(w, http.StatusBadRequest, "no_recipients")
		return
	}
	me, _ := auth.UserFrom(r.Context())
	text := mail.ParseMarkup(message, s.mail.base)
	mails := make([]store.OutMail, 0, len(list))
	for _, to := range list {
		msg, err := s.mail.render.Render(mail.KindBroadcast, to.addr, mail.Data{
			Name: to.user.Name(), Username: to.user.Username, Base: s.mail.base, URL: s.mail.base,
			Actor: me.Name(), Title: subject, Body: text,
		})
		if err != nil {
			s.internalError(w, r, "rendering broadcast", err)
			return
		}
		mails = append(mails, store.OutMail{Kind: mail.KindBroadcast, To: msg.To, ToName: msg.ToName,
			Subject: msg.Subject, Text: msg.Text, HTML: msg.HTML})
	}
	// A closed tab must not leave it open whether the messages go out.
	sent, err := s.store.QueueBroadcast(context.WithoutCancel(r.Context()), store.Broadcast{Subject: subject, Message: message, To: names}, me.ID, mails)
	if err != nil {
		s.internalError(w, r, "queueing broadcast", err)
		return
	}
	s.audit(r, "broadcast.send", subject, strconv.Itoa(sent.Recipients)+" recipients: "+audienceText(names))
	s.wakeMail()
	httpx.WriteJSON(w, http.StatusCreated, sent)
}

// audienceText describes an audience in the audit log.
func audienceText(to store.BroadcastTo) string {
	if to.Everyone {
		return "everyone"
	}
	var parts []string
	if len(to.Groups) > 0 {
		parts = append(parts, "groups "+strings.Join(to.Groups, ", "))
	}
	if len(to.People) > 0 {
		parts = append(parts, strings.Join(to.People, ", "))
	}
	return strings.Join(parts, "; ")
}
