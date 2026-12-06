package store

import (
	"context"
	"testing"
	"time"
)

func TestTaskReminders(t *testing.T) {
	s := open(t, t.TempDir())
	ctx := context.Background()
	now := time.Date(2026, 12, 6, 7, 0, 0, 0, time.UTC)
	s.now = func() time.Time { return now }
	anna := user(t, s, "anna", RoleUser)
	ben := user(t, s, "ben", RoleUser)
	cara := user(t, s, "cara", RoleUser)
	if anna.MailTasks || anna.TimeZone != "" {
		t.Errorf("reminders are on by default: %+v", anna)
	}
	on, mail, tz, off := true, "x@example.org", "Europe/Berlin", true
	for _, u := range []User{anna, ben, cara} {
		up := UserUpdate{MailTasks: &on, Email: &mail}
		if u.ID == anna.ID {
			up.TimeZone = &tz
		}
		if _, err := s.UpdateUser(ctx, u.ID, up); err != nil {
			t.Fatal(err)
		}
	}
	noMail := ""
	s.UpdateUser(ctx, ben.ID, UserUpdate{Email: &noMail})
	s.UpdateUser(ctx, cara.ID, UserUpdate{Disabled: &off})
	accounts, err := s.ReminderAccounts(ctx)
	if err != nil || len(accounts) != 1 || accounts[0].User.ID != anna.ID || accounts[0].User.TimeZone != tz ||
		!accounts[0].User.MailTasks || accounts[0].MailedOn != "" {
		t.Fatalf("accounts without address or disabled are left out: %+v %v", accounts, err)
	}

	sm, err := s.CreateSoma(ctx, "garden", "Garden", "garden", anna.ID)
	if err != nil {
		t.Fatal(err)
	}
	seeds := TaskReminder{SomaID: sm.ID, Key: "seeds", Due: "2026-12-08", Stage: StageSoon}
	rent := TaskReminder{SomaID: sm.ID, Key: "rent", Due: "2026-12-01", Stage: StageOverdue}
	fresh, err := s.NewTaskReminders(ctx, anna.ID, "2026-12-06", []TaskReminder{rent, seeds, rent})
	if err != nil || len(fresh) != 2 || fresh[0] != rent || fresh[1] != seeds {
		t.Fatalf("first run: %+v %v", fresh, err)
	}
	if accounts, _ := s.ReminderAccounts(ctx); accounts[0].MailedOn != "2026-12-06" {
		t.Errorf("run not recorded: %+v", accounts[0])
	}
	// Once per date and stage: the same again is nothing new, the next
	// stage or a moved date is.
	overdue := seeds
	overdue.Stage = StageOverdue
	moved := rent
	moved.Due = "2026-12-20"
	fresh, err = s.NewTaskReminders(ctx, anna.ID, "2026-12-09", []TaskReminder{rent, seeds, overdue, moved})
	if err != nil || len(fresh) != 2 || fresh[0] != overdue || fresh[1] != moved {
		t.Fatalf("second run: %+v %v", fresh, err)
	}

	// Old entries go; so do those of deleted accounts and somas.
	now = now.Add(24 * time.Hour)
	if err := s.CleanTaskReminders(ctx, now.Add(-time.Hour)); err != nil {
		t.Fatal(err)
	}
	if fresh, _ := s.NewTaskReminders(ctx, anna.ID, "2026-12-07", []TaskReminder{rent}); len(fresh) != 1 {
		t.Errorf("cleaned entry still counts: %+v", fresh)
	}
	if err := s.DeleteSoma(ctx, sm.ID); err != nil {
		t.Fatal(err)
	}
	var n int
	s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM task_reminders`).Scan(&n)
	if n != 0 {
		t.Errorf("%d reminders outlive their soma", n)
	}
}
