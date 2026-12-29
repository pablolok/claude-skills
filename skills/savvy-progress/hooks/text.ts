// Text in the panel's drawings: the font, its rough measure, the escaping, and money.

export const FONT = "-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',sans-serif"

// What XML 1.0 cannot hold even escaped, control characters and halves of a pair: one of them and no image loads.
const NOT_XML = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu

export const xml = (s: string): string =>
  s.replace(NOT_XML, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c)

// Rough advance of system UI text, in em; good enough to size the title's slot.
const charEm = (ch: string): number =>
  /[\s.,:;'|!il1()[\]]/.test(ch) ? 0.3 : /[A-ZА-ЯЁmwшщжюМШЩЖЮ@%]/.test(ch) ? 0.72 : 0.56

export const textWidth = (s: string, size: number): number => [...s].reduce((w, ch) => w + charEm(ch) * size, 0)

// Cuts `s` to fit `maxW` pixels, with an ellipsis when it had to cut; `widthOf` is the measure, charEm's by default.
export const fitText = (s: string, size: number, maxW: number, widthOf = (text: string): number => textWidth(text, size)): string => {
  if (widthOf(s) <= maxW) return s
  let out = ''
  for (const ch of s) {
    if (widthOf(out + ch + '…') > maxW) break
    out += ch
  }
  return out + '…'
}

export const fmtCost = (usd: number): string => `$${usd < 10 ? usd.toFixed(2) : usd.toFixed(1)}`
