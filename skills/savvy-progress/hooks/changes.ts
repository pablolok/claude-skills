// Whether a worker may have changed something: what the tester of its work goes by. The check has a reading of its own,
// `isChange`, which counts only what surely writes; here every call counts but those that surely only read. In doubt it is a
// change: a tester more costs little, work called passed that nobody tried costs the trust in all of them.
import type { AgentRun, OpenWork } from '../types'
import { checkStart, cut, shellParts, unquoted } from './check'

const READING_TOOLS: ReadonlySet<string> = new Set(['Read', 'Grep', 'Glob', 'ToolSearch', 'Skill', 'WebFetch', 'WebSearch', 'SubagentHandback'])
const PANEL_TOOLS = 'mcp__savvy-progress__'

const NOWHERE = /(?:\d|&|\*)?>>?\s*(?:\/dev\/null|nul|\$null|&[12])(?=$|[\s;&|])/gi
// What is left may write to a file, or hold a command inside another: a redirect, a group, a block, an expansion that runs one.
const WRITES_OR_NESTS = /[>({]/
const RUNS_INSIDE = /\$\(|`/
const PLAIN_READER = /^(?:#|$|(?:cat|cd|echo|grep|head|ls|pwd|rg|tail|wc|dir|gc|gci|gl|sl|sls|get-childitem|get-content|get-location|measure-object|select-object|select-string|set-location|git(?:\s+(?:--no-pager|-C\s+(?:"[^"]*"|'[^']*'|\S+)))*\s+(?:status|diff|log|show))(?=\s|$))/i
// `git diff --output=file` writes one, `rg --pre command` runs one.
const NOT_SO_PLAIN = /\s--(?:output|pre)\b/

const onlyReads = (command: string): boolean => {
  const shown = command.replace(NOWHERE, ' ')
  if (WRITES_OR_NESTS.test(unquoted(shown)) || RUNS_INSIDE.test(shown)) return false
  const parts = shellParts(shown)
  // The operators stand between the commands. A quote that never closes gives none, and is not read.
  return parts.length > 0 && parts.every((part, i) => i % 2 === 1 || (PLAIN_READER.test(part) && !NOT_SO_PLAIN.test(part)))
}

/** `check`: the task's own, which is no change; what runs before it in the same command may be one. */
export const mayChange = (tool: string, input: unknown, check?: string): boolean => {
  if (READING_TOOLS.has(tool) || tool.startsWith(PANEL_TOOLS)) return false
  if (tool !== 'Bash' && tool !== 'PowerShell') return true
  if (typeof input !== 'object' || input === null || !('command' in input) || typeof input.command !== 'string') return true
  const { command } = input
  const start = check === undefined ? undefined : checkStart(command, check)
  return start === undefined ? !onlyReads(command) : start > 0 && !onlyReads(command.slice(0, start))
}

const backgroundOf = (result: unknown): string | undefined => {
  if (typeof result !== 'object' || result === null) return undefined
  if ('backgroundTaskId' in result && typeof result.backgroundTaskId === 'string') return result.backgroundTaskId || undefined
  return 'status' in result && result.status === 'async_launched' && 'agentId' in result && typeof result.agentId === 'string' ? result.agentId : undefined
}

const COMMAND_LENGTH = 60
// Where a command runs says little, and its path would fill the line.
const GOES_THERE_FIRST = /^cd\s+(?:"[^"]*"|'[^']*'|[^\s;&|]+)\s*(?:&&|;)\s*(?=\S)/

/** The work that a call left running in the background, told from its result; `isPossible`: it may change something. */
export const openedWork = (input: unknown, result: unknown, isPossible: boolean): OpenWork | undefined => {
  const id = backgroundOf(result)
  if (id === undefined) return undefined
  const command = typeof input === 'object' && input !== null && 'command' in input && typeof input.command === 'string' ? input.command : undefined
  return { id, ...(command === undefined ? {} : { command: cut(command.replace(/\s+/g, ' ').trim().replace(GOES_THERE_FIRST, ''), COMMAND_LENGTH) }), ...(isPossible ? {} : { isHarmless: true }) }
}

/** The background work whose end a message to the worker tells. */
export const endedIn = (text: string): string[] =>
  text.split('<task-notification>').slice(1).flatMap(notice => {
    const [, id] = /<task-id>([^<]+)<\/task-id>/.exec(notice) ?? []
    return id !== undefined && /<status>(?!running)/.test(notice) ? [id.trim()] : []
  })

type Worked = Pick<AgentRun, 'possibleChanges' | 'openWork' | 'checkChanges'>

/** How much a worker has changed: `possible` counts what may be a change, `open` has those still running, when there are any, and
 * `sure` is the check's own count. */
export type Changes = { possible: number; sure: number; open?: readonly OpenWork[] }

export const changesOf = ({ possibleChanges = 0, openWork = [], checkChanges = 0 }: Worked): Changes => {
  const open = openWork.filter(work => !work.isHarmless)
  return { possible: possibleChanges, sure: checkChanges, ...(open.length ? { open } : {}) }
}

/** One more possible change, or the end of one: both count, so that what was tried meanwhile is not taken for the result. */
export const withPossible = <T extends Worked>(a: T): T => ({ ...a, possibleChanges: (a.possibleChanges ?? 0) + 1 })

export const withOpen = <T extends Worked>(a: T, work: OpenWork): T => ({ ...a, openWork: [...(a.openWork ?? []), work] })

export const withEnded = <T extends Worked>(a: T, ids: readonly string[]): T => {
  const { openWork = [] } = a
  const over = openWork.filter(({ id }) => ids.includes(id))
  if (!over.length) return a
  const open = openWork.filter(work => !over.includes(work))
  const next = { ...a, openWork: open.length ? open : undefined }
  return over.every(work => work.isHarmless) ? next : withPossible(next)
}
