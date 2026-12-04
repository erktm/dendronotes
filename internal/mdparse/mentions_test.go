package mdparse

import (
	"reflect"
	"regexp"
	"strings"
	"testing"
)

func TestFindMentions(t *testing.T) {
	cases := []struct {
		name  string
		src   string
		names []string
		want  []Mention
	}{
		{
			name:  "whole words without regard to case",
			src:   "The garden plan, Garden Plan's beds.\ngardenplan and garden planning",
			names: []string{"Garden plan"},
			want: []Mention{
				{Line: 0, Start: 4, End: 15, Text: "garden plan"},
				{Line: 0, Start: 17, End: 28, Text: "Garden Plan"},
			},
		},
		{
			name:  "letters beyond ASCII",
			src:   "Über die Straße: straße, STRASSE, Straßenbahn",
			names: []string{"Straße"},
			want: []Mention{
				{Line: 0, Start: 10, End: 17, Text: "Straße"},
				{Line: 0, Start: 19, End: 26, Text: "straße"},
			},
		},
		{
			name:  "code, synapses and links are not plain text",
			src:   "`Plan` [[Plan]] [[Other|Plan]] [Plan](https://x.org) ![Plan](p.png) [[#Plan]]\n```\nPlan\n```\nhttps://x.org/Plan <span title=\"Plan\">x</span> <!-- Plan --> #Plan [Plan][1]\n[1]: Plan\nPlan.",
			names: []string{"Plan"},
			want:  []Mention{{Line: 6, Start: 0, End: 4, Text: "Plan"}},
		},
		{
			name:  "the front matter is not plain text",
			src:   "---\naliases: [Plan]\n---\nThe plan",
			names: []string{"Plan"},
			want:  []Mention{{Line: 3, Start: 4, End: 8, Text: "plan"}},
		},
		{
			name:  "the longer name wins, mentions never overlap",
			src:   "Garden plan and garden",
			names: []string{"Garden", "Garden plan"},
			want: []Mention{
				{Line: 0, Start: 0, End: 11, Text: "Garden plan"},
				{Line: 0, Start: 16, End: 22, Text: "garden"},
			},
		},
		{
			name:  "names that end in punctuation",
			src:   "C++ and C++11 and c++, also C",
			names: []string{"C++"},
			want: []Mention{
				{Line: 0, Start: 0, End: 3, Text: "C++"},
				{Line: 0, Start: 8, End: 11, Text: "C++"},
				{Line: 0, Start: 18, End: 21, Text: "c++"},
			},
		},
		{
			name:  "emphasis and headings are plain text",
			src:   "# Plan\n**plan**, _Plan_",
			names: []string{"Plan"},
			want: []Mention{
				{Line: 0, Start: 2, End: 6, Text: "Plan"},
				{Line: 1, Start: 2, End: 6, Text: "plan"},
				{Line: 1, Start: 11, End: 15, Text: "Plan"},
			},
		},
		{
			name:  "names without letters or digits find nothing",
			src:   "?? and --",
			names: []string{"??", " ", ""},
		},
		{
			name:  "Windows line breaks",
			src:   "one\r\ntwo Plan\r\n",
			names: []string{"plan"},
			want:  []Mention{{Line: 1, Start: 4, End: 8, Text: "Plan"}},
		},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got := FindMentions(c.src, c.names)
			if !reflect.DeepEqual(got, c.want) {
				t.Errorf("got  %+v\nwant %+v", got, c.want)
			}
		})
	}
}

func TestAliases(t *testing.T) {
	cases := map[string][]string{
		"---\naliases: [Plan, \"Garden beds\"]\n---\n":      {"Plan", "Garden beds"},
		"---\naliases:\n  - Plan\n  - 'Beds, north'\n---\n": {"Plan", "Beds, north"},
		"---\nalias: The garden plan\n---\n":                {"The garden plan"},
		"---\ntitle: x\n---\naliases: [no]":                 nil,
		"aliases: [no]":                                     nil,
	}
	for src, want := range cases {
		if got := Aliases(src); !reflect.DeepEqual(got, want) {
			t.Errorf("Aliases(%q) = %q, want %q", src, got, want)
		}
	}
}

// Everything the shared catalog reads as a synapse, an attachment or a
// link is not plain text: a mention never lies inside one, so the frontend
// and the server agree on what is already linked.
func TestMentionsSkipSharedSynapses(t *testing.T) {
	words := regexp.MustCompile(`[\p{L}\p{N}]+`)
	for _, c := range loadShared(t).Parse {
		t.Run(c.Name, func(t *testing.T) {
			doc := Parse(c.Src)
			for _, ref := range append(doc.Synapses, doc.Files...) {
				inner := c.Src[ref.Start:ref.End]
				names := words.FindAllString(inner, -1)
				for _, m := range FindMentions(c.Src, names) {
					lineStart := 0
					if m.Line > 0 {
						lineStart = nthIndex(c.Src, "\n", m.Line) + 1
					}
					if s, e := lineStart+m.Start, lineStart+m.End; s < ref.End && e > ref.Start {
						t.Errorf("mention %q at %d overlaps %q", m.Text, s, inner)
					}
				}
			}
		})
	}
}

// nthIndex returns the index of the nth occurrence of sep in s (n ≥ 1).
func nthIndex(s, sep string, n int) int {
	at := -1
	for range n {
		i := strings.Index(s[at+1:], sep)
		if i < 0 {
			return -1
		}
		at += i + 1
	}
	return at
}
