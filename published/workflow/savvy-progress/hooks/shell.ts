// The name of what a shell command does: a program and its subcommand, never an argument (it can hold a secret).
// It reads Bash, and the PowerShell that looks like it, only as far as telling the two apart needs. Nothing is run.

/** A word as the shell would pass it; `$` stands in it for what only the shell knows. */
type Word = { text: string; isQuoted: boolean; ran: Segment[] }

/** A simple command: its words, redirections left out. `isCalled`: PowerShell's `&` was before it. */
type Segment = { words: Word[]; isCalled: boolean }

type Script = { segments: Segment[]; functions: ReadonlySet<string> }
type Close = ')' | '}' | '`' | ''

const set = (names: string): ReadonlySet<string> => new Set(names.split(' '))

// A command follows these on the same line.
const LEADS = set('if then elif else elseif while until do time !')
// The words after these are not a command: a block or the next line holds it.
const HEADS = set('for foreach select case switch function param try catch finally done fi esac [[')

const ASSIGNMENT = /^[A-Za-z_]\w*(?:\[[^\]]*\])?\+?=/
const HEREDOC = /^<<(-?)[ \t]*(?:'([^'\n]+)'|"([^"\n]+)"|\\?([\w.-]+))/
const HERE_STRING = /^@(['"])[ \t]*\r?\n/
const ESCAPABLE = /[\s"'`;&|()<>{}$#\\*?!=~[\]]/
const EXPANDED = '$'

const lower = (word: Word | undefined): string => (word && !word.isQuoted ? word.text.toLowerCase() : '')

/** The simple commands of `source` in order, those in groups, blocks and loops too; none when a quote never closes. */
const scriptOf = (source: string): Script | undefined => {
  const functions = new Set<string>()
  const heredocs: { end: string; isIndented: boolean }[] = []
  let i = 0
  let isBroken = false

  const skipHeredocs = (): void => {
    for (const { end, isIndented } of heredocs.splice(0)) {
      while (i < source.length) {
        const stop = source.indexOf('\n', i)
        const line = source.slice(i, stop < 0 ? undefined : stop).replace(/\r$/, '')
        i = stop < 0 ? source.length : stop + 1
        if ((isIndented ? line.replace(/^\t+/, '') : line) === end) break
      }
    }
  }

  // `${…}`, from past its brace. One that holds a separator can hold whole commands: the script is not read.
  const skipExpansion = (): void => {
    const from = i
    for (let depth = 1; i < source.length; i++) {
      const ch = source.charAt(i)
      if (ch === '\\') i++
      else if (ch === '{') depth++
      else if (ch === '}' && --depth === 0) {
        if (/[;|&\n]/.test(source.slice(from, i))) isBroken = true
        i++
        return
      }
    }
    isBroken = true
  }

  // At a `$` or a backtick: what it expands to, read past.
  const expand = (word: Word): void => {
    const next = source.charAt(i + 1)
    if (source.charAt(i) === '`') { i++; word.ran.push(...read('`')) }
    else if (next === '(') {
      const isArithmetic = source.charAt(i + 2) === '('
      i += 2
      const ran = read(')')
      if (!isArithmetic) word.ran.push(...ran)
    } else if (next === '{') { i += 2; skipExpansion() }
    else i++
    word.text += EXPANDED
  }

  const readSingle = (word: Word, hasEscapes: boolean): void => {
    word.isQuoted = true
    for (i++; i < source.length; i++) {
      const ch = source.charAt(i)
      if (ch === "'") { i++; return }
      if (ch === '\\' && hasEscapes) i++
      word.text += source.charAt(i)
    }
    isBroken = true
  }

  const readDouble = (word: Word): void => {
    word.isQuoted = true
    i++
    while (i < source.length) {
      const ch = source.charAt(i)
      const next = source.charAt(i + 1)
      if (ch === '"') { i++; return }
      if (ch === '\\' && /[\\"$`\n]/.test(next)) { word.text += next; i += 2 }
      else if (ch === '$' && (next === '(' || next === '{')) expand(word)
      else if (ch === '`') {
        // Bash closes it inside the string; PowerShell escapes the next character with it.
        const close = source.indexOf('`', i + 1), end = source.indexOf('"', i + 1)
        if (close >= 0 && close < end) expand(word)
        else { word.text += next; i += 2 }
      } else { word.text += ch; i++ }
    }
    isBroken = true
  }

  const read = (close: Close): Segment[] => {
    const segments: Segment[] = []
    let words: Word[] = []
    let word: Word | undefined
    let isCalled = false
    let isTarget = false
    let cases = 0

    const inWord = (): Word => (word ??= { text: '', isQuoted: false, ran: [] })
    const endWord = (): void => {
      if (word && !isTarget) words.push(word)
      if (word) isTarget = false
      word = undefined
    }
    const drop = (): void => { words = []; word = undefined; isCalled = false; isTarget = false }
    const end = (): void => {
      endWord()
      if (lower(words[0]) === 'case') cases++
      if (lower(words[0]) === 'esac') cases--
      if (words.length) segments.push({ words, isCalled })
      drop()
    }
    // Where the shell would look for a command, not for an argument.
    const isAtCommand = (): boolean => !word && words.every(w => LEADS.has(lower(w)))
    const redirect = (): void => {
      if (word && !word.isQuoted && /^[\d*]$/.test(word.text)) word = undefined
      endWord()
      i++
      while (/[<>&|]/.test(source.charAt(i))) i++
      isTarget = true
    }

    while (i < source.length && !isBroken) {
      const ch = source.charAt(i)
      const next = source.charAt(i + 1)
      if (ch === close && ch !== '}' && !(ch === ')' && (cases > 0 || lower(words[0]) === 'case'))) { i++; end(); return segments }
      if (ch === '\\') {
        const line = /^\\\r?\n/.exec(source.slice(i, i + 3))
        if (line) i += line[0].length
        // Any other backslash is a Windows path's.
        else if (next && ESCAPABLE.test(next)) { inWord().text += next; i += 2 }
        else { inWord().text += ch; i++ }
      } else if (ch === "'") readSingle(inWord(), false)
      else if (ch === '"') readDouble(inWord())
      else if (ch === '$' && next === "'") { i++; readSingle(inWord(), true) }
      else if (ch === '$') expand(inWord())
      else if (ch === '`') {
        // PowerShell's: the line goes on, or the next character is escaped.
        if (/[\r\n]/.test(next)) i += next === '\r' ? 3 : 2
        else if (source.indexOf('`', i + 1) < 0) { inWord().text += next; i += 2 }
        else expand(inWord())
      } else if (ch === '@' && !word && HERE_STRING.test(source.slice(i, i + 80))) {
        const stop = source.indexOf(`\n${next}@`, i)
        inWord().isQuoted = true
        isBroken = stop < 0
        i = stop < 0 ? source.length : stop + 3
      } else if (ch === '#' && !word) { while (i < source.length && source.charAt(i) !== '\n') i++ }
      else if (ch === '<' && next === '#') {
        const stop = source.indexOf('#>', i)
        i = stop < 0 ? source.length : stop + 2
      } else if ((ch === '<' || ch === '>') && next === '(') { i += 2; read(')'); inWord().text += EXPANDED }
      else if (ch === '<' && next === '<' && source.charAt(i + 2) !== '<') {
        const heredoc = HEREDOC.exec(source.slice(i, i + 200))
        if (heredoc) {
          endWord()
          heredocs.push({ end: heredoc[2] ?? heredoc[3] ?? heredoc[4] ?? '', isIndented: heredoc[1] === '-' })
          i += heredoc[0].length
        } else redirect()
      } else if (ch === '<' || ch === '>') redirect()
      else if (ch === '&' && next === '>') { endWord(); i++ }
      else if (ch === '&' && next !== '&' && isAtCommand()) { isCalled = true; i++ }
      else if (ch === '&' || ch === '|' || ch === ';') { end(); i += next === '&' || next === ch ? 2 : 1 }
      else if (ch === '\n') { end(); i++; skipHeredocs() }
      else if (ch === '(') {
        const isDefinition = /^\(\s*\)/.exec(source.slice(i, i + 20))
        const name = word ?? words[0]
        if (isDefinition && name && !name.isQuoted && words.length + (word ? 1 : 0) === 1) {
          functions.add(name.text)
          drop()
          i += isDefinition[0].length
        } else if (isAtCommand()) {
          i++
          const inner = read(')')
          // `((…))` is arithmetic.
          if (next !== '(') segments.push(...inner)
          drop()
        } else { i++; read(')'); inWord().text += EXPANDED }
      }
      // A pattern of `case`, or a parenthesis this reader lost: what is before it is no command.
      else if (ch === ')') { drop(); i++ }
      else if (ch === '{' && word?.text === '@') { i++; read('}'); word.text += EXPANDED }
      else if (ch === '{' && !word && !/\S/.test(next)) {
        const isBlock = isAtCommand() || HEADS.has(lower(words[0]))
        if (lower(words[0]) === 'function' && words[1]) functions.add(words[1].text)
        i++
        const inner = read('}')
        if (isBlock) { segments.push(...inner); drop() } else inWord().text += EXPANDED
      } else if (ch === '}' && !word?.text.includes('{')) {
        i++
        end()
        if (close === '}') return segments
      } else if (/\s/.test(ch)) { endWord(); i++ }
      else { inWord().text += ch; i++ }
    }
    end()
    return segments
  }

  const segments = read('')
  return isBroken ? undefined : { segments, functions }
}

const PROGRAM = /^(?=.*[A-Za-z])\w[\w.+-]{0,39}$/
const SUBCOMMAND = /^[A-Za-z][\w:-]{0,23}$/
const EXECUTABLE = /\.(?:exe|cmd|bat)$/i
const PATH = /^(?:[A-Za-z]:|\.{0,2}[\\/]|[~$][^\\/]*[\\/])/

/** The options a program takes before its command: those that take the next word as their value, and those that do not. */
type Options = { valued: ReadonlySet<string>; plain: ReadonlySet<string> }
const options = (valued: string, plain = ''): Options => ({ valued: set(valued), plain: set(plain) })

// The programs named with their subcommand.
const WITH_SUBCOMMAND: Readonly<Record<string, Options>> = {
  git: options('-C -c --git-dir --work-tree --namespace', '-P -p --no-pager --paginate --bare --no-optional-locks --literal-pathspecs'),
  npm: options('--prefix -w --workspace -C', '-s --silent -ws --workspaces -g'),
  npx: options('-p --package', '-y --yes --no --no-install -q --quiet'),
  pnpm: options('--filter -F -C --dir', '-r --recursive -w -s --silent'),
  yarn: options('--cwd', '-s --silent'),
  bun: options('--cwd', '--silent --bun -b'),
  bunx: options('-p --package', '--bun -b --silent'),
  cargo: options('--config -C --color', '-q --quiet -v --verbose --locked --offline --frozen'),
  dotnet: options(''),
  docker: options('-H --host --context --config -l --log-level', '-D --debug'),
  go: options('-C'),
  gh: options(''),
  claude: options(''),
  codex: options(''),
  supabase: options('--workdir', '--debug'),
  pip: options('--python --proxy --cache-dir', '-q --quiet -v --verbose --isolated'),
  uv: options('--directory --project --config-file --cache-dir --color', '-q --quiet -v --verbose --offline --no-cache'),
  make: options('-C --directory -f --file', '-s --silent -B -k -n'),
}

// The programs that run the command after their options and, for some, a number of words of their own.
const WRAPPERS: Readonly<Record<string, Options & { own?: number }>> = {
  timeout: { ...options('-s --signal -k --kill-after', '--foreground --preserve-status -v --verbose'), own: 1 },
  sudo: options('-u --user -g --group -h --host -p --prompt -C -D -R -T', '-E -H -n -S -b -k -i -s'),
  env: options('-u --unset -C --chdir', '-i --ignore-environment -'),
  nice: options('-n --adjustment'),
  xargs: options('-I -n -P -L -d -s -a -E --max-args --max-procs --delimiter --replace', '-0 --null -r --no-run-if-empty -t --verbose -x'),
  stdbuf: options('-i -o -e'),
  nohup: options(''),
  command: options(''),
  exec: options('-a', '-c -l'),
  builtin: options(''),
  winpty: options(''),
}

// The option of a shell whose value is a script of its own.
const SHELLS: Readonly<Record<string, RegExp>> = {
  bash: /^-[a-z]*c$/, sh: /^-[a-z]*c$/, zsh: /^-[a-z]*c$/, cmd: /^\/{1,2}c$/i, pwsh: /^-c(?:ommand)?$/i, powershell: /^-c(?:ommand)?$/i,
}

// How little a command tells beside the others of its line: the first set the least; what is in none tells the most.
const FAINT: readonly ReadonlySet<string>[] = [
  set('echo printf cd pushd popd true false exit set unset export sleep wait read test trap local shift source shopt break continue return mkdir write-host write-output set-location start-sleep out-null'),
  set('head tail wc sort uniq tee less more cut tr column nl select-object sort-object measure-object out-string out-file format-table format-list where-object foreach-object'),
  set('cat grep egrep fgrep rg ls sed awk jq find select-string get-content get-childitem'),
]
const weightOf = (name: string): number => {
  const program = (name.split(' ')[0] ?? '').toLowerCase()
  const rank = FAINT.findIndex(names => names.has(program))
  return rank < 0 ? FAINT.length : rank
}

/** The words past a program's options; none when an option is unknown, as the next word may be its value. */
const pastOptions = (words: Word[], { valued, plain }: Options): Word[] | undefined => {
  let at = 0
  for (;;) {
    const word = words[at]
    if (!word || word.isQuoted || !word.text.startsWith('-')) return words.slice(at)
    const text = word.text
    if (text === '--') return words.slice(at + 1)
    // Several one-letter options in one word: only the last can take the next word.
    const last = /^-[A-Za-z]{2,}$/.test(text) && !plain.has(text) ? `-${text.slice(-1)}` : text
    if (valued.has(last)) at += 2
    else if (plain.has(last) || /^--[\w-]+=/.test(text) || /^-[A-Za-z][^A-Za-z]/.test(text) && valued.has(text.slice(0, 2))) at++
    else return undefined
  }
}

const nameOf = ({ words: all, isCalled }: Segment, functions: ReadonlySet<string>): string => {
  let words = all
  const ran: Segment[] = []
  for (;;) {
    const word = words[0]
    if (LEADS.has(lower(word))) words = words.slice(1)
    else if (HEADS.has(lower(word))) return ''
    else if (word && ASSIGNMENT.test(word.text)) { ran.push(...word.ran); words = words.slice(1) }
    // PowerShell's `$name = command`.
    else if (word && !word.isQuoted && /^(?:\[.*\])?\$/.test(word.text) && /^[+]?=$/.test(lower(words[1]))) {
      words = words.slice(2)
      if (words[0]?.isQuoted) return bestOf(words.flatMap(w => w.ran), functions)
    } else break
  }
  const program = words[0]
  if (!program) return bestOf(ran, functions)
  // A quoted word is a command only where PowerShell calls it or it is a path; otherwise it can be a plain string.
  if (program.isQuoted && !isCalled && !PATH.test(program.text) && !EXECUTABLE.test(program.text)) return ''
  const name = (program.text.split(/[\\/]/).pop() ?? '').replace(EXECUTABLE, '')
  if (!PROGRAM.test(name) || functions.has(name)) return ''
  const key = name.toLowerCase(), rest = words.slice(1)

  const wrapper = Object.hasOwn(WRAPPERS, key) ? WRAPPERS[key] : undefined
  if (wrapper) {
    const wrapped = pastOptions(rest, wrapper)?.slice(wrapper.own ?? 0)
    return wrapped?.length ? nameOf({ words: wrapped, isCalled: false }, functions) || name : name
  }
  const script = Object.hasOwn(SHELLS, key) ? SHELLS[key] : undefined
  if (script) {
    const option = rest.findIndex(w => !w.isQuoted && script.test(w.text))
    const inner = option < 0 ? undefined : rest[option + 1]
    if (!inner) return name
    return (inner.isQuoted ? commandName(inner.text) : nameOf({ words: rest.slice(option + 1), isCalled: false }, functions)) || name
  }
  const own = Object.hasOwn(WITH_SUBCOMMAND, key) ? WITH_SUBCOMMAND[key] : undefined
  const sub = own && pastOptions(rest, own)?.[0]
  return sub && !sub.isQuoted && SUBCOMMAND.test(sub.text) ? `${name} ${sub.text}` : name
}

// The last of those that tell the most.
const bestOf = (segments: Segment[], functions: ReadonlySet<string>): string =>
  segments.map(segment => nameOf(segment, functions)).filter(Boolean)
    .reduce((best, name) => (best && weightOf(name) < weightOf(best) ? best : name), '')

/** The program and subcommand of the last command of a line that does something; "" when the line cannot be read. */
export function commandName(command: string): string {
  const script = scriptOf(command)
  return script ? bestOf(script.segments, script.functions) : ''
}
