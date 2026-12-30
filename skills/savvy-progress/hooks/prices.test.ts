import { expect, test } from 'claude-code/testing'

import { costOf, turnCostOf } from './prices'

const NONE = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
const MILLION = 1_000_000
const usd = (n: number): number => Math.round(n * 1e6) / 1e6

// USD per million tokens: input, output, cache read, 5-minute write, 1-hour write.
const LIST: [model: string, prices: [number, number, number, number, number]][] = [
  ['claude-fable-5-2', [8, 40, 0.2, 10, 16]],
  ['claude-mythos-5-2', [8, 40, 0.2, 10, 16]],
  ['claude-fable-5-1', [10, 50, 0.25, 12.5, 20]],
  ['claude-mythos-5-1', [10, 50, 0.25, 12.5, 20]],
  ['claude-fable-5', [10, 50, 1, 12.5, 20]],
  ['claude-opus-5-6', [4, 20, 0.2, 5, 8]],
  ['claude-opus-5-5', [4, 20, 0.2, 5, 8]],
  ['claude-opus-5', [5, 25, 0.5, 6.25, 10]],
  ['claude-opus-4-8', [5, 25, 0.5, 6.25, 10]],
  ['claude-opus-4-5', [5, 25, 0.5, 6.25, 10]],
  ['claude-sonnet-5-6', [2, 10, 0.1, 2.5, 4]],
  ['claude-sonnet-5-5', [2, 10, 0.1, 2.5, 4]],
  ['claude-sonnet-5', [2, 10, 0.2, 2.5, 4]],
  ['claude-sonnet-4-6', [3, 15, 0.3, 3.75, 6]],
  ['claude-sonnet-4', [3, 15, 0.3, 3.75, 6]],
  ['claude-haiku-4-5', [1, 5, 0.1, 1.25, 2]],
  // Dated and hosted ids of the same models.
  ['claude-opus-5-20250101', [5, 25, 0.5, 6.25, 10]],
  ['us.anthropic.claude-opus-4-5-20251101-v1:0', [5, 25, 0.5, 6.25, 10]],
  ['Claude-Opus-5-6[1m]', [4, 20, 0.2, 5, 8]],
  // Versions the list does not have take the newest one of their family; an unknown family takes Opus 5.6.
  ['claude-opus-5-7', [4, 20, 0.2, 5, 8]],
  ['claude-opus-6', [4, 20, 0.2, 5, 8]],
  ['claude-sonnet-6-1', [2, 10, 0.1, 2.5, 4]],
  ['some-other-model', [4, 20, 0.2, 5, 8]],
]

for (const [model, [input, output, cacheRead, write5m, write1h]] of LIST) {
  test(`${model} is priced by the list, kind of token by kind`, () => {
    expect(usd(costOf(model, { ...NONE, input_tokens: MILLION }))).toBe(input)
    expect(usd(costOf(model, { ...NONE, output_tokens: MILLION }))).toBe(output)
    expect(usd(costOf(model, { ...NONE, cache_read_input_tokens: MILLION }))).toBe(cacheRead)
    expect(usd(costOf(model, { ...NONE, cache_creation_input_tokens: MILLION }))).toBe(write5m)
    expect(usd(costOf(model, { ...NONE, cache_creation_input_tokens: MILLION, ephemeral_1h_input_tokens: MILLION }))).toBe(write1h)
  })
}

test('only the part of a cache write made for an hour takes the price of an hour', () => {
  const usage = { ...NONE, cache_creation_input_tokens: 300_000, ephemeral_1h_input_tokens: 100_000 }
  // 200,000 at $5 and 100,000 at $8 a million.
  expect(usd(costOf('claude-opus-5-6', usage))).toBe(1.8)
})

test('a Haiku 5.5 prompt up to 100,000 tokens has the base price, its cache reads and writes counted in it', () => {
  const usage = { input_tokens: 20_000, output_tokens: 10_000, cache_read_input_tokens: 50_000, cache_creation_input_tokens: 30_000 }
  // 0.002 + 0.005 + 0.0005 + 0.00375
  expect(usd(costOf('claude-haiku-5-5', usage))).toBe(0.01125)
})

test('a longer Haiku 5.5 prompt costs five times as much, its output too', () => {
  const usage = { input_tokens: 20_000, output_tokens: 10_000, cache_read_input_tokens: 50_000, cache_creation_input_tokens: 40_000 }
  // Five times 0.002 + 0.005 + 0.0005 + 0.005
  expect(usd(costOf('claude-haiku-5-5', usage))).toBe(0.0625)
})

test('a long output alone does not make a Haiku 5.5 prompt long', () => {
  expect(usd(costOf('claude-haiku-5-5', { ...NONE, output_tokens: MILLION }))).toBe(0.5)
})

test('the long prompt of another Haiku has the same price', () => {
  expect(usd(costOf('claude-haiku-4-5', { ...NONE, input_tokens: 200_000 }))).toBe(0.2)
})

test('the sum of a whole turn is not taken for one long prompt', () => {
  expect(usd(turnCostOf('claude-haiku-5-5', { ...NONE, input_tokens: MILLION }))).toBe(0.1)
})

for (const [family, newest] of [['fable', '5-2'], ['opus', '5-6'], ['sonnet', '5-6'], ['haiku', '5-5']] as const) {
  test(`a ${family} the list does not have is priced as its newest one`, () => {
    const used = { ...NONE, input_tokens: 1000, output_tokens: 1000 }
    expect(costOf(`claude-${family}-9-1`, used)).toBe(costOf(`claude-${family}-${newest}`, used))
  })
}
