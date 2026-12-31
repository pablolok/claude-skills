// The worker's card: what it is doing now, how its time went and what comes next, the files, the commands and the
// messages. Pure, as the circuit: the panel hands it rows already put into words, colors and figures, what the worker
// did, and the time.
import type { Size } from '../types'
import { boardOf } from './circuit'
import type { CircuitRun, CircuitTask, CircuitWords } from './circuit'
import { currentOf, inOrder, isOpen, lettersOf, linksOf, stepsOf } from './crew'
import { forecast } from './forecast'
import type { Durations, SizeDurations, Slot } from './forecast'
import { nameOf, PHASE_NAME, smallStops } from './phases'
import type { EntryPath } from './phases'
import { costWithPercent, saidWithShare, SHARE_WORDS, windowLabels } from './plan-share'
import type { FamilyShare, ShareWords } from './plan-share'
import { afterYesOf, COLOR, coversMarkup, cut, dashedBar, endingOf, entranceOf, eventsOf, forecastAt, isWithinLimit, joinPixels, lasted, MINUTE_MS, num, pill, pillWidth, rect, shownAt, text, tick, TIME_WORDS, widthOf, wrapped, YES_COLOR } from './sketch'
import type { Actors, Cover, Entrance, Layers, SketchLook, TextLook, TimeWords } from './sketch'
import { answerIn, drawTrial, TRIAL_WORDS, trialIn } from './tester-section'
import type { TrialFacts, TrialWords } from './tester-section'
import { FONT, plainText, xml } from './text'
import { KIND_COLOR, timelineHover } from './timeline-popup'
import type { Stretch, TimelineHover, TimelineLane, TimelineWords } from './timeline-popup'
import type { ActionKind, CommandOutcome, Trail, TrailAction, TrailCommand, TrailFile } from './trail'
import type { Zone } from './zones'

export type CardWords = TimeWords & TimelineWords & ShareWords & {
  /** What the worker is doing, after its letter. */
  doing: Record<ActionKind, string>
  stopped: string
  finished: string
  since: (time: string) => string
  ago: (time: string) => string
  remaining: (time: string) => string
  noTrail: string
  codex: string
  phase: string
  place: (place: number, all: number) => string
  steps: string
  stepName: (place: number) => string
  stepNow: (note: string) => string
  stepsBefore: (count: number) => string
  stepsLeft: (count: number) => string
  stepsUndone: (count: number) => string
  stepsSkipped: (count: number) => string
  time: string
  tokens: string
  context: string
  links: string
  uses: string
  serves: string
  timeline: string
  earlier: (count: number) => string
  next: (title: string) => string
  alsoWaits: (tasks: string[]) => string
  startsAfter: (task: number) => string
  free: string
  files: string
  biggerIs: string
  others: (count: number) => string
  testMark: string
  errorMark: string
  trial: TrialWords
}

const listed = (items: string[], and: string): string => (items.length > 1 ? `${items.slice(0, -1).join(', ')} ${and} ${items[items.length - 1]}` : items.join(''))

/** The card's own words; the rest are the circuit's. */
export const CARD_WORDS: Readonly<Record<'en' | 'it', CardWords>> = {
  en: {
    ...TIME_WORDS.en, ...SHARE_WORDS.en, doing: { read: 'is reading a file', edit: 'is writing a file', cmd: 'is running a command' }, stopped: 'has stopped', finished: 'has delivered',
    since: time => `for ${time}`, ago: time => `${time} ago`, remaining: time => `in ${time}`, kinds: { read: 'reads', edit: 'writes', cmd: 'commands', think: 'thinks' },
    noTrail: 'No record of what it did', codex: 'It works in Codex: what it does there is not seen here',
    phase: 'Phase', place: (place, all) => `${place} of ${all}`, steps: 'Steps', time: 'Time', tokens: 'Tokens', context: 'Context', links: 'Links', uses: 'Uses the work of', serves: 'Is needed by',
    stepName: n => `Step ${n}`, stepNow: note => `now: ${note}`, stepsBefore: n => `${n} steps before`,
    stepsLeft: n => `${n} more ${n === 1 ? 'step' : 'steps'}`, stepsUndone: n => `${n} ${n === 1 ? 'step' : 'steps'} not done`, stepsSkipped: n => `${n} ${n === 1 ? 'step' : 'steps'} skipped`,
    timeline: 'Timeline', earlier: n => `${n} earlier ${n === 1 ? 'task' : 'tasks'}`, next: title => `after this: ${title}`,
    alsoWaits: tasks => `also waits for ${listed(tasks, 'and')}`, startsAfter: n => `starts once ${n} succeeds`, free: 'Then it is free to take another task',
    files: 'What it worked on', biggerIs: 'bigger = worked on it more', edits: n => `${n} ${n === 1 ? 'edit' : 'edits'}`, reads: n => `${n} ${n === 1 ? 'read' : 'reads'}`,
    others: n => `${n} more ${n === 1 ? 'file' : 'files'}`,
    redTests: n => `${n} ${n === 1 ? 'red test' : 'red tests'}`, testMark: 'red tests, how many', errorMark: 'error: failed to start or halted',
    timelineAlt: 'Timeline details', fromTime: time => `from ${time}`, trial: TRIAL_WORDS.en, lessThanMinute: 'less than a minute', calls: n => `${n} calls`, commandError: 'error', commandOk: 'ok',
  },
  it: {
    ...TIME_WORDS.it, ...SHARE_WORDS.it, doing: { read: 'legge un file', edit: 'scrive un file', cmd: 'esegue un comando' }, stopped: 'si è fermato', finished: 'ha consegnato',
    since: time => `da ${time}`, ago: time => `${time} fa`, remaining: time => `tra ${time}`, kinds: { read: 'legge', edit: 'scrive', cmd: 'comandi', think: 'ragiona' },
    noTrail: 'Non c\'è traccia di quello che ha fatto', codex: 'Lavora in Codex: da qui non si vede cosa fa',
    phase: 'Fase', place: (place, all) => `${place} di ${all}`, steps: 'Passi', time: 'Tempo', tokens: 'Token', context: 'Contesto', links: 'Collegamenti', uses: 'Usa il lavoro di', serves: 'Serve a',
    stepName: n => `Passo ${n}`, stepNow: note => `ora: ${note}`, stepsBefore: n => `${n} passi prima`,
    stepsLeft: n => `ancora ${n} ${n === 1 ? 'passo' : 'passi'}`, stepsUndone: n => `${n} ${n === 1 ? 'passo non fatto' : 'passi non fatti'}`, stepsSkipped: n => `${n} ${n === 1 ? 'passo saltato' : 'passi saltati'}`,
    timeline: 'Linea del tempo', earlier: n => `${n} ${n === 1 ? 'compito' : 'compiti'} prima`, next: title => `dopo di lui: ${title}`,
    alsoWaits: tasks => `aspetta anche ${listed(tasks, 'e')}`, startsAfter: n => `parte quando il ${n} riesce`, free: 'Poi è libero: può prendere un altro compito',
    files: 'Su cosa ha lavorato', biggerIs: 'più grande = ci ha lavorato di più', edits: n => `${n} ${n === 1 ? 'modifica' : 'modifiche'}`, reads: n => `${n} ${n === 1 ? 'lettura' : 'letture'}`,
    others: n => `${n === 1 ? 'un altro file' : `altri ${n} file`}`,
    redTests: n => `${n} ${n === 1 ? 'test rosso' : 'test rossi'}`, testMark: 'test rossi, quanti', errorMark: 'errore: non partito o interrotto',
    timelineAlt: 'Dettagli della linea del tempo', fromTime: time => `dalle ${time}`, trial: TRIAL_WORDS.it, lessThanMinute: 'meno di un minuto', calls: n => `${n} esecuzioni`, commandError: 'errore', commandOk: 'ok',
  },
}

export type CardInput = {
  /** Whose card, as in `CircuitRun`. */
  worker: string
  /** The start of the run it is about; with none, the worker's current one. */
  startedAt?: number
  tasks: CircuitTask[]
  runs: CircuitRun[]
  durations: Durations
  /** How long this flow's own tasks took; none of them is in `durations`. */
  ownDurations?: Durations
  /** Of the tasks of both, those that had a size, by size. */
  sizeDurations?: SizeDurations
  /** Those of the runs that are not the flow's: they say nothing of its times. */
  outside?: ReadonlySet<CircuitRun>
  /** What the worker of a run did, when it was remembered; its runs may share one trail. */
  trailOf: (run: CircuitRun) => Trail | undefined
  /** The phases of the backlog entry a run's flow works on; none for a run outside the flow. */
  phasesOf?: (run: CircuitRun) => EntryPath | undefined
  /** The figures of the run the card shows, as the list writes them; a missing one is left out. */
  numbers: { tokens?: string; cost?: string; context?: string }
  /** What that cost took of its worker's plan; undefined while it is not known. */
  share?: FamilyShare
  /** Where the pressed chip was, for the worker to come from there. */
  openedFrom?: { x: number; y: number }
}

export type CardLook = SketchLook & { words: CircuitWords & CardWords }

const EDGE = 8
const PAD = 16
const HEADING = { size: 12, isBold: true, fill: COLOR.strong }
const LABEL = { size: 10.5, fill: COLOR.quiet }
const LINE = { size: 11.5 }
const CODE = { size: 10, isMono: true }

// ---------------------------------------------------------------------------
// What the card says, before any drawing.

// A shorter gap between two actions is not drawn as thinking.
const THINK_MS = 3000

/** A run's time from its start to `until`, without holes; empty when nothing of what it did is known. */
export const stretchesOf = (run: CircuitRun, trail: Trail | undefined, until: number): Stretch[] => {
  const live = isOpen(run)
  const end = Math.max(run.startedAt, live ? until : run.endedAt ?? run.startedAt)
  const all: Stretch[] = []
  let at = run.startedAt
  for (const span of [...(trail?.spans ?? [])].sort((a, b) => a.from - b.from)) {
    const [from, to] = [Math.min(end, Math.max(at, span.from)), Math.min(end, span.to ?? end)]
    if (to <= from) continue
    const last = all.at(-1)
    const isThinking = from - at >= THINK_MS
    if (isThinking) all.push({ kind: 'think', from: at, to: from })
    else if (last) last.to = from
    all.push({ ...span, from: isThinking || last ? from : at, to, ...(live && span.to === undefined ? { runningSince: span.from } : {}) })
    at = to
  }
  const last = all.at(-1)
  if (last && end - at >= THINK_MS) all.push({ kind: 'think', from: at, to: end, ...(live ? { runningSince: at } : {}) })
  else if (last) last.to = end
  return all
}

const touched = (f: TrailFile): number => f.reads + f.edits
const OUTCOMES_KEPT = 12

/** What a worker did over all its runs: the files most touched first, a command's outcomes in order. */
export const mergedTrail = (trails: Trail[]): { files: TrailFile[]; otherFiles: number; commands: TrailCommand[] } => {
  const files = new Map<string, TrailFile>()
  const commands = new Map<string, TrailCommand>()
  for (const f of trails.flatMap(t => t.files)) {
    const known = files.get(f.path)
    files.set(f.path, { path: f.path, reads: f.reads + (known?.reads ?? 0), edits: f.edits + (known?.edits ?? 0) })
  }
  for (const c of trails.flatMap(t => t.commands)) commands.set(c.name, { name: c.name, outcomes: [...(commands.get(c.name)?.outcomes ?? []), ...c.outcomes].slice(-OUTCOMES_KEPT) })
  return { files: [...files.values()].filter(f => touched(f) > 0).sort((a, b) => touched(b) - touched(a)), commands: [...commands.values()],
    otherFiles: trails.reduce((sum, t) => sum + (t.otherFiles ?? 0), 0) }
}

type Lane = { title: string; runs: CircuitRun[]; current: CircuitRun }
type Next = { title: string; why: string; slot: Slot | null }
type Facts = {
  run: CircuitRun
  own: CircuitRun[]
  letter: string
  /** Its place in the plan. */
  n?: number
  size?: Size
  trail: Trail | undefined
  title: string
  usesWorkOf: string[]
  servesTo: string[]
  lanes: Lane[]
  /** When it ends, as an estimate. */
  estimate?: Slot
  nexts: Next[]
  trial: TrialFacts
  /** It holds its task still: nobody else took it. */
  isHolder: boolean
  now: number
}

const factsOf = (input: CardInput, look: CardLook, at: number): Facts | null => {
  const { tasks, runs, worker, startedAt } = input
  const own = inOrder(runs.filter(r => r.worker === worker))
  const current = currentOf(own)
  const run = startedAt === undefined ? current : own.findLast(r => r.startedAt === startedAt)
  if (!run) return null
  const trails = own.map(input.trailOf)
  const now = shownAt(at, [...eventsOf(runs), ...trails.flatMap(t => t?.spans ?? []).flatMap(s => (s.to === undefined ? [s.from] : [s.from, s.to]))])
  const flowRuns = runs.filter(r => !input.outside?.has(r))
  const seen = forecast(tasks, flowRuns, input.durations, forecastAt(flowRuns, at), input.ownDurations, input.sizeDurations)
  const links = linksOf(tasks)
  const index = tasks.findIndex(t => t.key === run.key)
  const n = index < 0 ? undefined : index + 1
  const nameOf = (k: number): string => `${k} · ${tasks[k - 1]?.title ?? ''}`
  const stateOf = (k: number): CircuitRun | undefined => currentOf(inOrder(runs.filter(r => r.key === tasks[k - 1]?.key)))
  const servesTo = n === undefined ? [] : tasks.flatMap((_, i) => (links[i]?.includes(n) ? [i + 1] : []))
  const isHolder = n === undefined || stateOf(n) === run
  const slot = n === undefined ? undefined : seen.slots[n - 1]

  const lanes = new Map<string, Lane>()
  for (const r of own) {
    const runsOfKey = [...(lanes.get(r.key)?.runs ?? []), r]
    lanes.set(r.key, { title: r.title, runs: runsOfKey, current: currentOf(runsOfKey) ?? r })
  }
  // The tasks that wait for this one, with what else holds them back.
  const nexts = !isHolder ? [] : servesTo.filter(k => !stateOf(k)).map((k): Next => {
    const others = (links[k - 1] ?? []).filter(d => d !== n && stateOf(d)?.state !== 'done')
    const why = others.length ? look.words.alsoWaits(others.map(String)) : run.state === 'failed' && n ? look.words.startsAfter(n) : ''
    return { title: tasks[k - 1]?.title ?? '', why, slot: seen.slots[k - 1] ?? null }
  })
  const letters = lettersOf(runs)
  // The last actions are those of the run its worker is at now.
  const known = trails[own.indexOf(run)]
  const trail = known && run !== current ? { ...known, last: [] } : known
  return {
    run, own, n, size: tasks[index]?.size, now, nexts, isHolder, letter: letters.get(worker) ?? '', trial: trialIn(run, runs, tasks, letters), trail, title: tasks[index]?.title ?? run.title,
    usesWorkOf: (links[index] ?? []).map(nameOf), servesTo: servesTo.map(nameOf), lanes: [...lanes.values()],
    ...(slot?.isEstimate && isHolder ? { estimate: { ...slot, from: isOpen(run) ? now : slot.from } } : {}),
  }
}

// ---------------------------------------------------------------------------
// Drawing. A section takes the bottom of the one above and answers its own, or null when it has nothing to say.
// `covers` hide the pieces that come in one by one, `said` is what the alternative text adds for it.

type Section = { body: string; bottom: number; covers?: Cover[]; timeline?: TimelineLane[]; said?: string; zones?: Zone[] } | null
type Sheet = { W: number; look: CardLook; facts: Facts }

const isCodex = (run: CircuitRun): boolean => run.figure.startsWith('codex-')
const toneOf = (run: CircuitRun): string => (run.isStill ? COLOR.gold : run.state === 'failed' ? COLOR.failed : run.state === 'done' ? COLOR.done : run.color)
const LINES_SHOWN = 5

const screenLine = (a: TrailAction, words: CardWords, room: number): { line: string; face: TextLook } => {
  const line = a.kind === 'cmd' ? `$ ${a.what}` : `${words.kinds[a.kind]} ${a.what}`
  if (a.red !== undefined) {
    const count = words.redTests(a.red)
    const suffix = ` · ${count}`
    const face = { ...CODE, size: CODE.size * Math.min(1, room / widthOf(count, CODE)), fill: COLOR.redTests }
    const command = cut(line, room - widthOf(suffix, face), face)
    return { line: command ? command + suffix : count, face }
  }
  if (a.failed) return { line: cut(`✗ ${line}`, room, CODE), face: { ...CODE, fill: COLOR.failed } }
  return { line: cut(line, room, CODE), face: { ...CODE, fill: a.kind === 'cmd' ? COLOR.gold : a.kind === 'edit' ? COLOR.done : COLOR.soft } }
}

/** The screen with the last actions; `actors` is what moves on it. */
const drawScreen = ({ look: { words }, facts: { run, trail, trial } }: Sheet, x: number, y: number, w: number): { body: string; covers: Cover[]; actors: string } => {
  const actions = (trail?.last ?? []).slice(-LINES_SHOWN)
  const doing = actions.at(-1)
  const answer = answerIn(trial, words)
  const subject = answer?.word ?? (isOpen(run) ? doing?.what ?? run.note : run.note)
  let body = rect(x, y, w, 116, COLOR.screen, ` rx="6" stroke="${COLOR.frame}"`) + rect(x, y, w, 16, COLOR.screenBar, ' rx="6"')
    + [COLOR.failed, COLOR.gold, COLOR.done].map((fill, i) => `<circle cx="${num(x + 10 + i * 8)}" cy="${y + 8}" r="2.500" fill="${fill}"/>`).join('')
    + text(x + 36, y + 11.5, cut(subject, w - 42, { size: 9, isMono: true }), { size: 9, isMono: true, fill: answer?.tone ?? COLOR.quiet })
    + rect(x + w / 2 - 7, y + 116, 14, 10, COLOR.frame) + rect(x + w / 2 - 29, y + 125, 58, 4, COLOR.frame, ' rx="2"')
  actions.forEach((a, i) => {
    const { line, face } = screenLine(a, words, w - 18)
    body += text(x + 10, y + 34 + i * 16, line, face)
  })
  const covers = actions.map((_, i): Cover => ({ x: x + 4, y: y + 23 + i * 16, w: w - 8, h: 16, fill: COLOR.screen, delay: .3 + i * .25 }))
  if (!trail) wrapped(isCodex(run) ? words.codex : words.noTrail, w - 20, 5, LABEL).forEach((line, i) => { body += text(x + 10, y + 36 + i * 16, line, LABEL) })
  const actors = run.state !== 'running' || !doing ? ''
    : doing.kind === 'read' ? rect(x + 4, y + 20, w - 8, 14, COLOR.model, ' class="wc-scan" opacity=".16"') : rect(x + 10, y + 104, 6, 9, COLOR.text, ' class="wc-cursor"')
  return { body, covers, actors }
}

const TITLE = { size: 14, isBold: true }

type Head = { body: string; bottom: number; covers: Cover[]; actorsAt: (entrance: Entrance, hasFigure: boolean) => string }

const drawHead = (sheet: Sheet, from: CardInput['openedFrom']): Head => {
  const { W, look: { words, figure }, facts: { run, letter, n, size, trail, title, now, trial } } = sheet
  const isStacked = W < 300
  const crabX = W < 400 ? 20 : 32
  const screenX = crabX + (W < 400 ? 124 : 144)
  const titles = wrapped(title, W - 40, 2, TITLE)
  const isWide = !isStacked && widthOf(titles[0] ?? '', TITLE) > screenX - 28
  const down = titles.length > 1 ? 24 : isWide ? 8 : 0
  const height = 190 + down + (isStacked ? 136 : 0)
  const answer = answerIn(trial, words)
  const tone = answer?.tone ?? toneOf(run)
  const isBusy = run.state === 'running'
  const plain = [n, run.tag].filter(Boolean).join(' · ')
  const sized = size ? `${plain} · ${size}` : plain
  const sizedW = widthOf(sized, { isBold: true })
  // The size takes only room that the tier and the model leave.
  const place = sizedW <= W * .45 && sizedW + 10 + widthOf(run.model) <= W - 42 ? sized : plain
  const placeW = Math.min(widthOf(place, { isBold: true }), W * .45)
  let body = rect(EDGE, EDGE, W - 2 * EDGE, height, COLOR.panel, ` rx="8" stroke="${xml(tone)}" stroke-width="1.500"`)
    + text(20, 28, cut(place, placeW, { isBold: true }), { isBold: true, fill: run.color })
    + text(W - 22, 28, cut(run.model, W - 42 - placeW - 10), { fill: COLOR.model, end: 'end' })
  titles.forEach((line, i) => { body += text(20, 46 + i * 18, line, { ...TITLE, fill: COLOR.strong }) })
  const screen = isStacked ? drawScreen(sheet, 20, 176 + down, W - 40) : drawScreen(sheet, screenX, 46 + down, W - 24 - screenX)

  // The figure comes from the chip that was pressed; then it bobs in its place while it works.
  const crabY = 74 + down
  const badgeX = crabX + 102
  body += screen.body + `<ellipse cx="${crabX + 56}" cy="${crabY + 90}" rx="58" ry="6" opacity=".35"/>`
  const actorsAt: Head['actorsAt'] = (entrance, hasFigure) => {
    const start = entrance.isOn ? ` style="--wc-x:${num(from ? from.x - crabX - 28 : 0)}px;--wc-y:${num(from ? from.y - crabY + 54 : 0)}px"` : ''
    const crab = hasFigure ? `<g transform="translate(${crabX},${crabY}) scale(3)">${joinPixels(figure(run.figure, isBusy))}</g>` : `<circle cx="${crabX + 45}" cy="${crabY + 48}" r="30" fill="${xml(run.color)}"/>`
    const sparks = isBusy ? [0, 1, 2].map(i => `<circle class="wc-spark" style="animation-delay:${i * .5}s" cx="${badgeX + 8}" cy="${crabY + 44 - i * 4}" r="2" fill="${xml(run.color)}"/>`).join('') : ''
    const badge = letter ? `<circle cx="${badgeX}" cy="${crabY + 84}" r="10" fill="${COLOR.strong}"/>`
      + text(badgeX, crabY + 88.5, letter, { size: letter.length > 1 ? 10 : 12, isBold: true, fill: COLOR.ink, end: 'middle' }) : ''
    // What a costume hangs above its crab stops under the title.
    return `<clipPath id="wc-under"><rect y="${50 + down}" width="${W}" height="${height}"/></clipPath>`
      + `<g${start}><g${entrance.attrs('wc-in')}><g${isBusy ? ' class="wc-bob"' : ''}><g clip-path="url(#wc-under)">${crab}</g></g></g></g>`
      + badge + sparks + screen.actors
  }

  const doing = trail?.spans.findLast(s => s.to === undefined)
  const kind = doing?.kind ?? trail?.last.at(-1)?.kind
  const verb = answer?.word ?? (run.isStill ? run.note : run.state === 'failed' ? words.stopped : run.state === 'done' ? words.finished : run.state === 'waiting' ? words.parked : kind ? words.doing[kind] : words.atWork)
  const time = run.isStill ? '' : isOpen(run) ? words.since(lasted(now - (isBusy && doing ? doing.from : run.startedAt))) : words.ago(lasted(now - (run.endedAt ?? run.startedAt)))
  const timeW = widthOf(time, LINE)
  const foot = EDGE + height - 10
  body += text(20, foot, cut(`${letter} ${verb}`, W - 42 - timeW - 8, LINE), { ...LINE, fill: isOpen(run) && !run.isStill && !answer ? COLOR.text : tone }) + text(W - 22, foot, time, { ...LINE, fill: COLOR.quiet, end: 'end' })
  return { body, bottom: EDGE + height, covers: screen.covers, actorsAt }
}

// Up to this many the stops may shorten the name beside them; more of them show only where it fits whole.
const PHASE_STOPS = 7
const PHASE_LINES = 2
// With less room than this beside the stops, a name that does not fit takes their place.
const PHASE_NAME_ROOM = 120

const drawPhase = ({ W, look: { words } }: Sheet, above: number, path: EntryPath | undefined): Section => {
  const current = path?.current
  const phase = current === undefined ? undefined : path?.stops[current]
  if (!path || current === undefined || !phase) return null
  const y = above + 24
  const x = PAD + widthOf(words.phase, HEADING) + 14
  const name = plainText(nameOf(phase))
  const line = smallStops({ stops: path.stops, current }, x, y - 4)
  const beside = W - PAD - line.right - 11
  const nameW = widthOf(name, PHASE_NAME)
  const hasStops = beside >= (path.stops.length <= PHASE_STOPS ? Math.min(PHASE_NAME_ROOM, nameW) : nameW)
  const place = words.place(current + 1, path.stops.length)
  const nameX = hasStops ? line.right + 11 : x + widthOf(place, { size: 12 }) + 12
  let body = text(PAD, y, words.phase, HEADING) + (hasStops ? line.markup : text(x, y, place, { size: 12, fill: COLOR.soft }))
    + text(nameX, y, cut(name, W - PAD - nameX, PHASE_NAME), PHASE_NAME)
  let bottom = y
  for (const said of wrapped(phase.about ?? '', W - 2 * PAD, PHASE_LINES, LINE)) {
    bottom += 17
    body += text(PAD, bottom, said, { ...LINE, fill: COLOR.soft })
  }
  return { body, bottom }
}

// Thinner than this the steps are one bar.
const STEP_MIN = 4

const drawStepBar = ({ W, look: { words }, facts: { run } }: Sheet, above: number): Section => {
  const steps = stepsOf(run)
  if (!steps) return null
  const { closed, total } = steps
  const y = above + 24
  const fill = run.state === 'failed' ? COLOR.failed : COLOR.done
  const x = PAD + widthOf(words.steps, HEADING) + 12
  let body = text(PAD, y, words.steps, HEADING) + text(x, y, cut([run.count, run.note].filter(Boolean).join(' · '), W - PAD - x, { size: 12 }), { size: 12, fill: COLOR.soft })
  const room = W - 2 * PAD
  const width = (room - (total - 1) * 5) / total
  if (width < STEP_MIN) body += rect(PAD, y + 9, room, 6, COLOR.track, ' rx="3"') + rect(PAD, y + 9, room * closed / total, 6, fill, ' rx="3"')
  else for (let i = 0; i < total; i++) {
    const left = PAD + i * (width + 5)
    body += rect(left, y + 9, width, 6, i < closed ? fill : COLOR.track, ' rx="3"')
    if (i === closed && isOpen(run)) body += rect(left, y + 9, width * .55, 6, run.color, ' class="wc-now" rx="3"')
  }
  return { body, bottom: y + 15 }
}

type StepRow = { mark: 'done' | 'current' | 'failed' | 'left'; name: string; time?: string; note?: string }
const CLOSED_STEPS_SHOWN = 8

const stepRows = ({ look: { words }, facts: { run, now } }: Sheet, closed: number, total: number): StepRow[] => {
  const log = run.stepLog ?? []
  const byIndex = new Map(log.map(step => [step.index, step]))
  const open = isOpen(run)
  const skipped = Math.min(run.stepSkipped ?? 0, total - closed)
  const planned = total - skipped
  const hasLast = closed < planned
  const last = hasLast ? byIndex.get(closed) : undefined
  const delivered = hasLast && run.state === 'done'
  const closedRows = closed + Number(delivered)
  const earlier = closedRows > CLOSED_STEPS_SHOWN ? closedRows - (CLOSED_STEPS_SHOWN - 1) : 0
  const rows: StepRow[] = []
  if (earlier) {
    const known = log.flatMap(step => step.index < earlier && step.endedAt !== undefined ? [Math.max(0, step.endedAt - step.startedAt)] : [])
    const time = known.length === earlier ? lasted(known.reduce((sum, duration) => sum + duration, 0)) : undefined
    rows.push({ mark: 'done', name: words.stepsBefore(earlier), time })
  }
  for (let index = earlier; index < closedRows; index++) {
    const step = byIndex.get(index)
    const end = delivered && index === closed ? run.endedAt : step?.endedAt
    rows.push({ mark: 'done', name: step?.name ?? words.stepName(index + 1), time: step && end !== undefined ? lasted(end - step.startedAt) : undefined })
  }
  if (hasLast && !delivered) {
    const end = open ? now : run.endedAt
    const time = last && end !== undefined ? lasted(end - last.startedAt) : undefined
    rows.push({ mark: open ? 'current' : 'failed', name: last?.name ?? words.stepName(closed + 1),
      time: open && time ? words.since(time) : time, note: open && last?.note !== last?.name ? last?.note : undefined })
  }
  const left = planned - closed - Number(hasLast)
  if (left) rows.push({ mark: 'left', name: open ? words.stepsLeft(left) : words.stepsUndone(left) })
  if (skipped) rows.push({ mark: 'left', name: words.stepsSkipped(skipped) })
  return rows
}

const stepMark = (mark: StepRow['mark'], x: number, y: number, color: string): string => {
  switch (mark) {
    case 'current': return `<circle cx="${x}" cy="${y}" r="6" fill="${COLOR.board}" stroke="${xml(color)}" stroke-width="2.5"/><circle class="wc-now" cx="${x}" cy="${y}" r="2.5" fill="${xml(color)}"/>`
    case 'done': return `<circle cx="${x}" cy="${y}" r="7" fill="${COLOR.delivered}"/><path d="M${x - 3} ${y}l2.2 2.4 4-4.5" fill="none" stroke="${COLOR.board}" stroke-width="1.7"/>`
    case 'failed': return `<circle cx="${x}" cy="${y}" r="7" fill="${COLOR.failed}"/><path d="M${x - 2.5} ${y - 2.5}l5 5m0-5-5 5" fill="none" stroke="${COLOR.board}" stroke-width="1.7"/>`
    case 'left': return `<circle cx="${x}" cy="${y}" r="6" fill="${COLOR.board}" stroke="${COLOR.dashed}" stroke-dasharray="3 3"/>`
  }
}

const STEP_ROW_HEIGHT = 23

// The font measure is approximate. Keep a wide glyph inside its own column in the host's actual font.
const stepLine = (x: number, y: number, room: number, label: string, face: TextLook): string => {
  const fitted = cut(label.replace(/\s+/g, ' '), room, face)
  if (!fitted) return ''
  const id = `wc-step-line-${num(y)}`
  return `<clipPath id="${id}"><rect x="${x}" width="${num(room)}" height="100%"/></clipPath>`
    + `<g clip-path="url(#${id})">${text(x, y, fitted, face)}</g>`
}

const drawSteps = (sheet: Sheet, above: number): Section => {
  const { W, look: { words }, facts: { run } } = sheet
  if (!run.stepLog?.length) return drawStepBar(sheet, above)
  const steps = stepsOf(run)
  if (!steps) return null
  const { closed, total } = steps
  const countX = PAD + widthOf(words.steps, HEADING) + 12
  const countFace = { size: 12, fill: COLOR.soft }
  let y = above + 26
  let body = text(PAD, y, words.steps, HEADING) + text(countX, y, cut(words.place(closed, total), W - PAD - countX, countFace), countFace)
  y += 20
  const dotX = PAD + 7, nameX = PAD + 24, right = W - PAD
  let links = '', marks = '', previousY: number | undefined
  for (const { mark, name, time, note } of stepRows(sheet, closed, total)) {
    const cy = y - 4
    const dashed = mark === 'left' ? ' stroke-dasharray="3 3"' : ''
    if (previousY !== undefined) links += `<path d="M${dotX} ${previousY}V${cy}" stroke="${dashed ? COLOR.dashed : COLOR.delivered}" stroke-width="2"${dashed}/>`
    marks += stepMark(mark, dotX, cy, run.color)
    previousY = cy

    const isCurrent = mark === 'current'
    const face = { ...LINE, isBold: isCurrent, fill: isCurrent ? COLOR.strong : mark === 'left' ? COLOR.planned : COLOR.text }
    const timeRoom = time ? widthOf(time, LINE) + 10 : 0
    body += stepLine(nameX, y, right - nameX - timeRoom, name, face)
    if (time) body += text(right, y, time, { ...LINE, fill: isCurrent ? run.color : COLOR.quiet, end: 'end' })
    if (note) {
      y += 16
      body += stepLine(nameX, y, right - nameX, words.stepNow(note), LABEL)
    }
    y += STEP_ROW_HEIGHT
  }
  return { body: body + links + marks, bottom: y - STEP_ROW_HEIGHT + 4 }
}

// A long figure is written smaller before it is cut.
const FIGURE_SIZES = [13.5, 12, 10.5]
const LEAST_FIGURE = 10.5
const figureSizeIn = (value: string, room: number): number | undefined => FIGURE_SIZES.find(size => widthOf(value, { size, isBold: true }) <= room)

type NumberTile = [label: string, value: string]
/** The cost with its share where the tile has the room for both, the cost alone where it has not. */
const costTile = (cost: string, share: FamilyShare | undefined, room: number, words: CardWords): { tile: NumberTile; said?: string } => {
  const label = share && windowLabels(words.cost, share.window, words).find(l => widthOf(l, LABEL) <= room)
  const value = costWithPercent(cost, share)
  return label && figureSizeIn(value, room) ? { tile: [label, value], said: `${words.cost} ${saidWithShare(cost, share, words)}` } : { tile: [words.cost, cost] }
}

const drawNumbers = ({ W, look: { words }, facts: { run, now } }: Sheet, above: number, { numbers, share }: Pick<CardInput, 'numbers' | 'share'>): Section => {
  const time = lasted((isOpen(run) ? now : run.endedAt ?? run.startedAt) - run.startedAt)
  const count = [time, numbers.tokens, numbers.cost, numbers.context].filter(Boolean).length
  const across = Math.min(count, W < 300 ? 2 : 4)
  const step = (W - 2 * PAD) / across
  const room = step - 6 - 16
  const cost = numbers.cost ? costTile(numbers.cost, share, room, words) : undefined
  const tiles = [[words.time, time], [words.tokens, numbers.tokens], ...(cost ? [cost.tile] : []), [words.context, numbers.context]].filter((t): t is NumberTile => !!t[1])
  const y = above + 19
  const body = tiles.map(([label, value], i) => {
    const [x, top] = [PAD + (i % across) * step, y + Math.floor(i / across) * 48]
    const size = figureSizeIn(value, room) ?? LEAST_FIGURE
    return rect(x, top, step - 6, 42, COLOR.tile, ' rx="6"') + text(x + 9, top + 16, cut(label, room, LABEL), LABEL)
      + text(x + 9, top + 33, cut(value, room, { size, isBold: true }), { size, isBold: true, fill: COLOR.strong })
  }).join('')
  return { body, bottom: y + Math.ceil(tiles.length / across) * 48 - 6, ...(cost?.said ? { said: cost.said } : {}) }
}

const LINKS_SHOWN = 3

const drawLinks = ({ W, look: { words }, facts: { usesWorkOf, servesTo } }: Sheet, above: number): Section => {
  const groups = [[words.uses, usesWorkOf], [words.serves, servesTo]].filter((g): g is [string, string[]] => g[1]!.length > 0)
  if (!groups.length) return null
  let y = above + 24
  let body = text(PAD, y, words.links, HEADING)
  const x = PAD + Math.max(widthOf(words.uses, LINE), widthOf(words.serves, LINE)) + 10
  for (const [label, all] of groups) {
    const names = all.length > LINKS_SHOWN ? [...all.slice(0, LINKS_SHOWN - 1), words.more(all.length - LINKS_SHOWN + 1)] : all
    names.forEach((name, i) => {
      y += 18
      body += (i ? '' : text(PAD, y, label, { ...LINE, fill: COLOR.quiet })) + text(x, y, cut(name, W - PAD - x, LINE), LINE)
    })
  }
  return { body, bottom: y + 2 }
}

const LANES_SHOWN = 6
const NEXT_SHOWN = 3
const LANE_H = 46
const BAR_Y = 21
const BAR_H = 14
const LETTER_W = 13

const envelope = (x: number, y: number, color: string): string =>
  `<g transform="translate(${num(x)},${num(y)})">${rect(0, 0, LETTER_W, 10, color, ` rx="1.500" stroke="${COLOR.ink}"`)}<path d="M1 1.500l5.500 4 5.500-4" fill="none" stroke="${COLOR.ink}"/></g>`

const drawLegend = (W: number, words: CardWords, after: number, y: number): { body: string; y: number } => {
  const kinds = (['read', 'edit', 'cmd', 'think'] as const).map(kind => ({ kind, w: 12 + widthOf(words.kinds[kind], LABEL) }))
  const all = kinds.reduce((sum, k) => sum + k.w, 0) + 9 * (kinds.length - 1)
  // Beside the title when there is room, else under it, on as many lines as it takes.
  const isBeside = after + 12 + all <= W - PAD
  let top = isBeside ? y : y + 17
  let x = isBeside ? W - PAD - all : PAD
  let body = ''
  for (const { kind, w } of kinds) {
    if (!isBeside && x > PAD && x + w > W - PAD) {
      x = PAD
      top += 15
    }
    body += rect(x, top - 8, 8, 8, KIND_COLOR[kind], ' rx="2"') + text(x + 12, top, words.kinds[kind], LABEL)
    x += w + 9
  }
  return { body, y: top }
}

type Scale = (time: number) => number

/** What a run did, on its bar: a path per kind, and the stretch under way on its own, since it pulses. */
const runBars = (run: CircuitRun, stretches: Stretch[], now: number, X: Scale, y: number): string => {
  const isLive = isOpen(run)
  const [from, to] = [run.startedAt, isLive ? now : run.endedAt ?? run.startedAt]
  const whole = (s: { from: number; to: number }, fill: string): string =>
    rect(X(s.from), y, Math.max(2, X(s.to) - X(s.from)), BAR_H, fill, `${isLive ? ' class="wc-now"' : ''} rx="2"`)
  // Nothing known of what it did: its time alone.
  if (!stretches.length) return whole({ from, to }, run.state === 'done' ? COLOR.delivered : run.state === 'failed' ? COLOR.failed : run.color)
  const live = isLive ? stretches.at(-1) : undefined
  const paths = new Map<Stretch['kind'], string>()
  for (const s of stretches) {
    if (s === live) continue
    const w = Math.max(.5, X(s.to) - X(s.from) - 3)
    paths.set(s.kind, `${paths.get(s.kind) ?? ''}M${num(X(s.from) + 1)} ${num(y + 1)}h${num(w)}v${BAR_H - 2}h-${num(w)}z`)
  }
  // The stroke rounds the corners.
  return [...paths].map(([kind, d]) => `<path d="${d}" fill="${KIND_COLOR[kind]}" stroke="${KIND_COLOR[kind]}" stroke-width="2" stroke-linejoin="round"/>`).join('')
    + (live ? whole(live, KIND_COLOR[live.kind]) : '')
}

/** Each start is a letter from the orchestrator, each end one back. One that would hide the last is left out. */
const laneLetters = (runs: CircuitRun[], X: Scale, right: number, y: number): string => {
  const letters = runs.flatMap(r => [{ at: r.startedAt, color: COLOR.letter as string },
    ...(isOpen(r) ? [] : [{ at: r.endedAt ?? r.startedAt, color: r.state === 'done' ? COLOR.done : COLOR.failed }])])
  let body = ''
  let free = -Infinity
  letters.forEach((letter, i) => {
    const isLast = i === letters.length - 1
    const x = Math.min(isLast ? Math.max(X(letter.at), free) : X(letter.at), right - LETTER_W - 1)
    if (x < free && !isLast) return
    body += envelope(x, y, letter.color)
    free = x + LETTER_W + 1
  })
  return body
}

const drawTimeline = ({ W, look, facts }: Sheet, above: number, trailOf: CardInput['trailOf'], hasSpans: boolean): Section => {
  const { words, clock } = look
  const { run, now, estimate } = facts
  const [x0, room] = [PAD, W - 2 * PAD]
  const lanes = facts.lanes.slice(-LANES_SHOWN)
  const nexts = facts.nexts.slice(0, NEXT_SHOWN)
  const isNowShown = isOpen(run) || !!estimate || nexts.some(n => n.slot)
  const times = lanes.flatMap(l => l.runs.flatMap(r => [r.startedAt, isOpen(r) ? now : r.endedAt ?? r.startedAt]))
  const slots = [estimate, ...nexts.map(n => n.slot)]
  const foreseen = slots.reduce((last, s) => Math.max(last, s?.to ?? 0), 0)
  const start = times.reduce((a, b) => Math.min(a, b), Infinity)
  const end = times.reduce((a, b) => Math.max(a, b), Math.max(foreseen, isNowShown ? now : 0))
  const X: Scale = time => x0 + (Math.max(0, time - start) / Math.max(MINUTE_MS, end - start)) * room

  let y = above + 24
  let body = text(PAD, y, words.timeline, HEADING)
  if (hasSpans && lanes.some(l => l.runs.some(r => trailOf(r)?.spans.length))) {
    const legend = drawLegend(W, words, PAD + widthOf(words.timeline, HEADING), y)
    body += legend.body
    y = legend.y
  }
  if (facts.lanes.length > lanes.length) {
    y += 18
    body += text(PAD, y, words.earlier(facts.lanes.length - lanes.length), LABEL)
  }
  y += 10
  const bars: number[] = []
  const covers: Cover[] = []
  const timeline: TimelineLane[] = []
  const track = (delay: number): string => {
    bars.push(y + BAR_Y)
    // The border of a dashed bar runs half a pixel out of it.
    covers.push({ x: x0, y: y + BAR_Y - .6, w: room + .6, h: BAR_H + 1.2, fill: COLOR.tile, delay, isWipe: true })
    return rect(x0, y + BAR_Y, room, BAR_H, COLOR.tile, ' rx="3"')
  }
  const foreseenBar = (from: number, to: number, color: string): string => {
    const w = Math.max(2, X(to) - X(from))
    return dashedBar(Math.min(X(from), x0 + room - w), y + BAR_Y, w, BAR_H, color)
  }
  const ending = endingOf(estimate, W, look)
  // What waits for the user's yes is violet, as in the Gantt.
  const colorOf = (slot: Slot, other: string): string => (afterYesOf(slot) === undefined ? other : YES_COLOR)
  const currentEnd = estimate && isOpen(run) ? `${ending} · ${words.remaining(lasted(estimate.to - now))}` : ending
  // That it is late is said where the whole title stays beside it.
  const lateEnd = `${words.overdue} · ${currentEnd}`
  const endBeside = (title: string): string => (estimate?.isLate && widthOf(title, LINE) + 16 + widthOf(lateEnd, LABEL) + 10 <= room ? lateEnd : currentEnd)

  lanes.forEach((lane, i) => {
    const { current } = lane
    const barY = y + BAR_Y
    const runs = lane.runs.map(r => ({ run: r, stretches: hasSpans ? stretchesOf(r, trailOf(r), now) : [] }))
    timeline.push({ y: barY, h: BAR_H, stretches: runs.flatMap(({ stretches }) =>
      stretches.map(s => ({ ...s, left: X(s.from), right: X(s.to) }))) })
    const label = current === run ? endBeside(lane.title) : ''
    const endW = label ? widthOf(label, LABEL) + 10 : 0
    body += (current.state === 'done' ? tick(x0 + 5, y + 11) : `<circle${isOpen(current) ? ' class="wc-now"' : ''} cx="${x0 + 5}" cy="${y + 11}" r="4" fill="${xml(toneOf(current))}"/>`)
      + text(x0 + 16, y + 15, cut(lane.title, room - 16 - endW, LINE), LINE) + text(W - PAD, y + 15, label, { ...LABEL, ...(estimate ? { fill: colorOf(estimate, LABEL.fill) } : {}), end: 'end' }) + track(.25 + i * .2)
      + runs.map(({ run, stretches }) => runBars(run, stretches, now, X, barY)).join('')
      + (estimate && current === run ? foreseenBar(estimate.from, estimate.to, colorOf(estimate, toneOf(run))) : '')
      + laneLetters(lane.runs, X, x0 + room, y + BAR_Y + 2)
    y += LANE_H
  })
  nexts.forEach((next, i) => {
    const label = endingOf(next.slot, W, look)
    const endW = label ? widthOf(label, LABEL) + 10 : 0
    const whyW = Math.min(widthOf(next.why, LABEL), (room - endW) * .5)
    const why = cut(next.why, whyW, LABEL)
    body += `<circle cx="${x0 + 5}" cy="${y + 11}" r="4.500" fill="none" stroke="${COLOR.quiet}" stroke-dasharray="2.500 2"/>`
      + text(x0 + 16, y + 15, cut(words.next(next.title), room - 16 - endW - (why ? whyW + 10 : 0), LINE), { ...LINE, fill: COLOR.soft })
      + text(W - PAD - endW, y + 15, why, { ...LABEL, end: 'end' }) + text(W - PAD, y + 15, label, { ...LABEL, ...(next.slot ? { fill: colorOf(next.slot, LABEL.fill) } : {}), end: 'end' })
    if (next.slot) body += track(1.1 + i * .1) + foreseenBar(next.slot.from, next.slot.to, colorOf(next.slot, COLOR.quiet))
    y += next.slot ? LANE_H : 20
  })

  // The present crosses the bars alone, never a title.
  if (isNowShown) body += `<path class="wc-present" d="${bars.map(top => `M${num(X(now))} ${num(top - 3)}v${BAR_H + 6}`).join('')}" stroke="#fff" stroke-width="1.500"/>`
  const small = { size: 10, fill: COLOR.quiet }
  const hasEnd = !isNowShown || foreseen > now
  // An end that waits for the yes has no time of the clock.
  const isEndKnown = !slots.some(s => s && s.to === end && afterYesOf(s) !== undefined)
  const last = hasEnd && isEndKnown ? clock(end) : ''
  const lastX = W - PAD - widthOf(last, small)
  let firstEnd = lastX - 6
  if (isNowShown) {
    const w = pillWidth(words.now)
    const x = Math.max(EDGE, Math.min(X(now) - w / 2, (last ? lastX - 4 : W - EDGE) - w))
    body += pill(x, y - 4, w, words.now)
    firstEnd = x - 4
  }
  body += text(W - PAD, y + 7, last, { ...small, end: 'end' })
  if (PAD + widthOf(clock(start), small) <= firstEnd) body += text(PAD, y + 7, clock(start), small)
  let bottom = y + 11
  const left = facts.nexts.length - nexts.length
  const closing = left ? words.more(left) : !nexts.length && isOpen(run) && facts.isHolder ? words.free : ''
  for (const line of wrapped(closing, room, 2)) {
    bottom += 16
    body += text(PAD, bottom, line, { fill: COLOR.quiet })
  }
  return { body, bottom, covers, timeline }
}

const TILE_MIN = 74
const FILE_ROWS = 3
type Tile = { name: string; weight: number; reads: number; edits: number; isRest?: boolean }

/** The files in rows, the most touched first; each row holds about its share of the work. */
const tileRows = (tiles: Tile[], across: number): Tile[][] => {
  const count = Math.min(FILE_ROWS, tiles.length, Math.max(2, Math.ceil(tiles.length / across)))
  const sum = tiles.reduce((n, t) => n + t.weight, 0)
  const rows: Tile[][] = []
  let [taken, i] = [0, 0]
  for (let r = 0; r < count; r++) {
    const row: Tile[] = []
    const below = count - r - 1
    while (i < tiles.length && row.length < across) {
      const isShareDone = row.length > 0 && taken >= (sum * (r + 1)) / count
      const left = tiles.length - i
      if (left <= below || (isShareDone && left <= below * across)) break
      const tile = tiles[i++]!
      row.push(tile)
      taken += tile.weight
    }
    rows.push(row)
  }
  return rows
}

const drawFiles = ({ W, look: { words } }: Sheet, above: number, files: TrailFile[], otherFiles: number): Section => {
  if (!files.length) return null
  const room = W - 2 * PAD
  const across = Math.max(1, Math.floor(room / TILE_MIN))
  const isAll = files.length <= across * FILE_ROWS && !otherFiles
  const kept = isAll ? files : files.slice(0, across * FILE_ROWS - 1)
  const rest = files.length - kept.length + otherFiles
  const tiles: Tile[] = [...kept.map(f => ({ name: f.path, weight: touched(f), reads: f.reads, edits: f.edits })),
    ...(rest ? [{ name: words.others(rest), weight: Math.min(...kept.map(touched)), reads: 0, edits: 0, isRest: true }] : [])]
  let y = above + 24
  let body = text(PAD, y, words.files, HEADING)
  const nameEnd = PAD + widthOf(words.files, HEADING)
  if (nameEnd + 10 + widthOf(words.biggerIs, LABEL) <= W - PAD) body += text(W - PAD, y, words.biggerIs, { ...LABEL, end: 'end' })
  y += 10
  const NAME = { size: 10.5, isBold: true }
  const covers: Cover[] = []
  tileRows(tiles, across).forEach((row, r) => {
    const height = r ? 40 : 50
    const weight = row.reduce((n, t) => n + t.weight, 0)
    const least = Math.min(TILE_MIN, room / row.length)
    let x = PAD
    for (const t of row) {
      const w = least + (room - row.length * least) * (weight ? t.weight / weight : 1 / row.length)
      const [inner, bar] = [w - 4 - 12, w - 16]
      const name = widthOf(t.name, NAME) <= inner ? t.name : t.isRest ? `+${rest}` : t.name.split('/').at(-1) ?? t.name
      const read = t.weight ? t.reads / (t.reads + t.edits || 1) : 0
      const details = [[t.edits ? words.edits(t.edits) : '', t.reads ? words.reads(t.reads) : ''].filter(Boolean).join(' · '), t.edits ? words.edits(t.edits) : '']
      covers.push({ x: x - 1, y: y - 1, w: w - 2, h: height + 2, fill: COLOR.board, delay: .5 + covers.length * .08 })
      body += rect(x, y, w - 4, height, t.isRest ? COLOR.tile : t.edits ? '#12382c' : '#14294a', ` rx="5" stroke="${t.isRest ? COLOR.frame : t.edits ? KIND_COLOR.edit : KIND_COLOR.read}"`)
        + (t.isRest ? '' : (read ? rect(x + 6, y + height - 9, bar * read, 4, KIND_COLOR.read, ' rx="2"') : '') + (read < 1 ? rect(x + 6 + bar * read, y + height - 9, bar * (1 - read), 4, KIND_COLOR.edit, ' rx="2"') : ''))
        + text(x + 7, y + 15, cut(name, inner, NAME), { ...NAME, fill: t.isRest ? COLOR.soft : COLOR.strong })
      if (!r) body += text(x + 7, y + 29, details.find(d => widthOf(d, { size: 9.5 }) <= inner) ?? '', { size: 9.5, fill: COLOR.soft })
      x += w
    }
    y += height + 4
  })
  return { body, bottom: y - 4, covers }
}

const COMMANDS_SHOWN = 12

const testRing = (x: number, y: number, label: string): string =>
  `<circle cx="${x}" cy="${y}" r="6" fill="none" stroke="${COLOR.redTests}" stroke-width="1.500"/>`
  + text(x, y + 3, label, { size: label.length > 1 ? 6.5 : 8.5, isBold: true, fill: COLOR.redTests, end: 'middle' })

const commandMark = (x: number, cy: number, outcome: CommandOutcome): string => {
  if (outcome === 'open') return `<circle class="wc-now" cx="${x}" cy="${cy}" r="5" fill="${COLOR.gold}"/>`
  if (typeof outcome === 'number') return testRing(x, cy, outcome > 9 ? '9+' : String(outcome))
  const ok = outcome === 'ok'
  return `<circle cx="${x}" cy="${cy}" r="5" fill="${ok ? COLOR.done : COLOR.failed}"/><path d="${ok ? `M${x - 2.5} ${cy}l2 2 3.200-3.800` : `M${x - 2} ${cy - 2}l4 4m0-4l-4 4`}" fill="none" stroke="${COLOR.ink}" stroke-width="1.400"/>`
}

const drawCommands = ({ W, look: { words } }: Sheet, above: number, commands: TrailCommand[]): Section => {
  const shown = commands.filter(c => c.outcomes.length).slice(-COMMANDS_SHOWN)
  if (!shown.length) return null
  const names = { size: 11, isMono: true }
  const x0 = Math.min(180, Math.round(W * .45))
  const most = Math.floor((W - PAD - x0 + 11) / 16)
  let y = above + 2
  let body = ''
  let hasRed = false, hasError = false
  for (const c of shown) {
    y += 18
    body += text(PAD, y, cut(`$ ${c.name}`, x0 - 12 - PAD, names), { ...names, fill: COLOR.gold })
    c.outcomes.slice(-most).forEach((outcome, i) => {
      body += commandMark(x0 + i * 16, y - 4, outcome)
      hasRed ||= typeof outcome === 'number'
      hasError ||= outcome === 'fail'
    })
  }
  if (hasRed || hasError) {
    const legend = { size: 10, fill: COLOR.quiet }
    const left = PAD + 6
    const labelOffset = 11
    let x = left
    y += 20
    if (hasRed) {
      body += testRing(x, y - 4, 'n') + text(x + labelOffset, y, words.testMark, legend)
      x += labelOffset + widthOf(words.testMark, legend) + 20
    }
    if (hasError) {
      if (x + labelOffset + widthOf(words.errorMark, legend) > W - PAD) {
        x = left
        y += 16
      }
      body += commandMark(x, y - 4, 'fail') + text(x + labelOffset, y, words.errorMark, legend)
    }
  }
  return { body, bottom: y + 2 }
}

// The circuit's own messages, of this worker alone.
const drawMessages = ({ W, look: { words }, facts: { own, letter } }: Sheet, above: number, tasks: CircuitTask[]): Section => {
  const { mail } = boardOf(tasks, own, words)
  if (!mail.length) return null
  let y = above + 24
  let body = text(PAD, y, words.messages, HEADING)
  const x = PAD + widthOf(`${words.lead} → ${letter}`, { isBold: true }) + 10
  for (const m of mail) {
    y += 18
    body += text(PAD, y, m.isReply ? `${letter} → ${words.lead}` : `${words.lead} → ${letter}`, { isBold: true, fill: m.isReply ? COLOR.gold : COLOR.model }) + text(x, y, cut(m.text, W - PAD - x), { fill: COLOR.soft })
  }
  return { body, bottom: y + 2 }
}

// The pulse of what is under way is not a movement: it says which bar or dot it is, below with them.
const PULSE_CSS = '.wc-now{animation:wc-now 1.6s ease-in-out infinite}@keyframes wc-now{50%{opacity:.45}}'
const MOTION_CSS = '.wc-bob{animation:wc-bob 1.1s ease-in-out infinite}@keyframes wc-bob{50%{transform:translateY(-3px)}}'
  + '.wc-scan{animation:wc-scan 4.5s ease-in-out infinite}@keyframes wc-scan{50%{transform:translateY(66px)}}'
  + '.wc-cursor{animation:wc-cursor 1s steps(2) infinite}@keyframes wc-cursor{50%{opacity:0}}'
  + '.wc-spark{animation:wc-spark 1.5s linear infinite both}@keyframes wc-spark{0%{opacity:0}20%{opacity:.9}100%{opacity:0;transform:translate(26px,-8px)}}'
const ENTRANCE_CSS = '.wc-in{animation:wc-in .7s cubic-bezier(.2,.8,.3,1) backwards}@keyframes wc-in{from{transform:translate(var(--wc-x),var(--wc-y)) scale(.3)}}'
const STILL_CSS = '@media (prefers-reduced-motion:reduce){*{animation:none!important}.wc-spark{display:none}}'

type Detail = { hasFigure: boolean; hasSpans: boolean }
const WHOLE: Detail = { hasFigure: true, hasSpans: true }
// What goes first when the source is too long.
const LESS: Detail[] = [{ hasFigure: false, hasSpans: true }, { hasFigure: false, hasSpans: false }]

const draw = (input: CardInput, facts: Facts, W: number, look: CardLook, { hasFigure, hasSpans }: Detail): Layers & { timeline: TimelineLane[]; zones: Zone[] } => {
  const { run, own, letter, title, size } = facts
  const { words } = look
  const sheet: Sheet = { W, look, facts }
  const did = mergedTrail([...new Set(own.flatMap(r => input.trailOf(r) ?? []))])
  const head = drawHead(sheet, input.openedFrom)
  let { body, bottom } = head
  const covers = [...head.covers]
  let timeline: TimelineLane[] = []
  const zones: Zone[] = []
  const said: string[] = []
  const sections: ((above: number) => Section)[] = [
    above => drawPhase(sheet, above, input.phasesOf?.(run)),
    above => drawSteps(sheet, above),
    above => drawTrial(facts, look, W, above),
    above => drawNumbers(sheet, above, input),
    above => drawLinks(sheet, above),
    above => drawTimeline(sheet, above, input.trailOf, hasSpans),
    above => drawFiles(sheet, above, did.files, did.otherFiles),
    above => drawCommands(sheet, above, did.commands),
    above => drawMessages(sheet, above, input.tasks),
  ]
  for (const section of sections) {
    const drawn = section(bottom)
    if (!drawn) continue
    body += drawn.body
    bottom = drawn.bottom
    covers.push(...(drawn.covers ?? []))
    if (drawn.timeline) timeline = drawn.timeline
    if (drawn.said) said.push(drawn.said)
    zones.push(...(drawn.zones ?? []))
  }
  const height = Math.ceil(bottom + 16)
  const svgOf = (css: string, inner: string, h = height): string =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" font-family="${FONT}">${css}${inner}</svg>`
  const source = svgOf(`<style>${PULSE_CSS}${STILL_CSS}</style>`, `${rect(0, 0, W, height, COLOR.board, ' rx="8"')}${body}`)
  const actorsAt = (gone: number): Actors => {
    const entrance = entranceOf(gone)
    // Past the entrance only the head moves: a new file or command below, which makes the card longer, leaves it be.
    const h = entrance.isOn ? height : head.bottom
    return { height: h, source: svgOf(`${look.css}<style>${MOTION_CSS}${entrance.isOn ? ENTRANCE_CSS : ''}${STILL_CSS}</style>`, coversMarkup(covers, entrance, 'wc-') + head.actorsAt(entrance, hasFigure), h) }
  }
  const state = answerIn(facts.trial, words)?.word ?? (run.isStill ? run.note : { running: words.atWork, waiting: words.parked, done: words.delivered, failed: words.failed }[run.state])
  return { source, actorsAt, height, timeline, zones, alt: [letter, title, size && words.sized(size), state, run.count, ...said].filter(Boolean).join(' · ') }
}

/** `zones` open the card of a tester, or of the worker whose work a tester tries. `startedAt` is that of the run it is about. */
export type WorkerCard = Layers & { hover?: TimelineHover; zones: Zone[]; startedAt: number }

/** A worker's card `W` wide; null for a worker that has no run. Too long, it drops the figure and then the
 * kinds of the timeline, never the whole. */
export const workerCard = (input: CardInput, W: number, look: CardLook, at: number): WorkerCard | null => {
  const facts = factsOf(input, look, at)
  if (!facts) return null
  let drawn = draw(input, facts, W, look, WHOLE)
  for (const detail of LESS) {
    if (isWithinLimit(drawn)) break
    drawn = draw(input, facts, W, look, detail)
  }
  const { timeline, ...rest } = drawn
  const layers = { ...rest, startedAt: facts.run.startedAt }
  const hover = timelineHover(timeline, W, look.words, look.clock)
  return hover ? { ...layers, hover } : layers
}
