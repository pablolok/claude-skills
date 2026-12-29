import { expect, test } from 'claude-code/testing'

import { recordStep } from './step-log'

test('a report without any declared total leaves the step history absent', () => {
  expect(recordStep({}, { done: 2, total: 0, note: 'Checking orders' }, 1000)).toBeUndefined()
})

test('an unnamed step gets its name and preserves its first timestamp', () => {
  const stepLog = recordStep({}, { done: 0, total: 2 }, 1000)
  expect(stepLog).toEqual([{ index: 0, startedAt: 1000 }])
  expect(recordStep({ stepLog }, { done: 0, total: 2, note: 'Check orders' }, 2000)).toEqual([
    { index: 0, name: 'Check orders', startedAt: 1000 },
  ])
})

test('the first note is the name and a repeated name clears the later activity', () => {
  const step = { index: 0, name: 'Check orders', startedAt: 1000 }
  const stepLog = recordStep({ stepLog: [step] }, { done: 0, total: 3, note: 'Read an export' }, 2000)
  expect(stepLog).toEqual([{ ...step, note: 'Read an export' }])
  expect(recordStep({ stepLog }, { done: 0, total: 3, note: 'Check orders' }, 3000)).toEqual([step])
})

test('a jump closes the previous observed step and leaves the intervening indices unknown', () => {
  const step = Object.freeze({ index: 0, name: 'Check orders', startedAt: 1000 })
  const previous = Object.freeze({ stepDone: 0, stepLog: Object.freeze([step]) })
  const report = { done: 3, total: 5, note: 'Compare reports' }
  const expected = [{ ...step, endedAt: 3000 }, { index: 3, name: 'Compare reports', startedAt: 3000 }]
  expect(recordStep(previous, report, 3000)).toEqual(expected)
  expect(recordStep(previous, report, 3000)).toEqual(expected)
  expect(previous.stepLog).toEqual([{ index: 0, name: 'Check orders', startedAt: 1000 }])
})

test('the final report closes the open step without taking the final note as a new name', () => {
  const step = { index: 1, name: 'Compare reports', startedAt: 1000 }
  expect(recordStep({ stepDone: 1, stepLog: [step] }, { done: 2, total: 2, note: 'Delivered' }, 2000)).toEqual([
    { ...step, endedAt: 2000 },
  ])
})

test('a lower done count starts the history again', () => {
  const stepLog = [{ index: 0, name: 'Old read', startedAt: 1000, endedAt: 2000 }, { index: 1, name: 'Old check', startedAt: 2000 }]
  expect(recordStep({ stepDone: 1, stepLog }, { done: 0, total: 3, note: 'Read again' }, 3000)).toEqual([
    { index: 0, name: 'Read again', startedAt: 3000 },
  ])
})

test('raising or lowering only the total preserves the history', () => {
  const stepLog = [{ index: 0, name: 'Read', startedAt: 1000, endedAt: 2000 }, { index: 1, name: 'Check', startedAt: 2000 }]
  const grown = recordStep({ stepDone: 1, stepLog }, { done: 1, total: 7 }, 3000)
  expect(grown).toEqual(stepLog)
  expect(recordStep({ stepDone: 1, stepLog: grown }, { done: 1, total: 3 }, 4000)).toEqual(stepLog)
  expect(recordStep({ stepDone: 1, stepLog: grown }, { done: 1, total: 1 }, 5000)).toEqual([
    { index: 0, name: 'Read', startedAt: 1000, endedAt: 2000 }, { index: 1, name: 'Check', startedAt: 2000, endedAt: 5000 },
  ])
})

test('a name and an activity keep only their first 120 characters', () => {
  const name = 'a'.repeat(120), note = 'b'.repeat(120)
  const stepLog = recordStep({}, { done: 0, total: 2, note: ` ${name}bc ` }, 1000)
  expect(recordStep({ stepLog }, { done: 0, total: 2, note: `${note}cd` }, 2000)).toEqual([
    { index: 0, name, note, startedAt: 1000 },
  ])
})

test('the forty most recent observed steps survive the cap', () => {
  const stepLog = Array.from({ length: 40 }, (_, index) => ({ index, name: `Check ${index}`, startedAt: index * 1000, ...(index < 39 ? { endedAt: (index + 1) * 1000 } : {}) }))
  const recorded = recordStep({ stepDone: 39, stepLog }, { done: 40, total: 42, note: 'Write the report' }, 40_000)
  expect(recorded).toEqual([
    ...stepLog.slice(1, 39), { index: 39, name: 'Check 39', startedAt: 39_000, endedAt: 40_000 }, { index: 40, name: 'Write the report', startedAt: 40_000 },
  ])
})
