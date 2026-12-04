package server

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"dendronotes/internal/history"
	"dendronotes/internal/index"
	"dendronotes/internal/mdparse"
)

type mentionList struct {
	Mentions []mentionNote `json:"mentions"`
	Complete bool          `json:"complete"`
}

var mentionFiles = map[string]string{
	"Projects/Garden plan.md": "---\naliases: [Beds]\n---\nWhat goes where.",
	"Journal/Log.md":          "Worked on the garden plan.\nThe `Garden plan` in code, the beds too.\r\nGarden plan again, Garden plan.",
	"Linked.md":               "See [[Projects/Garden plan]], and the garden plan.",
	"Table.md":                "| what | where |\n| garden plan | north |",
	"Other/Garden plan.md":    "Not the garden plan of the projects.",
	"Unrelated.md":            "The plan for the garden.",
}

func TestUnlinkedMentions(t *testing.T) {
	s := newIndexedServer(t, mentionFiles)
	admin := newClient(t, s)
	admin.login()
	base := "/api/somas/" + testSoma
	list := func(c *client, p string) mentionList {
		t.Helper()
		rec := c.do("GET", base+"/mentions/"+p, "")
		expect(t, rec, 200, "")
		return decode[mentionList](t, rec)
	}

	// Notes with a synapse already, the note itself and code are left out;
	// the alias counts; the note with the same name elsewhere mentions it too.
	got := list(admin, "Projects/Garden%20plan.md")
	paths := []string{}
	for _, n := range got.Mentions {
		paths = append(paths, n.Path)
	}
	if strings.Join(paths, ",") != "Journal/Log.md,Other/Garden plan.md,Table.md" || !got.Complete {
		t.Fatalf("mentions: %+v", got)
	}
	logMentions := got.Mentions[0].Mentions
	want := []struct {
		line, occ int
		text      string
	}{{0, 0, "garden plan"}, {1, 0, "beds"}, {2, 0, "Garden plan"}, {2, 1, "Garden plan"}}
	if len(logMentions) != len(want) {
		t.Fatalf("Log.md: %+v", logMentions)
	}
	for i, w := range want {
		m := logMentions[i]
		if m.Line != w.line || m.Occurrence != w.occ || m.Text != w.text {
			t.Errorf("Log.md mention %d: %+v, want %+v", i, m, w)
		}
	}
	if m := logMentions[1]; m.Raw != "The `Garden plan` in code, the beds too." ||
		m.Context != "The `Garden plan` in code, the "+index.MarkStart+"beds"+index.MarkEnd+" too." {
		t.Errorf("raw and context: %q %q", m.Raw, m.Context)
	}
	expect(t, admin.do("GET", base+"/mentions/Missing.md", ""), 404, "not_found")
	expect(t, admin.do("GET", base+"/mentions/..%2Fx.md", ""), 400, "invalid_path")

	link := func(c *client, target string, m mentionEntry, note string) *jsonRec {
		t.Helper()
		body, _ := json.Marshal(map[string]any{"note": note, "line": m.Line, "occurrence": m.Occurrence, "text": m.Text, "raw": m.Raw})
		return &jsonRec{c.do("POST", base+"/mentions/"+target, string(body))}
	}
	read := func(p string) string {
		t.Helper()
		data, err := os.ReadFile(filepath.Join(somaDir(s), filepath.FromSlash(p)))
		if err != nil {
			t.Fatal(err)
		}
		return string(data)
	}

	// Viewers read mentions but cannot link them.
	ben, benUser := newUser(t, s, admin, "ben")
	expect(t, admin.do("PUT", fmt.Sprintf("%s/members/%d", base, benUser.ID), `{"role":"viewer"}`), 200, "")
	list(ben, "Projects/Garden%20plan.md")
	expect(t, link(ben, "Projects/Garden%20plan.md", logMentions[0], "Journal/Log.md").rec, 403, "forbidden")

	// A writer links a mention: the folder is added where the name alone
	// leads elsewhere, the text as written stays.
	expect(t, admin.do("PUT", fmt.Sprintf("%s/members/%d", base, benUser.ID), `{"role":"writer"}`), 200, "")
	r := link(ben, "Projects/Garden%20plan.md", logMentions[3], "Journal/Log.md")
	expect(t, r.rec, 200, "")
	if r.get(t)["synapse"] != "[[Projects/Garden plan]]" {
		t.Errorf("synapse: %s", r.rec.Body)
	}
	if got := read("Journal/Log.md"); got != "Worked on the garden plan.\nThe `Garden plan` in code, the beds too.\r\nGarden plan again, [[Projects/Garden plan]]." {
		t.Errorf("after linking: %q", got)
	}
	// The line changed: the other mentions in it are refused, the rest stays.
	expect(t, link(ben, "Projects/Garden%20plan.md", logMentions[2], "Journal/Log.md").rec, 409, "mention_changed")
	stale := logMentions[0]
	stale.Text = "Garden Plan"
	expect(t, link(ben, "Projects/Garden%20plan.md", stale, "Journal/Log.md").rec, 409, "mention_changed")
	r = link(ben, "Projects/Garden%20plan.md", logMentions[1], "Journal/Log.md")
	expect(t, r.rec, 200, "")
	if r.get(t)["synapse"] != "[[Projects/Garden plan|beds]]" {
		t.Errorf("alias synapse: %s", r.rec.Body)
	}
	if got := read("Journal/Log.md"); !strings.Contains(got, "the [[Projects/Garden plan|beds]] too.\r\n") {
		t.Errorf("line breaks kept: %q", got)
	}

	// A table row gets a Markdown link, so no "|" breaks the table.
	tbl := list(admin, "Projects/Garden%20plan.md").Mentions
	var row mentionEntry
	for _, n := range tbl {
		if n.Path == "Table.md" {
			row = n.Mentions[0]
		}
	}
	r = link(admin, "Projects/Garden%20plan.md", row, "Table.md")
	expect(t, r.rec, 200, "")
	if got := read("Table.md"); got != "| what | where |\n| [garden plan](Projects/Garden%20plan.md) | north |" {
		t.Errorf("table: %q", got)
	}

	// Linked notes are incoming synapses now, no longer mentions; the
	// index and the history know about it.
	paths = paths[:0]
	for _, n := range list(admin, "Projects/Garden%20plan.md").Mentions {
		paths = append(paths, n.Path)
	}
	if strings.Join(paths, ",") != "Other/Garden plan.md" {
		t.Errorf("after linking: %q", paths)
	}
	rec := admin.do("GET", base+"/backlinks/Projects/Garden%20plan.md", "")
	if bl := decode[struct{ Backlinks []index.Backlink }](t, rec).Backlinks; len(bl) != 3 {
		t.Errorf("backlinks: %+v", bl)
	}
	versions, err := rtOf(t, s).History.List(context.Background(), "Journal/Log.md")
	if err != nil || len(versions) != 1 || versions[0].Reason != history.ReasonLink || versions[0].Authors[0] != benUser.ID {
		t.Errorf("history: %+v %v", versions, err)
	}

	// Nothing to link: the note itself, a bad body, a missing note.
	self := mentionEntry{Line: 3, Text: "What", Raw: "What goes where."}
	expect(t, link(admin, "Projects/Garden%20plan.md", self, "Projects/Garden plan.md").rec, 400, "invalid_mention")
	expect(t, admin.do("POST", base+"/mentions/Projects/Garden%20plan.md", `{"note":"Journal/Log.md","line":0,"text":"x"}`), 400, "invalid_mention")
	expect(t, link(admin, "Projects/Garden%20plan.md", logMentions[0], "Gone.md").rec, 404, "not_found")
	expect(t, link(admin, "Gone.md", logMentions[0], "Journal/Log.md").rec, 404, "not_found")
}

// Symbolic links are read-only: listed as such, never written.
func TestUnlinkedMentionsReadOnly(t *testing.T) {
	s := newIndexedServer(t, map[string]string{"Plan.md": "x", "Real.md": "The plan."})
	if err := os.Symlink("Real.md", filepath.Join(somaDir(s), "Alias.md")); err != nil {
		t.Fatal(err)
	}
	if _, err := rtOf(t, s).Index.Sync(context.Background()); err != nil {
		t.Fatal(err)
	}
	admin := newClient(t, s)
	admin.login()
	base := "/api/somas/" + testSoma
	rec := admin.do("GET", base+"/mentions/Plan.md", "")
	expect(t, rec, 200, "")
	got := decode[mentionList](t, rec).Mentions
	if len(got) != 2 || got[0].Path != "Alias.md" || !got[0].ReadOnly || got[1].ReadOnly {
		t.Fatalf("mentions: %+v", got)
	}
	m := got[0].Mentions[0]
	body, _ := json.Marshal(map[string]any{"note": "Alias.md", "line": m.Line, "occurrence": 0, "text": m.Text, "raw": m.Raw})
	expect(t, admin.do("POST", base+"/mentions/Plan.md", string(body)), 403, "read_only")
	if data, _ := os.ReadFile(filepath.Join(somaDir(s), "Real.md")); string(data) != "The plan." {
		t.Errorf("written through a symbolic link: %q", data)
	}
}

// mentionSynapse picks a form that resolves to the target from the
// mentioning note and refuses where none does.
func TestMentionSynapse(t *testing.T) {
	notes := []string{"Plan.md", "a/b/Plan.md", "C# notes.md", "x/Odd [1].md"}
	res := mdparse.NewResolver(notes)
	cases := []struct {
		target, from, line string
		start, end         int
		want               string
	}{
		{"Plan.md", "Log.md", "The plan.", 4, 8, "[[Plan|plan]]"},
		{"Plan.md", "Log.md", "The Plan.", 4, 8, "[[Plan]]"},
		{"a/b/Plan.md", "Log.md", "The Plan.", 4, 8, "[[a/b/Plan]]"},
		{"a/b/Plan.md", "a/c/Log.md", "| plan |", 2, 6, "[plan](../b/Plan.md)"},
		{"C# notes.md", "a/Log.md", "Some c# notes.", 5, 13, "[c# notes](../C%23%20notes.md)"},
		{"x/Odd [1].md", "Log.md", "Odd [1]", 0, 7, ""}, // brackets fit in no synapse
		{"Plan.md", "Log.md", "Wow!Plan", 4, 8, ""},     // would be an embed or an image
	}
	for _, c := range cases {
		m := mdparse.Mention{Start: c.start, End: c.end, Text: c.line[c.start:c.end]}
		got, ok := mentionSynapse(res, c.target, c.from, c.line, m)
		if got != c.want || ok != (c.want != "") {
			t.Errorf("%s in %q from %s: %q %v, want %q", c.target, c.line, c.from, got, ok, c.want)
		}
	}
}

// jsonRec decodes a JSON answer once.
type jsonRec struct{ rec *httptest.ResponseRecorder }

func (j *jsonRec) get(t *testing.T) map[string]any { return decode[map[string]any](t, j.rec) }
