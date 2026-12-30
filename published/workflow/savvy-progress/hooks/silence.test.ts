import { expect, test } from 'claude-code/testing'

import type { AgentRun, CodexStatus } from '../types'
import { noticeOf, silenceOf, STILL_AFTER_MS, withCodexSigns, withSign, workersLine } from './silence'

const MINUTE = 60_000
const row = (id: string, over: Partial<AgentRun> = {}): AgentRun => ({ id, agentId: id, type: 'savvy-flow:savvy-heavy', description: id, model: 'claude-opus-5-5', status: 'running',
  startedAt: 0, contextTokens: 0, contextMax: 1, tokens: 0, costUsd: 0, steps: 0, round: 1, signAt: 0, ...over })
const signs = (rows: AgentRun[]): (number | undefined)[] => rows.map(a => a.signAt)

test('a sign is the worker\'s own and of those above it, not of its sisters or of what is over', () => {
  const rows = [row('top'), row('middle', { parentId: 'top' }), row('low', { parentId: 'middle' }), row('sister', { parentId: 'top' }), row('ended', { status: 'done' })]
  expect(signs(withSign(rows, 'low', 5))).toEqual([5, 5, 5, 0, 0])
  expect(signs(withSign(rows, 'middle', 5))).toEqual([5, 5, 0, 0, 0])
  expect(signs(withSign(rows, 'ended', 5))).toEqual([0, 0, 0, 0, 0])
})

test('a sign heard late never moves a row back', () => {
  expect(signs(withSign([row('w1', { signAt: 9 })], 'w1', 5))).toEqual([9])
})

test('rows that name each other as parent do not hold it up', () => {
  expect(signs(withSign([row('a', { parentId: 'b' }), row('b', { parentId: 'a' })], 'a', 5))).toEqual([5, 5])
})

const STATUS: CodexStatus = { version: 1, sessionId: 's', model: 'gpt-6.1-sol', state: 'running', action: 'npm test', updatedAt: 10,
  totalTokenUsage: { input_tokens: 5, cached_input_tokens: 0, output_tokens: 5, reasoning_output_tokens: 0 } }
const relay = row('relay', { codexStatus: 'one', parentId: 'top' })
const after = (status: CodexStatus): number | undefined => {
  const seen = withCodexSigns([row('top'), relay], { one: STATUS }, 100)
  return withCodexSigns(seen, { one: { ...status, updatedAt: 50 } }, 100)[0]?.signAt
}
for (const [name, status, signAt] of [
  ['nothing but the time', STATUS, 10],
  ['its plan usage', { ...STATUS, rateLimits: { week: { percentUsed: 3 } } }, 10],
  ['its action', { ...STATUS, action: 'npm run build' }, 50],
  ['its tokens', { ...STATUS, totalTokenUsage: { ...STATUS.totalTokenUsage, output_tokens: 6 } }, 50],
  ['its state', { ...STATUS, state: 'done' }, 50],
] as const) {
  test(`a Codex status that changes in ${name} ${signAt === 50 ? 'is' : 'is no'} sign, for the one above its relay too`, () => {
    expect(after(status)).toBe(signAt)
  })
}

test('a status that cannot be read for a moment is no sign when it is back', () => {
  const seen = withCodexSigns([relay], { one: STATUS }, 100)
  expect(withCodexSigns(withCodexSigns(seen, {}, 200), { one: { ...STATUS, updatedAt: 300 } }, 300)).toEqual(seen)
})

test('only a worker at work that was heard is silent', () => {
  expect(silenceOf(row('w1'), STILL_AFTER_MS)).toBe(STILL_AFTER_MS)
  expect(silenceOf(row('w1', { status: 'done' }), 5)).toBeUndefined()
  expect(silenceOf(row('w1', { isHandedBack: true }), 5)).toBeUndefined()
  expect(silenceOf(row('w1', { signAt: undefined }), 5)).toBeUndefined()
})

test('the notice is one line, whatever the title and the note hold', () => {
  const notice = noticeOf([{ title: 'Fix\nit', tier: 'savvy-heavy', agentId: 'a1', silentMs: 21 * MINUTE, note: `first\nsecond ${'x'.repeat(80)}` }])
  expect(notice).not.toContain('\n')
  expect(notice).toContain('"Fix it" (savvy-heavy, agent a1) for 21 min, last note: first second xxx')
  expect(notice).toContain('x…. Read')
})

test('the workers line lists six, the still ones first, and counts the rest', () => {
  const at = (title: string, silentMs = 0) => ({ title, steps: '', silentMs })
  expect(workersLine([])).toBeUndefined()
  expect(workersLine([...'abcdef'].map(t => at(t)))).toBe('workers: a | b | c | d | e | f')
  expect(workersLine([...[...'abcdefg'].map(t => at(t)), at('h', STILL_AFTER_MS)])).toBe('workers: h · no sign for 20 min | a | b | c | d | e | +2')
})

test('a note in the workers line is cut to 60 characters', () => {
  expect(workersLine([{ title: 'a', steps: '1/2', note: 'n'.repeat(61) }])).toBe(`workers: a · 1/2 · ${'n'.repeat(59)}…`)
  expect(workersLine([{ title: 'a', steps: '1/2', note: 'n'.repeat(60) }])).toBe(`workers: a · 1/2 · ${'n'.repeat(60)}`)
})

test('a worker whose report is with its tester is not silent, and is heard again from that one\'s end', () => {
  const trial = { rounds: 0, run: { round: 1, startedAt: 10 * MINUTE } }
  expect(silenceOf(row('w1', { trial }), 24 * MINUTE)).toBeUndefined()
  // With the trial over, or a tester that can no longer be at work, it is silent as any other.
  expect(silenceOf(row('w1', { trial: { rounds: 1 } }), 24 * MINUTE)).toBe(24 * MINUTE)
  expect(silenceOf(row('w1', { trial }), 26 * MINUTE)).toBe(26 * MINUTE)
})
