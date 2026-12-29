import type { EngineInterface } from 'claude-code'

import type { EntryBoard, EntryPanel, EntryWork } from '../types'
import { CONFIG_FILE, entryIn, entryPhases, historyHasEntry, isEntryId, nextEntriesIn, registerFile } from './backlog'
import { spentFrom } from './spent'

type EntryName = Pick<EntryWork, 'id' | 'project'>
type NamedEntry = { id: string; phase?: string; project?: string }
type Files = Pick<EngineInterface['fs'], 'exists' | 'stat'> & { read: (path: string) => Promise<string> }
type FileText = { kind: 'read'; text: string } | { kind: 'missing' } | { kind: 'unreadable' }
type EntryFiles = { snapshot?: EntryPanel['snapshot']; paths: string[]; before: EntryWork['before'] }

const LOOK_EVERY_MS = 5000

export const rootPath = (path: string): string => path.replace(/\\/g, '/').replace(/\/+$/, '')

export const namedEntry = (value: unknown): NamedEntry | undefined => {
  if (typeof value !== 'object' || value === null) return undefined
  const textOf = (key: string): string => {
    const text: unknown = Reflect.get(value, key)
    return typeof text === 'string' ? text.trim() : ''
  }
  const id = textOf('id'), phase = textOf('phase'), project = rootPath(textOf('project'))
  return isEntryId(id) ? { id, ...(phase ? { phase } : {}), ...(project ? { project } : {}) } : undefined
}

export const boardOfEntry = ({ snapshot, phase, cost }: EntryPanel): EntryBoard => snapshot.isFound
  ? { ...snapshot, ...(phase === undefined ? {} : { current: phase }), ...(cost === undefined ? {} : { cost }) }
  : snapshot

const missing = (id: string): EntryPanel['snapshot'] => ({ id, isFound: false })

export const panelFor = (entry: EntryName, previous: EntryPanel | undefined, files?: EntryFiles): EntryPanel => ({
  project: entry.project,
  snapshot: files?.snapshot ?? previous?.snapshot ?? missing(entry.id),
  paths: files?.paths ?? previous?.paths ?? [],
})

const readText = async (read: Files['read'], path: string): Promise<FileText> => {
  try {
    return { kind: 'read', text: await read(path) }
  } catch {
    return { kind: 'unreadable' }
  }
}

async function loadEntry(id: string, previous: EntryPanel | undefined, read: (path: string) => Promise<FileText>): Promise<EntryFiles> {
  const config = await read(CONFIG_FILE)
  const file = config.kind === 'unreadable' ? undefined : registerFile(config.kind === 'read' ? config.text : undefined)
  const known = new Set([CONFIG_FILE, ...(previous?.paths ?? [])])
  const unread: EntryWork['before'] = { unread: 'register not read' }
  if (!file) return { paths: [...known], before: unread }
  known.add(file.path)
  const register = await read(file.path)
  if (register.kind !== 'read') return { paths: [...known], before: unread }
  const entry = entryIn(register.text, id, file)
  const paths = [CONFIG_FILE, file.path]
  if (!entry) {
    const before = { unread: 'not in the register' }
    if (previous?.snapshot.isFound) {
      const history = await read(file.history)
      paths.push(file.history)
      if (historyHasEntry(register.text, id) || (history.kind === 'read' && historyHasEntry(history.text, id))) return { paths, before }
    }
    return { snapshot: missing(id), paths, before }
  }
  const texts = new Map<string, string>()
  await Promise.all(entry.docs.map(async doc => {
    const reading = await read(doc)
    if (reading.kind === 'read') texts.set(doc, reading.text)
  }))
  return {
    snapshot: { id, isFound: true, title: entry.title, phases: entryPhases(entry, texts), next: nextEntriesIn(register.text, id, file) },
    paths: [...new Set([...paths, ...entry.docs])],
    before: spentFrom(entry.spent) ?? { unread: 'its Spent not understood' },
  }
}

export function readEntry({ id, project }: EntryName, previous: EntryPanel | undefined, { exists, read }: Pick<Files, 'exists' | 'read'>): Promise<EntryFiles> {
  const texts = new Map<string, Promise<FileText>>()
  return loadEntry(id, previous, path => {
    const held = texts.get(path)
    if (held) return held
    const absolute = `${project}/${path}`
    const reading = (async (): Promise<FileText> => {
      try {
        if (path === CONFIG_FILE && !await exists(absolute)) return { kind: 'missing' }
        return readText(read, absolute)
      } catch {
        return { kind: 'unreadable' }
      }
    })()
    texts.set(path, reading)
    return reading
  })
}

// null means the path is gone. An unknown stat cannot validate a cached reading.
type Stamp = string | null | undefined
type CachedFile = { stamp: Exclude<Stamp, undefined>; reading: FileText }

async function stampOf(stat: Files['stat'], path: string): Promise<Stamp> {
  try {
    const { kind, mtimeMs, size } = await stat(path)
    return `${kind}:${mtimeMs}:${size}`
  } catch (error) {
    return error instanceof Error && /\bENOENT$/.test(error.message) ? null : undefined
  }
}

async function changedFiles(target: EntryPanel, { stat, read }: Pick<Files, 'stat' | 'read'>, cache: Map<string, CachedFile>, isCurrent: () => boolean) {
  const stamps = new Map<string, Promise<Stamp>>()
  const stamp = (path: string): Promise<Stamp> => {
    const held = stamps.get(path)
    if (held) return held
    const next = isCurrent() ? stampOf(stat, `${target.project}/${path}`) : Promise.resolve(undefined)
    stamps.set(path, next)
    return next
  }
  const unchanged = await Promise.all(target.paths.map(async path => {
    const observed = await stamp(path)
    return observed !== undefined && cache.get(path)?.stamp === observed
  }))
  if (!isCurrent() || (unchanged.length > 0 && unchanged.every(Boolean))) return undefined
  const texts = new Map<string, Promise<FileText>>()
  const files = await loadEntry(target.snapshot.id, target, path => {
    const held = texts.get(path)
    if (held) return held
    const reading = (async (): Promise<FileText> => {
      const observed = await stamp(path)
      if (!isCurrent()) return { kind: 'unreadable' }
      const cached = cache.get(path)
      if (cached && observed === cached.stamp) return cached.reading
      const text = observed === null ? { kind: 'missing' } satisfies FileText : await readText(read, `${target.project}/${path}`)
      if (observed !== undefined && text.kind !== 'unreadable') cache.set(path, { stamp: observed, reading: text })
      else cache.delete(path)
      return text
    })()
    texts.set(path, reading)
    return reading
  })
  for (const path of cache.keys()) if (!files.paths.includes(path)) cache.delete(path)
  return files
}

type Look = {
  clock: () => Promise<number>
  target: () => Promise<EntryPanel | undefined>
  isOpen: () => Promise<boolean>
  fs: Pick<Files, 'stat' | 'read'>
  apply: (files: EntryFiles | undefined, isCurrent: () => boolean) => Promise<void>
}

export function entryWatcher() {
  let generation = 0
  let calls = 0
  let due = 0
  let running = false
  let requested: Look | undefined
  let cache = new Map<string, CachedFile>()

  const resume = (): void => {
    if (running || calls || !requested) return
    const next = requested
    requested = undefined
    look(next, true)
  }

  function look(request: Look, immediate = false): void {
    if (immediate) due = 0
    if (running || calls) {
      if (immediate) requested = request
      return
    }
    running = true
    // Keep the file stamps with the reading that actually reached the panel.
    const started = generation, held = new Map(cache)
    const isCurrent = () => generation === started
    void (async () => {
      const at = await request.clock()
      if (at < due || !isCurrent()) return
      const target = await request.target()
      if (!target || !isCurrent() || !await request.isOpen() || !isCurrent()) return
      due = at + LOOK_EVERY_MS
      const files = await changedFiles(target, request.fs, held, isCurrent)
      if (isCurrent() && await request.isOpen() && isCurrent()) {
        await request.apply(files, isCurrent)
        if (isCurrent()) cache = held
      }
    })().catch(() => undefined).finally(() => {
      running = false
      resume()
    })
  }

  const cancel = (): void => {
    generation++
    requested = undefined
  }
  const reset = (): void => { cache = new Map() }
  const beginCall = (): (() => void) => {
    calls++
    generation++
    return () => {
      calls--
      resume()
    }
  }
  return { look, cancel, reset, beginCall }
}

export type EntryWatcher = ReturnType<typeof entryWatcher>
