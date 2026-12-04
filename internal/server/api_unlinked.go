package server

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"path"
	"strings"
	"unicode/utf8"

	"dendronotes/internal/auth"
	"dendronotes/internal/history"
	"dendronotes/internal/httpx"
	"dendronotes/internal/index"
	"dendronotes/internal/mdparse"
	"dendronotes/internal/soma"
	"dendronotes/internal/somas"
)

// Unlinked mentions: notes that name a note (its title or an alias from its
// front matter) as plain text but have no synapse to it. Writers turn a
// mention into a synapse.

const (
	maxMentionNotes   = 100 // notes in one answer
	maxMentionsInNote = 20  // mentions listed per note
)

// mentionNote is a note with unlinked mentions of another one.
type mentionNote struct {
	Path     string         `json:"path"`
	ReadOnly bool           `json:"readOnly,omitempty"`
	Mentions []mentionEntry `json:"mentions"`
}

// mentionEntry is one mention. Line, occurrence, text and raw identify it
// when it is linked.
type mentionEntry struct {
	Line       int    `json:"line"`
	Occurrence int    `json:"occurrence"` // among the mentions in that line, from 0
	Text       string `json:"text"`       // as written
	Raw        string `json:"raw"`        // the whole line
	Context    string `json:"context"`    // the line around it, the mention in index.MarkStart … MarkEnd
}

// mentionNames are the names a note is mentioned by: its title and the
// aliases in its front matter.
func mentionNames(rt *somas.Runtime, p string) ([]string, error) {
	n, err := rt.Soma.ReadNote(p)
	switch {
	case errors.Is(err, soma.ErrTooLarge):
		return []string{index.Title(p)}, nil
	case err != nil:
		return nil, err
	}
	return append([]string{index.Title(p)}, mdparse.Aliases(n.Content)...), nil
}

// handleMentions lists the unlinked mentions of a note, in path order.
func (s *Server) handleMentions(w http.ResponseWriter, r *http.Request) {
	rt := runtimeOf(r)
	p, err := soma.CleanPath(r.PathValue("path"))
	if err != nil {
		s.somaError(w, r, err)
		return
	}
	names, err := mentionNames(rt, p)
	if err != nil {
		s.somaError(w, r, err)
		return
	}
	backlinks, err := rt.Index.Backlinks(r.Context(), p)
	if err != nil {
		s.internalError(w, r, "backlinks", err)
		return
	}
	linked := map[string]bool{p: true}
	for _, b := range backlinks {
		linked[b.Path] = true
	}
	out := []mentionNote{}
	complete := rt.Index.Ready()
	err = rt.Index.MentionCandidates(r.Context(), names, func(src, content string) bool {
		if linked[src] {
			return true
		}
		found := mdparse.FindMentions(content, names)
		if len(found) == 0 {
			return true
		}
		if len(out) == maxMentionNotes {
			complete = false
			return false
		}
		if len(found) > maxMentionsInNote {
			found, complete = found[:maxMentionsInNote], false
		}
		note := mentionNote{Path: src, Mentions: make([]mentionEntry, 0, len(found))}
		if e, err := rt.Soma.Stat(src); err == nil {
			note.ReadOnly = e.ReadOnly
		}
		lines := strings.Split(content, "\n")
		for i, m := range found {
			raw := strings.TrimSuffix(lines[m.Line], "\r")
			occ := 0
			for j := i - 1; j >= 0 && found[j].Line == m.Line; j-- {
				occ++
			}
			note.Mentions = append(note.Mentions, mentionEntry{
				Line: m.Line, Occurrence: occ, Text: m.Text, Raw: raw,
				Context: mentionContext(raw, m.Start, m.End),
			})
		}
		out = append(out, note)
		return true
	})
	if err != nil {
		s.internalError(w, r, "mentions", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"mentions": out, "complete": complete})
}

// mentionContext shortens a line around a mention and marks the mention.
func mentionContext(line string, start, end int) string {
	const before, after = 80, 160
	from, to := 0, len(line)
	lead, tail := "", ""
	if start > before {
		from = start - before
		for from < start && !utf8.RuneStart(line[from]) {
			from++
		}
		lead = "…"
	}
	if len(line)-end > after {
		to = end + after
		for to > end && !utf8.RuneStart(line[to]) {
			to--
		}
		tail = "…"
	}
	head := strings.TrimLeft(strings.TrimPrefix(line[from:start], "\uFEFF"), " \t")
	rest := strings.TrimRight(line[end:to], " \t")
	return lead + head + index.MarkStart + line[start:end] + index.MarkEnd + rest + tail
}

// handleLinkMention turns one unlinked mention of the note in {path} into a
// synapse. The caller names it as listed (note, line, occurrence, text) and
// sends the line as it saw it: if that line has changed, nothing is written
// (409 mention_changed).
func (s *Server) handleLinkMention(w http.ResponseWriter, r *http.Request) {
	rt := runtimeOf(r)
	target, err := soma.CleanPath(r.PathValue("path"))
	if err != nil {
		s.somaError(w, r, err)
		return
	}
	var body struct {
		Note       string  `json:"note"`
		Line       int     `json:"line"`
		Occurrence int     `json:"occurrence"`
		Text       string  `json:"text"`
		Raw        *string `json:"raw"`
	}
	if err := httpx.DecodeJSON(w, r, &body, s.maxNoteBody()); err != nil {
		httpx.WriteDecodeError(w, err)
		return
	}
	if body.Raw == nil || body.Text == "" || body.Line < 0 || body.Occurrence < 0 {
		httpx.Error(w, http.StatusBadRequest, "invalid_mention")
		return
	}
	note, err := soma.CleanPath(body.Note)
	if err != nil {
		s.somaError(w, r, err)
		return
	}
	if note == target {
		httpx.Error(w, http.StatusBadRequest, "invalid_mention")
		return
	}
	names, err := mentionNames(rt, target)
	if err != nil {
		s.somaError(w, r, err)
		return
	}

	rt.Collab.Flush(note) // pending edits first: the line is compared with what is on disk
	cur, err := rt.Soma.ReadNote(note)
	if err != nil {
		s.somaError(w, r, err)
		return
	}
	if cur.ReadOnly {
		s.somaError(w, r, soma.ErrReadOnly)
		return
	}
	lines := strings.Split(cur.Content, "\n")
	if body.Line >= len(lines) || strings.TrimSuffix(lines[body.Line], "\r") != *body.Raw {
		httpx.Error(w, http.StatusConflict, "mention_changed")
		return
	}
	var m *mdparse.Mention
	k := 0
	for _, f := range mdparse.FindMentions(cur.Content, names) {
		if f.Line != body.Line {
			continue
		}
		if k == body.Occurrence {
			m = &f
			break
		}
		k++
	}
	if m == nil || m.Text != body.Text {
		httpx.Error(w, http.StatusConflict, "mention_changed")
		return
	}
	line := lines[body.Line]
	synapse, ok := mentionSynapse(rt.Index.Resolver(), target, note, line, *m)
	if !ok {
		httpx.Error(w, http.StatusUnprocessableEntity, "cannot_link")
		return
	}
	lines[body.Line] = line[:m.Start] + synapse + line[m.End:]
	content := strings.Join(lines, "\n")
	n, err := rt.Soma.WriteNote(note, []byte(content), cur.ETag)
	if err != nil {
		s.somaError(w, r, err) // changed in the meantime: 412
		return
	}
	me, _ := auth.UserFrom(r.Context())
	rt.RecordVersion(n.Path, []byte(content), []int64{me.ID}, history.ReasonLink)
	if ch, err := rt.Index.Put(context.WithoutCancel(r.Context()), n); err != nil {
		s.log.Error("index update after linking a mention failed", "path", n.Path, "err", err)
	} else {
		rt.Publish(ch)
	}
	w.Header().Set("ETag", quoteETag(n.ETag))
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"path": n.Path, "etag": n.ETag, "size": n.Size, "mtime": n.MTime, "synapse": synapse,
	})
}

// mentionSynapse returns what replaces mention m in line of note from so
// that it becomes a synapse to target: [[Name]], or [[Name|as written]]
// where the text differs from the name; with the folder where the name
// alone leads to another note; a Markdown link where no wiki link fits (a
// name with "|" or "#", an alias in a table row). Every form is parsed
// back in its line, like mdparse and the frontend read it, and must be a
// synapse (not an embed) that resolves to target.
func mentionSynapse(res *mdparse.Resolver, target, from, line string, m mdparse.Mention) (string, bool) {
	name := index.Title(target)
	alias := m.Text != name
	var forms []string
	for _, t := range []string{name, strings.TrimSuffix(target, path.Ext(target))} {
		switch {
		case !alias:
			forms = append(forms, "[["+t+"]]")
		case !strings.Contains(line, "|"):
			forms = append(forms, "[["+t+"|"+m.Text+"]]")
		}
	}
	forms = append(forms, "["+m.Text+"]("+relativeLink(from, target)+")")
	for _, f := range forms {
		probe := line[:m.Start] + f + line[m.End:]
		for _, syn := range mdparse.Parse(probe).Synapses {
			if syn.Start == m.Start && syn.End == m.Start+len(f) && !syn.Embed && res.Resolve(syn.Target, syn.Markdown, from) == target {
				return f, true
			}
		}
	}
	return "", false
}

// relativeLink is the Markdown link destination of note to, seen from note
// from: relative, every segment percent-encoded.
func relativeLink(from, to string) string {
	var here []string
	if d := mdparse.Dir(from); d != "" {
		here = strings.Split(d, "/")
	}
	there := strings.Split(to, "/")
	common := 0
	for common < len(here) && common < len(there)-1 && here[common] == there[common] {
		common++
	}
	var parts []string
	for range len(here) - common {
		parts = append(parts, "..")
	}
	for _, seg := range there[common:] {
		parts = append(parts, strings.ReplaceAll(url.PathEscape(seg), ":", "%3A"))
	}
	return strings.Join(parts, "/")
}
