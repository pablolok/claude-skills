// How much of a plan's window a dollar takes, measured by one session and kept between all of them. Every session of the user moves
// the window, and each one sees its own spend alone: the others can only make a value too high, so the low ones are the
// nearest. Pure: readings come in, stretches and values go out; the store and the state are the register's.
import type { CodexStretches, KeptRate, KeptRates, PlanFamily, PlanRates, PlanStretch, PlanUsage, PlanWindow, PlanWindowKey, SpendPoint, WindowStretches } from '../types'
import { MINUTE_MS } from './sketch'

/** A value just measured, of one window of a family's plan. */
export type FoundRate = KeptRate & { family: PlanFamily; key: PlanWindowKey }
/** A relay's status: the plan as Codex last gave it, and what its session had cost. `isLast`: its writer has written the last. */
export type CodexReading = { name: string; plan: PlanUsage; usd: number; isLast: boolean }

export const FAMILIES: readonly PlanFamily[] = ['claude', 'codex']
export const WINDOWS: readonly PlanWindowKey[] = ['fiveHour', 'week']
// The percent comes rounded: over fewer points the rounding weighs too much.
const MIN_POINTS: Readonly<Record<PlanWindowKey, number>> = { fiveHour: 5, week: 2 }
// Over less than this, what the window moved is nearly all of other sessions: the value would be many times too high.
const MIN_SPENT_USD = 0.5
// The whole of a window for the least spend that is measured: no stretch gives more.
const MOST_RATE = 100 / MIN_SPENT_USD
// Codex gives the reset of one window a second apart between readings; two windows are hours apart.
const SAME_RESET_MS = 5 * MINUTE_MS
const WINDOWS_KEPT = 20
const KEPT_MS = 14 * 24 * 60 * MINUTE_MS
// From this many windows the lowest value may be a wrong one, which would rule for as long as it is kept: the next is used.
const WINDOWS_TO_DOUBT = 4

const isSameReset = (a: string, b: string): boolean => Math.abs(Date.parse(a) - Date.parse(b)) <= SAME_RESET_MS

// What a reading does to a stretch: where it goes on from, and whether it gives a value of what came before.
type Rule = (last: PlanStretch | undefined, here: SpendPoint) => { start: SpendPoint | undefined; isTelling: boolean }

// The percent and the spend are read together, over and over. The figure is exact only where the percent has just risen, and a
// percent that stands still beside a growing spend is an old one.
const claudeRule: Rule = (last, here) => {
  const hasRisen = last !== undefined && here.percentUsed > last.percentUsed
  return { start: last?.start ?? (hasRisen ? here : undefined), isTelling: hasRisen }
}

// The spend is known only when the turn ends, and may be written beside a percent read before it: that pair would give too low
// a value. The last status alone has both after the end. A stretch goes on from it, so it tells once however often it is read.
const codexRule = (isLast: boolean): Rule => (last, here) => ({ start: isLast ? here : last?.start ?? here, isTelling: isLast })

const rateBetween = (key: PlanWindowKey, start: SpendPoint, end: SpendPoint): number | undefined => {
  const moved = end.percentUsed - start.percentUsed, spent = end.usd - start.usd
  return moved >= MIN_POINTS[key] && spent >= MIN_SPENT_USD ? moved / spent : undefined
}

type Followed<Stretches> = { stretches: Stretches; found: FoundRate[] }

// Another reset, or a percent that fell, is a window that began again.
const heldIn = (stretch: PlanStretch | undefined, window: PlanWindow & { resetsAt: string }): PlanStretch | undefined =>
  stretch && isSameReset(stretch.resetsAt, window.resetsAt) && window.percentUsed >= stretch.percentUsed ? stretch : undefined

function followedPlan(family: PlanFamily, rule: Rule, before: WindowStretches, plan: PlanUsage, usd: number): Followed<WindowStretches> {
  const stretches: WindowStretches = { ...before }
  const found: FoundRate[] = []
  for (const key of WINDOWS) {
    const { percentUsed, resetsAt } = plan[key] ?? {}
    // Without its reset a window cannot be told from the next one.
    if (percentUsed === undefined || resetsAt === undefined) continue
    const last = heldIn(before[key], { percentUsed, resetsAt })
    const here = { percentUsed, usd }
    const { start, isTelling } = rule(last, here)
    const stretch: PlanStretch = { resetsAt: last?.resetsAt ?? resetsAt, ...here, ...(start ? { start } : {}) }
    stretches[key] = stretch
    const rate = last?.start && isTelling ? rateBetween(key, last.start, here) : undefined
    if (rate !== undefined) found.push({ family, key, resetsAt: stretch.resetsAt, rate })
  }
  return { stretches, found }
}

/** Claude's stretches after a reading of the plan, with what the session had spent at that moment. */
export const followedClaude = (before: WindowStretches | undefined, plan: PlanUsage, usd: number): Followed<WindowStretches> =>
  followedPlan('claude', claudeRule, before ?? {}, plan, usd)

/** Codex's stretches, one for each status name, after a look at the statuses of `relays`. One of them that could not be read
 * keeps its stretch; that of any other name goes. */
export function followedCodex(before: CodexStretches | undefined, relays: ReadonlySet<string>, readings: readonly CodexReading[]): Followed<CodexStretches> {
  const stretches: CodexStretches = Object.fromEntries(Object.entries(before ?? {}).filter(([name]) => relays.has(name)))
  const found: FoundRate[] = []
  for (const { name, plan, usd, isLast } of readings) {
    const followed = followedPlan('codex', codexRule(isLast), stretches[name] ?? {}, plan, usd)
    stretches[name] = followed.stretches
    found.push(...followed.found)
  }
  return { stretches, found }
}

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)

const keptRateFrom = (value: unknown): KeptRate[] =>
  isObject(value) && typeof value.resetsAt === 'string' && Number.isFinite(Date.parse(value.resetsAt)) &&
  typeof value.rate === 'number' && value.rate > 0 && value.rate <= MOST_RATE ? [{ resetsAt: value.resetsAt, rate: value.rate }] : []

/** The store's value read as the kept rates; what is no such value is left out. */
export const keptRatesFrom = (value: unknown): KeptRates => {
  const kept: KeptRates = {}
  for (const family of FAMILIES) {
    const windows = isObject(value) ? value[family] : undefined
    for (const key of WINDOWS) {
      const rates = isObject(windows) ? windows[key] : undefined
      const known = Array.isArray(rates) ? rates.flatMap(keptRateFrom) : []
      if (known.length) kept[family] = { ...kept[family], [key]: known }
    }
  }
  return kept
}

const isRecent = ({ resetsAt }: KeptRate, at: number): boolean => Date.parse(resetsAt) >= at - KEPT_MS

const withRate = (rates: readonly KeptRate[], { resetsAt, rate }: KeptRate, at: number): KeptRate[] => {
  const others = rates.filter(kept => !isSameReset(kept.resetsAt, resetsAt))
  return [...others, { resetsAt, rate }].filter(kept => isRecent(kept, at))
    .sort((a, b) => Date.parse(a.resetsAt) - Date.parse(b.resetsAt)).slice(-WINDOWS_KEPT)
}

/** The kept rates with the values just found in, each window with its lowest; the same object when none of them is lower. */
export const withFound = (kept: KeptRates, found: readonly FoundRate[], at: number): KeptRates =>
  found.reduce((all, { family, key, resetsAt, rate }) => {
    const rates = all[family]?.[key] ?? []
    if (rates.some(known => isSameReset(known.resetsAt, resetsAt) && known.rate <= rate)) return all
    return { ...all, [family]: { ...all[family], [key]: withRate(rates, { resetsAt, rate }, at) } }
  }, kept)

const trustedOf = (rates: readonly number[]): number | undefined =>
  [...rates].sort((a, b) => a - b)[rates.length < WINDOWS_TO_DOUBT ? 0 : 1]

/** The percent of each window that a dollar of each family takes: the lowest kept, the second lowest once four windows are;
 * none for a window never measured. */
export const ratesOf = (kept: KeptRates, at: number): PlanRates => {
  const rates: PlanRates = {}
  for (const family of FAMILIES) {
    for (const key of WINDOWS) {
      const rate = trustedOf((kept[family]?.[key] ?? []).filter(known => isRecent(known, at)).map(known => known.rate))
      if (rate !== undefined) rates[family] = { ...rates[family], [key]: rate }
    }
  }
  return rates
}
