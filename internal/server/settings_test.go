package server

import (
	"os"
	"path/filepath"
	"testing"

	"dendronotes/internal/auth"
	"dendronotes/internal/store"
)

func TestSomaSettings(t *testing.T) {
	s := newTestServer(t, testFS())
	c := newClient(t, s)
	c.login()
	base := "/api/somas/" + testSoma + "/settings"

	// Until an editor changes them, the defaults apply and nothing exists.
	got := decode[store.SomaSettings](t, c.do("GET", base, ""))
	if got != store.DefaultSomaSettings {
		t.Fatalf("defaults = %+v", got)
	}
	for _, dir := range []string{"Templates", "Journal"} {
		if _, err := os.Stat(filepath.Join(somaDir(s), dir)); !os.IsNotExist(err) {
			t.Errorf("%s exists before anyone used it: %v", dir, err)
		}
	}

	// Fields left out keep their value; slashes around folders are dropped.
	got = decode[store.SomaSettings](t, c.do("PUT", base, `{"dailyFolder":"/Log/Days/","dailyFormat":"YYYY/MM/YYYY-MM-DD dddd"}`))
	want := store.SomaSettings{TemplatesFolder: "Templates", DailyFolder: "Log/Days", DailyFormat: "YYYY/MM/YYYY-MM-DD dddd", Tasks: true, Calendar: true}
	if got != want {
		t.Fatalf("after the change = %+v", got)
	}
	got = decode[store.SomaSettings](t, c.do("PUT", base, `{"dailyFolder":"","templatesFolder":"Patterns","dailyTemplate":"Patterns/Day.md"}`))
	want = store.SomaSettings{TemplatesFolder: "Patterns", DailyFolder: "", DailyFormat: "YYYY/MM/YYYY-MM-DD dddd", DailyTemplate: "Patterns/Day.md", Tasks: true, Calendar: true}
	if got != want {
		t.Fatalf("top level = %+v", got)
	}
	if again := decode[store.SomaSettings](t, c.do("GET", base, "")); again != want {
		t.Errorf("stored = %+v", again)
	}

	// Tasks and calendar are switched one by one, all else stays.
	want.Tasks = false
	if got = decode[store.SomaSettings](t, c.do("PUT", base, `{"tasks":false}`)); got != want {
		t.Fatalf("without tasks = %+v", got)
	}
	want.Tasks, want.Calendar = true, false
	if got = decode[store.SomaSettings](t, c.do("PUT", base, `{"tasks":true,"calendar":false}`)); got != want {
		t.Fatalf("without the calendar = %+v", got)
	}

	for _, tc := range []struct{ body, code string }{
		{`{"templatesFolder":""}`, "invalid_folder"},
		{`{"templatesFolder":"../x"}`, "invalid_folder"},
		{`{"dailyFolder":".hidden"}`, "invalid_folder"},
		{`{"dailyFormat":""}`, "invalid_format"},
		{`{"dailyFormat":"HH:mm"}`, "invalid_format"},
		{`{"dailyFormat":"YYYY//DD"}`, "invalid_format"},
		{`{"dailyFormat":".YYYY"}`, "invalid_format"},
		{`{"dailyFormat":"YYYY\\MM"}`, "invalid_format"},
		{`{"dailyTemplate":"Patterns/Day.png"}`, "invalid_template"},
		{`{"dailyTemplate":"../Day.md"}`, "invalid_template"},
	} {
		expect(t, c.do("PUT", base, tc.body), 400, tc.code)
	}

	// The settings follow a renamed folder and a moved template, but not the
	// trash: a deleted folder is made anew when the feature is used.
	dir := somaDir(s)
	if err := os.MkdirAll(filepath.Join(dir, "Patterns"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "Patterns", "Day.md"), []byte("# {{date}}\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	somaBase := "/api/somas/" + testSoma
	expect(t, c.do("POST", somaBase+"/move", `{"from":"Patterns","to":"Templates"}`), 200, "")
	got = decode[store.SomaSettings](t, c.do("GET", base, ""))
	if got.TemplatesFolder != "Templates" || got.DailyTemplate != "Templates/Day.md" {
		t.Fatalf("after renaming the folder = %+v", got)
	}
	expect(t, c.do("POST", somaBase+"/move", `{"from":"Templates/Day.md","to":"Templates/Daily.md"}`), 200, "")
	expect(t, c.do("DELETE", somaBase+"/entries/Templates", ""), 200, "")
	got = decode[store.SomaSettings](t, c.do("GET", base, ""))
	if got.TemplatesFolder != "Templates" || got.DailyTemplate != "Templates/Daily.md" || !got.Tasks || got.Calendar {
		t.Fatalf("after the trash = %+v", got)
	}
}

func TestServerSettings(t *testing.T) {
	s := newTestServer(t, testFS())
	c := newClient(t, s)
	c.login()

	tutorials := func() bool { return decode[auth.MeResponse](t, c.do("GET", "/api/auth/me", "")).Tutorials }
	if got := decode[store.ServerSettings](t, c.do("GET", "/api/admin/settings", "")); got != store.DefaultServerSettings || !tutorials() {
		t.Fatalf("defaults = %+v, offered %v", got, tutorials())
	}
	if got := decode[store.ServerSettings](t, c.do("PUT", "/api/admin/settings", `{"tutorials":false}`)); got.Tutorials || tutorials() {
		t.Fatalf("switched off = %+v, offered %v", got, tutorials())
	}
	// Left out, it keeps its value.
	if got := decode[store.ServerSettings](t, c.do("PUT", "/api/admin/settings", `{}`)); got.Tutorials {
		t.Fatalf("after an empty change = %+v", got)
	}
	expect(t, c.do("PUT", "/api/admin/settings", `{"tutorials":"no"}`), 400, "")
	if got := decode[store.ServerSettings](t, c.do("PUT", "/api/admin/settings", `{"tutorials":true}`)); !got.Tutorials || !tutorials() {
		t.Fatalf("switched on again = %+v, offered %v", got, tutorials())
	}
}
