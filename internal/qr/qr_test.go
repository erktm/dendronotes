package qr

import (
	"bytes"
	"fmt"
	"slices"
	"strings"
	"testing"
)

// The data codewords of "HELLO WORLD" as version 1-M and their error
// correction codewords, the worked example of the standard's tutorials.
func TestReedSolomon(t *testing.T) {
	data := []byte{32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17}
	want := []byte{196, 35, 39, 119, 235, 215, 231, 226, 93, 23}
	if got := rsRemainder(data, rsDivisor(10)); !bytes.Equal(got, want) {
		t.Errorf("ecc %v, want %v", got, want)
	}
}

func TestFormatAndVersionBits(t *testing.T) {
	// Level M, masks 0 to 7.
	want := []string{"101010000010010", "101000100100101", "101111001111100", "101101101001011",
		"100010111111001", "100000011001110", "100111110010111", "100101010100000"}
	for mask, w := range want {
		if got := fmt.Sprintf("%015b", formatBits(mask)); got != w {
			t.Errorf("mask %d: %s, want %s", mask, got, w)
		}
	}
	for v, w := range map[int]int{7: 0x07c94, 8: 0x085bc, 21: 0x15683, 40: 0x28c69} {
		if got := versionBits(v); got != w {
			t.Errorf("version %d: %05x, want %05x", v, got, w)
		}
	}
}

func TestTables(t *testing.T) {
	// Codewords in all and data codewords at level M.
	total := []int{0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346, 404, 466, 532, 581, 655, 733, 815, 901, 991, 1085,
		1156, 1258, 1364, 1474, 1588, 1706, 1828, 1921, 2051, 2185, 2323, 2465, 2611, 2761, 2876, 3034, 3196, 3362, 3532, 3706}
	data := []int{0, 16, 28, 44, 64, 86, 108, 124, 154, 182, 216, 254, 290, 334, 365, 415, 453, 507, 563, 627, 669,
		714, 782, 860, 914, 1000, 1062, 1128, 1193, 1267, 1373, 1455, 1541, 1631, 1725, 1812, 1914, 1992, 2102, 2216, 2334}
	for v := 1; v <= 40; v++ {
		if got := rawModules(v) / 8; got != total[v] {
			t.Errorf("version %d: %d codewords, want %d", v, got, total[v])
		}
		if got := dataCodewords(v); got != data[v] {
			t.Errorf("version %d: %d data codewords, want %d", v, got, data[v])
		}
		// The modules left for data are exactly what the function patterns
		// leave free.
		c := newCode(v)
		c.drawFunctionPatterns()
		free := 0
		for y := range c.Size {
			for x := range c.Size {
				if !c.function[y][x] {
					free++
				}
			}
		}
		if free != rawModules(v) {
			t.Errorf("version %d: %d free modules, want %d", v, free, rawModules(v))
		}
	}
	for v, want := range map[int][]int{1: nil, 2: {6, 18}, 7: {6, 22, 38}, 14: {6, 26, 46, 66}, 32: {6, 34, 60, 86, 112, 138},
		36: {6, 24, 50, 76, 102, 128, 154}, 40: {6, 30, 58, 86, 114, 142, 170}} {
		if got := alignmentPositions(v); !slices.Equal(got, want) {
			t.Errorf("version %d: alignment %v, want %v", v, got, want)
		}
	}
}

func TestEncode(t *testing.T) {
	for _, c := range []struct {
		n, version int
	}{{0, 1}, {14, 1}, {15, 2}, {106, 6}, {107, 7}, {213, 10}, {2331, 40}} {
		code, err := Encode(bytes.Repeat([]byte("a"), c.n))
		if err != nil {
			t.Fatalf("%d bytes: %v", c.n, err)
		}
		if code.Version != c.version || code.Size != 4*c.version+17 {
			t.Errorf("%d bytes: version %d size %d, want version %d", c.n, code.Version, code.Size, c.version)
		}
		// Finder patterns in three corners, the dark module, the timing.
		for _, corner := range [][2]int{{0, 0}, {code.Size - 7, 0}, {0, code.Size - 7}} {
			x, y := corner[0], corner[1]
			if !code.Dark(x, y) || !code.Dark(x+6, y+6) || code.Dark(x+1, y+1) || !code.Dark(x+3, y+3) {
				t.Errorf("%d bytes: finder at %v", c.n, corner)
			}
		}
		if !code.Dark(8, code.Size-8) {
			t.Errorf("%d bytes: no dark module", c.n)
		}
		for i := 8; i < code.Size-8; i++ {
			if code.Dark(i, 6) != (i%2 == 0) || code.Dark(6, i) != (i%2 == 0) {
				t.Errorf("%d bytes: timing at %d", c.n, i)
				break
			}
		}
		// Both copies of the format bits agree and name level M.
		a, b := 0, 0
		for i := range 15 {
			var x, y int
			switch {
			case i <= 5:
				x, y = 8, i
			case i == 6:
				x, y = 8, 7
			case i == 7:
				x, y = 8, 8
			case i == 8:
				x, y = 7, 8
			default:
				x, y = 14-i, 8
			}
			if code.Dark(x, y) {
				a |= 1 << i
			}
			if i < 8 {
				x, y = code.Size-1-i, 8
			} else {
				x, y = 8, code.Size-15+i
			}
			if code.Dark(x, y) {
				b |= 1 << i
			}
		}
		if a != b || (a^0x5412)>>13 != levelM || formatBits((a^0x5412)>>10&7) != a {
			t.Errorf("%d bytes: format bits %015b / %015b", c.n, a, b)
		}
	}
	if _, err := Encode(make([]byte, 2332)); err != ErrTooLong {
		t.Errorf("too long: %v", err)
	}
}

// A fixed input keeps its code: the masks and the placement do not change
// unnoticed. (The code was checked with two independent QR readers.)
func TestGolden(t *testing.T) {
	code, err := Encode([]byte("otpauth://totp/dendronotes:anna?algorithm=SHA1&digits=6&issuer=dendronotes&period=30&secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"))
	if err != nil {
		t.Fatal(err)
	}
	var b strings.Builder
	for y := range code.Size {
		for x := range code.Size {
			if code.Dark(x, y) {
				b.WriteByte('#')
			} else {
				b.WriteByte('.')
			}
		}
		b.WriteByte('\n')
	}
	if got := b.String(); got != golden {
		t.Errorf("code changed:\n%s", got)
	}
}

func TestPath(t *testing.T) {
	code, _ := Encode([]byte("x"))
	p := code.Path(4)
	if !strings.HasPrefix(p, "M4 4h7v1h-7z") || strings.Contains(p, "M3 ") {
		t.Errorf("path %.40s", p)
	}
}

const golden = `#######....#.#.##.#....#......##.#.###..#.#######
#.....#..#....#.########.#.#.##.....#####.#.....#
#.###.#.#..#.#.######.###....#.....#...##.#.###.#
#.###.#.#.##.#.#.###.##.##.....#.#..##.#..#.###.#
#.###.#.##.#.#.#.#...######.#####...##....#.###.#
#.....#.#.##.##.#.##..#...##...#.######...#.....#
#######.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#######
........#.#..##.##....#...#######.##.#..#........
#.#####..###.###..#..######..###....#..#..#####..
.....#..#..#...###.#.#.###...#####.#.#.#.##......
.###..#...##.##...###...#.#.......#.#.#..###...##
.#..#.....#.#.#....#...#######..#.#....#.####...#
#..#.###..#.##..#....#.##.#....#...####.#.#...###
##.....#....##..#####.#..#.######..#.#...##....#.
###.#.##...###....#.###...###.####.#..###..#.####
#....#..#####..#.####.#..#.#.#....#.###........#.
.###..#.#.#...###.#..#.##...#..#####..###.##.#.#.
#..#...##.##....####.#.#.#.###..#.#..##..####..##
#...#####..#.##.#......#.#..#.####.#...##.#..#.##
#.##.#.###..###.#.##...#.##.##.....#.#...#.##....
.#...####.##..#.#.#.###.#.##.#.#...##..#####..#.#
...###.#.#....###.#...#####..##....###.#..##.##..
..#######.##...#..###.########.#.####.#.######.##
#####...###...##.#....#...#######..#..#.#...#...#
#...#.#.##.#######.####.#.#..###.#####..#.#.###.#
.####...######..####..#...##.#####..##..#...##.#.
..#######...#..##..##.#####..#...####.#.#########
#.#.#..#..##.....######.#...#.#.#....#.###.#...##
###.#.#.##.#.##....#..#.####...#..#.##.#..##.##..
.####......###..##...###..#.###.#...##...###.....
#.....#####.#####..#.##..#.#.##..#..#.#..####.###
####.#....#.###..#...#.#..#...##.#.##.....#.....#
#...#.#.####.#####...#..##.#.##.....##.#....#..#.
###.#....###...#.#.#.####.....##.#.##..#..##.#..#
##..#####....#.##...##.#.#.#.##.....##.#..####.##
.#.....###...#.#....#.##.##..##...#..##..#.##....
.#...####.##.###...####.......##.########.##.###.
.#......#.#...###..#.#.###..###.#....#.#.###..##.
.#...###.#..#.###.##..#..#......###.####..##...##
.###...###....##..##.#..#..##.###..#.#...#.###...
###...#..#...#.#.##.#.#####....#.############.###
........##.#..####.#.##...#...##...###.##...###..
#######....#..#...#####.#.#.##..###...#.#.#.#..##
#.....#.#.##.##...##.##...#.#####..#...##...#....
#.###.#.#.####.##.#...#####....#...####.#######.#
#.###.#.#.##.##########......##.....##.#..######.
#.###.#.#.###.#####.#..###....##...####..#.#...##
#.....#...#.##.##.###......#.#....#.###.#.##.#..#
#######.#....#..#..#...#.#..#..#####..#.##....###
`
