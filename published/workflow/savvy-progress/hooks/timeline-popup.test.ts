import { expect, test } from 'claude-code/testing'

import { CARD_WORDS, workerCard } from './card'
import { AT, CIRCUIT_WORDS, MIN, PLAIN, WIDTHS, dashedOf, run, task, textsOf, trail, troubles } from './drawings.fixture'
import { SOURCE_LIMIT } from './sketch'
import { heldHover } from './timeline-popup'
import type { TrailSpan } from './trail'

const card = (spans: TrailSpan[], W = 430, lang: 'en' | 'it' = 'en', start = AT, end = AT + 15 * MIN, live = false, worker = 'a', forecast = live) =>
  workerCard({
    worker, tasks: [task('Export')], runs: [run(worker, 'Export', { startedAt: start, endedAt: live ? undefined : end, state: live ? 'running' : 'done' })],
    durations: forecast ? { careful: [8 * MIN] } : {}, trailOf: () => trail({ spans }), numbers: {},
  }, W, { ...PLAIN, words: { ...CIRCUIT_WORDS[lang], ...CARD_WORDS[lang] } }, end)

const WORK: TrailSpan[] = [
  { kind: 'read', from: AT, to: AT + 2 * MIN, items: [{ name: 'src/orders.ts', count: 3 }] },
  { kind: 'edit', from: AT + 2 * MIN, to: AT + 10 * MIN, items: [{ name: 'src/orders.ts', count: 5 }, { name: 'src/totals.ts', count: 1 }] },
  { kind: 'cmd', from: AT + 10 * MIN, to: AT + 12 * MIN, items: [{ name: 'npm test', count: 1, outcome: 3 }, { name: 'npm run check', count: 1, outcome: 'fail' }] },
]

const popupsOf = (source = '') => [...source.matchAll(/<rect class="z" x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)" fill-opacity="0"\/><g class="p">([\s\S]*?)<\/g>/g)]
  .map(([, x, y, w, h, markup = '']) => ({ zone: { x: Number(x), y: Number(y), w: Number(w), h: Number(h) }, markup }))

const frameOf = (markup: string) => {
  const [, left, top, right, bottom] = /<path d="M(\d+) (\d+)H[^L]+L[^L]+L[^H]+H(\d+)a[^V]+V(\d+)a/.exec(markup) ?? []
  return { left: Number(left) - 8, top: Number(top), right: Number(right) + 8, bottom: Number(bottom) + 8 }
}

test('every transparent hit zone is followed by its CSS-only popup', () => {
  const source = card(WORK)?.hover?.source ?? ''
  expect(source).toContain('.p{visibility:hidden;pointer-events:none}.z:hover+.p{visibility:visible}')
  expect(source.match(/<rect class="z"[^>]*fill-opacity="0"\/><g class="p">/g)).toHaveLength(4)
  expect(source).not.toMatch(/<script\b|\son[a-z]+\s*=/i)
})

test('the overlay stays byte-identical across clock updates with the same drawn stretch', () => {
  const spans: TrailSpan[] = [{ kind: 'cmd', from: AT }]
  const early = card(spans, 430, 'en', AT, AT + 2 * MIN, true, 'a', false)
  const later = card(spans, 430, 'en', AT, AT + 3 * MIN, true, 'a', false)
  expect(early?.source).not.toBe(later?.source)
  expect(textsOf(early?.hover?.source ?? '')).toEqual(['Commands', 'from 08:00'])
  expect(later?.hover?.source).toBe(early?.hover?.source)
})

const HOVER = { top: 40, height: 90, source: 'first', alt: '', isLive: true }

test('a worker at work keeps its popups for twenty seconds, then takes the new ones', () => {
  const first = heldHover(undefined, HOVER, 'a', AT)
  const next = { ...HOVER, source: 'second' }
  expect(heldHover(first, next, 'a', AT + 19_000).hover.source).toBe('first')
  expect(heldHover(first, next, 'a', AT + 20_000).hover.source).toBe('second')
})

for (const [name, next, card] of [
  ['the work has ended', { ...HOVER, source: 'second', isLive: false }, 'a'],
  ['the timeline has moved down', { ...HOVER, source: 'second', top: 60 }, 'a'],
  ['another card is open', { ...HOVER, source: 'second' }, 'b'],
] as const) {
  test(`the popups change at once when ${name}`, () => {
    expect(heldHover(heldHover(undefined, HOVER, 'a', AT), next, card, AT + 1000).hover.source).toBe('second')
  })
}

test('trail names are escaped inside the interactive image', () => {
  const span: TrailSpan = { kind: 'edit', from: AT, to: AT + MIN, items: [{ name: 'src/<script>&".ts', count: 1 }] }
  const source = card([span])?.hover?.source ?? ''
  expect(source).toContain('src/&lt;script&gt;&amp;&quot;.ts · 1 edit')
  expect(source).not.toContain('<script>')
})

for (const [lang, words] of [
  ['en', ['Reads', 'Writes', 'Commands', 'Thinks', '3 reads', '5 edits', '1 edit', '3 red tests', 'error']],
  ['it', ['Legge', 'Scrive', 'Comandi', 'Ragiona', '3 letture', '5 modifiche', '1 modifica', '3 test rossi', 'errore']],
] as const) {
  test(`timeline popups give each kind its own words in ${lang}`, () => {
    const [read, edit, cmd, think, reads, edits, oneEdit, red, error] = words
    const shown = popupsOf(card(WORK, 430, lang)?.hover?.source).map(p => textsOf(p.markup))
    expect(shown).toEqual([
      [read, '2 min · 08:00 – 08:02', `src/orders.ts · ${reads}`],
      [edit, '8 min · 08:02 – 08:10', `src/orders.ts · ${edits}`, `src/totals.ts · ${oneEdit}`],
      [cmd, '2 min · 08:10 – 08:12', `npm test · ${red}`, `npm run check · ${error}`],
      [think, '3 min · 08:12 – 08:15'],
    ])
  })
}

test('a saved span without names shows just its kind and times', () => {
  const span: TrailSpan = { kind: 'read', from: AT, to: AT + MIN / 2 }
  expect(textsOf(card([span], 430, 'en', AT, AT + MIN / 2)?.hover?.source ?? '')).toEqual(['Reads', 'less than a minute · 08:00 – 08:00'])
})

test('a dashed forecast has no hover zone', () => {
  const drawn = card([{ kind: 'cmd', from: AT }], 430, 'it', AT, AT + 2 * MIN, true)
  const [forecast] = dashedOf(drawn?.source ?? '')
  const [popup] = popupsOf(drawn?.hover?.source)
  expect(drawn?.hover?.alt).toBe('Dettagli della linea del tempo')
  expect(textsOf(popup?.markup ?? '')).toEqual(['Comandi', 'dalle 08:00'])
  expect(forecast?.x).toBeGreaterThan(0)
  expect((popup?.zone.x ?? 0) + (popup?.zone.w ?? 0)).toBeLessThanOrEqual((forecast?.x ?? 0) + .5)
})

test('a card without a span has no hover drawing', () => {
  const drawn = card([])
  expect(drawn?.source).toContain('Timeline')
  expect(drawn?.hover).toBeUndefined()
})

test('the 240 px popup drops the clocks when they do not fit and cuts a long name before its count', () => {
  const span: TrailSpan = { kind: 'cmd', from: AT, to: AT + MIN / 2, items: [{ name: 'a-very-long-command-name'.repeat(10), count: 1, outcome: 12 }] }
  const popup = card([span], 240, 'en', AT, AT + MIN / 2)?.hover
  const lines = textsOf(popup?.source ?? '')
  expect(lines.slice(0, 2)).toEqual(['Commands', 'less than a minute'])
  expect(lines[2]).toMatch(/… · 12 red tests$/)
  expect(troubles(popup?.source ?? '', 240)).toEqual([])
})

const brief = (i: number, ms: number): TrailSpan => ({ kind: i % 2 ? 'edit' : 'read', from: AT + i * ms, to: AT + (i + 1) * ms })

for (const W of WIDTHS) {
  test(`at ${W} px small stretches share a zone, all boxes fit, and the zones do not overlap`, () => {
    const spans: TrailSpan[] = [...Array.from({ length: 6 }, (_, i) => brief(i, 30)),
      { kind: 'cmd', from: AT + 180, to: AT + MIN / 2 }, { kind: 'edit', from: AT + MIN / 2, to: AT + MIN }]
    const shown = card(spans, W, 'en', AT, AT + MIN)?.hover
    const popups = popupsOf(shown?.source)
    const [shared] = popups
    expect(popups).toHaveLength(3)
    const written = textsOf(shared?.markup ?? '')
    expect(written.filter((_, i) => i % 2 === 0)).toEqual(['Reads', 'Writes', 'Reads', 'and 3 more'])
    expect(popups.every(({ zone: { x, w, y, h }, markup }, i) => {
      const before = popups[i - 1]?.zone
      const box = frameOf(markup)
      return x >= 0 && w >= 10 && x + w <= W && (!before || before.x + before.w <= x)
        && box.left >= 0 && box.right <= W && box.top > y + h
    })).toBe(true)
    expect(popups.flatMap(p => troubles(p.markup, W))).toEqual([])
    expect(shown?.height).toBe(Math.max(...popups.map(p => frameOf(p.markup).bottom)) + 1)
    expect(shown?.source).toContain(`width="${W}" height="${shown?.height}" viewBox="0 0 ${W} ${shown?.height}"`)
  })
}

test('in a zone they share, two actions keep the name of what they did and the thinking between them is left out', () => {
  const spans: TrailSpan[] = [
    { kind: 'edit', from: AT, to: AT + 4000, items: [{ name: 'src/a.ts', count: 2 }, { name: 'src/b.ts', count: 1 }], otherItems: 1 },
    { kind: 'cmd', from: AT + 8000, to: AT + 9000, items: [{ name: 'npm test', count: 1, outcome: 'fail' }] },
    { kind: 'read', from: AT + 9000, to: AT + 60 * MIN },
  ]
  const [shared] = popupsOf(card(spans, 430, 'en', AT, AT + 60 * MIN)?.hover?.source)
  expect(textsOf(shared?.markup ?? '')).toEqual(['Writes', 'less than a minute · 08:00 – 08:00', 'src/a.ts · 2 edits · and 2 more',
    'Commands', 'less than a minute · 08:00 – 08:00', 'npm test · error'])
})

test('without room for both, the name of a command stays and the number of its runs goes', () => {
  const span: TrailSpan = { kind: 'cmd', from: AT, to: AT + MIN, items: [{ name: 'npm test', count: 2, outcome: 3 }] }
  const line = (W: number) => textsOf(card([span], W, 'en', AT, AT + MIN)?.hover?.source ?? '')[2]
  expect(line(430)).toBe('npm test · 2 calls · 3 red tests')
  expect(line(240)).toBe('npm test · 3 red tests')
})

test('a short action beside its thinking has its whole popup', () => {
  const spans: TrailSpan[] = [{ kind: 'read', from: AT, to: AT + 30 * MIN },
    { kind: 'cmd', from: AT + 31 * MIN, to: AT + 31 * MIN + 1000, items: [{ name: 'npm test', count: 1, outcome: 3 }, { name: 'git status', count: 1, outcome: 'ok' }] },
    { kind: 'edit', from: AT + 32 * MIN, to: AT + 60 * MIN }]
  const shown = popupsOf(card(spans, 240, 'en', AT, AT + 60 * MIN)?.hover?.source).map(p => textsOf(p.markup))
  expect(shown).toContainEqual(['Commands', 'less than a minute', 'npm test · 3 red tests', 'git status · ok'])
})

for (const count of [3, 40, 400]) {
  test(`${count} stretches of any length have zones wide enough to point at, one beside the other`, () => {
    let at = AT
    const spans = Array.from({ length: count }, (_, i): TrailSpan => {
      const from = at
      at += [400, 9000, 3 * MIN, 1200, 40_000][i % 5] ?? 0
      return { kind: i % 2 ? 'edit' : 'cmd', from, to: at }
    })
    const zones = popupsOf(card(spans, 430, 'en', AT, at)?.hover?.source).map(p => p.zone)
    expect(zones.length).toBeGreaterThan(count > 3 ? 15 : 1)
    expect(zones.every(({ x, w }, i) => w >= 10 && x >= 0 && x + w <= 430 && (!i || (zones[i - 1]?.x ?? 0) + (zones[i - 1]?.w ?? 0) <= x))).toBe(true)
  })
}

test('only the newest 60 popups are kept', () => {
  const spans = Array.from({ length: 75 }, (_, i) => brief(i, MIN))
  const shown = popupsOf(card(spans, 900, 'en', AT, AT + 75 * MIN)?.hover?.source)
  expect(shown).toHaveLength(60)
  expect(textsOf(shown[0]?.markup ?? '')).toEqual(['Writes', '1 min · 08:15 – 08:16'])
})

test('the oldest popups are dropped before the image reaches the source limit', () => {
  const spans = Array.from({ length: 60 }, (_, i): TrailSpan => ({
    ...brief(i, MIN), items: ['a', 'b', 'c'].map(name => ({ name: `file-${i}-${name}-${'&'.repeat(115)}`, count: 1 })),
  }))
  const source = card(spans, 900, 'en', AT, AT + 60 * MIN)?.hover?.source ?? ''
  expect(source.length).toBeLessThanOrEqual(SOURCE_LIMIT)
  expect(popupsOf(source).length).toBeLessThan(60)
  expect(source).toContain('file-59-c-')
  expect(source).not.toContain('file-0-a-')
})
