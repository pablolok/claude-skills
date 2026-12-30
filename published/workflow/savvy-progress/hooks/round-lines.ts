// The lines every view shares: one for each round of the flow, and one for what ran outside it. A press opens and closes a
// line, and its chips or rows are under it while it is open. Pure: which lines are open, what each one says, how it is drawn.
import type { FlowCourse, LinePress } from '../types'
import type { CircuitRun, CircuitTask } from './circuit'
import type { Round, RoundsView } from './rounds'
import { isOpen as isAtWork } from './run-order'
import { BOARD_COLOR, COLOR, MINUTE_MS, cut, num, rect, text, tick, widthOf } from './sketch'
import type { Zone } from './zones'

export type LineWords = {
  round: (number: number, name?: string) => string
  tasks: (count: number) => string
  tasksDone: (done: number, all: number) => string
  outside: string
  agents: (count: number) => string
  /** What the button of a round's line, and of the other one, is called: `isOpen` is what the press makes it. */
  press: (isOpen: boolean, number: number, name?: string) => string
  pressOutside: (isOpen: boolean) => string
  /** The orchestrator's tally in the round under way, and with the flow finished: its parts, the first the last to go. */
  underWay: (number: number, done: number, tasks: number, allDone: number, all: number) => string[]
  finished: (rounds: number, done: number, all: number) => string[]
}

const named = (round: string, separator: string, name?: string): string => (name === undefined ? round : `${round}${separator}${name}`)

export const LINE_WORDS: Readonly<Record<'en' | 'it', LineWords>> = {
  en: {
    round: (number, name) => named(`Round ${number}`, ' · ', name),
    tasks: count => `${count} ${count === 1 ? 'task' : 'tasks'}`,
    tasksDone: (done, all) => `${done} of ${all}`,
    outside: 'Outside the flow',
    agents: count => `${count} ${count === 1 ? 'agent' : 'agents'}`,
    press: (isOpen, number, name) => named(`${isOpen ? 'Open' : 'Close'} round ${number}`, ': ', name),
    pressOutside: isOpen => `${isOpen ? 'Open' : 'Close'} what ran outside the flow`,
    underWay: (number, done, tasks, allDone, all) => [`Round ${number}`, `${done}/${tasks} delivered`, `${allDone}/${all} in all`],
    finished: (rounds, done, all) => [`${rounds} ${rounds === 1 ? 'round' : 'rounds'}`, `${done}/${all} delivered`],
  },
  it: {
    round: (number, name) => named(`Giro ${number}`, ' · ', name),
    tasks: count => `${count} ${count === 1 ? 'compito' : 'compiti'}`,
    tasksDone: (done, all) => `${done} di ${all}`,
    outside: 'Fuori dal flow',
    agents: count => `${count} ${count === 1 ? 'agente' : 'agenti'}`,
    press: (isOpen, number, name) => named(`${isOpen ? 'Apri' : 'Chiudi'} il giro ${number}`, ': ', name),
    pressOutside: isOpen => `${isOpen ? 'Apri' : 'Chiudi'} ciò che è fuori dal flow`,
    underWay: (number, done, tasks, allDone, all) => [`Giro ${number}`, `${done}/${tasks} ${done === 1 ? 'consegnato' : 'consegnati'}`, `${allDone}/${all} in tutto`],
    finished: (rounds, done, all) => [`${rounds} ${rounds === 1 ? 'giro' : 'giri'}`, `${done}/${all} ${done === 1 ? 'consegnato' : 'consegnati'}`],
  },
}

/** A line, already in words, with the rows its chips are made of. */
export type FlowLine = {
  key: string
  title: string
  /** What stands at its right: the first is the last to go when there is no room. */
  figures: string[]
  labels: { open: string; close: string }
  /** None on a round nobody started, and on what is outside the flow but while some of it is at work. */
  mark?: Round<unknown, unknown>['state']
  isUnderWay: boolean
  isOutside: boolean
  isOpen: boolean
  /** When its round opened, and when it was last pressed. */
  openedAt?: number
  pressedAt?: number
  tasks: readonly CircuitTask[]
  runs: readonly CircuitRun[]
}

/** `tally` is what the orchestrator says of the rounds, none in a flow without them. */
export type FlowLines = { lines: FlowLine[]; tally?: string[] }
export const NO_LINES: FlowLines = { lines: [] }

/** The key of the line of what ran outside the flow. */
export const OUTSIDE = 'outside'

/** `52m`, `1h`, `1h 08m`; nothing under a minute. */
export const shortTime = (ms: number): string => {
  const minutes = Math.floor(ms / MINUTE_MS)
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60]
  if (!hours) return minutes ? `${minutes}m` : ''
  return `${hours}h${rest ? ` ${String(rest).padStart(2, '0')}m` : ''}`
}

const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0)

/** What the lines are made of beside the rounds: `outsideCost` is already in the panel's words, none when it is unknown. */
export type LinesState = { course: FlowCourse; presses: readonly LinePress[]; outsideCost?: string }

/** The flow's lines from the first round on, the one of what ran outside it last. The last round is open until a press says otherwise. */
export const linesOf = ({ rounds, outside }: RoundsView<CircuitTask, CircuitRun>, { course, presses, outsideCost }: LinesState, words: LineWords): FlowLines => {
  const pressOn = (key: string): LinePress | undefined => presses.find(p => p.line === key)
  const stateOf = (key: string, isOpenAlone: boolean): Pick<FlowLine, 'key' | 'isOpen' | 'pressedAt'> => {
    const press = pressOn(key)
    return { key, isOpen: press?.isOpen ?? isOpenAlone, ...(press ? { pressedAt: press.at } : {}) }
  }

  const lines = rounds.map((round): FlowLine => {
    const { number, name, state, isUnderWay, tasks, tasksDone, runs } = round
    const count = !tasks.length ? '' : isUnderWay || state === 'underWay' ? words.tasksDone(tasksDone, tasks.length) : words.tasks(tasks.length)
    return {
      ...stateOf(`round:${number}`, number === rounds.length), title: words.round(number, name), figures: [count, shortTime(round.ms)].filter(Boolean),
      labels: { open: words.press(true, number, name), close: words.press(false, number, name) },
      ...(runs.length ? { mark: state } : {}), isUnderWay, isOutside: false, openedAt: course.rounds[number - 1]?.openedAt, tasks, runs,
    }
  })
  if (outside.length) lines.push({
    ...stateOf(OUTSIDE, false), title: words.outside, figures: [words.agents(new Set(outside.map(r => r.worker)).size), outsideCost ?? ''].filter(Boolean),
    labels: { open: words.pressOutside(true), close: words.pressOutside(false) },
    ...(outside.some(isAtWork) ? { mark: 'underWay' as const } : {}), isUnderWay: false, isOutside: true, tasks: [], runs: outside,
  })

  const last = rounds.at(-1)
  if (!last) return { lines }
  const [allDone, all] = [sum(rounds.map(r => r.tasksDone)), sum(rounds.map(r => r.tasks.length))]
  return { lines, tally: last.isUnderWay ? words.underWay(last.number, last.tasksDone, last.tasks.length, allDone, all) : words.finished(rounds.length, allDone, all) }
}

/** The presses with one more: the last on each line alone counts. */
export const withPress = (presses: readonly LinePress[], press: LinePress): LinePress[] => [...presses.filter(p => p.line !== press.line), press]

/** The lines to open, and what to open instead, in turn, when that is too much to draw: the ones pressed longest ago go
 * first, then the last round, but what was opened after everything else is the last to go, or its press would do nothing. */
export const openingsOf = (lines: readonly FlowLine[]): ReadonlySet<string>[] => {
  const open = lines.filter(l => l.isOpen)
  const pressed = open.filter(l => l.pressedAt !== undefined).sort((a, b) => (a.pressedAt ?? 0) - (b.pressedAt ?? 0))
  const alone = open.filter(l => l.pressedAt === undefined)
  const isPressLater = alone.some(l => (l.openedAt ?? 0) < (pressed.at(-1)?.pressedAt ?? 0))
  const order = isPressLater ? [...pressed.slice(0, -1), ...alone, ...pressed.slice(-1)] : [...pressed, ...alone]
  return [...order.map((_, i) => new Set(order.slice(i).map(l => l.key))), new Set<string>()]
}

/** The line that folded by itself when the last round opened, and when; none when a press had already decided for it. */
export const foldingOf = (lines: readonly FlowLine[]): { line: string; at: number } | undefined => {
  const [before, last] = lines.filter(l => !l.isOutside).slice(-2)
  return before && before.pressedAt === undefined && last?.openedAt !== undefined ? { line: before.key, at: last.openedAt } : undefined
}

// ---------------------------------------------------------------------------
// Drawing.

export const LINE_H = 24
const MIDDLE = LINE_H / 2
const BASELINE = 16
const ARROW_X = 12
const MARK_X = 28
const MARK_W = 18
const PAD = 8
const TITLE = { size: 12, isBold: true }

const edgeOf = ({ isOutside, mark }: FlowLine): string =>
  isOutside ? COLOR.dashed : mark === 'failed' ? BOARD_COLOR.failed : mark === 'delivered' ? COLOR.delivered : BOARD_COLOR.idle

const box = (line: FlowLine, w: number, fill: string, more = ''): string =>
  rect(0, 0, w, LINE_H, fill, ` rx="6" stroke="${edgeOf(line)}"${line.isOutside ? ' stroke-dasharray="4 3"' : ''}${more}`)

const arrow = (isOpen: boolean): string =>
  `<path d="${isOpen ? `M${ARROW_X - 4} ${MIDDLE - 2.5}h8l-4 5.500z` : `M${ARROW_X - 2.5} ${MIDDLE - 4}v8l5.500-4z`}" fill="${COLOR.soft}"/>`

const MARKS: Record<NonNullable<FlowLine['mark']>, string> = {
  delivered: tick(MARK_X, MIDDLE),
  failed: `<path d="M${MARK_X - 4} ${MIDDLE - 4}l8 8M${MARK_X + 4} ${MIDDLE - 4}l-8 8" fill="none" stroke="${BOARD_COLOR.failed}" stroke-width="1.800"/>`,
  underWay: `<circle cx="${MARK_X}" cy="${MIDDLE}" r="4.500" fill="none" stroke="${BOARD_COLOR.pin}" stroke-width="1.800"/>`,
}

/** As many of `parts` as fit in `room`, whole, the last ones left out first: half a number would be another number. */
export const fitting = (parts: readonly string[], room: number): string => {
  let count = parts.length
  while (count && widthOf(parts.slice(0, count).join(' · ')) > room) count--
  return parts.slice(0, count).join(' · ')
}

/** A line `w` wide, from its own top left corner. Its title keeps its room: the figures go before it is cut. */
export const lineMarkup = (line: FlowLine, isOpen: boolean, w: number): string => {
  const x = MARK_X - PAD + (line.mark ? MARK_W : 0)
  const room = w - x - PAD
  const figures = fitting(line.figures, room - widthOf(line.title, TITLE) - PAD)
  const ink = line.isOutside ? BOARD_COLOR.quiet : line.isUnderWay ? BOARD_COLOR.pin : BOARD_COLOR.strong
  return box(line, w, line.isOutside ? BOARD_COLOR.board : BOARD_COLOR.plannedChip) + arrow(isOpen) + (line.mark ? MARKS[line.mark] : '')
    + text(x, BASELINE, cut(line.title, room, TITLE), { ...TITLE, fill: ink })
    + text(w - PAD, BASELINE, figures, { fill: line.isOutside ? BOARD_COLOR.quiet : BOARD_COLOR.text, end: 'end' })
}

/** The button over a line drawn at `x`, `y`. */
export const lineZone = ({ key, labels }: FlowLine, isOpen: boolean, { x, y, w }: { x: number; y: number; w: number }): Zone =>
  ({ key: `line:${key}`, opens: 'line', line: key, isOpen: !isOpen, label: isOpen ? labels.close : labels.open, x, y, w, h: LINE_H })

export const FOLD_SECONDS = 0.9
export const FOLD_STILL_CSS = '.sv-fold{animation:none}'

/** A round closing onto its line: the outline, four times as high, shrinks to it once. `seconds` of it are over. */
export const foldMarkup = (line: FlowLine, w: number, seconds: number): { markup: string; css: string } => ({
  markup: box(line, w, 'none', ' class="sv-fold" opacity="0" vector-effect="non-scaling-stroke"'),
  css: `.sv-fold{transform-box:fill-box;transform-origin:50% 0;animation:sv-fold ${FOLD_SECONDS}s ease-out ${num(-seconds)}s backwards}`
    + '@keyframes sv-fold{from{transform:scaleY(4);opacity:0}60%{opacity:1}to{transform:none;opacity:1}}',
})
