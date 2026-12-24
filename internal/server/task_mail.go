package server

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"sort"
	"strings"
	"time"

	"dendronotes/internal/index"
	"dendronotes/internal/mail"
	"dendronotes/internal/mdparse"
	"dendronotes/internal/store"
)

// Task reminders: each morning an e-mail to the accounts that asked for it,
// naming the open tasks with a date that are overdue or due within the next
// days. Each task is named once per date and stage (due soon, overdue), so a
// task shows up when it comes close and again when its day has passed, and
// moving the date starts over. Somas whose tasks are switched off stay out.
// The mail loop checks every reminderEvery
// which accounts have reached reminderHour in their time zone and had no
// run that day.

const (
	reminderEvery    = 15 * time.Minute
	reminderHour     = 7
	reminderSoonDays = 3 // SOON_DAYS in web/src/lib/tasks.ts
	reminderKeep     = 60 * 24 * time.Hour
	reminderMax      = 50               // tasks listed in one e-mail
	reminderSyncWait = 30 * time.Second // for a soma's index after opening it
)

// maybeRemind runs the reminders unless the last run is less than
// reminderEvery ago. Only the mail loop calls it.
func (s *Server) maybeRemind(ctx context.Context, now time.Time) {
	if now.Sub(s.mail.remindedAt) < reminderEvery {
		return
	}
	s.mail.remindedAt = now
	s.sendTaskReminders(ctx, now)
}

// sendTaskReminders mails the reminders due at now: one e-mail per account
// and local day at most, none when nothing is new.
func (s *Server) sendTaskReminders(ctx context.Context, now time.Time) {
	accounts, err := s.store.ReminderAccounts(ctx)
	if err != nil {
		s.log.Error("reading accounts for task reminders", "err", err)
		return
	}
	tasks := map[string][]index.Task{} // per soma, read once per run
	for _, a := range accounts {
		if ctx.Err() != nil {
			return
		}
		local := now.In(location(a.User.TimeZone))
		today := local.Format(time.DateOnly)
		if local.Hour() < reminderHour || a.MailedOn >= today {
			continue
		}
		s.remind(ctx, a.User, today, tasks)
	}
	if err := s.store.CleanTaskReminders(ctx, now.Add(-reminderKeep)); err != nil {
		s.log.Error("cleaning task reminders", "err", err)
	}
}

// location is an account's time zone; UTC when it has none or an unknown one.
func location(tz string) *time.Location {
	if tz != "" {
		if loc, err := time.LoadLocation(tz); err == nil {
			return loc
		}
	}
	return time.UTC
}

// validTimeZone reports whether a time zone can be stored for an account:
// empty (UTC) or an IANA name.
func validTimeZone(tz string) bool {
	if tz == "" {
		return true
	}
	if len(tz) > 64 || tz == "Local" {
		return false
	}
	_, err := time.LoadLocation(tz)
	return err == nil
}

// remind collects an account's tasks in the somas where it may tick them
// (writer and above), records the run and mails what was not named before.
func (s *Server) remind(ctx context.Context, u store.User, today string, cache map[string][]index.Task) {
	ms, err := s.store.SomasOf(ctx, u.ID)
	if err != nil {
		s.log.Error("reading somas for task reminders", "err", err)
		return
	}
	soon := addDays(today, reminderSoonDays)
	type found struct {
		r    store.TaskReminder
		t    index.Task
		soma store.Soma
	}
	var all []found
	for _, m := range ms {
		if store.RoleRank(m.Role) < store.RoleRank(store.MemberWriter) {
			continue
		}
		for _, t := range s.openDated(ctx, m.Soma, cache) {
			if t.Due > soon {
				continue
			}
			stage := store.StageSoon
			if t.Due < today {
				stage = store.StageOverdue
			}
			all = append(all, found{r: store.TaskReminder{SomaID: m.Soma.ID, Key: taskKey(t), Due: t.Due, Stage: stage}, t: t, soma: m.Soma})
		}
	}
	if ctx.Err() != nil {
		return // try again after the restart
	}
	sort.SliceStable(all, func(i, j int) bool {
		a, b := all[i], all[j]
		if a.t.Due != b.t.Due {
			return a.t.Due < b.t.Due
		}
		if a.soma.Name != b.soma.Name {
			return strings.ToLower(a.soma.Name) < strings.ToLower(b.soma.Name)
		}
		if a.t.Path != b.t.Path {
			return a.t.Path < b.t.Path
		}
		return a.t.Line < b.t.Line
	})
	rs := make([]store.TaskReminder, len(all))
	byReminder := make(map[store.TaskReminder]found, len(all))
	for i, f := range all {
		rs[i] = f.r
		if _, ok := byReminder[f.r]; !ok {
			byReminder[f.r] = f
		}
	}
	fresh, err := s.store.NewTaskReminders(ctx, u.ID, today, rs)
	if err != nil {
		s.log.Error("recording task reminders", "err", err)
		return
	}
	if len(fresh) == 0 {
		return
	}
	d := mail.Data{Settings: true}
	for _, r := range fresh {
		f := byReminder[r]
		overdue := r.Stage == store.StageOverdue
		if overdue {
			d.OverdueCount++
		} else {
			d.SoonCount++
		}
		if len(d.Tasks) == reminderMax {
			d.More++
			continue
		}
		d.Tasks = append(d.Tasks, mail.Task{
			Label: mdparse.TaskLabel(f.t.Text), Note: noteTitle(f.t.Path), Soma: f.soma.Name,
			Due: dayText(f.t.Due), Status: dueStatus(f.t.Due, today), Overdue: overdue, URL: s.noteLink(f.soma.ID, f.t.Path),
		})
	}
	// The button opens the calendar, or the overview where that is switched off.
	d.URL = s.somaLink(fresh[0].SomaID) + "/calendar"
	if set, err := s.store.SomaSettingsOf(ctx, fresh[0].SomaID); err == nil && !set.Calendar {
		d.URL, d.NoCalendar = s.somaLink(fresh[0].SomaID)+"/tasks", true
	}
	s.queueMail(ctx, u, mail.KindTaskReminder, d)
}

// openDated returns a soma's open tasks with a date, read from its index
// once per run (nil when the soma has its tasks switched off or cannot be
// read; the run goes on without it). A soma that was closed is opened and its index brought up to date
// first, so changes made meanwhile count.
func (s *Server) openDated(ctx context.Context, sm store.Soma, cache map[string][]index.Task) []index.Task {
	if ts, ok := cache[sm.ID]; ok {
		return ts
	}
	cache[sm.ID] = nil
	set, err := s.store.SomaSettingsOf(ctx, sm.ID)
	if err != nil {
		s.log.Error("reading soma settings for task reminders", "soma", sm.ID, "err", err)
		return nil
	}
	if !set.Tasks {
		return nil
	}
	rt, err := s.somas.Acquire(sm)
	if err != nil {
		s.log.Error("opening a soma for task reminders", "soma", sm.ID, "err", err)
		return nil
	}
	defer rt.Release()
	select {
	case <-rt.Synced():
	case <-ctx.Done():
		return nil
	case <-time.After(reminderSyncWait):
		s.log.Warn("index not synchronized yet, reminding of the tasks it has", "soma", sm.ID)
	}
	all, _, err := rt.Index.Tasks(ctx)
	if err != nil {
		s.log.Error("reading tasks for reminders", "soma", sm.ID, "err", err)
		return nil
	}
	var out []index.Task
	for _, t := range all {
		if !t.Done && t.Due != "" {
			out = append(out, t)
		}
	}
	cache[sm.ID] = out
	return out
}

// taskKey names a task within its soma, whatever its line or date: the
// note's path and the task's text without date and #task.
func taskKey(t index.Task) string {
	h := sha256.Sum256([]byte(t.Path + "\n" + mdparse.TaskLabel(t.Text)))
	return hex.EncodeToString(h[:])
}

// addDays is the day n days after day (both YYYY-MM-DD).
func addDays(day string, n int) string {
	d, err := time.Parse(time.DateOnly, day)
	if err != nil {
		return day
	}
	return d.AddDate(0, 0, n).Format(time.DateOnly)
}

// dayText writes a day for people: "Dec 5, 2026".
func dayText(day string) string {
	d, err := time.Parse(time.DateOnly, day)
	if err != nil {
		return day
	}
	return d.Format("Jan 2, 2006")
}

// dueStatus says how a due day stands to today, in the words of the app
// (strings.tasks.status in web/src/lib/strings.ts).
func dueStatus(due, today string) string {
	d, err1 := time.Parse(time.DateOnly, due)
	t, err2 := time.Parse(time.DateOnly, today)
	if err1 != nil || err2 != nil {
		return "Due " + due
	}
	switch days := int(d.Sub(t).Hours() / 24); {
	case days == -1:
		return "Overdue by 1 day"
	case days < 0:
		return fmt.Sprintf("Overdue by %d days", -days)
	case days == 0:
		return "Due today"
	case days == 1:
		return "Due tomorrow"
	default:
		return fmt.Sprintf("Due in %d days", days)
	}
}
