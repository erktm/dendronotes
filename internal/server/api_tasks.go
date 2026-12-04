package server

import (
	"context"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"dendronotes/internal/auth"
	"dendronotes/internal/history"
	"dendronotes/internal/httpx"
	"dendronotes/internal/mdparse"
	"dendronotes/internal/soma"
)

// handleTasks lists the task items of all notes (the task overview).
func (s *Server) handleTasks(w http.ResponseWriter, r *http.Request) {
	tasks, complete, err := runtimeOf(r).Index.Tasks(r.Context())
	if err != nil {
		s.internalError(w, r, "listing tasks", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"tasks": tasks, "complete": complete})
}

// taskBox finds the box of a task line: the character between "[" and "]".
var taskBox = regexp.MustCompile(`^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+\[([ xX])\]`)

// handleToggleTask ticks or unticks one task: {"path", "line", "raw"}. The
// line must still read raw and be a task (else 409 task_changed), so a task
// that moved or changed in the meantime is never ticked by mistake. Pending
// edits of an open note are saved first; the open note takes the change up
// like any change made elsewhere.
func (s *Server) handleToggleTask(w http.ResponseWriter, r *http.Request) {
	rt := runtimeOf(r)
	var body struct {
		Path string `json:"path"`
		Line int    `json:"line"`
		Raw  string `json:"raw"`
	}
	if err := httpx.DecodeJSON(w, r, &body, 64<<10); err != nil {
		httpx.WriteDecodeError(w, err)
		return
	}
	p, err := soma.CleanPath(body.Path)
	if err != nil {
		s.somaError(w, r, err)
		return
	}
	rt.Collab.Flush(p)
	cur, err := rt.Soma.ReadNote(p)
	if err != nil {
		s.somaError(w, r, err)
		return
	}
	if cur.ReadOnly {
		s.somaError(w, r, soma.ErrReadOnly)
		return
	}
	lines := strings.Split(cur.Content, "\n")
	isTask := false
	for _, t := range mdparse.Parse(cur.Content).Tasks {
		isTask = isTask || t.Line == body.Line
	}
	if !isTask || body.Line >= len(lines) || strings.TrimSuffix(lines[body.Line], "\r") != body.Raw {
		httpx.Error(w, http.StatusConflict, "task_changed")
		return
	}
	line := lines[body.Line]
	m := taskBox.FindStringSubmatchIndex(line)
	done := line[m[2]] == ' '
	mark := " "
	if done {
		mark = "x"
	}
	lines[body.Line] = line[:m[2]] + mark + line[m[3]:]
	content := strings.Join(lines, "\n")
	n, err := rt.Soma.WriteNote(p, []byte(content), cur.ETag)
	if err != nil {
		s.somaError(w, r, err)
		return
	}
	me, _ := auth.UserFrom(r.Context())
	rt.RecordVersion(n.Path, []byte(content), []int64{me.ID}, history.ReasonEdit)
	if ch, err := rt.Index.Put(context.WithoutCancel(r.Context()), n); err != nil {
		s.log.Error("index update after ticking a task failed", "path", n.Path, "err", err)
	} else {
		rt.Publish(ch)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"done": done, "raw": strings.TrimSuffix(lines[body.Line], "\r")})
}

// maxTaskText bounds the text of a task added from the overview.
const maxTaskText = 2000

// handleAddTask adds a task at the end of a note: {"path", "text", "due"}
// becomes "- [ ] text 📅 due". The text is kept on one line; the note is made
// when it is missing (which needs the right to create notes).
func (s *Server) handleAddTask(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Path string `json:"path"`
		Text string `json:"text"`
		Due  string `json:"due"`
	}
	if err := httpx.DecodeJSON(w, r, &body, 16<<10); err != nil {
		httpx.WriteDecodeError(w, err)
		return
	}
	text := strings.Join(strings.Fields(body.Text), " ")
	if text == "" {
		httpx.Error(w, http.StatusBadRequest, "text_required")
		return
	}
	if utf8.RuneCountInString(text) > maxTaskText {
		httpx.Error(w, http.StatusRequestEntityTooLarge, "too_large")
		return
	}
	entry := "- [ ] " + text
	if body.Due != "" {
		if _, err := time.Parse("2006-01-02", body.Due); err != nil {
			httpx.Error(w, http.StatusBadRequest, "invalid_date")
			return
		}
		entry += " 📅 " + body.Due
	}
	p, err := soma.CleanPath(body.Path)
	if err != nil {
		s.somaError(w, r, err)
		return
	}
	if !soma.IsNote(p) {
		s.somaError(w, r, soma.ErrNotNote)
		return
	}
	s.appendToNote(w, r, p, entry+"\n")
}
