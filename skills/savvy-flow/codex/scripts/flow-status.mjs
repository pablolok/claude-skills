#!/usr/bin/env node
// Print what the flow plans on: the newest listed model of each family, and the last known plan usage.
// It only reads Codex's own files and prints a few lines, so neither the model list nor a session log enters the context.
import { open, readFile, readdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export const FAMILIES = ['luna', 'terra', 'sol', 'astra']
/** A session log is read from its end: the usage is repeated on every turn, and a log can be very large. */
const TAIL_BYTES = 512 * 1024
/** The newest sessions may have ended before their first usage reading. */
const SESSIONS_TRIED = 8
const OLD_MS = 30 * 60 * 1000
const WINDOWS = { '5-hour': 300, weekly: 10080 }

/** The lowest priority is the newest model; only the ones Codex lists to this account count. */
export function newestModels(models) {
  const listed = (models ?? []).filter(model => model.visibility === 'list' && typeof model.slug === 'string')
  return Object.fromEntries(FAMILIES.map(family => [family, listed
    .filter(model => model.slug.endsWith(`-${family}`))
    .sort((a, b) => (a.priority ?? Infinity) - (b.priority ?? Infinity))[0]?.slug ?? null]))
}

/** The last usage reading in a piece of a session log, whose first line may be cut. */
export function lastUsage(text) {
  for (const line of text.split('\n').reverse()) {
    if (!line.includes('"rate_limits"')) continue
    try {
      const { timestamp, payload } = JSON.parse(line)
      const limits = [payload?.rate_limits?.primary, payload?.rate_limits?.secondary].filter(Boolean)
      if (limits.length) return { readAt: Date.parse(timestamp), limits }
    } catch { /* a line cut by the tail */ }
  }
  return null
}

export function usageLines(usage, now) {
  if (!usage) return ['usage: unknown (no reading in the recent sessions)']
  const local = ms => new Date(ms).toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' })
  const old = now - usage.readAt > OLD_MS ? ', old' : ''
  return Object.entries(WINDOWS).map(([name, minutes]) => {
    const limit = usage.limits.find(candidate => candidate.window_minutes === minutes)
    if (!limit) return `${name}: unknown`
    const resetsAt = limit.resets_at * 1000
    if (resetsAt <= now) return `${name}: reset since the last reading (${local(usage.readAt)})`
    return `${name}: ${limit.used_percent}% used, resets ${local(resetsAt)} (read ${local(usage.readAt)}${old})`
  })
}

async function tail(path) {
  const file = await open(path)
  try {
    const { size } = await file.stat()
    const length = Math.min(size, TAIL_BYTES)
    const { buffer } = await file.read(Buffer.alloc(length), 0, length, size - length)
    return buffer.toString('utf8')
  } finally { await file.close() }
}

async function readUsage(home) {
  const names = await readdir(join(home, 'sessions'), { recursive: true }).catch(() => [])
  const logs = await Promise.all(names.filter(name => name.endsWith('.jsonl')).map(async name => {
    const path = join(home, 'sessions', name)
    return { path, at: (await stat(path)).mtimeMs }
  }))
  for (const { path } of logs.sort((a, b) => b.at - a.at).slice(0, SESSIONS_TRIED)) {
    const usage = lastUsage(await tail(path))
    if (usage) return usage
  }
  return null
}

export async function report(home, now) {
  const cache = await readFile(join(home, 'models_cache.json'), 'utf8').then(JSON.parse).catch(() => ({}))
  const models = Object.entries(newestModels(cache.models)).map(([family, slug]) => `${family}: ${slug ?? 'not listed'}`)
  return [...models, ...usageLines(await readUsage(home), now)]
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const home = process.env.CODEX_HOME || join(homedir(), '.codex')
  console.log((await report(home, Date.now())).join('\n'))
}
