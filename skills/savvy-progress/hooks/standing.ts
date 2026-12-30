// Savvy flow asked for once holds for the session. Pure: whether it is on, when the main session is reminded to open a flow
// for its next work, and the words of both; the hooks say what happened.
import type { PromptSubmitInput } from 'claude-code'

import type { Flow, FlowCourse, Reminders } from '../types'
import { rootPath } from './entry-board'

/** The name of a flow that nobody named. */
export const UNNAMED_FLOW = 'savvy-flow'

/** A flow the main session opened, and has not closed. One with no name and no tasks was opened by nobody: a worker launched
 * with no plan leaves it under the bar, or a late call after the close. */
export const isWorkOpen = (flow: Flow | null | undefined): boolean =>
  Boolean(flow && !flow.isFinished && (flow.title !== UNNAMED_FLOW || flow.tasks?.length))

/** `kept` is null until something decides it: in a session that never used savvy flow, or that an older version saved. There
 * a flow with a name, closed too, says that the user had asked for it. */
export const isStanding = (kept: boolean | null, flow: Flow | null | undefined): boolean =>
  kept ?? (isWorkOpen(flow) || Boolean(flow && flow.title !== UNNAMED_FLOW))

/** The flow before a `progress` call and after it. `isNew`: the call began another. */
type FlowChange = { before: Flow | null; after: Flow | null; isNew: boolean }

const opensWork = ({ before, after, isNew }: FlowChange): boolean => isWorkOpen(after) && (isNew || !isWorkOpen(before))

// Closed once more, a flow is no new close; one opened and closed by the same call is.
const closesWork = ({ before, after }: FlowChange): boolean =>
  Boolean(after?.isFinished) && ((before !== null && !before.isFinished) || after?.title !== before?.title)

/** What a `progress` call says of it: what it `asked` for in so many words, else on when it opens a flow. Any other call says
 * nothing, and what is kept stays. */
export const standingSaid = (asked: unknown, change: FlowChange): boolean | undefined =>
  typeof asked === 'boolean' ? asked : opensWork(change) || undefined

/** Whether a `progress` call leaves the last flow closed as it was, `merged` being what it would make of it: closing it once
 * more, a late count, a round with no work or a clean list open nothing. */
export const staysClosed = (flow: Flow | null, merged: Flow, { title, tasks }: { title?: string; tasks?: readonly unknown[] }): boolean =>
  Boolean(flow?.isFinished) && !isWorkOpen(merged) && (title === undefined || (merged.title === flow?.title && !tasks?.length))

/** The flow after a `progress` call with no title while savvy flow is on: `flow` before it, `merged` with it. One `putAway`
 * with the bar closes under its own name; with none, a close brings no flow. */
export const flowAfterUntitled = (flow: Flow | null, merged: Flow, putAway: Flow | null): Flow | null => {
  if (!merged.isFinished) return merged
  return putAway ? { ...merged, title: putAway.title } : flow && merged
}

// ---------------------------------------------------------------------------
// The reminder.

export const NOTHING_TOLD: Reminders = { edits: 0, isTold: false, isToldAhead: false, isCloseUntold: false }

/** `reminders` is the very one handed in when nothing changed. */
export type ReminderStep = { reminders: Reminders; isDue: boolean }

export const afterProgress = (reminders: Reminders, change: FlowChange): Reminders => {
  // What was told before this close was not about it.
  if (closesWork(change)) return { ...reminders, isCloseUntold: true, isToldAhead: false }
  return reminders.isCloseUntold && opensWork(change) ? { ...reminders, isCloseUntold: false } : reminders
}

// `isIdle` in the steps below: savvy flow is on and no flow is open.

/** A message of the user: the first one after a close brings the reminder, but when it was given just ahead of it. */
export const afterMessage = (reminders: Reminders, isIdle: boolean): ReminderStep => {
  const isTold = reminders.isToldAhead || (isIdle && reminders.isCloseUntold)
  return { isDue: isTold && !reminders.isToldAhead, reminders: { edits: 0, isTold, isToldAhead: false, isCloseUntold: reminders.isCloseUntold && !isTold } }
}

/** The session reads its story again, after a compaction or a resume. Between two messages the reminder goes with the next. */
export const afterReturn = (reminders: Reminders, isIdle: boolean, isMessageUnderWay: boolean): ReminderStep =>
  isIdle ? { isDue: true, reminders: { ...reminders, ...(isMessageUnderWay ? { isTold: true } : { isToldAhead: true }) } } : { isDue: false, reminders }

/** So many edits of one message are work that should have had a flow: a mend of a few lines takes fewer. */
const EDITS_OF_WORK = 4

/** A file edited, or a worker launched. */
export const afterWork = (reminders: Reminders, isIdle: boolean, work: 'edit' | 'worker'): ReminderStep => {
  if (!isIdle || reminders.isTold || reminders.isToldAhead) return { isDue: false, reminders }
  const edits = reminders.edits + (work === 'edit' ? 1 : 0)
  const isDue = work === 'worker' || edits >= EDITS_OF_WORK
  return { isDue, reminders: { ...reminders, edits, isTold: isDue } }
}

/** A message that was refused on its way in, `before` it the reminders stood so: it used nothing up. */
export const afterRefusal = (reminders: Reminders, before: Reminders): Reminders => ({ ...before, edits: before.edits + reminders.edits })

// The rest are other sessions, agents, plugins and schedules, or what the engine itself cannot tell.
const USER_ORIGINS: readonly string[] = ['composer', 'bridge', 'sdk', 'slack-ping']

/** A message in the user's own words; a slash command is none. */
export const isUserMessage = ({ isMeta, command, origin }: Pick<PromptSubmitInput, 'isMeta' | 'command'> & Partial<Pick<PromptSubmitInput, 'origin'>>): boolean =>
  !isMeta && !command && (origin === undefined || USER_ORIGINS.includes(origin.kind))

const DRIVE = /^[A-Za-z]:/
const ABSOLUTE = /^([A-Za-z]:)?[\\/]/

const partsOf = (path: string): string[] => rootPath(path).split('/').reduce<string[]>((parts, part) =>
  part === '..' ? parts.slice(0, -1) : part === '.' ? parts : [...parts, part], [])

/** Whether the file is in the folder. A relative path starts from it; where disks have letters the case says nothing. */
export const isInFolder = (folder: string, file: string): boolean => {
  const read = (path: string): string[] => partsOf(DRIVE.test(folder) ? path.toLowerCase() : path)
  const root = read(folder), own = read(ABSOLUTE.test(file) ? file : `${folder}/${file}`)
  return own.length > root.length && root.every((part, i) => part === own[i])
}

// ---------------------------------------------------------------------------
// What is said.

/** The last flow, closed. No `closedAt` in one an older version closed. */
export type ClosedFlow = { title: string; closedAt?: number }

export const closedFlowOf = (flow: Flow | null, course: FlowCourse | undefined): ClosedFlow | undefined =>
  flow?.isFinished ? { title: flow.title, ...(course?.finishedAt === undefined ? {} : { closedAt: course.finishedAt }) } : undefined

type StandingWords = {
  /** To the model alone. */
  reminder: string
  on: string
  noWork: string
  nextWork: string
  /** The bar's: the title at the end, where it is cut. */
  closed: (title: string, time: string) => string
  /** `time` is empty when it is not known. */
  last: (title: string, time: string) => string
}

export const STANDING_WORDS: Record<'en' | 'it', StandingWords> = {
  en: {
    reminder: 'savvy flow is on in this session and the panel has no flow open: for new work, or work still under way, open one with progress (title and entry now, the tasks once planned) before the next command. Not for a quick question or a mend of a few lines.',
    on: 'Savvy on',
    noWork: 'no work open',
    nextWork: 'the next work opens a new flow',
    closed: (title, time) => `closed ${time}: ${title}`,
    last: (title, time) => `last: ${title}${time && `, closed ${time}`}`,
  },
  it: {
    reminder: 'savvy flow è acceso in questa sessione e il pannello non ha nessun flusso aperto: per un lavoro nuovo, o ancora in corso, aprine uno con progress (titolo ed entry subito, i compiti una volta pianificati) prima del prossimo comando. Non per una domanda veloce o un ritocco di poche righe.',
    on: 'Savvy acceso',
    noWork: 'nessun lavoro aperto',
    nextWork: 'il prossimo lavoro apre un nuovo flusso',
    closed: (title, time) => `chiuso alle ${time}: ${title}`,
    last: (title, time) => `ultimo: ${title}${time && `, chiuso alle ${time}`}`,
  },
}

type Clock = (time: number) => string
const timeOf = ({ closedAt }: ClosedFlow, clock: Clock): string => (closedAt === undefined ? '' : clock(closedAt))

/** The bar above the prompt. */
export const barLine = (words: StandingWords, closed: ClosedFlow | undefined, clock: Clock): string => {
  const time = closed && timeOf(closed, clock)
  return `${words.on} · ${!closed ? words.noWork : time ? words.closed(closed.title, time) : words.last(closed.title, '')}`
}

/** The panel's header, a line or two. `cut` shortens a title to the room that the rest of its line leaves. */
export const headerLines = (words: StandingWords, closed: ClosedFlow | undefined, clock: Clock, cut: (title: string, rest: string) => string = title => title): string[] => {
  const headline = `${words.on} · ${words.nextWork}`
  if (!closed) return [headline]
  const time = timeOf(closed, clock)
  return [headline, words.last(cut(closed.title, words.last('', time)), time)]
}
