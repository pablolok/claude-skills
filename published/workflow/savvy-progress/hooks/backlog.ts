// What the panel reads of a project's register, BACKLOG.md. The backlog skill owns the format (its `project.mjs` and
// `register.mjs`); no plugin can load another's files, so this is a second, smaller reader, held to the first by
// `register-cases.fixture.ts`. Pure: the caller reads the files.

/** The project's own values, under its root. */
export const CONFIG_FILE = '.claude/backlog.json'
const DOCS_DIR = 'docs/implementations'
const SPENT = 'Spent'

const ENTRY_ID = /^BKLG-\d+$/
export const isEntryId = (id: string): boolean => ENTRY_ID.test(id)

/** Where the register is, under the project's root, and the project's name for the `Spent` field. */
export type RegisterFile = { path: string; spentName: string }
export type RegisterEntry = { title: string; spent?: string }

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** A path that stays under the folder it starts from. */
const isInside = (path: string): boolean => {
  if (/^(?:\/|[a-z]:)/i.test(path)) return false
  let depth = 0
  for (const part of path.split('/')) {
    if (part === '..') depth--
    else if (part && part !== '.') depth++
    if (depth < 0) return false
  }
  return true
}

/** The register `config` names, the text of CONFIG_FILE, undefined where there is none; undefined when it cannot be trusted. */
export const registerFile = (config: string | undefined): RegisterFile | undefined => {
  let values: unknown = {}
  try {
    if (config !== undefined) values = JSON.parse(config)
  } catch {
    return undefined
  }
  if (!isObject(values)) return undefined
  const { docsDir = DOCS_DIR, fieldNames = {} } = values
  if (typeof docsDir !== 'string' || !docsDir.trim() || !isObject(fieldNames)) return undefined
  const { [SPENT]: spentName = SPENT } = fieldNames
  const folder = docsDir.replace(/\\/g, '/')
  if (typeof spentName !== 'string' || !isInside(folder)) return undefined
  return { path: `${folder.replace(/\/+$/, '')}/BACKLOG.md`, spentName }
}

const ENTRY_HEADING = /^(#{2,3}) (BKLG-\d+)\b(?:\s+[—–-]\s+(.*))?/
const HISTORY_LINE = /^- \*\*BKLG-\d+[^*\n]*\*\*/
const HEADING = /^(#{1,6}) /
const FIELD = /^[-*]\s+\*\*([^*]+)\*\*\s*:\s*(.*)$/

/** The `Spent` of an entry's lines; a value goes on over the indented lines below it, up to the next unindented one. */
const spentIn = (lines: readonly string[], spentName: string): string | undefined => {
  let spent: string | undefined
  let isOpen = false
  for (const line of lines) {
    const [, name = '', value = ''] = FIELD.exec(line) ?? []
    if (name) {
      isOpen = name.trim() === SPENT || name.trim().toLowerCase() === spentName.toLowerCase()
      if (isOpen) spent = value.trim()
    } else if (isOpen && /^\s+\S/.test(line)) spent = `${spent} ${line.trim()}`.trim()
    else if (line.trim()) isOpen = false
  }
  return spent
}

/** The entry `id`, found by its heading wherever it is: the name of the section it is under is the project's own. */
export const entryIn = (register: string, id: string, { spentName }: RegisterFile): RegisterEntry | undefined => {
  const lines = register.split(/\r?\n/)
  const start = lines.findIndex(line => ENTRY_HEADING.exec(line)?.[2] === id)
  const [, marks = '', , title = ''] = ENTRY_HEADING.exec(lines[start] ?? '') ?? []
  if (!marks) return undefined
  const after = lines.slice(start + 1)
  const end = after.findIndex(line => ENTRY_HEADING.test(line) || HISTORY_LINE.test(line) || (HEADING.exec(line)?.[1]?.length ?? Infinity) <= marks.length)
  const spent = spentIn(end < 0 ? after : after.slice(0, end), spentName)
  return { title: title.trim(), ...(spent === undefined ? {} : { spent }) }
}
