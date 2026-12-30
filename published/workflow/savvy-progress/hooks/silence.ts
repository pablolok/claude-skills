// How long a worker has given no sign of life, and what is told of one that has gone still. Pure: the hooks say when a sign
// was heard, the panel and the tools' answers read how long ago that was.
import type { AgentRun, CodexStatus } from '../types'
import { lasted, MINUTE_MS } from './sketch'
import { roundUnderWay } from './tester'

/** Nearly every wait of a worker on a command of its own is over within this time. */
export const STILL_AFTER_MS = 20 * MINUTE_MS

type SignedRow = Pick<AgentRun, 'agentId' | 'parentId' | 'signAt' | 'status'>

/** The rows after a sign of life of `agentId`, which is one of every worker above it too: it was waiting for that one. */
export const withSign = <Row extends SignedRow>(rows: Row[], agentId: string | undefined, at: number): Row[] => {
  const alive = new Set<string>()
  for (let id = agentId; id !== undefined && !alive.has(id); id = rows.find(a => a.agentId === id)?.parentId) alive.add(id)
  return rows.map(a => (a.status === 'running' && a.agentId !== undefined && alive.has(a.agentId) && (a.signAt === undefined || a.signAt < at)
    ? { ...a, signAt: at } : a))
}

/** What a Codex status says that is work. The writer stamps a new `updatedAt` each second also over a Codex that does
 * nothing, so the time of the file is no sign of life, and neither is the plan's usage. */
const codexMark = (name: string, { sessionId, state, action, totalTokenUsage: used, actions = [] }: CodexStatus): string => {
  const last = actions.at(-1)
  return JSON.stringify([name, sessionId, state, action, used.input_tokens, used.output_tokens, last?.seq, last?.to])
}

type RelayRow = SignedRow & Pick<AgentRun, 'codexStatus' | 'codexMark'>

/** The rows after a reading of the status files: a relay whose Codex moved since the last one has given a sign. */
export const withCodexSigns = <Row extends RelayRow>(rows: Row[], statuses: Readonly<Record<string, CodexStatus>>, at: number): Row[] =>
  rows.reduce((list, row) => {
    const status = row.codexStatus && row.status === 'running' ? statuses[row.codexStatus] : undefined
    if (!row.codexStatus || !status) return list
    const mark = codexMark(row.codexStatus, status)
    return mark === row.codexMark ? list : withSign(list.map(a => (a.agentId === row.agentId ? { ...a, codexMark: mark } : a)), row.agentId, Math.min(status.updatedAt, at))
  }, rows)

type HeardRow = Pick<AgentRun, 'status' | 'isHandedBack' | 'signAt' | 'trial'>

/** How long a worker at work has been silent; undefined for one that is not at work, that nobody has heard yet, or whose
 * report is with its tester: it can do nothing until that one answers. */
export const silenceOf = (row: HeardRow, at: number): number | undefined =>
  row.status === 'running' && !row.isHandedBack && row.signAt !== undefined && roundUnderWay(row, at) === undefined ? Math.max(0, at - row.signAt) : undefined

export const isSilent = (row: HeardRow, at: number): boolean => (silenceOf(row, at) ?? 0) >= STILL_AFTER_MS

/** The same silence was told already: it is known by the sign it began at, so the next sign ends it with nothing to clear. */
export const isTold = ({ signAt, toldSignAt }: Pick<AgentRun, 'signAt' | 'toldSignAt'>): boolean => signAt === toldSignAt

/** Written in one line: titles and notes come from the models. */
const inLine = (text: string, most = Infinity): string => {
  const letters = [...text.replace(/\s+/g, ' ').trim()]
  return letters.length > most ? `${letters.slice(0, most - 1).join('')}…` : letters.join('')
}
const NOTE_LENGTH = 60

export type StillWorker = {
  title: string
  tier: string
  agentId: string
  silentMs: number
  /** The call it is still in, or else the last command it ran. */
  call?: string
  command?: string
  note?: string
}

// What tells the notice from the user's own words wherever the transcript is read.
const NOTICE_OPENING = 'Notice from the savvy-progress panel, not from the user:'

/** What the main session is told of the workers that have just gone still. In English and in one paragraph, for the model. */
export const noticeOf = (workers: readonly StillWorker[]): string => {
  const isOne = workers.length === 1
  const told = workers.map(({ title, tier, agentId, silentMs, call, command, note }) => [
    `"${inLine(title)}" (${tier}, agent ${agentId}) for ${lasted(silentMs)}`,
    call ? `still in the call ${inLine(call, NOTE_LENGTH)}` : command ? `last command: ${inLine(command, NOTE_LENGTH)}` : '',
    note ? `last note: ${inLine(note, NOTE_LENGTH)}` : '',
  ].filter(Boolean).join(', '))
  return `${NOTICE_OPENING} no sign of life from ${isOne ? 'a worker' : `${workers.length} workers`}: ${told.join('; ')}. `
    + `Read the output of ${isOne ? 'its' : 'each one\'s'} command now: if it waits for input or hangs, stop it with TaskStop and tell the worker with SendMessage; `
    + 'if it is a long job that goes on, leave it. To replace the worker with a fresh one, stop its agent first, then its command. There is no second notice for the same silence.'
}

/** A message of the transcript without the panel's own notices, which reach the session as a user's message does. */
export const withoutNotices = (text: string): string => text.split('\n').filter(line => !line.includes(NOTICE_OPENING)).join('\n')

const WORKERS_LISTED = 6
// A worker under this is simply at work.
const SILENCE_SAID_MS = 2 * MINUTE_MS

export type ListedWorker = { title: string; steps: string; note?: string; silentMs?: number }

/** The `workers:` line of the tools' answers; the still ones first, so that the cut never hides them. */
export const workersLine = (workers: readonly ListedWorker[]): string | undefined => {
  if (!workers.length) return undefined
  const isStill = ({ silentMs = 0 }: ListedWorker): boolean => silentMs >= STILL_AFTER_MS
  const listed = [...workers.filter(isStill), ...workers.filter(w => !isStill(w))]
  const said = listed.slice(0, WORKERS_LISTED).map(({ title, steps, note, silentMs = 0 }) =>
    [inLine(title), steps, inLine(note ?? '', NOTE_LENGTH), silentMs >= SILENCE_SAID_MS ? `no sign for ${lasted(silentMs)}` : ''].filter(Boolean).join(' · '))
  const more = listed.length - said.length
  return `workers: ${said.join(' | ')}${more ? ` | +${more}` : ''}`
}
