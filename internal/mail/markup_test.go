package mail

import (
	"encoding/json"
	"os"
	"reflect"
	"strings"
	"testing"
	"time"
)

// The browser runs the same cases (web/src/lib/bannerText.test.ts).
func TestParseMarkup(t *testing.T) {
	raw, err := os.ReadFile("../../web/src/lib/testdata/broadcast.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []struct {
		Name, Src string
		Want      []Paragraph
	}
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatal(err)
	}
	for _, c := range cases {
		if got := ParseMarkup(c.Src, ""); !reflect.DeepEqual(got, c.Want) {
			g, _ := json.Marshal(got)
			w, _ := json.Marshal(c.Want)
			t.Errorf("%s: %q\n got %s\nwant %s", c.Name, c.Src, g, w)
		}
	}
}

func TestMarkupText(t *testing.T) {
	src := "Read [the **docs**](https://example.org/d) or https://example.org/x\nand [home](/s/abc)"
	want := "Read the docs (https://example.org/d) or https://example.org/x\nand home (https://notes.example.org/s/abc)"
	if got := ParseMarkup(src, "https://notes.example.org")[0].Text(); got != want {
		t.Errorf("got %q", got)
	}
}

// Long runs of marks must not take long, whatever they look like.
func TestMarkupIsQuick(t *testing.T) {
	for _, s := range []string{"*", "*a ", "**a *b ", "[", "[a](", "`", "` ``", "_a_", "<", "https://", "***a", "~~a", "\\"} {
		start := time.Now()
		ParseMarkup(strings.Repeat(s, 5000/len(s)), "")
		if d := time.Since(start); d > 2*time.Second {
			t.Errorf("%q repeated took %s", s, d)
		}
	}
}

func TestRenderBroadcast(t *testing.T) {
	r, err := NewRenderer()
	if err != nil {
		t.Fatal(err)
	}
	m, err := r.Render(KindBroadcast, "ben@example.org", Data{Name: "Ben", Base: "https://x", URL: "https://x", Actor: "Anna",
		Title: "Update\r\nBcc: evil@example.org", Body: ParseMarkup("**Tonight** <script>alert(1)</script>\nat `22:00`\n\n[Docs](https://example.org/d?a=1&b=2)", "https://x")})
	if err != nil {
		t.Fatal(err)
	}
	if m.Subject != "Update Bcc: evil@example.org" {
		t.Errorf("subject %q", m.Subject)
	}
	for _, want := range []string{"<strong>Tonight</strong> &lt;script&gt;", "<br>at <code", `<a href="https://example.org/d?a=1&amp;b=2"`, "Anna, administrator"} {
		if !strings.Contains(m.HTML, want) {
			t.Errorf("HTML misses %q:\n%s", want, m.HTML)
		}
	}
	if want := "Hi Ben,\n\nTonight <script>alert(1)</script>\nat 22:00\n\nDocs (https://example.org/d?a=1&b=2)\n\nAnna, administrator\n\nOpen dendronotes: https://x"; !strings.HasPrefix(m.Text, want) {
		t.Errorf("text:\n%s", m.Text)
	}
}
