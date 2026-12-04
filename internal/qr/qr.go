// Package qr encodes bytes as a QR code (ISO/IEC 18004, model 2): byte
// mode, error correction level M (about 15 % may be damaged), the smallest
// version 1 to 40 that fits and the mask with the lowest penalty. It is
// just enough for the otpauth:// addresses of two-factor sign-in and has no
// dependencies.
package qr

import (
	"errors"
	"strconv"
	"strings"
)

// Code is an encoded QR code: Size×Size modules, true is dark.
type Code struct {
	Size     int
	Version  int
	modules  [][]bool
	function [][]bool // while encoding: modules that carry no data
}

// Dark reports whether the module in column x of row y is dark.
func (c *Code) Dark(x, y int) bool { return c.modules[y][x] }

// ErrTooLong is returned for data beyond what version 40 holds.
var ErrTooLong = errors.New("qr: data too long")

// Level M per version (index 0 unused): error correction codewords per
// block and the number of blocks.
var (
	eccPerBlock = [41]int{0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26,
		26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28}
	numBlocks = [41]int{0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16,
		17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49}
)

// levelM are the two bits of level M in the format information.
const levelM = 0b00

// Encode makes the QR code of data.
func Encode(data []byte) (*Code, error) {
	version := 0
	for v := 1; v <= 40; v++ {
		if 4+countBits(v)+8*len(data) <= 8*dataCodewords(v) {
			version = v
			break
		}
	}
	if version == 0 {
		return nil, ErrTooLong
	}
	c := newCode(version)
	c.drawFunctionPatterns()
	c.drawCodewords(addECC(version, dataBits(version, data)))
	best, bestScore := 0, -1
	for mask := range 8 {
		c.applyMask(mask)
		c.drawFormatBits(mask)
		if score := c.penalty(); bestScore < 0 || score < bestScore {
			best, bestScore = mask, score
		}
		c.applyMask(mask) // XOR again: undone
	}
	c.applyMask(best)
	c.drawFormatBits(best)
	c.function = nil
	return c, nil
}

// Path is SVG path data that draws the dark modules as unit squares, with
// a quiet zone of quiet modules on every side (a view box of
// Size+2*quiet).
func (c *Code) Path(quiet int) string {
	var b strings.Builder
	for y := range c.Size {
		for x := 0; x < c.Size; {
			if !c.modules[y][x] {
				x++
				continue
			}
			run := 1
			for x+run < c.Size && c.modules[y][x+run] {
				run++
			}
			b.WriteString("M" + strconv.Itoa(x+quiet) + " " + strconv.Itoa(y+quiet) +
				"h" + strconv.Itoa(run) + "v1h-" + strconv.Itoa(run) + "z")
			x += run
		}
	}
	return b.String()
}

// --- Data --------------------------------------------------------------------

func countBits(version int) int {
	if version <= 9 {
		return 8
	}
	return 16
}

// rawModules is the number of modules a version has for data and error
// correction (everything that is not a function pattern or format bits).
func rawModules(version int) int {
	n := (16*version+128)*version + 64
	if version >= 2 {
		align := version/7 + 2
		n -= (25*align-10)*align - 55
		if version >= 7 {
			n -= 36
		}
	}
	return n
}

func dataCodewords(version int) int {
	return rawModules(version)/8 - eccPerBlock[version]*numBlocks[version]
}

// dataBits builds the data codewords: byte mode, count, the data, a
// terminator and padding.
func dataBits(version int, data []byte) []byte {
	var bits bitBuffer
	bits.add(0b0100, 4)
	bits.add(uint32(len(data)), countBits(version))
	for _, b := range data {
		bits.add(uint32(b), 8)
	}
	capacity := 8 * dataCodewords(version)
	bits.add(0, min(4, capacity-bits.n))
	bits.add(0, (8-bits.n%8)%8)
	for pad := uint32(0xec); bits.n < capacity; pad ^= 0xec ^ 0x11 {
		bits.add(pad, 8)
	}
	return bits.bytes
}

type bitBuffer struct {
	bytes []byte
	n     int
}

func (b *bitBuffer) add(v uint32, count int) {
	for i := count - 1; i >= 0; i-- {
		if b.n%8 == 0 {
			b.bytes = append(b.bytes, 0)
		}
		if v>>i&1 == 1 {
			b.bytes[b.n/8] |= 0x80 >> (b.n % 8)
		}
		b.n++
	}
}

// addECC splits the data into blocks, appends each block's Reed-Solomon
// codewords and interleaves the blocks.
func addECC(version int, data []byte) []byte {
	blocks, ecc := numBlocks[version], eccPerBlock[version]
	raw := rawModules(version) / 8
	short := blocks - raw%blocks // blocks with one data codeword less
	shortLen := raw / blocks     // codewords of a short block
	div := rsDivisor(ecc)
	all := make([][]byte, blocks)
	k := 0
	for i := range blocks {
		n := shortLen - ecc
		if i >= short {
			n++
		}
		dat := data[k : k+n]
		k += n
		block := make([]byte, shortLen+1)
		copy(block, dat)
		copy(block[shortLen+1-ecc:], rsRemainder(dat, div))
		all[i] = block
	}
	out := make([]byte, 0, raw)
	for i := range shortLen + 1 {
		for j, block := range all {
			// Short blocks have a gap before their error correction.
			if i != shortLen-ecc || j >= short {
				out = append(out, block[i])
			}
		}
	}
	return out
}

// --- Reed-Solomon over GF(2^8) with the polynomial x^8+x^4+x^3+x^2+1 --------

func gfMul(x, y byte) byte {
	var z int
	for i := 7; i >= 0; i-- {
		z = z<<1 ^ (z>>7)*0x11d
		z ^= int(y>>i&1) * int(x)
	}
	return byte(z)
}

// rsDivisor is the generator polynomial of a degree, highest coefficient
// (always 1) left out.
func rsDivisor(degree int) []byte {
	out := make([]byte, degree)
	out[degree-1] = 1
	root := byte(1)
	for range degree {
		for j := range out {
			out[j] = gfMul(out[j], root)
			if j+1 < len(out) {
				out[j] ^= out[j+1]
			}
		}
		root = gfMul(root, 2)
	}
	return out
}

func rsRemainder(data, div []byte) []byte {
	out := make([]byte, len(div))
	for _, b := range data {
		factor := b ^ out[0]
		copy(out, out[1:])
		out[len(out)-1] = 0
		for i := range out {
			out[i] ^= gfMul(div[i], factor)
		}
	}
	return out
}

// --- Matrix ----------------------------------------------------------------

func newCode(version int) *Code {
	size := 4*version + 17
	c := &Code{Size: size, Version: version, modules: make([][]bool, size), function: make([][]bool, size)}
	for i := range size {
		c.modules[i] = make([]bool, size)
		c.function[i] = make([]bool, size)
	}
	return c
}

func (c *Code) set(x, y int, dark bool) {
	c.modules[y][x] = dark
	c.function[y][x] = true
}

func (c *Code) drawFunctionPatterns() {
	for i := range c.Size {
		c.set(6, i, i%2 == 0)
		c.set(i, 6, i%2 == 0)
	}
	c.drawFinder(3, 3)
	c.drawFinder(c.Size-4, 3)
	c.drawFinder(3, c.Size-4)
	pos := alignmentPositions(c.Version)
	last := len(pos) - 1
	for i := range pos {
		for j := range pos {
			if i == 0 && j == 0 || i == 0 && j == last || i == last && j == 0 {
				continue // the finder corners
			}
			c.drawAlignment(pos[i], pos[j])
		}
	}
	c.drawFormatBits(0) // reserves the area; drawn for real after masking
	c.drawVersion()
}

func (c *Code) drawFinder(cx, cy int) {
	for dy := -4; dy <= 4; dy++ {
		for dx := -4; dx <= 4; dx++ {
			x, y := cx+dx, cy+dy
			if x < 0 || x >= c.Size || y < 0 || y >= c.Size {
				continue
			}
			d := max(abs(dx), abs(dy))
			c.set(x, y, d != 2 && d != 4)
		}
	}
}

func (c *Code) drawAlignment(cx, cy int) {
	for dy := -2; dy <= 2; dy++ {
		for dx := -2; dx <= 2; dx++ {
			c.set(cx+dx, cy+dy, max(abs(dx), abs(dy)) != 1)
		}
	}
}

// alignmentPositions are the centers of the alignment patterns on each axis.
func alignmentPositions(version int) []int {
	if version == 1 {
		return nil
	}
	n := version/7 + 2
	step := 26
	if version != 32 {
		step = (version*4 + n*2 + 1) / (n*2 - 2) * 2
	}
	out := make([]int, n)
	out[0] = 6
	for i, p := n-1, 4*version+10; i >= 1; i, p = i-1, p-step {
		out[i] = p
	}
	return out
}

// formatBits are the 15 bits of level M and a mask: BCH(15,5), masked.
func formatBits(mask int) int {
	data := levelM<<3 | mask
	rem := data
	for range 10 {
		rem = rem<<1 ^ (rem>>9)*0x537
	}
	return (data<<10 | rem) ^ 0x5412
}

func (c *Code) drawFormatBits(mask int) {
	bits := formatBits(mask)
	bit := func(i int) bool { return bits>>i&1 == 1 }
	for i := 0; i <= 5; i++ {
		c.set(8, i, bit(i))
	}
	c.set(8, 7, bit(6))
	c.set(8, 8, bit(7))
	c.set(7, 8, bit(8))
	for i := 9; i < 15; i++ {
		c.set(14-i, 8, bit(i))
	}
	for i := range 8 {
		c.set(c.Size-1-i, 8, bit(i))
	}
	for i := 8; i < 15; i++ {
		c.set(8, c.Size-15+i, bit(i))
	}
	c.set(8, c.Size-8, true) // the dark module
}

// versionBits are the 18 bits of a version (7 and up): BCH(18,6).
func versionBits(version int) int {
	rem := version
	for range 12 {
		rem = rem<<1 ^ (rem>>11)*0x1f25
	}
	return version<<12 | rem
}

func (c *Code) drawVersion() {
	if c.Version < 7 {
		return
	}
	bits := versionBits(c.Version)
	for i := range 18 {
		dark := bits>>i&1 == 1
		a, b := c.Size-11+i%3, i/3
		c.set(a, b, dark)
		c.set(b, a, dark)
	}
}

// drawCodewords places the bits in the zigzag of two-module columns from
// the bottom right, skipping the vertical timing pattern. Remainder
// modules stay light.
func (c *Code) drawCodewords(data []byte) {
	i := 0
	for right := c.Size - 1; right >= 1; right -= 2 {
		if right == 6 {
			right = 5
		}
		upward := (right+1)&2 == 0
		for vert := range c.Size {
			y := vert
			if upward {
				y = c.Size - 1 - vert
			}
			for j := range 2 {
				x := right - j
				if c.function[y][x] || i >= len(data)*8 {
					continue
				}
				c.modules[y][x] = data[i/8]>>(7-i%8)&1 == 1
				i++
			}
		}
	}
}

func maskBit(mask, x, y int) bool {
	switch mask {
	case 0:
		return (x+y)%2 == 0
	case 1:
		return y%2 == 0
	case 2:
		return x%3 == 0
	case 3:
		return (x+y)%3 == 0
	case 4:
		return (x/3+y/2)%2 == 0
	case 5:
		return x*y%2+x*y%3 == 0
	case 6:
		return (x*y%2+x*y%3)%2 == 0
	default:
		return ((x+y)%2+x*y%3)%2 == 0
	}
}

// applyMask flips the data modules a mask selects (applying it twice
// undoes it).
func (c *Code) applyMask(mask int) {
	for y := range c.Size {
		for x := range c.Size {
			if !c.function[y][x] && maskBit(mask, x, y) {
				c.modules[y][x] = !c.modules[y][x]
			}
		}
	}
}

// penalty scores a masked code by the four rules of the standard; lower
// reads better.
func (c *Code) penalty() int {
	n := c.Size
	score := 0
	line := make([]bool, n)
	for pass := range 2 {
		for i := range n {
			for j := range n {
				if pass == 0 {
					line[j] = c.modules[i][j]
				} else {
					line[j] = c.modules[j][i]
				}
			}
			score += linePenalty(line)
		}
	}
	dark := 0
	for y := range n {
		for x := range n {
			if c.modules[y][x] {
				dark++
			}
			if x+1 < n && y+1 < n {
				v := c.modules[y][x]
				if c.modules[y][x+1] == v && c.modules[y+1][x] == v && c.modules[y+1][x+1] == v {
					score += 3
				}
			}
		}
	}
	total := n * n
	k := (abs(dark*20-total*10)+total-1)/total - 1
	return score + max(k, 0)*10
}

// finderLike are the patterns rule 3 looks for: 1:1:3:1:1 with four light
// modules on one side.
var finderLike = [2][11]bool{
	{true, false, true, true, true, false, true, false, false, false, false},
	{false, false, false, false, true, false, true, true, true, false, true},
}

func linePenalty(line []bool) int {
	score, run := 0, 1
	for i := 1; i <= len(line); i++ {
		if i < len(line) && line[i] == line[i-1] {
			run++
			continue
		}
		if run >= 5 {
			score += 3 + run - 5
		}
		run = 1
	}
	for i := 0; i+11 <= len(line); i++ {
		for _, p := range finderLike {
			match := true
			for k, v := range p {
				if line[i+k] != v {
					match = false
					break
				}
			}
			if match {
				score += 40
			}
		}
	}
	return score
}

func abs(v int) int {
	if v < 0 {
		return -v
	}
	return v
}
