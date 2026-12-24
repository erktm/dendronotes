package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"strings"
	"time"
)

// Broadcasts are messages the admins send by email to everyone, to groups
// or to single accounts. The messages wait in the outbox like every other
// email; the record keeps what was sent to whom.

// Longest subject and text of a broadcast.
const (
	MaxBroadcastSubjectRunes = 150
	MaxBroadcastRunes        = 5000
)

// Audience is who a broadcast goes to: everyone, or groups and accounts.
type Audience struct {
	Everyone bool
	Groups   []int64
	Users    []int64
}

// BroadcastTo names the audience as it was when the broadcast was sent.
type BroadcastTo struct {
	Everyone bool     `json:"everyone"`
	Groups   []string `json:"groups"`
	People   []string `json:"people"`
}

// Broadcast is a message sent by email.
type Broadcast struct {
	ID      int64       `json:"id"`
	Subject string      `json:"subject"`
	Message string      `json:"message"`
	To      BroadcastTo `json:"to"`
	// Recipients counts the emails made; Waiting of them are still in the
	// outbox, Failed were given up.
	Recipients int       `json:"recipients"`
	Waiting    int       `json:"waiting"`
	Failed     int       `json:"failed"`
	CreatedBy  *Person   `json:"createdBy,omitempty"`
	CreatedAt  time.Time `json:"createdAt"`
}

// CleanBroadcast trims subject and text and checks them: a subject of one
// line, no control characters, neither empty nor too long.
func CleanBroadcast(subject, message string) (string, string, bool) {
	subject = strings.TrimSpace(subject)
	message = strings.TrimSpace(strings.ReplaceAll(message, "\r\n", "\n"))
	return subject, message, plainText(subject, MaxBroadcastSubjectRunes, "") && plainText(message, MaxBroadcastRunes, "\n\t")
}

// plainText reports whether s has 1 to limit characters and no control
// characters but the allowed ones.
func plainText(s string, limit int, allowed string) bool {
	n := 0
	for _, r := range s {
		n++
		if (r < 0x20 && !strings.ContainsRune(allowed, r)) || r == 0x7f {
			return false
		}
	}
	return n > 0 && n <= limit
}

// AudienceUsers lists the enabled accounts of an audience, each once.
func (s *Store) AudienceUsers(ctx context.Context, a Audience) ([]User, error) {
	groups, _ := json.Marshal(append([]int64{}, a.Groups...))
	users, _ := json.Marshal(append([]int64{}, a.Users...))
	return s.queryUsers(ctx, `SELECT `+userCols+` FROM users WHERE disabled = 0 AND (?1
		OR id IN (SELECT value FROM json_each(?2))
		OR id IN (SELECT user_id FROM group_members WHERE group_id IN (SELECT value FROM json_each(?3))))
		ORDER BY username COLLATE NOCASE`, a.Everyone, string(users), string(groups))
}

// QueueBroadcast records a broadcast and puts its messages into the outbox,
// all of them or none.
func (s *Store) QueueBroadcast(ctx context.Context, b Broadcast, by int64, mails []OutMail) (Broadcast, error) {
	to, err := json.Marshal(b.To)
	if err != nil {
		return Broadcast{}, err
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Broadcast{}, err
	}
	defer tx.Rollback()
	now := s.unixNow()
	res, err := tx.ExecContext(ctx, `INSERT INTO broadcasts (subject, message, audience, recipients, created_by, created_at)
		VALUES (?, ?, ?, ?, ?, ?)`, b.Subject, b.Message, string(to), len(mails), nullID(by), now)
	if err != nil {
		return Broadcast{}, err
	}
	id, err := res.LastInsertId()
	if err != nil {
		return Broadcast{}, err
	}
	for _, m := range mails {
		if _, err := tx.ExecContext(ctx, `INSERT INTO mail_outbox (kind, to_addr, to_name, subject, text, html, created_at, next_at, broadcast_id)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, m.Kind, m.To, m.ToName, m.Subject, m.Text, m.HTML, now, now, id); err != nil {
			return Broadcast{}, err
		}
	}
	if err := tx.Commit(); err != nil {
		return Broadcast{}, err
	}
	list, err := s.queryBroadcasts(ctx, `WHERE b.id = ?`, id)
	if err != nil {
		return Broadcast{}, err
	}
	if len(list) == 0 {
		return Broadcast{}, ErrNotFound
	}
	return list[0], nil
}

// Broadcasts lists the latest broadcasts, newest first.
func (s *Store) Broadcasts(ctx context.Context, limit int) ([]Broadcast, error) {
	return s.queryBroadcasts(ctx, `ORDER BY b.id DESC LIMIT ?`, limit)
}

func (s *Store) queryBroadcasts(ctx context.Context, where string, args ...any) ([]Broadcast, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT b.id, b.subject, b.message, b.audience, b.recipients, b.failed,
		(SELECT COUNT(*) FROM mail_outbox m WHERE m.broadcast_id = b.id),
		COALESCE(u.id, 0), COALESCE(u.username, ''), COALESCE(u.display_name, ''), b.created_at
		FROM broadcasts b LEFT JOIN users u ON u.id = b.created_by `+where, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Broadcast{}
	for rows.Next() {
		var (
			b       Broadcast
			to      string
			p       Person
			created int64
		)
		if err := rows.Scan(&b.ID, &b.Subject, &b.Message, &to, &b.Recipients, &b.Failed, &b.Waiting,
			&p.ID, &p.Username, &p.DisplayName, &created); err != nil {
			return nil, err
		}
		if err := json.Unmarshal([]byte(to), &b.To); err != nil {
			return nil, err
		}
		if p.ID != 0 {
			b.CreatedBy = &p
		}
		b.CreatedAt = fromUnix(created)
		out = append(out, b)
	}
	return out, rows.Err()
}

// MailDropped removes a message that was given up from the outbox and
// counts it for its broadcast.
func (s *Store) MailDropped(ctx context.Context, id int64) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var broadcast sql.NullInt64
	switch err := tx.QueryRowContext(ctx, `DELETE FROM mail_outbox WHERE id = ? RETURNING broadcast_id`, id).Scan(&broadcast); {
	case err == sql.ErrNoRows:
		return nil
	case err != nil:
		return err
	}
	if broadcast.Valid {
		if _, err := tx.ExecContext(ctx, `UPDATE broadcasts SET failed = failed + 1 WHERE id = ?`, broadcast.Int64); err != nil {
			return err
		}
	}
	return tx.Commit()
}
