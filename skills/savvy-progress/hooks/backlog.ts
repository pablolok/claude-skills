// What the panel reads of a project's register, BACKLOG.md. The backlog skill owns the format (its `project.mjs` and
// `register.mjs`); no plugin can load another's files, so this is a second, smaller reader, held to the first by
// `register-cases.fixture.ts`. Pure: the caller reads the files.

import type { BacklogOverview, BacklogRow, EntryPhase, EntrySize, PhaseState } from '../types'
import { sizedText, sizeOfField } from './size'
import { plainText } from './text'

export const CONFIG_FILE = '.claude/backlog.json'
const DOCS_DIR = 'docs/implementations'
const STATUSES = ['open', 'in-progress', 'blocked'] as const
const PRIORITIES = ['high', 'medium', 'low'] as const
const LIST_LIMIT = 3

const ENTRY_ID = /^BKLG-\d+$/
export const isEntryId = (id: string): boolean => ENTRY_ID.test(id)

type Status = typeof STATUSES[number]
type Priority = NonNullable<BacklogRow['priority']>
type Words<T> = ReadonlyArray<readonly [word: string, canonical: T]>
export type RegisterFile = {
  path: string
  history: string
  docsDir: string
  spentName: string
  fieldNames: Readonly<Record<string, string>>
  openWord: string
  statusWords: Words<Status>
  priorityWords: Words<Priority>
}
export type RegisterEntry = { title: string; spent?: string; size?: EntrySize; block: string; docs: string[] }
export type OpenEntry = { id: string; title: string; status: Status | null; priority: Priority | null }

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isStringMap = (value: unknown): value is Record<string, string> => isObject(value) && Object.values(value).every(item => typeof item === 'string')

const projectPath = (path: string): string | undefined => {
  if (/^(?:\/|[a-z]:)/i.test(path)) return undefined
  const parts: string[] = []
  for (const part of path.split('/')) {
    if (part === '..') {
      if (!parts.length) return undefined
      parts.pop()
    } else if (part && part !== '.') parts.push(part)
  }
  return parts.join('/')
}

const canonicalWords = <T extends string>(values: unknown, defaults: readonly T[]): Words<T> | undefined => {
  if (!isObject(values)) return undefined
  const words = new Map<string, T>(defaults.map(word => [word, word]))
  for (const [word, value] of Object.entries(values)) {
    const canonical = defaults.find(item => item === value)
    if (canonical === undefined) return undefined
    words.set(word.trim().toLowerCase(), canonical)
  }
  return [...words].sort(([a], [b]) => b.length - a.length)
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
  const { docsDir = DOCS_DIR, fieldNames = {}, words = {}, github = {} } = values
  if (typeof docsDir !== 'string' || !docsDir.trim() || !isStringMap(fieldNames) || !isObject(words) || !isObject(github)) return undefined
  const { open: openWord = 'Open' } = words
  if (typeof openWord !== 'string' || !openWord.trim()) return undefined
  const folder = docsDir.replace(/\\/g, '/')
  const normalized = projectPath(folder)
  const { statusWords: status = {}, priorityWords: priority = {} } = github
  const statusWords = canonicalWords(status, STATUSES)
  const priorityWords = canonicalWords(priority, PRIORITIES)
  if (normalized === undefined || !statusWords || !priorityWords) return undefined
  const prefix = normalized ? `${normalized}/` : ''
  return {
    path: `${folder.replace(/([^/])\/+$/, '$1')}/BACKLOG.md`, history: `${prefix}BACKLOG-HISTORY.md`, docsDir: normalized || '.', spentName: fieldNames.Spent ?? 'Spent', fieldNames,
    openWord, statusWords, priorityWords,
  }
}

const ENTRY_HEADING = /^(#{2,3}) (BKLG-\d+)\b(?:\s+[—–-]\s+(.*))?/
const HISTORY_LINE = /^- \*\*(BKLG-\d+)([^*\n]*)\*\*/
const HEADING = /^(#{1,6}) /
const FIELD = /^[-*]\s+\*\*([^*]+)\*\*\s*:\s*(.*)$/

export const historyHasEntry = (history: string, id: string): boolean => history.split(/\r?\n/).some(line => {
  if (ENTRY_HEADING.exec(line)?.[2] === id) return true
  const [, closed, rest = ''] = HISTORY_LINE.exec(line) ?? []
  const label = rest.trim()
  return closed === id && (!label || /^[—–-]/.test(label))
})

// Its name is read in any case, also where the project has one of its own for it.
const SIZE_FIELD = 'Size'
const aliasesOf = (file: RegisterFile): ReadonlyMap<string, string> =>
  new Map([[SIZE_FIELD.toLowerCase(), SIZE_FIELD], ...Object.entries(file.fieldNames).map(([field, name]): [string, string] => [name.toLowerCase(), field])])

const fieldsIn = (lines: readonly string[], names: ReadonlyMap<string, string>): Map<string, string[]> => {
  const fields = new Map<string, string[]>()
  let parts: string[] | undefined
  for (const line of lines) {
    const field = FIELD.exec(line)
    const text = line.trim()
    if (field) {
      const name = (field[1] ?? '').trim()
      const value = (field[2] ?? '').trim()
      parts = value ? [value] : []
      fields.set(names.get(name.toLowerCase()) ?? name, parts)
    } else if (text) {
      if (parts && /^\s/.test(line)) parts.push(text)
      else parts = undefined
    }
  }
  return fields
}

const cardEnd = (lines: readonly string[], start: number, level: number): number => {
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i] ?? ''
    if (ENTRY_HEADING.test(line) || HISTORY_LINE.test(line) || (HEADING.exec(line)?.[1]?.length ?? Infinity) <= level) return i
  }
  return lines.length
}

const ownDocs = (value: string, docsDir: string): string[] => {
  const prefix = docsDir === '.' ? '' : `${docsDir}/`
  const paths = new Set<string>()
  const targetText = /[^)\s]*/y
  let from = 0
  let end = -1
  while (from < value.length) {
    const label = value.indexOf('[', from)
    if (label < 0) break
    const close = value.indexOf(']', label + 1)
    if (close < 0) break
    from = close + 1
    if (close === label + 1 || value[from] !== '(') continue
    const start = from + 1
    // A malformed target can contain another link. Reuse its end rather than scanning that suffix again.
    if (start > end) {
      targetText.lastIndex = start
      end = start + (targetText.exec(value)?.[0].length ?? 0)
    }
    if (start === end || value[end] !== ')') continue
    from = end + 1
    const target = (value.slice(start, end).split('#', 1)[0] ?? '').replace(/\\/g, '/')
    if (!target || /^(?:\/|[a-z][a-z\d+.-]*:)/i.test(target)) continue
    const path = projectPath(`${prefix}${target}`)
    if (path && path.startsWith(prefix) && !path.startsWith(`${prefix}archive/`)) paths.add(path)
  }
  return [...paths]
}

/** The entry `id`, found by its heading wherever it is: the name of the section it is under is the project's own. */
export const entryIn = (register: string, id: string, file: RegisterFile): RegisterEntry | undefined => {
  const lines = register.split(/\r?\n/)
  const start = lines.findIndex(line => ENTRY_HEADING.exec(line)?.[2] === id)
  const [, marks = '', , title = ''] = ENTRY_HEADING.exec(lines[start] ?? '') ?? []
  if (!marks) return undefined
  const end = cardEnd(lines, start, marks.length)
  const fields = fieldsIn(lines.slice(start + 1, end), aliasesOf(file))
  const spent = fields.get('Spent')?.join(' ')
  const size = sizeOfField(fields.get(SIZE_FIELD)?.join(' '))
  const docs = ownDocs(fields.get('Doc')?.join(' ') ?? '', file.docsDir)
  return { title: title.trim(), ...(spent === undefined ? {} : { spent }), ...(size ? { size } : {}), block: lines.slice(start, end).join('\n'), docs }
}

const PHASE_MARKS: ReadonlyArray<readonly [string, PhaseState]> = [
  ['✅', 'done'], ['🔎', 'verify'], ['⏳', 'active'], ['🔨', 'active'], ['📋', 'planned'], ['⛔', 'dropped'],
]

const CELL_END = /(?<!\\)\|/
/** Cells as words: a pipe written `\\|` is part of its cell, and one with a dash alone says nothing. */
const wordsOf = (cells: readonly string[]): string[] =>
  cells.join('|').split(CELL_END).map(cell => plainText(cell.replace(/\\\|/g, '|'))).filter(words => !/^[—–-]?$/.test(words))
const NOTE_START = /^\uFE0F?\s*(?:[—–-]\s*)?/

/** Open-board rows are read as written, including marked examples inside fences. */
export const entryPhases = (entry: RegisterEntry, docTexts?: ReadonlyMap<string, string>): EntryPhase[] => {
  const phases = new Map<string, EntryPhase>()
  for (const text of [entry.block, ...entry.docs.map(path => docTexts?.get(path) ?? '')]) {
    for (const line of text.split(/\r?\n/)) {
      const row = line.trim()
      if (!row.startsWith('|')) continue
      const [first = '', ...rest] = row.slice(1).replace(/\|$/, '').split('|')
      const [, bold, inline = ''] = /^\s*\*\*([^*]+)\*\*\s*(.*)$/.exec(first) ?? []
      if (bold === undefined) continue
      const { text: name, size: nameSize } = sizedText(bold.trim())
      if (phases.has(name)) continue
      const between: string[] = []
      for (const [i, cell] of rest.entries()) {
        const content = cell.trim()
        const [mark, state] = PHASE_MARKS.find(([sign]) => content.startsWith(sign)) ?? []
        if (mark && state) {
          const cellsBefore = between.join(' · ')
          const written = sizedText(inline.trim() || cellsBefore)
          const size = written.size ?? nameSize
          // A size alone beside the name is no label.
          const isBeside = inline.trim() !== '' && written.text !== ''
          const label = inline.trim() && !isBeside ? cellsBefore : written.text
          const [stateCell = '', ...after] = rest.slice(i).join('|').split(CELL_END)
          // With no label beside the name, the cells before the state are the label.
          const about = [...(isBeside ? wordsOf(rest.slice(0, i)) : []), ...wordsOf(after)].join(' · ')
          const [note = ''] = wordsOf([stateCell.trim().slice(mark.length).replace(NOTE_START, '')])
          phases.set(name, { name, label, state, ...(size ? { size } : {}), ...(about ? { about } : {}), ...(note ? { note } : {}) })
          break
        }
        if (content) between.push(content)
      }
    }
  }
  return [...phases.values()]
}

const canonicalValue = <T>(parts: readonly string[] | undefined, words: Words<T>): T | null => {
  const value = (parts?.join(' ') ?? '').toLowerCase().replace(/^[^\p{L}\p{N}]+/u, '')
  return words.find(([word]) => value.startsWith(word) && !/[\p{L}\p{N}]/u.test(value.charAt(word.length)))?.[1] ?? null
}

export const openEntriesIn = (register: string, file: RegisterFile): OpenEntry[] => {
  const lines = register.split(/\r?\n/)
  const word = file.openWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const openHeading = new RegExp(`^## ${word}\\s*$`, 'iu')
  const openAt = lines.findIndex(line => openHeading.test(line))
  if (openAt < 0) return []
  const names = aliasesOf(file)
  const entries: OpenEntry[] = []
  for (let i = openAt + 1; i < lines.length;) {
    const line = lines[i] ?? ''
    const heading = ENTRY_HEADING.exec(line)
    if (!heading) {
      if (line.startsWith('## ')) break
      i++
      continue
    }
    const [, marks = '', id = '', title = ''] = heading
    const end = cardEnd(lines, i, marks.length)
    const fields = fieldsIn(lines.slice(i + 1, end), names)
    entries.push({
      id, title: title.trim(),
      status: canonicalValue(fields.get('Status'), file.statusWords),
      priority: canonicalValue(fields.get('Priority'), file.priorityWords),
    })
    i = end
  }
  return entries
}

const firstEntries = (entries: readonly OpenEntry[]): BacklogRow[] => {
  const first: { rank: number; entry: BacklogRow }[] = []
  for (const { id, title, status, priority } of entries) {
    const rank = 2 * (priority ? PRIORITIES.indexOf(priority) : PRIORITIES.length) + Number(status !== 'in-progress')
    const earlier = first.findIndex(candidate => rank < candidate.rank)
    first.splice(earlier < 0 ? first.length : earlier, 0, { rank, entry: { id, title, ...(priority ? { priority } : {}) } })
    if (first.length > LIST_LIMIT) first.pop()
  }
  return first.map(({ entry }) => entry)
}

export const nextEntriesIn = (register: string, currentId: string, file: RegisterFile): BacklogRow[] =>
  firstEntries(openEntriesIn(register, file).filter(({ id, status }) => id !== currentId && status !== 'blocked'))

export const overviewEntriesIn = (register: string, file: RegisterFile) => {
  const entries = openEntriesIn(register, file)
  const active = entries.filter(({ status }) => status === 'in-progress')
  const shown = firstEntries(active)
  return {
    active: shown.map(row => ({ row, entry: entryIn(register, row.id, file) })),
    moreActive: active.length - shown.length,
    next: firstEntries(entries.filter(({ status }) => status !== 'in-progress' && status !== 'blocked')),
  }
}

export const overviewPhases = ({ active, moreActive, next }: ReturnType<typeof overviewEntriesIn>, texts: ReadonlyMap<string, string>): BacklogOverview => ({
  active: active.map(({ row, entry }) => ({ ...row, phases: entry ? entryPhases(entry, texts) : [] })),
  moreActive,
  next,
})
