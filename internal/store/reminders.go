package store

import (
	"context"
	"time"
)

// ---------------------------------------------------------------------------
// Task reminders: an e-mail each morning of the tasks due soon or overdue,
// for accounts that asked for it (internal/server/task_mail.go).

// Stages of a task reminder.
const (
	StageSoon    = "soon"    // due today or within the next days
	StageOverdue = "overdue" // the day has passed
)

// ReminderAccount is an account that wants task reminders.
type ReminderAccount struct {
	User     User
	MailedOn string // local day (YYYY-MM-DD) of the last run for it
}

// ReminderAccounts lists the enabled accounts with an address that want
// task reminders.
func (s *Store) ReminderAccounts(ctx context.Context) ([]ReminderAccount, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT `+userCols+`, tasks_mailed_on FROM users
		WHERE mail_tasks = 1 AND disabled = 0 AND email <> '' ORDER BY id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []ReminderAccount
	for rows.Next() {
		var (
			r  userRow
			on string
		)
		if err := rows.Scan(append(r.dest(), &on)...); err != nil {
			return nil, err
		}
		out = append(out, ReminderAccount{User: r.user(), MailedOn: on})
	}
	return out, rows.Err()
}

// TaskReminder is one task named in a reminder.
type TaskReminder struct {
	SomaID string
	Key    string // see the migration: SHA-256 of path and text
	Due    string // YYYY-MM-DD
	Stage  string // StageSoon or StageOverdue
}

// NewTaskReminders records a run for an account: the local day it was made
// for, and the reminders among rs that were not mentioned before, which it
// returns in the order given.
func (s *Store) NewTaskReminders(ctx context.Context, userID int64, day string, rs []TaskReminder) ([]TaskReminder, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	now := s.unixNow()
	var fresh []TaskReminder
	for _, r := range rs {
		res, err := tx.ExecContext(ctx, `INSERT OR IGNORE INTO task_reminders (user_id, soma_id, task_key, due, stage, sent_at)
			VALUES (?, ?, ?, ?, ?, ?)`, userID, r.SomaID, r.Key, r.Due, r.Stage, now)
		if err != nil {
			return nil, err
		}
		if n, _ := res.RowsAffected(); n == 1 {
			fresh = append(fresh, r)
		}
	}
	if _, err := tx.ExecContext(ctx, `UPDATE users SET tasks_mailed_on = ? WHERE id = ?`, day, userID); err != nil {
		return nil, err
	}
	return fresh, tx.Commit()
}

// CleanTaskReminders forgets reminders sent before a time: by then their
// tasks are long done or the dates have moved.
func (s *Store) CleanTaskReminders(ctx context.Context, before time.Time) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM task_reminders WHERE sent_at < ?`, before.Unix())
	return err
}
