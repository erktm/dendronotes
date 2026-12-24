package mail

import (
	"html"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

// The text of a broadcast is the short Markdown of the banners (bold,
// italic, struck, code, links, line breaks). Here it becomes spans the
// templates print and escape, never HTML of its own. The browser shows the
// same text in the preview (web/src/lib/bannerText.ts); both sides run the
// cases in web/src/lib/testdata/broadcast.json.

// Span is a piece of text with one look.
type Span struct {
	Text   string `json:"text"`
	Bold   bool   `json:"bold,omitempty"`
	Italic bool   `json:"italic,omitempty"`
	Strike bool   `json:"strike,omitempty"`
	Code   bool   `json:"code,omitempty"`
	URL    string `json:"url,omitempty"`
}

// Line is one line of a paragraph.
type Line []Span

// Paragraph is the text between blank lines.
type Paragraph []Line

// maxMarkupDepth limits how deep emphasis nests; deeper marks stay text.
const maxMarkupDepth = 8

var (
	blankLines = regexp.MustCompile(`\n[ \t]*\n[ \t\n]*`)
	bareURL    = regexp.MustCompile(`^https?://[^\s<>"]+`)
	angleURL   = regexp.MustCompile(`^<(https?://[^\s<>]+)>`)
	entity     = regexp.MustCompile(`^&(?:#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z][a-zA-Z0-9]{1,31});`)
	unsafeURL  = regexp.MustCompile(`(?i)^(?:vbscript|javascript|file|data):`)
	webURL     = regexp.MustCompile(`(?i)^https?://`)
)

// ParseMarkup reads a broadcast's text. Paths on this server ("/s/…") lead
// to base.
func ParseMarkup(src, base string) []Paragraph {
	src = strings.TrimSpace(strings.ReplaceAll(src, "\r\n", "\n"))
	if src == "" {
		return nil
	}
	var out []Paragraph
	for _, part := range blankLines.Split(src, -1) {
		p := &markup{base: base}
		p.parse(part, Span{}, 0)
		out = append(out, p.lines())
	}
	return out
}

type markup struct {
	base  string
	spans []Span
}

func (p *markup) add(text string, look Span) {
	if text == "" {
		return
	}
	look.Text = text
	if n := len(p.spans); n > 0 {
		last := p.spans[n-1]
		last.Text = text
		if last == look {
			p.spans[n-1].Text += text
			return
		}
	}
	p.spans = append(p.spans, look)
}

// lines cuts the spans at their line breaks.
func (p *markup) lines() Paragraph {
	out := Paragraph{nil}
	for _, s := range p.spans {
		for i, piece := range strings.Split(s.Text, "\n") {
			if i > 0 {
				out = append(out, nil)
			}
			if len(out[len(out)-1]) == 0 {
				piece = strings.TrimLeft(piece, " \t")
			}
			if piece != "" {
				s.Text = piece
				out[len(out)-1] = append(out[len(out)-1], s)
			}
		}
	}
	for i, l := range out {
		if n := len(l); n > 0 && !l[n-1].Code {
			out[i][n-1].Text = strings.TrimRight(l[n-1].Text, " \t")
		}
	}
	return out
}

func (p *markup) parse(s string, look Span, depth int) {
	from := 0
	flush := func(to int) { p.add(s[from:to], look) }
	for i := 0; i < len(s); {
		next := 0 // where the text goes on after a mark
		switch c := s[i]; {
		case c == '\\' && i+1 < len(s) && isPunct(s[i+1]):
			flush(i)
			p.add(s[i+1:i+2], look)
			next = i + 2
		case c == '`':
			run := runOf(s, i)
			if end := codeEnd(s, i+run, run); end >= 0 {
				flush(i)
				code := look
				code.Code = true
				p.add(codeText(s[i+run:end]), code)
				next = end + run
			} else {
				i += run
				continue
			}
		case c == '&':
			if m := entity.FindString(s[i:]); m != "" && html.UnescapeString(m) != m {
				flush(i)
				p.add(html.UnescapeString(m), look)
				next = i + len(m)
			}
		case c == '<' && look.URL == "":
			if m := angleURL.FindStringSubmatch(s[i:]); m != nil {
				flush(i)
				p.link(m[1], m[1], look)
				next = i + len(m[0])
			}
		case c == 'h' && look.URL == "" && !wordBefore(s, i):
			if u := trimURL(bareURL.FindString(s[i:])); webURL.MatchString(u) && len(u) > len("https://") {
				flush(i)
				p.link(u, u, look)
				next = i + len(u)
			}
		case c == '[' && look.URL == "" && depth < maxMarkupDepth:
			if text, target, end, ok := linkAt(s, i); ok && !unsafeURL.MatchString(target) {
				flush(i)
				in := look
				in.URL = p.address(target)
				p.parse(text, in, depth+1)
				next = end
			}
		case (c == '*' || c == '_' || c == '~') && depth < maxMarkupDepth:
			run := runOf(s, i)
			n := min(run, 2)
			if c == '~' && run != 2 {
				i += run
				continue
			}
			if end := markEnd(s, i, n, run); end >= 0 {
				flush(i)
				in := look
				switch {
				case c == '~':
					in.Strike = true
				case n == 2:
					in.Bold = true
				default:
					in.Italic = true
				}
				p.parse(s[i+n:end], in, depth+1)
				next = end + n
			} else {
				i += run
				continue
			}
		}
		if next == 0 {
			i++
			continue
		}
		i, from = next, next
	}
	flush(len(s))
}

func (p *markup) link(text, target string, look Span) {
	look.URL = target
	p.add(text, look)
}

// address is where a link leads: http(s) or a path of this server; any
// other target leaves the text without a link.
func (p *markup) address(target string) string {
	switch {
	case webURL.MatchString(target):
		return target
	case strings.HasPrefix(target, "/") && !strings.HasPrefix(target, "//"):
		return p.base + target
	}
	return ""
}

func isPunct(c byte) bool {
	return c > 0x20 && c < 0x7f && !(c >= '0' && c <= '9') && !(c >= 'a' && c <= 'z') && !(c >= 'A' && c <= 'Z')
}

// runOf counts how often the character at i repeats.
func runOf(s string, i int) int {
	n := 1
	for i+n < len(s) && s[i+n] == s[i] {
		n++
	}
	return n
}

func wordBefore(s string, i int) bool {
	r, _ := utf8.DecodeLastRuneInString(s[:i])
	return i > 0 && (unicode.IsLetter(r) || unicode.IsDigit(r))
}

func wordAt(s string, i int) bool {
	r, _ := utf8.DecodeRuneInString(s[i:])
	return i < len(s) && (unicode.IsLetter(r) || unicode.IsDigit(r))
}

func spaceAt(s string, i int) bool {
	return i < len(s) && (s[i] == ' ' || s[i] == '\t' || s[i] == '\n')
}

// codeEnd finds the run of exactly n backticks that ends a code span.
func codeEnd(s string, from, n int) int {
	for i := from; i < len(s); {
		if s[i] != '`' {
			i++
			continue
		}
		run := runOf(s, i)
		if run == n {
			return i
		}
		i += run
	}
	return -1
}

func codeText(s string) string {
	s = strings.ReplaceAll(s, "\n", " ")
	if len(s) > 2 && s[0] == ' ' && s[len(s)-1] == ' ' && strings.TrimSpace(s) != "" {
		s = s[1 : len(s)-1]
	}
	return s
}

// skip steps over what no mark ends in: escapes and code spans.
func skip(s string, i int) int {
	switch {
	case s[i] == '\\' && i+1 < len(s):
		return i + 2
	case s[i] == '`':
		run := runOf(s, i)
		if end := codeEnd(s, i+run, run); end >= 0 {
			return end + run
		}
		return i + run
	}
	return i
}

// markEnd finds where the emphasis opened at i with n characters (of a run
// as long as run) ends, or -1.
func markEnd(s string, i, n, run int) int {
	c := s[i]
	if i+run >= len(s) || spaceAt(s, i+run) || (c == '_' && wordBefore(s, i)) {
		return -1
	}
	for j := i + run; j < len(s); {
		if k := skip(s, j); k > j {
			j = k
			continue
		}
		if s[j] != c {
			j++
			continue
		}
		r := runOf(s, j)
		// A longer run closes the marks inside first, this one last.
		if (r == n || r >= 3) && !spaceAt(s, j-1) && !(c == '_' && wordAt(s, j+r)) {
			return j + r - n
		}
		j += r
	}
	return -1
}

// linkAt reads "[text](target)" at i and returns where it ends.
func linkAt(s string, i int) (text, target string, end int, ok bool) {
	depth, j := 0, i
	for ; j < len(s); j++ {
		if k := skip(s, j); k > j {
			j = k - 1
			continue
		}
		if s[j] == '[' {
			depth++
		} else if s[j] == ']' {
			if depth--; depth == 0 {
				break
			}
		}
	}
	if j+1 >= len(s) || s[j+1] != '(' {
		return "", "", 0, false
	}
	text = s[i+1 : j]
	open := 0
	for k := j + 2; k < len(s); k++ {
		switch s[k] {
		case ' ', '\t', '\n', '<':
			return "", "", 0, false
		case '(':
			open++
		case ')':
			if open == 0 {
				return text, s[j+2 : k], k + 1, true
			}
			open--
		}
	}
	return "", "", 0, false
}

// trimURL leaves out punctuation that ends the sentence, not the address.
func trimURL(u string) string {
	for u != "" {
		last := u[len(u)-1]
		if strings.IndexByte(".,;:!?'*_~", last) < 0 && !(last == ')' && strings.Count(u, ")") > strings.Count(u, "(")) {
			break
		}
		u = u[:len(u)-1]
	}
	return u
}

// Text is the paragraph for the plain part: addresses follow their text.
func (p Paragraph) Text() string {
	var b strings.Builder
	for i, line := range p {
		if i > 0 {
			b.WriteByte('\n')
		}
		label := ""
		for k, s := range line {
			b.WriteString(s.Text)
			if s.URL == "" {
				continue
			}
			label += s.Text
			if k+1 < len(line) && line[k+1].URL == s.URL {
				continue
			}
			if label != s.URL {
				b.WriteString(" (" + s.URL + ")")
			}
			label = ""
		}
	}
	return b.String()
}
