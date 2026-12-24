package store

import (
	"context"
	"database/sql"
	"errors"
	"strings"
)

// SomaSettings are a soma's settings for templates, daily notes and what it
// shows, the same for everyone with access. They live in state.db, never in the soma, so the
// soma stays plain Markdown without files of dendronotes.
type SomaSettings struct {
	// TemplatesFolder holds the notes offered as templates for new notes.
	TemplatesFolder string `json:"templatesFolder"`
	// DailyFolder is where daily notes go ("" for the top level).
	DailyFolder string `json:"dailyFolder"`
	// DailyFormat names a daily note after its date, in Moment.js tokens as
	// Obsidian writes them (YYYY-MM-DD); a slash makes folders by date.
	DailyFormat string `json:"dailyFormat"`
	// DailyTemplate is the note a new daily note starts from ("" for none).
	DailyTemplate string `json:"dailyTemplate"`
	// Tasks: the soma has a task overview, and its tasks are in the reminders.
	Tasks bool `json:"tasks"`
	// Calendar: the soma has a calendar.
	Calendar bool `json:"calendar"`
}

// DefaultSomaSettings apply until an editor changes them; nothing is created
// in the soma before someone uses a template or the daily note.
var DefaultSomaSettings = SomaSettings{
	TemplatesFolder: "Templates",
	DailyFolder:     "Journal",
	DailyFormat:     "YYYY-MM-DD",
	Tasks:           true,
	Calendar:        true,
}

// SomaSettingsOf returns the settings of a soma (the defaults when nobody
// changed them).
func (s *Store) SomaSettingsOf(ctx context.Context, somaID string) (SomaSettings, error) {
	var v SomaSettings
	err := s.db.QueryRowContext(ctx, `SELECT templates_folder, daily_folder, daily_format, daily_template, tasks, calendar
		FROM soma_settings WHERE soma_id = ?`, somaID).Scan(&v.TemplatesFolder, &v.DailyFolder, &v.DailyFormat, &v.DailyTemplate, &v.Tasks, &v.Calendar)
	if errors.Is(err, sql.ErrNoRows) {
		return DefaultSomaSettings, nil
	}
	return v, err
}

// SetSomaSettings stores the settings of a soma; by is the account that
// changed them.
func (s *Store) SetSomaSettings(ctx context.Context, somaID string, v SomaSettings, by int64) error {
	_, err := s.db.ExecContext(ctx, `INSERT INTO soma_settings
		(soma_id, templates_folder, daily_folder, daily_format, daily_template, tasks, calendar, updated_by, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT (soma_id) DO UPDATE SET templates_folder = excluded.templates_folder,
			daily_folder = excluded.daily_folder, daily_format = excluded.daily_format,
			daily_template = excluded.daily_template, tasks = excluded.tasks, calendar = excluded.calendar,
			updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
		somaID, v.TemplatesFolder, v.DailyFolder, v.DailyFormat, v.DailyTemplate, v.Tasks, v.Calendar, nullID(by), s.unixNow())
	return err
}

// MoveSomaSettings lets the settings follow a renamed or moved folder or
// template note. Settings that were never changed stay the defaults.
func (s *Store) MoveSomaSettings(ctx context.Context, somaID, from, to string) error {
	if from == "" || from == to {
		return nil
	}
	var v SomaSettings
	err := s.db.QueryRowContext(ctx, `SELECT templates_folder, daily_folder, daily_format, daily_template
		FROM soma_settings WHERE soma_id = ?`, somaID).Scan(&v.TemplatesFolder, &v.DailyFolder, &v.DailyFormat, &v.DailyTemplate)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	changed := false
	for _, p := range []*string{&v.TemplatesFolder, &v.DailyFolder, &v.DailyTemplate} {
		if *p == from {
			*p, changed = to, true
		} else if strings.HasPrefix(*p, from+"/") {
			*p, changed = to+(*p)[len(from):], true
		}
	}
	if !changed {
		return nil
	}
	_, err = s.db.ExecContext(ctx, `UPDATE soma_settings SET templates_folder = ?, daily_folder = ?, daily_template = ?
		WHERE soma_id = ?`, v.TemplatesFolder, v.DailyFolder, v.DailyTemplate, somaID)
	return err
}

// ServerSettings are what the admins set in the Admin Area for everyone on
// the server (all else is configured through environment variables).
type ServerSettings struct {
	// Tutorials: the app offers its tutorials.
	Tutorials bool `json:"tutorials"`
}

// DefaultServerSettings apply until an admin changes them.
var DefaultServerSettings = ServerSettings{Tutorials: true}

// ServerSettings returns the settings of the server (the defaults when nobody
// changed them).
func (s *Store) ServerSettings(ctx context.Context) (ServerSettings, error) {
	var v ServerSettings
	err := s.db.QueryRowContext(ctx, `SELECT tutorials FROM server_settings WHERE id = 1`).Scan(&v.Tutorials)
	if errors.Is(err, sql.ErrNoRows) {
		return DefaultServerSettings, nil
	}
	return v, err
}

// SetServerSettings stores the settings of the server; by is the admin.
func (s *Store) SetServerSettings(ctx context.Context, v ServerSettings, by int64) error {
	_, err := s.db.ExecContext(ctx, `INSERT INTO server_settings (id, tutorials, updated_by, updated_at)
		VALUES (1, ?, ?, ?)
		ON CONFLICT (id) DO UPDATE SET tutorials = excluded.tutorials, updated_by = excluded.updated_by,
			updated_at = excluded.updated_at`, v.Tutorials, nullID(by), s.unixNow())
	return err
}
