package server

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"dendronotes/internal/store"
)

func TestTaskReminders(t *testing.T) {
	s, relay := newMailServer(t)
	admin := newClient(t, s)
	admin.login()
	base := "/api/somas/" + testSoma
	ctx := context.Background()

	// ben writes in Berlin, dave edits in UTC, cara only reads; erin is
	// disabled and nora has no address. All of them asked for reminders.
	type person struct {
		c *client
		u store.User
	}
	people := map[string]*person{}
	on, berlin := true, "Europe/Berlin"
	for _, p := range []struct{ name, role, tz string }{
		{"ben", "writer", "Europe/Berlin"}, {"dave", "editor", ""}, {"cara", "viewer", "Europe/Berlin"},
		{"erin", "writer", "Europe/Berlin"}, {"nora", "writer", "Europe/Berlin"},
	} {
		var c *client
		var u store.User
		if p.name == "erin" || p.name == "nora" {
			// Set up in the store: signing in more people hits the rate limit.
			u = decode[store.User](t, admin.do("POST", "/api/admin/users", fmt.Sprintf(`{"username":%q,"password":"a password long","role":"user"}`, p.name)))
			up := store.UserUpdate{MailTasks: &on, TimeZone: &berlin}
			if p.name == "erin" {
				addr := "erin@example.org"
				up.Email = &addr
			}
			if _, err := s.store.UpdateUser(ctx, u.ID, up); err != nil {
				t.Fatal(err)
			}
		} else {
			c, u = newMailUser(t, s, admin, p.name)
			expect(t, c.do("PATCH", "/api/me", fmt.Sprintf(`{"mailTasks":true,"timeZone":%q}`, p.tz)), 200, "")
		}
		expect(t, admin.do("PUT", fmt.Sprintf("%s/members/%d", base, u.ID), fmt.Sprintf(`{"role":%q}`, p.role)), 200, "")
		people[p.name] = &person{c, u}
	}
	expect(t, admin.do("PATCH", fmt.Sprintf("/api/admin/users/%d", people["erin"].u.ID), `{"disabled":true}`), 200, "")
	expect(t, people["ben"].c.do("PATCH", "/api/me", `{"timeZone":"Mars/Olympus"}`), 400, "invalid_time_zone")
	expect(t, people["ben"].c.do("PATCH", "/api/me", `{"timeZone":"Local"}`), 400, "invalid_time_zone")
	if u, _ := s.store.UserByID(ctx, people["ben"].u.ID); !u.MailTasks || u.TimeZone != "Europe/Berlin" {
		t.Fatalf("profile: %+v", u)
	}

	expect(t, admin.do("POST", base+"/notes/Home/Chores.md", `{"content":"`+strings.Join([]string{
		"- [ ] Pay rent 📅 2026-12-01",
		"- [ ] Buy seeds 📅 2026-12-08 #garden",
		"- [ ] Plant tulips 📅 2026-12-20",
		"- [x] Clean the shed 📅 2026-12-02",
		"- [ ] Fix the gate #task",
		"- [ ] Call the plumber [due:: 2026-12-06] #task",
	}, `\n`)+`"}`), 201, "")
	delivered(s, relay)

	// 6:30 UTC is 7:30 in Berlin: ben's morning has come, dave's not.
	morning := time.Date(2026, 12, 6, 6, 30, 0, 0, time.UTC)
	s.sendTaskReminders(ctx, morning)
	got := delivered(s, relay)
	if len(got) != 1 || got[0].to != "ben@example.org" || got[0].subject != "1 task overdue, 2 due soon" {
		t.Fatalf("Berlin morning: %v", subjects(got))
	}
	text := strings.ReplaceAll(got[0].text, "\r\n", "\n")
	for _, want := range []string{
		"A task is overdue, and 2 are due soon:",
		"Pay rent\n  Overdue by 5 days (Dec 1, 2026), in Chores (Test)\n  https://notes.example.org/s/" + testSoma + "/n/Home/Chores.md",
		"Call the plumber\n  Due today (Dec 6, 2026)",
		"Buy seeds #garden\n  Due in 2 days (Dec 8, 2026)",
		"Open the calendar: https://notes.example.org/s/" + testSoma + "/calendar",
	} {
		if !strings.Contains(text, want) {
			t.Errorf("missing %q in\n%s", want, text)
		}
	}
	if strings.Index(text, "Pay rent") > strings.Index(text, "Call the plumber") ||
		strings.Index(text, "Call the plumber") > strings.Index(text, "Buy seeds") {
		t.Errorf("not in order of the dates:\n%s", text)
	}
	for _, not := range []string{"Plant tulips", "Clean the shed", "Fix the gate", "#task"} {
		if strings.Contains(text, not) {
			t.Errorf("%q should not be in\n%s", not, text)
		}
	}

	// Once a day; at 7:00 UTC dave's turn comes.
	s.sendTaskReminders(ctx, morning.Add(20*time.Minute))
	if got := delivered(s, relay); len(got) != 0 {
		t.Errorf("twice a day: %v", subjects(got))
	}
	s.sendTaskReminders(ctx, morning.Add(30*time.Minute))
	if got := subjects(delivered(s, relay)); len(got) != 1 || got[0] != "dave@example.org: 1 task overdue, 2 due soon" {
		t.Errorf("UTC morning: %v", got)
	}

	// The next day only what changed its stage: the plumber is overdue now.
	s.sendTaskReminders(ctx, morning.Add(24*time.Hour))
	if got := subjects(delivered(s, relay)); len(got) != 1 || got[0] != "ben@example.org: Overdue: Call the plumber" {
		t.Errorf("next day: %v", got)
	}

	// A task that comes close, and one whose date moved; nothing new for
	// someone who turned reminders off.
	expect(t, admin.do("POST", base+"/notes/Later.md", `{"content":"- [ ] Water the beds 📅 2026-12-10"}`), 201, "")
	expect(t, people["dave"].c.do("PATCH", "/api/me", `{"mailTasks":false}`), 200, "")
	s.sendTaskReminders(ctx, morning.Add(48*time.Hour))
	if got := subjects(delivered(s, relay)); len(got) != 1 || got[0] != "ben@example.org: Due in 2 days: Water the beds" {
		t.Errorf("third day: %v", got)
	}

	// A soma with its tasks switched off reminds of nothing; without a
	// calendar the button leads to the overview.
	expect(t, admin.do("POST", base+"/notes/Cat.md", `{"content":"- [ ] Feed the cat 📅 2026-12-11"}`), 201, "")
	expect(t, admin.do("PUT", base+"/settings", `{"tasks":false}`), 200, "")
	s.sendTaskReminders(ctx, morning.Add(72*time.Hour))
	if got := subjects(delivered(s, relay)); len(got) != 0 {
		t.Errorf("tasks switched off: %v", got)
	}
	expect(t, admin.do("PUT", base+"/settings", `{"tasks":true,"calendar":false}`), 200, "")
	s.sendTaskReminders(ctx, morning.Add(96*time.Hour))
	got = delivered(s, relay)
	if len(got) != 1 || !strings.Contains(got[0].text, "Feed the cat") ||
		!strings.Contains(got[0].text, "Open the tasks: https://notes.example.org/s/"+testSoma+"/tasks") {
		t.Errorf("calendar switched off: %v", got)
	}
}

func TestDueStatus(t *testing.T) {
	for due, want := range map[string]string{
		"2026-12-04": "Overdue by 2 days", "2026-12-05": "Overdue by 1 day", "2026-12-06": "Due today",
		"2026-12-07": "Due tomorrow", "2026-12-09": "Due in 3 days", "2027-03-29": "Due in 113 days",
	} {
		if got := dueStatus(due, "2026-12-06"); got != want {
			t.Errorf("dueStatus(%s) = %q, want %q", due, got, want)
		}
	}
	if got := addDays("2026-12-30", 3); got != "2027-01-02" {
		t.Errorf("addDays: %s", got)
	}
	if !validTimeZone("") || !validTimeZone("America/New_York") || validTimeZone("Local") || validTimeZone("../etc/passwd") {
		t.Error("validTimeZone")
	}
}
