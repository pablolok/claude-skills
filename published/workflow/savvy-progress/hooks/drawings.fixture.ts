// What the tests of the worker's card and of the Gantt share: invented rows, words, and a reader of the texts drawn.
import type { CircuitRun, CircuitTask, CircuitWords } from './circuit'
import { textWidth } from './text'
import type { Trail } from './trail'
import { gridOf } from './zones'
import type { Zone } from './zones'

export const MIN = 60_000
/** A round minute, so that a step of the clock is easy to see. */
export const AT = 1_800_000_000_000
export const WIDTHS = [240, 340, 430, 900]

export const CIRCUIT_WORDS: Record<'en' | 'it', CircuitWords> = {
  en: { lead: 'Orchestrator', messages: 'Messages', outside: 'Outside the plan', ready: 'ready to start', attempt: 'attempt', waitsFor: t => `waits for ${t}`, folded: n => `${n} finished`,
    tally: String, task: 'new task', again: 'another attempt', delivered: 'delivered', failed: 'error' },
  it: { lead: 'Direttore', messages: 'Messaggi', outside: 'Fuori dal piano', ready: 'pronto a partire', attempt: 'tentativo', waitsFor: t => `aspetta ${t}`, folded: n => `${n} finiti`,
    tally: String, task: 'nuovo compito', again: 'altro tentativo', delivered: 'consegnato', failed: 'errore' },
}

const COLORS: Record<string, string> = { heavy: '#D85A30', careful: '#BA7517', medium: '#378ADD', light: '#1D9E75' }
export const face = (tier: string) => ({ tag: tier, color: COLORS[tier] ?? '#888888', model: 'Opus 5.6 · high', figure: tier })
export const task = (title: string, after: number[] = [], tier = 'careful'): CircuitTask => ({ ...face(tier), key: title.toLowerCase(), title, after })
export const run = (worker: string, title: string, over: Partial<CircuitRun> = {}): CircuitRun => ({
  ...face('careful'), key: title.toLowerCase(), title, worker, isLive: true, state: 'running', startedAt: AT - 4 * MIN, round: 1, note: '', count: '', progress: null, ...over })
export const done = (from: number, to: number): Partial<CircuitRun> => ({ state: 'done', startedAt: AT + from * MIN, endedAt: AT + to * MIN, note: 'delivered' })

export const PLAIN = { css: '', figure: () => '<path d="M0 0h20v20z" fill="#D97757"/>', clock: (at: number) => new Date(at).toISOString().slice(11, 16),
  day: (at: number) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(at).getUTCDay()] ?? '' }

export const trail = (over: Partial<Trail> = {}): Trail => ({ spans: [], files: [], commands: [], last: [], ...over })

const LONG = 'MIGRATE THE WHOLE WAREHOUSE MODEL AND ITS WIDGETS, THEN CHECK'
export const longPlan = (n: number): CircuitTask[] =>
  Array.from({ length: n }, (_, i) => task(`${i % 3 ? 'Move the orders to the new model' : LONG} ${i}`, i < 3 ? [] : [i - 2, ...(i % 4 ? [] : [1])], ['heavy', 'careful', 'medium', 'light'][i % 4]))

/** The same place in a drawing, give or take what rounding moves. */
export const isNear = (a: number, b: number, by = .6): boolean => Math.abs(a - b) <= by

export type Label = { text: string; x: number; r: number; top: number; bottom: number; y: number; fill: string }
/** Every text of a source with the box it takes, monospace ones at the widest advance of their fonts. */
export const labelsOf = (source: string): Label[] =>
  [...source.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)" font-size="([\d.]+)"( font-weight="700")?( font-family="[^"]*")?(?: text-anchor="(\w+)")? fill="([^"]*)">([^<]*)</g)]
    .map(([, x, y, px, bold, mono, end, fill = '', body = '']) => {
      const [at, base, size] = [Number(x), Number(y), Number(px)]
      const written = body.replace(/&(\w+);/g, (_, name: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"' })[name] ?? '')
      const w = mono ? [...written].length * .6 * size : textWidth(written, size) * (bold ? 1.06 : 1)
      const left = end === 'end' ? at - w : end === 'middle' ? at - w / 2 : at
      return { text: written, x: left, r: left + w, top: base - size * .74, bottom: base + size * .2, y: base, fill }
    })

/** The texts out of a `W` wide drawing, and the pairs of texts one over the other. */
export const troubles = (source: string, W: number): string[] => {
  const all = labelsOf(source)
  const unread = (source.match(/<text /g)?.length ?? 0) - all.length
  const out = all.filter(l => l.x < 0 || l.r > W + .5).map(l => `out: ${l.text}`)
  const over = all.flatMap((a, i) => all.slice(i + 1).filter(b => a.x < b.r - .5 && b.x < a.r - .5 && a.top < b.bottom && b.top < a.bottom).map(b => `over: ${a.text} | ${b.text}`))
  return [...(unread ? [`unread: ${unread}`] : []), ...out, ...over]
}

export const textsOf = (source: string): string[] => labelsOf(source).map(l => l.text)
/** The dashed boxes: what is only foreseen. */
export const dashedOf = (source: string): { x: number; w: number }[] =>
  [...source.matchAll(/<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)" height="(?:14|16)"[^>]*stroke-dasharray/g)].map(([, x, w]) => ({ x: Number(x), w: Number(w) }))

/** Every class, id, keyframe and reference of a source that has not the prefix. */
export const strangers = (source: string, prefix: string): string[] =>
  [...source.matchAll(/(?: class="| id="|@keyframes |url\(#|href="#|animation:)([\w-]+)/g)].map(m => m[1] ?? '').filter(name => !name.startsWith(prefix) && name !== 'none')

/** Where a surface that stacks the pieces of the grid really puts each zone, as key: x, y, width, height. */
export const laidOut = (zones: readonly Zone[]): Record<string, number[]> => {
  const out: Record<string, number[]> = {}
  let y = 0
  for (const row of gridOf(zones)) {
    y += row.before
    let x = 0
    for (const { zone, before, above, w, h } of row.cells) {
      // A piece of less than nothing is not laid at all.
      x += Math.max(0, before)
      out[zone.key] = [x, y + Math.max(0, above), w, h]
      x += w
    }
    y += Math.max(...row.cells.map(cell => cell.above + cell.h))
  }
  return out
}

/** Where each zone should be: its own edges, in whole pixels. */
export const askedFor = (zones: readonly Zone[]): Record<string, number[]> => Object.fromEntries(zones.map(({ key, x, y, w, h }) => {
  const [left, top] = [Math.round(x), Math.round(y)]
  return [key, [left, top, Math.round(x + w) - left, Math.round(y + h) - top]]
}))
