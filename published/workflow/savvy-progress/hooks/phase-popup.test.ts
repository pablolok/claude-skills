// The popup of a phase, through the Gantt that puts it over its drawing.
import { expect, test } from 'claude-code/testing'

import type { EntryPhase, PhasePress } from '../types'
import { AT, CIRCUIT_WORDS, done, labelsOf, MIN, PLAIN, run, task, textsOf, troubles, WIDTHS } from './drawings.fixture'
import { gantt, GANTT_WORDS } from './gantt'
import type { GanttInput, GanttLook } from './gantt'
import { linesOf, LINE_WORDS } from './round-lines'
import { roundsOf } from './rounds'
import { SOURCE_LIMIT } from './sketch'
import { gridOf } from './zones'
import type { Zone } from './zones'

const LOOKS: Record<'en' | 'it', GanttLook> = { en: { ...PLAIN, words: { ...CIRCUIT_WORDS.en, ...GANTT_WORDS.en } }, it: { ...PLAIN, words: { ...CIRCUIT_WORDS.it, ...GANTT_WORDS.it } } }
// Orders is delivered, Check is at work, Export comes after it.
const TASKS = [task('Orders'), task('Check', [1]), task('Export', [2])]
const RUNS = [run('a', 'Orders', { ...done(-20, -10), isLive: false }), run('b', 'Check')]
const PHASES: EntryPhase[] = [
  { name: 'P1', label: 'Read the orders', state: 'done', about: 'Each order has a row.', note: 'seen in use' }, { name: 'P2', label: 'Store them', state: 'verify' },
  { name: 'P3', label: 'Check them', state: 'active', about: 'No order is lost.', note: 'since Monday' }, { name: 'P4', label: 'Send them', state: 'planned' },
]
const numbered = (n: number, over: Partial<EntryPhase> = {}): EntryPhase[] => Array.from({ length: n }, (_, i) => ({ name: `P${i + 1}`, label: `Step ${i + 1}`, state: 'planned', ...over }))

type Case = { phases?: EntryPhase[]; current?: string; W?: number; lang?: 'en' | 'it'; input?: Partial<GanttInput> }
const drawn = (phasePress: PhasePress | undefined, { phases = PHASES, current = 'P3', W = 430, lang = 'en', input = {} }: Case = {}) =>
  gantt({ tasks: TASKS, runs: RUNS, durations: { careful: [10 * MIN] }, lead: 'Opus', entry: { id: 'BKLG-001', isFound: true, title: 'Order desk', current, phases, next: [] }, ...(phasePress ? { phasePress } : {}), ...input }, W, LOOKS[lang], AT)
const popupOf = (press: PhasePress, over: Case = {}) => {
  const { popup } = drawn(press, over)
  if (!popup) throw new Error('Expected a popup')
  return popup
}
const said = (press: PhasePress, over: Case = {}) => textsOf(popupOf(press, over).source)

/** The box of a popup, and where its pointer's tip is. */
const boxOf = (source: string) => {
  const [, left, top, tipX, tipY, right, bottom, stroke] = /<path d="M([\d.]+) ([\d.]+)H[\d.]+L([\d.]+) ([\d.]+)L[\d.]+ [\d.]+H([\d.]+)a.*?V([\d.]+)a[^"]*" fill="[^"]*" stroke="([^"]*)"/.exec(source) ?? []
  return { left: Number(left) - 8, top: Number(top), right: Number(right) + 8, bottom: Number(bottom) + 8, tipX: Number(tipX), tipY: Number(tipY), stroke }
}
/** Where the grid of buttons really puts each zone. */
const placed = (zones: Zone[]) => {
  const out: Record<string, { x: number; y: number; right: number; bottom: number }> = {}
  let y = 0
  for (const row of gridOf(zones)) {
    y += row.before
    let x = 0
    let bottom = y
    for (const { before, cells } of row.columns) {
      x += before
      let down = y
      for (const { zone, above, w, h } of cells) {
        out[zone.key] = { x, y: down + above, right: x + w, bottom: down + above + h }
        down += above + h
      }
      x += cells[0]?.w ?? 0
      bottom = Math.max(bottom, down)
    }
    y = bottom
  }
  return out
}
const zoneOf = (zones: Zone[], label: string): Zone => {
  const zone = zones.find(z => z.label === label)
  if (!zone) throw new Error(`no zone says ${label}`)
  return zone
}

test('with none pressed there is no popup', () => {
  expect(drawn(undefined).popup).toBeUndefined()
})

test('the phase under way says what it delivers and how far the flow is, not its note', () => {
  expect(said({ phase: 'P3' })).toEqual(['P3 Check them', 'under way', 'No order is lost.', '1 worker at work · 1 of 3 tasks delivered'])
})

test('another phase says its note, and not what the flow is doing', () => {
  expect(said({ phase: 'P1' })).toEqual(['P1 Read the orders', 'done', 'Each order has a row.', 'seen in use'])
})

test('with nobody at work the phase under way says the tasks alone', () => {
  expect(said({ phase: 'P3' }, { input: { runs: RUNS.slice(0, 1) } }).at(-1)).toBe('1 of 3 tasks delivered')
})

test('with nothing planned the phase under way says what it delivers and no more', () => {
  expect(said({ phase: 'P3' }, { input: { tasks: [], runs: [] } })).toEqual(['P3 Check them', 'under way', 'No order is lost.'])
})

test('two runs of one worker are one worker at work', () => {
  const both = [...RUNS, run('b', 'Export')]
  expect(said({ phase: 'P3' }, { input: { runs: both } }).at(-1)).toBe('1 worker at work · 1 of 3 tasks delivered')
  expect(said({ phase: 'P3' }, { input: { runs: [...both, run('c', 'Export')] } }).at(-1)).toBe('2 workers at work · 1 of 3 tasks delivered')
})

test('what runs outside the flow is not counted', () => {
  const course = { rounds: [{ name: 'Forms', openedAt: AT - 30 * MIN }], finishedAt: AT - 5 * MIN }
  const tasks = TASKS.map(t => ({ ...t, flowRound: 1 }))
  const runs = [RUNS[0]!, run('z', 'Look it up', { startedAt: AT - MIN })]
  const { lines } = linesOf(roundsOf(course, tasks, runs, AT), { course, presses: [] }, LINE_WORDS.en)
  expect(said({ phase: 'P3' }, { input: { tasks, runs, lines } }).at(-1)).toBe('1 of 3 tasks delivered')
})

test('a phase with no words shows its name and state in a box of one line', () => {
  expect(said({ phase: 'P2' })).toEqual(['P2 Store them', 'to verify'])
  const box = boxOf(popupOf({ phase: 'P2' }).source)
  expect(box.bottom - box.top).toBe(35)
})

for (const [lang, words] of [['en', ['done', 'to verify', 'under way', 'not started']], ['it', ['fatta', 'da verificare', 'in corso', 'da iniziare']]] as const) {
  test(`every state has its word at the right, in the color of the box (${lang})`, () => {
    const colors = ['#4fd69c', '#b79cff', '#8fc4ff', '#93a29f']
    for (const [i, phase] of ['P1', 'P2', 'P3', 'P4'].entries()) {
      const { source } = popupOf({ phase }, { lang })
      const word = labelsOf(source).find(l => l.text === words[i])!
      const box = boxOf(source)
      expect([phase, word.fill, Math.round(word.r)]).toEqual([phase, colors[i], box.right - 14])
      expect(box.stroke).toBe(word.fill)
    }
  })
}

test('what it delivers takes five lines at most, a note two, the last cut', () => {
  const long = numbered(3, { about: 'Each order has a row. '.repeat(28), note: 'published, to be seen in use. '.repeat(12) })
  const lines = said({ phase: 'P1' }, { phases: long, current: 'P2' }).slice(2)
  expect(lines).toHaveLength(7)
  expect([lines[4], lines[6]].every(l => l!.endsWith('…'))).toBe(true)
  expect(lines[3]!.endsWith('…')).toBe(false)
})

test('Markdown is not shown in a label either', () => {
  expect(said({ phase: 'P1' }, { phases: [{ name: 'P1', label: 'Read `orders` of [the plan](a.md)', state: 'planned' }], current: 'P1' })[0]).toBe('P1 Read orders of the plan')
})

test('an end lists its phases with their states, and how many more after eight', () => {
  const phases = numbered(12).map((p, i): EntryPhase => (i < 2 ? { ...p, state: 'done' } : p))
  const after = said({ fold: 'after' }, { phases, current: 'P1' })
  // Nine stops fit at 430 px: eight phases, and the end that holds the other four.
  expect(after.filter(t => t.startsWith('P'))).toEqual(['P9 Step 9', 'P10 Step 10', 'P11 Step 11', 'P12 Step 12'])
  expect(after.filter(t => t === 'not started')).toHaveLength(4)
  const many = said({ fold: 'before' }, { phases: numbered(30), current: 'P30' })
  expect(many.filter(t => t.startsWith('P'))).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map(n => `P${n} Step ${n}`))
  expect(many.at(-1)).toBe('+14 more')
})

test('a press on a phase that has no stop here opens nothing', () => {
  expect(drawn({ phase: 'P9' }).popup).toBeUndefined()
  expect(drawn({ fold: 'after' }).popup).toBeUndefined()
  // It is on the line, but folded.
  expect(drawn({ phase: 'P20' }, { phases: numbered(20), current: 'P1' }).popup).toBeUndefined()
})

test('the popup moves nothing: under it the drawing, and what moves, are as they were', () => {
  const [closed, open] = [drawn(undefined), drawn({ phase: 'P1' })]
  expect(open.source).toBe(closed.source)
  expect(open.height).toBe(closed.height)
  for (const gone of [0, 900, 5000]) expect(open.actorsAt(gone)).toEqual(closed.actorsAt(gone))
})

test('a drawing shorter than the popup grows to hold it, and what moves does not start again', () => {
  const short: Case = { input: { tasks: [], runs: [] }, phases: numbered(3, { about: 'Each order has a row. '.repeat(28) }), current: 'P2' }
  const [closed, open] = [drawn(undefined, short), drawn({ phase: 'P2' }, short)]
  expect(boxOf(open.popup!.source).bottom).toBeGreaterThan(closed.height)
  expect(open.height).toBeGreaterThan(boxOf(open.popup!.source).bottom)
  expect(open.popup!.height).toBe(open.height)
  expect(open.actorsAt(0)).toEqual(closed.actorsAt(0))
})

for (const [name, over] of [['a long text', { about: 'Each <order> has a row & a time. '.repeat(19).slice(0, 600), note: 'to be seen in use. '.repeat(10) }], ['no text', {}]] as const) {
  for (const W of WIDTHS) for (const [stop, press] of [['the first stop', { phase: 'P1' }], ['the one under way', { phase: 'P2' }], ['the last stop', { phase: 'P3' }], ['an end', { fold: 'after' }], ['the other end', { fold: 'before' }]] as const) {
    test(`at ${W} px, on ${stop} with ${name}: all inside, the pointer at the stop, no button over another`, () => {
      const isFold = 'fold' in press
      const isBefore = isFold && press.fold === 'before'
      const shown = { phases: numbered(isFold ? 60 : 3, over), current: isFold ? (isBefore ? 'P60' : 'P1') : 'P2', W }
      const { source, height, zones, popup } = drawn(press, shown)
      expect(troubles(popup!.source, W)).toEqual([])
      const box = boxOf(popup!.source)
      expect([box.left, box.right]).toEqual([24, W - 24])
      for (const l of labelsOf(popup!.source)) expect([l.text, l.x >= box.left && l.r <= box.right && l.top >= box.top && l.bottom <= box.bottom]).toEqual([l.text, true])
      expect(box.bottom).toBeLessThan(height)
      expect(popup!.source.length).toBeLessThan(SOURCE_LIMIT)
      const mark = labelsOf(source).find(l => (isFold ? /^\+\d/ : new RegExp(`^${press.phase}\\b`)).test(l.text) && l.bottom < box.top && (!isBefore || l.x < W / 2))!
      expect(box.tipX >= Math.min(30, mark.x) && box.tipX <= Math.max(W - 30, mark.r)).toBe(true)
      const own = zones.find(z => z.key === (isFold ? `fold:${press.fold}` : `phase:${press.phase}`))!
      expect(box.tipX >= own.x && box.tipX <= own.x + own.w && box.tipY >= mark.bottom).toBe(true)
      // The grid keeps each where it was asked to be: with two over each other it cannot.
      const cells = placed(zones)
      expect(Object.keys(cells)).toHaveLength(zones.length)
      for (const z of zones) expect([z.key, cells[z.key]]).toEqual([z.key, { x: Math.round(z.x), y: Math.round(z.y), right: Math.round(z.x + z.w), bottom: Math.round(z.y + z.h) }])
      const all = Object.values(cells)
      expect(all.flatMap((a, i) => all.slice(i + 1).filter(b => a.x < b.right && b.x < a.right && a.y < b.bottom && b.y < a.bottom))).toEqual([])
      expect(all.every(c => c.x >= 0 && c.right <= W && c.bottom <= height)).toBe(true)
    })
  }
}

for (const lang of ['en', 'it'] as const) for (const W of WIDTHS) test(`${lang} at ${W} px: every stop has a button over its disc and its name`, () => {
  const { source, zones } = drawn(undefined, { phases: numbered(47), current: 'P20', W, lang })
  const stops = zones.filter(z => z.opens === 'phase')
  const names = labelsOf(source).filter(l => /^(P|\+)\d+$/.test(l.text)).sort((a, b) => a.x - b.x)
  expect(stops).toHaveLength(names.length)
  for (const [i, z] of stops.entries()) {
    const name = names[i]!
    expect([name.text, z.x <= name.x && z.x + z.w >= name.r && z.y <= name.top && z.y + z.h >= name.bottom, z.w >= 28, z.h >= 28]).toEqual([name.text, true, true, true])
  }
})

test('a button says in words which phase it opens, or closes', () => {
  const labels = (press: PhasePress | undefined, over?: Case) => drawn(press, over).zones.filter(z => z.opens === 'phase').map(z => z.label)
  expect(labels(undefined)).toEqual(['Open phase P1 Read the orders', 'Open phase P2 Store them', 'Open phase P3 Check them', 'Open phase P4 Send them'])
  expect(labels({ phase: 'P2' })).toEqual(['Open phase P1 Read the orders', 'Close phase P2 Store them', 'Open phase P3 Check them', 'Open phase P4 Send them', 'Close phase P2 Store them'])
  const folded = labels({ fold: 'after' }, { phases: numbered(20), current: 'P10', lang: 'it' })
  expect([folded[0], folded[1], ...folded.slice(-2)]).toEqual(['Apri le 6 fasi prima di queste', 'Apri la fase P7 Step 7', 'Chiudi le 7 fasi dopo queste', 'Chiudi le 7 fasi dopo queste'])
})

test('what the popup covers has no button, and what shows of a row keeps one of at least 14 px', () => {
  const tasks = Array.from({ length: 6 }, (_, i) => task(`Job ${i + 1}`))
  const runs = tasks.map((t, i) => run('abcdef'[i]!, t.title))
  const workers = (zones: Zone[]) => zones.filter(z => z.opens === 'worker')
  const seen = { gone: 0, cut: 0, whole: 0 }
  for (const length of [0, 20, 60, 120, 180, 240, 300]) {
    const over = { input: { tasks, runs }, phases: numbered(3, { about: 'word '.repeat(length / 5) }), current: 'P2' }
    const [closed, { zones, popup }] = [workers(drawn(undefined, over).zones), drawn({ phase: 'P1' }, over)]
    const { bottom } = boxOf(popup!.source)
    for (const before of closed) {
      const now = zones.find(z => z.key === before.key)
      const shows = before.y + before.h - bottom
      if (before.y >= bottom) { expect(now).toEqual(before); seen.whole++ }
      else if (shows < 14) { expect(now).toBeUndefined(); seen.gone++ }
      else { expect(now).toEqual({ ...before, y: bottom, h: shows }); seen.cut++ }
    }
  }
  expect(Object.values(seen).every(n => n > 0)).toBe(true)
})

test('the visible part of a covered line still opens that line', () => {
  const course = { rounds: ['Forms', 'Areas', 'Errors'].map((name, i) => ({ name, openedAt: AT - (30 - i * 10) * MIN })) }
  const tasks = TASKS.map((t, i) => ({ ...t, flowRound: i + 1 }))
  const { lines } = linesOf(roundsOf(course, tasks, RUNS, AT), { course, presses: [] }, LINE_WORDS.en)
  const over = (about: string): Case => ({ input: { tasks, runs: RUNS, lines }, phases: numbered(3, { about }), current: 'P2' })
  const whole = drawn(undefined, over('')).zones.filter(z => z.opens === 'line')
  // Three lines of text: the box ends inside the line of a round.
  const { zones, popup } = drawn({ phase: 'P1' }, over('Each order has a row. '.repeat(8)))
  const { bottom } = boxOf(popup!.source)
  const cut = whole.find(z => z.y < bottom && z.y + z.h - bottom >= 14)!
  expect(zoneOf(zones, cut.label)).toEqual({ ...cut, y: bottom, h: cut.y + cut.h - bottom })
})

test('the popup reads as one line of words to who cannot see it', () => {
  expect(popupOf({ phase: 'P1' }).alt).toBe('P1 Read the orders · done · Each order has a row. · seen in use')
  expect(popupOf({ fold: 'after' }, { phases: numbered(20), current: 'P1' }).alt).toContain('P9 Step 9: not started')
})

test('the pointer of the frame below does not show beside the popup of another phase', () => {
  const { source, popup } = drawn({ phase: 'P1' })
  const [, start, side, tip] = /H([\d.]+)l([\d.]+)-([\d.]+) [\d.]+ [\d.]+H[^"]*" fill="#0e2935"/.exec(source) ?? []
  const [, x, y, w, h] = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(popup?.source ?? '') ?? []
  const top = boxOf(popup?.source ?? '').top
  expect([start, side, tip, x, y, w, h].every(n => n !== undefined)).toBe(true)
  expect(Number(x)).toBeLessThan(Number(start))
  expect(Number(x) + Number(w)).toBeGreaterThan(Number(start) + 2 * Number(side))
  expect(Number(y) + Number(h)).toBe(top)
})

for (const [lang, state, full] of [['en', 'to verify', 'Size XL'], ['it', 'da verificare', 'Taglia XL']] as const) test(`the size of a phase stands before its state, in full in the alternative text (${lang})`, () => {
  const phases = PHASES.map((p): EntryPhase => (p.name === 'P2' ? { ...p, size: 'XL' } : p))
  expect(said({ phase: 'P2' }, { phases, lang })).toEqual(['P2 Store them', `XL · ${state}`])
  expect(popupOf({ phase: 'P2' }, { phases, lang }).alt).toBe(`P2 Store them · ${full} · ${state}`)
  for (const W of [240, 340, 430]) expect(troubles(popupOf({ phase: 'P2' }, { phases, lang, W }).source, W)).toEqual([])
})
