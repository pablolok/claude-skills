import { shellParts } from './check'

// Command output is observed at completion. Only the bounded tail is kept in memory here.
const OUTPUT_LIMIT = 200_000
const ANSI = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g
const NO_MATCH = 1

const outputTail = (output: string): string => {
  const tail = output.slice(-OUTPUT_LIMIT)
  // A cut inside a line cannot create a new summary at the start of the tail.
  const start = output.length > OUTPUT_LIMIT && output.charAt(output.length - OUTPUT_LIMIT - 1) !== '\n'
    ? (tail.indexOf('\n') + 1 || tail.length) : 0
  return tail.slice(start).replace(ANSI, '')
}

const READERS = new Set(('cat tail head less grep egrep rg sed awk ls echo printf date wc sort uniq cut tr find sleep ' +
  'get-content select-string select-object get-childitem write-output start-sleep gc type sls select gci dir write').split(' '))
const LOCATIONS = new Set(['cd', 'chdir', 'set-location', 'sl'])
const GIT_READERS = new Set(('blame cat-file describe diff for-each-ref grep log ls-files ls-remote ls-tree ' +
  'name-rev rev-list rev-parse shortlog show show-ref status').split(' '))
const GIT_VALUE_OPTIONS = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--config-env', '--super-prefix'])
const SEARCH = new Set(['rg', 'grep', 'findstr', 'select-string'])
const SEARCH_FILTER = new Set(['select-object', 'sort-object', 'head', 'sort'])

// A shell part is already split with quotes accounted for. These words are just for identifying the command and flags.
const wordsOf = (part: string): string[] =>
  [...part.matchAll(/"([^"]*)"|'([^']*)'|([^\s'"]+)/g)].map(([, double, single, bare]) => double ?? single ?? bare ?? '')

const programOf = (word: string | undefined): string =>
  (word?.split(/[\\/]/).at(-1) ?? '').replace(/\.(?:exe|cmd|bat)$/i, '').toLowerCase()

const gitSubcommand = (words: string[]): string => {
  let i = 1
  for (; i < words.length; i++) {
    const word = words[i] ?? ''
    if (GIT_VALUE_OPTIONS.has(word)) i++
    else if (!word.startsWith('-')) return word
  }
  return ''
}

const ASSIGNMENT = /^[A-Za-z_]\w*\+?=(?:"[^"]*"|'[^']*'|[^\s'"]*)[ \t]*/
const PS_ASSIGNMENT = /^\$[\w:]+[ \t]*\+?=[ \t]*/
const PS_VALUE = /^(?:"[^"]*"|'[^']*'|\d+|\$[\w:]+)$/

const isRead = (part: string): boolean => {
  let command = part
  for (let prefix = ASSIGNMENT.exec(command); prefix; prefix = ASSIGNMENT.exec(command)) command = command.slice(prefix[0].length)
  const assignment = PS_ASSIGNMENT.exec(command)
  if (assignment) {
    command = command.slice(assignment[0].length)
    if (PS_VALUE.test(command)) return true
  }
  const words = wordsOf(command)
  const name = programOf(words[0])
  if (!name || LOCATIONS.has(name)) return true
  if (name === 'git') return GIT_READERS.has(gitSubcommand(words))
  if (name === 'sed') {
    for (let i = 1; i < words.length; i++) {
      const arg = words[i] ?? ''
      if (arg === '--') break
      if (/^--in-place(?:=|$)/.test(arg)) return false
      const option = /^-[A-Za-z]*?([efi])/.exec(arg)
      if (option?.[1] === 'i') return false
      if ((option && option[0] === arg) || arg === '--expression' || arg === '--file') i++
    }
  }
  return READERS.has(name)
}

// A file written on the way (a heredoc, a PowerShell here-string) is text: its quotes and words are no part of the command.
const HEREDOC = /(?<!<)<<-?[ \t]*(['"]?)(\w+)\1([^\n]*)\n(?:[\s\S]*?\n)?[ \t]*\2[ \t]*(?=\n|$)/g
const HERE_STRING = /@(['"])\n[\s\S]*?\n\1@/g

const commandParts = (command: string): string[] =>
  shellParts(command.replace(/\r\n/g, '\n').replace(HEREDOC, ' $3').replace(HERE_STRING, ' ').trim().replace(/[;\s]+$/, ''))

/** Exit 1 from a search is empty when its own output reports no error. */
export const isNoMatchSearch = (command: string, output: string, code: number | undefined): boolean => {
  if (code !== NO_MATCH || /^[ \t]*(?:rg|grep|findstr|select-string|fatal)[ \t]*:/im.test(outputTail(output))) return false
  const parts = commandParts(command)
  let start = 0
  for (let i = 1; i < parts.length; i += 2) if (parts[i] !== '|') start = i + 1
  const words = wordsOf(parts[start] ?? '')
  const name = programOf(words[0])
  if (!SEARCH.has(name) && !(name === 'git' && gitSubcommand(words) === 'grep')) return false
  for (let i = start + 2; i < parts.length; i += 2) {
    if (!SEARCH_FILTER.has(programOf(wordsOf(parts[i] ?? '')[0]))) return false
  }
  return true
}

const positiveCount = (value: number): number | undefined => Number.isSafeInteger(value) && value > 0 ? value : undefined

// Each stat is a complete count and label from the summary, so prose does not count.
const RUN_STATS = /^(\d+)[ \t]+(failed|passed|skipped|todo)$/
const PYTEST_STATS = /^(\d+)[ \t]+(failed|passed|skipped|deselected|xfailed|xpassed|warnings?|errors?|reruns?)$/
const UNITTEST_STATS = /^(failures|errors|unexpected successes|skipped|expected failures)=(\d+)$/

const runStats = (stats: string, separator: string, pattern: RegExp): number | undefined => {
  let red = 0
  for (const stat of stats.split(separator)) {
    const match = pattern.exec(stat.trim())
    if (!match) return undefined
    if (match[2] === 'failed' || match[2] === 'error' || match[2] === 'errors') red += Number(match[1])
  }
  return red
}

const vitestSummary = (line: string): { files: boolean; red: number } | undefined => {
  const header = /^(Test Files|Tests)[ \t]+/.exec(line)
  if (!header) return undefined
  const stats = line.slice(header[0].length)
  const end = / \(\d+\)$/.exec(stats)
  if (!end) return undefined
  const red = runStats(stats.slice(0, end.index), '|', RUN_STATS)
  return red === undefined ? undefined : { files: header[1] === 'Test Files', red }
}

const unittestCount = (stats: string): number => {
  let red = 0
  for (const stat of stats.split(',')) {
    const match = UNITTEST_STATS.exec(stat.trim())
    if (!match) return 0
    if (match[1] !== 'skipped' && match[1] !== 'expected failures') red += Number(match[2])
  }
  return red
}

const SIMPLE_SUMMARIES = [
  /^(?:ℹ\uFE0F?|#)[ \t]+fail[ \t]+(\d+)$/, // Node and TAP
  /^(\d+)[ \t]+fail$/, // Bun and Claude plugin test
  /^(\d+)[ \t]+failed$/, // Playwright
  /^Failed![ \t]+-[ \t]+Failed:[ \t]+(\d+),[ \t]+Passed:[ \t]+\d+(?:,|$)/, // dotnet
]

const summaryCount = (line: string): number => {
  for (const pattern of SIMPLE_SUMMARIES) {
    const match = pattern.exec(line)
    if (match) return Number(match[1])
  }
  if (line.startsWith('Tests:')) {
    const stats = line.slice('Tests:'.length)
    const end = /,[ \t]+\d+[ \t]+total$/.exec(stats)
    return end ? runStats(stats.slice(0, end.index), ',', RUN_STATS) ?? 0 : 0
  }
  const unittest = /^FAILED \(([^)]+)\)$/.exec(line)
  if (unittest?.[1]) return unittestCount(unittest[1])
  const pytest = /^(.+) in \d+(?:\.\d+)?s(?: \(\d+:\d+(?::\d+)?\))?$/.exec(line.replace(/^=+ | =+$/g, ''))
  return pytest?.[1] ? runStats(pytest[1], ',', PYTEST_STATS) ?? 0 : 0
}

/** Positive test failures and errors from actual runner summaries, if the line did more than read. */
export const redTests = (command: string, output: string): number | undefined => {
  if (!output) return undefined
  const parts = commandParts(command)
  if (parts.every((part, i) => i % 2 !== 0 || isRead(part))) return undefined
  let total = 0
  let files = 0
  for (const raw of outputTail(output).split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const vitest = vitestSummary(line)
    if (vitest?.files) {
      total += files
      files = vitest.red
    } else {
      // A file that does not load is red even when every test of the others passed.
      total += vitest ? vitest.red || files : files + summaryCount(line)
      files = 0
    }
  }
  return positiveCount(total + files)
}

const EXIT_HEADER = /^(?:Error: )?Exit code (\d+)(?:\s|$)/
const asText = (value: unknown): string => typeof value === 'string' ? value : ''

/** The tool's existing result, read for the trail alone. */
export const observedShellOutcome = (command: string, result: { deny?: string; text?: string; result?: unknown }, failed: boolean): boolean | number => {
  if (result.deny) return failed
  const value = result.result
  const fields = value !== null && typeof value === 'object' ? value : undefined
  if (fields && 'backgroundTaskId' in fields && fields.backgroundTaskId) return failed
  const stdout = fields && 'stdout' in fields ? asText(fields.stdout) : ''
  const stderr = fields && 'stderr' in fields ? asText(fields.stderr) : ''
  const streams = stdout && stderr ? `${stdout}\n${stderr}` : stdout || stderr
  const text = result.text ?? ''
  const raw = asText(value)
  const output = streams || (text.length <= 128 && /^(?:Error: )?Exit code \d+\s*$/.test(text) ? raw || text : text || raw)
  const red = redTests(command, output)
  if (red !== undefined) return red
  if (!failed) return false
  const headerCode = (message: string): string | undefined => EXIT_HEADER.exec(message.slice(0, 128).replace(ANSI, ''))?.[1]
  const code = fields && 'exitCode' in fields && typeof fields.exitCode === 'number' ? fields.exitCode : Number(headerCode(text) ?? headerCode(raw))
  return !isNoMatchSearch(command, output, code)
}
