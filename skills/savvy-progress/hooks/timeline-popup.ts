// The interactive SVG band over the real stretches of a worker's timeline.
import { COLOR, cut, LABEL, lasted, MINUTE_MS, POPUP_POINTER, popupFrame, rect, SOURCE_LIMIT, text, widthOf } from './sketch'
import type { PopupBox } from './sketch'
import { FONT } from './text'
import type { ActionKind, TrailItem, TrailSpan } from './trail'

export type Stretch = Pick<TrailSpan, 'items' | 'otherItems'> & {
  kind: ActionKind | 'think'
  from: number
  to: number
  runningSince?: number
}

export const KIND_COLOR: Record<Stretch['kind'], string> = { read: COLOR.read, edit: COLOR.done, cmd: COLOR.gold, think: COLOR.think }

export type TimelineWords = {
  kinds: Record<Stretch['kind'], string>
  timelineAlt: string
  fromTime: (time: string) => string
  lessThanMinute: string
  reads: (count: number) => string
  edits: (count: number) => string
  calls: (count: number) => string
  redTests: (count: number) => string
  commandError: string
  commandOk: string
  more: (count: number) => string
}

type PlacedStretch = Stretch & { left: number; right: number }
export type TimelineLane = { y: number; h: number; stretches: PlacedStretch[] }
/** `isLive`: a stretch is still going, so the next drawing differs. */
export type TimelineHover = { top: number; height: number; source: string; alt: string; isLive: boolean }

const LEAST_ZONE = 10
const POPUPS_KEPT = 60
const STRETCHES_SHOWN = 3
const SIDE = 6
const PAD = 13
const DROP = POPUP_POINTER + 1
const TITLE_GAP = 14
const TITLE_Y = 19
const LINE_H = 16
const FIRST_DETAIL = 18
const NEXT_ROW = 20
const BOTTOM = 11
const TITLE = { size: 12, isBold: true }
const DETAIL = { size: 11, isMono: true }
const SEP = ' · '
const STYLE = '<style>.p{visibility:hidden;pointer-events:none}.z:hover+.p{visibility:visible}</style>'
const SVG_END = '</svg>'

type Group = { x: number; right: number; stretches: PlacedStretch[] }

const across = ({ x, right }: Pick<Group, 'x' | 'right'>): number => right - x

/** The zones of a bar. Narrow stretches in a row share one; a narrow one beside a wide one has its own, wide enough to
 * point at, on space that is free or taken from the wide one. */
const groupsOf = (stretches: readonly PlacedStretch[], W: number): Group[] => {
  const groups: Group[] = []
  for (const stretch of [...stretches].sort((a, b) => a.left - b.left)) {
    const before = groups.at(-1)
    const right = Math.round(stretch.right)
    const x = Math.max(Math.round(stretch.left), before?.right ?? 0)
    const isNarrow = right - x < LEAST_ZONE
    if (before && isNarrow && (right <= before.right || (across(before) < LEAST_ZONE && x <= before.x + LEAST_ZONE))) {
      before.right = Math.max(before.right, right)
      before.stretches.push(stretch)
    } else groups.push({ x, right, stretches: [stretch] })
  }
  for (let i = 0; i < groups.length; i++) {
    const [before, group, after] = [groups[i - 1], groups[i], groups[i + 1]]
    if (!group) continue
    const missing = () => Math.max(0, LEAST_ZONE - across(group))
    group.right += Math.min(missing(), (after?.x ?? W) - group.right)
    group.x -= Math.min(missing(), group.x - (before?.right ?? 0))
    const need = missing()
    if (!need) continue
    if (after && across(after) - need >= LEAST_ZONE) { group.right += need; after.x += need }
    else if (before && across(before) - need >= LEAST_ZONE) { group.x -= need; before.right -= need }
    else if (before) { before.right = group.right; before.stretches.push(...group.stretches); groups.splice(i--, 1) }
    else if (after) { after.x = group.x; after.stretches.unshift(...group.stretches); groups.splice(i--, 1) }
  }
  return groups
}

type Timing = { title: string; short: string; full: string; tone: string }
const timingOf = ({ kind, from, to, runningSince }: Stretch, words: TimelineWords, clock: (at: number) => string): Timing => {
  const title = words.kinds[kind].replace(/^./u, letter => letter.toUpperCase())
  // The grey of thinking is a fill: words in it could not be read.
  const tone = kind === 'think' ? COLOR.quiet : KIND_COLOR[kind]
  if (runningSince !== undefined) {
    const time = words.fromTime(clock(runningSince))
    return { title, tone, short: time, full: time }
  }
  const short = to - from < MINUTE_MS ? words.lessThanMinute : lasted(to - from)
  return { title, tone, short, full: `${short}${SEP}${clock(from)} – ${clock(to)}` }
}

/** `brief`: the caption where the whole one leaves the name no room. */
type Detail = { name?: string; caption: string; brief?: string; fill: string }
const detailsOf = ({ kind, items, otherItems }: Stretch, words: TimelineWords): Detail[] => {
  const command = ({ name, count, outcome }: TrailItem): Detail => {
    const mark = typeof outcome === 'number' ? words.redTests(outcome) : outcome === 'fail' ? words.commandError : outcome === 'ok' ? words.commandOk : ''
    return { name, caption: [count > 1 ? words.calls(count) : '', mark].filter(Boolean).join(SEP), brief: mark,
      fill: typeof outcome === 'number' ? COLOR.redTests : outcome === 'fail' ? COLOR.failed : COLOR.text }
  }
  if (kind === 'think') return []
  const lines = (items ?? []).map(item => kind === 'cmd' ? command(item) :
    { name: item.name, caption: kind === 'edit' ? words.edits(item.count) : words.reads(item.count), fill: COLOR.text })
  return otherItems ? [...lines, { caption: words.more(otherItems), fill: COLOR.quiet }] : lines
}

const detailText = ({ name, caption: whole, brief }: Detail, room: number): string => {
  if (!name) return whole
  const caption = brief !== undefined && widthOf(name + SEP + whole, DETAIL) > room ? brief : whole
  if (!caption) return cut(name, room, DETAIL)
  const shortened = cut(name, room - widthOf(SEP + caption, DETAIL), DETAIL)
  return shortened ? shortened + SEP + caption : caption
}

/** What a zone tells: its actions, since the thinking between two of them says nothing of what was done. */
const toldOf = (stretches: readonly PlacedStretch[]): readonly PlacedStretch[] => {
  const actions = stretches.filter(s => s.kind !== 'think')
  return actions.length ? actions : stretches
}

type Row = { timing: Timing; details: Detail[] }
const rowsOf = (told: readonly PlacedStretch[], words: TimelineWords, clock: (at: number) => string): Row[] => {
  const [only] = told
  if (only && told.length === 1) return [{ timing: timingOf(only, words, clock), details: detailsOf(only, words) }]
  const rows = told.slice(0, STRETCHES_SHOWN).map(s => {
    const all = detailsOf(s, words)
    // One line each when they share the box: the first name, and how many more.
    const others = (s.items?.length ?? 0) - 1 + (s.otherItems ?? 0)
    const [first] = all
    return { timing: timingOf(s, words, clock), details: first ? [others > 0 ? { ...first, caption: [first.caption, words.more(others)].filter(Boolean).join(SEP) } : first] : [] }
  })
  const more = told.length - rows.length
  const last = rows.at(-1)
  if (more && last) last.details.push({ caption: words.more(more), fill: COLOR.quiet })
  return rows
}

const popupOf = (zone: PopupBox, stretches: readonly PlacedStretch[], W: number, words: TimelineWords, clock: (at: number) => string) => {
  const told = toldOf(stretches)
  const rows = rowsOf(told, words, clock)
  const timingWidth = (title: string, time: string) => widthOf(title, TITLE) + TITLE_GAP + widthOf(time, LABEL)
  const room = W - 2 * SIDE - 2 * PAD
  const wanted = Math.max(...rows.flatMap(({ timing, details }) => [timingWidth(timing.title, timing.full),
    ...details.map(d => widthOf([d.name, d.caption].filter(Boolean).join(SEP), DETAIL))]))
  const w = Math.ceil(Math.min(room, wanted)) + 2 * PAD
  const [left, right] = [Math.round(Math.min(...told.map(s => s.left))), Math.round(Math.max(...told.map(s => s.right)))]
  const at = Math.round((left + right) / 2)
  const x = Math.round(Math.max(SIDE, Math.min(W - SIDE - w, at - w / 2)))
  const y = zone.y + zone.h + DROP
  let lineY = y + TITLE_Y, written = '', last = lineY
  for (const { timing: { title, short, full, tone }, details } of rows) {
    const time = timingWidth(title, full) <= w - 2 * PAD ? full : short
    written += text(x + PAD, lineY, title, { ...TITLE, fill: tone }) + text(x + w - PAD, lineY, time, { ...LABEL, end: 'end' })
    last = lineY
    details.forEach((d, i) => {
      last = lineY + FIRST_DETAIL + i * LINE_H
      written += text(x + PAD, last, detailText(d, w - 2 * PAD), { ...DETAIL, fill: d.fill })
    })
    lineY = last + NEXT_ROW
  }
  const box = { x, y, w, h: last + BOTTOM - y }
  const height = y + box.h + 1
  // On the first bar, keep the top of the outline inside the band.
  const outlineY = Math.max(1, zone.y - 2)
  const outline = rect(left - 1, outlineY, Math.max(2, right - left) + 1, zone.y + zone.h + 2 - outlineY, 'none', ` rx="3" stroke="${COLOR.strong}" stroke-width="1.500"`)
  const hit = `<rect class="z" x="${zone.x}" y="${zone.y}" width="${zone.w}" height="${zone.h}" fill-opacity="0"/>`
  // Later zones paint nothing, other popups are hidden, and the visible popup cannot intercept a zone.
  return { height, markup: hit + '<g class="p">' + outline + popupFrame(box, at, rows[0]?.timing.tone ?? COLOR.quiet) + written + '</g>' }
}

const bandStart = (W: number, height: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" font-family="${FONT}">${STYLE}`

export const timelineHover = (lanes: readonly TimelineLane[], W: number, words: TimelineWords, clock: (at: number) => string): TimelineHover | undefined => {
  const all = lanes.flatMap(({ y, h, stretches }) => groupsOf(stretches, W).map(group => ({
    ...group, y: Math.round(y), h, last: Math.max(...group.stretches.map(s => s.to)),
  }))).map((group, order) => ({ ...group, order }))
  const firstBar = lanes[0]
  if (!firstBar || !all.length) return undefined
  const top = Math.round(firstBar.y)
  const newest = all.sort((a, b) => b.last - a.last).slice(0, POPUPS_KEPT)
  const popups: { order: number; markup: string }[] = []
  let height = 0, length = 0
  for (const { stretches, x, right, y, h, order } of newest) {
    const popup = popupOf({ x, y: y - top, w: right - x, h }, stretches, W, words, clock)
    const bottom = Math.max(height, popup.height)
    if (bandStart(W, bottom).length + length + popup.markup.length + SVG_END.length > SOURCE_LIMIT) break
    popups.push({ order, markup: popup.markup })
    height = bottom
    length += popup.markup.length
  }
  if (!popups.length) return undefined
  const body = popups.sort((a, b) => a.order - b.order).map(popup => popup.markup).join('')
  return { top, height, source: bandStart(W, height) + body + SVG_END, alt: words.timelineAlt,
    isLive: lanes.some(lane => lane.stretches.some(s => s.runningSince !== undefined)) }
}

const HOLD_MS = 20_000

/** The band on the panel, of which card, and since when. */
export type HeldHover = { card: string; at: number; hover: TimelineHover }

/** A new source loads the frame again and shuts the popup being read, and a worker at work makes one at every action: its band stays
 * for a while, at the same height of the same card. */
export const heldHover = (held: HeldHover | undefined, hover: TimelineHover, card: string, at: number): HeldHover =>
  held && hover.isLive && held.card === card && held.hover.top === hover.top && at - held.at < HOLD_MS ? held : { card, at, hover }
