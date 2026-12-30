// What some dollars took of a plan, and how the drawings say it. Pure: dollars and rates come in, figures go out. Claude and
// Codex are two plans, so a share is always of one family, and two of them are never added up.
import type { PlanFamily, PlanRates, PlanWindowKey, WindowRates } from '../types'
import { FAMILIES, WINDOWS } from './plan-rate'
import { fmtShare, isCostShown } from './text'

export const FAMILY_NAME: Readonly<Record<PlanFamily, string>> = { claude: 'Claude', codex: 'Codex' }

export type ShareWords = {
  fiveHours: string
  week: string
  /** Where there is little room. */
  weekShort: string
  /** What the figures of a list are percents of. */
  ofFiveHours: string
}

export const SHARE_WORDS: Readonly<Record<'en' | 'it', ShareWords>> = {
  en: { fiveHours: '5h', week: 'week', weekShort: 'week', ofFiveHours: '% of the 5 hours' },
  it: { fiveHours: '5 ore', week: 'settimana', weekShort: 'sett.', ofFiveHours: '% delle 5 ore' },
}

/** A percent of one window of a plan. */
export type PlanShare = { window: PlanWindowKey; percent: number }
export type FamilyShare = PlanShare & { family: PlanFamily }

const WHOLE = 100

/** What some dollars, where they are known, took of a plan whose rates may not be. */
export type PlanCost = { usd: number | undefined; rates: WindowRates | undefined }

const shareOf = ({ usd, rates }: PlanCost, window: PlanWindowKey): PlanShare | undefined => {
  const rate = rates?.[window]
  return usd === undefined || !isCostShown(usd) || rate === undefined ? undefined : { window, percent: usd * rate }
}

const isOverFiveHours = (share: PlanShare | undefined): boolean => share?.window === 'fiveHour' && share.percent > WHOLE

/** The share of each window whose rate is known. One over the whole 5 hours says nothing more of them: the week is left. */
export const planShares = (usd: number, rates: WindowRates | undefined): PlanShare[] =>
  WINDOWS.flatMap(window => {
    const share = shareOf({ usd, rates }, window)
    return share && !isOverFiveHours(share) ? [share] : []
  })

/** The shares of costs drawn under one label, all of one window: the 5 hours, or the week once one of them is over the whole of
 * those. None for a cost whose rate for that window is not known. */
export const sharesInOneWindow = (costs: readonly PlanCost[]): (PlanShare | undefined)[] => {
  const ofFiveHours = costs.map(cost => shareOf(cost, 'fiveHour'))
  return ofFiveHours.some(isOverFiveHours) ? costs.map(cost => shareOf(cost, 'week')) : ofFiveHours
}

/** The one share that stands beside a cost: of the 5 hours, or of the week where it is over the whole of them. */
export const planShare = (usd: number | undefined, rates: WindowRates | undefined): PlanShare | undefined =>
  usd === undefined || rates?.fiveHour === undefined ? undefined : planShares(usd, rates)[0]

/** Of dollars taken from more than one plan, the greatest share; undefined while the share of one of them is not known, as it
 * may be the greatest. */
export const greatestShare = (usd: Readonly<Record<PlanFamily, number>>, rates: PlanRates): FamilyShare | undefined => {
  const shares = FAMILIES.filter(family => isCostShown(usd[family])).map(family => {
    const rate = rates[family]?.fiveHour
    return { family, fiveHours: rate === undefined ? Infinity : usd[family] * rate }
  })
  const greatest = shares.reduce<(typeof shares)[number] | undefined>((most, share) => (most && most.fiveHours >= share.fiveHours ? most : share), undefined)
  const share = greatest && planShare(usd[greatest.family], rates[greatest.family])
  return share && { ...share, family: greatest.family }
}

/** `5h 15%`: the share by the name of its window. */
export const namedShare = ({ window, percent }: PlanShare, words: ShareWords): string =>
  `${window === 'fiveHour' ? words.fiveHours : words.week} ${fmtShare(percent)}`

/** `$38.2 · 15%`: the cost and its share, under a label that names the window. */
export const costWithPercent = (cost: string, share: PlanShare | undefined): string => share ? `${cost} · ${fmtShare(share.percent)}` : cost

/** The same in a list whose shares are of the 5 hours unless they say the week: `$148 · 5% week`. */
export const costWithShare = (cost: string, share: PlanShare | undefined, words: ShareWords): string =>
  `${costWithPercent(cost, share)}${share?.window === 'week' ? ` ${words.weekShort}` : ''}`

/** Whether one of the shares is of the 5 hours, which its figure does not say. */
export const hasFiveHours = (shares: readonly (PlanShare | undefined)[]): boolean => shares.some(share => share?.window === 'fiveHour')

/** The label over shares of one window, which it names; the first is the one in full, where there is room for it. */
export const windowLabels = (label: string, window: PlanWindowKey, words: ShareWords): readonly [string, ...string[]] => {
  const named = (name: string): string => `${label} · ${name}`
  if (window === 'fiveHour') return [named(words.fiveHours)]
  return words.weekShort === words.week ? [named(words.week)] : [named(words.week), named(words.weekShort)]
}

/** The same in full, for an alternative text: `$2.40 (Codex 5h 31%)`. */
export const saidWithShare = (cost: string, share: FamilyShare | undefined, words: ShareWords): string =>
  share ? `${cost} (${FAMILY_NAME[share.family]} ${namedShare(share, words)})` : cost
