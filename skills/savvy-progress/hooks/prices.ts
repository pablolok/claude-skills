// What a Claude request costs by the price list, for a host that keeps no cost ledger. Pure. The figure is then a floor: what is
// billed apart from a model step, an advisor's call or a compaction, is not in it.

export type Usage = {
  input_tokens: number
  output_tokens: number
  cache_read_input_tokens: number
  cache_creation_input_tokens: number
  /** The part of `cache_creation_input_tokens` written for an hour; the rest is for five minutes. */
  ephemeral_1h_input_tokens?: number
}

type Family = 'fable' | 'opus' | 'sonnet' | 'haiku'
/** USD per million tokens: input, output, cache read, 5-minute cache write, 1-hour cache write. */
type Rates = readonly [input: number, output: number, cacheRead: number, write5m: number, write1h: number]
/** `versions`: `4-x` is every version 4. */
type PriceLine = { family: Family; versions: readonly string[]; rates: Rates; longPrompt?: { over: number; times: number } }

// Read on 2026-12-29 at https://platform.claude.com/docs/en/about-claude/pricing. The newest version of a family comes first:
// it prices the versions the list does not have, and the first line an unknown family.
const PRICES: readonly [PriceLine, ...PriceLine[]] = [
  { family: 'opus', versions: ['5-6', '5-5'], rates: [4, 20, 0.2, 5, 8] },
  { family: 'opus', versions: ['5-0', '4-8', '4-7', '4-6', '4-5'], rates: [5, 25, 0.5, 6.25, 10] },
  { family: 'fable', versions: ['5-2'], rates: [8, 40, 0.2, 10, 16] },
  { family: 'fable', versions: ['5-1'], rates: [10, 50, 0.25, 12.5, 20] },
  { family: 'fable', versions: ['5-0', '4-x'], rates: [10, 50, 1, 12.5, 20] },
  { family: 'sonnet', versions: ['5-6', '5-5'], rates: [2, 10, 0.1, 2.5, 4] },
  { family: 'sonnet', versions: ['5-0'], rates: [2, 10, 0.2, 2.5, 4] },
  { family: 'sonnet', versions: ['4-x'], rates: [3, 15, 0.3, 3.75, 6] },
  { family: 'haiku', versions: ['5-5'], rates: [0.1, 0.5, 0.01, 0.125, 0.2], longPrompt: { over: 100_000, times: 5 } },
  { family: 'haiku', versions: ['5-0', '4-x', '3-x'], rates: [1, 5, 0.1, 1.25, 2] },
]

const FAMILIES: readonly [RegExp, Family][] = [[/fable|mythos/, 'fable'], [/opus/, 'opus'], [/sonnet/, 'sonnet'], [/haiku/, 'haiku']]
// `opus-5-6`, and `opus-5` with a date after it: a minor version has two digits at most.
const VERSION = /(?:fable|mythos|opus|sonnet|haiku)-(\d+)(?:-(\d{1,2}))?(?!\d)/

const priceLineOf = (model: string): PriceLine => {
  const id = model.toLowerCase()
  const family = FAMILIES.find(([name]) => name.test(id))?.[1]
  const [, major = '', minor = '0'] = VERSION.exec(id) ?? []
  const lines = PRICES.filter(line => line.family === family)
  return lines.find(line => line.versions.some(version => version === `${major}-${minor}` || version === `${major}-x`))
    ?? lines[0] ?? PRICES[0]
}

const priced = ([input, output, cacheRead, write5m, write1h]: Rates, u: Usage): number => {
  const writes = u.cache_creation_input_tokens || 0
  const hourWrites = Math.min(u.ephemeral_1h_input_tokens || 0, writes)
  return ((u.input_tokens || 0) * input + (u.output_tokens || 0) * output + (u.cache_read_input_tokens || 0) * cacheRead
    + (writes - hourWrites) * write5m + hourWrites * write1h) / 1e6
}

const promptOf = (u: Usage): number =>
  (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0)

/** One request. */
export const costOf = (model: string, u: Usage): number => {
  const { rates, longPrompt } = priceLineOf(model)
  return priced(rates, u) * (longPrompt && promptOf(u) > longPrompt.over ? longPrompt.times : 1)
}

/** The requests of a turn summed: how long each prompt was cannot be told from it, so none is taken for a long one. */
export const turnCostOf = (model: string, u: Usage): number => priced(priceLineOf(model).rates, u)
