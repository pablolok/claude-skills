import { commandName } from './shell'
import type { Recorded, RecordedTask, Runs, RunSample, Size } from '../types'
import { sizeFrom } from './size'
import type { ActionKind, OpenAction, RelayAction, RelayMark, Trail, TrailFile, TrailItem, TrailSpan } from './trail'

export { commandName } from './shell'

const SAMPLES_KEPT = 20

/** False for a task that was only ever stopped, which has no time and no cost. */
export const isFinished = (sample: RunSample): boolean => sample.rounds > 0

export const durationsOf = (runs: Runs): Record<string, number[]> =>
  Object.fromEntries(Object.entries(runs).map(([tier, samples]) => [tier, samples.filter(isFinished).map(sample => sample.ms)]))

type FinishedRun = { title: string; tier: string; ms: number; endedAt: number; size?: Size }
type PastDurations = { durations: Record<string, number[]>; ownDurations: Record<string, number[]>; sizeDurations?: Partial<Record<Size, number[]>> }

/** How long past tasks took, each in one of the two: `ownDurations` are this flow's, recorded or only finished, the last to end
 * last. Those of both that had a size are in `sizeDurations` too. */
export const flowDurations = (runs: Runs, tasks: Recorded['tasks'], finished: readonly FinishedRun[]): PastDurations => {
  const recorded = Object.fromEntries(Object.entries(tasks).filter(([, task]) => isFinished(task.sample)))
  const own = new Map(Object.entries(recorded).map(([title, { tier, sample }]): [string, Omit<FinishedRun, 'title'>] => [title, { tier, ms: sample.ms, endedAt: sample.at, size: sample.size }]))
  for (const { title, tier, ms, endedAt, size } of finished) {
    const known = own.get(title)
    // A recorded task has all its rounds in its sample.
    own.set(title, Object.hasOwn(recorded, title) && known ? { ...known, endedAt: Math.max(known.endedAt, endedAt) }
      : { tier, ms: (known?.ms ?? 0) + ms, endedAt: Math.max(known?.endedAt ?? 0, endedAt), size })
  }
  const samples = Object.values(recorded).map(task => task.sample)
  const others = Object.fromEntries(Object.entries(runs).map(([tier, all]) => [tier, all.filter(s => !samples.some(sample => isSameSample(s, sample)))]))
  const ownDurations: Record<string, number[]> = {}
  for (const { tier, ms } of [...own.values()].sort((a, b) => a.endedAt - b.endedAt)) ownDurations[tier] = [...(ownDurations[tier] ?? []), ms]
  const sizeDurations: Partial<Record<Size, number[]>> = {}
  for (const { size, ms } of [...Object.values(others).flat().filter(isFinished), ...own.values()]) if (size) sizeDurations[size] = [...(sizeDurations[size] ?? []), ms]
  return { durations: durationsOf(others), ownDurations, ...(Object.keys(sizeDurations).length ? { sizeDurations } : {}) }
}

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0

const isSample = (value: unknown): value is RunSample => isObject(value) && typeof value.model === 'string' &&
  [value.at, value.ms, value.usd, value.rounds, value.sentBack].every(isTime)

/** A sample is good for its time whatever the fields it may lack say. */
const withKnownFields = ({ size, isPriced, stopped, ...sample }: RunSample): RunSample => {
  const known = sizeFrom(size)
  return { ...sample, ...(known ? { size: known } : {}), ...(isPriced === true ? { isPriced } : {}),
    ...(Number.isInteger(stopped) && Number(stopped) > 0 ? { stopped } : {}) }
}

/** The store's value read as runs; what is no sample is left out. */
export const runsFrom = (value: unknown): Runs => isObject(value)
  ? Object.fromEntries(Object.entries(value).map(([tier, samples]) => [tier, Array.isArray(samples) ? samples.filter(isSample).map(withKnownFields) : []])) : {}

const isSameSample = (a: RunSample, b: RunSample): boolean => a.at === b.at && a.ms === b.ms && a.usd === b.usd &&
  a.model === b.model && a.rounds === b.rounds && a.sentBack === b.sentBack && a.size === b.size

/** The runs with a task's sample in, in place of the one its earlier attempts left. */
export const withSample = (runs: Runs, tier: string, sample: RunSample, earlier?: Pick<RecordedTask, 'tier' | 'sample'>): Runs => {
  const held = earlier ? runs[earlier.tier] ?? [] : []
  // One only: two tasks stopped at one moment have samples that are the same.
  const place = earlier ? held.findIndex(s => isSameSample(s, earlier.sample)) : -1
  const kept = earlier ? { ...runs, [earlier.tier]: held.filter((_, i) => i !== place) } : runs
  return { ...kept, [tier]: [...(kept[tier] ?? []), sample].slice(-SAMPLES_KEPT) }
}

/** A run that is over. `usd` is Claude's part, `codexUsd` what its Codex sessions gained in it; `isPriced` when they are all it cost. */
export type EndedRun = Pick<RunSample, 'ms' | 'usd' | 'model' | 'sentBack' | 'size'> & {
  id: string
  tier: string
  endedAt: number
  isStopped: boolean
  codexUsd: number
  isPriced: boolean
}

/** Whether the run is in the task's record already. One counted as stopped that then finished is not. */
export const isCounted = (task: RecordedTask, { id, isStopped }: Pick<EndedRun, 'id' | 'isStopped'>): boolean =>
  task.runs.includes(id) && (isStopped || !Object.hasOwn(task.stops ?? {}, id))

/** The task's sample with one more finished run in it. `codexUsd` is what Codex cost in the run. */
const finishedAfter = (before: RunSample | undefined, run: EndedRun, codexUsd: number, stopped: number): RunSample => {
  const done = before && isFinished(before) ? before : undefined
  const usd = run.usd + codexUsd
  const size = run.size ?? before?.size
  return { at: done?.at ?? run.endedAt, ms: (done?.ms ?? 0) + run.ms, usd: (done?.usd ?? 0) + usd, model: run.model,
    rounds: (done?.rounds ?? 0) + 1, sentBack: (done?.sentBack ?? 0) + run.sentBack, ...(size ? { size } : {}),
    ...(run.isPriced && usd > 0 && (!done || done.isPriced) ? { isPriced: true } : {}), ...(stopped > 0 ? { stopped } : {}) }
}

const stoppedAfter = (before: RunSample | undefined, { endedAt, model }: EndedRun): RunSample =>
  ({ ...(before ?? { at: endedAt, ms: 0, usd: 0, model, rounds: 0, sentBack: 0 }), stopped: (before?.stopped ?? 0) + 1 })

/** A task's record after a run of it that is over: the sample to store, and the one whose place it takes. */
export const recordedAfter = (known: RecordedTask | undefined, run: EndedRun): { task: RecordedTask; tier: string; sample: RunSample; earlier?: RecordedTask } => {
  // A stop is the tier's it happened in. The rest of a task goes with it to another tier.
  const earlier = known && (known.tier === run.tier || (isFinished(known.sample) && !run.isStopped)) ? known : undefined
  const { [run.id]: countedAtStop, ...otherStops } = known?.stops ?? {}
  const sample = run.isStopped ? stoppedAfter(earlier?.sample, run)
    : finishedAfter(earlier?.sample, run, run.codexUsd + (countedAtStop ?? 0), (earlier?.sample.stopped ?? 0) - (countedAtStop === undefined ? 0 : 1))
  const stops = run.isStopped ? { ...otherStops, [run.id]: run.codexUsd } : otherStops
  const counted = { runs: [...new Set([...(known?.runs ?? []), run.id])], ...(Object.keys(stops).length ? { stops } : {}) }
  const isApart = !earlier && known !== undefined && isFinished(known.sample)
  return { tier: run.tier, sample, ...(earlier ? { earlier } : {}),
    task: isApart ? { tier: known.tier, sample: known.sample, ...counted } : { tier: run.tier, sample, ...counted } }
}

export type Token = OpenAction | undefined
export const EMPTY_TRAIL: Trail = { spans: [], files: [], commands: [], last: [] }

const kindOf = (tool: string): ActionKind | undefined =>
  ['Read', 'Grep', 'Glob', 'NotebookRead'].includes(tool) ? 'read' :
  ['Edit', 'Write', 'NotebookEdit'].includes(tool) ? 'edit' :
  ['Bash', 'PowerShell'].includes(tool) ? 'cmd' : undefined

const shortPath = (path: string): string => path.split(/[\\/]/).filter(Boolean).slice(-2).join('/')

const ITEMS_KEPT = 3

const spanItems = (input: readonly TrailItem[], otherItems = 0): Pick<TrailSpan, 'items' | 'otherItems'> => {
  const kept = new Map<string, TrailItem>()
  for (const item of input) {
    const previous = kept.get(item.name)
    if (previous) {
      // How its last call ended: the red tests of two runs of one suite do not add up.
      const outcome = item.outcome ?? previous.outcome
      kept.set(item.name, { ...previous, count: previous.count + item.count, ...(outcome === undefined ? {} : { outcome }) })
    } else if (kept.size < ITEMS_KEPT) kept.set(item.name, item)
    else otherItems++
  }
  return { ...(kept.size ? { items: [...kept.values()] } : {}), ...(otherItems ? { otherItems } : {}) }
}

const joinedSpan = (left: TrailSpan, right: TrailSpan, to: number): TrailSpan => {
  if (left.kind !== right.kind) return { ...left, to }
  return { kind: left.kind, from: left.from, to,
    ...spanItems([...(left.items ?? []), ...(right.items ?? [])], (left.otherItems ?? 0) + (right.otherItems ?? 0)) }
}

function boundedSpans(input: TrailSpan[]): TrailSpan[] {
  // A relay's actions are read after they happened, so they do not come in order of time.
  const spans = input.slice().sort((a, b) => a.from - b.from)
  for (let i = 1; i < spans.length; i++) {
    const left = spans[i - 1], right = spans[i]
    if (left && right && left.kind === right.kind && left.to !== undefined && right.to !== undefined && right.from - left.to < 3000) {
      spans.splice(i - 1, 2, joinedSpan(left, right, Math.max(left.to, right.to))); i--
    }
  }
  while (spans.length > 120) {
    let best = -1, gap = Infinity
    for (let i = 1; i < spans.length; i++) {
      const left = spans[i - 1], right = spans[i]
      if (left && right && left.to !== undefined && right.to !== undefined && right.from - left.to < gap) { best = i; gap = right.from - left.to }
    }
    if (best < 0) { spans.shift(); continue }
    const left = spans[best - 1], right = spans[best]
    if (!left || !right || left.to === undefined || right.to === undefined) break
    spans.splice(best - 1, 2, joinedSpan(left, right, Math.max(left.to, right.to)))
  }
  return spans
}

const withFile = (trail: Trail, kind: ActionKind, path: string): Pick<Trail, 'files' | 'otherFiles'> => {
  const count: TrailFile = trail.files.find(f => f.path === path) ?? { path, reads: 0, edits: 0 }
  const touched = kind === 'read' ? { ...count, reads: count.reads + 1 } : { ...count, edits: count.edits + 1 }
  const files = trail.files.includes(count) ? trail.files.map(f => (f === count ? touched : f)) : [...trail.files, touched]
  if (files.length <= 40) return { files }
  const least = files.reduce((a, b) => (b.reads + b.edits < a.reads + a.edits ? b : a))
  return { files: files.filter(f => f !== least), otherFiles: (trail.otherFiles ?? 0) + 1 }
}

function opened(trail: Trail, { kind, what, paths }: Pick<OpenAction, 'kind' | 'what'> & { paths: string[] }, at: number): { trail: Trail; token: OpenAction } {
  const span = { kind, from: at }
  const names = kind === 'cmd' && what ? [what] : paths
  const next = paths.reduce((seen, path) => ({ ...seen, ...withFile(seen, kind, path) }), trail)
  let commands = trail.commands
  let outcomeIndex: number | undefined
  if (kind === 'cmd' && what) {
    const existing = commands.find(item => item.name === what)
    const outcomes = [...(existing?.outcomes ?? []), 'open' as const].slice(-12)
    outcomeIndex = outcomes.length - 1
    commands = [...commands.filter(item => item.name !== what), { name: what, outcomes }].slice(-12)
  }
  return { trail: { ...next, spans: boundedSpans([...trail.spans, { ...span, ...spanItems(names.map(name => ({ name, count: 1 }))) }]), commands, last: [...trail.last, { kind, what }].slice(-5) },
    token: { span, kind, what, ...(outcomeIndex === undefined ? {} : { outcomeIndex }) } }
}

export function began(trail: Trail, tool: string, input: Record<string, unknown>, at: number): { trail: Trail; token: Token } {
  const kind = kindOf(tool)
  if (!kind) return { trail, token: undefined }
  const value = input.file_path ?? input.notebook_path
  const path = ['Read', 'Edit', 'Write', 'NotebookEdit'].includes(tool) && typeof value === 'string' ? shortPath(value) : ''
  const what = kind === 'cmd' && typeof input.command === 'string' ? commandName(input.command) : path || tool
  return opened(trail, { kind, what, paths: path ? [path] : [] }, at)
}

export function ended(trail: Trail, token: Token, at: number, outcome: boolean | number): Trail {
  if (!token) return trail
  const index = trail.spans.findIndex(span => span.kind === token.span.kind && span.from === token.span.from && span.to === undefined
    && (!span.items || span.items[0]?.name === token.what))
  const started = trail.spans[index]
  if (!started) return trail
  const mark = typeof outcome === 'number' ? outcome : outcome ? 'fail' : 'ok'
  const spans = trail.spans.slice()
  spans[index] = { ...started, to: at, ...(started.kind === 'cmd' && started.items ? { items: started.items.map(item => ({ ...item, outcome: mark })) } : {}) }
  let occurrences = 0
  const commands = trail.commands.map(item => {
    if (token.kind !== 'cmd' || item.name !== token.what) return item
    const outcomes = item.outcomes.slice(), open = token.outcomeIndex !== undefined && outcomes[token.outcomeIndex] === 'open'
      ? token.outcomeIndex : outcomes.indexOf('open')
    if (open >= 0) {
      outcomes[open] = mark
      occurrences = outcomes.length - open
    }
    return { ...item, outcomes }
  })
  const last = trail.last.slice()
  if (mark !== 'ok') {
    // Both rows are in start order. Count back from the same command outcome, even if a newer call has already ended.
    const action = last.findLastIndex(item => {
      if (item.kind !== token.kind || item.what !== token.what) return false
      return typeof mark === 'number' && token.what ? --occurrences === 0 : !item.failed && item.red === undefined
    })
    const found = last[action]
    if (found) last[action] = typeof mark === 'number' ? { kind: found.kind, what: found.what, red: mark } : { ...found, failed: true }
  }
  return { ...trail, spans: boundedSpans(spans), commands, last }
}

// The writer cuts a command here: the last word of one this long can be half a word.
const REPORTED_LENGTH = 300
const whole = (command: string): string => ([...command].length < REPORTED_LENGTH ? command : command.replace(/\S+$/, ''))

/** An action of a relay's status file, its command named and its paths cut at once: nothing else of them is kept. */
export const relayActionFrom = (value: unknown): RelayAction | undefined => {
  if (!isObject(value)) return undefined
  const { seq, kind, what, from, to, failed, red } = value
  if (!isTime(seq) || !isTime(from) || !(to === undefined || isTime(to) && to >= from) || !(failed === undefined || typeof failed === 'boolean')) return undefined
  const mark = kind === 'cmd' && typeof red === 'number' && Number.isInteger(red) && red > 0 ? { red } : failed ? { failed } : {}
  const times = { seq, from, ...(to === undefined ? {} : { to }), ...mark }
  if (kind === 'cmd' && typeof what === 'string') return { ...times, kind, what: commandName(whole(what)), paths: [] }
  if (kind !== 'edit' || !Array.isArray(what) || !what.every((path): path is string => typeof path === 'string' && !/[\x00-\x1f\x7f]/.test(path))) return undefined
  const paths = [...new Set(what.map(shortPath).filter(Boolean))]
  return { ...times, kind, what: paths[0] ?? 'Edit', paths }
}

const NOT_READ: RelayMark = { seq: 0, open: [] }

/** A relay's trail with the actions of one Codex session it does not hold yet; the same trail when there are none. */
export function relayed(trail: Trail, session: string, status: { state: string; updatedAt: number; actions?: RelayAction[] }): Trail {
  const mark = trail.relayed?.[session] ?? NOT_READ
  const actions = status.actions ?? []
  let next = trail
  let { seq, open } = mark
  const close = (closed: RelayMark['open'][number], at: number, outcome: boolean | number): void => {
    next = ended(next, closed.action, Math.max(at, closed.action.span.from), outcome)
    open = open.filter(o => o !== closed)
  }
  for (const action of actions) {
    if (action.seq > seq) {
      const start = opened(next, action, action.from)
      seq = action.seq
      next = start.trail
      open = [...open, { seq, action: start.token }]
    }
    const started = open.find(o => o.seq === action.seq)
    if (started && action.to !== undefined) close(started, action.to, action.red ?? (action.failed === true))
  }
  // The end of these will never be read: the file no longer lists them, or the session is over.
  const oldest = actions[0]
  if (oldest) for (const lost of open.filter(o => o.seq < oldest.seq)) close(lost, oldest.from, false)
  if (status.state !== 'running') for (const left of open) close(left, status.updatedAt, status.state === 'failed')
  return seq === mark.seq && open === mark.open ? trail : { ...next, relayed: { ...next.relayed, [session]: { seq, open } } }
}
