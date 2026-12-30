// The money under the Gantt: the flow's cost split in its parts, and the costliest tasks. Pure: what `money.ts` worked out
// comes in, the drawing and its words go out.
import type { CircuitWords } from './circuit'
import { costOfTask } from './money'
import type { Money, MoneyPart, TaskMoney, TaskPart } from './money'
import { COLOR, cut, HEADING, LABEL, rect, steadyWidth, text, widthOf } from './sketch'
import { fmtCost } from './text'

export type MoneyWords = {
  moneyWent: string
  firstRound: string
  furtherRounds: string
  stoppedEarly: string
  costliest: string
  /** Said where there is no ledger, whose total is then the workers' alone. */
  leadUnknown: string
}

export const MONEY_WORDS: Readonly<Record<'en' | 'it', MoneyWords>> = {
  en: { moneyWent: 'Where the money went', firstRound: 'Tasks, first round', furtherRounds: 'Further rounds', stoppedEarly: 'Stopped before the end',
    costliest: 'The costliest tasks', leadUnknown: 'Orchestrator\'s cost is not known here' },
  it: { moneyWent: 'Dove sono andati i soldi', firstRound: 'Compiti, primo giro', furtherRounds: 'Giri in più', stoppedEarly: 'Fermati prima della fine',
    costliest: 'I compiti più costosi', leadUnknown: 'Il costo del direttore qui non è noto' },
}

type SectionWords = Pick<CircuitWords, 'lead' | 'outside'> & MoneyWords

const PART_COLOR: Readonly<Record<MoneyPart, string>> = {
  orchestrator: COLOR.model, firstRound: COLOR.delivered, furtherRounds: COLOR.redTests, stopped: COLOR.failed, outside: COLOR.dashed,
}
const PARTS: readonly MoneyPart[] = ['orchestrator', 'firstRound', 'furtherRounds', 'stopped', 'outside']
const TASK_PARTS: readonly TaskPart[] = ['firstRound', 'furtherRounds', 'stopped']
const labelOf = (part: MoneyPart, words: SectionWords): string => ({
  orchestrator: words.lead, firstRound: words.firstRound, furtherRounds: words.furtherRounds, stopped: words.stoppedEarly, outside: words.outside,
})[part]

/** Too small to be told from nothing: also what is left of a difference between two sums. */
const isShown = (usd: number): boolean => fmtCost(usd) !== fmtCost(0)
const sumOf = (amounts: readonly number[]): number => amounts.reduce((sum, amount) => sum + amount, 0)

/** The whole percents of the amounts, which add up to 100: what rounding down leaves goes where it took most. */
const sharesOf = (amounts: readonly number[]): number[] => {
  const all = sumOf(amounts)
  const exact = amounts.map(amount => (amount / all) * 100)
  const left = 100 - sumOf(exact.map(Math.floor))
  const raised = new Set(exact.map((share, i) => ({ i, rest: share - Math.floor(share) })).sort((a, b) => b.rest - a.rest).slice(0, left).map(({ i }) => i))
  return exact.map((share, i) => Math.floor(share) + (raised.has(i) ? 1 : 0))
}
const shareText = (share: number): string => (share ? `${share}%` : '<1%')

type Piece = { usd: number; color: string }
/** `room` is as long as `all` dollars are, `gap` what parts two pieces. */
type Bar = { x: number; y: number; h: number; room: number; all: number; gap: number; radius: number }
const LEAST_PIECE = 2
/** The pieces one after the other. Each can be seen, however small, and the longest makes the room for that. */
const splitBar = (pieces: readonly Piece[], { x, y, h, room, all, gap, radius }: Bar): string => {
  const widths = pieces.map(({ usd }) => Math.max(LEAST_PIECE + gap, (room * usd) / all))
  const longest = widths.indexOf(Math.max(...widths))
  const over = Math.max(0, sumOf(widths) - room)
  let left = x
  return pieces.map(({ color }, i) => {
    const w = (widths[i] ?? 0) - (i === longest ? over : 0)
    const piece = rect(left, y, w - gap, h, color, ` rx="${radius}"`)
    left += w
    return piece
  }).join('')
}

const PAD = 16
const LABEL_X = PAD + 15
const LINE = { size: 11.5 }
const PART_LINE = 18
const TASK_LINE = 20
const TASKS_SHOWN = 4
// The shares' column on the right of the costs, then what parts a figure from what is before it.
const SHARES_W = 40
const COST_GAP = 6
const TASK_COST_W = 48

/** The markup under the last line written, the last line of its own, and what it says in words. */
export type MoneySection = { markup: string; bottom: number; alt: string }

const tasksMarkup = (tasks: readonly TaskMoney[], W: number, y: number, words: SectionWords): { markup: string; bottom: number } => {
  const costs = tasks.map(task => fmtCost(costOfTask(task)))
  const barX = W * .5
  const costW = Math.max(TASK_COST_W, ...costs.map(cost => steadyWidth(cost, LINE) + COST_GAP))
  const most = Math.max(...tasks.map(costOfTask))
  const rows = tasks.map((task, i) => {
    const rowY = y + (i + 1) * TASK_LINE
    const pieces = TASK_PARTS.filter(part => isShown(task[part])).map(part => ({ usd: task[part], color: PART_COLOR[part] }))
    return text(PAD, rowY, cut(task.title, barX - PAD - 10, LINE), { ...LINE, fill: COLOR.text })
      + splitBar(pieces, { x: barX, y: rowY - 9, h: 10, room: W - PAD - costW - barX, all: most, gap: 1, radius: 2 })
      + text(W - PAD, rowY, costs[i] ?? '', { ...LINE, fill: COLOR.soft, end: 'end' })
  })
  return { markup: text(PAD, y, cut(words.costliest, W - 2 * PAD), { fill: COLOR.quiet }) + rows.join(''), bottom: y + tasks.length * TASK_LINE }
}

/** Where the flow's `total` went, `W` wide, under `y`, the last line written; undefined while no part has a cost to show. */
export const moneySection = (money: Money, total: string, W: number, y: number, words: SectionWords): MoneySection | undefined => {
  const parts = PARTS.map(part => ({ usd: money.parts[part], color: PART_COLOR[part], label: labelOf(part, words) })).filter(part => isShown(part.usd))
  if (!parts.length) return undefined
  const shares = sharesOf(parts.map(part => part.usd)).map(shareText)
  const right = W - PAD
  const titleY = y + 34
  const costsRight = right - SHARES_W
  let bottom = titleY + 40 - PART_LINE
  let markup = text(PAD, titleY, cut(words.moneyWent, right - PAD - widthOf(total, HEADING) - COST_GAP, HEADING), HEADING) + text(right, titleY, total, { ...HEADING, end: 'end' })
    + splitBar(parts, { x: PAD, y: titleY + 10, h: 14, room: right - PAD, all: sumOf(parts.map(part => part.usd)), gap: 2, radius: 3 })
  parts.forEach(({ usd, color, label }, i) => {
    const cost = fmtCost(usd)
    bottom += PART_LINE
    markup += rect(PAD, bottom - 8, 9, 9, color, ' rx="2"') + text(LABEL_X, bottom, cut(label, costsRight - steadyWidth(cost, LINE) - COST_GAP - LABEL_X, LINE), LINE)
      + text(costsRight, bottom, cost, { ...LINE, end: 'end' }) + text(right, bottom, shares[i] ?? '', { ...LINE, fill: COLOR.quiet, end: 'end' })
  })
  if (!money.isOrchestratorKnown) {
    bottom += PART_LINE
    markup += text(PAD, bottom, cut(words.leadUnknown, right - PAD, LABEL), LABEL)
  }
  const costliest = money.tasks.filter(task => TASK_PARTS.some(part => isShown(task[part]))).slice(0, TASKS_SHOWN)
  if (costliest.length) {
    const list = tasksMarkup(costliest, W, bottom + 30, words)
    markup += list.markup
    bottom = list.bottom
  }
  const said = parts.map(({ usd, label }, i) => `${label} ${fmtCost(usd)} (${shares[i]})`).join(', ')
  return { markup, bottom, alt: [`${words.moneyWent} ${total}: ${said}`, ...(money.isOrchestratorKnown ? [] : [words.leadUnknown])].join(' · ') }
}
