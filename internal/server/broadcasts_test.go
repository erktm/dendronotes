package server

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"

	"dendronotes/internal/store"
)

type reached struct {
	Recipients     int
	WithoutAddress []string
}

func TestBroadcasts(t *testing.T) {
	s, relay := newMailServer(t)
	ctx := context.Background()
	admin := newClient(t, s)
	admin.login()
	ben, benUser := newMailUser(t, s, admin, "ben")
	account := func(name, email string, disabled bool) store.User {
		t.Helper()
		u, err := s.store.CreateUser(ctx, store.User{Username: name, Email: email, Role: store.RoleUser, Source: store.SourceLocal, Disabled: disabled})
		if err != nil {
			t.Fatal(err)
		}
		return u
	}
	cara := account("cara", "cara@example.org", false)
	dave := account("dave", "dave@example.org", false)
	nora := account("nora", "", false)
	eve := account("eve", "eve@example.org", true)
	rec := admin.do("POST", "/api/admin/groups", `{"name":"Garden club"}`)
	expect(t, rec, 201, "")
	club := decode[store.Group](t, rec)
	for _, u := range []store.User{benUser, cara, nora, eve} {
		expect(t, admin.do("PUT", fmt.Sprintf("/api/admin/groups/%d/members/%d", club.ID, u.ID), ``), 200, "")
	}
	groups, _ := s.store.Groups(ctx)
	delivered(s, relay)

	const url = "/api/admin/broadcasts"
	expect(t, ben.do("GET", url, ""), 403, "")
	expect(t, ben.do("POST", url, `{"subject":"Hi","message":"x","to":{"everyone":true}}`), 403, "")
	expect(t, ben.do("POST", url+"/recipients", `{"everyone":true}`), 403, "")

	// Who it reaches: enabled accounts with an address, each once.
	count := func(body string) reached {
		t.Helper()
		rec := admin.do("POST", url+"/recipients", body)
		expect(t, rec, 200, "")
		return decode[reached](t, rec)
	}
	both := fmt.Sprintf(`{"groups":[%d],"users":[%d,%d]}`, club.ID, benUser.ID, dave.ID)
	if got := count(both); got.Recipients != 3 || len(got.WithoutAddress) != 1 || got.WithoutAddress[0] != "nora" {
		t.Errorf("group and people: %+v", got)
	}
	// The built-in group means everyone; the admin has no address here.
	for _, body := range []string{`{"everyone":true}`, fmt.Sprintf(`{"groups":[%d]}`, groups[0].ID)} {
		if got := count(body); got.Recipients != 3 || len(got.WithoutAddress) != 2 {
			t.Errorf("%s: %+v", body, got)
		}
	}
	if got := count(`{}`); got.Recipients != 0 {
		t.Errorf("nobody: %+v", got)
	}
	expect(t, admin.do("POST", url+"/recipients", `{"groups":[999]}`), 400, "unknown_group")
	expect(t, admin.do("POST", url+"/recipients", `{"users":[999]}`), 400, "unknown_user")

	// Checks before anything is sent.
	for body, code := range map[string]string{
		`{"subject":"","message":"x","to":{"everyone":true}}`:                                   "invalid_broadcast_text",
		`{"subject":"a\nBcc: b","message":"x","to":{"everyone":true}}`:                          "invalid_broadcast_text",
		`{"subject":"Hi","message":" ","to":{"everyone":true}}`:                                 "invalid_broadcast_text",
		`{"subject":"Hi","message":"` + strings.Repeat("x", 5001) + `","to":{"everyone":true}}`: "invalid_broadcast_text",
		`{"subject":"Hi","message":"x","to":{}}`:                                                "no_recipients",
		fmt.Sprintf(`{"subject":"Hi","message":"x","to":{"users":[%d,%d]}}`, nora.ID, eve.ID):   "no_recipients",
		`{"subject":"Hi","message":"x","to":{"groups":[999]}}`:                                  "unknown_group",
	} {
		expect(t, admin.do("POST", url, body), 400, code)
	}
	if got := delivered(s, relay); len(got) != 0 {
		t.Fatalf("refused, but sent: %v", subjects(got))
	}

	rec = admin.do("POST", url, `{"subject":"Update tonight","message":"**Down** at 22:00\n\n[Status](/s/abc)","to":`+both+`}`)
	expect(t, rec, 201, "")
	sent := decode[store.Broadcast](t, rec)
	if sent.Recipients != 3 || sent.Failed != 0 || sent.CreatedBy == nil ||
		strings.Join(sent.To.Groups, ",") != "Garden club" || strings.Join(sent.To.People, ",") != "ben,dave" {
		t.Errorf("record: %+v", sent)
	}

	got := delivered(s, relay)
	if len(got) != 3 {
		t.Fatalf("sent: %v", subjects(got))
	}
	for i, name := range []string{"ben", "cara", "dave"} {
		m := got[i]
		if m.to != name+"@example.org" || m.subject != "Update tonight" ||
			!strings.Contains(m.text, "Hi "+name) || !strings.Contains(m.text, "Down at 22:00") ||
			!strings.Contains(m.text, "Status (https://notes.example.org/s/abc)") || strings.Contains(m.text, "**") {
			t.Errorf("message %d: %+v", i, m)
		}
	}

	// What the relay does not take keeps waiting. (The worker runs already.)
	relay.setFail(errors.New("421 try later"))
	expect(t, admin.do("POST", url, fmt.Sprintf(`{"subject":"Again","message":"x","to":{"users":[%d]}}`, dave.ID)), 201, "")
	delivered(s, relay)
	due, _ := s.store.Broadcasts(ctx, 10)
	if len(due) != 2 || due[0].Subject != "Again" || due[0].Waiting != 1 || due[1].Waiting != 0 {
		t.Fatalf("list: %+v", due)
	}

	entries := decode[struct {
		Entries []store.AuditEntry
	}](t, admin.do("GET", "/api/admin/audit?limit=20", "")).Entries
	found := false
	for _, e := range entries {
		found = found || e.Action == "broadcast.send" && e.Target == "Update tonight" && e.Detail == "3 recipients: groups Garden club; ben, dave"
	}
	if !found {
		t.Errorf("no audit entry: %+v", entries)
	}
}

func TestBroadcastsWithoutMail(t *testing.T) {
	s := newTestServer(t, testFS())
	admin := newClient(t, s)
	admin.login()
	expect(t, admin.do("GET", "/api/admin/broadcasts", ""), 404, "not_available")
	expect(t, admin.do("POST", "/api/admin/broadcasts", `{"subject":"Hi","message":"x","to":{"everyone":true}}`), 404, "not_available")
	expect(t, admin.do("POST", "/api/admin/broadcasts/recipients", `{"everyone":true}`), 404, "not_available")
}
