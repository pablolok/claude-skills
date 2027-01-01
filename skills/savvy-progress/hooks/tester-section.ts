// The tester in the worker's card: under the steps of a task what it and its testers said to each other, and in a tester's own card
// whose work it tries, then the same; last, what the orchestrator decided (`ruling-section.ts`). Pure: the rounds come in, the drawing
// and what a press opens go out.
import type { TestFinding } from '../types'
import type { CircuitRun, CircuitTask, CircuitWords } from './circuit'
import { drawRuling, rulingFacts } from './ruling-section'
import type { RulingFacts } from './ruling-section'
import { isOpen } from './run-order'
import { COLOR, cut, HEADING, joinPixels, LABEL, lasted, num, rect, text, widthOf, wrapped } from './sketch'
import { TESTER_FIGURE } from './sprite'
import { roundsTried, testersOf, testsIn, triedBy } from './test-rounds'
import type { TestRound } from './test-rounds'
import { TEST_TAG_COLORS, TEST_TAG_WORDS, TESTER_WORDS } from './tester'
import type { TestTag, TestTagWords } from './tester'
import type { Zone } from './zones'

export type TrialWords = {
  tester: string
  open: string
  /** In the place of `open`, on what the tester of the card says. */
  here: string
  conversation: string
  roundsBefore: (count: number) => string
  /** Over the task whose work a tester tries. */
  tries: string
  /** The worker's words as it hands in, and as it does so again. */
  toTry: string
  toTryAgain: string
  disputes: string
  more: (count: number) => string
  grades: Readonly<Record<TestFinding['grade'], string>>
}

export const TRIAL_WORDS: Readonly<Record<'en' | 'it', TrialWords>> = {
  en: { tester: 'Tester', open: 'open', here: 'here', conversation: 'Conversation', roundsBefore: n => `${n} ${n === 1 ? 'round' : 'rounds'} before`, tries: 'Tries the work of',
    toTry: 'Done: to try', toTryAgain: 'Mended: to try again', disputes: 'Disputes the defects', more: TESTER_WORDS.en.more, grades: { high: 'high', medium: 'medium', low: 'low' } },
  it: { tester: 'Tester', open: 'apri', here: 'qui', conversation: 'Conversazione', roundsBefore: n => `${n} ${n === 1 ? 'giro' : 'giri'} prima`, tries: 'Prova il lavoro di',
    toTry: 'Ho finito: da provare', toTryAgain: 'Corretto: da riprovare', disputes: 'Contesta i difetti', more: TESTER_WORDS.it.more, grades: { high: 'alto', medium: 'medio', low: 'basso' } },
}

type SectionWords = Pick<CircuitWords, 'tester' | 'ruling'> & { trial: TrialWords }
type Look = { words: SectionWords; figure: (name: string, isWalking: boolean) => string }
type TrialSection = { body: string; bottom: number; zones: Zone[] }

// ---------------------------------------------------------------------------
// What there is to say, before any drawing.

/** `run`: the one to open, when its row is still there. */
type Tried = { title: string; letter: string; run?: CircuitRun }
/** `rounds` are those of the task, `figure` its worker's. The rest is there for a tester alone: whose work it tries, what it said,
 * and which of the rounds is its own. */
export type TrialFacts = { rounds: readonly TestRound[]; figure: string; ruling?: RulingFacts; tried?: Tried; result?: TestTag; own?: TestRound }

// Who a task was, when neither its worker's row nor the plan tells.
const NOBODY = 'other'

export const trialIn = (run: CircuitRun, runs: readonly CircuitRun[], tasks: readonly CircuitTask[], letters: ReadonlyMap<string, string>): TrialFacts => {
  const tests = testsIn(runs)
  const facts = rulingFacts(run, runs)
  const ruling = facts ? { ruling: facts } : {}
  if (run.testOf === undefined) return { rounds: roundsTried(run, testersOf(run, tests)), figure: run.figure, ...ruling }
  const task = tasks.find(({ key }) => key === run.testOf)
  const tried = triedBy(run, tests)
  const developer = tried?.developer
  const { result = run.testResult, own = undefined, rounds = [] } = tried ?? {}
  // Its worker's row is gone: only what this one said is known.
  const tag = tried ? undefined : result ?? (isOpen(run) ? { kind: 'trying' } as const : undefined)
  const alone = tag && { tester: run, tag, ...(run.testRound === undefined ? {} : { round: run.testRound }) }
  const title = task?.title ?? developer?.title
  return { figure: (developer ?? task)?.figure ?? NOBODY, ...ruling, ...(result ? { result } : {}), ...(alone ? { rounds: [alone], own: alone } : { rounds, ...(own ? { own } : {}) }),
    ...(title === undefined ? {} : { tried: { title, letter: letters.get(run.testWorker ?? '') ?? '', ...(developer ? { run: developer } : {}) } }) }
}

const tagsOf = (words: Pick<CircuitWords, 'tester'>): TestTagWords => words.tester ?? TEST_TAG_WORDS.en

/** A tester that has answered is told by what it said, not as a delivery. */
export const answerIn = ({ result }: TrialFacts, words: Pick<CircuitWords, 'tester'>): { word: string; tone: string } | undefined =>
  result && { word: tagsOf(words).tag(result), tone: TEST_TAG_COLORS[result.kind] }

// ---------------------------------------------------------------------------
// Drawing.

const PAD = 16
const LINE = { size: 11.5 }
const WORD = { ...LINE, isBold: true }
const OPEN = { size: 11.5, fill: COLOR.model }
const GAP = 8
const ROW_H = 24
const ROW_BASELINE = 16

type Place = { W: number; above: number }

// Whose work a tester tries.
const drawTried = ({ title, letter, run }: Tried, { W, above }: Place, trial: TrialWords): TrialSection => {
  const y = above + 34
  const right = W - PAD - GAP
  const openW = !run ? 0 : widthOf(trial.open, OPEN) + GAP
  const letterW = letter ? widthOf(letter, WORD) + GAP : 0
  const titleX = PAD + GAP + letterW
  return { bottom: y + ROW_H,
    body: text(PAD, above + 24, trial.tries, HEADING) + rect(PAD, y, W - 2 * PAD, ROW_H, COLOR.tile, ' rx="6"')
      + text(PAD + GAP, y + ROW_BASELINE, letter, { ...WORD, fill: COLOR.strong })
      + text(titleX, y + ROW_BASELINE, cut(title, right - openW - titleX, LINE), LINE)
      + (!run ? '' : text(right, y + ROW_BASELINE, trial.open, { ...OPEN, end: 'end' })),
    zones: !run ? [] : [{ key: 'tried', opens: 'worker', worker: run.worker, startedAt: run.startedAt, label: letter ? `${letter}: ${title}` : title, x: PAD, y, w: W - 2 * PAD, h: ROW_H }] }
}

// None is amber, which is for a worker at work.
const GRADE_COLOR: Readonly<Record<TestFinding['grade'], string>> = { high: TEST_TAG_COLORS.defects, medium: COLOR.soft, low: COLOR.quiet }

const FACE_W = 36
const FACE = { w: 32, h: 29 }
const BUBBLE_MAX_W = 460
const BUBBLE_GAP = 10
const LINE_H = 16
const FIRST_LINE = 17
const BUBBLE_PADS = 12
const ROUNDS_SHOWN = 3
const FOUND_SHOWN = 3
const LONG_LINES = 2
const NARROW_ROOM = 220
const TESTER_ID = 'wc-tester'
const DEVELOPER_ID = 'wc-developer'

/** `x`: how far in it stands. */
type Piece = { words: string; fill: string; x?: number; isBold?: true }
/** `time` and `aside` stand at the right of the title, `lines` under it. `isShown`: the card is the one of who says it. */
type Bubble = { isTester?: true; color: string; title: string; time?: string; aside?: string; isShown?: boolean; lines?: readonly Piece[][] }
type Drawn = { body: string; x: number; w: number; h: number }

const bubbleWidth = (W: number): number => Math.min(BUBBLE_MAX_W, W - 2 * PAD - FACE_W)

const longLines = (s: string, room: number): Piece[][] => wrapped(s, room, LONG_LINES, LINE).map(words => [{ words, fill: COLOR.quiet }])

// What a tester found, high first: `most` of it, and how many more there is. In a narrow panel a second line goes under the grade too.
const foundLines = (found: readonly TestFinding[], most: number, room: number, trial: TrialWords): Piece[][] => {
  const shown = found.slice(0, most)
  const gradeW = ({ grade }: TestFinding): number => widthOf(trial.grades[grade], WORD) + GAP
  const column = Math.max(0, ...shown.map(gradeW))
  const lines = shown.flatMap(one => {
    const grade = trial.grades[one.grade]
    const x = room < NARROW_ROOM ? gradeW(one) : column
    // Wrapped with the grade in front of it, its first line leaves the room of one.
    const said = room < NARROW_ROOM ? wrapped(`${grade}  ${one.text}`, room, LONG_LINES, WORD).map((words, i) => ({ words: i ? words : words.slice(grade.length).trim(), x: i ? 0 : x }))
      : wrapped(one.text, room - x, LONG_LINES, LINE).map(words => ({ words, x }))
    return said.map((line, i): Piece[] => [...(i ? [] : [{ words: grade, fill: GRADE_COLOR[one.grade], isBold: true as const }]), { ...line, fill: COLOR.text }])
  })
  return found.length > most ? [...lines, [{ words: trial.more(found.length - most), fill: COLOR.quiet }]] : lines
}

const drawBubble = ({ isTester, color, title, time = '', aside = '', isShown, lines = [] }: Bubble, { W, above: y }: Place): Drawn => {
  const w = bubbleWidth(W)
  const x = isTester ? PAD + FACE_W : W - PAD - FACE_W - w
  const [left, right] = [x + GAP, x + w - GAP]
  const asideX = aside ? right - widthOf(aside, OPEN) - GAP : right
  const isTimeBeside = left + widthOf(title, WORD) + GAP + widthOf(time, LINE) <= asideX
  const under = time && !isTimeBeside ? [[{ words: time, fill: COLOR.quiet }], ...lines] : lines
  const h = BUBBLE_PADS + LINE_H * (1 + under.length)
  const top = y + FIRST_LINE
  const piece = ({ words, fill, x: inside = 0, isBold }: Piece, i: number): string => text(left + inside, top + LINE_H * (i + 1), words, { ...LINE, fill, ...(isBold ? { isBold } : {}) })
  return { x, w, h,
    body: `<use href="#${isTester ? TESTER_ID : DEVELOPER_ID}" transform="translate(${num(isTester ? PAD : W - PAD - FACE.w)},${num(y + h - FACE.h)})"/>`
      + rect(x, y, w, h, COLOR.tile, ' rx="6"') + rect(x, y, w, h, color, ` rx="6" fill-opacity="${isShown ? '.18' : '0'}" stroke="${color}" stroke-width="${isShown ? '2.500' : '1'}"`)
      + text(left, top, cut(title, asideX - left, WORD), { ...WORD, fill: color })
      + (isTimeBeside ? text(asideX, top, time, { ...LINE, fill: COLOR.quiet, end: 'end' }) : '')
      + text(right, top, aside, { ...OPEN, ...(isShown ? { fill: COLOR.soft } : {}), end: 'end' })
      + under.map((pieces, i) => pieces.map(said => piece(said, i)).join('')).join('') }
}

// What a worker and its testers said to each other, oldest first: three rounds at most, among them the one of the tester whose card it is.
const drawTalk = ({ rounds: all, own, figure: developer }: TrialFacts, now: number, { W, above }: Place, { words, figure }: Look): TrialSection => {
  const { trial } = words
  const tags = tagsOf(words)
  const first = Math.max(0, Math.min(all.length - ROUNDS_SHOWN, own ? all.indexOf(own) : Infinity))
  const room = bubbleWidth(W) - 2 * GAP
  const face = (id: string, name: string): string => `<g id="${id}" clip-path="url(#wc-face)">${joinPixels(figure(name, false))}</g>`
  let y = above + 24
  let body = `<defs><clipPath id="wc-face"><rect width="${FACE.w}" height="${FACE.h}"/></clipPath>${face(TESTER_ID, TESTER_FIGURE)}${face(DEVELOPER_ID, developer)}</defs>` + text(PAD, y, trial.conversation, HEADING)
  if (first) body += text(PAD + widthOf(trial.conversation, HEADING) + 12, y, trial.roundsBefore(first), LABEL)
  y += 10
  const zones: Zone[] = []
  const say = (bubble: Bubble, opens?: Pick<Zone, 'key' | 'label'> & { tester: CircuitRun }): void => {
    const { body: drawn, x, w, h } = drawBubble(bubble, { W, above: y })
    body += drawn
    if (opens) zones.push({ key: opens.key, opens: 'worker', worker: opens.tester.worker, startedAt: opens.tester.startedAt, label: opens.label, x, y, w, h })
    y += h + BUBBLE_GAP
  }
  all.slice(first, first + ROUNDS_SHOWN).forEach((round, k) => {
    const { tag, tester, why, isDisputed } = round
    const name = round.round === undefined ? '' : tags.round(round.round)
    const isShown = round === own
    say({ color: TEST_TAG_COLORS.trying, title: (round.round ?? first + k + 1) > 1 ? trial.toTryAgain : trial.toTry, lines: name ? [[{ words: name, fill: COLOR.soft }]] : [] })
    // In a tester's card the others are told in short.
    const lines = own && !isShown ? [] : [...foundLines(tester?.testFound ?? [], isShown ? Infinity : FOUND_SHOWN, room, trial), ...longLines(why ?? '', room)]
    say({ isTester: true, color: TEST_TAG_COLORS[tag.kind], title: [tags.tag(tag), name].filter(Boolean).join(', '), lines, isShown,
      ...(tester ? { time: lasted((tester.endedAt ?? now) - tester.startedAt), aside: isShown ? trial.here : trial.open } : {}) },
      tester && !isShown ? { key: `tester:${first + k}`, tester, label: `${[trial.tester, name].filter(Boolean).join(', ')}: ${tags.tag(tag)}` } : undefined)
    if (isDisputed) say({ color: TEST_TAG_COLORS.disputed, title: trial.disputes })
  })
  return { body, bottom: y - BUBBLE_GAP, zones }
}

/** What a worker and its testers said to each other, under the work it tries in a tester's own card, and what was decided of it. Null
 * where there is none of them. */
export const drawTrial = ({ now, trial }: { now: number; trial: TrialFacts }, look: Look, W: number, above: number): TrialSection | null => {
  const tried = trial.tried ? drawTried(trial.tried, { W, above }, look.words.trial) : null
  const under = tried?.bottom ?? above
  const talk = trial.rounds.length ? drawTalk(trial, now, { W, above: under }, look)
    : trial.ruling ? { body: text(PAD, under + 24, look.words.trial.conversation, HEADING), bottom: under + 24, zones: [] } : null
  const ruled = trial.ruling && talk ? drawRuling(trial.ruling, { W, above: talk.bottom + BUBBLE_GAP }, look.words) : null
  const parts = [tried, talk, ruled].filter(part => part !== null)
  const bottom = parts.at(-1)?.bottom
  return bottom === undefined ? null : { body: parts.map(part => part.body).join(''), bottom, zones: parts.flatMap(part => part.zones) }
}
