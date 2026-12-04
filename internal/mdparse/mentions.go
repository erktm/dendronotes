package mdparse

import (
	"regexp"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/text/unicode/norm"
)

// Mention is a place where a note's name (or one of its aliases) appears
// as plain text in another note: a candidate for a new synapse.
type Mention struct {
	Line  int    // 0-based line
	Start int    // byte offsets within the line
	End   int    //
	Text  string // the text as written
}

// Aliases returns the other names a note gives itself in its front matter
// (`aliases:` or `alias:`, as a list or a single value).
func Aliases(src string) []string {
	fm, _ := FrontMatter(src)
	var out []string
	for _, a := range frontMatterNames(fm, "aliases", "alias") {
		if a = strings.TrimSpace(a); a != "" {
			out = append(out, a)
		}
	}
	return out
}

// frontMatterNames reads a value of simple YAML front matter like
// frontMatterList, but as YAML does for names: a value without brackets is
// a single name, even with spaces or commas in it.
func frontMatterNames(fm string, keys ...string) []string {
	for _, line := range strings.Split(fm, "\n") {
		key, value, ok := strings.Cut(strings.TrimRight(line, "\r"), ":")
		if !ok || strings.HasPrefix(key, " ") || !slices.Contains(keys, strings.ToLower(strings.TrimSpace(key))) {
			continue
		}
		if v := strings.TrimSpace(value); v != "" && !strings.HasPrefix(v, "[") {
			return []string{unquote(v)}
		}
		return frontMatterList(fm, keys...)
	}
	return nil
}

var (
	// bareURL is a web address written as plain text.
	bareURL = regexp.MustCompile(`(?i)(?:\b[a-z][a-z0-9+.-]*://|\bwww\.|\bmailto:)[^\s<>]*`)
	// htmlTag is an HTML tag or an autolink such as <https://…>.
	htmlTag = regexp.MustCompile(`<[/!?]?[A-Za-z][^<>\n]*>`)
	// htmlComment may span lines.
	htmlComment = regexp.MustCompile(`(?s)<!--.*?-->`)
	// refLink is a reference link [text][label]; refDef defines a label.
	refLink = regexp.MustCompile(`!?\[[^\]\n]*\]\[[^\]\n]*\]`)
	refDef  = regexp.MustCompile(`(?m)^ {0,3}\[[^\]\n]+\]:.*$`)
)

// FindMentions returns where names appear in src as plain text: whole
// words, without regard to case. Text that is not plain is skipped: the
// front matter, code, synapses and every other link (wiki links and
// Markdown links of any kind, web addresses, HTML) and #tags. A longer name
// wins where several match at the same place; mentions never overlap.
//
// Synapses and links are found with the same expressions Parse uses, so a
// mention is never part of something the frontend or the server reads as
// a synapse.
func FindMentions(src string, names []string) []Mention {
	type name struct {
		s     string
		first rune
		word  [2]bool // starts, ends with a word character
	}
	var list []name
	seen := map[string]bool{}
	for _, n := range names {
		n = norm.NFC.String(strings.TrimSpace(n))
		if !hasWord(n) || strings.Contains(n, "\n") || seen[Fold(n)] {
			continue
		}
		seen[Fold(n)] = true
		first, _ := utf8.DecodeRuneInString(n)
		last, _ := utf8.DecodeLastRuneInString(n)
		list = append(list, name{s: n, first: first, word: [2]bool{isWord(first), isWord(last)}})
	}
	if len(list) == 0 {
		return nil
	}
	slices.SortStableFunc(list, func(a, b name) int {
		return utf8.RuneCountInString(b.s) - utf8.RuneCountInString(a.s)
	})

	blocked := blockedBytes(src)
	var out []Mention
	line, lineStart := 0, 0
	for i := 0; i < len(src); {
		r, size := utf8.DecodeRuneInString(src[i:])
		if r == '\n' {
			line, lineStart = line+1, i+1
			i++
			continue
		}
		if blocked[i] {
			i += size
			continue
		}
		matched := false
		for _, n := range list {
			if !foldEq(n.first, r) {
				continue
			}
			end, ok := matchFold(src, i, n.s)
			if !ok || slices.Contains(blocked[i:end], true) {
				continue
			}
			if n.word[0] {
				if before, _ := utf8.DecodeLastRuneInString(src[:i]); i > 0 && isWord(before) {
					continue
				}
			}
			if n.word[1] {
				if after, _ := utf8.DecodeRuneInString(src[end:]); end < len(src) && isWord(after) {
					continue
				}
			}
			out = append(out, Mention{Line: line, Start: i - lineStart, End: end - lineStart, Text: src[i:end]})
			i, matched = end, true
			break
		}
		if !matched {
			i += size
		}
	}
	return out
}

// blockedBytes marks every byte of src that is not plain text.
func blockedBytes(src string) []bool {
	blocked := make([]bool, len(src))
	block := func(from, to int) {
		for j := from; j < to; j++ {
			blocked[j] = true
		}
	}
	_, bodyStart := FrontMatter(src)
	block(0, bodyStart)
	masked := MaskCode(src)
	for j := range len(src) {
		if masked[j] != src[j] {
			blocked[j] = true // code
		}
	}
	for _, re := range []*regexp.Regexp{wikiLink, mdLink, refLink, refDef, bareURL, htmlTag, htmlComment} {
		for _, m := range re.FindAllStringIndex(masked, -1) {
			block(m[0], m[1])
		}
	}
	for _, m := range inlineTag.FindAllStringSubmatchIndex(masked, -1) {
		block(m[2]-1, m[3]) // the tag with its "#"
	}
	return blocked
}

// matchFold reports whether name appears in s at i, without regard to
// case, and where it ends.
func matchFold(s string, i int, name string) (int, bool) {
	for _, want := range name {
		if i >= len(s) {
			return 0, false
		}
		got, size := utf8.DecodeRuneInString(s[i:])
		if !foldEq(want, got) {
			return 0, false
		}
		i += size
	}
	return i, true
}

// foldEq compares two runes under Unicode simple case folding, like
// strings.EqualFold.
func foldEq(a, b rune) bool {
	if a == b {
		return true
	}
	for f := unicode.SimpleFold(a); f != a; f = unicode.SimpleFold(f) {
		if f == b {
			return true
		}
	}
	return false
}

// isWord reports whether r belongs to a word, the way the full-text index
// splits words (letters, digits and their marks).
func isWord(r rune) bool {
	return unicode.IsLetter(r) || unicode.IsNumber(r) || unicode.IsMark(r)
}

func hasWord(s string) bool { return strings.IndexFunc(s, isWord) >= 0 }
