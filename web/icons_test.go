package web

import (
	"encoding/json"
	"fmt"
	"image/png"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"testing"
)

// The page and the manifest name icons that exist, in the size they say:
// bookmarks and home screens ask for PNGs, not every browser takes the SVG.
func TestSiteIcons(t *testing.T) {
	size := func(src string) string {
		t.Helper()
		f, err := os.Open(filepath.Join("public", src))
		if err != nil {
			t.Fatal(err)
		}
		defer f.Close()
		c, err := png.DecodeConfig(f)
		if err != nil {
			t.Fatalf("%s: %v", src, err)
		}
		return fmt.Sprintf("%dx%d", c.Width, c.Height)
	}

	page, err := os.ReadFile("index.html")
	if err != nil {
		t.Fatal(err)
	}
	var icons []string
	for _, m := range regexp.MustCompile(`<link rel="(?:apple-touch-)?icon" href="([^"]+)"`).FindAllSubmatch(page, -1) {
		icons = append(icons, string(m[1]))
		if _, err := os.Stat(filepath.Join("public", string(m[1]))); err != nil {
			t.Error(err)
		}
	}
	if want := []string{"/favicon.ico", "/favicon.svg", "/apple-touch-icon.png"}; !slices.Equal(icons, want) {
		t.Errorf("icons in index.html: %q, want %q", icons, want)
	}
	if got := size("/apple-touch-icon.png"); got != "180x180" {
		t.Errorf("apple-touch-icon.png is %s", got)
	}

	data, err := os.ReadFile("public/manifest.webmanifest")
	if err != nil {
		t.Fatal(err)
	}
	var manifest struct {
		Icons []struct{ Src, Sizes string }
	}
	if err := json.Unmarshal(data, &manifest); err != nil {
		t.Fatal(err)
	}
	if len(manifest.Icons) == 0 {
		t.Fatal("no icons in the manifest")
	}
	for _, i := range manifest.Icons {
		if i.Sizes == "any" {
			continue // the SVG
		}
		if got := size(i.Src); got != i.Sizes {
			t.Errorf("%s is %s, the manifest says %s", i.Src, got, i.Sizes)
		}
	}
}
