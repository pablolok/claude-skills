// The popup of the Gantt's line of phases: what a press on a stop says of its phase, or of those folded at an end, and
// the buttons that open and close it. Pure, as the drawing it lies over.
import type { EntryPhase, EntrySize, PhasePress } from '../types'
import { nameOf, pathOf } from './phases'
import type { EntryWords, PhaseLine, Stand, Stopping } from './phases'
import { COLOR, cut, num, rect, text, widthOf, wrapped } from './sketch'
import type { TextLook, TimeWords } from './sketch'
import { plainText } from './text'
import type { Zone } from './zones'

export type PopupWords = {
  phaseState: Record<Stopping['state'], string>
  workersBusy: (count: number) => string
  tasksDelivered: (done: number, all: number) => string
  /** What the buttons are called: `isOpen` is what the press makes it. */
  pressPhase: (isOpen: boolean, phase: string) => string
  pressFold: (isOpen: boolean, end: 'before' | 'after', count: number) => string
}

export const POPUP_WORDS: Readonly<Record<'en' | 'it', PopupWords>> = {
  en: {
    phaseState: { done: 'done', verify: 'to verify', active: 'under way', planned: 'not started' },
    workersBusy: n => `${n} ${n === 1 ? 'worker' : 'workers'} at work`,
    tasksDelivered: (done, all) => `${done} of ${all} ${all === 1 ? 'task' : 'tasks'} delivered`,
    pressPhase: (isOpen, phase) => `${isOpen ? 'Open' : 'Close'} phase ${phase}`,
    pressFold: (isOpen, end, n) => `${isOpen ? 'Open' : 'Close'} the ${n} phases ${end === 'before' ? 'before' : 'after'} these`,
  },
  it: {
    phaseState: { done: 'fatta', verify: 'da verificare', active: 'in corso', planned: 'da iniziare' },
    workersBusy: n => `${n} worker al lavoro`,
    tasksDelivered: (done, all) => `${done} ${done === 1 ? 'compito' : 'compiti'} su ${all} ${done === 1 ? 'consegnato' : 'consegnati'}`,
    pressPhase: (isOpen, phase) => `${isOpen ? 'Apri' : 'Chiudi'} la fase ${phase}`,
    pressFold: (isOpen, end, n) => `${isOpen ? 'Apri' : 'Chiudi'} le ${n} fasi ${end === 'before' ? 'prima di' : 'dopo'} queste`,
  },
}

/** What the flow has done of the phase under way: its own work alone, not what ran outside it. */
export type PhaseWork = { atWork: number; delivered: number; tasks: number }

const TONE: Readonly<Record<Stopping['state'], string>> = { done: COLOR.done, verify: COLOR.verify, active: COLOR.model, planned: COLOR.planned }

const SIDE = 24
const CORNER = 8
const POINTER = 8
const PAD = 14
/** From the line of the names to the box; its pointer takes most of it. */
const DROP = 13
const FIRST_LINE = 22
const LINE_H = 17
const LAST_LINE = 13
const FOOT_GAP = 26
const TITLE = { size: 12.5, isBold: true, fill: COLOR.strong }
const STATE = { size: 11 }
const ABOUT = { size: 11.5 }
const FOOT = { size: 10.5, fill: COLOR.quiet }
const TITLE_LINES = 2
const ABOUT_LINES = 5
const FOOT_LINES = 2
const FOLD_SHOWN = 8

/** Lines of the box: `gap` is how far down the first is from the line above it, `size` stands before the states. */
type Block = { lines: string[]; look: TextLook; gap: number; states?: Stopping['state'][]; size?: EntrySize }
type Content = { tone: string; blocks: Block[]; alt: string }

/** The parts side by side where they fit, else one under another. */
const footOf = (parts: string[], room: number): string[] => {
  const whole = parts.join(' · ')
  return widthOf(whole, FOOT) <= room ? [whole].filter(Boolean) : parts.map(part => cut(part, room, FOOT))
}

const stateText = (state: Stopping['state'], words: PopupWords, size?: EntrySize): string => [size, words.phaseState[state]].filter(Boolean).join(' · ')
const roomBeside = (states: readonly Stopping['state'][], room: number, words: PopupWords, size?: EntrySize): number =>
  room - states.reduce((most, state) => Math.max(most, widthOf(stateText(state, words, size), STATE)), 0) - 10

type Words = PopupWords & EntryWords & Pick<TimeWords, 'sized'>

const phaseContent = (phase: Stopping, isUnderWay: boolean, work: PhaseWork, room: number, words: Words): Content => {
  const { state, size, about = '', note = '' } = phase
  const name = plainText(nameOf(phase))
  const parts = [work.atWork ? words.workersBusy(work.atWork) : '', work.tasks ? words.tasksDelivered(work.delivered, work.tasks) : ''].filter(Boolean)
  // With nothing more to say of it, the label is all there is to read.
  const title = wrapped(name, roomBeside([state], room, words, size), about ? TITLE_LINES : ABOUT_LINES, TITLE)
  const foot = isUnderWay ? footOf(parts, room) : wrapped(note, room, FOOT_LINES, FOOT)
  return { tone: TONE[state], alt: [name, size && words.sized(size), words.phaseState[state], about, isUnderWay ? parts.join(' · ') : note].filter(Boolean).join(' · '),
    blocks: [{ lines: title, look: TITLE, gap: FIRST_LINE, states: [state], size }, { lines: wrapped(about, room, ABOUT_LINES, ABOUT), look: ABOUT, gap: FIRST_LINE }, { lines: foot, look: FOOT, gap: FOOT_GAP }] }
}

const foldContent = (held: readonly Stopping[], room: number, words: PopupWords & EntryWords): Content => {
  const shown = held.slice(0, FOLD_SHOWN)
  const states = shown.map(p => p.state)
  const names = shown.map(p => plainText(nameOf(p)))
  const more = held.length > shown.length ? [words.moreActive(held.length - shown.length)] : []
  const nameRoom = roomBeside(states, room, words)
  return { tone: COLOR.dashed, alt: [...names.map((name, i) => `${name}: ${words.phaseState[states[i] ?? 'planned']}`), ...more].join(' · '),
    blocks: [{ lines: names.map(name => cut(name, nameRoom, ABOUT)), look: ABOUT, gap: FIRST_LINE, states }, { lines: more, look: FOOT, gap: LINE_H }] }
}

const isSame = (a: PhasePress, b: PhasePress): boolean => ('phase' in a ? 'phase' in b && a.phase === b.phase : 'fold' in b && a.fold === b.fold)

/** Whether what was pressed can still be on the line of these phases; an end folds or not by the panel's width. */
export const hasPressed = (phases: EntryPhase[], press: PhasePress): boolean => {
  const { stops } = pathOf({ phases })
  return 'phase' in press ? stops.some(p => p.name === press.phase) : stops.length > 0
}

type Box = { x: number; y: number; w: number; h: number }

/** The box, its pointer above it at `at`; near a corner, where the pointer cannot stand, it leans to reach. */
const boxMarkup = ({ x, y, w, h }: Box, at: number, tone: string): string => {
  const [right, bottom] = [x + w, y + h]
  const foot = Math.max(x + CORNER + POINTER, Math.min(right - CORNER - POINTER, at))
  const corner = (dx: number, dy: number): string => `a${CORNER} ${CORNER} 0 0 1 ${dx} ${dy}`
  return `<path d="M${x + CORNER} ${num(y)}H${num(foot - POINTER)}L${num(at)} ${num(y - POINTER)}L${num(foot + POINTER)} ${num(y)}H${right - CORNER}${corner(CORNER, CORNER)}`
    + `V${num(bottom - CORNER)}${corner(-CORNER, CORNER)}H${x + CORNER}${corner(-CORNER, -CORNER)}V${num(y + CORNER)}${corner(CORNER, -CORNER)}z" fill="${COLOR.panel}" stroke="${tone}" stroke-width="1.300"/>`
}

export type PhasePopup = { markup: string; box: Box; alt: string }

/** The popup of what was pressed, under its stop; none when that has no stop on the line. */
export const phasePopup = ({ stands, bottom, currentX }: PhaseLine, pressed: PhasePress, work: PhaseWork, W: number, words: Words): PhasePopup | undefined => {
  const stand = stands.find(s => isSame(s.press, pressed))
  const [phase] = stand?.held ?? []
  if (!stand || !phase) return undefined
  const [textX, textEnd] = [SIDE + PAD, W - SIDE - PAD]
  const { tone, blocks, alt } = 'phase' in pressed ? phaseContent(phase, stand.isUnderWay, work, textEnd - textX, words) : foldContent(stand.held, textEnd - textX, words)
  const top = bottom + DROP
  let y = top
  let written = ''
  for (const { lines, look, gap, states = [], size } of blocks) lines.forEach((line, i) => {
    y += i ? LINE_H : gap
    const state = states[i]
    written += text(textX, y, line, look) + (state ? text(textEnd, y, stateText(state, words, size), { ...STATE, fill: TONE[state], end: 'end' }) : '')
  })
  const box = { x: SIDE, y: top, w: W - 2 * SIDE, h: y + LAST_LINE - top }
  // The frame below has a pointer of its own, which would stand beside this one.
  const cover = currentX === undefined ? '' : rect(currentX - POINTER - 1, top - POINTER, 2 * POINTER + 2, POINTER, COLOR.board)
  return { markup: cover + boxMarkup(box, stand.x, tone) + written, box, alt }
}

const labelOf = ({ press, held }: Stand, isOpen: boolean, words: PopupWords): string => {
  const [phase] = held
  return 'fold' in press ? words.pressFold(isOpen, press.fold, held.length) : words.pressPhase(isOpen, phase ? plainText(nameOf(phase)) : press.phase)
}

const REACH = 8
const OVER_MARK = 14
const UNDER_NAME = 4

/** A button on each stop and on each end's pill, over its mark and its name, and one on the open popup. */
export const phaseZones = ({ stands, lineY, bottom }: PhaseLine, W: number, words: PopupWords, open?: { press: PhasePress; popup: PhasePopup }): Zone[] => {
  const top = lineY - OVER_MARK
  // Between two of them the buttons part halfway.
  const parting = (left: Stand | undefined, right: Stand | undefined): number => (!left ? 0 : !right ? W : (left.right + right.left) / 2)
  const buttons = stands.map((stand, i): Zone => {
    const { press, left, right } = stand
    const isOpen = !(open && isSame(press, open.press))
    // Whole pixels, so that two that touch do not overlap once rounded.
    const from = Math.round(Math.max(parting(stands[i - 1], stand), left - REACH))
    const to = Math.round(Math.min(parting(stand, stands[i + 1]), right + REACH))
    return { key: 'phase' in press ? `phase:${press.phase}` : `fold:${press.fold}`, opens: 'phase', press, isOpen, label: labelOf(stand, isOpen, words),
      x: from, y: top, w: to - from, h: bottom + UNDER_NAME - top }
  })
  const pressed = open && stands.find(s => isSame(s.press, open.press))
  return !open || !pressed ? buttons : [...buttons, { key: 'popup', opens: 'phase', press: open.press, isOpen: false, label: labelOf(pressed, false, words), ...open.popup.box }]
}
