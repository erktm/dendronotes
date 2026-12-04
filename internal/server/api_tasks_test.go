package server

import (
	"fmt"
	"testing"

	"dendronotes/internal/index"
)

func TestTasksOverview(t *testing.T) {
	s := newIndexedServer(t, map[string]string{
		"Garden.md": "# Garden\n- [ ] Water 📅 2026-12-07 #garden\n- [x] Dig\n",
	})
	admin := newClient(t, s)
	admin.login()
	base := "/api/somas/" + testSoma
	list := func(c *client) []index.Task {
		t.Helper()
		return decode[struct{ Tasks []index.Task }](t, c.do("GET", base+"/tasks", "")).Tasks
	}

	tasks := list(admin)
	if len(tasks) != 2 || tasks[0].Line != 1 || tasks[0].Due != "2026-12-07" || len(tasks[0].Tags) != 1 || !tasks[1].Done {
		t.Fatalf("tasks: %+v", tasks)
	}
	water := tasks[0]
	body := func(line int, raw string) string {
		return fmt.Sprintf(`{"path":"Garden.md","line":%d,"raw":%q}`, line, raw)
	}

	// Ticking rewrites only the box, and the overview follows at once.
	rec := admin.do("POST", base+"/tasks/toggle", body(water.Line, water.Raw))
	expect(t, rec, 200, "")
	if r := decode[struct {
		Done bool
		Raw  string
	}](t, rec); !r.Done || r.Raw != "- [x] Water 📅 2026-12-07 #garden" {
		t.Errorf("ticked: %+v", r)
	}
	if n := decode[struct{ Content string }](t, admin.do("GET", base+"/notes/Garden.md", "")); n.Content != "# Garden\n- [x] Water 📅 2026-12-07 #garden\n- [x] Dig\n" {
		t.Errorf("note after ticking: %q", n.Content)
	}
	if tasks := list(admin); !tasks[0].Done && !tasks[1].Done {
		t.Errorf("overview after ticking: %+v", tasks)
	}
	if v := decode[struct{ Versions []struct{ Reason string } }](t, admin.do("GET", base+"/history/Garden.md", "")).Versions; len(v) == 0 || v[0].Reason != "edit" {
		t.Errorf("ticking is recorded in the history: %+v", v)
	}

	// The line changed meanwhile, or is no task: nothing is touched.
	expect(t, admin.do("POST", base+"/tasks/toggle", body(water.Line, water.Raw)), 409, "task_changed")
	expect(t, admin.do("POST", base+"/tasks/toggle", body(0, "# Garden")), 409, "task_changed")
	expect(t, admin.do("POST", base+"/tasks/toggle", body(99, "x")), 409, "task_changed")
	expect(t, admin.do("POST", base+"/tasks/toggle", `{"path":"Missing.md","line":0,"raw":""}`), 404, "not_found")

	// Unticking again.
	expect(t, admin.do("POST", base+"/tasks/toggle", body(1, "- [x] Water 📅 2026-12-07 #garden")), 200, "")
	if n := decode[struct{ Content string }](t, admin.do("GET", base+"/notes/Garden.md", "")); n.Content != "# Garden\n- [ ] Water 📅 2026-12-07 #garden\n- [x] Dig\n" {
		t.Errorf("note after unticking: %q", n.Content)
	}

	// Viewers see the overview but tick nothing.
	ben, benUser := newUser(t, s, admin, "ben")
	expect(t, admin.do("PUT", fmt.Sprintf("%s/members/%d", base, benUser.ID), `{"role":"viewer"}`), 200, "")
	if len(list(ben)) != 2 {
		t.Error("a viewer sees the tasks")
	}
	expect(t, ben.do("POST", base+"/tasks/toggle", body(1, "- [ ] Water 📅 2026-12-07 #garden")), 403, "forbidden")
}

func TestAddTask(t *testing.T) {
	s := newIndexedServer(t, map[string]string{"Garden.md": "# Garden\n- [ ] Water\n"})
	admin := newClient(t, s)
	admin.login()
	base := "/api/somas/" + testSoma
	content := func(p string) string {
		t.Helper()
		return decode[struct{ Content string }](t, admin.do("GET", base+"/notes/"+p, "")).Content
	}

	// Into a note with tasks: right below them, with the date as Obsidian writes it.
	expect(t, admin.do("POST", base+"/tasks", `{"path":"Garden.md","text":"  Buy\n seeds ","due":"2026-12-24"}`), 200, "")
	if c := content("Garden.md"); c != "# Garden\n- [ ] Water\n- [ ] Buy seeds 📅 2026-12-24\n" {
		t.Errorf("garden: %q", c)
	}
	// A note of its own is made when missing.
	rec := admin.do("POST", base+"/tasks", `{"path":"Tasks.md","text":"Call the plumber"}`)
	expect(t, rec, 201, "")
	if c := content("Tasks.md"); c != "- [ ] Call the plumber\n" {
		t.Errorf("tasks note: %q", c)
	}
	if tasks := decode[struct{ Tasks []index.Task }](t, admin.do("GET", base+"/tasks", "")).Tasks; len(tasks) != 3 {
		t.Errorf("overview after adding: %+v", tasks)
	}

	expect(t, admin.do("POST", base+"/tasks", `{"path":"Tasks.md","text":"  "}`), 400, "text_required")
	expect(t, admin.do("POST", base+"/tasks", `{"path":"Tasks.md","text":"x","due":"24.12.2026"}`), 400, "invalid_date")
	expect(t, admin.do("POST", base+"/tasks", `{"path":"photo.png","text":"x"}`), 415, "not_a_note")

	// Writers add to notes that exist; a new note needs contributor.
	ben, benUser := newUser(t, s, admin, "ben")
	expect(t, admin.do("PUT", fmt.Sprintf("%s/members/%d", base, benUser.ID), `{"role":"writer"}`), 200, "")
	expect(t, ben.do("POST", base+"/tasks", `{"path":"Garden.md","text":"Rake"}`), 200, "")
	expect(t, ben.do("POST", base+"/tasks", `{"path":"New.md","text":"Rake"}`), 403, "forbidden")
}
