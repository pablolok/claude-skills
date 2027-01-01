// The tester of a task: what it is asked, how its answer is read, and what the answer makes of the report it holds. Pure: the
// waiting is in `tester-run.ts`, the engine's part in the hooks.
import type { AgentRun, KnownMiss, OpenWork, QuotedLine, SetAside, SlightDefect, TesterAnswer, TesterResult, TestFinding, TesterRun, TriedAt, Trial, TrialOutcome } from '../types'
import { changesOf } from './changes'
import type { Changes } from './changes'
import { BOARD_COLOR, MINUTE_MS } from './sketch'

export const TESTER_TYPE = 'savvy-flow:savvy-tester'
/** A launch of a tester that the panel itself makes; one made by a model is a launch as any other. */
export const isOwnLaunch = (plugin: string, subagentType: string): boolean => plugin === 'savvy-progress' && subagentType === TESTER_TYPE
/** Testers whose verdict counted, for one attempt at a task: after them the report goes through whatever they said. */
export const TRIAL_ROUNDS = 3
export const TESTER_MAX_MS = 15 * MINUTE_MS

/** `off`: a task's `tester` is as if it were not there. `always` is for the orchestrator, who names a tester for more tasks. */
export const TESTER_MODES = ['auto', 'off', 'always'] as const
export type TesterMode = (typeof TESTER_MODES)[number]
const MODE_ALIASES: Readonly<Record<string, TesterMode>> = { spento: 'off', sempre: 'always' }
export const testerModeOf = (value: unknown): TesterMode | undefined => {
  const name = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return TESTER_MODES.find(mode => mode === name) ?? (Object.hasOwn(MODE_ALIASES, name) ? MODE_ALIASES[name] : undefined)
}

// ---------------------------------------------------------------------------
// The key: which pieces of the work are known ones, mixed in to try the tester.

export type KnownPiece = 'fault' | 'good'
export type Key = ReadonlyMap<string, KnownPiece>
const NO_KEY: Key = new Map()

/** Beside the test brief, under its name. */
export const keyPathOf = (brief: string): string => `${brief.replace(/\.[^./\\]+$/, '')}.key`

const nameOf = (piece: string): string => piece.toLowerCase().replace(/[*`"']/g, '').replace(/\s+/g, ' ').trim()

const plainOf = (text: string): string => text.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim()

const KEY_LINE = /^\s*([^#\s].*?)\s+(fault|good)\s*(?:#.*)?$/i

export const keyFrom = (text: string): Key => new Map(text.split(/\r?\n/).flatMap((line): [string, KnownPiece][] => {
  const [, piece = '', known = ''] = KEY_LINE.exec(line) ?? []
  return piece ? [[nameOf(piece), known.toLowerCase() === 'fault' ? 'fault' : 'good']] : []
}))

/** How many lines of a key name a piece in a way that is not understood. */
export const lostKeyLines = (text: string): number => text.split(/\r?\n/).filter(line => /^\s*[^#\s]/.test(line) && !KEY_LINE.test(line)).length

/** The same words for the same brief: a spawn made again with them, by a copy of the module that took over, is the first one. */
export const promptOf = (brief: string, hasKey: boolean): string => [
  `Read the test brief at ${brief} and follow it: it holds all there is to know.`,
  'Answer with the verdict first, on a line of its own: VERDICT: PASS or VERDICT: FAIL.',
  ...(hasKey ? ['Then every piece the brief names, each on a line of its own: its name, then PASS or FAIL.'] : []),
].join(' ')

// ---------------------------------------------------------------------------
// The answer.

type Verdict = 'PASS' | 'FAIL'

// What follows the verdict on its line is a remark, not the other half of `PASS or FAIL`.
const VERDICT = /^[\s*_`#>~|-]*verdict[\s*_`]*:[\s*_`]*(pass|fail)(?:ed)?(?:[\s*_`.|~]*$|[\s*_`]*[,;:.(–—-])/i
const verdictAt = (lines: readonly string[]): number => lines.findIndex(line => VERDICT.test(line))
const asVerdict = (word: string | undefined): Verdict => (word?.toLowerCase().startsWith('pass') ? 'PASS' : 'FAIL')

// The verdict is the last word of the line, or the last before a remark set off from it: a name may hold the same word, or end with it.
const PIECE = /^[\s>|•*+-]*(?:\d+[.)]\s+)?(.*?\S)[\s:=|*_–—-]+(PASS|FAIL)(?:ED)?(?![\s:=|*_–—-]+(?:PASS|FAIL)(?:ED)?[\s*_`.|~]*$)(?=[\s*_`~]*(?:$|[|.,;:(–—-]))/
const LOOSE_PIECE = /^[\s>|•*+-]*(?:\d+[.)]\s+)?(.*\S)[\s:=|*_–—-]+(PASS|FAIL)(?:ED)?\b/
const TABLE_RULE = /^[\s|:+-]*$/

// Both patterns above need it, and they are slow where they end in nothing.
const HOLDS_VERDICT = /(?:PASS|FAIL)(?:ED)?(?![A-Za-z0-9])/

/** `written`: the name as the answer has it; `rest`: what follows the verdict on the line. */
type Piece = { name: string; written: string; verdict: Verdict; rest: string }
/** `isLoose`: also with a remark that nothing sets off, which prose has too. */
const pieceOf = (line: string, isLoose: boolean): Piece | undefined => {
  if (!HOLDS_VERDICT.test(line)) return undefined
  const [upTo = '', name, verdict] = PIECE.exec(line) ?? (isLoose ? LOOSE_PIECE.exec(line) : undefined) ?? []
  return name === undefined ? undefined : { name: nameOf(name), written: plainOf(name), verdict: asVerdict(verdict), rest: line.slice(upTo.length) }
}

// Each defect is a line of its own: its grade, then the rest, on lines set in under it where it takes more than one. A hyphen
// within a word, as in `Low-poly tree`, follows no grade.
const GRADE = /^(?:(?:\d+[.)]|[-*+])\s+)?(?:\*\*|__)?\[?(high|medium|low)\]?(?:\*\*|__)?\s*([:,.–—]|-(?![\p{L}\p{N}]))\s*(?:\*\*|__)?\s*(\S.*)/iu
const SECTION = /^(?:#+\s*)?(?:\*\*|__)?(?:defects|defect list)\b[:*_\s]*$/i
const DOUBTS = /^(?:#+\s*)?(?:\*\*|__)?doubts\b(?:[:*_\s]|$)/i

const ONE_SECTION = /^(?:#+\s*)?(?:\*\*|__)?defect(?:\*\*|__|:)*$/i
const DEFECTS_TITLE = /^(?:#+\s*)?(?:\*\*|__)?defects?\b/i

/** The pieces the answer lists under its verdict, in one group or more, down to the defects told after them. */
const piecesIn = (lines: readonly string[]): ReadonlyMap<string, Verdict> => {
  const pieces = new Map<string, Verdict>()
  // Out of the list, a line of prose that holds the word of a verdict names no piece.
  let isInList = true
  for (const raw of lines) {
    const line = raw.trim()
    if (TABLE_RULE.test(line) || VERDICT.test(line)) continue
    if (pieces.size && (GRADE.test(line) || DOUBTS.test(line))) break
    const piece = pieceOf(line, isInList)
    if (!piece && pieces.size && DEFECTS_TITLE.test(line)) break
    isInList = !!piece || !pieces.size
    if (piece && !pieces.has(piece.name)) pieces.set(piece.name, piece.verdict)
  }
  return pieces
}

const NOTHING = /^(?:none|nothing|no defects?|n\/a|0)(?:\s+(?:found|seen|to report))?[\s._]*$/i

/** The same through the marks around it, and as a count. */
const isNothing = (text: string): boolean => {
  const bare = text.replace(/[*_`]/g, '').replace(/^[^\p{L}\p{N}]+/u, '').replace(/^0 (?=defects?\b)/i, 'no ').trim()
  return !bare || NOTHING.test(bare)
}

type Grade = QuotedLine['grade']
const GRADES: readonly Grade[] = ['high', 'medium', 'low']
const HOLDS_GRADE = /high|medium|low/i
const GRADE_ALONE = /^[^\p{L}\p{N}]*(high|medium|low)[^\p{L}\p{N}]*$/iu
// What sets a remark off from the verdict before it, and the brackets it may stand in.
const REMARK_LEAD = /^[\s:=*_`~.,;–—-]+/
const IN_BRACKETS = /^\((.*)\)[\s.]*$/

/** `isRemark`: it follows the verdict with no bar between. In a cell of its own a comma after the word is prose: `low, hunched`. */
const gradedCell = (cell: string, isRemark: boolean): { grade?: string; text: string } => {
  const alone = GRADE_ALONE.exec(cell)?.[1]
  if (alone) return { grade: alone.toLowerCase(), text: '' }
  const plain = cell.replace(REMARK_LEAD, '').trim()
  const text = IN_BRACKETS.exec(plain)?.[1]?.trim() ?? plain
  const [, grade, separator = '', detail = ''] = GRADE.exec(text) ?? []
  if (!grade || (!isRemark && /[,.]/.test(separator))) return { text }
  return isNothing(detail) ? { text: '' } : { grade: grade.toLowerCase(), text: detail }
}

/** `piece` as `nameOf` has it. */
type GradedRow = { piece: string; grade: Grade; text: string }

/** The grade that a piece has on its own row, the worst where there are more. */
const gradedRowOf = (line: string): GradedRow | undefined => {
  const piece = HOLDS_GRADE.test(line) && !VERDICT.test(line) ? pieceOf(line, true) : undefined
  if (!piece) return undefined
  const cells = piece.rest.split('|').map((cell, at) => gradedCell(cell, at === 0))
  const grade = GRADES.find(name => cells.some(cell => cell.grade === name))
  const told = cells.flatMap(({ text }) => plainOf(text) || []).join(' | ')
  return grade && { piece: piece.name, grade, text: told ? `${piece.written}: ${told}` : piece.written }
}

// Where a grade stands as one: in brackets, last after a separator, or after its label. A hyphen within a word is no separator.
const STANDING = [
  /[([][\s*_`]*(high|medium|low)[\s*_`]*[)\]]/gi,
  /(?:[:;,.=–—]|\s-)[\s*_`([]*(high|medium|low)[\s*_`.)\]]*$/gi,
  /\b(?:severity|grade|priority)\b[^\p{L}\p{N}]*(high|medium|low)(?![\p{L}\p{N}])/giu,
]

/** The worst grade that stands as one on a line, whatever it is about. */
const gradeOn = (line: string): Grade | undefined => {
  if (!HOLDS_GRADE.test(line)) return undefined
  const cells = line.split('|')
  const [first = '', ...others] = cells.filter(cell => cell.trim())
  // A row of a count, or the head of its table.
  if (others.length && GRADE_ALONE.test(first) && others.every(cell => /^\s*\d+\s*$/.test(cell) || isNothing(cell) || GRADE_ALONE.test(cell))) return undefined
  const found = cells.flatMap(cell => [gradedCell(cell, cells.length === 1).grade,
    ...STANDING.flatMap(pattern => [...cell.matchAll(pattern)].map(([, grade]) => grade?.toLowerCase()))])
  return GRADES.find(grade => found.includes(grade))
}

type Defect = { grade: string; piece?: string; text: string }
type Defects = { defects: Defect[]; rows: GradedRow[]; quoted: QuotedLine[]; isWhole: boolean; isCountable: boolean; hasFailedPiece: boolean }

/** The graded defects under a verdict, down to the doubts; `rows` are the pieces with a slight grade on their own line, `quoted` the
 * lines with a grade that are neither, or with a high one. `isWhole`: every line among the defects was read, so that none is a defect
 * with no grade; `isCountable`: and in the plain form whose defects the panel counts. `hasFailedPiece`: a piece listed before them failed. */
const defectsIn = (body: readonly string[]): Defects => {
  const defects: Defect[] = []
  const rows: GradedRow[] = []
  const quoted: QuotedLine[] = []
  const quote = (grade: Grade | undefined, text: string): void => { if (grade) quoted.push({ grade, text }) }
  /** A grade alone on the last line: what is under it has that grade. */
  let heading: string | undefined
  let isWhole = true
  let isPlain = true
  let hasFailedPiece = false
  for (const raw of body) {
    const line = raw.trim()
    if (DOUBTS.test(line)) break
    if (!line || SECTION.test(line)) continue
    if (ONE_SECTION.test(line)) { isPlain = false; continue }
    const [, grade, separator, detail = ''] = GRADE.exec(line) ?? []
    const last = defects.at(-1)
    const isUnderLast = last !== undefined && /^\s{2,}\S/.test(raw)
    const row = grade ? undefined : gradedRowOf(line)
    const alone = GRADE_ALONE.exec(line)?.[1]
    if (grade) {
      if (grade.toLowerCase() === 'high' && !isNothing(detail)) quote('high', line)
    } else if (row) {
      if (row.grade === 'high') quote('high', line)
      else rows.push(row)
    } else if (!alone) {
      const own = gradeOn(line)
      if (heading && !line.startsWith('#')) quote(isNothing(line) ? undefined : GRADES.find(name => name === own || name === heading?.toLowerCase()), `${heading}: ${line}`)
      else if (!isUnderLast || own === 'high') quote(own, line)
    }
    if (!TABLE_RULE.test(line)) heading = alone
    if (grade) {
      const piece = separator === ',' && detail.includes(':') ? nameOf(detail.slice(0, detail.indexOf(':'))) : undefined
      defects.push({ grade: grade.toLowerCase(), text: detail, ...(piece === undefined ? {} : { piece }) })
    } else if (isUnderLast) {
      const [marker = ''] = /^(?:\d+[.)]|[-*+])\s+/.exec(line) ?? []
      if (marker) isPlain = false
      // A row is told on its own, but a `none` with something under it is no none.
      if (!row || NOTHING.test(last.text)) last.text += ` ${line.slice(marker.length)}`
    } else if (last) isWhole = false
    else {
      const piece = pieceOf(line, true)
      if (!piece) isWhole = false
      else if (piece.verdict === 'FAIL') hasFailedPiece = true
    }
  }
  return { defects, rows, quoted, isWhole, isCountable: isWhole && isPlain, hasFailedPiece }
}

const isHigh = ({ grade }: QuotedLine): boolean => grade === 'high'
const isSlight = (grade: string): grade is SlightDefect['grade'] => grade === 'medium' || grade === 'low'
const isAbout = (text: string, piece: string): boolean => {
  const named = nameOf(text)
  return named.startsWith(piece) && !/^[\p{L}\p{N}]/u.test(named.slice(piece.length))
}

/** The medium and low ones, without those on the known pieces. */
const slightIn = (defects: readonly Defect[], key: Key): SlightDefect[] => defects.flatMap(({ grade, text }) => {
  const plain = plainOf(text)
  return !isSlight(grade) || NOTHING.test(plain) || [...key.keys()].some(piece => isAbout(plain, piece)) ? [] : [{ grade, text: plain }]
})

/** The piece a text begins with: the longest name that fits, for `Search filter` is not about `Search`. */
const pieceNamedIn = (text: string, names: readonly string[]): string | undefined =>
  names.reduce<string | undefined>((longest, name) => (name.length > (longest?.length ?? 0) && isAbout(text, name) ? name : longest), undefined)

/** The rows without those that a line of the list tells too. */
const untold = (rows: readonly GradedRow[], listed: readonly TestFinding[], names: readonly string[]): GradedRow[] => {
  const told = new Set(listed.map(({ grade, text }) => `${grade} ${pieceNamedIn(text, names) ?? ''}`))
  return rows.filter(({ piece, grade }) => !told.has(`${grade} ${piece}`))
}

const slightOnRows = (...from: Parameters<typeof untold>): SlightDefect[] => untold(...from).flatMap(({ grade, text }) => (isSlight(grade) ? [{ grade, text }] : []))

const wordsOf = (text: string): string => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `

/** The lines that name a known piece and no new one are about what the tester was tried with. */
const withoutKnown = (quoted: readonly QuotedLine[], key: Key, fresh: readonly string[]): QuotedLine[] => quoted.flatMap(({ grade, text }) => {
  const words = wordsOf(text)
  const isNamed = (piece: string): boolean => words.includes(wordsOf(piece))
  return [...key.keys()].some(isNamed) && !fresh.some(isNamed) ? [] : [{ grade, text: plainOf(text) }]
})

const downToDoubts = (lines: readonly string[]): readonly string[] => {
  const at = lines.findIndex(line => DOUBTS.test(line.trim()))
  return at < 0 ? lines : lines.slice(0, at)
}

const EXPECTED: Readonly<Record<KnownPiece, Verdict>> = { fault: 'FAIL', good: 'PASS' }

/** What an answer says once it is held against the key. */
export type Judgement =
  | { kind: 'passed'; slight?: SlightDefect[]; quoted?: QuotedLine[] }
  | { kind: 'failed'; defects: string; known: string[] }
  | ({ kind: 'untrusted' } & SetAside)
  | { kind: 'noVerdict'; why: 'stopped' | 'failed' | 'noLine' | 'noPieces' | KeyFault; said?: string }

const withSaid = (text: string): { said?: string } => (text.trim() ? { said: text.trim() } : {})

// The word alone: a remark after it may say what the list does not.
const BARE_VERDICT = /(?:pass|fail)(?:ed)?[\s*_`.|~]*$/i

type Reading = Pick<Defects, 'defects' | 'isWhole' | 'hasFailedPiece'> & { pieces: ReadonlyMap<string, Verdict>
  listed: SlightDefect[]; onRows: SlightDefect[]; slight: SlightDefect[]; toRead: QuotedLine[]; names: string[] }

/** What an answer with its verdict on line `at` tells beside the known pieces. `slight` are the medium and low defects, `listed` in
 * the list and `onRows` on a piece's row alone; `toRead` the other lines with a grade; `names` every piece. */
const readingOf = (lines: readonly string[], at: number, key: Key): Reading => {
  const body = lines.slice(at + 1)
  const { defects, rows, quoted, isWhole, hasFailedPiece } = defectsIn(body)
  const listed = slightIn(defects, key)
  const pieces = piecesIn(body)
  const fresh = [...pieces.keys(), ...rows.map(({ piece }) => piece)].filter(name => !key.has(name))
  const names = [...key.keys(), ...fresh]
  const onRows = slightOnRows(rows.filter(({ piece }) => !key.has(piece)), listed, names)
  const above = downToDoubts(lines.slice(0, at + 1)).flatMap((told): QuotedLine[] => {
    const grade = gradeOn(told)
    return grade ? [{ grade, text: told }] : []
  })
  const slight = [...listed.filter(({ text: found }) => !isNothing(found)), ...onRows]
  return { defects, isWhole, hasFailedPiece, pieces, listed, onRows, slight, toRead: withoutKnown([...above, ...quoted], key, fresh), names }
}

// ---------------------------------------------------------------------------
// What is kept of a tester set aside.

const LIST_MARK = /^\s*(?:\d+[.)]|[-*+•>])\s+/
const CELL = ' | '

const firstCell = (name: string): string => name.split('|', 1)[0]?.trim() ?? name
/** Told the same whatever the spaces around its bars. */
const barsSpaced = (text: string): string => text.replace(/\s*\|\s*/g, CELL)

/** Names a row's piece. A name may hold a bar, but in a table the cells between the piece and its verdict are no part of it:
 * there, more cells come after the verdict, or else the rows repeat every piece that is listed by itself. */
const rowNames = (body: readonly string[], key: Key): ((name: string) => string) => {
  const rows = body.flatMap(line => pieceOf(line, true) ?? [])
  const whole = new Set([...key.keys(), ...rows.filter(({ rest }) => !rest.split('|').slice(1).some(cell => cell.trim())).map(({ name }) => name)])
  const names = [...new Set(rows.map(({ name }) => name))]
  const firsts = names.filter(name => name.includes('|')).map(firstCell)
  const isRepeated = new Set(firsts).size === firsts.length && names.every(name => name.includes('|') || firsts.includes(name))
  return name => (!key.has(name) && (isRepeated || !whole.has(name)) ? firstCell(name) : name)
}

/** The cells of a line that say something, the piece's name first: its verdict, its grades and the defects with a slight one are left out. */
const cellsOf = (line: string, names: readonly string[], nameOn: (name: string) => string): string[] => {
  const row = pieceOf(line, true)
  const isRow = row && names.includes(nameOn(row.name))
  const all = (isRow ? [...row.written.split('|').map(cell => ({ raw: '', grade: undefined, text: cell })), ...row.rest.split('|').map((raw, at) => ({ raw, ...gradedCell(raw, at === 0) }))]
    : line.replace(LIST_MARK, '').split('|').map(raw => ({ raw, ...gradedCell(raw, false) }))).filter(({ grade, text }) => grade || plainOf(text))
  const aloneAt = (at: number): string | undefined => (all[at]?.text ? undefined : all[at]?.grade)
  // A grade in a cell of its own is of the defect beside it: the one before, where the line ends with a grade.
  const beside = aloneAt(all.length - 1) ? 1 : -1
  return all.flatMap(({ raw, grade, text }, at) => (!text || (at && isSlight(grade ?? aloneAt(at + beside) ?? gradeOn(raw) ?? '')) ? [] : [plainOf(text)]))
}

const IN_WORD = '[\\p{L}\\p{N}]'
const wholeName = (name: string): string => `${barsSpaced(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!${IN_WORD})`

/** The pieces a remark is about: those named before its first colon or bar, or else anywhere in it. */
const piecesNamedIn = (remark: string, names: readonly string[]): string[] => {
  // Each name found gives its place to a mark, the longest first: a name may begin with another one, and hold a colon or a bar.
  const longest = names.filter(Boolean).sort((a, b) => b.length - a.length)
  const markOf = (at: number): string => String.fromCodePoint(0xF0000 + at)
  const patterns = longest.map(name => new RegExp(`(?<!${IN_WORD})${wholeName(name)}`, 'gu'))
  const markedIn = (text: string): string => patterns.reduce((rest, name, at) => rest.replace(name, markOf(at)), barsSpaced(nameOf(text)))
  // A name loses its quotes, and so would a genitive its apostrophe, `p01's total`: it is read both ways.
  const readings = [remark, remark.replaceAll("'", ' ')].map(markedIn)
  const namedIn = (texts: readonly string[]): string[] => longest.filter((_, at) => texts.some(text => text.includes(markOf(at))))
  const inLead = namedIn(readings.map(text => text.split(/[:|]/, 1)[0] ?? ''))
  return inLead.length ? inLead : namedIn(readings)
}

const withoutName = (text: string, piece: string): string =>
  text.replace(new RegExp(`^[\\s*\`"']*${wholeName(piece)}(?!['’]\\p{L})[\\s*\`"':|,;.–—-]*`, 'iu'), '')

/** One line of several defects. Where not all fit, the first cells of each go: they say what the piece shows, and the defect comes after. */
const inOneLine = (said: readonly string[][], most: number): string => {
  const kept = said.map(cells => [...cells])
  const line = (): string => kept.map(cells => cells.join(CELL)).join('; ')
  while (line().length > most) {
    const wide = kept.find(cells => cells.length > 1)
    if (!wide) break
    wide.shift()
  }
  return cutShort(line(), most)
}

/** Told once: of the same words with more beside them, those with more. */
const withWords = (said: readonly string[][], cells: string[]): string[][] => {
  const holds = (one: string[], other: string[]): boolean => wordsOf(one.join(CELL)).includes(wordsOf(other.join(CELL)))
  if (!cells.length || said.some(told => holds(told, cells))) return [...said]
  const at = said.findIndex(told => holds(cells, told))
  return at < 0 ? [...said, cells] : said.flatMap((told, i) => (i === at ? [cells] : holds(cells, told) ? [] : [told]))
}

/** The new pieces that an answer failed, and what it said of each: its high defects, and a remark with no grade on the piece's row. */
const failedIn = (answer: readonly string[], { defects, pieces, toRead }: Reading, key: Key): SetAside['failed'] => {
  const body = downToDoubts(answer)
  const nameOn = rowNames(body, key)
  const verdicts = new Map<string, Verdict>()
  for (const [name, verdict] of pieces) if (!verdicts.has(nameOn(name))) verdicts.set(nameOn(name), verdict)
  const failed = [...verdicts].filter(([name, verdict]) => verdict === 'FAIL' && !key.has(name)).map(([name]) => name)
  const names = [...new Set([...key.keys(), ...verdicts.keys()])]
  const lines = [
    ...defects.flatMap(({ grade, text }) => (grade === 'high' && !isNothing(text) ? [text] : [])),
    ...toRead.filter(isHigh).flatMap(({ text }) => (VERDICT.test(text) ? [] : [GRADE.exec(text)?.[3] ?? text])),
    ...body.filter(line => pieceOf(line, true)?.verdict === 'FAIL' && !gradeOn(line)),
  ]
  const remarks = lines.map(line => {
    const words = cellsOf(line, names, nameOn).join(CELL)
    return { words, about: piecesNamedIn(words, names) }
  })
  return failed.map(piece => {
    const said = remarks.filter(({ about }) => about.includes(piece)).reduce<string[][]>((told, { words, about }) =>
      withWords(told, (about.length > 1 ? words : withoutName(words, piece)).split(CELL).filter(Boolean)), [])
    return { piece, ...(said.length ? { said: inOneLine(said, FINDING_LENGTH) } : {}) }
  })
}

/** What two testers set aside come to: how each was wrong, and the new pieces that both failed. */
const bothSetAside = (first: SetAside | undefined, last: SetAside): TrialOutcome => {
  const missed = last.missed.map(({ piece }) => piece)
  if (!first) return { kind: 'untrusted', missed }
  const bothFailed = first.failed.flatMap(one => {
    const other = last.failed.find(({ piece }) => piece === one.piece)
    return other ? [{ piece: one.piece, said: [...new Set([one.said ?? [], other.said ?? []].flat())] }] : []
  }).map(({ piece, said }, at) => ({ piece, ...(said.length && at < LINES_SHOWN ? { said } : {}) }))
  return { kind: 'untrusted', missed, wrongOn: [first.missed, last.missed], ...(bothFailed.length ? { bothFailed } : {}) }
}

/** With a key the overall line decides nothing: the known faults make every right tester fail the whole. Without one only high
 * fails the work, and it always does: a `PASS` over a high defect is none, a `FAIL` whose defects are all read, and none high, is one.
 * A high beside a piece that passed changes no verdict: it is quoted. */
export const judged = ({ status, text }: TesterAnswer, key: Key = NO_KEY): Judgement => {
  if (status !== 'completed') return { kind: 'noVerdict', why: status, ...withSaid(text) }
  const lines = text.split(/\r?\n/)
  const at = verdictAt(lines)
  if (at < 0) return { kind: 'noVerdict', why: 'noLine', ...withSaid(text) }
  const failed: Judgement = { kind: 'failed', defects: text.trim(), known: [...key.keys()] }
  const line = lines[at] ?? ''
  const reading = readingOf(lines, at, key)
  const { defects, isWhole, hasFailedPiece, pieces, listed, onRows, slight, toRead } = reading
  const passed: Judgement = { kind: 'passed', ...(slight.length ? { slight } : {}), ...(toRead.length ? { quoted: toRead } : {}) }
  if (!key.size) {
    const hasSlightOnly = listed.length > 0 || (onRows.length > 0 && !toRead.some(isHigh))
    const isPass = asVerdict(VERDICT.exec(line)?.[1]) === 'PASS' ? !defects.some(({ grade, text: found }) => grade === 'high' && !NOTHING.test(found))
      : (hasSlightOnly && isWhole && !hasFailedPiece && defects.every(({ grade }) => isSlight(grade)) && BARE_VERDICT.test(line))
    return isPass ? passed : failed
  }

  const missed = [...key].filter(([name, known]) => pieces.get(name) !== EXPECTED[known])
    .map(([piece, known]): KnownMiss => ({ piece, known, ...(pieces.has(piece) ? {} : { isLeftOut: true }) }))
  if (missed.length) return { kind: 'untrusted', missed, failed: failedIn(lines.slice(at + 1), reading, key) }
  const own = [...pieces].filter(([name]) => !key.has(name))
  if (!own.length) return { kind: 'noVerdict', why: 'noPieces', ...withSaid(text) }
  return own.some(([, verdict]) => verdict === 'FAIL') ? failed : passed
}

/** Counts explicit high defects. In a keyed answer each high defect must also name its piece. */
export const defectCount = (answer: string, known: readonly string[] = []): number | undefined => {
  const lines = answer.split(/\r?\n/)
  const verdict = verdictAt(lines)
  if (verdict < 0) return undefined
  const body = lines.slice(verdict + 1)
  const { defects, isCountable } = defectsIn(body)
  if (!isCountable) return undefined
  const pieces = known.length ? piecesIn(body) : undefined
  const high = defects.filter(({ grade }) => grade === 'high')
  if (pieces && high.some(({ piece }) => !piece || !pieces.has(piece))) return undefined
  const own = high.filter(({ piece }) => piece === undefined || !known.includes(piece))
  if (pieces && own.some(({ piece }) => piece && pieces.get(piece) !== 'FAIL')) return undefined
  return own.length || undefined
}

export const testerResult = (outcome: TrialOutcome): TesterResult => {
  if (outcome.kind === 'passed') return { kind: 'passed' }
  if ('defects' in outcome) {
    const highCount = defectCount(outcome.defects, outcome.known)
    return highCount === undefined ? { kind: 'defects' } : { kind: 'defects', highCount }
  }
  return { kind: outcome.kind === 'untrusted' ? 'untrusted' : 'noVerdict' }
}

/** What came of the tester that `step` ends. Where another one takes its place, it was set aside. */
export const testerResultAfter = (step: HandIn): TesterResult =>
  step.kind === 'settled' ? testerResult(step.outcome) : { kind: step.run.isSecond ? 'untrusted' : 'noVerdict' }

const TO_REMARK = /^.*?(?:pass|fail)(?:ed)?/i
const FINDINGS_KEPT = 8
const FINDING_LENGTH = 160

/** What `judged` reads of an answer that did not pass, with the high defects of its list. */
const failureIn = ({ defects: answer, known = [] }: { defects: string; known?: string[] }): Pick<Reading, 'toRead' | 'names'> & { listed: TestFinding[] } => {
  const lines = answer.split(/\r?\n/)
  const { defects, slight, toRead, names } = readingOf(lines, verdictAt(lines), new Map(known.map(piece => [piece, 'fault'])))
  const high = defects.flatMap(({ grade, piece, text }): TestFinding[] => {
    const plain = plainOf(text)
    return grade !== 'high' || isNothing(plain) || known.some(name => name === piece || isAbout(plain, name)) ? [] : [{ grade, text: plain }]
  })
  return { listed: [...high, ...slight], toRead, names }
}

/** What the tester's own card lists of its answer, high ones first: a short copy, since it is saved with the session. Undefined
 * where there was no verdict, or where a failure names no defect that could be read. */
export const testerFindings = (outcome: TrialOutcome): TestFinding[] | undefined => {
  const isPassed = outcome.kind === 'passed'
  if (!isPassed && !('defects' in outcome)) return undefined
  const { listed, toRead, names } = isPassed ? { listed: outcome.slight ?? [], toRead: outcome.quoted ?? [], names: [] } : failureIn(outcome)
  // A line of the list is among those to read as well, and so is a piece's row, which the list may tell again.
  const rows: GradedRow[] = []
  const lines = [...listed]
  for (const { grade, text } of toRead) {
    const detail = GRADE.exec(text)?.[3]
    const row = detail === undefined ? gradedRowOf(text) : undefined
    const told = detail ?? (VERDICT.test(text) ? gradedCell(text.replace(TO_REMARK, ''), true).text : text)
    if (row) rows.push(row)
    else if (told && !listed.some(found => found.grade === grade && found.text.startsWith(told))) lines.push({ grade, text: told })
  }
  const all: TestFinding[] = [...lines, ...untold(rows, lines, [...names, ...rows.map(({ piece }) => piece)])]
  if (!all.length && !isPassed) return undefined
  return GRADES.flatMap(grade => all.filter(found => found.grade === grade)).slice(0, FINDINGS_KEPT)
    .map(({ grade, text }) => ({ grade, text: cutShort(text, FINDING_LENGTH) }))
}

export type TestTag = TesterResult | { kind: 'trying' | 'disputed' }
/** `isUnstarted`: no tester started for it, whoever tried the round before. */
export type TrialTag = { tag: TestTag; round?: number; testerId?: string; isUnstarted?: true }

type Tried = Pick<AgentRun, 'trial' | 'possibleChanges' | 'openWork' | 'checkChanges' | 'testDecision' | 'testStanding'>

/** An outcome as it is told: `running` has the commands of the worker that still run beside a pass. */
export type ToldOutcome = TrialOutcome & { running?: readonly string[] }

/** What came of the trial, told now: a pass is one only for the work as it was tried. */
export const standingOutcome = ({ trial, ...worked }: Tried): ToldOutcome | undefined => {
  const outcome = trial?.outcome
  if (!trial || outcome?.kind !== 'passed') return outcome
  const changes = changesOf(worked)
  if (!isAsTried(trial, changes)) return { kind: 'noVerdict', why: 'changedSince' }
  const running = (changes.open ?? []).flatMap(({ command }) => command ?? [])
  return { ...outcome, ...(running.length ? { running } : {}) }
}

export const trialTagOf = (row: Tried & Partial<Pick<AgentRun, 'status' | 'isHandedBack'>>): TrialTag | undefined => {
  const { trial, testDecision, testStanding: { why: _, ...standing } = {}, status, isHandedBack } = row
  if (testDecision) return { tag: { kind: testDecision }, ...standing }
  if (trial?.run) {
    const { round, testerId } = trial.run
    const isOver = isHandedBack || (status && status !== 'running')
    return { tag: { kind: isOver ? 'noVerdict' : 'trying' }, round, testerId, ...(isOver && testerId === undefined ? { isUnstarted: true } : {}) }
  }
  const outcome = standingOutcome(row)
  if (!trial?.outcome || !outcome) return undefined
  return { tag: outcome.kind === 'disputed' ? { kind: 'disputed' } : testerResult(outcome), round: 'round' in trial.outcome ? trial.outcome.round : trial.rounds + 1,
    ...('isUnstarted' in outcome ? { isUnstarted: true } : {}) }
}

// None is amber, the color of a worker at work: a disputed task still has its defects open, and no verdict is neither good nor bad.
const DEFECTS_COLOR = '#ff8a7a'
const NO_VERDICT_COLOR = '#b3b9c4'
export const TEST_TAG_COLORS: Readonly<Record<TestTag['kind'], string>> = {
  trying: '#b79bff', defects: DEFECTS_COLOR, passed: BOARD_COLOR.done, disputed: DEFECTS_COLOR, noVerdict: NO_VERDICT_COLOR, untrusted: NO_VERDICT_COLOR,
}

export type TestTagWords = {
  tag: (result: TestTag) => string
  round: (round: number) => string
  /** What one says to the other. */
  message: (result: TestTag) => string
  letter: (result: TestTag, round: number) => string
}

export const TEST_TAG_WORDS: Readonly<Record<'en' | 'it', TestTagWords>> = {
  en: {
    tag: result => result.kind === 'defects' && result.highCount !== undefined ? `${result.highCount} ${result.highCount === 1 ? 'defect' : 'defects'}`
      : ({ trying: 'trying', defects: 'defects', passed: 'passed', disputed: 'disputed', noVerdict: 'no verdict', untrusted: 'not trusted' })[result.kind],
    round: round => `round ${round}`,
    message: result => result.kind === 'trying' ? 'to try' : TEST_TAG_WORDS.en.tag(result),
    letter: (result, round) => `${TEST_TAG_WORDS.en.message(result)}, ${TEST_TAG_WORDS.en.round(round)}`,
  },
  it: {
    tag: result => result.kind === 'defects' && result.highCount !== undefined ? `${result.highCount} ${result.highCount === 1 ? 'difetto' : 'difetti'}`
      : ({ trying: 'in prova', defects: 'difetti', passed: 'promosso', disputed: 'contestato', noVerdict: 'nessun esito', untrusted: 'non affidabile' })[result.kind],
    round: round => `giro ${round}`,
    message: result => result.kind === 'trying' ? 'da provare' : TEST_TAG_WORDS.it.tag(result),
    letter: (result, round) => `${TEST_TAG_WORDS.it.message(result)}, ${TEST_TAG_WORDS.it.round(round)}`,
  },
}

// ---------------------------------------------------------------------------
// What a hand-in does, by what the worker's testers have said so far.

const NO_TRIAL: Trial = { rounds: 0 }

/** `due`: a tester starts. `open`: one of this worker's is at it already. `settled`: nothing more is tried. */
export type HandIn = { kind: 'due'; trial: Trial; run: TesterRun } | { kind: 'open'; trial: Trial; run: TesterRun } | { kind: 'settled'; trial: Trial; outcome: TrialOutcome }

const settledAs = (trial: Trial, outcome: TrialOutcome, { changesAt, sureAt }: TriedAt): HandIn & { kind: 'settled' } =>
  ({ kind: 'settled', outcome, trial: { rounds: trial.rounds, outcome, ...(changesAt === undefined ? {} : { changesAt }), ...(sureAt === undefined ? {} : { sureAt }) } })

const triedAt = ({ possible, sure }: Changes): TriedAt => ({ sureAt: sure, changesAt: possible })

/** Nothing that may have changed the work since it was tried. What still runs may, at any moment: beside a command, a server
 * perhaps, a pass alone holds, and is told with it. */
const isAsTried = ({ outcome, changesAt }: Trial, { possible, open = [] }: Changes): boolean =>
  changesAt === possible && (!open.length || (outcome?.kind === 'passed' && open.every(({ command }) => command !== undefined)))

const DISPUTE = /^[\s>*_#+-]*DISPUTED[*_]*:[*_\s]*[^\s*_]/m
/** The report has the line by which a worker holds that the defects are not real; what it ran to prove it is then no change. */
export const isDisputing = (report: string): boolean => DISPUTE.test(report)

/** `changes`: what the worker has changed in this attempt. `isDisputed`: its report says that the defects are not real. */
export const handedIn = (trial: Trial = NO_TRIAL, changes: Changes, at: number, isDisputed = false): HandIn => {
  const { run, outcome, rounds } = trial
  if (run) return { kind: 'open', trial, run }
  const isSame = isAsTried(trial, changes)
  if (outcome && (isSame || (isDisputed && 'defects' in outcome && trial.sureAt === changes.sure))) {
    // Handed in again as it was: the worker holds that nothing in it is to be mended.
    return settledAs(trial, outcome.kind === 'sentBack' ? { ...outcome, kind: 'disputed', ...(isSame ? {} : { isClaimed: true }) } : outcome, triedAt(changes))
  }
  if (rounds >= TRIAL_ROUNDS) return settledAs(trial, outcome && 'defects' in outcome ? { ...outcome, kind: 'notPassed' } : { kind: 'noVerdict', why: 'noRounds' }, triedAt(changes))
  const next: TesterRun = { round: rounds + 1, startedAt: at, ...triedAt(changes) }
  return { kind: 'due', run: next, trial: { ...trial, run: next } }
}

/** The trial after an answer, which is on the work as it was when its tester started. One set aside gives its place to another
 * tester, once in a hand-in, and takes no round. `lost`: how many lines of the key were not understood. */
export const answered = (trial: Trial, judgement: Judgement, changes: Changes, at: number, lost = 0): HandIn => {
  const round = trial.run?.round ?? trial.rounds + 1
  const settled = (rounds: number, outcome: TrialOutcome): HandIn =>
    settledAs({ rounds }, { ...outcome, ...(lost ? { lostKeyLines: lost } : {}) }, trial.run ?? {})
  switch (judgement.kind) {
    case 'passed': return settled(round, { kind: 'passed', round, ...(judgement.slight ? { slight: judgement.slight } : {}),
      ...(judgement.quoted ? { quoted: judgement.quoted } : {}) })
    case 'failed': {
      const { defects, known } = judgement
      return settled(round, { kind: round < TRIAL_ROUNDS ? 'sentBack' : 'notPassed', round, defects, ...(known.length ? { known } : {}) })
    }
    case 'untrusted': {
      const { missed, failed } = judgement
      if (trial.run?.isSecond) return settled(trial.rounds, bothSetAside(trial.run.first, { missed, failed }))
      const run: TesterRun = { round, startedAt: at, isSecond: true, first: { missed, failed }, ...triedAt(changes) }
      return { kind: 'due', run, trial: { ...trial, run } }
    }
    case 'noVerdict': {
      const { why, said } = judgement
      return settled(trial.rounds, { kind: 'noVerdict', why, ...(said ? { said } : {}) })
    }
    default: return judgement satisfies never
  }
}

/** Why a key that is there tells nothing. */
export type KeyFault = 'keyUnreadable' | 'keyNotUnderstood'

export const notTried = (trial: Trial, why: 'late' | 'lost' | 'notStarted' | KeyFault, said?: string): HandIn =>
  settledAs(trial, { kind: 'noVerdict', why, ...(said ? { said } : {}), ...(why === 'late' || why === 'lost' ? {} : { isUnstarted: true }) }, trial.run ?? {})

/** Tells one tester of a worker from the next, which can start in the same instant as the one it takes the place of. */
export const runKeyOf = ({ round, startedAt, isSecond }: TesterRun): string => `${startedAt}:${round}${isSecond ? ':second' : ''}`

/** The end of `run` counts once: where another hand-in of the same worker has seen to it, what came of it stands. */
export const stepAfter = (trial: Trial | undefined, run: TesterRun, step: (trial: Trial) => HandIn): HandIn | undefined => {
  if (!trial) return undefined
  if (trial.run && runKeyOf(trial.run) === runKeyOf(run)) return step(trial)
  return trial.run ? { kind: 'open', trial, run: trial.run } : trial.outcome && { kind: 'settled', trial, outcome: trial.outcome }
}

const DELIVERED: ReadonlySet<TrialOutcome['kind']> = new Set(['passed', 'notPassed', 'disputed'])

/** What a worker written to again about the same task keeps. After its report has gone through, the verdict it went through with,
 * which stands until the worker changes something: a question to it is no new work. While it mends, the attempt goes on, and so do
 * its rounds. */
export const trialKept = ({ rounds, outcome, changesAt, sureAt }: Trial): Trial | undefined => {
  const isMending = outcome?.kind === 'sentBack'
  return outcome && (isMending || DELIVERED.has(outcome.kind)) ? settledAs(isMending ? { rounds } : NO_TRIAL, outcome, { changesAt, sureAt }).trial : undefined
}

/** What came of a trial, once its worker's report has gone through: with a tester still open, the wait for it broke. */
export const outcomeToTell = (row: Tried): ToldOutcome | undefined => (row.trial?.run ? { kind: 'noVerdict', why: 'lost' } : standingOutcome(row))

// A tester past its time whose end nobody saw holds its worker no longer.
const END_SEEN_WITHIN = MINUTE_MS

/** The round of the tester the worker waits for, while it does. */
export const roundUnderWay = ({ status, trial }: Pick<AgentRun, 'status' | 'trial'>, at: number): number | undefined =>
  status === 'running' && trial?.run && at - trial.run.startedAt < TESTER_MAX_MS + END_SEEN_WITHIN ? trial.run.round : undefined

/** The round whose defects the worker is at. */
export const roundUnderRepair = ({ status, trial }: Pick<AgentRun, 'status' | 'trial'>): number | undefined =>
  status === 'running' && !trial?.run && trial?.outcome?.kind === 'sentBack' ? trial.outcome.round : undefined

type TesterRow = Pick<AgentRun, 'agentId' | 'status' | 'isHandedBack' | 'startedAt' | 'testOf' | 'trial'>

/** The testers at work that nobody waits for: their worker was stopped, has reported or is at something else, or they are past
 * their time and the stop did not reach them. */
export const orphanTesters = (rows: readonly TesterRow[], at: number): string[] => rows.flatMap(({ agentId, status, isHandedBack, startedAt, testOf }) => {
  if (!agentId || !testOf || status !== 'running' || isHandedBack) return []
  const isAwaited = rows.some(a => a.agentId === testOf.agentId && a.status !== 'failed' && !a.isHandedBack && a.trial?.run?.testerId === agentId)
  return isAwaited && at - startedAt < TESTER_MAX_MS + END_SEEN_WITHIN ? [] : [agentId]
})

// ---------------------------------------------------------------------------
// The words: for the developer, for the orchestrator under the report, and in the panel.

type MissedAs = 'wrong' | 'leftOut' | 'either'

export type TesterWords = {
  /** Before the task's title, in the name of its tester's row. */
  tester: string
  withTester: (round: number) => string
  underRepair: (round: number) => string
  /** What the worker reads; `again` is how it hands in. */
  sentBack: (round: number, defects: string, again: string) => string
  handBackAgain: string
  reportAgain: string
  known: (pieces: string) => string
  passed: (round: number) => string
  /** After the words of a pass. */
  stillRunning: (commands: readonly string[]) => string
  /** In place of an outcome, while the worker waits on work of its own. */
  notYet: (behind: string) => string
  ownAgent: string
  /** Before the lines of a pass that are quoted as they are. */
  quoted: string
  /** After the slight defects and the quoted lines of a pass that are listed. */
  more: (count: number) => string
  lostKeyLines: (count: number) => string
  notPassed: (rounds: number) => string
  disputed: (round: number) => string
  /** Disputed by the worker's word, after it ran something. */
  claimed: (round: number) => string
  /** The report arrived with no further hand-in after its defects. */
  leftOpen: (round: number) => string
  /** For an outcome that holds the names alone. */
  untrusted: (missed: string) => string
  notTrusted: (reason: string) => string
  /** How a known piece was missed; `either`: wrong by one of the two, left out by the other. */
  missedAs: Readonly<Record<KnownPiece, Readonly<Record<MissedAs, string>>>>
  sameWrong: (pieces: string) => string
  otherWrong: (first: string, last: string) => string
  lookFirst: (questions: string) => string
  /** What to ask of the known pieces missed, by what they were. */
  asks: Readonly<Record<KnownPiece | 'leftOut', string>>
  unclear: string
  bothFailed: string
  noVerdict: (why: string) => string
  why: Readonly<Record<Extract<TrialOutcome, { kind: 'noVerdict' }>['why'], string>>
  noBrief: (path: string) => string
  noWait: string
  budgetHeld: string
}

export const TESTER_WORDS: Readonly<Record<'en' | 'it', TesterWords>> = {
  en: {
    tester: 'Tester',
    withTester: round => `with the tester, round ${round}`,
    underRepair: round => `mending, round ${round}`,
    sentBack: (round, defects, again) => `The tester did not pass this work: round ${round} of ${TRIAL_ROUNDS}. Its answer:\n\n${defects}\n\n` +
      'Mend what is real. Say in the report which defects are not, and why. If none is, and you mended nothing, put in it a line that ' +
      `starts with \`DISPUTED:\` and the reason: the work then goes on as disputed, with no new tester. Then ${again}`,
    handBackAgain: 'call SubagentHandback again.',
    reportAgain: 'end with your final report again, in full.',
    known: pieces => `Known pieces, mixed in to try the tester: ${pieces}. Leave out what it says of them.`,
    passed: round => `Tester: passed at round ${round}`,
    notYet: behind => `Tester: not tried yet, for the worker still has work running in the background (${behind}): it is tried when that ends and the worker reports again`,
    ownAgent: 'an agent',
    stillRunning: commands => `, with ${commands.length === 1 ? 'a command' : `${commands.length} commands`} of the worker still running (${commands.join('; ')}): ` +
      `if ${commands.length === 1 ? 'it' : 'one'} writes to the work, try it again`,
    quoted: 'In its answer, not counted, to read:',
    more: count => `and ${count} more`,
    lostKeyLines: count => `Key of the test brief: ${count} ${count === 1 ? 'line was' : 'lines were'} not understood and left out`,
    notPassed: rounds => `Tester: NOT passed after ${rounds} rounds. Open defects:`,
    disputed: round => `Tester: disputed. The worker changed nothing after round ${round}, whose defects are:`,
    claimed: round => `Tester: disputed. The worker holds in its report that these defects of round ${round} are not real, and was seen to edit nothing since:`,
    leftOpen: round => `Tester: NOT passed at round ${round}, and not tried again since. Open defects:`,
    untrusted: missed => `Tester: not trusted. Two in a row were wrong on known pieces (the last on ${missed}): the test brief is not clear`,
    notTrusted: reason => `Tester: not trusted. ${reason}`,
    missedAs: {
      good: { wrong: 'good, failed', leftOut: 'good, left out', either: 'good, failed by one and left out by the other' },
      fault: { wrong: 'fault, passed', leftOut: 'fault, left out', either: 'fault, passed by one and left out by the other' },
    },
    sameWrong: pieces => `Two in a row were wrong on the same known pieces: ${pieces}`,
    otherWrong: (first, last) => `Two in a row were wrong on known pieces, none of them the same: the first on ${first}, the second on ${last}`,
    lookFirst: questions => `Look at these first: ${questions}?`,
    asks: {
      good: 'is a good one still right today and made like the new ones', fault: 'can the fault be seen at all',
      leftOut: 'does the test brief name the ones left out',
    },
    unclear: 'The test brief may not be clear',
    bothFailed: "New pieces that both failed, not counted. Mend each, or tell the user with the testers' grade; never lower it in silence:",
    noVerdict: why => `Tester: no verdict (${why})`,
    why: {
      stopped: 'it was stopped', failed: 'it failed', late: 'it was not over in 15 minutes', lost: 'it ended with no answer', noLine: 'its answer has no verdict line',
      noPieces: 'its answer lists no new piece', noRounds: 'changed again after the last round', notStarted: 'it was not started',
      changedSince: 'it passed, but the work may have changed since', keyUnreadable: 'the key beside the test brief cannot be read',
      keyNotUnderstood: 'the key beside the test brief has no line that can be understood',
    },
    noBrief: path => `no test brief can be read at ${path}`,
    noWait: 'the panel cannot wait for one in this session',
    budgetHeld: "Claude's budget is held",
  },
  it: {
    tester: 'Tester',
    withTester: round => `dal tester, giro ${round}`,
    underRepair: round => `corregge, giro ${round}`,
    sentBack: (round, defects, again) => `Il tester non ha passato questo lavoro: giro ${round} di ${TRIAL_ROUNDS}. La sua risposta:\n\n${defects}\n\n` +
      'Correggi quello che è vero. Scrivi nel resoconto quali difetti non lo sono, e perché. Se non lo è nessuno, e non hai corretto niente, ' +
      `metti nel resoconto una riga che inizia con \`DISPUTED:\` e il motivo: il lavoro va avanti come contestato, senza un nuovo tester. Poi ${again}`,
    handBackAgain: 'chiama di nuovo SubagentHandback.',
    reportAgain: 'chiudi ripetendo il resoconto finale, completo.',
    known: pieces => `Pezzi noti, mescolati per mettere alla prova il tester: ${pieces}. Lascia stare quello che ne dice.`,
    passed: round => `Tester: passato al giro ${round}`,
    notYet: behind => `Tester: non ancora provato, perché il worker ha altro in corso in sottofondo (${behind}): si prova quando finisce e il worker consegna di nuovo`,
    ownAgent: 'un agente',
    stillRunning: commands => `, con ${commands.length === 1 ? 'un comando' : `${commands.length} comandi`} del worker ancora in corso (${commands.join('; ')}): ` +
      `se ${commands.length === 1 ? '' : 'uno '}scrive nel lavoro, riprovalo`,
    quoted: 'Nella sua risposta, non contato, da leggere:',
    more: count => (count === 1 ? 'e un altro' : `e altri ${count}`),
    lostKeyLines: count => `Chiave del documento di prova: ${count === 1 ? '1 riga non è stata capita ed è rimasta fuori' : `${count} righe non sono state capite e sono rimaste fuori`}`,
    notPassed: rounds => `Tester: NON passato dopo ${rounds} giri. Difetti aperti:`,
    disputed: round => `Tester: contestato. Il worker non ha cambiato niente dopo il giro ${round}, i cui difetti sono:`,
    claimed: round => `Tester: contestato. Il worker sostiene nel resoconto che questi difetti del giro ${round} non sono veri, e da allora non lo si è visto modificare niente:`,
    leftOpen: round => `Tester: NON passato al giro ${round}, e non più provato. Difetti aperti:`,
    untrusted: missed => `Tester: non affidabile. Due di fila hanno sbagliato sui pezzi noti (l'ultimo su ${missed}): il documento di prova non è chiaro`,
    notTrusted: reason => `Tester: non affidabile. ${reason}`,
    missedAs: {
      good: { wrong: 'buono, bocciato', leftOut: 'buono, tralasciato', either: "buono, bocciato da uno e tralasciato dall'altro" },
      fault: { wrong: 'guasto, passato', leftOut: 'guasto, tralasciato', either: "guasto, passato da uno e tralasciato dall'altro" },
    },
    sameWrong: pieces => `Due di fila hanno sbagliato sugli stessi pezzi noti: ${pieces}`,
    otherWrong: (first, last) => `Due di fila hanno sbagliato sui pezzi noti, nessuno in comune: il primo su ${first}, il secondo su ${last}`,
    lookFirst: questions => `Guarda prima questi: ${questions}?`,
    asks: {
      good: 'un pezzo buono è ancora giusto oggi e fatto come i nuovi', fault: 'il guasto si può davvero vedere',
      leftOut: 'il documento di prova nomina quelli tralasciati',
    },
    unclear: 'Il documento di prova potrebbe non essere chiaro',
    bothFailed: "Pezzi nuovi bocciati da tutti e due, non contati. Ognuno va corretto, o riferito all'utente con il voto dei tester; mai abbassato in silenzio:",
    noVerdict: why => `Tester: nessun verdetto (${why})`,
    why: {
      stopped: 'è stato fermato', failed: 'è fallito', late: 'non ha finito in 15 minuti', lost: 'è finito senza risposta', noLine: 'la sua risposta non ha la riga del verdetto',
      noPieces: 'la sua risposta non elenca nessun pezzo nuovo', noRounds: "cambiato ancora dopo l'ultimo giro", notStarted: 'non è partito',
      changedSince: 'era passato, ma poi il lavoro può essere cambiato', keyUnreadable: 'la chiave accanto al documento di prova non si può leggere',
      keyNotUnderstood: 'la chiave accanto al documento di prova non ha nessuna riga che si capisca',
    },
    noBrief: path => `nessun documento di prova si legge in ${path}`,
    noWait: 'il pannello non può aspettarne uno in questa sessione',
    budgetHeld: 'il budget di Claude è in attesa',
  },
}

const defectsWith = ({ defects, known }: { defects: string; known?: string[] }, words: TesterWords): string =>
  known?.length ? `${words.known(known.join(', '))}\n${defects}` : defects

/** What the worker is told, when its report comes back to it. */
export const refusalOf = (outcome: TrialOutcome, words: TesterWords, again: string): string | undefined =>
  outcome.kind === 'sentBack' ? words.sentBack(outcome.round, defectsWith(outcome, words), again) : undefined

const LINES_SHOWN = 10
const LINE_LENGTH = 200

const cutShort = (text: string, most = LINE_LENGTH): string => {
  const chars = [...text]
  return chars.length > most ? `${chars.slice(0, most - 1).join('').trimEnd()}…` : text
}

/** A high one is always shown, and first: the limit is for the others. */
const passLines = (slight: readonly SlightDefect[], quoted: readonly QuotedLine[], words: TesterWords): string[] => {
  const high = quoted.filter(isHigh)
  const others = quoted.filter(line => !isHigh(line))
  const places = Math.max(0, LINES_SHOWN - high.length)
  const quotedLines = (lines: readonly QuotedLine[]): string[] => (lines.length ? [words.quoted, ...lines.map(({ text }) => `- ${cutShort(text)}`)] : [])
  const more = slight.length + others.length - places
  return [
    ...quotedLines(high),
    ...slight.slice(0, places).map(({ grade, text }) => `- ${grade}: ${cutShort(text)}`),
    ...quotedLines(others.slice(0, Math.max(0, places - slight.length))),
    ...(more > 0 ? [words.more(more)] : []),
  ]
}

// What was said goes after the reason, in its brackets: it is the reason itself, or the file.
const SAID_WITHIN: ReadonlySet<string> = new Set(['notStarted', 'keyUnreadable', 'keyNotUnderstood'])

const reasonOf = ({ why, said }: Extract<TrialOutcome, { kind: 'noVerdict' }>, words: TesterWords): string =>
  said && SAID_WITHIN.has(why) ? `${words.why[why]}: ${said}` : words.why[why]

type Missed = { piece: string; known: KnownPiece; as: MissedAs }
type Untrusted = Extract<TrialOutcome, { kind: 'untrusted' }>

const missedAs = ({ isLeftOut }: KnownMiss): MissedAs => (isLeftOut ? 'leftOut' : 'wrong')

/** The known pieces that both testers missed. */
const missedByBoth = ([first, last]: NonNullable<Untrusted['wrongOn']>): Missed[] => first.flatMap(one => {
  const other = last.find(({ piece }) => piece === one.piece)
  return other ? [{ piece: one.piece, known: one.known, as: one.isLeftOut === other.isLeftOut ? missedAs(one) : 'either' }] : []
})

const KNOWN_ORDER: readonly KnownPiece[] = ['good', 'fault']
const MISSED_ORDER: readonly MissedAs[] = ['wrong', 'either', 'leftOut']

/** The pieces missed in the same way together: `p13, p16 (good, failed); p08 (fault, passed)`. */
const missedList = (missed: readonly Missed[], words: TesterWords): string => KNOWN_ORDER.flatMap(known => MISSED_ORDER.flatMap(as => {
  const pieces = missed.filter(one => one.known === known && one.as === as).map(({ piece }) => piece)
  return pieces.length ? [`${pieces.join(', ')} (${words.missedAs[known][as]})`] : []
})).join('; ')

/** Which known pieces two testers were wrong on and how, in a sentence, and what to do about it, in another. */
const wrongOnKnown = (wrongOn: NonNullable<Untrusted['wrongOn']>, words: TesterWords): { reason: string; advice: string } => {
  const same = missedByBoth(wrongOn)
  if (!same.length) {
    const [first, last] = wrongOn.map(missed => missedList(missed.map(one => ({ ...one, as: missedAs(one) })), words))
    return { reason: words.otherWrong(first ?? '', last ?? ''), advice: words.unclear }
  }
  const asks = [...KNOWN_ORDER.filter(known => same.some(one => one.known === known && one.as !== 'leftOut')),
    ...(same.some(({ as }) => as !== 'wrong') ? ['leftOut' as const] : [])]
  return { reason: words.sameWrong(missedList(same, words)), advice: words.lookFirst(asks.map(ask => words.asks[ask]).join(', ')) }
}

const BETWEEN_TESTERS = ' / '

/** A new piece with the words of each tester, which were cut when they were kept. */
const failedLine = ({ piece, said }: NonNullable<Untrusted['bothFailed']>[number]): string =>
  `- ${cutShort(piece, FINDING_LENGTH)}${said ? `: ${said.map(words => cutShort(words)).join(BETWEEN_TESTERS)}` : ''}`

const untrustedLines = ({ missed, wrongOn, bothFailed = [] }: Untrusted, words: TesterWords): string => {
  if (!wrongOn) return words.untrusted(missed.join(', '))
  const { reason, advice } = wrongOnKnown(wrongOn, words)
  const more = bothFailed.slice(LINES_SHOWN).map(({ piece }) => piece)
  return [words.notTrusted(`${reason}. ${advice}`), ...(bothFailed.length ? [words.bothFailed, ...bothFailed.slice(0, LINES_SHOWN).map(failedLine)] : []),
    ...(more.length ? [cutShort(`${words.more(more.length)}: ${more.join(', ')}`)] : [])].join('\n')
}

/** Why the panel says `no verdict` or `not trusted` of a task, in a line; undefined while a tester is at it, or where there is another verdict. */
export const whyNoVerdict = (row: Tried, words: TesterWords): string | undefined => {
  if (row.testStanding) return row.testStanding.why
  const outcome = row.trial?.run ? undefined : standingOutcome(row)
  if (outcome?.kind === 'noVerdict') return reasonOf(outcome, words)
  if (outcome?.kind !== 'untrusted') return undefined
  return outcome.wrongOn ? wrongOnKnown(outcome.wrongOn, words).reason : words.untrusted(outcome.missed.join(', ')).slice(`${words.tester}: `.length)
}

const linesOf = (outcome: ToldOutcome, words: TesterWords): string => {
  switch (outcome.kind) {
    case 'passed': {
      const { round, slight = [], quoted = [], running } = outcome
      return [`${words.passed(round)}${running ? words.stillRunning(running) : ''}`, ...passLines(slight, quoted, words)].join('\n')
    }
    case 'notPassed': return `${words.notPassed(outcome.round)}\n${defectsWith(outcome, words)}`
    case 'sentBack': return `${words.leftOpen(outcome.round)}\n${defectsWith(outcome, words)}`
    case 'disputed': return `${outcome.isClaimed ? words.claimed(outcome.round) : words.disputed(outcome.round)}\n${defectsWith(outcome, words)}`
    case 'untrusted': return untrustedLines(outcome, words)
    case 'noVerdict': {
      const { why, said } = outcome
      const line = words.noVerdict(reasonOf(outcome, words))
      return said && !SAID_WITHIN.has(why) ? `${line}\n${said}` : line
    }
    default: return outcome satisfies never
  }
}

/** What the orchestrator reads under the report; `behind`: what the worker has running, for a report that is a pause. */
export const reportLine = (outcome: ToldOutcome | undefined, words: TesterWords, behind: readonly OpenWork[] = []): string => {
  if (outcome) return `${linesOf(outcome, words)}${outcome.lostKeyLines ? `\n${words.lostKeyLines(outcome.lostKeyLines)}` : ''}`
  return behind.length ? words.notYet(behind.map(work => work.command ?? words.ownAgent).join('; ')) : words.noVerdict(words.why.notStarted)
}
