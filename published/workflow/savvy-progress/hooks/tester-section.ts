// The tester in the worker's card: under the steps of a task its testers, round by round, and in a tester's own card whose
// work it tries and what it found. Pure: the rounds come in, the drawing and what a press opens go out.
import type { TestFinding } from '../types'
import type { CircuitRun, CircuitTask, CircuitWords } from './circuit'
import { COLOR, cut, HEADING, joinPixels, LABEL, lasted, num, rect, text, widthOf, wrapped } from './sketch'
import { TESTER_FIGURE } from './sprite'
import { roundsTried, testersOf, testsIn, triedBy } from './test-rounds'
import type { TestRound } from './test-rounds'
import { TEST_TAG_COLORS, TEST_TAG_WORDS } from './tester'
import type { TestTag, TestTagWords } from './tester'
import type { Zone } from './zones'

export type TrialWords = {
  tester: string
  open: string
  roundsBefore: (count: number) => string
  /** Over the task whose work a tester tries. */
  tries: string
  found: string
  nothing: string
  grades: Readonly<Record<TestFinding['grade'], string>>
}

export const TRIAL_WORDS: Readonly<Record<'en' | 'it', TrialWords>> = {
  en: { tester: 'Tester', open: 'open', roundsBefore: n => `${n} ${n === 1 ? 'round' : 'rounds'} before`, tries: 'Tries the work of', found: 'What it found', nothing: 'nothing',
    grades: { high: 'high', medium: 'medium', low: 'low' } },
  it: { tester: 'Tester', open: 'apri', roundsBefore: n => `${n} ${n === 1 ? 'giro' : 'giri'} prima`, tries: 'Prova il lavoro di', found: 'Cosa ha trovato', nothing: 'niente',
    grades: { high: 'alto', medium: 'medio', low: 'basso' } },
}

type SectionWords = Pick<CircuitWords, 'tester'> & { trial: TrialWords }
type Look = { words: SectionWords; figure: (name: string, isWalking: boolean) => string }
type TrialSection = { body: string; bottom: number; zones: Zone[] }

// ---------------------------------------------------------------------------
// What there is to say, before any drawing.

/** `run`: the one to open, when its row is still there. */
type Tried = { title: string; letter: string; run?: CircuitRun }
/** `rounds` are those of a task's testers. `trying` is there for a tester alone: whose work it tries, what it said, and why it gave
 * no verdict. */
export type TrialFacts = { rounds: TestRound[]; trying?: { tried?: Tried; result?: TestTag; why?: string } }

export const trialIn = (run: CircuitRun, runs: readonly CircuitRun[], tasks: readonly CircuitTask[], letters: ReadonlyMap<string, string>): TrialFacts => {
  const tests = testsIn(runs)
  if (run.testOf === undefined) return { rounds: roundsTried(run, testersOf(run, tests)) }
  const { developer, result = run.testResult, why } = triedBy(run, tests) ?? {}
  const title = tasks.find(task => task.key === run.testOf)?.title ?? developer?.title
  return { rounds: [], trying: { ...(result ? { result } : {}), ...(why ? { why } : {}),
    ...(title === undefined ? {} : { tried: { title, letter: letters.get(run.testWorker ?? '') ?? '', ...(developer ? { run: developer } : {}) } }) } }
}

const tagsOf = (words: Pick<CircuitWords, 'tester'>): TestTagWords => words.tester ?? TEST_TAG_WORDS.en

/** A tester that has answered is told by what it said, not as a delivery. */
export const answerIn = ({ trying }: TrialFacts, words: Pick<CircuitWords, 'tester'>): { word: string; tone: string } | undefined =>
  trying?.result && { word: tagsOf(words).tag(trying.result), tone: TEST_TAG_COLORS[trying.result.kind] }

// ---------------------------------------------------------------------------
// Drawing.

const PAD = 16
const LINE = { size: 11.5 }
const WORD = { ...LINE, isBold: true }
const OPEN = { size: 11.5, fill: COLOR.model }
const GAP = 8
const ROW_H = 24
const ROW_STEP = 28
const ROW_BASELINE = 16
const FIGURE = { x: 4, y: -.5, scale: .75 }
const FIGURE_END = 32
const FIGURE_ID = 'wc-tester'
const ROUNDS_SHOWN = 5
const WHY_LINES = 2

const whyLines = (why: string | undefined, W: number, above: number): { body: string; bottom: number } => {
  const lines = wrapped(why ?? '', W - 2 * PAD, WHY_LINES, LABEL)
  return { body: lines.map((line, i) => text(PAD, above + 15 * (i + 1), line, LABEL)).join(''), bottom: above + 15 * lines.length }
}

type Place = { W: number; above: number }

// The rounds of a task's testers, oldest first, down to `why` there is no verdict.
const drawRounds = (all: readonly TestRound[], { now, why }: { now: number; why?: string }, { W, above }: Place, { words, figure }: Look): TrialSection => {
  const { trial } = words
  const tags = tagsOf(words)
  const rounds = all.slice(-ROUNDS_SHOWN)
  const earlier = all.length - rounds.length
  let y = above + 24
  let body = `<defs><g id="${FIGURE_ID}">${joinPixels(figure(TESTER_FIGURE, false))}</g></defs>` + text(PAD, y, trial.tester, HEADING)
  if (earlier) body += text(PAD + widthOf(trial.tester, HEADING) + 12, y, trial.roundsBefore(earlier), LABEL)
  y += 10
  const zones: Zone[] = []
  const nameOf = ({ round }: TestRound): string => (round === undefined ? '' : tags.round(round))
  const roundW = Math.max(...rounds.map(round => widthOf(nameOf(round), LINE)))
  const wordX = PAD + FIGURE_END + (roundW ? roundW + GAP : 0)
  const openX = W - PAD - GAP
  const timeX = openX - widthOf(trial.open, OPEN) - GAP
  rounds.forEach((round, i) => {
    const { tag, tester } = round
    const [name, word] = [nameOf(round), tags.tag(tag)]
    const time = tester ? lasted((tester.endedAt ?? now) - tester.startedAt) : ''
    const wordW = widthOf(word, WORD)
    body += rect(PAD, y, W - 2 * PAD, ROW_H, COLOR.tile, ' rx="6"')
      + `<use href="#${FIGURE_ID}" transform="translate(${PAD + FIGURE.x},${num(y + FIGURE.y)}) scale(${FIGURE.scale})"/>`
      + text(PAD + FIGURE_END, y + ROW_BASELINE, name, { ...LINE, fill: COLOR.soft })
      + text(wordX, y + ROW_BASELINE, word, { ...WORD, fill: TEST_TAG_COLORS[tag.kind] })
    if (time && wordX + wordW + GAP + widthOf(time, LINE) <= timeX) body += text(timeX, y + ROW_BASELINE, time, { ...LINE, fill: COLOR.quiet, end: 'end' })
    if (tester) {
      body += text(openX, y + ROW_BASELINE, trial.open, { ...OPEN, end: 'end' })
      zones.push({ key: `tester:${earlier + i}`, opens: 'worker', worker: tester.worker, startedAt: tester.startedAt, label: [trial.tester, name].filter(Boolean).join(', ') + `: ${word}`,
        x: PAD, y, w: W - 2 * PAD, h: ROW_H })
    }
    y += ROW_STEP
  })
  const reason = whyLines(why, W, y - ROW_STEP + ROW_H)
  return { body: body + reason.body, bottom: reason.bottom, zones }
}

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

// What a tester found, or `why` it gave no verdict; null where nothing of it was kept.
const drawFound = (kept: readonly TestFinding[] | undefined, { result, why }: { result?: TestTag; why?: string }, { W, above }: Place, trial: TrialWords): Omit<TrialSection, 'zones'> | null => {
  const found = kept ?? []
  const isClean = kept?.length === 0 && result?.kind === 'passed'
  if (!found.length && !isClean && !why) return null
  let y = above + 24
  let body = text(PAD, y, trial.found, HEADING)
  if (isClean) {
    y += 18
    body += text(PAD, y, trial.nothing, { ...LINE, fill: COLOR.soft })
  }
  const textX = PAD + Math.max(0, ...found.map(({ grade }) => widthOf(trial.grades[grade], WORD))) + GAP
  for (const { grade, text: said } of found) {
    y += 18
    body += text(PAD, y, trial.grades[grade], { ...WORD, fill: GRADE_COLOR[grade] }) + text(textX, y, cut(said, W - PAD - textX, LINE), LINE)
  }
  const reason = whyLines(why, W, y)
  return { body: body + reason.body, bottom: reason.bottom + 2 }
}

/** The testers of a task; in a tester's card, the work it tries and what it found. Null where there is neither. */
export const drawTrial = ({ run, now, trial: { rounds, trying } }: { run: CircuitRun; now: number; trial: TrialFacts }, look: Look, W: number, above: number): TrialSection | null => {
  if (!trying) return rounds.length ? drawRounds(rounds, { now, why: run.testWhy }, { W, above }, look) : null
  const { trial } = look.words
  const tried = trying.tried ? drawTried(trying.tried, { W, above }, trial) : null
  const found = drawFound(run.testFound, trying, { W, above: tried?.bottom ?? above }, trial)
  return found ? { ...found, body: (tried?.body ?? '') + found.body, zones: tried?.zones ?? [] } : tried
}
