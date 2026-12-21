import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { lastUsage, newestModels, report, usageLines } from './flow-status.mjs'

const NOW = Date.parse('2026-12-21T12:00:00Z')
const reading = (timestamp, used) => JSON.stringify({ timestamp, type: 'event_msg', payload: { type: 'token_count', rate_limits: {
  primary: { used_percent: used, window_minutes: 300, resets_at: NOW / 1000 + 3600 },
  secondary: { used_percent: 8, window_minutes: 10080, resets_at: NOW / 1000 + 86400 } } } })

test('each family gets its newest listed model, and none when the account lists none', () => {
  const models = [
    { slug: 'gpt-6-sol', visibility: 'list', priority: 9 },
    { slug: 'gpt-6.2-sol', visibility: 'list', priority: 2 },
    { slug: 'gpt-7-sol', visibility: 'hide', priority: 1 },
    { slug: 'gpt-6-luna', visibility: 'list', priority: 5 },
  ]
  assert.deepEqual(newestModels(models), { luna: 'gpt-6-luna', terra: null, sol: 'gpt-6.2-sol', astra: null })
  assert.deepEqual(newestModels(undefined), { luna: null, terra: null, sol: null, astra: null })
})

test('the last reading wins, whatever the cut first line and the empty readings hold', () => {
  const empty = JSON.stringify({ timestamp: '2026-12-21T11:59:00Z', payload: { rate_limits: { primary: null, secondary: null } } })
  const text = [`cut "rate_limits" {`, reading('2026-12-21T11:00:00Z', 10), reading('2026-12-21T11:50:00Z', 42), empty, ''].join('\n')
  assert.equal(lastUsage(text).limits[0].used_percent, 42)
  assert.equal(lastUsage('{}\n'), null)
})

test('an old reading and a passed reset are said, never shown as current', () => {
  const usage = lastUsage(reading('2026-12-21T11:00:00Z', 42))
  assert.match(usageLines(usage, NOW)[0], /^5-hour: 42% used, resets .*, old\)$/)
  assert.match(usageLines(usage, NOW + 2 * 3600 * 1000)[0], /^5-hour: reset since the last reading/)
  assert.deepEqual(usageLines(null, NOW), ['usage: unknown (no reading in the recent sessions)'])
})

test('the report reads the newest session that has a reading, and survives an empty Codex home', async t => {
  const home = await mkdtemp(join(tmpdir(), 'flow-status-'))
  t.after(() => rm(home, { recursive: true }))
  assert.equal((await report(home, NOW)).at(-1), 'usage: unknown (no reading in the recent sessions)')

  const day = join(home, 'sessions', '2026', '12', '21')
  await mkdir(day, { recursive: true })
  const logs = { 'a.jsonl': [reading('2026-12-21T11:40:00Z', 20), 1], 'b.jsonl': [reading('2026-12-21T11:50:00Z', 30), 2], 'c.jsonl': ['{}', 3] }
  for (const [name, [text, at]] of Object.entries(logs)) {
    await writeFile(join(day, name), text)
    await utimes(join(day, name), at, at)
  }
  assert.match((await report(home, NOW)).join('\n'), /5-hour: 30% used/)
})
