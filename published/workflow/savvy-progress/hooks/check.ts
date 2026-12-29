// These are observations of commands, not a shell parser or a command runner.
const normal = (text: string): string => text.trim().replace(/\s+/g, ' ')

// Keep operators outside quotes while masking quoted comparisons and separators.
const unquoted = (text: string): string => {
  let quote = ''
  let escaped = false
  return text.split('').map(char => {
    if (escaped) { escaped = false; return quote ? ' ' : char }
    if (char === '\\' && quote !== "'") { escaped = true; return quote ? ' ' : char }
    if (quote) {
      if (char === quote) quote = ''
      return ' '
    }
    if (char === "'" || char === '"') { quote = char; return ' ' }
    return char
  }).join('')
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

export const isCheckRun = (command: string, check: string): boolean => {
  const expected = normal(withoutRedirects(check))
  if (!expected) return false
  const end = withoutRedirects(command)
  const plain = unquoted(end)
  const starts = [0]
  const separators = /&&|;|\n/g
  for (const match of plain.matchAll(separators)) starts.push((match.index ?? 0) + match[0].length)
  return starts.map(start => normal(end.slice(start))).some(run => run === expected || withoutTimeLimit(run) === expected)
}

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
