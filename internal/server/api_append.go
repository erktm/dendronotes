package server

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode"

	"dendronotes/internal/auth"
	"dendronotes/internal/history"
	"dendronotes/internal/httpx"
	"dendronotes/internal/soma"
	"dendronotes/internal/store"
)

// Quick capture: text, a title or a link shared from a phone (the PWA's
// share target, iOS Shortcuts, scripts with an API token) is added to the end
// of a note, as one list item with the date and time:
//
//	- 2026-12-03 14:05 [A title](https://example.org/page)
//	  The text, every further line indented.
//
// An open note gets the entry as a change of its live document; otherwise
// the file is written guarded by its ETag and read again on a conflict.

// appendAttempts bounds the retries when the note changes in between.
const appendAttempts = 5

// maxCaptureBytes bounds one capture (title, text and link together).
const maxCaptureBytes = 256 << 10

type captureRequest struct {
	Text  string `json:"text"`
	Title string `json:"title"`
	URL   string `json:"url"`
	// Time is when it was captured (RFC 3339). Its offset decides the time
	// zone of the stamp; without it the server's clock and zone are used.
	Time string `json:"time"`
}

func (s *Server) handleAppend(w http.ResponseWriter, r *http.Request) {
	var body captureRequest
	if err := httpx.DecodeJSON(w, r, &body, maxCaptureBytes+4096); err != nil {
		httpx.WriteDecodeError(w, err)
		return
	}
	at := time.Now()
	if body.Time != "" {
		t, err := time.Parse(time.RFC3339, body.Time)
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, "invalid_time")
			return
		}
		at = t
	}
	entry, ok := captureEntry(body.Title, body.URL, body.Text, at)
	if !ok {
		httpx.Error(w, http.StatusBadRequest, "text_required")
		return
	}
	p, err := soma.CleanPath(r.PathValue("path"))
	if err != nil {
		s.somaError(w, r, err)
		return
	}
	if !soma.IsNote(p) {
		s.somaError(w, r, soma.ErrNotNote)
		return
	}
	s.appendToNote(w, r, p, entry)
}

// appendToNote adds entry (ending with "\n") at the end of the note at p,
// which must be a note path: to the live document when someone has the note
// open, otherwise to the file, guarded by its ETag. A missing note is made,
// which needs the right to create notes.
func (s *Server) appendToNote(w http.ResponseWriter, r *http.Request, p, entry string) {
	rt := runtimeOf(r)
	_, role := somaOf(r)
	me, _ := auth.UserFrom(r.Context())

	// Someone has the note open: the entry joins the live document.
	done, err := rt.Collab.Edit(p, me.ID, func(text string) string { return appendEntry(text, entry) })
	if err != nil {
		s.somaError(w, r, err)
		return
	}
	if done {
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"path": p, "created": false})
		return
	}

	for range appendAttempts {
		n, err := rt.Soma.ReadNote(p)
		if errors.Is(err, soma.ErrNotFound) {
			// A new note needs the right to create notes.
			if store.RoleRank(role) < store.RoleRank(store.MemberContributor) {
				httpx.Error(w, http.StatusForbidden, "forbidden")
				return
			}
			n, err = rt.Soma.CreateNote(p, []byte(entry))
			if errors.Is(err, soma.ErrExists) {
				continue // created in the meantime: append to it
			}
			if err != nil {
				s.somaError(w, r, err)
				return
			}
			rt.RecordVersion(n.Path, []byte(entry), []int64{me.ID}, history.ReasonCreate)
			rt.SyncAfterWrite(r.Context())
			w.Header().Set("ETag", quoteETag(n.ETag))
			httpx.WriteJSON(w, http.StatusCreated, map[string]any{"path": n.Path, "created": true})
			return
		}
		if err != nil {
			s.somaError(w, r, err)
			return
		}
		if n.ReadOnly {
			s.somaError(w, r, soma.ErrReadOnly)
			return
		}
		content := []byte(appendEntry(n.Content, entry))
		saved, err := rt.Soma.WriteNote(p, content, n.ETag)
		var ce *soma.ConflictError
		if errors.As(err, &ce) {
			continue // changed in the meantime: read it again
		}
		if err != nil {
			s.somaError(w, r, err)
			return
		}
		rt.RecordVersion(saved.Path, content, []int64{me.ID}, history.ReasonEdit)
		if ch, err := rt.Index.Put(context.WithoutCancel(r.Context()), saved); err != nil {
			s.log.Error("index update after append failed", "path", saved.Path, "err", err)
		} else {
			rt.Publish(ch)
		}
		w.Header().Set("ETag", quoteETag(saved.ETag))
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"path": saved.Path, "created": false})
		return
	}
	httpx.Error(w, http.StatusConflict, "busy")
}

// captureEntry formats a capture as one list item ending with "\n": the date
// and time, then the link (or title), then the text, its further lines
// indented so that they stay in the item. ok is false when there is nothing
// to add.
func captureEntry(title, url, text string, at time.Time) (string, bool) {
	title = strings.Join(strings.Fields(title), " ")
	url = strings.TrimSpace(url)
	text = strings.TrimSpace(strings.ReplaceAll(strings.ReplaceAll(text, "\r\n", "\n"), "\r", "\n"))
	if url != "" && strings.Contains(text, url) {
		url = "" // shared as part of the text already
	}
	if title != "" && title == text {
		title = ""
	}
	var head string
	switch {
	case url != "" && title != "" && linkable(url):
		head = "[" + escapeLinkText(title) + "](<" + url + ">)"
	case url != "" && title != "":
		head = title + " " + url
	case url != "":
		head = url
	default:
		head = title
	}
	lines := []string{}
	if text != "" {
		lines = strings.Split(text, "\n")
	}
	if head == "" {
		if len(lines) == 0 {
			return "", false
		}
		head, lines = strings.TrimRightFunc(lines[0], unicode.IsSpace), lines[1:]
	}
	var b strings.Builder
	b.WriteString("- " + at.Format("2006-01-02 15:04") + " " + head + "\n")
	for _, l := range lines {
		if l = strings.TrimRightFunc(l, unicode.IsSpace); l != "" {
			b.WriteString("  " + l)
		}
		b.WriteString("\n")
	}
	return b.String(), true
}

// linkable reports whether url can stand in a Markdown link as <url>.
func linkable(url string) bool {
	return !strings.ContainsAny(url, "<>\n\r\t ")
}

func escapeLinkText(s string) string {
	return strings.NewReplacer(`\`, `\\`, `[`, `\[`, `]`, `\]`).Replace(s)
}

// appendEntry adds entry at the end of content. Right after another list
// item the list goes on; after anything else an empty line comes first. The
// note's line breaks and byte order mark are kept.
func appendEntry(content, entry string) string {
	nl := "\n"
	if strings.Contains(content, "\r\n") {
		nl = "\r\n"
		entry = strings.ReplaceAll(entry, "\n", "\r\n")
	}
	body := strings.TrimRight(content, "\r\n")
	if strings.TrimSpace(strings.TrimPrefix(body, "\ufeff")) == "" {
		if strings.HasPrefix(content, "\ufeff") {
			return "\ufeff" + entry
		}
		return entry
	}
	last := body[strings.LastIndexByte(body, '\n')+1:]
	listy := strings.HasPrefix(last, "- ") || strings.HasPrefix(last, "  ")
	switch strings.Count(content[len(body):], "\n") {
	case 0: // the last line has no line break
		if listy {
			return content + nl + entry
		}
		return content + nl + nl + entry
	case 1:
		if listy {
			return content + entry
		}
		return content + nl + entry
	default: // ends with an empty line already
		return content + entry
	}
}
