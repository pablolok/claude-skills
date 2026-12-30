// These are observations of commands, not a shell parser or a command runner.
const normal = (text: string): string => text.trim().replace(/\s+/g, ' ')

// Keep operators outside quotes while masking quoted comparisons and separators.
const quoteMask = (text: string, maskEscapes: boolean): { plain: string; closed: boolean } => {
  let quote = ''
  let escaped = false
  const plain = text.split('').map(char => {
    if (escaped) { escaped = false; return quote || maskEscapes ? ' ' : char }
    if (char === '\\' && quote !== "'" || maskEscapes && char === '`') { escaped = true; return quote || maskEscapes ? ' ' : char }
    if (quote) {
      if (char === quote) quote = ''
      return ' '
    }
    if (char === "'" || char === '"') { quote = char; return ' ' }
    return char
  }).join('')
  return { plain, closed: !quote }
}

export const unquoted = (text: string): string => quoteMask(text, false).plain

/** Raw commands and the operators between them, with quoted separators and redirects left in their command. */
export const shellParts = (command: string): string[] => {
  const { plain, closed } = quoteMask(command, true)
  if (!closed) return []
  const parts: string[] = []
  let start = 0
  for (const { 0: operator, index } of plain.matchAll(/&&|\|\||[;|&\n]/g)) {
    if (operator === '&' && (plain[index - 1] === '>' || plain[index + 1] === '>')) continue
    parts.push(command.slice(start, index).trim(), operator)
    start = index + operator.length
  }
  return [...parts, command.slice(start).trim()]
}

const withoutRedirects = (command: string): string => {
  let end = command.trimEnd()
  // Strip only output redirections at the end, preserving the command itself.
  const redirect = /(?:\s*(?:\d*>>?|&>)\s*(?:&[12]|"[^"]*"|'[^']*'|[^\s;&|]+))\s*$/
  for (;;) {
    const match = end.match(redirect)
    if (!match || match.index === undefined) break
    const operator = match.index + match[0].search(/[>&]/)
    if (unquoted(end)[operator] === ' ') break
    end = end.slice(0, match.index).trimEnd()
  }
  return end
}

// The check is the last thing the command runs, so its exit code is the command's: what a pipe, `||` or `&` joins to it is not
// split here, and so never reads as the check.
// `timeout` hands on the exit code of what it runs, or fails: a check under a time limit is still the check.
// Not with `--preserve-status`, where a check that was cut short can end with 0.
const withoutTimeLimit = (command: string): string => command.replace(/^timeout(?:\s+(?:-[ks]\s+\S+|(?!--preserve-status)-\S+))*\s+\d+(?:\.\d+)?[smhd]?\s+/, '')

/** Where the check begins in the command that ends with it. */
export const checkStart = (command: string, check: string): number | undefined => {
  const expected = normal(withoutRedirects(check))
  if (!expected) return undefined
  const end = withoutRedirects(command)
  const plain = unquoted(end)
  const starts = [0]
  const separators = /&&|;|\n/g
  for (const match of plain.matchAll(separators)) starts.push((match.index ?? 0) + match[0].length)
  return starts.find(start => {
    const run = normal(end.slice(start))
    return run === expected || withoutTimeLimit(run) === expected
  })
}

export const isCheckRun = (command: string, check: string): boolean => checkStart(command, check) !== undefined

export const isChange = (tool: string, input: unknown): boolean => {
  if (tool === 'Edit' || tool === 'Write' || tool === 'NotebookEdit') return true
  if (tool !== 'Bash' && tool !== 'PowerShell') return false
  if (!input || typeof input !== 'object' || !('command' in input) || typeof input.command !== 'string') return false
  const command = input.command
  const plain = unquoted(command)
  const writes = /(?:^|[\s;&|])(?:sed|perl)\s+(?:[^;&|]*\s)?(?:-[a-z]*i\b|--in-place\b)|(?:^|[\s;&|])(?:tee|rm|mv|cp|set-content|out-file|add-content|remove-item|move-item|copy-item)\b|(?:^|[\s;&|])(?:python(?:\d+(?:\.\d+)?)?\s+-(?:c\b|(?=\s|$))|(?:node|bun)\s+-e\b|codex\s+exec\b)|(?:^|[\s;&|])git\s+(?:(?:-C|--git-dir|--work-tree)\s+\S+\s+|-[^\s]+\s+)*(?:checkout|restore|reset|apply|am|stash|merge|rebase|pull|cherry-pick|revert|clean|mv|rm)\b/i
  if (writes.test(plain)) return true
  const redirects = /(?:^|[^<>=-])(?:\d*>>?|&>)/g
  for (const match of plain.matchAll(redirects)) {
    const offset = (match.index ?? 0) + match[0].length
    const target = command.slice(offset).trimStart().match(/^(?:"([^"]*)"|'([^']*)'|([^\s;&|]+))/)
    const path = (target?.[1] ?? target?.[2] ?? target?.[3] ?? '').toLowerCase()
    if (path && path !== '/dev/null' && path !== 'nul' && path !== '&1' && path !== '&2' && !path.endsWith('.log')) return true
  }
  return false
}

// Why a failed run of the check never began: the shell found no such command, or the package runner no such script. Read
// narrowly, for a real failure taken for this one would get a report through: what says it must stand where the shell or the
// runner speaks, not anywhere in the output, and name the check's own command. In doubt it is an ordinary failure.
const REASON_MAX = 160
const COLORS = /\u001b\[[0-9;]*m/g
const EXIT_CODE = /^(?:Error: )?Exit code (\d+)\s*/
// What the Bash tool may add under the output, by itself.
const TOOL_NOTE = /^Shell cwd was reset to /
const SHELL_NOT_FOUND = ['126', '127']
const CMD_NOT_FOUND = '9009'

export const cut = (text: string, most = REASON_MAX): string => {
  const chars = [...text]
  return chars.length > most ? `${chars.slice(0, most - 1).join('')}…` : text
}

// A command as the shell names it back: no quotes, and no backslashes, which Bash takes away.
const spoken = (text: string): string => normal(text.replace(/[\\'"]/g, ''))

const runsOf = (check: string): string[] => {
  const plain = unquoted(check)
  const runs: string[] = []
  let start = 0
  for (const match of plain.matchAll(/&&|\|\||[;|&\n]/g)) {
    runs.push(check.slice(start, match.index))
    start = (match.index ?? 0) + match[0].length
  }
  return [...runs, check.slice(start)].map(spoken).filter(Boolean)
}

// What starts another command: variables set for it, a time limit, a shell given its script.
const withoutLauncher = (run: string): string =>
  withoutTimeLimit(run.replace(/^(?:(?:env|\w+=\S*) )+/, '')).replace(/^(?:\S*\/)?(?:ba|z|da)?sh(?:\.exe)?(?: -\w+)* /, '')

const isOwnCommand = (check: string, name: string): boolean => {
  const own = spoken(name)
  return own !== '' && runsOf(check).flatMap(run => [run, withoutLauncher(run)]).some(run => run === own || run.startsWith(`${own} `))
}

// `bash: line 1: <command>: command not found`, `(eval):1: command not found: <command>`, `timeout: failed to run command
// '<command>': …`: the shell's own line is the last one, and the exit code, not its wording, says what happened. A script's
// line begins with the script's name. The code alone proves nothing: a program that ran may end with 127 too.
const SHELL = /^(?:(?:.*[\\/])?-?(?:ba|z|da)?sh(?:\.exe)?|\(eval\)|timeout|env)(?::\d+)?$/
const shellFailure = (check: string, lines: string[]): string | undefined => {
  const line = lines[lines.length - 1] ?? ''
  const [speaker = '', ...said] = line.split(': ')
  const names = SHELL.test(speaker) ? said.map(part => /['‘](.+)['’]$/.exec(part)?.[1] ?? part)
    : said.length === 1 && said[0] === 'command not found' ? [speaker] : []
  return names.some(name => isOwnCommand(check, name)) ? line : undefined
}

// `'<command>' is not recognized as an internal or external command,` and one more line.
const cmdFailure = (check: string, lines: string[]): string | undefined => {
  const line = lines[lines.length - 2] ?? ''
  const name = /^(['"])(.+?)\1 /.exec(line)?.[2]
  return name !== undefined && isOwnCommand(check, name) ? line : undefined
}

// `<command>: The term '<command>' is not recognized as a name of a cmdlet, …`, wrapped, or under the line it points at. The
// sentence is in the system's language; the quoted command and the word "cmdlet" are in those seen, English and Italian, and one
// without them is read as an ordinary failure. It opens the output, with the command, or with the operator that calls it.
const POWERSHELL = /^(\S.*?) ?: (?:Line \|.*?~ \| )?([^'":|]*(['"])(.+?)\3[^'":.]*\bcmdlet\b[^.]*)/i
const POWERSHELL_LINES = 12
const powershellFailure = (check: string, lines: string[]): string | undefined => {
  const [, opening, sentence, , name] = POWERSHELL.exec(lines.slice(0, POWERSHELL_LINES).join(' ')) ?? []
  return sentence !== undefined && name !== undefined && (opening === name || opening === '&') && isOwnCommand(check, name) ? sentence : undefined
}

// The runner's first line, when it finds no such script; the group is the script's name.
const NO_SCRIPT: { runner: string; says: RegExp }[] = [
  { runner: 'npm', says: /^npm (?:error|ERR!) missing script: "?([^"]+)"?$/i },
  { runner: 'npm', says: /^Unknown command: "([^"]+)"$/ },
  { runner: 'pnpm', says: /^ERR_PNPM_NO_SCRIPT Missing script: (\S+)$/ },
  { runner: 'yarn', says: /^error Command "([^"]+)" not found\.$/ },
  { runner: 'yarn', says: /^Usage Error: Couldn't find a script named "([^"]+)"\.$/ },
  { runner: 'bun', says: /^error: Script not found "([^"]+)"$/ },
]
const RUNNER_PREAMBLE = /^(?:npm warn |yarn run v|warning )/i
const runnerFailure = (check: string, lines: string[]): string | undefined => {
  const line = lines.find(l => !RUNNER_PREAMBLE.test(l)) ?? ''
  return NO_SCRIPT.some(({ runner, says }) => {
    const script = says.exec(line)?.[1]
    return script !== undefined && runsOf(check).map(withoutLauncher).some(run => run.startsWith(`${runner} `) && run.split(' ').includes(script))
  }) ? line : undefined
}

/** One line saying why the check's own command could not start, from the error its run gave; undefined for any other failure. */
export const startFailure = (check: string, error: string): string | undefined => {
  const text = error.replace(COLORS, '').trim()
  const code = EXIT_CODE.exec(text)
  const lines = text.slice(code?.[0].length ?? 0).split('\n').map(normal).filter(line => line && !TOOL_NOTE.test(line))
  const exit = code?.[1] ?? ''
  const reason = SHELL_NOT_FOUND.includes(exit) ? shellFailure(check, lines)
    : exit === CMD_NOT_FOUND ? cmdFailure(check, lines)
      : powershellFailure(check, lines) ?? runnerFailure(check, lines)
  return reason === undefined ? undefined : cut(reason)
}
