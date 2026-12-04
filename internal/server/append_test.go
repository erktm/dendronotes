package server

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"dendronotes/internal/collab"
)

func TestCaptureEntry(t *testing.T) {
	at := time.Date(2026, 12, 3, 14, 5, 0, 0, time.FixedZone("", 3600))
	for _, c := range []struct {
		name, title, url, text, want string
	}{
		{"text", "", "", "Buy seeds", "- 2026-12-03 14:05 Buy seeds\n"},
		{"lines", "", "", "Buy seeds\r\n\r\n  carrots \nbeans", "- 2026-12-03 14:05 Buy seeds\n\n    carrots\n  beans\n"},
		{"link", "Soil [guide]", "https://example.org/a?b=1", "Read later", "- 2026-12-03 14:05 [Soil \\[guide\\]](<https://example.org/a?b=1>)\n  Read later\n"},
		{"url only", "", "https://example.org", "", "- 2026-12-03 14:05 https://example.org\n"},
		{"url in text", "Soil", "https://example.org", "Look https://example.org", "- 2026-12-03 14:05 Soil\n  Look https://example.org\n"},
		{"title is text", "Soil", "", "Soil", "- 2026-12-03 14:05 Soil\n"},
		{"odd url", "Soil", "not a <url>", "", "- 2026-12-03 14:05 Soil not a <url>\n"},
		{"title lines", "Soil\nguide", "", "", "- 2026-12-03 14:05 Soil guide\n"},
	} {
		got, ok := captureEntry(c.title, c.url, c.text, at)
		if !ok || got != c.want {
			t.Errorf("%s: %q, want %q", c.name, got, c.want)
		}
	}
	if _, ok := captureEntry(" ", "", "\n \n", at); ok {
		t.Error("an empty capture was accepted")
	}
}

func TestAppendEntry(t *testing.T) {
	e := "- 2026-12-03 14:05 x\n"
	for _, c := range []struct{ content, want string }{
		{"", e},
		{"\n\n", e},
		{"\ufeff", "\ufeff" + e},
		{"# Inbox\n", "# Inbox\n\n" + e},
		{"# Inbox", "# Inbox\n\n" + e},
		{"# Inbox\n\n", "# Inbox\n\n" + e},
		{"- earlier\n", "- earlier\n" + e},
		{"- earlier\n  more\n", "- earlier\n  more\n" + e},
		{"- earlier", "- earlier\n" + e},
		{"# Inbox\r\n- earlier\r\n", "# Inbox\r\n- earlier\r\n- 2026-12-03 14:05 x\r\n"},
	} {
		if got := appendEntry(c.content, e); got != c.want {
			t.Errorf("%q: %q, want %q", c.content, got, c.want)
		}
	}
}

func TestAppend(t *testing.T) {
	s := newTestServer(t, testFS())
	c := newClient(t, s)
	c.login()
	base := "/api/somas/" + testSoma + "/append/"
	file := func(p string) string {
		t.Helper()
		b, err := os.ReadFile(filepath.Join(somaDir(s), p))
		if err != nil {
			t.Fatal(err)
		}
		return string(b)
	}

	// A missing note is created, then the list goes on.
	rec := c.do("POST", base+"Capture/Inbox.md", `{"text":"Buy seeds","time":"2026-12-03T14:05:00+01:00"}`)
	expect(t, rec, 201, "")
	if r := decode[map[string]any](t, rec); r["path"] != "Capture/Inbox.md" || r["created"] != true || rec.Header().Get("ETag") == "" {
		t.Errorf("created: %v", r)
	}
	rec = c.do("POST", base+"Capture/Inbox.md", `{"title":"Soil guide","url":"https://example.org/soil","time":"2026-12-03T23:30:00-05:00"}`)
	expect(t, rec, 200, "")
	if r := decode[map[string]any](t, rec); r["created"] != false {
		t.Errorf("appended: %v", r)
	}
	want := "- 2026-12-03 14:05 Buy seeds\n- 2026-12-03 23:30 [Soil guide](<https://example.org/soil>)\n"
	if got := file("Capture/Inbox.md"); got != want {
		t.Errorf("file: %q, want %q", got, want)
	}
	// Both writes are versions of the note, and the index has the text.
	h := decode[struct{ Versions []map[string]any }](t, c.do("GET", "/api/somas/"+testSoma+"/history/Capture/Inbox.md", ""))
	if vs := h.Versions; len(vs) != 2 || vs[0]["reason"] != "edit" || vs[1]["reason"] != "create" {
		t.Errorf("history: %v", h)
	}
	if rec := c.do("GET", "/api/somas/"+testSoma+"/search?q=seeds", ""); !strings.Contains(rec.Body.String(), "Capture/Inbox.md") {
		t.Errorf("search: %s", rec.Body)
	}

	// Without a time the server's clock stamps the entry.
	if err := os.WriteFile(filepath.Join(somaDir(s), "Notes.md"), []byte("# Notes\r\nBeds"), 0o644); err != nil {
		t.Fatal(err)
	}
	expect(t, c.do("POST", base+"Notes.md", `{"text":"Water"}`), 200, "")
	if got := file("Notes.md"); !strings.HasPrefix(got, "# Notes\r\nBeds\r\n\r\n- "+time.Now().Format("2006-01-02")) || !strings.HasSuffix(got, " Water\r\n") {
		t.Errorf("file with CRLF: %q", got)
	}

	for _, bad := range []struct {
		path, body string
		code       int
		err        string
	}{
		{"Inbox.md", `{"text":"  "}`, 400, "text_required"},
		{"Inbox.md", `{"text":"x","time":"yesterday"}`, 400, "invalid_time"},
		{"Inbox.md", `{"text":"x","extra":1}`, 400, ""},
		{"photo.png", `{"text":"x"}`, 415, "not_a_note"},
		{".trash/Inbox.md", `{"text":"x"}`, 0, ""},
		{"Big.md", fmt.Sprintf(`{"text":%q}`, strings.Repeat("x", maxCaptureBytes+5000)), 413, ""},
	} {
		rec := c.do("POST", base+bad.path, bad.body)
		if bad.code == 0 {
			if rec.Code < 400 {
				t.Errorf("%s: %d", bad.path, rec.Code)
			}
			continue
		}
		expect(t, rec, bad.code, bad.err)
	}
	if _, err := os.Stat(filepath.Join(somaDir(s), ".trash", "Inbox.md")); err == nil {
		t.Error("appended into the trash")
	}
}

func TestAppendRolesAndTokens(t *testing.T) {
	s := newTestServer(t, testFS())
	admin := newClient(t, s)
	admin.login()
	ben, benUser := newUser(t, s, admin, "ben")
	soma := "/api/somas/" + testSoma
	expect(t, admin.do("POST", soma+"/notes/Inbox.md", `{"content":"# Inbox\n"}`), 201, "")
	expect(t, admin.do("PUT", fmt.Sprintf("%s/members/%d", soma, benUser.ID), `{"role":"writer"}`), 200, "")

	// A writer adds to notes, but creates none.
	expect(t, ben.do("POST", soma+"/append/Inbox.md", `{"text":"one"}`), 200, "")
	expect(t, ben.do("POST", soma+"/append/New.md", `{"text":"one"}`), 403, "forbidden")
	expect(t, admin.do("PUT", fmt.Sprintf("%s/members/%d", soma, benUser.ID), `{"role":"contributor"}`), 200, "")
	expect(t, ben.do("POST", soma+"/append/New.md", `{"text":"one"}`), 201, "")

	// Write tokens append (iOS Shortcuts), read tokens do not.
	token := func(scope string) string {
		rec := ben.do("POST", "/api/me/tokens", fmt.Sprintf(`{"name":"phone %s","scope":%q}`, scope, scope))
		expect(t, rec, 201, "")
		return "Bearer " + decode[struct{ Token string }](t, rec).Token
	}
	phone := newClient(t, s)
	expect(t, phone.do("POST", soma+"/append/Inbox.md", `{"text":"two"}`, "Authorization", token("write")), 200, "")
	expect(t, phone.do("POST", soma+"/append/Inbox.md", `{"text":"three"}`, "Authorization", token("read")), 403, "token_not_allowed")
	b, _ := os.ReadFile(filepath.Join(somaDir(s), "Inbox.md"))
	if got := string(b); strings.Count(got, "\n- ") != 2 || !strings.Contains(got, " one\n- ") || !strings.HasSuffix(got, " two\n") {
		t.Errorf("file: %q", got)
	}
}

// TestAppendToOpenNote checks that a note open in the editor gets the entry
// as a change of its live document, saved at once and sent to the peers.
func TestAppendToOpenNote(t *testing.T) {
	s := newTestServer(t, testFS())
	c := newClient(t, s)
	c.login()
	if err := os.WriteFile(filepath.Join(somaDir(s), "Inbox.md"), []byte("# Inbox\r\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	rt := rtOf(t, s)
	tab, sub, cancel, ok := rt.Hub.Subscribe()
	if !ok {
		t.Fatal("no stream")
	}
	defer cancel()
	rt.Collab.AddStream(tab, collab.User{ID: 1, Name: "admin"})
	j, err := rt.Collab.Join(tab, 1, "Inbox.md", nil)
	if err != nil {
		t.Fatal(err)
	}

	expect(t, c.do("POST", "/api/somas/"+testSoma+"/append/Inbox.md", `{"text":"Buy seeds","time":"2026-12-03T14:05:00Z"}`), 200, "")
	b, _ := os.ReadFile(filepath.Join(somaDir(s), "Inbox.md"))
	if got := string(b); got != "# Inbox\r\n\r\n- 2026-12-03 14:05 Buy seeds\r\n" {
		t.Errorf("file: %q", got)
	}
	_, v, err := rt.Collab.Pull("Inbox.md", j.Doc, 0)
	if err != nil || v != 1 {
		t.Errorf("live document: version %d, %v", v, err)
	}
	got := map[string]bool{}
	timeout := time.After(2 * time.Second)
	for !got["collab"] || !got["saved"] {
		select {
		case e := <-sub:
			got[e.Name] = true
		case <-timeout:
			t.Fatalf("events: %v", got)
		}
	}
	h := decode[struct{ Versions []map[string]any }](t, c.do("GET", "/api/somas/"+testSoma+"/history/Inbox.md", ""))
	if vs := h.Versions; len(vs) != 1 || len(vs[0]["authors"].([]any)) != 1 {
		t.Errorf("history: %v", h)
	}
}
