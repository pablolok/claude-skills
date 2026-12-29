import type { EngineInterface } from 'claude-code'

import type { EntryBoard, EntryPanel, EntryWork, OverviewPanel } from '../types'
import { CONFIG_FILE, entryIn, entryPhases, historyHasEntry, isEntryId, nextEntriesIn, overviewEntriesIn, overviewPhases, registerFile } from './backlog'
import type { RegisterFile } from './backlog'
import { spentFrom } from './spent'

type EntryName = Pick<EntryWork, 'id' | 'project'>
type NamedEntry = { id: string; phase?: string; project?: string }
type Files = Pick<EngineInterface['fs'], 'exists' | 'stat'> & { read: (path: string) => Promise<string> }
type FileText = { kind: 'read'; text: string } | { kind: 'missing' } | { kind: 'unreadable' }
type ReadText = (path: string) => Promise<FileText>
type EntryFiles = { snapshot?: EntryPanel['snapshot']; paths: string[]; before: EntryWork['before'] }
type OverviewFiles = { snapshot?: OverviewPanel['snapshot']; paths: string[] }
type ProjectRegister = { paths: string[] } &
  ({ kind: 'read'; text: string; file: RegisterFile } | { kind: 'missing'; path: string } | { kind: 'unreadable' })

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

async function readRegister(read: ReadText, previous: readonly string[]): Promise<ProjectRegister> {
  const config = await read(CONFIG_FILE)
  const file = config.kind === 'unreadable' ? undefined : registerFile(config.kind === 'read' ? config.text : undefined)
  const known = new Set([CONFIG_FILE, ...previous])
  if (!file) return { kind: 'unreadable', paths: [...known] }
  const register = await read(file.path)
  known.add(file.path)
  if (register.kind === 'missing') return { kind: 'missing', path: file.path, paths: [...known] }
  if (register.kind === 'unreadable') return { kind: 'unreadable', paths: [...known] }
  return { ...register, file, paths: [CONFIG_FILE, file.path] }
}

async function readDocs(docs: readonly string[], read: ReadText): Promise<Map<string, string>> {
  const texts = new Map<string, string>()
  await Promise.all(docs.map(async doc => {
    const reading = await read(doc)
    if (reading.kind === 'read') texts.set(doc, reading.text)
  }))
  return texts
}

async function loadEntry(id: string, previous: EntryPanel | undefined, read: ReadText): Promise<EntryFiles> {
  const register = await readRegister(read, previous?.paths ?? [])
  if (register.kind !== 'read') return { paths: register.paths, before: { unread: 'register not read' } }
  const { file, paths } = register
  const entry = entryIn(register.text, id, file)
  if (!entry) {
    const before = { unread: 'not in the register' }
    if (previous?.snapshot.isFound) {
      const history = await read(file.history)
      paths.push(file.history)
      if (historyHasEntry(register.text, id) || (history.kind === 'read' && historyHasEntry(history.text, id))) return { paths, before }
    }
    return { snapshot: missing(id), paths, before }
  }
  const texts = await readDocs(entry.docs, read)
  return {
    snapshot: { id, isFound: true, title: entry.title, ...(entry.size ? { size: entry.size } : {}), phases: entryPhases(entry, texts), next: nextEntriesIn(register.text, id, file) },
    paths: [...new Set([...paths, ...entry.docs])],
    before: spentFrom(entry.spent) ?? { unread: 'its Spent not understood' },
  }
}

async function loadOverview(previous: OverviewPanel, read: ReadText): Promise<OverviewFiles> {
  const register = await readRegister(read, previous.paths)
  if (register.kind === 'unreadable') return { paths: register.paths }
  if (register.kind === 'missing') return { snapshot: null, paths: [CONFIG_FILE, register.path] }
  const entries = overviewEntriesIn(register.text, register.file)
  const docs = [...new Set(entries.active.flatMap(({ entry }) => entry?.docs ?? []))]
  const snapshot = entries.active.length || entries.next.length ? overviewPhases(entries, await readDocs(docs, read)) : null
  return { snapshot, paths: [...new Set([...register.paths, ...docs])] }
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

export type LookTarget = (EntryPanel & { kind: 'entry' }) | (OverviewPanel & { kind: 'overview' })

async function changedFiles(target: LookTarget, { stat, read }: Pick<Files, 'stat' | 'read'>, cache: Map<string, CachedFile>, isCurrent: () => boolean) {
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
  const readChanged = (path: string): Promise<FileText> => {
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
  }
  const files = await (target.kind === 'entry' ? loadEntry(target.snapshot.id, target, readChanged) : loadOverview(target, readChanged))
  for (const path of cache.keys()) if (!files.paths.includes(path)) cache.delete(path)
  return files
}

type Look = {
  clock: () => Promise<number>
  target: () => Promise<LookTarget | undefined>
  isOpen: () => Promise<boolean>
  fs: Pick<Files, 'stat' | 'read'>
  apply: (target: LookTarget, files: EntryFiles | OverviewFiles | undefined, isCurrent: () => boolean) => Promise<void>
}

export function backlogWatcher() {
  let generation = 0
  let calls = 0
  let due = 0
  let running = false
  let requested: Look | undefined
  let cache: { project: string; files: Map<string, CachedFile> } | undefined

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
    const started = generation
    const isCurrent = () => generation === started
    void (async () => {
      const at = await request.clock()
      if (at < due || !isCurrent() || !await request.isOpen() || !isCurrent()) return
      const target = await request.target()
      if (!target || !isCurrent() || !await request.isOpen() || !isCurrent()) return
      const held = new Map(cache?.project === target.project ? cache.files : undefined)
      due = at + LOOK_EVERY_MS
      const files = await changedFiles(target, request.fs, held, isCurrent)
      if (isCurrent() && await request.isOpen() && isCurrent()) {
        await request.apply(target, files, isCurrent)
        if (isCurrent()) cache = { project: target.project, files: held }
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
  const reset = (): void => { cache = undefined }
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

export type BacklogWatcher = ReturnType<typeof backlogWatcher>
