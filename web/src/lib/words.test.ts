import { expect, it } from 'vitest'
import { countWords } from './words'

it('counts words', () => {
  expect(countWords('Don’t panic: it’s a well-known 2nd try, Ünal.')).toBe(8)
  expect(countWords(' — ')).toBe(0)
})
