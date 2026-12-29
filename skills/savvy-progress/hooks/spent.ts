// What a backlog entry has cost: the time and the money since a flow named it, on top of what its register already said.
// Pure: the panel's rows and counters come in, the line the orchestrator copies into the entry comes out.
import type { EntryLog, EntryPoint, EntryWork, Spent } from '../types'
import { MINUTE_MS, lasted } from './sketch'
import { fmtCost } from './text'

const NOTHING: Spent = { ms: 0, usd: 0 }

/** The counters as they stand at `at`, and every run the panel holds. */
export type EntryReading = EntryPoint & { runs: readonly WorkSpan[] }

type WorkSpan = { startedAt: number; endedAt?: number }

/** The time from `from` to `to` with at least one run going. */
const timeAtWork = (runs: readonly WorkSpan[], from: number, to: number): number => {
  const stretches = runs.map(r => ({ start: r.startedAt, end: Math.min(r.endedAt ?? to, to) })).sort((a, b) => a.start - b.start)
  let ms = 0
  let reached = from
  for (const { start, end } of stretches) {
    ms += Math.max(0, end - Math.max(start, reached))
    reached = Math.max(reached, end)
  }
  return ms
}

/** The time with at least one of these runs going, those still open as they stand at `at`: hours with nobody at work are not in it. */
export const workTime = (runs: readonly WorkSpan[], at: number): number =>
  timeAtWork(runs.map(r => ({ startedAt: r.startedAt, endedAt: r.endedAt ?? Math.max(at, r.startedAt) })), -Infinity, Infinity)

export const spentSince = (since: EntryPoint, reading: EntryReading): Spent => ({
  ms: timeAtWork(reading.runs, since.at, reading.at),
  usd: Object.entries(reading.codexUsd).reduce((sum, [session, usd]) => sum + Math.max(0, usd - (since.codexUsd[session] ?? 0)),
    Math.max(0, reading.claudeUsd - since.claudeUsd)),
})

/** The point `reading` stands at. A Codex session's total only grows, so one the reading lacks keeps what it had reached. */
const pointAt = (reading: EntryReading, reached: EntryPoint['codexUsd'] = {}): EntryPoint => ({
  at: reading.at,
  claudeUsd: reading.claudeUsd,
  codexUsd: Object.entries(reading.codexUsd).reduce((all, [session, usd]) => ({ ...all, [session]: Math.max(usd, all[session] ?? 0) }), reached),
})

/** The work with what was spent up to `reading` added in: the rows it was read from can go. */
export const settled = (work: EntryWork, reading: EntryReading): EntryWork => {
  const { ms, usd } = spentSince(work.since, reading)
  return { ...work, added: { ms: work.added.ms + ms, usd: work.added.usd + usd }, since: pointAt(reading, work.since.codexUsd) }
}

const cost = (usd: number): string => fmtCost(usd).replace(/^(\$\d+)\.0$/, '$1')

export const formatSpent = ({ ms, usd }: Spent, sign = ''): string => `${sign}${lasted(ms)} · ${sign}${cost(usd)}`

const NOT_WRITTEN = /^[—–-]?$/
const WRITTEN = /^(?:(\d+) h(?: (\d+) min)?|(\d+) min|< 1 min) · \$(\d+(?:\.\d+)?)$/

/** A `Spent` field read back: nothing where there is none, undefined where it is no time and cost. */
export const spentFrom = (field: string | undefined): Spent | undefined => {
  const text = (field ?? '').trim().replace(/\s+/g, ' ')
  if (NOT_WRITTEN.test(text)) return NOTHING
  const [, hours = 0, past = 0, minutes = past, usd] = WRITTEN.exec(text) ?? []
  return usd === undefined ? undefined : { ms: (Number(hours) * 60 + Number(minutes)) * MINUTE_MS, usd: Number(usd) }
}

const totalSpent = ({ before, added }: EntryWork): Spent | undefined =>
  'unread' in before ? undefined : { ms: before.ms + added.ms, usd: before.usd + added.usd }

export const entryCost = (work: EntryWork): string | undefined => {
  const total = totalSpent(work)
  return total && cost(total.usd)
}

/** The answer's line for a settled work; none when it added nothing. */
const lineFor = (work: EntryWork, total: Spent | undefined): string | undefined => {
  const { id, before, added } = work
  if (!added.ms && !added.usd) return undefined
  if (total) return `spent: ${id} "${formatSpent(total)}"`
  if ('unread' in before) return `spent: ${id} "${formatSpent(added, '+')}" (${before.unread}, total since the entry was named: add it to the entry's own)`
}

export const spentLine = (work: EntryWork): string | undefined => lineFor(work, totalSpent(work))

type EntryName = Pick<EntryWork, 'id' | 'project'>

// Windows takes a path in any case; elsewhere no two projects differ by case alone.
export const isSameEntry = (a: EntryName, b: EntryName): boolean => a.id === b.id && a.project.toLowerCase() === b.project.toLowerCase()

export const entriesOf = (log: EntryLog | null): EntryWork[] => (log ? [...(log.current ? [log.current] : []), ...log.left] : [])

/** A `progress` call: the entry it names, what the register says of one not in the log yet, and whether it starts a flow (whose
 * rows are then new) or finishes one. */
export type EntryCall = { entry?: EntryName & { phase?: string }; before?: EntryWork['before']; isNew: boolean; isFinished: boolean }

/** The log after `call`, and the lines its answer gains: of an entry left, one whose phase changed or whose flow is over. */
export const followed = (log: EntryLog | null, { entry, before, isNew, isFinished }: EntryCall, reading: EntryReading): { log: EntryLog | null; lines: string[]; display?: { phase?: string; cost?: string } } => {
  const current = log?.current
  const kept = current && (entry ? isSameEntry(current, entry) : !isNew) ? current : undefined
  const closed = current && !kept ? settled(current, reading) : undefined
  const earlier = entry && log?.left.find(work => isSameEntry(work, entry))

  // The time an entry was left is not its own: one named again goes on from now.
  const point = pointAt(reading, earlier?.since.codexUsd)
  const begun = entry && { ...entry, before: before ?? { unread: 'register not read' }, added: NOTHING, since: point }
  const work = kept ? (isNew ? settled(kept, reading) : kept) : earlier ? { ...earlier, since: point } : begun
  const now = work && { ...work, ...(entry?.phase === undefined ? {} : { phase: entry.phase }) }

  const isNextPhase = kept !== undefined && now?.phase !== kept.phase
  const measured = now && settled(now, reading)
  const total = measured && totalSpent(measured)
  const lines = [closed && spentLine(closed), measured && (isFinished || isNextPhase) && lineFor(measured, total)].flatMap(line => line || [])
  const display = measured && { phase: measured.phase, cost: total && cost(total.usd) }
  const left = [...(log?.left ?? []).filter(each => each !== earlier), ...(closed ? [closed] : [])]
  return { log: isFinished || !(now || left.length) ? null : { ...(now ? { current: now } : {}), left }, lines, ...(display ? { display } : {}) }
}
