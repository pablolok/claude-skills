// Text in the panel's drawings: the font, its rough measure, the escaping, money and shares; and the key of a title.

export const FONT = "-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',sans-serif"

// What XML 1.0 cannot hold even escaped, control characters and halves of a pair: one of them and no image loads.
const NOT_XML = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu

export const xml = (s: string): string =>
  s.replace(NOT_XML, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c)

/** What a title is matched by: a run's, a task's, a ruling's. */
export const norm = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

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

const CODE = /`+([^`]+)`+/g
const CITED = /\[\[([^[\]]+)\]\]/g
const LINK = /!?\[([^[\]]*)\]\([^()]*\)/g
const BOLD = /\*\*([^*]+)\*\*/g
// Not the stars of a path or of a sum.
const ITALIC = /(?<![\w/*])\*(?=[^\s*])([^*]*[^\s*])\*(?![\w/*])/g
const HELD = /\uE000(\d+)\uE001/g

/** A line of Markdown as it reads: no bold, no italics, no code marks, a link as its label. What is in a code span stays as written. */
export const plainText = (markdown: string): string => {
  const codes: string[] = []
  const held = markdown.replace(CODE, (_, code: string) => `\uE000${codes.push(code) - 1}\uE001`)
  return held.replace(CITED, '$1').replace(LINK, '$1').replace(ITALIC, '$1').replace(BOLD, '$1').replace(HELD, (_, i: string) => codes[Number(i)] ?? '').trim()
}

export const fmtCost = (usd: number): string => `$${usd < 10 ? usd.toFixed(2) : usd.toFixed(1)}`
/** Not when it is too small to be told from nothing, as what is left of a difference between two sums is. */
export const isCostShown = (usd: number): boolean => fmtCost(usd) !== fmtCost(0)

const LEAST_SHARE = 0.1
const WHOLE_FROM = 2
/** A percent of a plan: whole from 2% up, to a tenth under it. */
export const fmtShare = (percent: number): string =>
  percent < LEAST_SHARE ? `<${LEAST_SHARE}%` : `${percent < WHOLE_FROM ? Number(percent.toFixed(1)) : Math.round(percent)}%`
