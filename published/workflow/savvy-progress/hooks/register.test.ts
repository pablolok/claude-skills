import type { AgentInfo, AgentSpawnInput, CommandRunInput, ConfigSetInput, EngineInterface, On, SessionRateLimit, ToolCallResult, UiFocusInput } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import type { AgentRun, Flow, FlowCourse, KeptRates, PaneView, PastRun, PlannedTask, PlanUsage, RunSample, Trail, UsageReadings } from '../types'
import { budgetGate, budgetSummary, fitGate, planGate, clearFinished, decideBudget, projectPlanWindow, recordPlanUsage, topTierGate, userWordsOf } from './register'
import { labelsOf, textsOf } from './drawings.fixture'
import { activityOf, flowMoney, flowTotals, isCountLeftOpen, textWidth, planTile, formatPlanReset, claudePlanUsage, codexCostOf, codexPlanFrom, codexRun, codexStatusFrom, codexModelName, codexModelsFrom, figureSvg, fmtTokens, learnClaudeModels, plannedModel, planUsageText, progressOf, runModel, themeNamed, totals, windowOf } from './register'
import { orchestratorCost } from './ledger'
import { costOf } from './prices'
import { codexBody, crabBody, pixels, withBody } from './sprite'
import { DRESSES, FLURRY_MS, THEMES, THEME_CSS, easter, themeOf, themeOn } from './themes'

const AGENTS = 'agents'
const FLOW = 'flow'
type ToolRegisterInput = Parameters<EngineInterface['tool']['register']>[0]

const run = (id: string, over: Partial<AgentRun> = {}): AgentRun => ({
  id,
  agentId: id,
  type: 'savvy-flow:savvy-careful',
  description: `task ${id}`,
  model: 'claude-opus-5-5',
  status: 'running',
  startedAt: 0,
  contextTokens: 0,
  contextMax: 1_000_000,
  tokens: 0,
  costUsd: 0,
  steps: 0,
  round: 1,
  ...over,
})

const flowOf = (over: Partial<Flow> = {}): Flow => ({
  title: 'Fix bug',
  total: 2,
  done: 0,
  running: 0,
  phase: 'delegate',
  isFinished: false,
  tasks: [],
  ...over,
})

// The plugin's state, held beneath it: seeded by the test and read back by it.
const store = (on: On) => {
  const values = new Map<string, { value: unknown; version: number }>()
  const versionOf = (key: string): number => values.get(key)?.version ?? 0
  const beforeWrite = new Map<string, () => void>()
  const reads: string[] = []
  on('state.get', ($, e) => {
    reads.push(e.key)
    return { value: values.get(e.key) ?? { value: undefined, version: 0 } }
  })
  const written: string[] = []
  on('state.set', ($, e) => {
    written.push(e.key)
    const before = beforeWrite.get(e.key)
    beforeWrite.delete(e.key)
    before?.()
    const version = versionOf(e.key)
    if (e.ifVersion !== undefined && e.ifVersion !== version) return { value: { isSet: false, version } }
    values.set(e.key, { value: e.value, version: version + 1 })
    return { value: { isSet: true, version: version + 1 } }
  })
  return {
    seed: (key: string, value: unknown): void => void values.set(key, { value, version: versionOf(key) + 1 }),
    beforeNextWrite: (key: string, before: () => void): void => void beforeWrite.set(key, before),
    // Every key the plugin read, and wrote, in order.
    reads,
    written,
    trails: (): Record<string, import('./trail').Trail> => (values.get('trails')?.value ?? {}) as Record<string, import('./trail').Trail>,
    valueOf: (key: string): unknown => values.get(key)?.value,
    agents: (): AgentRun[] => (values.get(AGENTS)?.value ?? []) as AgentRun[],
    past: (): PastRun[] => (values.get('past')?.value ?? []) as PastRun[],
    plan: (): PlannedTask[] => (values.get('plan')?.value ?? []) as PlannedTask[],
    usage: (): UsageReadings => (values.get('usage')?.value ?? { statuses: {} }) as UsageReadings,
    flow: (): Flow | null | undefined => values.get(FLOW)?.value as Flow | null | undefined,
  }
}

const NO_AGENT_ID = 'Start, answering no agentId.'

// The engine beneath the plugin: what its session.start and its hooks call on `$`.
const engine =(on: On, listed: { infos: AgentInfo[] }, now = 10_000, env: Record<string, string> = {}, pane?: { isUp: boolean }) => {
  const clock = mock.clock(on, { now })
  const state = store(on)
  mock.env(on, env)
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('settings.read', () => ({ value: {} }))
  const registered: ToolRegisterInput[] = []
  on('tool.register', ($, e) => {
    registered.push(e)
    return { value: { tool: `mcp__savvy-progress__${e.name}` } }
  })
  const commands: { name: string; description: string; argumentHint?: string }[] = []
  on('command.register', ($, e) => {
    commands.push({ name: e.name, description: e.description, argumentHint: e.argumentHint })
    return { value: { command: e.name } }
  })
  let asks = 0
  on('agent.list', () => {
    asks++
    return { value: listed.infos }
  })
  // A spawn given NO_AGENT_ID's prompt answers no agentId: a simulation of what
  // upstream issue #57 reports for named subagents (the host types say core sets it).
  on('agent.spawn', ($, e) => (e.prompt === NO_AGENT_ID ? { model: 'claude-opus-5-5' } : { model: 'claude-opus-5-5', agentId: e.resume?.agentId ?? e.description }))
  on('ui.open', () => {
    if (pane) pane.isUp = true
    return { value: { isPlaced: true } }
  })
  on('ui.panes', () => ({ value: pane?.isUp ? [{ id: 'savvy-agents', title: 'Agents', isPlaced: true, isShown: true, isFocused: false }] : [] }))
  if (pane) on('ui.close', () => {
    pane.isUp = false
    return { value: undefined }
  })
  // What the plugin saved in `/config` and told the model, in order.
  const saved: { key: string; value: unknown }[] = []
  const told: string[] = []
  on('config.set', ($, e) => {
    saved.push({ key: e.key, value: e.value })
    return { value: e.value }
  })
  on('session.append', ($, e, next) => {
    for (const block of e.message.content) if (block.type === 'text') told.push(String(block.text))
    return next(e)
  })
  return { clock, state, asks: (): number => asks, saved, told, registered, commands }
}

// The person typing `/savvy-theme <args>`, and picking `value` for the theme in /config.
const typed = (args: string): CommandRunInput =>
  ({ command: 'savvy-theme', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })
const picked = (value: string): ConfigSetInput =>
  ({ key: 'savvy-progress.theme', value, previous: 'classic', provider: { plugin: 'savvy-progress', tier: 'user' }, origin: { kind: 'composer' } })

// The person clicking an element of the agents panel, which moves its focus ring there.
const clicked = (element: string): UiFocusInput =>
  ({ component: 'Pane', requestId: 'savvy-agents', plugin: 'savvy-progress', element, origin: { kind: 'person' } })

const info = (id: string, status: AgentInfo['status']): AgentInfo => ({ id, status, description: id, type: 'savvy-flow:savvy-careful' })

const start = ($: Engine) => $.session.start({ cwd: '/tmp/project', surface: 'terminal', isInteractive: true })

const report = ($: Engine) => $.tool.call({ tool: 'mcp__savvy-progress__progress', title: 'Fix bug', total: 2, phase: 'delegate' })

const spawn = ($: Engine, agentId: string, subagentType = 'savvy-flow:savvy-careful') =>
  $.agent.spawn({
    tool_use_id: `toolu_${agentId}`,
    prompt: 'Do the task.',
    description: agentId,
    subagentType,
    provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'claude-opus-5-5',
    background: true,
    fork: false,
  })

const byId = (list: AgentRun[], id: string): AgentRun | undefined => list.find(a => a.id === id)

test('session.start settles runs the engine no longer runs, by its agents list', async ($, on) => {
  const listed = { infos: [info('killed', 'killed'), info('completed', 'completed'), info('idle', 'idle'), info('live', 'running')] }
  const { state } = engine(on, listed)
  state.seed(AGENTS, [
    run('ghost'),
    run('killed'),
    run('completed'),
    run('idle'),
    run('live'),
    run('no-id', { agentId: undefined }),
    run('old', { status: 'done', endedAt: 5 }),
  ])
  state.seed(FLOW, flowOf({ running: 5 }))

  await start($)

  const list = state.agents()
  expect(byId(list, 'ghost')).toMatchObject({ status: 'failed', endedAt: 10_000 })
  expect(byId(list, 'killed')).toMatchObject({ status: 'failed', endedAt: 10_000 })
  expect(byId(list, 'completed')).toMatchObject({ status: 'done', endedAt: 10_000 })
  expect(byId(list, 'idle')).toMatchObject({ status: 'done', endedAt: 10_000 })
  expect(byId(list, 'no-id')).toMatchObject({ status: 'failed', endedAt: 10_000 })
  expect(byId(list, 'live')?.status).toBe('running')
  expect(byId(list, 'live')?.endedAt).toBeUndefined()
  expect(byId(list, 'old')).toMatchObject({ status: 'done', endedAt: 5 })
  // The bar's running count is the runs that still run, not a counter that drifted.
  expect(state.flow()?.running).toBe(1)
})

test('session.start drops a finished flow with savvy flow off, and keeps its runs', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  state.seed(AGENTS, [run('old', { status: 'done', endedAt: 5 })])
  state.seed(FLOW, flowOf({ isFinished: true, phase: 'close', done: 2 }))
  state.seed('standing', false)

  await start($)

  expect(state.flow()).toBeNull()
  expect(state.agents()).toEqual([run('old', { status: 'done', endedAt: 5 })])
})

test('session.start keeps a flow still under way', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  state.seed(FLOW, flowOf())

  await start($)

  expect(state.flow()).toEqual(flowOf())
})

test('a run started as the list is asked for is not judged by it', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  state.seed(AGENTS, [run('fresh', { startedAt: 10_000 })])

  await start($)

  expect(byId(state.agents(), 'fresh')?.status).toBe('running')
})

test('a plugin-prefixed savvy worker counts as running, and the tick settles it once the engine killed it', async ($, on) => {
  const listed = { infos: [] as AgentInfo[] }
  const { clock, state } = engine(on, listed, 0)
  await start($)
  await report($)

  await spawn($, 'w1')
  listed.infos = [info('w1', 'running')]
  expect(byId(state.agents(), 'w1')?.status).toBe('running')
  expect(state.flow()?.running).toBe(1)

  // Still running at the next check: nothing changes.
  await clock.advance(5000)
  expect(byId(state.agents(), 'w1')?.status).toBe('running')
  expect(state.flow()?.running).toBe(1)

  listed.infos = [info('w1', 'killed')]
  await clock.advance(5000)
  expect(byId(state.agents(), 'w1')).toMatchObject({ status: 'failed', endedAt: 10_000 })
  expect(state.flow()?.running).toBe(0)
})

test('a completed worker the tick finds turns done', async ($, on) => {
  const listed = { infos: [] as AgentInfo[] }
  const { clock, state } = engine(on, listed, 0)
  await start($)
  await report($)
  await spawn($, 'w1')
  listed.infos = [info('w1', 'completed')]

  await clock.advance(5000)

  expect(byId(state.agents(), 'w1')).toMatchObject({ status: 'done', endedAt: 5000 })
  expect(state.flow()?.running).toBe(0)
})

test('the tick fails a run the engine no longer lists', async ($, on) => {
  const { clock, state } = engine(on, { infos: [] }, 0)
  await start($)
  await report($)
  await clock.advance(1000)
  await spawn($, 'w1')
  expect(state.flow()?.running).toBe(1)

  await clock.advance(4000)

  expect(byId(state.agents(), 'w1')).toMatchObject({ status: 'failed', endedAt: 5000 })
  expect(state.flow()?.running).toBe(0)
})

test('the tick asks for the list about every five seconds, not every second', async ($, on) => {
  const listed = { infos: [] as AgentInfo[] }
  const { clock, asks } = engine(on, listed, 0)
  await start($)
  await spawn($, 'w1')
  listed.infos = [info('w1', 'running')]
  const before = asks()

  await clock.advance(4000)
  expect(asks() - before).toBe(0)
  await clock.advance(1000)
  expect(asks() - before).toBe(1)
  await clock.advance(5000)
  expect(asks() - before).toBe(2)
})

test('a workflow agent is never failed for missing from the list', async ($, on) => {
  const { clock, state } = engine(on, { infos: [] }, 0)
  await start($)
  state.seed(AGENTS, [run('wf', { isWorkflow: true })])

  await clock.advance(6000)

  expect(byId(state.agents(), 'wf')?.status).toBe('running')
})

test('a non-savvy worker is listed but not counted on the bar', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  await start($)
  await report($)

  await spawn($, 'e1', 'Explore')

  expect(byId(state.agents(), 'e1')?.status).toBe('running')
  expect(state.flow()?.running).toBe(0)
})

test('an Agent call for a plugin-prefixed savvy type starts the flow', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  on('tool.call', { tool: 'Agent' }, () => ({ result: { status: 'async_launched' } }))
  await start($)

  await $.tool.call({ tool: 'Agent', description: 'w1', prompt: 'Do it.', subagent_type: 'savvy-flow:savvy-careful' })

  expect(state.flow()).toMatchObject({ title: 'savvy-flow', phase: 'delegate', running: 0 })
})

test('token counts show the unit they round to', () => {
  expect(fmtTokens(950)).toBe('950')
  expect(fmtTokens(999.6)).toBe('1k')
  expect(fmtTokens(999_499)).toBe('999k')
  expect(fmtTokens(999_500)).toBe('1.0M')
  expect(fmtTokens(1_250_000)).toBe('1.3M')
})

test('Haiku 5.5 is priced and sized as itself, not as Haiku 4.5', () => {
  const million = { input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 1e6, cache_creation_input_tokens: 1e6 }
  // A prompt of three million tokens is a long one, at five times the base price.
  expect(Math.round(costOf('claude-haiku-5-5', million) * 1000)).toBe(3675)
  expect(Math.round(costOf('claude-haiku-4-5', million) * 1000)).toBe(7350)
  expect(windowOf('claude-haiku-5-5')).toBe(1_000_000)
  expect(windowOf('claude-haiku-4-5')).toBe(200_000)
  expect(windowOf('claude-opus-5-5')).toBe(1_000_000)
})

test('Easter falls where the calendar puts it', () => {
  expect(easter(2026)).toEqual([4, 5])
  expect(easter(2027)).toEqual([3, 28])
  expect(easter(2038)).toEqual([4, 25])
})

test('the calendar picks the holiday first, then the period, then the season', () => {
  const on = (y: number, m: number, d: number): string => themeOn(new Date(y, m - 1, d, 12).getTime())
  // Winter and the Christmas season, its days on top.
  expect(on(2026, 12, 1)).toBe('winter')
  expect(on(2026, 12, 7)).toBe('winter')
  expect(on(2026, 12, 8)).toBe('immaculate')
  expect(on(2026, 12, 9)).toBe('christmas')
  expect(on(2026, 12, 24)).toBe('christmas-eve')
  expect(on(2026, 12, 25)).toBe('christmas-day')
  expect(on(2026, 12, 26)).toBe('st-stephen')
  expect(on(2026, 12, 27)).toBe('christmas')
  expect(on(2026, 12, 31)).toBe('new-years-eve')
  expect(on(2027, 1, 1)).toBe('new-year')
  expect(on(2027, 1, 2)).toBe('christmas')
  expect(on(2027, 1, 6)).toBe('befana')
  expect(on(2027, 1, 7)).toBe('winter-sales')
  expect(on(2027, 1, 20)).toBe('winter-sales')
  expect(on(2027, 1, 21)).toBe('winter')
  // Shrove Tuesday 2026 is February 17: the twelve days up to it, Valentine's Day on top.
  expect(on(2026, 2, 5)).toBe('winter')
  expect(on(2026, 2, 6)).toBe('carnival')
  expect(on(2026, 2, 14)).toBe('valentine')
  expect(on(2026, 2, 17)).toBe('carnival')
  expect(on(2026, 2, 18)).toBe('winter')
  expect(on(2024, 2, 29)).toBe('winter')
  expect(on(2026, 3, 1)).toBe('spring')
  expect(on(2026, 3, 8)).toBe('womens-day')
  expect(on(2026, 3, 19)).toBe('fathers-day')
  // Easter 2026 is April 5: the holidays from Holy Thursday to Easter Tuesday.
  expect(on(2026, 4, 1)).toBe('spring')
  expect(on(2026, 4, 2)).toBe('easter-holidays')
  expect(on(2026, 4, 5)).toBe('easter')
  expect(on(2026, 4, 6)).toBe('easter')
  expect(on(2026, 4, 7)).toBe('easter-holidays')
  expect(on(2026, 4, 8)).toBe('spring')
  // Easter Sunday 2038 is April 25: Easter wins over Liberation Day.
  expect(on(2038, 4, 25)).toBe('easter')
  expect(on(2026, 4, 25)).toBe('liberation')
  expect(on(2026, 5, 1)).toBe('labour-day')
  expect(on(2026, 5, 10)).toBe('mothers-day')
  expect(on(2026, 5, 17)).toBe('spring')
  expect(on(2026, 5, 31)).toBe('spring')
  expect(on(2026, 6, 1)).toBe('summer')
  expect(on(2026, 6, 2)).toBe('republic-day')
  expect(on(2026, 6, 30)).toBe('summer')
  // July 2026 starts on a Wednesday: the sales run from Saturday the 4th for two weeks.
  expect(on(2026, 7, 3)).toBe('summer-holidays')
  expect(on(2026, 7, 4)).toBe('summer-sales')
  expect(on(2026, 7, 17)).toBe('summer-sales')
  expect(on(2026, 7, 18)).toBe('summer-holidays')
  expect(on(2026, 8, 15)).toBe('ferragosto')
  expect(on(2026, 8, 31)).toBe('summer-holidays')
  expect(on(2026, 9, 1)).toBe('back-to-school')
  expect(on(2026, 9, 14)).toBe('back-to-school')
  expect(on(2026, 9, 15)).toBe('autumn')
  expect(on(2026, 10, 30)).toBe('autumn')
  expect(on(2026, 10, 31)).toBe('halloween')
  expect(on(2026, 11, 1)).toBe('all-saints')
  expect(on(2026, 11, 2)).toBe('all-souls')
  expect(on(2026, 11, 3)).toBe('autumn')
  // Black Friday follows the fourth Thursday: November 27 in 2026, the 29th (not the 22nd) in 2024.
  expect(on(2026, 11, 27)).toBe('black-friday')
  expect(on(2024, 11, 22)).toBe('autumn')
  expect(on(2024, 11, 29)).toBe('black-friday')
  expect(on(2026, 11, 30)).toBe('autumn')
})

test('the option pins a theme; auto and an unknown value follow the calendar', () => {
  const halloween = new Date(2026, 9, 31, 12).getTime()
  const june = new Date(2026, 5, 1, 12).getTime()
  expect(themeOf('auto', halloween)).toBe('halloween')
  expect(themeOf('auto', june)).toBe('summer')
  expect(themeOf('nonsense', june)).toBe('summer')
  expect(themeOf('christmas', june)).toBe('christmas')
  expect(themeOf('classic', halloween)).toBe('classic')
})

const PANE = {
  plugin: 'savvy-progress',
  component: 'Pane',
  requestId: 'savvy-agents',
  props: { title: 'Agents', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

// The panel's crabs on the desktop, one costume class per row, read off each row's drawing.
const drawn = async ($: Engine, state: ReturnType<typeof store>): Promise<Record<string, string>> => {
  state.seed(AGENTS, [run('w1'), run('w2', { type: 'savvy-flow:savvy-heavy', status: 'done', endedAt: 5 })])
  state.seed(FLOW, flowOf({ tasks: [{ title: 'later', tier: 'medium', after: [] }] }))
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  // A key never reaches the drawing: the rows come in order, after the header.
  const [header, running, finished, planned] = (await ui.findAll({ type: 'Svg' })).map(e => String(e.props.source))
  await ui.unmount()
  return { header: header ?? '', running: running ?? '', finished: finished ?? '', planned: planned ?? '' }
}

test('in Halloween every crab wears a costume and moves, running or not', { options: { theme: 'halloween' } }, async ($, on) => {
  const { state } = engine(on, { infos: [info('w1', 'running')] })
  await start($)

  const rows = await drawn($, state)

  expect(rows.running).toContain('class="c-hw-careful run"')
  expect(rows.finished).toContain('class="c-hw-heavy idle"')
  expect(rows.planned).toContain('class="c-hw-medium idle"')
  expect(rows.running).toContain('@keyframes drop')
  expect(rows.header).toContain('class="web"')
})

test('every theme dresses all seven figures, each its own, and gives every prop a motion', () => {
  const FIGURES = ['fable', 'heavy', 'careful', 'medium', 'light', 'explore', 'other']
  // The body and its legs, and the spider's thread, which hangs still.
  const BODY = new Set(['bd', 'la', 'lb', 'thr'])
  const dresses = Object.entries(DRESSES)
  expect(dresses.map(([theme]) => theme).sort()).toEqual(THEMES.filter(t => t !== 'classic').sort())
  expect(new Set(dresses.map(([, d]) => d.prefix)).size).toBe(dresses.length)
  const faults: string[] = []
  for (const [theme, dress] of dresses) {
    const css = THEME_CSS + dress.css
    const drawn = (figure: string): Map<string, string[]> => {
      const { f, groups } = pixels()
      dress.costumes[figure]?.(f, '#888780')
      return groups
    }
    const other = JSON.stringify([...drawn('other')])
    for (const figure of FIGURES) {
      const groups = drawn(figure)
      const props = [...groups.keys()].flatMap(cls => cls.split(' ')).filter(cls => !BODY.has(cls))
      if ((groups.get('bd') ?? []).length === 0) faults.push(`${theme} ${figure}: draws nothing`)
      if (figure !== 'other' && JSON.stringify([...groups]) === other) faults.push(`${theme} ${figure}: wears other's costume`)
      // A prop in a group of its own moves: some rule of the theme names its class.
      for (const cls of props) if (!css.includes(`.${cls.replace(/^fx\d$/, 'fx')}`)) faults.push(`${theme} ${figure}: .${cls} has no motion`)
      // With no prop, nor particles, the figure moves by a rule of its own.
      if (props.length === 0 && !css.includes(`.c-${dress.prefix}-${figure}`)) faults.push(`${theme} ${figure}: stands still`)
    }
  }
  expect(faults).toEqual([])
})

// The Codex figures, each with the Claude tier whose costume it wears.
const CODEX: [string, string][] = [['codex-astra', 'fable'], ['codex-sol', 'careful'], ['codex-terra', 'medium'], ['codex-luna', 'light']]
// The `>_` face: the chevron's first pixel and the underscore, wherever their group or color.
const PROMPT = ['<rect x="11" y="12" width="1" height="1"', '<rect x="14" y="14" width="5" height="1"']

test("every theme, and the classic set, draws all four Codex figures in their tier's costume, with the badge and the >_ face", () => {
  const faults: string[] = []
  for (const [theme, dress] of [['classic', null] as const, ...Object.entries(DRESSES)]) {
    for (const [figure, wears] of CODEX) {
      let drawn = ''
      try {
        drawn = figureSvg(figure, dress)
      } catch (err) {
        faults.push(`${theme} ${figure}: throws ${String(err)}`)
        continue
      }
      const cls = dress ? `c-${dress.prefix}-${wears}` : `c-${wears}`
      if (!drawn.includes(`class="${cls}`)) faults.push(`${theme} ${figure}: not dressed as ${wears}`)
      if (!/<g class="badge"><rect/.test(drawn)) faults.push(`${theme} ${figure}: no badge`)
      // The face stands where the crab's eyes do: a costume that hides them (asleep) hides it too.
      const hasEyes = figureSvg(wears, dress).includes('<rect x="9" y="12" width="2" height="2"')
      for (const px of PROMPT) if (drawn.includes(px) !== hasEyes) faults.push(`${theme} ${figure}: >_ face ${hasEyes ? 'missing' : 'shown with eyes hidden'}`)
    }
  }
  expect(faults).toEqual([])
})

test('each Codex intensity has a badge of its own, in its own color', () => {
  const badge = (figure: string): string => /<g class="badge">(.*?)<\/g>/.exec(figureSvg(figure, null))?.[1] ?? ''
  const shapes = CODEX.map(([figure]) => badge(figure).replace(/fill="[^"]*"/g, ''))
  expect(new Set(shapes).size).toBe(4)
  expect(badge('codex-luna')).toContain('fill="#8FA3BF"')
  expect(badge('codex-terra')).toContain('fill="#6E9B4A"')
  expect(badge('codex-sol')).toContain('fill="#E0A526"')
  expect(badge('codex-astra')).toContain('fill="#9B7BE0"')
})

test('a Codex figure leaves the crab as it was, even when its drawing throws', () => {
  const crab = figureSvg('careful', DRESSES.winter)
  figureSvg('codex-sol', DRESSES.winter)
  expect(figureSvg('careful', DRESSES.winter)).toBe(crab)
  expect(() =>
    withBody(codexBody, () => {
      throw new Error('torn costume')
    }),
  ).toThrow('torn costume')
  const { f, groups } = pixels()
  crabBody(f)
  expect(groups.get('bd')?.[0]).toBe('<rect x="7" y="10" width="16" height="12" fill="#D97757"/>')
  expect(figureSvg('careful', DRESSES.winter)).toBe(crab)
})

const CODEX_SEEN: [string, string, string][] = [
  ['codex-astra', '#9B7BE0', 'Astra'],
  ['codex-sol', '#E0A526', 'Sol'],
  ['codex-terra', '#6E9B4A', 'Terra'],
  ['codex-luna', '#8FA3BF', 'Luna'],
]

test("a Codex run shows its intensity, not the relay's model, plugin-prefixed or bare", { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  const types = CODEX_SEEN.flatMap(([tier]) => [`savvy-flow:savvy-${tier}`, `savvy-${tier}`])
  state.seed(AGENTS, types.map((type, i) => run(`w${i}`, { type, model: 'claude-sonnet-5-5', effort: 'low', costUsd: 0.42, status: 'done', endedAt: 5 })))
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const rows = (await ui.findAll({ type: 'Svg' })).slice(1).map(e => ({ svg: String(e.props.source), alt: String(e.props.alt) }))
  await ui.unmount()
  expect(rows.length).toBe(types.length)
  const faults: string[] = []
  for (const { svg, alt } of rows) {
    const seen = CODEX_SEEN.find(([tier, color]) => svg.includes(`<tspan fill="${color}">${tier}</tspan>`))
    if (!seen) faults.push(`no codex tier in ${alt}`)
    else {
      const [tier, , label] = seen
      if (!svg.includes(label) || !alt.includes(label)) faults.push(`${tier}: no ${label}`)
      if (/Sonnet/.test(svg) || /Sonnet/.test(alt)) faults.push(`${tier}: shows the relay's model`)
      if (svg.includes('≈—')) faults.push(`${tier}: missing session shows a cost placeholder`)
      if (!svg.includes('class="badge"')) faults.push(`${tier}: no badge`)
    }
  }
  expect(faults).toEqual([])
})

test('a planned Codex task, named with or without savvy-, waits as its intensity', { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  await $.tool.call({ tool: 'mcp__savvy-progress__progress', title: 'Fix bug', total: 2, phase: 'delegate', tasks: [
    { title: 'second opinion', tier: 'savvy-codex-terra' },
    { title: 'quick fix', tier: 'codex-luna' },
  ] })
  expect(state.flow()?.tasks.map(t => t.tier)).toEqual(['codex-terra', 'codex-luna'])
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const [, terra, luna] = (await ui.findAll({ type: 'Svg' })).map(e => String(e.props.source))
  await ui.unmount()
  expect(terra).toContain('<tspan fill="#6E9B4A">codex-terra</tspan>')
  expect(terra).toContain('Terra')
  expect(terra).toContain('class="c-medium"')
  expect(luna).toContain('Luna')
  expect(luna).toContain('class="c-light"')
})

test('the classic theme keeps the crabs as they were', { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = engine(on, { infos: [info('w1', 'running')] })
  await start($)

  const rows = await drawn($, state)

  expect(rows.running).toContain('class="c-careful run"')
  expect(rows.finished).toContain('class="c-heavy"')
  expect(rows.planned).toContain('class="c-medium"')
  expect(Object.values(rows).join('')).not.toContain('hw-')
})

test('a season dresses each tier for its own job, in its color, and every figure moves', { options: { theme: 'winter' } }, async ($, on) => {
  const { state } = engine(on, { infos: [info('w1', 'running')] })
  await start($)

  const rows = await drawn($, state)

  expect(rows.running).toContain('class="c-wi-careful run"')
  expect(rows.finished).toContain('class="c-wi-heavy idle"')
  expect(rows.planned).toContain('class="c-wi-medium idle"')
  // Careful knits in its amber, Heavy wears its red fur hat; each its own costume.
  expect(rows.running).toContain('fill="#BA7517"')
  expect(rows.finished).toContain('fill="#D85A30"')
  expect(rows.header).toContain('class="orn o-flake"')
  expect(rows.running).toContain('class="ball"')
  expect(rows.finished).toContain('class="bob"')
})

test('in winter, now and then, snow falls over the header, beneath its title and tiles', { options: { theme: 'winter' } }, async ($, on) => {
  const { state } = engine(on, { infos: [info('w1', 'running')] })
  await start($)

  const rows = await drawn($, state)
  const header = rows.header ?? ''

  expect(header).toContain('class="fl fl0"')
  // Drawn first, so the title, the ornament and the tiles paint over the flakes.
  expect(header.indexOf('class="fl fl0"')).toBeLessThan(header.indexOf('<text'))
  expect(header.indexOf('class="fl fl0"')).toBeLessThan(header.indexOf('class="tile"'))
  expect(header).toContain('.fl{opacity:0;animation:flurry 30s')
  // Reduced motion stops it, and a stopped flake stays unseen.
  expect(header).toContain('.fl{animation:none!important}')
  // Only the header snows: the rows keep their own figures.
  expect(rows.running).not.toContain('class="fl ')
})

test('the flurry goes on where it was when the header is redrawn a second later', () => {
  const at = (ms: number): string => DRESSES.winter.weather?.(40, 300, ms) ?? ''

  expect(at(1000)).toContain('.fl.fl0{animation-delay:-1000ms}')
  expect(at(2000)).toContain('.fl.fl0{animation-delay:-2000ms}')
  expect(at(2000)).toContain('.fl.fl1{animation-delay:-600ms}')
  expect(at(FLURRY_MS + 1000)).toBe(at(1000))
})

test('the flurry keeps to the free band, and a band too narrow stays clear', () => {
  // Each flake's left edge and the scale it is drawn at, three pixels wide at most.
  const flakes = (from: number, to: number): number[][] =>
    [...(DRESSES.winter.weather?.(from, to, 0) ?? '').matchAll(/translate\((\d+),-6\) scale\((\d)\)/g)].map(m => [Number(m[1]), Number(m[2])])

  expect(flakes(100, 120)).toEqual([])
  const drawn = flakes(100, 300)
  expect(drawn.length).toBe(7)
  expect(Math.min(...drawn.map(([x]) => x ?? 0))).toBeGreaterThanOrEqual(100)
  expect(Math.max(...drawn.map(([x, k]) => (x ?? 0) + 3 * (k ?? 1)))).toBeLessThanOrEqual(300)
})

test('no other theme snows over the header, nor winter without a flow title', { options: { theme: 'winter' } }, async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed(FLOW, null)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const [header] = (await ui.findAll({ type: 'Svg' })).map(e => String(e.props.source))
  await ui.unmount()

  expect(header ?? '').not.toContain('class="fl ')
  expect(Object.entries(DRESSES).filter(([, d]) => d?.weather).map(([k]) => k)).toEqual(['winter'])
})

// The crabs' costume classes in the mounted panel, read off its rows' drawings.
const costumes = async (ui: { findAll: (q: { type: string }) => Promise<{ props: Record<string, unknown> }[]> }): Promise<string> =>
  (await ui.findAll({ type: 'Svg' })).map(e => String(e.props.source)).join('')

test('a theme is named by its id or its Italian name, any case, spaces or accents', () => {
  expect(themeNamed('carnival')).toBe('carnival')
  expect(themeNamed('  AUTO ')).toBe('auto')
  expect(themeNamed('Festa del Papà')).toBe('fathers-day')
  expect(themeNamed('Vigilia di Natale')).toBe('christmas-eve')
  expect(themeNamed('natale')).toBe('christmas-day')
  expect(themeNamed('periodo natalizio')).toBe('christmas')
  expect(themeNamed("women's day")).toBe('womens-day')
  expect(themeNamed('easter_holidays')).toBe('easter-holidays')
  expect(themeNamed('nonsense')).toBeUndefined()
})

test('/savvy-theme redraws the panel at once and keeps the pick in the option', { options: { theme: 'classic' } }, async ($, on) => {
  const { state, saved, told } = engine(on, { infos: [info('w1', 'running')] })
  await start($)
  state.seed(AGENTS, [run('w1')])
  state.seed(FLOW, flowOf())
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await costumes(ui)).toContain('class="c-careful run"')

  const { text } = await $.command.run(typed('Carnevale'))

  expect(text).toContain('Carnival')
  expect(await costumes(ui)).toContain('class="c-cv-careful run"')
  expect(saved).toEqual([{ key: 'savvy-progress.theme', value: 'carnival' }])
  // The model saw the command and its answer: nothing more to tell it.
  expect(told).toEqual([])
  await ui.unmount()
})

test('/savvy-theme with no name lists every theme; an unknown name changes nothing', { options: { theme: 'classic' } }, async ($, on) => {
  const { saved } = engine(on, { infos: [] })
  await start($)

  const listed = await $.command.run(typed(''))
  const unknown = await $.command.run(typed('midsummer'))

  expect(listed.text).toContain('Theme: Classic')
  expect(listed.text).toContain('auto — ')
  expect(listed.text).toContain('black-friday — Black Friday')
  expect(listed.text).toContain('st-stephen — ')
  expect(unknown.text).toContain('No theme named "midsummer"')
  expect(saved).toEqual([])
})

test("the panel's picker lists every theme and a pick redraws it at once", { options: { theme: 'auto' } }, async ($, on) => {
  const { state, saved, told } = engine(on, { infos: [info('w1', 'running')] })
  await start($)
  state.seed(AGENTS, [run('w1')])
  state.seed(FLOW, flowOf())
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const [picker] = await ui.findAll({ type: 'Select' })
  const options = (picker?.props.options ?? []) as { value: string; label?: string }[]
  expect(picker?.props.value).toBe('auto')
  expect(options.map(o => o.value)).toContain('ferragosto')
  expect(options).toHaveLength(33)
  expect(options[0]?.label).toContain('Auto, by the calendar')

  await ui.select({ key: 'theme', value: 'halloween' })

  expect(await costumes(ui)).toContain('class="c-hw-careful run"')
  expect(saved).toEqual([{ key: 'savvy-progress.theme', value: 'halloween' }])
  // A pick the model did not see is told to it, so the chat can follow.
  expect(told.join('')).toContain('the theme is now Halloween')
  // The flow finds the theme's row by its id, so the note carries it.
  expect(told.join('')).toContain('(`halloween`)')
  await ui.unmount()
})

// What the agents panel shows now: a fresh drawing beside the mounted one, as the
// kit's state, beneath the plugin, redraws nothing by itself. Handlers get new
// handles on every drawing; what is shown is what counts.
const panelNow = async ($: Engine): Promise<string> => {
  const again = await $.ui.mount({ ...PANE, surface: 'vscode' })
  const tree = JSON.stringify(await again.drawn()).replace(/"handle":\d+/g, '')
  await again.unmount()
  return tree
}

test('the panel draws a copy the tick refreshes, never the live values', { options: { theme: 'auto' } }, async ($, on) => {
  const { clock, state } = engine(on, { infos: [info('w1', 'running')] })
  await start($)
  state.seed(AGENTS, [run('w1', { startedAt: 10_000 })])
  await clock.advance(1000)
  const before = await panelNow($)

  state.seed(AGENTS, [run('w1', { startedAt: 10_000, tokens: 90_000 })])
  expect(await panelNow($)).toBe(before)
  await clock.advance(1000)
  expect(await panelNow($)).toContain('90k')
})

// A respawned session starts from an empty store: its copy can predate the plan and the
// runs that follow, as long as nothing refreshes it.
const respawned = async ($: Engine, on: On) => {
  const { clock } = engine(on, { infos: [] }, 0)
  answering(on)
  await start($)
  await clock.advance(1000)
  await $.tool.call({ tool: 'mcp__savvy-progress__progress', total: 2, done: 1, phase: 'delegate',
    tasks: [{ title: 'first', tier: 'careful' }, { title: 'second', tier: 'careful' }] })
  await spawn($, 'second')
  await stepOf($, 'second', 0)
}

test('a run the live list holds as running is drawn even when the panel copy predates it', { options: { theme: 'classic' } }, async ($, on) => {
  await respawned($, on)

  const { terminal } = await panelOf($)

  expect(terminal).not.toContain('No subagents yet.')
  expect(terminal).toContain('"second"')
  expect(terminal).toContain(`$${costOf('claude-opus-5-5', USAGE).toFixed(2)}`)
})

test('a run that starts while the theme picker holds the panel is drawn all the same', { options: { theme: 'classic' } }, async ($, on) => {
  // The surface: the ring moves where it is asked.
  on('ui.focus', { plugin: '*' }, () => ({}))
  const { clock, state } = engine(on, { infos: [] }, 0)
  await start($)
  await clock.advance(1000)
  await $.ui.focus(clicked('theme'))
  const writes = state.written.length

  // Not a savvy worker: its start opens no panel, which would end the hold.
  await spawn($, 'w1', 'Explore')
  await clock.advance(3000)

  // The copy still waits; the drawing does not.
  expect(state.written.slice(writes)).not.toContain('shown')
  expect(await panelNow($)).toContain('"w1"')
})

test('the theme picker taking the focus holds the panel still, writing only what no drawing reads, so the open list stays put', { options: { theme: 'auto' } }, async ($, on) => {
  const { clock, state } = engine(on, { infos: [info('w1', 'running')] })
  // The surface: the ring moves where it is asked.
  on('ui.focus', { plugin: '*' }, () => ({}))
  await start($)
  state.seed(AGENTS, [run('w1', { startedAt: 10_000 })])
  state.seed(FLOW, flowOf())
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await clock.advance(1000)
  const before = await panelNow($)

  // A drawing redraws when what it read changes, and a redraw sends the open list
  // back: the hold is written where no drawing reads.
  const reads = state.reads.length
  await panelNow($)
  expect(state.reads.slice(reads)).not.toContain('picking')
  const writes = state.written.length
  await $.ui.focus(clicked('theme'))
  expect(state.written.slice(writes)).toEqual(['picking'])
  state.seed(AGENTS, [run('w1', { startedAt: 10_000, tokens: 90_000 })])
  await clock.advance(3000)
  expect(state.written.slice(writes)).not.toContain('shown')
  expect(await panelNow($)).toBe(before)

  // The focus moving on lets the panel catch up at once.
  await $.ui.focus(clicked('compact'))
  expect(await panelNow($)).toContain('90k')
  await ui.unmount()
})

test('a pick redraws the held panel in the new theme, and the hold outlives the reload the pick causes', { options: { theme: 'auto' } }, async ($, on) => {
  const { clock, state } = engine(on, { infos: [info('w1', 'running')] })
  on('ui.focus', { plugin: '*' }, () => ({}))
  await start($)
  state.seed(AGENTS, [run('w1', { startedAt: 10_000 })])
  state.seed(FLOW, flowOf())
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await clock.advance(1000)

  await $.ui.focus(clicked('theme'))
  await ui.select({ key: 'theme', value: 'halloween' })
  expect(await costumes(ui)).toContain('class="c-hw-careful run"')

  // The option's change restarts the plugin; the focus is still on the picker, so
  // the panel stays held, a minute later too.
  await start($)
  state.seed(AGENTS, [run('w1', { startedAt: 10_000, tokens: 90_000 })])
  await clock.advance(61_000)
  expect(await panelNow($)).not.toContain('90k')
  await ui.unmount()
})

test('a focus that never comes back lets the panel go after five minutes', { options: { theme: 'auto' } }, async ($, on) => {
  const { clock, state } = engine(on, { infos: [info('w1', 'running')] })
  on('ui.focus', { plugin: '*' }, () => ({}))
  await start($)
  state.seed(AGENTS, [run('w1', { startedAt: 10_000 })])
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await clock.advance(1000)

  await $.ui.focus(clicked('theme'))
  state.seed(AGENTS, [run('w1', { startedAt: 10_000, tokens: 90_000 })])
  await clock.advance(4 * 60_000)
  expect(await panelNow($)).not.toContain('90k')
  await clock.advance(60_000)
  expect(await panelNow($)).toContain('90k')
  await ui.unmount()
})

test('a pick in /config redraws the panel too', { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = engine(on, { infos: [info('w1', 'running')] })
  await start($)
  state.seed(AGENTS, [run('w1')])
  state.seed(FLOW, flowOf())
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  await $.config.set(picked('winter'))

  expect(await costumes(ui)).toContain('class="c-wi-careful run"')
  await ui.unmount()
})

// The slot above the prompt as the engine hands it to the bar: 100 columns wide, no survey in the way.
const ABOVE_PROMPT = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 100, scroll: { offset: 0, bodyRows: 10 }, view: {} }

// The bar above the prompt on the desktop, as its drawing's alt reads it: `title: label, percent`.
const bar = async ($: Engine): Promise<string> => {
  const ui = await $.ui.mount({ plugin: 'savvy-progress', component: 'AbovePrompt', surface: 'desktop', props: ABOVE_PROMPT })
  const [row] = await ui.findAll({ type: 'Svg' })
  await ui.unmount()
  return String(row?.props.alt)
}

test('the bar says an agent outside the plan is running, as the panel does, and never 100% while it runs', async ($, on) => {
  const listed = { infos: [] as AgentInfo[] }
  const { clock, state } = engine(on, listed, 0)
  await start($)
  const progress = (input: Record<string, unknown>) => $.tool.call({ tool: 'mcp__savvy-progress__progress', title: 'About', ...input })
  await progress({ total: 1, tasks: [{ title: 'Foundations', tier: 'careful' }], phase: 'delegate' })
  await spawn($, 'Foundations')
  listed.infos = [info('Foundations', 'completed')]
  await clock.advance(5000)
  await progress({ done: 1, total: 1, tasks: [], phase: 'review' })
  expect(await bar($)).toBe('About: Review 1/1, 100%')

  // A review of the diff: an agent of no tier, not a task of the plan.
  await spawn($, 'Review of the diff', 'code-reviewer')
  listed.infos = [info('Foundations', 'completed'), info('Review of the diff', 'running')]
  expect(await bar($)).toBe('About: Review 1/1 · 1 running, 99%')
  expect((await progress({ phase: 'review' })).result).toMatch(/^ok: Review 1\/1 · 1 running\nbudget: /)
  // The faint layer still counts the plan's workers alone.
  expect(state.flow()?.running).toBe(0)

  listed.infos = [info('Foundations', 'completed'), info('Review of the diff', 'completed')]
  await clock.advance(5000)
  expect(await bar($)).toBe('About: Review 1/1, 100%')
  // With savvy flow on, the bar says something else once the flow is closed.
  await progress({ finished: true, standing: false })
  expect(await bar($)).toBe('About: Done, 100%')
})

test("the bar's running count is every run the panel lists as running, the plan's workers too", async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  await start($)
  await report($)
  await spawn($, 'w1')
  await spawn($, 'e1', 'Explore')

  expect(state.flow()?.running).toBe(1)
  expect(await bar($)).toBe('Fix bug: Tasks 0/2 · 2 running, 0%')
})

test('on the desktop the bar sizes itself to the slot, so the count and the dismiss stay on screen', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  await start($)
  state.seed(FLOW, flowOf())

  const ui = await $.ui.mount({ plugin: 'savvy-progress', component: 'AbovePrompt', surface: 'desktop', props: ABOVE_PROMPT })
  const [svg] = await ui.findAll({ type: 'Svg' })
  const boxes = await ui.findAll({ type: 'Box' })
  const count = await ui.findAll({ type: 'Button', text: '×' })
  const dismiss = await ui.findAll({ type: 'Button', text: '✕' })
  const tree = JSON.stringify(await ui.drawn())
  await ui.unmount()

  // No size of its own: the box takes the drawing's width up to the slot, and the viewBox scales it.
  expect(svg?.props.width).toBeUndefined()
  expect(svg?.props.height).toBeUndefined()
  expect(String(svg?.props.source)).toContain('viewBox="0 0 ')
  // Its box grows and shrinks, down to nothing, beside the count and the dismiss.
  expect(boxes.some(b => b.props.flexGrow === 1 && b.props.flexShrink === 1 && b.props.minWidth === 0)).toBe(true)
  expect(count).toHaveLength(1)
  expect(dismiss).toHaveLength(1)
  // The growing box holds the Svg, and the count and the dismiss come after it.
  const [grow, drawing, crew, close] = ['"minWidth":0', '"Svg"', '×', '✕'].map(s => tree.indexOf(s))
  expect([grow, drawing, crew, close].every(i => (i ?? -1) >= 0)).toBe(true)
  expect(grow).toBeLessThan(drawing ?? -1)
  expect(drawing).toBeLessThan(crew ?? -1)
  expect(crew).toBeLessThan(close ?? -1)
})

// One model request of a worker's loop, answered beneath the plugin with `usage`.
const USAGE = { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 50_000, cache_creation_input_tokens: 300, model: 'claude-opus-5-5' }
const answering = (on: On) =>
  on('turn.step', async function* ($, e) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage: USAGE }
  })
const stepOf = async ($: Engine, agentId: string, index: number) => {
  const stream = $.turn.step({ turnId: 't1', index, model: 'claude-opus-5-5', messageCount: 1, agentId })
  for await (const chunk of stream) void chunk
  return stream.result
}

test('a run counts its input, output and cache writes, not the same context re-read on every step', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  answering(on)
  await start($)
  await spawn($, 'w1')

  await stepOf($, 'w1', 0)
  await stepOf($, 'w1', 1)

  const w1 = byId(state.agents(), 'w1')
  expect(w1?.tokens).toBe(2 * (1000 + 200 + 300))
  // The context still holds the cache read, and the cost still prices it.
  expect(w1?.contextTokens).toBe(1000 + 200 + 50_000 + 300)
  expect(w1?.costUsd).toBe(2 * costOf('claude-opus-5-5', USAGE))
  expect(w1?.steps).toBe(2)
})

test("a run whose steps went unseen takes the turn's sum, cache reads left out", async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  on('turn.complete', () => ({ text: '' }))
  await start($)
  await spawn($, 'w1')

  await $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, turnId: 't1', agentId: 'w1', reason: 'answer', usage: USAGE })

  expect(byId(state.agents(), 'w1')).toMatchObject({ status: 'done', tokens: 1000 + 200 + 300, costUsd: costOf('claude-opus-5-5', USAGE) })
})

test('a subagent cannot report the flow: it changes nothing, nor wipes the finished runs', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  await start($)
  await report($)
  state.seed(AGENTS, [run('old', { status: 'done', endedAt: 5 })])

  const hijack = await $.tool.call({ tool: 'mcp__savvy-progress__progress', agentId: 'w1', title: 'Hijacked', total: 9, done: 9, finished: true })

  expect(hijack.result).toBe('ignored: only the main session reports the flow')
  expect(state.flow()).toMatchObject({ title: 'Fix bug', total: 2, done: 0, isFinished: false })
  expect(byId(state.agents(), 'old')).toMatchObject({ status: 'done' })
  // The main session still can.
  expect((await $.tool.call({ tool: 'mcp__savvy-progress__progress', done: 1 })).result).toMatch(/^ok: Tasks 1\/2\nbudget: /)
})

test('a step with no panel row for its agent says so, instead of ok', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  await start($)
  await spawn($, 'w1')

  const known = await $.tool.call({ tool: 'mcp__savvy-progress__step', agentId: 'w1', done: 1, total: 3 })
  const unknown = await $.tool.call({ tool: 'mcp__savvy-progress__step', agentId: 'stranger', done: 1, total: 3 })

  expect(known.result).toBe('ok')
  expect(unknown.result).toBe('ignored: no panel row for agent stranger')
  expect(byId(state.agents(), 'w1')).toMatchObject({ stepDone: 1, stepTotal: 3 })
})

// A named spawn the engine beneath answers with no agentId (NO_AGENT_ID).
const spawnNamed = ($: Engine, name: string, subagentType: string, background: boolean) =>
  $.agent.spawn({
    tool_use_id: `toolu_${name}`,
    prompt: NO_AGENT_ID,
    description: name,
    name,
    subagentType,
    provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'claude-opus-5-5',
    background,
    fork: false,
  })

test('a run whose spawn answered no agentId takes it from its Agent call, so its steps and its end reach it', async ($, on) => {
  const listed = { infos: [] as AgentInfo[] }
  const { clock, state } = engine(on, listed, 0)
  answering(on)
  on('turn.complete', () => ({ text: '' }))
  on('tool.call', { tool: 'Agent' }, () => ({
    result: { status: 'teammate_spawned', agentId: 'a-77', agent_id: 'a-77', teammate_id: 'scout@team', name: 'scout', prompt: 'Do it.' },
  }))
  await start($)
  await report($)
  await spawnNamed($, 'scout', 'savvy-flow:savvy-careful', true)
  expect(byId(state.agents(), 'toolu_scout')?.agentId).toBeUndefined()

  await $.tool.call({ tool: 'Agent', tool_use_id: 'toolu_scout', description: 'scout', prompt: 'Do it.', subagent_type: 'savvy-flow:savvy-careful', name: 'scout' })
  expect(byId(state.agents(), 'toolu_scout')).toMatchObject({ agentId: 'a-77', status: 'running' })

  // The reconcile finds it by that id and leaves it running.
  listed.infos = [info('a-77', 'running')]
  await clock.advance(5000)
  expect(byId(state.agents(), 'toolu_scout')?.status).toBe('running')

  await stepOf($, 'a-77', 0)
  expect(byId(state.agents(), 'toolu_scout')).toMatchObject({ steps: 1, tokens: 1500 })
  listed.infos = [info('a-77', 'completed')]
  await $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, turnId: 't1', agentId: 'a-77', reason: 'answer' })
  expect(byId(state.agents(), 'toolu_scout')?.status).toBe('done')
})

test("an Agent call's record of a run already over settles the row it names", async ($, on) => {
  const { clock, state } = engine(on, { infos: [] }, 0)
  on('tool.call', { tool: 'Agent' }, () => ({ result: { status: 'completed', agentId: 'a-9', prompt: 'Do it.', content: [] } }))
  await start($)
  await spawnNamed($, 'fg', 'Explore', false)
  // A foreground run outlasts a reconcile, which fails a row with no agentId.
  await clock.advance(5000)
  expect(byId(state.agents(), 'toolu_fg')?.status).toBe('failed')

  await $.tool.call({ tool: 'Agent', tool_use_id: 'toolu_fg', description: 'fg', prompt: 'Do it.', subagent_type: 'Explore', name: 'fg' })

  expect(byId(state.agents(), 'toolu_fg')).toMatchObject({ agentId: 'a-9', status: 'done', endedAt: 5000 })
})

// The plan as the orchestrator reports it, each task with whatever it declares.
const plan = ($: Engine, tasks: Record<string, unknown>[]) =>
  $.tool.call({ tool: 'mcp__savvy-progress__progress', title: 'Fix bug', total: tasks.length, phase: 'delegate', tasks })

// The panel's rows beneath its header on the desktop, and the whole panel as the terminal draws it.
const panelOf = async ($: Engine): Promise<{ header: string; rows: string[]; terminal: string }> => {
  const desktop = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const drawings = (await desktop.findAll({ type: 'Svg' })).map(e => String(e.props.source))
  const [header = '', ...rows] = drawings
  await desktop.unmount()
  const text = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const terminal = JSON.stringify(await text.drawn())
  await text.unmount()
  return { header, rows, terminal }
}

test("a planned task waits at the effort and the model the plan declares, at its tier's otherwise", { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)

  await plan($, [
    { title: 'review', tier: 'fable', effort: 'xhigh' },
    { title: 'audit', tier: 'careful', model: 'fable', effort: 'max', after: [1] },
    { title: 'plain', tier: 'fable' },
  ])

  expect(state.flow()?.tasks).toEqual([
    { title: 'review', tier: 'fable', after: [], effort: 'xhigh' },
    { title: 'audit', tier: 'careful', after: [1], model: 'fable', effort: 'max' },
    { title: 'plain', tier: 'fable', after: [] },
  ])
  // A task that declares nothing is stored as it always was.
  expect(Object.keys(state.flow()?.tasks[2] ?? {}).sort()).toEqual(['after', 'tier', 'title'])
  const { rows, terminal } = await panelOf($)
  const [review = '', audit = '', plain = ''] = rows
  expect(review).toContain('Fable · xhigh')
  expect(review).not.toContain('Fable · high')
  expect(audit).toContain('<tspan fill="#BA7517">careful</tspan>')
  expect(audit).toContain('Fable · max  ·  after 1')
  expect(audit).not.toContain('Opus')
  expect(plain).toContain('Fable · high')
  expect(terminal).toContain('Fable · xhigh')
  expect(terminal).toContain('Fable · max')
  expect(terminal).toContain('Fable · high')
  expect(terminal).not.toContain('Opus')
})

test("an effort or a model the Agent tool does not take is dropped, and the task waits at its tier's", { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)

  await plan($, [{ title: 'refactor', tier: 'careful', effort: 'extreme', model: 'gpt', agent: '  ' }, { title: 'rename', tier: 'light', effort: ' XHigh ', model: 'Opus' }])

  expect(Object.keys(state.flow()?.tasks[0] ?? {}).sort()).toEqual(['after', 'tier', 'title'])
  expect(state.flow()?.tasks[1]).toEqual({ title: 'rename', tier: 'light', after: [], effort: 'xhigh', model: 'opus' })
  const { rows, terminal } = await panelOf($)
  expect(rows[0]).toContain('Opus · high')
  expect(rows[1]).toContain('Opus · xhigh')
  expect(terminal).toContain('Opus · high')
})

test('a Codex task waits as its intensity, whatever effort the plan declares', { options: { theme: 'classic' } }, async ($, on) => {
  engine(on, { infos: [] })
  await start($)

  await plan($, [{ title: 'second opinion', tier: 'codex-sol', effort: 'max', model: 'fable' }])

  const { rows } = await panelOf($)
  expect(rows[0]).toContain('Sol')
  expect(rows[0]).not.toContain('max')
  expect(rows[0]).not.toContain('Fable')
})

test("an agent of the project that is no savvy worker waits under its own type, at what the plan declares, until it runs", { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)

  await plan($, [
    { title: 'Review of the diff', tier: 'other', agent: 'code-reviewer', model: 'fable', effort: 'xhigh' },
    { title: 'Audit of the diff', tier: 'other', agent: 'security-auditor', after: [1] },
  ])

  expect(state.flow()?.tasks[0]).toEqual({ title: 'Review of the diff', tier: 'other', after: [], agent: 'code-reviewer', model: 'fable', effort: 'xhigh' })
  const waiting = await panelOf($)
  expect(waiting.rows).toHaveLength(2)
  expect(waiting.rows[0]).toContain('<tspan fill="#888780">code-reviewer</tspan>')
  expect(waiting.rows[0]).toContain('Fable · xhigh')
  // With nothing declared the row names the agent and what it waits for, no model of a tier.
  expect(waiting.rows[1]).toContain('<tspan fill="#888780">security-auditor</tspan><tspan class="m">  after 1</tspan>')
  expect(waiting.terminal).toContain('code-reviewer · Fable · xhigh')
  expect(waiting.terminal).toContain('security-auditor · after 1')

  await spawn($, 'Review of the diff', 'code-reviewer')

  const running = await panelOf($)
  // The run took its task's place: one row for it, one still planned.
  expect(running.rows).toHaveLength(2)
  expect(running.rows.filter(r => r.includes('Review of the diff'))).toHaveLength(1)
  expect(running.rows.find(r => r.includes('Review of the diff'))).not.toContain('ctx 0%')
  // A task of the plan, so the faint layer counts it as it counts a savvy worker.
  expect(state.flow()?.running).toBe(1)
  expect(await bar($)).toBe('Fix bug: Tasks 0/2 · 1 running, 0%')
})

// An Agent call as the engine answers it: the spawn happens inside the call.
const launching = ($: Engine, on: On) =>
  on('tool.call', { tool: 'Agent' }, async (_, e) => {
    const call = e as unknown as { tool_use_id: string; description: string; subagent_type: string }
    await $.agent.spawn({
      tool_use_id: call.tool_use_id,
      prompt: 'Do the task.',
      description: call.description,
      subagentType: call.subagent_type,
      provider: { plugin: 'engine', tier: 'core' },
      parentModel: 'claude-opus-5-5',
      background: true,
      fork: false,
    })
    return { result: { status: 'async_launched', agentId: call.description, prompt: 'Do the task.' } }
  })

// The user's recorded yes to Fable for the whole session: tests that launch it by default hold one.
const FABLE_YES: UsageReadings = { statuses: {}, topTiers: { fable: { at: 0, words: 'yes, a plan', uses: 'session' } } }

const launch = ($: Engine, description: string, over: Record<string, unknown> = {}) =>
  $.tool.call({ tool: 'Agent', tool_use_id: `toolu_${description}`, description, prompt: 'Do the task.', subagent_type: 'savvy-flow:savvy-fable', ...over })

test("a run started at another effort than its tier's leaves Planned and shows the effort it runs at", { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  launching($, on)
  on('turn.step', async function* ($, e) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage: { ...USAGE, model: 'claude-fable-5-2' } }
  })
  await start($)
  state.seed('usage', FABLE_YES)
  await plan($, [{ title: 'review', tier: 'fable', effort: 'xhigh' }, { title: 'plain', tier: 'fable' }])

  await launch($, 'review', { effort: 'xhigh' })
  await launch($, 'plain')

  // From its first frame, before any model request: what its Agent call asked for.
  expect(byId(state.agents(), 'review')?.effort).toBe('xhigh')
  expect(byId(state.agents(), 'plain')?.effort).toBeUndefined()
  const started = await panelOf($)
  expect(started.rows).toHaveLength(2)
  expect(started.terminal).not.toContain('◷')
  expect(started.rows.find(r => r.includes('>review<'))).toContain('· xhigh')
  expect(started.rows.join('')).not.toContain('· high')

  // Then what the engine says each request ran at.
  const step = $.turn.step({ turnId: 't1', index: 0, model: 'claude-fable-5-2', effort: 'xhigh', messageCount: 1, agentId: 'review' })
  for await (const chunk of step) void chunk
  const other = $.turn.step({ turnId: 't2', index: 0, model: 'claude-fable-5-2', effort: 'high', messageCount: 1, agentId: 'plain' })
  for await (const chunk of other) void chunk

  const stepped = await panelOf($)
  expect(stepped.rows.find(r => r.includes('>review<'))).toContain('Fable 5.2 · xhigh')
  expect(stepped.rows.find(r => r.includes('>plain<'))).toContain('Fable 5.2 · high')
  expect(stepped.terminal).toContain('Fable 5.2 · xhigh')
})

test("the engine's word on a run's effort replaces what its Agent call asked for", async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  launching($, on)
  answering(on)
  await start($)
  state.seed('usage', FABLE_YES)

  await launch($, 'review', { effort: 'xhigh' })
  const step = $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', effort: 'high', messageCount: 1, agentId: 'review' })
  for await (const chunk of step) void chunk

  expect(byId(state.agents(), 'review')?.effort).toBe('high')
})

const stepped = ($: Engine, agentId: string, input: Record<string, unknown>) => $.tool.call({ tool: 'mcp__savvy-progress__step', agentId, ...input })

test('a Codex slug names its family and version', () => {
  expect(codexModelName('gpt-6.1-sol')).toBe('Sol 6.1')
})

test('an unknown Codex slug is shown as given', () => {
  expect(codexModelName('custom-model-v7')).toBe('custom-model-v7')
})

const MODELS_CACHE = { models: [
  { slug: 'gpt-6-sol', visibility: 'list', priority: 8 },
  { slug: 'gpt-6.1-sol', visibility: 'list', priority: 2 },
  { slug: 'gpt-7-sol', visibility: 'hide', priority: 0 },
  { slug: 'gpt-6.1-terra', visibility: 'list', priority: 1 },
] }
const taskOf = (tier: string) => ({ title: 'task', tier, after: [] })

test('Codex prediction picks the newest visible model of the requested family', () => {
  const codex = codexModelsFrom(MODELS_CACHE)
  expect(plannedModel(taskOf('codex-sol'), { codex, claude: {} })).toBe('Sol 6.1')
})

test('a planned Codex task names no effort: the user\'s is in its brief, the plan\'s moves only the relay', () => {
  const codex = codexModelsFrom(MODELS_CACHE)
  expect(plannedModel({ ...taskOf('codex-sol'), effort: 'max' }, { codex, claude: {} })).toBe('Sol 6.1')
})

test('a Codex run awaiting declaration predicts each intensity\'s own effort', () => {
  for (const [family, effort] of [['luna', 'low'], ['terra', 'medium'], ['sol', 'high'], ['astra', 'high']] as const) {
    expect(runModel(run('w1', { type: `savvy-codex-${family}` }), true, { codex: { [family]: `gpt-6.1-${family}` }, claude: {} }))
      .toBe(`${codexModelName(`gpt-6.1-${family}`)} · ${effort}`)
  }
})

test('an absent cache leaves the bare Codex intensity', () => {
  expect(plannedModel(taskOf('codex-sol'), { codex: codexModelsFrom(undefined), claude: {} })).toBe('Sol')
})

test('a cache with no matching family leaves the bare Codex intensity', () => {
  expect(plannedModel(taskOf('codex-astra'), { codex: codexModelsFrom(MODELS_CACHE), claude: {} })).toBe('Astra')
})

test('a run\'s declared Codex model and effort win over prediction', () => {
  const worker = run('w1', { type: 'savvy-flow:savvy-codex-sol', codexModel: 'gpt-6.1-sol', codexEffort: 'xhigh' })
  expect(runModel(worker, true, { codex: { sol: 'gpt-6-sol' }, claude: {} })).toBe('Sol 6.1 · xhigh')
})

test('a Codex run awaiting declaration shows prediction with Codex\'s effort', () => {
  const worker = run('w1', { type: 'savvy-codex-sol', effort: 'low' })
  expect(runModel(worker, true, { codex: codexModelsFrom(MODELS_CACHE), claude: {} })).toBe('Sol 6.1 · high')
})

test('a Claude planned task shows the alias version learned from a resolved run', () => {
  const claude = learnClaudeModels({}, ['claude-opus-5-5'])
  expect(plannedModel(taskOf('heavy'), { codex: {}, claude })).toBe('Opus 5.5 · xhigh')
})

test('a Claude planned task keeps its bare alias until a resolved run teaches it', () => {
  expect(plannedModel(taskOf('heavy'), { codex: {}, claude: learnClaudeModels({}, ['opus']) })).toBe('Opus · xhigh')
})

test('the newest resolved Claude model names its family\'s planned version, whatever order the runs came in', () => {
  expect(learnClaudeModels({ opus: 'Opus 5.5' }, ['claude-opus-6-0'])).toEqual({ opus: 'Opus 6.0' })
  expect(learnClaudeModels({}, ['claude-opus-4-7', 'claude-opus-5-5', 'claude-opus-4-1-20250805'])).toEqual({ opus: 'Opus 5.5' })
  expect(learnClaudeModels({}, ['claude-sonnet-4-5-20250929', 'claude-sonnet-5'])).toEqual({ sonnet: 'Sonnet 5' })
})

test('a planned explicit Claude alias uses its learned version', () => {
  const claude = learnClaudeModels({}, ['claude-sonnet-5-5', 'claude-fable-5-2', 'claude-haiku-5-5'])
  expect(plannedModel({ ...taskOf('light'), model: 'fable' }, { codex: {}, claude })).toBe('Fable 5.2 · low')
})

test('the step schema declares optional model and effort strings', async ($, on) => {
  const { registered } = engine(on, { infos: [] })
  await start($)
  expect(registered.find(t => t.name === 'step')?.inputSchema).toMatchObject({ properties: { model: { type: 'string' }, effort: { type: 'string' } }, required: [] })
})

test('the step tool accepts a Codex model and effort and preserves them through later relay usage', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  answering(on)
  await start($)
  await spawn($, 'w1', 'savvy-flow:savvy-codex-sol')
  expect(await stepped($, 'w1', { done: 1, model: 'gpt-6.1-sol', effort: 'high' })).toMatchObject({ result: 'ok' })
  await stepOf($, 'w1', 0)
  await stepped($, 'w1', { done: 2 })
  expect(byId(state.agents(), 'w1')).toMatchObject({ model: 'claude-opus-5-5', codexModel: 'gpt-6.1-sol', codexEffort: 'high' })
  const { rows, terminal } = await panelOf($)
  expect(rows[0]).toContain('Sol 6.1 · high')
  expect(terminal).toContain('Sol 6.1 · high')
})

test('the step tool rejects a non-string model', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  await spawn($, 'w1', 'savvy-codex-sol')
  expect(await stepped($, 'w1', { done: 1, model: 42 })).toMatchObject({ deny: 'model and effort must be strings' })
  expect(byId(state.agents(), 'w1')?.codexModel).toBeUndefined()
})

test('the step tool rejects a non-string effort', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  await spawn($, 'w1', 'savvy-codex-sol')
  expect(await stepped($, 'w1', { done: 1, effort: false })).toMatchObject({ deny: 'model and effort must be strings' })
  expect(byId(state.agents(), 'w1')?.codexEffort).toBeUndefined()
})

test('the panel predicts Codex versions for planned tasks and undeclared runs from the home cache', async ($, on) => {
  engine(on, { infos: [] }, 0, { HOME: 'C:/Users/worker' })
  on('fs.read', ($, e) => {
    // A drive path is absolute only on Windows: elsewhere the engine resolves it under the working folder.
    expect(e.path.replace(/\\/g, '/')).toMatch(/(^|\/)C:\/Users\/worker\/\.codex\/models_cache\.json$/)
    return { value: JSON.stringify(MODELS_CACHE) }
  })
  await start($)
  await plan($, [{ title: 'planned', tier: 'codex-terra' }])
  await spawn($, 'running', 'savvy-codex-sol')
  const { rows, terminal } = await panelOf($)
  expect(rows[0]).toContain('Sol 6.1 · high')
  expect(rows[1]).toContain('Terra 6.1')
  expect(rows[1]).not.toContain('Terra 6.1 · medium')
  expect(terminal).toContain('Sol 6.1 · high')
  expect(terminal).toContain('Terra 6.1')
})

test('Codex cache reads happen at most once a minute and refresh after it', async ($, on) => {
  const { clock } = engine(on, { infos: [] }, 0, { USERPROFILE: 'C:\\Users\\worker' })
  let reads = 0
  on('fs.read', ($, e) => {
    // A drive path is absolute only on Windows: elsewhere the engine resolves it under the working folder.
    expect(e.path.replace(/\\/g, '/')).toMatch(/(^|\/)C:\/Users\/worker\/\.codex\/models_cache\.json$/)
    reads++
    return { value: JSON.stringify({ models: [{ slug: reads === 1 ? 'gpt-6-sol' : 'gpt-6.1-sol', visibility: 'list', priority: 1 }] }) }
  })
  await start($)
  await plan($, [{ title: 'planned', tier: 'codex-sol' }])
  await clock.advance(59_000)
  expect(reads).toBe(1)
  expect((await panelOf($)).terminal).toContain('Sol 6')
  expect((await panelOf($)).terminal).not.toContain('Sol 6.1')
  await clock.advance(1_000)
  expect(reads).toBe(2)
  expect((await panelOf($)).terminal).toContain('Sol 6.1')
})

test('a cache re-read that finds the same models leaves the idle panel as it is', async ($, on) => {
  const { clock, state } = engine(on, { infos: [] }, 0, { HOME: '/home/worker' })
  let reads = 0
  on('fs.read', () => {
    reads++
    return { value: JSON.stringify(MODELS_CACHE) }
  })
  await start($)
  await plan($, [{ title: 'planned', tier: 'codex-sol' }])
  await clock.advance(2_000)
  const writes = state.written.length
  await clock.advance(60_000)
  expect(reads).toBe(2)
  expect(state.written.slice(writes)).not.toContain('shown')
})

test('an unreadable Codex cache falls back and is retried only after a minute', async ($, on) => {
  const { clock } = engine(on, { infos: [] }, 0, { HOME: '/home/worker' })
  let reads = 0
  on('fs.read', () => { reads++; throw new Error('unreadable') })
  await start($)
  await plan($, [{ title: 'planned', tier: 'codex-sol' }])
  await clock.advance(59_000)
  expect(reads).toBe(1)
  expect((await panelOf($)).terminal).toContain('Sol')
  expect((await panelOf($)).terminal).not.toContain('Sol 6')
  await clock.advance(1_000)
  expect(reads).toBe(2)
})

test('the panel learns a Claude planned alias from a run', async ($, on) => {
  engine(on, { infos: [] })
  await start($)
  await plan($, [{ title: 'planned', tier: 'heavy' }])
  expect((await panelOf($)).terminal).toContain('Opus · xhigh')
  await spawn($, 'running')
  const { rows, terminal } = await panelOf($)
  expect(rows[1]).toContain('Opus 5.5 · xhigh')
  expect(terminal).toContain('Opus 5.5 · xhigh')
})

test('a worker that closes its count with steps skipped shows how many, beside the count', { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  await start($)
  await spawn($, 'w1')
  await spawn($, 'w2')

  await stepped($, 'w1', { done: 6, total: 6, skipped: 1, note: 'report' })
  await stepped($, 'w2', { done: 6, total: 6 })

  expect(byId(state.agents(), 'w1')).toMatchObject({ stepDone: 6, stepTotal: 6, stepSkipped: 1 })
  // A worker that skipped nothing keeps the row it always had.
  expect('stepSkipped' in (byId(state.agents(), 'w2') ?? {})).toBe(false)
  const { rows, terminal } = await panelOf($)
  expect(rows.find(r => r.includes('>w1<'))).toContain('>5/6 · 1 skipped · report<')
  expect(rows.find(r => r.includes('>w2<'))).toContain('>6/6<')
  expect(rows.find(r => r.includes('>w2<'))).not.toContain('skipped')
  expect(terminal).toContain('5/6 · 1 skipped · report · ')
})

test('the skipped count holds until the worker says otherwise, and never exceeds its steps', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  await start($)
  await spawn($, 'w1')

  await stepped($, 'w1', { done: 2, total: 4, skipped: 9 })
  expect(byId(state.agents(), 'w1')?.stepSkipped).toBe(4)
  await stepped($, 'w1', { done: 3 })
  expect(byId(state.agents(), 'w1')?.stepSkipped).toBe(4)
  await stepped($, 'w1', { done: 4, skipped: 0 })
  expect('stepSkipped' in (byId(state.agents(), 'w1') ?? {})).toBe(false)
})

test('with the language option on it, the bar and the panel speak Italian', { options: { theme: 'classic', language: 'it' } }, async ($, on) => {
  engine(on, { infos: [] }, 0)
  await start($)
  await plan($, [{ title: 'w1', tier: 'careful' }, { title: 'later', tier: 'fable', effort: 'xhigh', after: [1] }])
  await spawn($, 'w1')
  await spawn($, 'w2')
  await stepped($, 'w1', { done: 6, total: 6, skipped: 1 })
  await stepped($, 'w2', { done: 6, total: 6, skipped: 2 })

  expect(await bar($)).toBe('Fix bug: Compiti 0/2 · 2 in corso, 0%')
  const { rows, terminal } = await panelOf($)
  expect(rows.find(r => r.includes('>w1<'))).toContain('>5/6 · 1 saltato<')
  expect(rows.find(r => r.includes('>w2<'))).toContain('>4/6 · 2 saltati<')
  expect(rows.find(r => r.includes('later'))).toContain('Fable · xhigh  ·  dopo 1')
  expect(terminal).toContain('"In corso"')
  expect(terminal).toContain('"Pianificati"')
  expect(terminal).not.toContain('"Running"')
  expect(terminal).toContain('dopo 1')

  // The theme picker and what it lists.
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const [themes] = await ui.findAll({ type: 'Select' })
  await ui.unmount()
  const labels = ((themes?.props.options ?? []) as { label?: string }[]).map(o => o.label ?? '')
  expect(themes?.props.label).toBe('Tema')
  expect(labels[0]).toContain('Automatico, secondo il calendario')
  expect(labels).toContain('Carnevale — i 12 giorni fino al martedì grasso')
  expect(labels.join('|')).not.toContain('Carnival')

  expect((await $.command.run({ ...typed(''), command: 'agents-info' })).text).toMatch(/^Pannello degli agenti (aperto|chiuso)\.$/)
  const listed = (await $.command.run(typed(''))).text ?? ''
  expect(listed).toContain('Tema: ')
  expect(listed).toContain('  winter — Inverno — 1 dic – fine febbraio')
  expect((await $.command.run(typed('nope'))).text).toBe('Nessun tema chiamato "nope". /savvy-theme senza nome li elenca.')
})

test('on auto an Italian system reads Italian', { options: { theme: 'classic' } }, async ($, on) => {
  engine(on, { infos: [] }, 0, { LANG: 'it_IT.UTF-8' })
  await start($)
  await report($)
  await spawn($, 'w1')

  expect(await bar($)).toBe('Fix bug: Compiti 0/2 · 1 in corso, 0%')
})

test('on auto any other system, a Russian one included, reads English', { options: { theme: 'classic', language: 'auto' } }, async ($, on) => {
  engine(on, { infos: [] }, 0, { LANG: 'ru_RU.UTF-8' })
  await start($)
  await report($)
  expect(await bar($)).toBe('Fix bug: Tasks 0/2, 0%')
})

test('with the language on it, the plan tiles, the budget command, the gate and the command list speak Italian', { options: { theme: 'classic', language: 'it' } }, async ($, on) => {
  const { state, registered, commands } = budgetEngine(on)
  launching($, on)
  await start($)
  state.seed('usage', askUsage({ claudeReadAt: BUDGET_AT }))
  const header = (await headerOf($)).source
  expect(header).toContain('Claude · piano · entro')
  expect(header).toContain('7g  20%')
  expect(header).toContain('0 min fa')
  expect(header).not.toContain(' plan ')
  expect(header).not.toContain('ago')
  expect(await budgetCommand($)).toMatchObject({ text: 'Budget: Claude entro · Codex entro.' })
  expect(await budgetCommand($, 'claude sempre')).toMatchObject({ text: 'Uso: /savvy-budget <claude|codex> <entro|pieno|ritmo|una-volta>' })
  const refused = (await launch($, 'dig', { subagent_type: 'savvy-flow:savvy-heavy' })).deny ?? ''
  expect(refused).toContain('Blocco del budget')
  expect(refused).toContain('/savvy-budget claude una-volta')
  expect(refused).not.toContain('Ask the user')
  expect((await budgetCommand($, 'codex pieno')).text).toBe('Budget: Claude entro · Codex pieno.')
  expect((await budgetCommand($, 'claude una-volta')).text).toMatch(/^Budget: Claude entro · Codex pieno\. Claude: via libera fino a /)
  expect((await launch($, 'dig', { subagent_type: 'savvy-flow:savvy-heavy' })).deny).toBeUndefined()
  expect(commands.find(c => c.name === 'savvy-budget')?.description).toContain('Imposta il budget')
  expect(commands.find(c => c.name === 'agents-info')?.description).toContain('Mostra o nasconde')
  expect(commands.find(c => c.name === 'savvy-theme')?.argumentHint).toBe('[tema|auto]')
  expect(registered.some(tool => tool.name === 'decide')).toBe(true)
})

test("the panel's language picker lists every language, and a pick redraws at once and is kept in the option", { options: { theme: 'classic' } }, async ($, on) => {
  const { state, saved } = engine(on, { infos: [info('w1', 'running')] })
  await start($)
  state.seed(AGENTS, [run('w1')])
  state.seed(FLOW, flowOf())
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const [themes, languages] = await ui.findAll({ type: 'Select' })
  expect(themes?.props.label).toBe('Theme')
  expect(languages?.props.label).toBe('Language')
  expect(languages?.props.value).toBe('auto')
  expect((languages?.props.options as { value: string; label?: string }[]).map(o => [o.value, o.label])).toEqual([
    ['auto', 'Auto, by the settings'],
    ['en', 'English'],
    ['it', 'Italiano'],
  ])

  await ui.select({ key: 'language', value: 'it' })
  await ui.unmount()

  expect(saved).toEqual([{ key: 'savvy-progress.language', value: 'it' }])
  expect(await bar($)).toBe('Fix bug: Compiti 0/2 · 1 in corso, 0%')
  const again = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const [, picked] = await again.findAll({ type: 'Select' })
  await again.unmount()
  expect(picked?.props.label).toBe('Lingua')
  expect(picked?.props.value).toBe('it')
})

test('the language picker taking the focus holds the panel still, as the theme picker does', { options: { theme: 'auto' } }, async ($, on) => {
  const { clock, state } = engine(on, { infos: [info('w1', 'running')] })
  on('ui.focus', { plugin: '*' }, () => ({}))
  await start($)
  state.seed(AGENTS, [run('w1', { startedAt: 10_000 })])
  state.seed(FLOW, flowOf())
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await clock.advance(1000)
  const before = await panelNow($)

  await $.ui.focus(clicked('language'))
  state.seed(AGENTS, [run('w1', { startedAt: 10_000, tokens: 90_000 })])
  await clock.advance(3000)
  expect(await panelNow($)).toBe(before)

  await $.ui.focus(clicked('compact'))
  expect(await panelNow($)).toContain('90k')
  await ui.unmount()
})


const CODEX_USAGE = { input_tokens: 1_000_000, cached_input_tokens: 800_000, output_tokens: 100_000, reasoning_output_tokens: 20_000 }
const CODEX_LIMITS = {
  primary: { used_percent: 2, window_minutes: 300, resets_at: 1_794_536_454 },
  secondary: { used_percent: 9, window_minutes: 10080, resets_at: 1_795_033_876 },
}
const STATUS_ONE = { version: 1, sessionId: 'session-one', model: 'gpt-6.1-sol', state: 'done',
  action: 'running EditMode tests', totalTokenUsage: CODEX_USAGE, rateLimits: CODEX_LIMITS, updatedAt: 100 }
const CLAUDE_LIMITS = [
  { kind: 'five_hour', percentUsed: 41, resetsAt: '2026-11-13T01:00:00Z' },
  { kind: 'seven_day', percentUsed: 94, resetsAt: '2026-11-18T01:00:00Z' },
]
const READINGS: UsageReadings = { claude: claudePlanUsage(CLAUDE_LIMITS), codex: codexStatusFrom(JSON.stringify(STATUS_ONE))!.rateLimits,
  statuses: { 'run-one': codexStatusFrom(JSON.stringify(STATUS_ONE))! } }

// A flat directory of bounded snapshots; asking for a rollout is a test failure.
const statusFiles = (on: On, initial = STATUS_ONE) => {
  const files: Record<string, { text: string; mtimeMs: number; size?: number }> = {
    'run-one': { text: JSON.stringify(initial), mtimeMs: 200 },
    older: { text: JSON.stringify({ ...STATUS_ONE, rateLimits: null, updatedAt: 50 }), mtimeMs: 100 },
  }
  const reads: string[] = [], faults = { missing: false, unreadable: false }
  // Those whose writer is still at work: it holds a lock beside its file.
  const locked = new Set<string>()
  on('fs.list', ($, e) => {
    expect(e.path?.replace(/\\/g, '/')).toMatch(/\/\.codex\/savvy-status$/)
    if (faults.missing) throw new Error('ENOENT')
    return { value: [...Object.entries(files).map(([name, f]) => ({ name: name + '.json', kind: 'file' as const, size: f.size ?? f.text.length, mtimeMs: f.mtimeMs, isLink: false })),
      ...[...locked].map(name => ({ name: `${name}.json.lock`, kind: 'file' as const, size: 0, mtimeMs: 0, isLink: false }))] }
  })
  on('fs.read', ($, e) => {
    if (e.path.endsWith('models_cache.json')) return { value: '{}' }
    expect(e.path.replace(/\\/g, '/')).toMatch(/\/\.codex\/savvy-status\/[\w-]+\.json$/)
    const name = e.path.replace(/\\/g, '/').split('/').pop()!.slice(0, -5)
    reads.push(name)
    if (faults.unreadable || !files[name]) throw new Error('unreadable')
    return { value: files[name].text }
  })
  return { files, reads, faults, locked }
}

const relay = (over: Partial<AgentRun> = {}) => run('relay', { type: 'savvy-codex-sol', codexStatus: 'run-one', status: 'done', endedAt: 0, ...over })

test('a bounded status snapshot parses both rate-limit windows', () => {
  expect(codexStatusFrom(JSON.stringify(STATUS_ONE))?.rateLimits).toEqual({
    fiveHour: { percentUsed: 2, resetsAt: new Date(CODEX_LIMITS.primary.resets_at * 1000).toISOString() },
    week: { percentUsed: 9, resetsAt: new Date(CODEX_LIMITS.secondary.resets_at * 1000).toISOString() },
  })
})
test('invalid status JSON supplies no reading', () => {
  expect(codexStatusFrom('broken')).toBeUndefined()
})
test('an invalid status token count supplies no reading', () => {
  expect(codexStatusFrom(JSON.stringify({ ...STATUS_ONE, totalTokenUsage: { ...CODEX_USAGE, input_tokens: '100' } }))).toBeUndefined()
})
test('an absent status directory leaves no Codex usage header', async ($, on) => {
  engine(on, { infos: [] }, 0, { HOME: '/home/worker' })
  const files = statusFiles(on); files.faults.missing = true
  await start($)
  expect((await panelOf($)).header).not.toContain('Codex · plan')
})
test('an unreadable status file leaves no Codex usage header', async ($, on) => {
  engine(on, { infos: [] }, 0, { HOME: '/home/worker' })
  const files = statusFiles(on); files.faults.unreadable = true
  await start($)
  expect((await panelOf($)).header).not.toContain('Codex · plan')
})
test('a status without rate limits produces no plan usage', () => {
  expect(codexStatusFrom(JSON.stringify({ ...STATUS_ONE, rateLimits: null }))?.rateLimits).toBeUndefined()
})
test('a missing reasoning count remains unknown in the status snapshot', () => {
  expect(codexStatusFrom(JSON.stringify({ ...STATUS_ONE, totalTokenUsage: { ...CODEX_USAGE, reasoning_output_tokens: null } }))?.totalTokenUsage.reasoning_output_tokens).toBeNull()
})
test('the Codex row reads only its declared status file', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0, { HOME: '/home/worker' })
  const files = statusFiles(on)
  state.seed(AGENTS, [relay()])
  await start($)
  expect(files.reads).toEqual(['run-one'])
  expect((await panelOf($)).terminal).toContain('1.1M ≈$1.48')
})
test('oversized status files are skipped before fs.read', async ($, on) => {
  engine(on, { infos: [] }, 0, { HOME: '/home/worker' })
  const files = statusFiles(on)
  files.files['run-one']!.size = 17_000_000
  await start($)
  expect(files.reads).not.toContain('run-one')
})
test('running status files refresh at most once every three seconds', async ($, on) => {
  const { clock } = engine(on, { infos: [] }, 0, { HOME: '/home/worker' })
  const files = statusFiles(on, { ...STATUS_ONE, state: 'running' })
  await start($)
  await clock.advance(2000)
  expect(files.reads).toEqual(['run-one'])
  await clock.advance(1000)
  expect(files.reads).toEqual(['run-one', 'run-one'])
})
test('unchanged finished status files are not reread', async ($, on) => {
  const { clock } = engine(on, { infos: [] }, 0, { HOME: '/home/worker' })
  const files = statusFiles(on)
  await start($)
  await clock.advance(6000)
  expect(files.reads).toEqual(['run-one'])
})
test('a newer status without plan limits preserves the last reading', async ($, on) => {
  const { clock } = engine(on, { infos: [] }, 0, { HOME: '/home/worker' })
  const files = statusFiles(on)
  await start($)
  expect((await panelOf($)).header).toContain('Codex · plan')
  files.files.newest = { text: JSON.stringify({ ...STATUS_ONE, rateLimits: null, updatedAt: 300 }), mtimeMs: 300 }
  await clock.advance(3000)
  expect((await panelOf($)).header).toContain('7d  9%')
})

const SAVED_CODEX: UsageReadings = { statuses: {}, codex: READINGS.codex, codexReadAt: 0, codexUpdatedAt: 100 }
const SNAPSHOT = { rateLimits: CODEX_LIMITS, model: 'gpt-6.1-sol', updatedAt: 200 }

test('a plan-only snapshot parses without run accounting fields', () => {
  expect(codexPlanFrom(JSON.stringify(SNAPSHOT))).toEqual({ rateLimits: READINGS.codex, updatedAt: 200 })
})

test('a plan-only snapshot cannot become an agent run status', () => {
  expect(codexStatusFrom(JSON.stringify(SNAPSHOT))).toBeUndefined()
})

test('a plan snapshot with an invalid timestamp is ignored', () => {
  expect(codexPlanFrom(JSON.stringify({ ...SNAPSHOT, updatedAt: 'yesterday' }))).toBeUndefined()
})

test('oversized plan snapshots are ignored', () => {
  expect(codexPlanFrom(JSON.stringify({ ...SNAPSHOT, output: 'x'.repeat(17_000) }))).toBeUndefined()
})

test('a plan parser does not accept a malformed full run status', () => {
  expect(codexPlanFrom(JSON.stringify({ ...STATUS_ONE, totalTokenUsage: null }))).toBeUndefined()
})

test('a successful Codex reading persists the time Codex observed it, not the time the file was read', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 10_000, { HOME: '/home/worker' })
  statusFiles(on)
  await start($)
  expect(state.usage()).toMatchObject({ codex: READINGS.codex, codexReadAt: 100, codexUpdatedAt: 100 })
})

test('an unchanged status never refreshes the saved reading age', async ($, on) => {
  const { state, clock } = engine(on, { infos: [] }, 0, { HOME: '/home/worker' })
  statusFiles(on)
  await start($)
  await clock.advance(6000)
  expect(state.usage().codexReadAt).toBe(100)
})

test('Codex usage survives a restart with no status directory or relays', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 7_200_000, { HOME: '/home/worker' })
  const files = statusFiles(on); files.faults.missing = true
  state.seed('usage', SAVED_CODEX)
  await start($)
  expect((await panelOf($)).header).toContain('7d  9%')
})

test('a gap in status files retains the last Codex reading', async ($, on) => {
  const { state, clock } = engine(on, { infos: [] }, 0, { HOME: '/home/worker' })
  const files = statusFiles(on)
  await start($)
  for (const name of Object.keys(files.files)) delete files.files[name]
  await clock.advance(3000)
  expect(state.usage().codex).toEqual(READINGS.codex)
})

test('an unreadable replacement retains the last Codex reading', async ($, on) => {
  const { state, clock } = engine(on, { infos: [] }, 0, { HOME: '/home/worker' })
  const files = statusFiles(on, { ...STATUS_ONE, state: 'running' })
  await start($)
  files.faults.unreadable = true
  await clock.advance(3000)
  expect(state.usage().codex).toEqual(READINGS.codex)
})

test('an older observation cannot replace a newer persisted reading', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 10_000, { HOME: '/home/worker' })
  statusFiles(on, { ...STATUS_ONE, updatedAt: 50, rateLimits: { ...CODEX_LIMITS, primary: { ...CODEX_LIMITS.primary, used_percent: 99 } } })
  state.seed('usage', SAVED_CODEX)
  await start($)
  expect(state.usage().codex).toEqual(READINGS.codex)
})

test('a newer plan snapshot replaces the persisted reading', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 10_000, { HOME: '/home/worker' })
  const files = statusFiles(on)
  files.files.snapshot = { text: JSON.stringify({ ...SNAPSHOT, rateLimits: { ...CODEX_LIMITS, primary: { ...CODEX_LIMITS.primary, used_percent: 57 } } }), mtimeMs: 300 }
  state.seed('usage', SAVED_CODEX)
  await start($)
  expect(state.usage()).toMatchObject({ codex: { fiveHour: { percentUsed: 57 } }, codexReadAt: 200, codexUpdatedAt: 200 })
})

test('a plan-only snapshot supplies usage before any relay runs', async ($, on) => {
  engine(on, { infos: [] }, 0, { HOME: '/home/worker' })
  const files = statusFiles(on)
  for (const name of Object.keys(files.files)) delete files.files[name]
  files.files.snapshot = { text: JSON.stringify(SNAPSHOT), mtimeMs: 300 }
  await start($)
  expect((await panelOf($)).header).toContain('7d  9%')
})

test('an unchanged plan-only snapshot is not reread on every poll', async ($, on) => {
  const { clock } = engine(on, { infos: [] }, 0, { HOME: '/home/worker' })
  const files = statusFiles(on)
  for (const name of Object.keys(files.files)) delete files.files[name]
  files.files.snapshot = { text: JSON.stringify(SNAPSHOT), mtimeMs: 300 }
  await start($)
  await clock.advance(6000)
  expect(files.reads).toEqual(['snapshot'])
})

test('the saved reading age is drawn in the label grey', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 7_200_000)
  state.seed('usage', SAVED_CODEX)
  await start($)
  expect((await panelOf($)).header).toContain('<tspan class="s" font-weight="400"> · 2h ago</tspan>')
})

test('reading ages advance while no agents are running', async ($, on) => {
  const { state, clock } = engine(on, { infos: [] }, 59_000)
  state.seed('usage', SAVED_CODEX)
  await start($)
  await clock.advance(1000)
  expect((await panelOf($)).header).toContain(' · 1m ago</tspan>')
})

test('an expired Codex window shows zero with a reset label and empty meter', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 2000)
  state.seed('usage', { statuses: {}, codex: { fiveHour: { percentUsed: 96, resetsAt: new Date(1000).toISOString() } }, codexReadAt: 0 })
  await start($)
  const header = (await panelOf($)).header
  expect(header).toContain('5h  0% reset<tspan')
  expect(header).toContain('width="0" height="4" rx="2" fill="#E0A526"')
})

test('resetting one Codex window preserves the other window', () => {
  expect(planUsageText({ codex: { fiveHour: { percentUsed: 65, resetsAt: new Date(1000).toISOString() },
    week: { percentUsed: 18, resetsAt: new Date(3000).toISOString() } } }, 2000)).toBe('Codex 0/18%')
})

test('a Codex window is not reset until strictly after its reset time', () => {
  expect(planUsageText({ codex: { fiveHour: { percentUsed: 65, resetsAt: new Date(1000).toISOString() } } }, 1000)).toBe('Codex 65/—%')
})

test('rendering an expired reading preserves the original stored observation', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 2000)
  const plan = { fiveHour: { percentUsed: 96, resetsAt: new Date(1000).toISOString() } }
  state.seed('usage', { statuses: {}, codex: plan, codexReadAt: 0 })
  await start($)
  await panelOf($)
  expect(state.usage().codex).toEqual(plan)
})
test('a live Codex action becomes its row step note without declared steps', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0, { HOME: '/home/worker' })
  statusFiles(on, { ...STATUS_ONE, state: 'running', action: 'dotnet test CreatureProbe.csproj' })
  state.seed(AGENTS, [relay()])
  await start($)
  expect(byId(state.agents(), 'relay')?.stepNote).toBe('dotnet test CreatureProbe.csproj')
  expect((await panelOf($)).terminal).toContain('dotnet test CreatureProbe.csproj')
})
test('a running Codex status keeps a stopped relay row running', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 10_000, { HOME: '/home/worker' })
  statusFiles(on, { ...STATUS_ONE, state: 'running' })
  state.seed(AGENTS, [relay({ status: 'running', stepDone: 4, stepTotal: 4 })])
  await start($)
  expect(byId(state.agents(), 'relay')).toMatchObject({ status: 'running', codexState: 'running', relayStatus: 'failed' })
})
test('a relay turn.complete cannot finish a running Codex row', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0, { HOME: '/home/worker' })
  on('turn.complete', () => ({ text: '' }))
  statusFiles(on, { ...STATUS_ONE, state: 'running' })
  state.seed(AGENTS, [relay({ status: 'running', endedAt: undefined })])
  await start($)
  await $.turn.complete({ answer: 'waiting', durationMs: 1, isAborted: false, turnId: 't1', agentId: 'relay', reason: 'answer' })
  expect(byId(state.agents(), 'relay')).toMatchObject({ status: 'running', relayStatus: 'done', codexState: 'running' })
})
test('a live Codex keeps an accepted flow below one hundred percent', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0, { HOME: '/home/worker' })
  statusFiles(on, { ...STATUS_ONE, state: 'running' })
  state.seed(AGENTS, [relay()])
  state.seed(FLOW, flowOf({ total: 1, done: 1 }))
  await start($)
  expect(await bar($)).toContain('99%')
  expect(state.flow()?.running).toBe(1)
})
test('a completed Codex releases a row whose relay has completed', async ($, on) => {
  const { clock, state } = engine(on, { infos: [] }, 0, { HOME: '/home/worker' })
  const files = statusFiles(on, { ...STATUS_ONE, state: 'running' })
  state.seed(AGENTS, [relay()])
  await start($)
  files.files['run-one'] = { text: JSON.stringify(STATUS_ONE), mtimeMs: 300 }
  await clock.advance(3000)
  expect(byId(state.agents(), 'relay')?.status).toBe('done')
})
test('a failed Codex status fails a completed relay row', () => {
  const usage = { ...READINGS, statuses: { 'run-one': { ...READINGS.statuses['run-one']!, state: 'failed' as const } } }
  expect(codexRun(relay(), usage, 0).status).toBe('failed')
})
test('an unfinished declared step count stays partial after a worker completes', () => {
  expect(progressOf(run('worker', { status: 'done', stepDone: 1, stepTotal: 4 }))).toBe(0.25)
})
test('a completed worker without declared steps still has a full bar', () => {
  expect(progressOf(run('worker', { status: 'done' }))).toBe(1)
})
test('a running Codex bar stays below full even when all steps were reported', () => {
  expect(progressOf(relay({ codexState: 'running', status: 'running', stepDone: 4, stepTotal: 4 }))).toBe(0.99)
})
test('Codex pricing discounts cached input and counts reasoning once', () => {
  expect(codexCostOf('gpt-6.1-sol', CODEX_USAGE)).toBe(1.48)
})
test('the verified GPT price table covers all four families', () => {
  expect(['luna', 'terra', 'sol', 'astra'].map(f => codexCostOf('gpt-6-' + f, CODEX_USAGE))).toEqual([0.078, 0.74, 1.48, 7.8])
})
test('a session resumed twice contributes only its largest cumulative snapshot', () => {
  const usage: UsageReadings = { statuses: Object.fromEntries([1, 2, 3].map(n => ['run-' + n, { ...READINGS.statuses['run-one']!, totalTokenUsage: { ...CODEX_USAGE, input_tokens: n * 1_000_000 } }])) }
  const rows = [1, 2, 3].map(n => relay({ id: String(n), codexStatus: 'run-' + n }))
  expect(totals(rows, 0, usage).codex).toEqual({ tokens: 3_100_000, cost: 5.48 })
})
test('family totals retain Claude relay usage in the Claude total', () => {
  expect(totals([run('worker', { tokens: 200, costUsd: 0.2 }), relay({ tokens: 300, costUsd: 0.3 })], 0, READINGS))
    .toMatchObject({ claude: { tokens: 500, cost: 0.5 }, codex: { tokens: 1_100_000, cost: 1.48 } })
})
test('the step tool accepts a Codex status declaration without done', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  await spawn($, 'relay', 'savvy-codex-sol')
  await stepped($, 'relay', { total: 4, done: 0, note: 'checking Codex login' })
  expect(await stepped($, 'relay', { codexStatus: 'run-one', model: 'gpt-6.1-sol' })).toMatchObject({ result: 'ok' })
  expect(byId(state.agents(), 'relay')).toMatchObject({ codexStatus: 'run-one', stepDone: 0, stepNote: 'checking Codex login' })
})
test('the step schema permits declarations without a progress count', async ($, on) => {
  const { registered } = engine(on, { infos: [] })
  await start($)
  expect(registered.find(t => t.name === 'step')?.inputSchema).toMatchObject({ properties: { codexStatus: { type: 'string' } }, required: [] })
})
test('the step tool rejects a status name that escapes its directory', async ($, on) => {
  engine(on, { infos: [] })
  await start($)
  expect(await stepped($, 'relay', { codexStatus: '../outside' })).toMatchObject({ deny: 'codexStatus must be a safe filename stem' })
})
test('the step description asks for a concrete action note', async ($, on) => {
  const { registered } = engine(on, { infos: [] })
  await start($)
  expect(registered.find(t => t.name === 'step')?.description).toContain('reading CreatureProbe.cs')
  expect(registered.find(t => t.name === 'step')?.description).toContain('never working')
})
// The desktop header, at a chosen width, and any text drawn outside its SVG.
const headerOf = async ($: Engine, columns = 60) => {
  const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, bodyColumns: columns }, surface: 'desktop' })
  const [drawing] = await ui.findAll({ type: 'Svg' })
  const texts = JSON.stringify(await ui.findAll({ type: 'Text' }))
  await ui.unmount()
  return { source: String(drawing?.props.source), width: Number(drawing?.props.width), height: Number(drawing?.props.height), texts }
}

const planBoxes = (source: string) => [...source.matchAll(/<rect class="tile" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="82" rx="8"\/>/g)]
  .map(m => ({ x: Number(m[1]), y: Number(m[2]), width: Number(m[3]) }))

test('plan usage occupies two equal tiles beneath the metric tiles', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed('usage', READINGS)
  state.seed(FLOW, flowOf())
  const header = await headerOf($)
  expect(planBoxes(header.source)).toEqual([{ x: 0, y: 90, width: 233 }, { x: 239, y: 90, width: 233 }])
  expect(header.source).toContain('Claude · plan · pace</text>')
  expect(header.source).toContain('Codex · plan · pace</text>')
  expect(header.height).toBe(176)
})

test('reset formatting uses the fixed locale and timezone', () => {
  const at = Date.parse('2026-11-12T00:00:00Z')
  const locale = { locale: 'en-GB', timeZone: 'UTC' }
  expect(formatPlanReset({ percentUsed: 94, resetsAt: '2026-11-12T02:00:00Z' }, true, at, locale)).toBe('↻ Thu 02:00')
  expect(formatPlanReset({ percentUsed: 41, resetsAt: '2026-11-12T02:00:00Z' }, false, at, locale)).toBe('↻ 02:00')
  expect(formatPlanReset({ percentUsed: 94, resetsAt: '2026-11-20T02:00:00Z' }, true, at, locale)).toBe('↻ 20 Nov 02:00')
  expect(formatPlanReset({ percentUsed: 94, resetsAt: '2026-11-18T00:00:00Z' }, true, at, locale)).toBe('↻ Wed 00:00')
  expect(formatPlanReset({ percentUsed: 94, resetsAt: '2026-11-18T00:01:00Z' }, true, at, locale)).toBe('↻ 18 Nov 00:01')
  expect(formatPlanReset({ percentUsed: 94, resetsAt: '2026-11-11T02:00:00Z' }, true, at, locale)).toBe('')
})

test('plan tiles format both families with a fixed clock, locale and timezone', () => {
  const at = Date.parse('2026-11-12T00:00:00Z')
  const options = { locale: 'en-GB', timeZone: 'UTC' }
  const plan = { fiveHour: { percentUsed: 41, resetsAt: '2026-11-12T02:00:00Z' }, week: { percentUsed: 94, resetsAt: '2026-11-13T02:00:00Z' } }
  for (const name of ['Claude', 'Codex']) {
    const tile = planTile(0, 0, 300, name, plan, '#000', at, at, options)
    expect(tile).toContain('5h  41%  ↻ 02:00')
    expect(tile).toContain('7d  94%  ↻ Fri 02:00')
    expect(tile).toContain(' · 0m ago')
    const expired = planTile(0, 0, 300, name, plan, '#000', at + 2 * 86_400_000, at, options)
    expect(expired).not.toContain('↻')
    expect(expired).toContain('7d  0% reset')
  }
})

// The pane draws '7d  94%  ↻ Thu 02:00 · 0m ago' 163 pixels wide and '7d  94%  ↻ 20 Nov 02:00 · 0m ago' 181; the
// side-by-side tiles of a 360, 420, 480 and 600 panel have meters of 159, 189, 219 and 279.
test('the weekly reset and age stay on every side-by-side tile whose meter holds them', () => {
  const at = Date.parse('2026-11-12T00:00:00Z')
  const options = { locale: 'en-GB', timeZone: 'UTC' }
  const weekly = (resetsAt: string) => ({ week: { percentUsed: 94, resetsAt } })
  const keeps = (resetsAt: string, reset: string) =>
    [360, 420, 480, 600].map(w => planTile(0, 0, (w - 6) / 2, 'Claude', weekly(resetsAt), '#000', at, at, options).includes(reset))
  expect(keeps('2026-11-12T02:00:00Z', '↻ Thu 02:00')).toEqual([false, true, true, true])
  expect(keeps('2026-11-20T02:00:00Z', '↻ 20 Nov 02:00')).toEqual([false, true, true, true])
  expect(planTile(0, 0, 177, 'Claude', weekly('2026-11-12T02:00:00Z'), '#000', at, at, options)).toContain('>7d  94%<tspan class="s" font-weight="400"> · 0m ago</tspan>')
})

test('each plan window displays its percentage and reset time on one line', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed('usage', READINGS)
  const { source } = await headerOf($, 120)
  expect(source).toContain('5h  41%  ↻ ')
  expect(source).toContain('7d  94%  ↻ ')
  expect(source.split('↻')).toHaveLength(5)
})

test('plan meters use the row bar geometry and family colours', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed('usage', READINGS)
  const { source } = await headerOf($)
  expect(source).toContain('width="88.15" height="4" rx="2" fill="#D97757"')
  expect(source).toContain('width="4.3" height="4" rx="2" fill="#E0A526"')
})

test('a plan meter turns red at ninety percent', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed('usage', { statuses: {}, claude: { fiveHour: { percentUsed: 89 }, week: { percentUsed: 90 } } })
  const { source } = await headerOf($)
  expect(source).toContain('width="404.06" height="4" rx="2" fill="#D97757"')
  expect(source).toContain('width="408.6" height="4" rx="2" fill="#D0453F"')
})

test('below 360 pixels plan tiles stack at full width', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed('usage', READINGS)
  const header = await headerOf($, 45)
  expect(header.width).toBe(352)
  expect(planBoxes(header.source)).toEqual([{ x: 0, y: 62, width: 352 }, { x: 0, y: 150, width: 352 }])
  expect(header.height).toBe(236)
})

test('at 360 pixels plan tiles share one row', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed('usage', READINGS)
  expect(planBoxes((await headerOf($, 46)).source)).toEqual([{ x: 0, y: 62, width: 177 }, { x: 183, y: 62, width: 177 }])
})

test('without Codex the Claude plan tile spans the whole row', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed('usage', { statuses: {}, claude: READINGS.claude })
  state.seed(FLOW, flowOf())
  const header = await headerOf($)
  expect(planBoxes(header.source)).toEqual([{ x: 0, y: 90, width: 472 }])
  expect(header.source).toContain('Claude · plan · pace</text>')
  expect(header.source).not.toContain('Codex · plan')
  expect(header.height).toBe(176)
})

test('an unread family gets no tile and the read one spans the row', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed('usage', { statuses: {}, codex: READINGS.codex })
  const header = await headerOf($, 45)
  expect(planBoxes(header.source)).toEqual([{ x: 0, y: 62, width: 352 }])
  expect(header.source).not.toContain('Claude · plan')
  expect(header.height).toBe(148)
})

test('no plan readings leave the header at its original height', async ($, on) => {
  engine(on, { infos: [] })
  await start($)
  const header = await headerOf($)
  expect(planBoxes(header.source)).toEqual([])
  expect(header.height).toBe(60)
})

test('an empty plan object supplies no second row', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed('usage', { statuses: {}, claude: {}, codex: {} })
  expect(planBoxes((await headerOf($)).source)).toEqual([])
})

test('expanded plan usage has no plain text line outside the SVG', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed('usage', READINGS)
  expect((await headerOf($)).texts).not.toContain('41%')
})

test('compact usage preserves both windows in one short line', () => {
  expect(planUsageText({ claude: { fiveHour: { percentUsed: 65 }, week: { percentUsed: 96 } },
    codex: { fiveHour: { percentUsed: 57 }, week: { percentUsed: 18 } } })).toBe('Claude 65/96%  Codex 57/18%')
})

test('compact plan usage is grey text inside its SVG', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed('usage', READINGS)
  state.seed('panel', { isCompact: true, isDoneCollapsed: false, autoOpenedFor: '' })
  const header = await headerOf($)
  expect(header.source).toContain('<text class="s" x="0" y="80"')
  expect(header.source).toContain('>Claude 41/94%  Codex 2/9%</text>')
  expect(header.height).toBe(84)
  expect(header.texts).not.toContain('41%')
})

test('the compact row of a wide panel full of workers stays within what the host draws', { options: { theme: 'halloween' } }, async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed('agents', Array.from({ length: 40 }, (_, i) => run(`w${i}`, { type: 'savvy-flow:savvy-codex-luna', status: 'done', endedAt: 1 })))
  state.seed('panel', { isCompact: true, isDoneCollapsed: false, autoOpenedFor: '' })
  const { source } = await headerOf($, 200)
  expect(source).toContain('>+20</text>')
  expect(source.length).toBeLessThan(131_072)
})

test('compact usage leaves out an unread family', () => {
  expect(planUsageText({ codex: READINGS.codex })).toBe('Codex 2/9%')
  expect(planUsageText({ claude: READINGS.claude })).not.toContain('Codex')
})

test('the narrowest panel preserves plan percentages on single text lines', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed('usage', READINGS)
  const { source } = await headerOf($, 24)
  const values = [...source.matchAll(/<text class="t"[^>]*>([^<]*%)\s*(?:↻[^<]*)?<\/text>/g)].map(m => m[1].trim())
  expect(values).toEqual(['5h  41%', '7d  94%', '5h  2%', '7d  9%'])
})

test('cost tiles leave both families unknown before any usage arrives', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed(AGENTS, [run('fresh', { type: 'savvy-flow:savvy-codex-sol' })])
  const { source } = await headerOf($)
  const cost = source.slice(source.indexOf('Cost ≈'), source.indexOf('Tokens</text>'))
  expect(cost).toContain('>Claude —</text>')
  expect(cost).toContain('>Codex —</text>')
})

test('token tiles leave an unread Codex family unknown', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed(AGENTS, [run('worker', { tokens: 200 }), run('relay', { type: 'savvy-flow:savvy-codex-sol' })])
  const { source } = await headerOf($)
  const tokens = source.slice(source.indexOf('Tokens</text>'), source.indexOf('Time</text>'))
  expect(tokens).toContain('>Claude 200</text>')
  expect(tokens).toContain('>Codex —</text>')
})

test('without Codex the cost and token tiles carry only Claude', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed(AGENTS, [run('worker', { tokens: 200 })])
  const { source } = await headerOf($)
  const tiles = source.slice(source.indexOf('Cost ≈'), source.indexOf('Time</text>'))
  expect(tiles).toContain('>Claude 200</text>')
  expect(tiles).not.toContain('Codex')
})

test('a Codex plan reading alone keeps the Codex lines', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed('usage', { statuses: {}, codex: READINGS.codex })
  state.seed(AGENTS, [run('worker', { tokens: 200 })])
  const { source } = await headerOf($)
  expect(source.slice(source.indexOf('Cost ≈'), source.indexOf('Time</text>'))).toContain('>Codex —</text>')
})

test('without Codex the family totals name only Claude', () => {
  const t = totals([run('worker', { tokens: 200 })], 0)
  expect(t.showsCodex).toBe(false)
})

test('an observed zero usage stays a known zero in totals', () => {
  expect(totals([run('worker', { steps: 1 })], 0).claude).toEqual({ cost: 0, tokens: 0 })
})

const statsOf = (source: string): string => /<text class="s"[^>]*y="49"[^>]*>([^<]*)<\/text>/.exec(source)?.[1] ?? ''

test('a Codex row places its model directly after its tier tag', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed(AGENTS, [relay({ codexModel: 'gpt-6.1-sol', codexEffort: 'high' })])
  const { rows, terminal } = await panelOf($)
  expect(rows[0]).toContain('>codex-sol</tspan><tspan class="s">  Sol 6.1 · high</tspan>')
  expect(terminal).toContain('codex-sol · Sol 6.1 · high')
})

test('a row with no accounting reading shows only its elapsed time', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed(AGENTS, [relay({ startedAt: 0, endedAt: 30_000 })])
  expect(statsOf((await panelOf($)).rows[0]!)).toBe('0:30')
})

test('row stats show known context, tokens, cost and time', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed(AGENTS, [run('worker', { steps: 1, contextTokens: 100_000, costUsd: 0.42, status: 'done', endedAt: 30_000 })])
  expect(statsOf((await panelOf($)).rows[0]!)).toBe('ctx 10% · 100k ≈$0.42 0:30')
})

test('a Codex row with known tokens and unknown pricing omits cost', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed(AGENTS, [relay()])
  state.seed('usage', { statuses: { 'run-one': { ...READINGS.statuses['run-one']!, model: 'custom-model' } } })
  expect(statsOf((await panelOf($)).rows[0]!)).toBe('1.1M 0:00')
})

test('Claude plan usage comes from the engine session usage API', async ($, on) => {
  engine(on, { infos: [] })
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 1_000_000 }, rateLimits: CLAUDE_LIMITS } }))
  await start($)
  expect((await panelOf($)).header).toContain('5h  41%')
})
test('Claude usage polls after a minute and retains the last reading on failure', async ($, on) => {
  const { clock, state } = engine(on, { infos: [] }, 0)
  let reads = 0
  on('session.usage', () => {
    reads++
    if (reads === 4) throw new Error('unavailable')
    return { value: { startedAt: 0, context: { window: 1_000_000 }, rateLimits: reads === 1 ? CLAUDE_LIMITS : [{ ...CLAUDE_LIMITS[0]!, percentUsed: 55 }] } }
  })
  await start($)
  await clock.advance(59_000)
  expect(reads).toBe(1)
  await clock.advance(1_000)
  expect(reads).toBe(2)
  expect(state.usage().claude?.fiveHour?.percentUsed).toBe(55)
  await clock.advance(60_000)
  expect(reads).toBe(3)
  expect(state.usage().claudeReadAt).toBe(120_000)
  await clock.advance(60_000)
  expect(reads).toBe(4)
  expect(state.usage().claude?.fiveHour?.percentUsed).toBe(55)
  expect(state.usage().claudeReadAt).toBe(120_000)
  expect((await panelOf($)).header).toContain(' · 1m ago')
})

test('Claude session.measure refreshes the plan windows', async ($, on) => {
  engine(on, { infos: [] })
  on('session.measure', ($, e) => ({ changed: e.changed }))
  await start($)
  await $.session.measure({ context: { window: 1_000_000 }, rateLimits: CLAUDE_LIMITS, changed: ['rateLimits'] })
  expect((await panelOf($)).header).toContain('5h  41%')
})
test('the rendered totals show each familys own cost', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  state.seed(AGENTS, [relay({ tokens: 500, costUsd: 0.42 })])
  state.seed('usage', READINGS)
  expect((await panelOf($)).terminal).toContain('Claude $0.42 · Codex $1.48')
})

const resume = ($: Engine, title = 'old title', name?: string) => $.agent.spawn({ tool_use_id: 'resume-tool',
  prompt: 'Do the next task.', description: title, subagentType: 'savvy-flow:savvy-careful',
  provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false,
  resume: { agentId: 'worker' }, ...(name ? { name } : {}) })

// Contract fixture, not a live capture: 2.1.295's tool adapter flattens arguments;
// SendMessage's direct-agent resume reuses the loop instead of calling agent.spawn.
const REUSED_RELAY_SEND = { tool: 'SendMessage', tool_use_id: 'send-plan-design', to: 'worker',
  summary: "Fit plan usage into the panel's own design", message: 'Implement the requested panel design.' } satisfies Parameters<Engine['tool']['call']>[0]
const REUSED_RELAY_STEP = { turnId: 'resumed-relay-turn', index: 0, model: 'claude-opus-5-5', messageCount: 2, agentId: 'worker' } satisfies Parameters<Engine['turn']['step']>[0]

// 2.1.295 contract fixtures, not a live capture: the turn emitter has no
// background flag. Its roster maps an agent's own background work to `waiting`.
const WAITING_WORKER_STOP = { agentId: 'worker', turnId: 'waiting-turn', answer: 'Waiting for background work.',
  durationMs: 1000, isAborted: false, reason: 'answer' } satisfies Parameters<Engine['turn']['complete']>[0]
const WAITING_WORKER_INFO = { id: 'worker', description: 'Run background checks', type: 'savvy-codex-sol', status: 'waiting' } satisfies AgentInfo

test('a legacy Codex relay without a status file stays running when its roster says waiting', async ($, on) => {
  const { state } = engine(on, { infos: [WAITING_WORKER_INFO] })
  state.seed(AGENTS, [run('worker', { type: 'savvy-codex-sol' })])
  on('turn.complete', () => ({ text: '' }))
  await start($)
  await $.turn.complete(WAITING_WORKER_STOP)
  expect(byId(state.agents(), 'worker')?.status).toBe('running')
})

test('a project worker waiting on background work stays running too', async ($, on) => {
  const { state } = engine(on, { infos: [{ ...WAITING_WORKER_INFO, type: 'code-reviewer' }] })
  state.seed(AGENTS, [run('worker', { type: 'code-reviewer' })])
  on('turn.complete', () => ({ text: '' }))
  await start($)
  await $.turn.complete(WAITING_WORKER_STOP)
  expect(byId(state.agents(), 'worker')?.status).toBe('running')
})

test('a waiting worker with all reported steps stays below a full bar', async ($, on) => {
  const { state } = engine(on, { infos: [WAITING_WORKER_INFO] })
  state.seed(AGENTS, [run('worker', { stepDone: 4, stepTotal: 4 })])
  on('turn.complete', () => ({ text: '' }))
  await start($)
  await $.turn.complete(WAITING_WORKER_STOP)
  expect(progressOf(byId(state.agents(), 'worker')!)).toBe(0.99)
})

test('a waiting worker with no reported steps does not get a full fallback bar', async ($, on) => {
  const { state } = engine(on, { infos: [WAITING_WORKER_INFO] })
  state.seed(AGENTS, [run('worker')])
  on('turn.complete', () => ({ text: '' }))
  await start($)
  await $.turn.complete(WAITING_WORKER_STOP)
  expect(progressOf(byId(state.agents(), 'worker')!)).toBe(0)
})

test('a waiting worker has no finished checkmark in the panel', async ($, on) => {
  const { state } = engine(on, { infos: [WAITING_WORKER_INFO] })
  state.seed(AGENTS, [run('worker')])
  on('turn.complete', () => ({ text: '' }))
  await start($)
  await $.turn.complete(WAITING_WORKER_STOP)
  expect((await panelOf($)).terminal).not.toContain('✓')
})

test('periodic reconciliation keeps a waiting worker live', async ($, on) => {
  const { state, clock } = engine(on, { infos: [WAITING_WORKER_INFO] }, 0)
  state.seed(AGENTS, [run('worker')])
  on('turn.complete', () => ({ text: '' }))
  await start($)
  await $.turn.complete(WAITING_WORKER_STOP)
  await clock.advance(10_000)
  expect(byId(state.agents(), 'worker')?.status).toBe('running')
})

test('a waiting worker keeps its elapsed clock open', async ($, on) => {
  const { state } = engine(on, { infos: [WAITING_WORKER_INFO] })
  state.seed(AGENTS, [run('worker')])
  on('turn.complete', () => ({ text: '' }))
  await start($)
  await $.turn.complete(WAITING_WORKER_STOP)
  expect(byId(state.agents(), 'worker')?.endedAt).toBeUndefined()
})

for (const status of ['completed', 'idle', 'failed', 'killed'] as const) {
  test(`a waiting worker settles when its roster changes to ${status}`, async ($, on) => {
    const listed = { infos: [WAITING_WORKER_INFO] as AgentInfo[] }
    const { state, clock } = engine(on, listed, 0)
    state.seed(AGENTS, [run('worker')])
    on('turn.complete', () => ({ text: '' }))
    await start($)
    await $.turn.complete(WAITING_WORKER_STOP)
    listed.infos = [{ ...WAITING_WORKER_INFO, status }]
    await clock.advance(5000)
    expect(byId(state.agents(), 'worker')?.status).toBe(status === 'completed' || status === 'idle' ? 'done' : 'failed')
  })
}

test('a final roster completion releases a waiting workers full bar', async ($, on) => {
  const listed = { infos: [WAITING_WORKER_INFO] as AgentInfo[] }
  const { state, clock } = engine(on, listed, 0)
  state.seed(AGENTS, [run('worker', { stepDone: 4, stepTotal: 4 })])
  on('turn.complete', () => ({ text: '' }))
  await start($)
  await $.turn.complete(WAITING_WORKER_STOP)
  listed.infos = [{ ...WAITING_WORKER_INFO, status: 'completed' }]
  await clock.advance(5000)
  expect(progressOf(byId(state.agents(), 'worker')!)).toBe(1)
})

test('an answer cannot briefly finish a worker before the roster publishes its wait', async ($, on) => {
  const listed = { infos: [{ ...WAITING_WORKER_INFO, status: 'running' }] as AgentInfo[] }
  const { state, clock } = engine(on, listed, 0)
  state.seed(AGENTS, [run('worker', { stepDone: 4, stepTotal: 4 })])
  on('turn.complete', () => ({ text: '' }))
  await start($)
  await $.turn.complete(WAITING_WORKER_STOP)
  expect(byId(state.agents(), 'worker')).toMatchObject({ status: 'running', pendingCompletion: true })
  listed.infos = [WAITING_WORKER_INFO]
  await clock.advance(5000)
  expect(byId(state.agents(), 'worker')).toMatchObject({ status: 'running', isWaiting: true })
})

test('a just-ended worker whose roster is still running has a capped bar', async ($, on) => {
  const { state } = engine(on, { infos: [{ ...WAITING_WORKER_INFO, status: 'running' }] })
  state.seed(AGENTS, [run('worker', { stepDone: 4, stepTotal: 4 })])
  on('turn.complete', () => ({ text: '' }))
  await start($)
  await $.turn.complete(WAITING_WORKER_STOP)
  expect(progressOf(byId(state.agents(), 'worker')!)).toBe(0.99)
})

test('a normal finish settles after the roster completes its asynchronous cleanup', async ($, on) => {
  const listed = { infos: [{ ...WAITING_WORKER_INFO, status: 'running' }] as AgentInfo[] }
  const { state, clock } = engine(on, listed, 0)
  state.seed(AGENTS, [run('worker')])
  on('turn.complete', () => ({ text: '' }))
  await start($)
  await $.turn.complete(WAITING_WORKER_STOP)
  listed.infos = [{ ...WAITING_WORKER_INFO, status: 'completed' }]
  await clock.advance(5000)
  expect(byId(state.agents(), 'worker')?.status).toBe('done')
})

test('reload repairs a previously finished row that the roster now reports as waiting', async ($, on) => {
  const { state } = engine(on, { infos: [WAITING_WORKER_INFO] })
  state.seed(AGENTS, [run('worker', { status: 'done', endedAt: 1000 })])
  await start($)
  expect(byId(state.agents(), 'worker')).toMatchObject({ status: 'running', isWaiting: true })
})

test('another workers wait does not keep a genuinely completed worker running', async ($, on) => {
  const { state } = engine(on, { infos: [{ ...WAITING_WORKER_INFO, status: 'completed' }, { ...WAITING_WORKER_INFO, id: 'other-worker' }] })
  state.seed(AGENTS, [run('worker')])
  on('turn.complete', () => ({ text: '' }))
  await start($)
  await $.turn.complete(WAITING_WORKER_STOP)
  expect(byId(state.agents(), 'worker')?.status).toBe('done')
})

// The worker's report delivered through the host's hand-back tool ends its run, while
// a command it left in the background keeps the roster saying `waiting`.
const HANDBACK = { tool: 'SubagentHandback', agentId: 'worker', message: 'Report.' } as unknown as Parameters<Engine['tool']['call']>[0]
const handingBack = (on: On) =>
  on('tool.call', (_, e, next) => ((e.tool as string) === 'SubagentHandback' ? { result: 'delivered' } : next(e)))

test('a report blocked by another hook is not marked delivered', async ($, on) => {
  const { state } = engine(on, { infos: [info('worker', 'running')] })
  state.seed(AGENTS, [run('worker')])
  on('tool.call', (_, e, next) => ((e.tool as string) === 'SubagentHandback'
    ? { result: { success: false, message: 'Report blocked' } } : next(e)))
  await start($)
  expect(await $.tool.call(HANDBACK)).toMatchObject({ result: { success: false } })
  expect(byId(state.agents(), 'worker')?.isHandedBack).toBeUndefined()
})

test('a worker that handed back its report is done though the roster holds its background work', async ($, on) => {
  const { state, clock } = engine(on, { infos: [{ ...WAITING_WORKER_INFO, type: 'savvy-flow:savvy-medium' }] }, 0)
  state.seed(AGENTS, [run('worker', { type: 'savvy-flow:savvy-medium', stepDone: 6, stepTotal: 6 })])
  state.seed(FLOW, flowOf({ running: 1 }))
  on('turn.complete', () => ({ text: '' }))
  handingBack(on)
  await start($)
  await $.tool.call(HANDBACK)
  await $.turn.complete(WAITING_WORKER_STOP)
  await clock.advance(10_000)
  expect(byId(state.agents(), 'worker')).toMatchObject({ status: 'done', isHandedBack: true, leftBackground: true })
  expect(progressOf(byId(state.agents(), 'worker')!)).toBe(1)
  expect(state.flow()?.running).toBe(0)
  expect(await bar($)).toBe('Fix bug: Tasks 0/2, 0%')
  expect((await panelOf($)).terminal).toContain('background work left running')
})

test('a reload leaves a handed-back worker finished while the roster still says waiting', async ($, on) => {
  const { state } = engine(on, { infos: [WAITING_WORKER_INFO] })
  state.seed(AGENTS, [run('worker', { status: 'done', endedAt: 1000, isHandedBack: true })])
  await start($)
  expect(byId(state.agents(), 'worker')).toMatchObject({ status: 'done', endedAt: 1000, leftBackground: true })
})

test('a handed-back worker the host wakes again runs again, as a run that has not reported', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  answering(on)
  await start($)
  await spawn($, 'w1')
  state.seed(AGENTS, state.agents().map(a => ({ ...a, status: 'done' as const, isHandedBack: true, leftBackground: true })))
  await stepOf($, 'w1', 0)
  expect(byId(state.agents(), 'w1')).toMatchObject({ status: 'running' })
  expect(byId(state.agents(), 'w1')?.isHandedBack).toBeUndefined()
  expect(byId(state.agents(), 'w1')?.leftBackground).toBeUndefined()
})

test('the tool call a worker has been in for a while shows on its row with its time', async ($, on) => {
  const { state, clock } = engine(on, { infos: [{ ...WAITING_WORKER_INFO, status: 'running' }] }, 0)
  state.seed(AGENTS, [run('worker', { stepDone: 1, stepTotal: 4, stepNote: 'reading the config' })])
  let release = (): void => undefined
  on('tool.call', { tool: 'Bash' }, () => new Promise(resolve => {
    release = () => resolve({ result: { stdout: '', stderr: '', interrupted: false } })
  }))
  await start($)
  const call = $.tool.call({ tool: 'Bash', agentId: 'worker', command: 'npm test', description: 'Run the full test suite' })
  await clock.advance(5000)
  expect((await panelOf($)).terminal).toContain('1/4 · reading the config')
  await clock.advance(40_000)
  expect((await panelOf($)).terminal).toContain('1/4 · Bash: Run the full test suite · 0:45')
  release()
  await call
  expect(byId(state.agents(), 'worker')?.activity).toBeUndefined()
  // The panel redraws on its once-a-second tick.
  await clock.advance(1000)
  expect((await panelOf($)).terminal).toContain('1/4 · reading the config')
})

test('a worker parked on its background work says so on its row, with the time it has waited', async ($, on) => {
  const listed = { infos: [{ ...WAITING_WORKER_INFO, status: 'running' }] as AgentInfo[] }
  const { state, clock } = engine(on, listed, 0)
  state.seed(AGENTS, [run('worker', { stepDone: 2, stepTotal: 4, stepNote: 'running the suite' })])
  answering(on)
  on('turn.complete', () => ({ text: '' }))
  await start($)
  await $.turn.complete(WAITING_WORKER_STOP)
  listed.infos = [WAITING_WORKER_INFO]
  await clock.advance(5000)
  await clock.advance(60_000)
  expect((await panelOf($)).terminal).toContain('2/4 · waiting on background work · 1:00')
  // Woken by its work, it is at work again: the note comes back.
  await stepOf($, 'worker', 0)
  await clock.advance(1000)
  expect(byId(state.agents(), 'worker')?.waitingSince).toBeUndefined()
  expect((await panelOf($)).terminal).toContain('2/4 · running the suite')
})

test('a tool call names the action, a file by its own name on any system', () => {
  expect(activityOf({ tool: 'Bash', command: 'npm test -- --run', description: 'Run the unit tests' })).toBe('Bash: Run the unit tests')
  expect(activityOf({ tool: 'Bash', command: '  pnpm   build' })).toBe('Bash: pnpm')
  expect(activityOf({ tool: 'Read', file_path: 'C:\\repo\\src\\app.ts' })).toBe('Read: app.ts')
  expect(activityOf({ tool: 'Edit', file_path: '/repo/src/app.ts' })).toBe('Edit: app.ts')
  expect(activityOf({ tool: 'Grep', pattern: 'TODO' })).toBe('Grep: TODO')
  expect(activityOf({ tool: 'mcp__tracker__get_issue' })).toBe('get_issue')
})

test('an aborted worker is not kept alive by an old waiting roster entry', async ($, on) => {
  const { state } = engine(on, { infos: [WAITING_WORKER_INFO] })
  state.seed(AGENTS, [run('worker')])
  on('turn.complete', () => ({ text: '' }))
  await start($)
  await $.turn.complete({ ...WAITING_WORKER_STOP, reason: 'aborted', isAborted: true })
  expect(byId(state.agents(), 'worker')?.status).toBe('failed')
})

test('a waiting planned worker keeps an accepted flow below one hundred percent', async ($, on) => {
  const { state } = engine(on, { infos: [WAITING_WORKER_INFO] })
  state.seed(AGENTS, [run('worker')])
  state.seed(FLOW, flowOf({ done: 1, total: 1 }))
  on('turn.complete', () => ({ text: '' }))
  await start($)
  await $.turn.complete(WAITING_WORKER_STOP)
  expect(await bar($)).toContain('99%')
})

test('opt-in tracing records the actual turn stop fields', async ($, on) => {
  const { state } = engine(on, { infos: [WAITING_WORKER_INFO] }, 0, { SAVVY_PROGRESS_DEBUG_RESUME: '1' })
  state.seed(AGENTS, [run('worker')])
  const logs: string[] = []
  on('ui.log', (_, e) => { logs.push(e.text); return { value: undefined } })
  on('turn.complete', () => ({ text: '' }))
  await start($)
  await $.turn.complete(WAITING_WORKER_STOP)
  const stop = logs.find(l => l.includes('"event":"turn.complete"')) ?? ''
  expect(stop).toContain('"agentId":"worker"')
  expect(stop).toContain('"reason":"answer"')
})

test('opt-in stop tracing records the workers authoritative waiting status', async ($, on) => {
  const { state } = engine(on, { infos: [WAITING_WORKER_INFO] }, 0, { SAVVY_PROGRESS_DEBUG_RESUME: '1' })
  state.seed(AGENTS, [run('worker')])
  const logs: string[] = []
  on('ui.log', (_, e) => { logs.push(e.text); return { value: undefined } })
  on('turn.complete', () => ({ text: '' }))
  await start($)
  await $.turn.complete(WAITING_WORKER_STOP)
  expect(logs.find(l => l.includes('"event":"agent.list:stop"'))).toContain('"status":"waiting"')
})

const reusedStep = async ($: Engine, over: Partial<typeof REUSED_RELAY_STEP> = {}) => {
  const stream = $.turn.step({ ...REUSED_RELAY_STEP, ...over })
  for await (const chunk of stream) void chunk
  return stream.result
}

test('SendMessage reuse applies its title before the next model request without a spawn', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  state.seed(AGENTS, [run('worker', { type: 'savvy-codex-sol', status: 'done',
    description: "Show each worker's model version in the panel" })])
  on('turn.step', async function* (_, e) {
    expect(byId(state.agents(), e.agentId!)?.description).toBe(REUSED_RELAY_SEND.summary)
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn' as const }
  })
  on('tool.call', { tool: 'SendMessage' }, async (_, e) => {
    expect(e.agentId).toBeUndefined()
    expect(e.summary).toBe(REUSED_RELAY_SEND.summary)
    await reusedStep($)
    return { result: { success: true, resumedAgentId: 'worker' } }
  })
  await start($)
  await $.tool.call(REUSED_RELAY_SEND)
})

test('a directly reused relay redraws its panel title', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  state.seed(AGENTS, [run('worker', { status: 'done' })])
  answering(on)
  on('tool.call', { tool: 'SendMessage' }, () => ({ result: { success: true } }))
  await start($)
  await $.tool.call(REUSED_RELAY_SEND)
  await reusedStep($)
  expect((await panelOf($)).rows[0]).toContain(REUSED_RELAY_SEND.summary)
})

test('a directly reused agent starts round one for a new title', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  state.seed(AGENTS, [run('worker', { status: 'done', round: 3 })])
  answering(on)
  on('tool.call', { tool: 'SendMessage' }, () => ({ result: { success: true } }))
  await start($)
  await $.tool.call(REUSED_RELAY_SEND)
  await reusedStep($)
  expect(byId(state.agents(), 'worker')?.round).toBe(1)
})

test('a directly reused agent increments the round only once for the same title', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  state.seed(AGENTS, [run('worker', { description: REUSED_RELAY_SEND.summary, status: 'done' })])
  answering(on)
  on('tool.call', { tool: 'SendMessage' }, () => ({ result: { success: true } }))
  await start($)
  await $.tool.call(REUSED_RELAY_SEND)
  await reusedStep($)
  await reusedStep($, { index: 1 })
  expect(byId(state.agents(), 'worker')?.round).toBe(2)
})

test('a queued title does not rename another step of the current turn', async ($, on) => {
  const { state } = engine(on, { infos: [info('worker', 'running')] })
  state.seed(AGENTS, [run('worker', { description: 'current task', turnId: REUSED_RELAY_STEP.turnId })])
  answering(on)
  on('tool.call', { tool: 'SendMessage' }, () => ({ result: { success: true } }))
  await start($)
  await $.tool.call(REUSED_RELAY_SEND)
  await reusedStep($, { index: 1 })
  expect(byId(state.agents(), 'worker')?.description).toBe('current task')
})

test('a queued title takes effect on the next turn of a running loop', async ($, on) => {
  const { state } = engine(on, { infos: [info('worker', 'running')] })
  state.seed(AGENTS, [run('worker', { description: 'current task', turnId: 'previous-turn' })])
  answering(on)
  on('tool.call', { tool: 'SendMessage' }, () => ({ result: { success: true } }))
  await start($)
  await $.tool.call(REUSED_RELAY_SEND)
  await reusedStep($)
  expect(byId(state.agents(), 'worker')?.description).toBe(REUSED_RELAY_SEND.summary)
})

test('a failed SendMessage result cannot leave a queued title for a later turn', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  state.seed(AGENTS, [run('worker', { description: 'old title', status: 'done' })])
  answering(on)
  on('tool.call', { tool: 'SendMessage' }, () => ({ result: { success: false, message: 'not delivered' } }))
  await start($)
  await $.tool.call(REUSED_RELAY_SEND)
  await reusedStep($)
  expect(byId(state.agents(), 'worker')?.description).toBe('old title')
})

test('direct reuse clears the previous tasks progress', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  state.seed(AGENTS, [run('worker', { status: 'done', stepDone: 4, stepTotal: 4, stepNote: 'old action', stepSkipped: 1 })])
  answering(on)
  on('tool.call', { tool: 'SendMessage' }, () => ({ result: { success: true } }))
  await start($)
  await $.tool.call(REUSED_RELAY_SEND)
  await reusedStep($)
  expect(byId(state.agents(), 'worker')?.stepTotal).toBeUndefined()
  expect(byId(state.agents(), 'worker')?.stepNote).toBeUndefined()
})

test('resume tracing is silent by default', async ($, on) => {
  engine(on, { infos: [] })
  const logs: string[] = []
  on('ui.log', (_, e) => { logs.push(e.text); return { value: undefined } })
  on('tool.call', { tool: 'SendMessage' }, () => ({ result: { success: true } }))
  await start($)
  await $.tool.call(REUSED_RELAY_SEND)
  expect(logs).toEqual([])
})

test('opt-in resume tracing records main-session SendMessage routing fields', async ($, on) => {
  engine(on, { infos: [] }, 0, { SAVVY_PROGRESS_DEBUG_RESUME: '1' })
  const logs: string[] = []
  on('ui.log', (_, e) => { expect(e.to).toBe('debug'); logs.push(e.text); return { value: undefined } })
  on('tool.call', { tool: 'SendMessage' }, () => ({ result: { success: true } }))
  await start($)
  await $.tool.call(REUSED_RELAY_SEND)
  const call = logs.find(l => l.includes('"event":"tool.call:SendMessage"')) ?? ''
  expect(call).toContain('"to":"worker"')
  expect(call).toContain('"summary":"Fit plan usage into the panel\'s own design"')
})

test('opt-in resume tracing records a reused agents model event', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0, { SAVVY_PROGRESS_DEBUG_RESUME: '1' })
  state.seed(AGENTS, [run('worker', { status: 'done', nextTitle: REUSED_RELAY_SEND.summary })])
  answering(on)
  const logs: string[] = []
  on('ui.log', (_, e) => { logs.push(e.text); return { value: undefined } })
  await start($)
  await reusedStep($)
  const step = logs.find(l => l.includes('"event":"turn.step"')) ?? ''
  expect(step).toContain('"agentId":"worker"')
  expect(step).toContain('"turnId":"resumed-relay-turn"')
})

test('opt-in resume tracing records an explicit spawn resume', async ($, on) => {
  engine(on, { infos: [] }, 0, { SAVVY_PROGRESS_DEBUG_RESUME: '1' })
  const logs: string[] = []
  on('ui.log', (_, e) => { logs.push(e.text); return { value: undefined } })
  await start($)
  await resume($)
  expect(logs.find(l => l.includes('"event":"agent.spawn"'))).toContain('"resume":{"agentId":"worker"}')
})

test('resume tracing records message shape without the message body', async ($, on) => {
  engine(on, { infos: [] }, 0, { SAVVY_PROGRESS_DEBUG_RESUME: '1' })
  const logs: string[] = []
  on('ui.log', (_, e) => { logs.push(e.text); return { value: undefined } })
  on('tool.call', { tool: 'SendMessage' }, () => ({ result: { success: true } }))
  await start($)
  await $.tool.call({ ...REUSED_RELAY_SEND, message: 'private task body' })
  expect(logs.join('\n')).not.toContain('private task body')
  expect(logs.join('\n')).toContain('"message":{"type":"string","length":17}')
})

test('a reload keeps a first run at round one', async ($, on) => {
  const { state } = engine(on, { infos: [info('worker', 'running')] })
  state.seed(AGENTS, [run('worker', { description: 'old title' })])
  await start($)
  await start($)
  expect(byId(state.agents(), 'worker')?.round).toBe(1)
})

test('reload reconciliation deduplicates rows by agent id', async ($, on) => {
  const { state } = engine(on, { infos: [info('worker', 'running')] })
  state.seed(AGENTS, [run('tool-id', { agentId: 'worker' }), run('worker')])
  await start($)
  expect(state.agents().map(a => [a.agentId, a.round])).toEqual([['worker', 1]])
})

test('a new agent on the same title starts at round one', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  state.seed(AGENTS, [run('worker', { description: 'same title', status: 'done', round: 3 })])
  await start($)
  await spawn($, 'same title')
  expect(byId(state.agents(), 'same title')?.round).toBe(1)
})

test('a repeated initial spawn after reload stays at round one', async ($, on) => {
  const { state } = engine(on, { infos: [info('worker', 'running')] })
  state.seed(AGENTS, [run('tool-id', { agentId: 'worker', description: 'worker' })])
  await start($)
  await spawn($, 'worker')
  expect(state.agents().map(a => [a.agentId, a.round])).toEqual([['worker', 1]])
})

test('a resumed worker takes the new SendMessage summary as its task title', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  on('tool.call', { tool: 'SendMessage' }, async () => {
    await resume($)
    return { result: 'sent' }
  })
  state.seed(AGENTS, [run('worker', { description: 'old title', status: 'done', round: 2 })])
  await start($)
  await $.tool.call({ tool: 'SendMessage', to: 'worker', summary: 'Fix collision lookup', message: 'Implement the next task.' })
  expect(byId(state.agents(), 'worker')?.description).toBe('Fix collision lookup')
})
test('a different resumed task starts at round one', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  on('tool.call', { tool: 'SendMessage' }, async () => { await resume($); return { result: 'sent' } })
  state.seed(AGENTS, [run('worker', { description: 'old title', status: 'done', round: 3, stepDone: 4, stepTotal: 4 })])
  await start($)
  await $.tool.call({ tool: 'SendMessage', to: 'worker', summary: 'Run EditMode tests', message: 'Run the tests.' })
  expect(byId(state.agents(), 'worker')).toMatchObject({ description: 'Run EditMode tests', round: 1 })
  expect(byId(state.agents(), 'worker')?.stepTotal).toBeUndefined()
})
test('returning to the same task starts round two', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  state.seed(AGENTS, [run('worker', { description: 'old title', status: 'done' })])
  await start($)
  await resume($)
  expect(byId(state.agents(), 'worker')?.round).toBe(2)
})
test('a queued SendMessage summary survives until the later resume', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  on('tool.call', { tool: 'SendMessage' }, () => ({ result: 'queued' }))
  state.seed(AGENTS, [run('worker', { name: 'scout', description: 'old title', status: 'done' })])
  await start($)
  await $.tool.call({ tool: 'SendMessage', to: 'scout', summary: 'Inspect CreatureProbe.cs', message: 'Inspect the next task.' })
  expect(byId(state.agents(), 'worker')?.description).toBe('old title')
  await resume($)
  expect(byId(state.agents(), 'worker')?.description).toBe('Inspect CreatureProbe.cs')
})
test('a denied SendMessage does not relabel a future resume', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  on('tool.call', { tool: 'SendMessage' }, () => ({ deny: 'not delivered' }))
  state.seed(AGENTS, [run('worker', { description: 'old title', status: 'done' })])
  await start($)
  await $.tool.call({ tool: 'SendMessage', to: 'worker', summary: 'Undelivered task', message: 'Next task.' })
  await resume($)
  expect(byId(state.agents(), 'worker')?.description).toBe('old title')
})

test('a running snapshot older than fifteen seconds releases a completed relay', () => {
  const usage = { ...READINGS, statuses: { 'run-one': { ...READINGS.statuses['run-one']!, state: 'running' as const, updatedAt: 1000 } } }
  const row = codexRun(relay({ status: 'running', relayStatus: 'done', relayEndedAt: 1000 }), usage, 16_001)
  expect(row.status).toBe('done')
  expect(row.codexState).toBeUndefined()
})
test('a stale running snapshot falls back to the relay failure state', () => {
  const usage = { ...READINGS, statuses: { 'run-one': { ...READINGS.statuses['run-one']!, state: 'running' as const, updatedAt: 1000 } } }
  expect(codexRun(relay({ status: 'running', relayStatus: 'failed' }), usage, 16_001).status).toBe('failed')
})
test('a stale Codex snapshot leaves an active relay running on its own', () => {
  const usage = { ...READINGS, statuses: { 'run-one': { ...READINGS.statuses['run-one']!, state: 'running' as const, updatedAt: 1000 } } }
  const row = codexRun(relay({ status: 'running', relayStatus: 'running' }), usage, 16_001)
  expect(row.status).toBe('running')
  expect(row.codexState).toBeUndefined()
})
test('a snapshot exactly fifteen seconds old is still fresh', () => {
  const usage = { ...READINGS, statuses: { 'run-one': { ...READINGS.statuses['run-one']!, state: 'running' as const, updatedAt: 1000 } } }
  expect(codexRun(relay(), usage, 16_000).codexState).toBe('running')
})
test('a renewed heartbeat revives a Codex row after the prior snapshot went stale', () => {
  const usage = { ...READINGS, statuses: { 'run-one': { ...READINGS.statuses['run-one']!, state: 'running' as const, updatedAt: 1000 } } }
  const stale = codexRun(relay({ relayStatus: 'done' }), usage, 16_001)
  usage.statuses['run-one']!.updatedAt = 20_000
  expect(codexRun(stale, usage, 21_000).status).toBe('running')
})
test('stale heartbeats stop holding an accepted flow below one hundred percent', async ($, on) => {
  const { clock, state } = engine(on, { infos: [] }, 0, { HOME: '/home/worker' })
  statusFiles(on, { ...STATUS_ONE, state: 'running' })
  state.seed(AGENTS, [relay()])
  state.seed(FLOW, flowOf({ total: 1, done: 1 }))
  await start($)
  await clock.advance(18_000)
  expect(byId(state.agents(), 'relay')?.status).toBe('done')
  expect(await bar($)).toContain('100%')
})

// Budget fixtures never consult the real session, Codex directory, clock or locale.
const BUDGET_AT = Date.parse('2026-11-12T12:00:00Z')
const MINUTE = 60_000
const BUDGET_FORMAT = { locale: 'en-GB', timeZone: 'UTC' }
const budgetWindow = (percentUsed = 60, key: keyof PlanUsage = 'fiveHour', elapsedMinutes = key === 'fiveHour' ? 150 : 5040) =>
  ({ percentUsed, resetsAt: new Date(BUDGET_AT + ((key === 'fiveHour' ? 300 : 10080) - elapsedMinutes) * MINUTE).toISOString() })

type BudgetFixtures = {
  env?: Record<string, string>
  rateLimits?: () => SessionRateLimit[]
  status?: typeof STATUS_ONE
}

// What the user has typed so far, as the transcript the decide tool reads their words from.
let transcript: { role: 'user' | 'assistant'; text: string; toolUses: [] }[] = []
const say = (text: string): void => void transcript.push({ role: 'user', text, toolUses: [] })

const budgetEngine = (on: On, fixtures: BudgetFixtures = {}) => {
  const fixture = engine(on, { infos: [] }, BUDGET_AT, fixtures.env)
  transcript = []
  on('session.messages', () => ({ value: transcript }))
  on('session.usage', () => ({ value: { startedAt: BUDGET_AT, context: { window: 1_000_000 }, rateLimits: fixtures.rateLimits?.() ?? [] } }))
  // Select one filesystem mock; the harness rejects registering a replacement.
  if (fixtures.status) return { ...fixture, files: statusFiles(on, fixtures.status) }
  on('fs.list', () => ({ value: [] }))
  return { ...fixture, files: undefined }
}

const budgetCommand = ($: Engine, args = '') => $.command.run({ ...typed(args), command: 'savvy-budget' })
const readBudget = ($: Engine) => $.tool.call({ tool: 'mcp__savvy-progress__budget' })

test('average budget pace uses each rolling window start and can exceed one hundred', () => {
  expect(projectPlanWindow(budgetWindow(), 'fiveHour', BUDGET_AT)).toEqual({
    projectedAtReset: 120, exhaustsAt: new Date(BUDGET_AT + 100 * MINUTE).toISOString(), pace: 'average', fits: false,
  })
  expect(projectPlanWindow(budgetWindow(60, 'week'), 'week', BUDGET_AT)).toEqual({
    projectedAtReset: 120, exhaustsAt: new Date(BUDGET_AT + 3360 * MINUTE).toISOString(), pace: 'average', fits: false,
  })
})

test('a projection exactly at the limit fits and has no early exhaustion', () => {
  expect(projectPlanWindow(budgetWindow(50), 'fiveHour', BUDGET_AT)).toEqual({ projectedAtReset: 100, pace: 'average', fits: true })
})

test('zero usage, too early, invalid and already reset windows have no projection', () => {
  expect(projectPlanWindow(budgetWindow(0), 'fiveHour', BUDGET_AT)).toBeUndefined()
  expect(projectPlanWindow(budgetWindow(10, 'fiveHour', 4), 'fiveHour', BUDGET_AT)).toBeUndefined()
  expect(projectPlanWindow(budgetWindow(1, 'fiveHour', 5), 'fiveHour', BUDGET_AT)?.pace).toBe('average')
  expect(projectPlanWindow(budgetWindow(60, 'fiveHour', 300), 'fiveHour', BUDGET_AT)).toBeUndefined()
  expect(projectPlanWindow(budgetWindow(60, 'fiveHour', 301), 'fiveHour', BUDGET_AT)).toBeUndefined()
  expect(projectPlanWindow({ percentUsed: 10 }, 'fiveHour', BUDGET_AT)).toBeUndefined()
  expect(projectPlanWindow({ percentUsed: 10, resetsAt: 'invalid' }, 'fiveHour', BUDGET_AT)).toBeUndefined()
  expect(projectPlanWindow({ ...budgetWindow(), percentUsed: NaN }, 'fiveHour', BUDGET_AT)).toBeUndefined()
})

test('recent five-hour pace starts at fifteen minutes of coverage', () => {
  const plan = { fiveHour: budgetWindow(40) }
  const previous = recordPlanUsage({ statuses: {} }, 'claude', { fiveHour: budgetWindow(10) }, BUDGET_AT - 15 * MINUTE)
  const usage = recordPlanUsage(previous, 'claude', plan, BUDGET_AT)
  expect(projectPlanWindow(plan.fiveHour, 'fiveHour', BUDGET_AT, usage.history?.claude?.fiveHour)).toEqual({
    projectedAtReset: 340, exhaustsAt: new Date(BUDGET_AT + 30 * MINUTE).toISOString(), pace: 'recent', fits: false,
  })
  const short = recordPlanUsage({ statuses: {} }, 'claude', { fiveHour: budgetWindow(10) }, BUDGET_AT - 15 * MINUTE + 1)
  const notEnough = recordPlanUsage(short, 'claude', plan, BUDGET_AT)
  expect(projectPlanWindow(plan.fiveHour, 'fiveHour', BUDGET_AT, notEnough.history?.claude?.fiveHour)?.pace).toBe('average')
})

test('weekly recent pace needs most of a day and a plateau projects no further spending', () => {
  const plan = { week: budgetWindow(40, 'week') }
  const previous = recordPlanUsage({ statuses: {} }, 'codex', plan, BUDGET_AT - 1296 * MINUTE)
  const usage = recordPlanUsage(previous, 'codex', plan, BUDGET_AT)
  expect(projectPlanWindow(plan.week, 'week', BUDGET_AT, usage.history?.codex?.week)).toEqual({
    projectedAtReset: 40, pace: 'recent', fits: true,
  })
  const short = recordPlanUsage({ statuses: {} }, 'codex', plan, BUDGET_AT - 1296 * MINUTE + 1)
  expect(projectPlanWindow(plan.week, 'week', BUDGET_AT, recordPlanUsage(short, 'codex', plan, BUDGET_AT).history?.codex?.week)?.pace).toBe('average')
})

test('history is immutable, bounded by age and sampled once per minute (week: five) even for frequent Codex files', () => {
  const original: UsageReadings = { statuses: {} }
  let usage = original
  const plan = { fiveHour: budgetWindow(10), week: budgetWindow(10, 'week') }
  for (let seconds = 0; seconds <= 25 * 60 * 60; seconds += 3) {
    usage = recordPlanUsage(usage, 'codex', plan, BUDGET_AT - 25 * 60 * MINUTE + seconds * 1000)
  }
  expect(original).toEqual({ statuses: {} })
  expect(usage.history?.codex?.fiveHour?.samples.length).toBeLessThanOrEqual(31)
  expect(usage.history?.codex?.week?.samples.length).toBeLessThanOrEqual(289)
  expect(usage.history?.codex?.fiveHour?.samples[0]?.at).toBeGreaterThanOrEqual(BUDGET_AT - 30 * MINUTE)
  expect(usage.history?.codex?.week?.samples[0]?.at).toBeGreaterThanOrEqual(BUDGET_AT - 1440 * MINUTE)
})

test('each window clears its own history on a changed reset or decreasing percentage', () => {
  const plan = { fiveHour: budgetWindow(60), week: budgetWindow(60, 'week') }
  const initial = recordPlanUsage(recordPlanUsage({ statuses: {} }, 'codex', plan, BUDGET_AT - MINUTE), 'claude', plan, BUDGET_AT - MINUTE)
  const changed = recordPlanUsage(initial, 'claude', { ...plan, fiveHour: budgetWindow(61, 'fiveHour', 149) }, BUDGET_AT)
  expect(changed.history?.claude?.fiveHour?.samples).toEqual([{ at: BUDGET_AT, percentUsed: 61 }])
  expect(changed.history?.claude?.week?.samples).toHaveLength(2)
  expect(changed.history?.codex).toEqual(initial.history?.codex)
  const dropped = recordPlanUsage(initial, 'claude', { ...plan, week: budgetWindow(59, 'week') }, BUDGET_AT)
  expect(dropped.history?.claude?.week?.samples).toEqual([{ at: BUDGET_AT, percentUsed: 59 }])
  expect(dropped.history?.claude?.fiveHour?.samples).toHaveLength(2)
})

test('stale recent history falls back to the average and wrong-window history is ignored', () => {
  const plan = { fiveHour: budgetWindow(40) }
  const old = recordPlanUsage(recordPlanUsage({ statuses: {} }, 'claude', plan, BUDGET_AT - 60 * MINUTE), 'claude', plan, BUDGET_AT - 40 * MINUTE)
  expect(projectPlanWindow(plan.fiveHour, 'fiveHour', BUDGET_AT, old.history?.claude?.fiveHour)?.pace).toBe('average')
  const recent = recordPlanUsage(recordPlanUsage({ statuses: {} }, 'claude', plan, BUDGET_AT - 20 * MINUTE), 'claude', plan, BUDGET_AT)
  expect(projectPlanWindow(budgetWindow(40, 'fiveHour', 149), 'fiveHour', BUDGET_AT, recent.history?.claude?.fiveHour)?.pace).toBe('average')
})

test('the budget summary exposes per-window values and user policy verdicts', () => {
  const usage: UsageReadings = { statuses: {}, claude: { fiveHour: budgetWindow(), week: budgetWindow(20, 'week') },
    codex: { fiveHour: budgetWindow(), week: budgetWindow(20, 'week') }, policies: { claude: 'within', codex: 'full' } }
  expect(budgetSummary(usage, BUDGET_AT)).toEqual({
    claude: {
      fiveHour: { used: 60, resetsAt: budgetWindow().resetsAt, projectedAtReset: 120,
        exhaustsAt: new Date(BUDGET_AT + 100 * MINUTE).toISOString(), pace: 'average', policy: 'within', verdict: 'ask', readAt: null, stale: false, cap: null },
      week: { used: 20, resetsAt: budgetWindow(20, 'week').resetsAt, projectedAtReset: 40, exhaustsAt: null, pace: 'average', policy: 'within', verdict: 'ok', readAt: null, stale: false },
    },
    codex: {
      fiveHour: { used: 60, resetsAt: budgetWindow().resetsAt, projectedAtReset: 120,
        exhaustsAt: new Date(BUDGET_AT + 100 * MINUTE).toISOString(), pace: 'average', policy: 'full', verdict: 'over', readAt: null, stale: false, cap: null },
      week: { used: 20, resetsAt: budgetWindow(20, 'week').resetsAt, projectedAtReset: 40, exhaustsAt: null, pace: 'average', policy: 'full', verdict: 'ok', readAt: null, stale: false },
    },
  })
})

test('budget summary leaves absent windows out and unknown projections null', () => {
  expect(budgetSummary({ statuses: {} }, BUDGET_AT)).toEqual({ claude: {}, codex: {} })
  expect(budgetSummary({ statuses: {}, claude: { fiveHour: { percentUsed: 12 } }, codex: { week: budgetWindow(90, 'week', 10081) } }, BUDGET_AT)).toEqual({
    claude: { fiveHour: { used: 12, resetsAt: null, projectedAtReset: null, exhaustsAt: null, pace: null, policy: 'pace', verdict: 'ok', readAt: null, stale: false, cap: null } },
    // A passed reset is a new window: nothing used yet, its reset not known until the next reading.
    codex: { week: { used: 0, resetsAt: null, projectedAtReset: null, exhaustsAt: null, pace: null, policy: 'pace', verdict: 'ok', readAt: null, stale: false } },
  })
})

test('budget windows retain observed usage at the reset instant and clear it strictly after', () => {
  for (const family of ['claude', 'codex'] as const) {
    const plan = { fiveHour: budgetWindow(65, 'fiveHour', 300), week: budgetWindow(65, 'week', 10080) }
    const usage: UsageReadings = { statuses: {}, [family]: plan }
    expect(budgetSummary(usage, BUDGET_AT)[family]).toMatchObject({ fiveHour: { used: 65 }, week: { used: 65 } })
    expect(budgetSummary(usage, BUDGET_AT + 1)[family]).toMatchObject({ fiveHour: { used: 0 }, week: { used: 0 } })
    const tile = planTile(0, 0, 600, family, plan, '#000', BUDGET_AT, BUDGET_AT, BUDGET_FORMAT)
    expect(tile).toContain('5h  65%')
    expect(tile).toContain('7d  65%')
    expect(tile).not.toContain('0% reset')
  }
})

test('budget command lists defaults and persists only the chosen family through reload', async ($, on) => {
  const { state, registered } = budgetEngine(on)
  await start($)
  expect(registered.some(tool => tool.name === 'budget')).toBe(true)
  expect(await budgetCommand($)).toMatchObject({ text: 'Budget: Claude pace · Codex pace.' })
  expect(await budgetCommand($, 'codex full')).toMatchObject({ text: 'Budget: Claude pace · Codex full.' })
  expect(state.usage().policies).toEqual({ codex: 'full' })
  await start($)
  expect(await budgetCommand($)).toMatchObject({ text: 'Budget: Claude pace · Codex full.' })
  expect(await budgetCommand($, 'codex within')).toMatchObject({ text: 'Budget: Claude pace · Codex within.' })
})

test('budget command rejects missing, extra or invalid arguments without changing policies', async ($, on) => {
  const { state } = budgetEngine(on)
  await start($)
  for (const args of ['claude', 'both full', 'claude unlimited', 'claude full extra']) {
    expect(await budgetCommand($, args)).toMatchObject({ text: 'Usage: /savvy-budget <claude|codex> <within|full|pace|once>' })
  }
  expect(state.usage().policies).toBeUndefined()
})

test('progress returns the budget and the read-only tool leaves the bar and agents untouched', async ($, on) => {
  const { state } = budgetEngine(on)
  await start($)
  state.seed('usage', { statuses: {}, claude: { fiveHour: budgetWindow() } })
  const expected = budgetSummary(state.usage(), BUDGET_AT)
  expect((await report($)).result).toBe(`ok: Tasks 0/2\nbudget: ${JSON.stringify(expected)}`)
  state.seed(AGENTS, [run('kept', { status: 'done' })])
  const before = { flow: state.flow(), agents: state.agents() }
  const writes = state.written.length
  expect((await readBudget($)).result).toBe(`budget: ${JSON.stringify(expected)}`)
  expect({ flow: state.flow(), agents: state.agents() }).toEqual(before)
  expect(state.written.slice(writes)).toEqual([])
})

test('progress result is a string with the acknowledgement first and a parseable budget line', async ($, on) => {
  const { state } = budgetEngine(on)
  await start($)
  state.seed('usage', { statuses: {}, claude: { fiveHour: budgetWindow(), week: budgetWindow(20, 'week') },
    codex: { fiveHour: budgetWindow() }, policies: { codex: 'full' } })
  const expected = budgetSummary(state.usage(), BUDGET_AT)
  const result = (await report($)).result
  expect(typeof result).toBe('string')
  const [acknowledgement, budgetLine, ...extra] = (result as string).split('\n')
  expect(acknowledgement).toBe('ok: Tasks 0/2')
  expect(budgetLine).toMatch(/^budget: /)
  expect(JSON.parse(budgetLine!.slice('budget: '.length))).toEqual(expected)
  expect(extra).toEqual([])
})

test('read-only budget result is a string whose compact JSON parses back to the summary', async ($, on) => {
  const { state } = budgetEngine(on)
  await start($)
  state.seed('usage', { statuses: {}, claude: { fiveHour: budgetWindow() }, codex: { week: budgetWindow(20, 'week') } })
  const expected = budgetSummary(state.usage(), BUDGET_AT)
  const result = (await readBudget($)).result
  expect(typeof result).toBe('string')
  expect(result).toMatch(/^budget: /)
  expect(JSON.parse((result as string).slice('budget: '.length))).toEqual(expected)
  expect(result).toBe(`budget: ${JSON.stringify(expected)}`)
})

test('Claude polls and measure events add history without changing family policies', async ($, on) => {
  let used = 10
  const { clock, state } = budgetEngine(on, { rateLimits: () => [{ kind: 'five_hour', ...budgetWindow(used) }] })
  on('session.measure', (_, e) => ({ changed: e.changed }))
  await start($)
  await budgetCommand($, 'claude full')
  used = 12
  await clock.advance(MINUTE)
  expect(state.usage().history?.claude?.fiveHour?.samples).toEqual([{ at: BUDGET_AT, percentUsed: 10 }, { at: BUDGET_AT + MINUTE, percentUsed: 12 }])
  await $.session.measure({ context: { window: 1_000_000 }, rateLimits: [{ kind: 'five_hour', ...budgetWindow(2) }], changed: ['rateLimits'] })
  expect(state.usage().history?.claude?.fiveHour?.samples).toEqual([{ at: BUDGET_AT + MINUTE, percentUsed: 2 }])
  expect(state.usage().policies).toEqual({ claude: 'full' })
})

test('Codex history uses snapshot timestamps and never invents samples for unchanged files', async ($, on) => {
  const limits = { primary: { used_percent: 10, window_minutes: 300, resets_at: Date.parse(budgetWindow().resetsAt) / 1000 } }
  const { clock, state, files } = budgetEngine(on, { env: { HOME: '/home/budget-test' },
    status: { ...STATUS_ONE, rateLimits: { ...CODEX_LIMITS, ...limits }, updatedAt: BUDGET_AT - MINUTE } })
  await start($)
  await clock.advance(3000)
  expect(state.usage().history?.codex?.fiveHour?.samples).toEqual([{ at: BUDGET_AT - MINUTE, percentUsed: 10 }])
  files!.files['run-one'] = { text: JSON.stringify({ ...STATUS_ONE, rateLimits: { ...CODEX_LIMITS, primary: { ...limits.primary, used_percent: 20 } }, updatedAt: BUDGET_AT }), mtimeMs: BUDGET_AT }
  await clock.advance(3000)
  expect(state.usage().history?.codex?.fiveHour?.samples).toEqual([{ at: BUDGET_AT - MINUTE, percentUsed: 10 }, { at: BUDGET_AT, percentUsed: 20 }])
})

test('plan tiles show projected percent or exhaustion with policy colour and title', () => {
  const fitting = planTile(0, 0, 600, 'Claude', { fiveHour: budgetWindow(36) }, '#000', BUDGET_AT, BUDGET_AT, BUDGET_FORMAT)
  expect(fitting).toContain('→ 72%')
  expect(fitting).toContain('Claude · plan · pace')
  const over = planTile(0, 0, 600, 'Codex', { fiveHour: budgetWindow() }, '#000', BUDGET_AT, BUDGET_AT, { ...BUDGET_FORMAT, policy: 'full' })
  expect(over).toContain('100% ↯ Thu 13:40')
  expect(over).toContain('fill="#E0A526"')
  expect(over).toContain('Codex · plan · full')
  const within = planTile(0, 0, 600, 'Claude', { fiveHour: budgetWindow() }, '#000', BUDGET_AT, BUDGET_AT, { ...BUDGET_FORMAT, policy: 'within' })
  expect(within).toContain('fill="#D0453F"')
  expect(within).toContain('Claude · plan · within')
})

test('tiles drop projections before reset text at 360, 420, 480 and 600 pixels', () => {
  for (const width of [360, 420, 480, 600]) {
    const tileWidth = (width - 6) / 2
    const source = planTile(0, 0, tileWidth, 'Claude', { fiveHour: budgetWindow(36) }, '#000', BUDGET_AT, BUDGET_AT, BUDGET_FORMAT)
    expect(source).toContain('↻ 14:30')
    // '5h  36%  ↻ 14:30  → 72% · 0m ago' is drawn 179 pixels wide: the 159 meter at 360 cannot hold it.
    expect(source.includes('→ 72%')).toBe(width > 360)
    for (const match of source.matchAll(/<text[^>]*>(.*?)<\/text>/g)) {
      expect(textWidth(match[1]!.replace(/<[^>]*>/g, ''), 11)).toBeLessThanOrEqual(tileWidth - 18)
    }
  }
})

test('tiles and compact text share recent projections and each family gets only one warning', () => {
  const plan = { fiveHour: budgetWindow(40), week: budgetWindow(60, 'week') }
  const asking = { claude: 'within', codex: 'within' } as const
  const usage = recordPlanUsage(recordPlanUsage({ statuses: {}, codex: plan, policies: asking }, 'claude', { ...plan, fiveHour: budgetWindow(10) }, BUDGET_AT - 15 * MINUTE), 'claude', plan, BUDGET_AT)
  expect(budgetSummary(usage, BUDGET_AT).claude.fiveHour).toMatchObject({ projectedAtReset: 340, pace: 'recent', verdict: 'ask' })
  expect(planUsageText(usage, BUDGET_AT)).toBe('Claude! 40/60%  Codex! 40/60%')
  expect(planUsageText({ ...usage, policies: { ...asking, claude: 'full' } }, BUDGET_AT)).toBe('Claude 40/60%  Codex! 40/60%')
  expect(planTile(0, 0, 600, 'Claude', plan, '#000', BUDGET_AT, BUDGET_AT, { ...BUDGET_FORMAT, history: usage.history?.claude })).toContain('100% ↯ Thu 12:30')
  expect(planUsageText({ statuses: {}, claude: { fiveHour: budgetWindow(60, 'fiveHour', 301) } }, BUDGET_AT)).toBe('Claude 0/—%')
})

test('the panel passes stored family policy to its plan tiles', async ($, on) => {
  const { state } = budgetEngine(on)
  await start($)
  state.seed('usage', { statuses: {}, claude: { fiveHour: budgetWindow() }, policies: { claude: 'full' } })
  expect((await headerOf($)).source).toContain('Claude · plan · full')
})

// ---------------------------------------------------------------------------
// The budget gate, the user's one-shot decision and the cost of a tier's run.

// A family that asks: these fixtures store within, since an unset family is on pace.
const askUsage = (over: Partial<UsageReadings> = {}): UsageReadings =>
  ({ statuses: {}, claude: { fiveHour: budgetWindow(), week: budgetWindow(20, 'week') }, policies: { claude: 'within', codex: 'within' }, ...over })

// What the sessions before have measured: half a percent of the 5 hours a dollar, and a twentieth of the week.
const MEASURED: KeptRates = { claude: { fiveHour: [{ resetsAt: budgetWindow().resetsAt, rate: 0.5 }], week: [{ resetsAt: budgetWindow(20, 'week').resetsAt, rate: 0.05 }] } }

test('the gate refuses a costly tier of a family whose verdict is ask, and names the way out', () => {
  const refusal = budgetGate('savvy-flow:savvy-heavy', askUsage(), {}, BUDGET_AT)
  expect(refusal).toContain('Claude')
  expect(refusal).toContain('ask')
  expect(refusal).toContain('savvy-heavy')
  expect(refusal).toContain('5h 60% → 120%')
  expect(refusal).toContain(budgetWindow().resetsAt)
  expect(refusal).toContain('/savvy-budget claude once')
  expect(refusal).toContain('decide')
  for (const tier of ['savvy-fable', 'savvy-careful', 'savvy-careful-lean', 'savvy-flow:savvy-heavy-lean']) expect(budgetGate(tier, askUsage(), {}, BUDGET_AT)).toBeDefined()
})

test('the gate passes cheap tiers, other agents, the other family and windows without an ask', () => {
  for (const type of ['savvy-flow:savvy-medium', 'savvy-light', 'savvy-codex-luna', 'savvy-codex-terra', 'Explore', 'general-purpose']) {
    expect(budgetGate(type, askUsage(), {}, BUDGET_AT)).toBeUndefined()
  }
  // A Claude ask does not hold Codex back, and a Codex ask holds its costly relays alone.
  expect(budgetGate('savvy-codex-sol', askUsage(), {}, BUDGET_AT)).toBeUndefined()
  const codexAsks: UsageReadings = { statuses: {}, codex: { fiveHour: budgetWindow() }, policies: { codex: 'within' } }
  expect(budgetGate('savvy-flow:savvy-codex-astra', codexAsks, {}, BUDGET_AT)).toContain('/savvy-budget codex once')
  expect(budgetGate('savvy-heavy', codexAsks, {}, BUDGET_AT)).toBeUndefined()
  // over (a full policy), no projection yet, and a fitting projection all pass.
  expect(budgetGate('savvy-heavy', askUsage({ policies: { claude: 'full' } }), {}, BUDGET_AT)).toBeUndefined()
  expect(budgetGate('savvy-heavy', { statuses: {}, claude: { fiveHour: budgetWindow(10, 'fiveHour', 3) } }, {}, BUDGET_AT)).toBeUndefined()
  expect(budgetGate('savvy-heavy', { statuses: {}, claude: { fiveHour: budgetWindow(30) } }, {}, BUDGET_AT)).toBeUndefined()
})

// A finished task as the store has it, its cost known.
const priced = (over: Partial<RunSample> = {}): RunSample => ({ at: 1, ms: 14 * MINUTE, usd: 4, model: 'claude-opus-5-5', rounds: 1, sentBack: 0, isPriced: true, ...over })

test("the gate's refusal gives the tier's estimated share of each window when there is one", () => {
  const refusal = budgetGate('savvy-heavy', askUsage(), { heavy: [priced({ usd: 90 }), priced({ usd: 5 }), priced({ usd: 4 })] }, BUDGET_AT, 'en', MEASURED)
  expect(refusal).toContain('≈ 2.5% of 5h')
  expect(refusal).not.toContain('≈ null')
})

test('a decision holds until the soonest reset of its family and then the gate asks again', () => {
  const decided = decideBudget(askUsage(), 'claude', BUDGET_AT, 'user')
  expect(decided.decisions?.claude).toEqual({ until: budgetWindow().resetsAt, at: BUDGET_AT, by: 'user' })
  expect(budgetGate('savvy-heavy', decided, {}, BUDGET_AT)).toBeUndefined()
  // The week still asks once the five-hour window that bounded the decision has reset.
  const weekAsks: UsageReadings = { statuses: {}, claude: { fiveHour: budgetWindow(30), week: budgetWindow(60, 'week') }, policies: { claude: 'within' } }
  const weekDecided = decideBudget(weekAsks, 'claude', BUDGET_AT, 'user')
  expect(weekDecided.decisions?.claude?.until).toBe(budgetWindow().resetsAt)
  expect(budgetGate('savvy-heavy', weekDecided, {}, BUDGET_AT)).toBeUndefined()
  expect(budgetGate('savvy-heavy', weekDecided, {}, Date.parse(budgetWindow().resetsAt))).toContain('week')
  // The other family's decision does not open this one.
  expect(budgetGate('savvy-heavy', decideBudget(askUsage(), 'codex', BUDGET_AT, 'user'), {}, BUDGET_AT)).toBeDefined()
  // With the week's reset alone, a yes still lasts one five-hour window at most.
  const weekOnly = decideBudget({ statuses: {}, claude: { week: budgetWindow(60, 'week') } }, 'claude', BUDGET_AT, 'user')
  expect(weekOnly.decisions?.claude?.until).toBe(new Date(BUDGET_AT + 300 * MINUTE).toISOString())
  const told = decideBudget(askUsage(), 'claude', BUDGET_AT, 'orchestrator', '  yes, go on  ')
  expect(told.decisions?.claude).toEqual({ until: budgetWindow().resetsAt, at: BUDGET_AT, by: 'orchestrator', words: 'yes, go on' })
})

const gatedLaunch = ($: Engine, on: On, usage: UsageReadings) => {
  const { state } = budgetEngine(on)
  launching($, on)
  return { state, seed: () => state.seed('usage', usage) }
}

test('an Agent call refused by the gate starts nothing and leaves the bar where it was', async ($, on) => {
  const { state, seed } = gatedLaunch($, on, askUsage())
  await start($)
  seed()
  await plan($, [{ title: 'dig', tier: 'heavy' }, { title: 'tidy', tier: 'medium' }])
  await $.tool.call({ tool: 'mcp__savvy-progress__progress', phase: 'plan' })
  const refused = await launch($, 'dig', { subagent_type: 'savvy-flow:savvy-heavy' })
  expect(refused.deny).toContain('/savvy-budget claude once')
  expect(state.agents()).toEqual([])
  expect(state.flow()?.phase).toBe('plan')
  // A cheaper tier is not held back.
  expect((await launch($, 'tidy', { subagent_type: 'savvy-flow:savvy-medium' })).deny).toBeUndefined()
})

test('the user opens the gate with /savvy-budget <family> once until the next reset', async ($, on) => {
  const { state, seed } = gatedLaunch($, on, askUsage())
  await start($)
  seed()
  expect((await launch($, 'dig', { subagent_type: 'savvy-flow:savvy-heavy' })).deny).toBeDefined()
  const until = formatPlanReset(budgetWindow(), true, BUDGET_AT, { locale: 'en-GB' }).slice(2)
  expect(await budgetCommand($, 'claude once')).toMatchObject({ text: `Budget: Claude within · Codex within. Claude: go until ${until}.` })
  expect(state.usage().decisions?.claude).toMatchObject({ by: 'user', until: budgetWindow().resetsAt })
  expect(state.usage().policies).toEqual({ claude: 'within', codex: 'within' })
  expect((await launch($, 'dig', { subagent_type: 'savvy-flow:savvy-heavy' })).deny).toBeUndefined()
})

test('the decide tool records the user answer from the main session only and wants their words', async ($, on) => {
  const { state, seed, } = gatedLaunch($, on, askUsage())
  await start($)
  seed()
  const decide = (input: Record<string, unknown>) => $.tool.call({ tool: 'mcp__savvy-progress__decide', ...input })
  say('Yes, use it, go ahead.')
  expect((await decide({ family: 'claude', answer: 'yes', agentId: 'w1' })).result).toMatch(/^ignored/)
  expect(state.usage().decisions).toBeUndefined()
  expect((await decide({ family: 'claude', answer: '   ' })).deny).toBeDefined()
  expect((await decide({ family: 'both', answer: 'yes' })).deny).toBeDefined()
  expect((await decide({ family: 'claude', answer: 'yes, use it' })).result).toBe(`ok: Claude go until ${budgetWindow().resetsAt}`)
  expect(state.usage().decisions?.claude).toEqual({ until: budgetWindow().resetsAt, at: BUDGET_AT, by: 'orchestrator', words: 'yes, use it' })
  expect((await launch($, 'dig', { subagent_type: 'savvy-flow:savvy-heavy' })).deny).toBeUndefined()
})

const OLD_POLICY = 'the weekly one should reach the reset between 90 and 100, never leave it unspent'
const decideWith = ($: Engine, input: Record<string, unknown>) => $.tool.call({ tool: 'mcp__savvy-progress__decide', ...input })

test('a yes quoting a user message from before the gate refused is refused, and a quote of their reply after it is recorded', async ($, on) => {
  const { state, seed } = gatedLaunch($, on, askUsage())
  await start($)
  seed()
  say(OLD_POLICY)
  expect((await launch($, 'dig', { subagent_type: 'savvy-flow:savvy-heavy' })).deny).toBeDefined()
  expect(state.usage().refusals?.families?.claude).toEqual({ at: BUDGET_AT, userMessages: 1 })
  const stale = await decideWith($, { family: 'claude', answer: OLD_POLICY })
  expect(stale.deny).toContain('Ask the user now')
  expect(state.usage().decisions).toBeUndefined()
  say('Ok, go on with Heavy.')
  expect((await decideWith($, { family: 'claude', answer: 'go on with heavy' })).result).toBe(`ok: Claude go until ${budgetWindow().resetsAt}`)
  expect((await launch($, 'dig', { subagent_type: 'savvy-flow:savvy-heavy' })).deny).toBeUndefined()
})

test('a yes quoting words no user message holds is refused, with or without a refusal before', async ($, on) => {
  const { state, seed } = gatedLaunch($, on, askUsage())
  await start($)
  seed()
  say('something else entirely')
  expect((await decideWith($, { family: 'claude', answer: 'yes, I made it up' })).deny).toContain('quote')
  expect((await decideWith($, { family: 'claude', answer: '  "  " ' })).deny).toBeDefined()
  expect(state.usage().decisions).toBeUndefined()
})

test('with no refusal yet the decide tool takes a quote from any user message', async ($, on) => {
  const { state, seed } = gatedLaunch($, on, askUsage())
  await start($)
  seed()
  say('Yes, Heavy is fine whenever you need it.')
  expect(state.usage().refusals).toBeUndefined()
  expect((await decideWith($, { family: 'claude', answer: 'Heavy is fine' })).result).toContain('ok: Claude')
})

test('the refusal of one family does not date the other', async ($, on) => {
  const { state, seed } = gatedLaunch($, on, { ...askUsage(), codex: { fiveHour: budgetWindow(10, 'fiveHour', 3) } })
  await start($)
  seed()
  say('Codex is fine to use')
  expect((await launch($, 'dig', { subagent_type: 'savvy-flow:savvy-heavy' })).deny).toBeDefined()
  expect(state.usage().refusals?.families?.codex).toBeUndefined()
  expect((await decideWith($, { family: 'codex', answer: 'Codex is fine' })).result).toContain('ok: Codex')
})

test('a tier yes must quote a user message after the latest refusal of that tier, and a family refusal does not date it', async ($, on) => {
  const { state, seed } = topGated($, on)
  await start($)
  seed()
  say(OLD_POLICY)
  expect((await launch($, 'plan', { subagent_type: 'savvy-flow:savvy-fable' })).deny).toContain('PLANS only')
  expect(state.usage().refusals?.tiers?.fable).toEqual({ at: BUDGET_AT, userMessages: 1 })
  expect((await decideWith($, { tier: 'fable', answer: OLD_POLICY })).deny).toContain('Ask the user now')
  expect(state.usage().topTiers).toBeUndefined()
  say('Yes, Fable for the plan.')
  expect((await decideWith($, { tier: 'fable', answer: 'fable for the plan' })).result).toBe('ok: Claude Fable allowed for 1 launch')
  expect((await launch($, 'plan', { subagent_type: 'savvy-flow:savvy-fable' })).deny).toBeUndefined()
  // Used up, refused again: a newer refusal makes the earlier yes stale too.
  expect((await launch($, 'plan', { subagent_type: 'savvy-flow:savvy-fable' })).deny).toContain('used up')
  expect((await decideWith($, { tier: 'fable', answer: 'fable for the plan' })).deny).toContain('Ask the user now')
  expect((await decideWith($, { tier: 'astra', answer: 'fable for the plan' })).result).toContain('ok: Codex Astra')
})

test('a tier yes with no refusal of that tier yet quotes any user message', async ($, on) => {
  const { state, seed } = topGated($, on)
  await start($)
  seed()
  expect((await decideWith($, { tier: 'fable', answer: 'yes' })).deny).toContain('quote')
  say('Yes, Fable once.')
  expect((await decideWith($, { tier: 'fable', answer: 'fable once' })).result).toContain('ok: Claude Fable')
  expect(state.usage().refusals).toBeUndefined()
})

test('every Claude model step, the main session and the workers alike, adds to the family spend', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  answering(on)
  await start($)
  await spawn($, 'w1')
  await stepOf($, 'w1', 0)
  const main = $.turn.step({ turnId: 'm1', index: 0, model: 'claude-opus-5-5', messageCount: 1 })
  for await (const chunk of main) void chunk
  expect(Math.abs((state.usage().spentUsd?.claude ?? 0) - 2 * costOf('claude-opus-5-5', USAGE))).toBeLessThan(1e-9)
})

test('progress and budget add the record of each tier that has finished a task, of whatever session, and nothing before', async ($, on) => {
  const { state } = budgetEngine(on)
  await start($)
  const usage = askUsage()
  await report($)
  state.seed('usage', usage)
  expect((await readBudget($)).result).toBe(`budget: ${JSON.stringify(budgetSummary(usage, BUDGET_AT))}`)
  state.seed('runs', { heavy: [priced({ usd: 3 }), priced({ usd: 5, rounds: 2 })], 'codex-sol': [priced({ model: 'gpt-6.2-sol', usd: 6.1 })] })
  state.seed('planRates', MEASURED)
  const lines = ((await readBudget($)).result as string).split('\n')
  expect(lines.slice(1)).toEqual(['estimates: heavy 2 tasks 50% first $4 14m 5h 2% week 0.2%; codex-sol 1 task 100% first $6.1 14m'])
  // A new flow keeps only the running rows, so the flow is already under way here.
  const reported = ((await $.tool.call({ tool: 'mcp__savvy-progress__progress', done: 0 })).result as string).split('\n')
  expect(reported[0]).toMatch(/^ok: /)
  expect(reported[2]).toBe(lines[1])
})

// ---------------------------------------------------------------------------
// What a dollar takes of the plan: measured in a session, kept in the store for all of them.

const NEXT_RESET = new Date(BUDGET_AT + 540 * MINUTE).toISOString()

// The store kept across sessions: a value and a version for each key, and a write under another version is refused.
const rateStore = (on: On, saved: Record<string, unknown> = {}) => {
  const values = new Map(Object.entries(saved).map(([key, value]) => [key, { value, version: 1 }]))
  const versionOf = (key: string): number => values.get(key)?.version ?? 0
  const write = (key: string, value: unknown): void => void values.set(key, { value, version: versionOf(key) + 1 })
  const reads: string[] = [], written: string[] = []
  let before: (() => void) | undefined
  let answered: Promise<void> | undefined
  on('store.get', async (_, e) => {
    reads.push(e.key)
    const found = { value: values.get(e.key)?.value, version: versionOf(e.key) }
    const late = answered
    answered = undefined
    await late
    return found
  })
  on('store.set', (_, e) => {
    before?.()
    before = undefined
    if (e.ifVersion !== undefined && e.ifVersion !== versionOf(e.key)) return { value: { isSet: false, version: versionOf(e.key) } }
    write(e.key, e.value)
    written.push(e.key)
    return { value: { isSet: true, version: versionOf(e.key) } }
  })
  return {
    valueOf: (key: string): unknown => values.get(key)?.value,
    /** What another session writes, now or just before this one's next write. */
    write, beforeNextWrite: (key: string, value: unknown): void => { before = () => write(key, value) },
    /** The next read takes its value at once, and gives it only when the function given back is called. */
    holdNextRead: (): (() => void) => {
      let answer = (): void => {}
      answered = new Promise(resolve => { answer = resolve })
      return () => answer()
    },
    /** The keys read, and those this session wrote. */
    reads, written,
  }
}

// A session whose plan and own spend the test moves: `reads` lets a minute go by, so that both are read again.
const spendingSession = (on: On) => {
  const now = { percentUsed: 10, usd: 100, resetsAt: budgetWindow().resetsAt }
  const { state, clock } = engine(on, { infos: [] }, BUDGET_AT)
  let meanwhile: (() => void) | undefined
  on('session.usage', () => {
    const value = { startedAt: BUDGET_AT, context: { window: 1_000_000 }, cost: { usd: now.usd },
      rateLimits: [{ kind: 'five_hour' as const, percentUsed: now.percentUsed, resetsAt: now.resetsAt }] }
    meanwhile?.()
    meanwhile = undefined
    return { value }
  })
  on('fs.list', () => ({ value: [] }))
  const reads = async (percentUsed: number, usd: number, resetsAt = now.resetsAt): Promise<void> => {
    Object.assign(now, { percentUsed, usd, resetsAt })
    await clock.advance(MINUTE)
  }
  return { state, clock, reads, duringNextReading: (what: () => void): void => { meanwhile = what } }
}

test("a window others spent in gives too high a share, and a quiet one after it corrects the estimates line", async ($, on) => {
  const held = rateStore(on, { runs: { heavy: [priced()] } })
  const { reads } = spendingSession(on)
  await start($)
  expect((await readBudget($)).result).toContain('estimates: heavy 1 task 100% first $4 14m')
  expect((await readBudget($)).result).not.toContain('14m 5h')
  await reads(11, 101)
  await reads(32, 111)
  expect((await readBudget($)).result).toContain('$4 14m 5h 8.4%')
  await reads(1, 112, NEXT_RESET)
  await reads(2, 113)
  await reads(10, 133)
  expect((await readBudget($)).result).toContain('$4 14m 5h 1.6%')
  expect(held.valueOf('planRates')).toEqual({ claude: { fiveHour: [{ resetsAt: budgetWindow().resetsAt, rate: 2.1 }, { resetsAt: NEXT_RESET, rate: 0.4 }] } })
})

test('a write the store refuses is made again on what another session has written meanwhile', async ($, on) => {
  const held = rateStore(on)
  const { state, reads } = spendingSession(on)
  await start($)
  await reads(11, 101)
  const other = { resetsAt: new Date(BUDGET_AT - 5 * HOUR).toISOString(), rate: 0.3 }
  held.beforeNextWrite('planRates', { claude: { fiveHour: [other] } })
  await reads(16, 111)
  const both = { claude: { fiveHour: [other, { resetsAt: budgetWindow().resetsAt, rate: 0.5 }] } }
  expect(held.valueOf('planRates')).toEqual(both)
  expect(state.valueOf('planRates')).toEqual(both)
})

test('a value no lower than what another session kept is not written, and the lower one is used', async ($, on) => {
  const held = rateStore(on, { runs: { heavy: [priced()] } })
  const { reads } = spendingSession(on)
  await start($)
  held.write('planRates', { claude: { fiveHour: [{ resetsAt: budgetWindow().resetsAt, rate: 0.4 }] } })
  await reads(11, 101)
  await reads(32, 111)
  expect(held.written).toEqual([])
  expect((await readBudget($)).result).toContain('$4 14m 5h 1.6%')
})

test('a reading of the plan older than the spend already counted gives no value, and the next one measures from where it was', async ($, on) => {
  const held = rateStore(on)
  const { state, reads, duringNextReading } = spendingSession(on)
  await start($)
  await reads(11, 101)
  // While the plan is read, at $111, a later step of the session is counted: $151. Paired with it, 5 points would be 0.1 a dollar.
  duringNextReading(() => {
    const usage = state.usage()
    state.seed('usage', { ...usage, spentUsd: { claude: 51 }, ledger: { usd: 151, at: BUDGET_AT + 2.5 * MINUTE } })
  })
  await reads(16, 111)
  expect(held.valueOf('planRates')).toBeUndefined()
  expect(state.usage().claude?.fiveHour?.percentUsed).toBe(16)
  expect(state.usage().history?.claude?.fiveHour?.samples.at(-1)?.percentUsed).toBe(16)
  await reads(31, 151)
  expect(held.valueOf('planRates')).toEqual({ claude: { fiveHour: [{ resetsAt: budgetWindow().resetsAt, rate: 0.4 }] } })
})

const keptAt = (rate: number): KeptRates => ({ claude: { fiveHour: [{ resetsAt: budgetWindow().resetsAt, rate }] } })

test('an open session takes up what another one kept within the minute, reading the store once a minute', async ($, on) => {
  const held = rateStore(on, { planRates: keptAt(2.1) })
  const { state, clock } = spendingSession(on)
  await start($)
  const rateReads = () => held.reads.filter(key => key === 'planRates').length
  const before = rateReads()
  held.write('planRates', keptAt(0.4))
  await clock.advance(59_000)
  expect([state.valueOf('planRates'), rateReads() - before]).toEqual([keptAt(2.1), 0])
  await clock.advance(1000)
  expect([state.valueOf('planRates'), rateReads() - before]).toEqual([keptAt(0.4), 1])
  await clock.advance(5 * MINUTE)
  expect(rateReads() - before).toBe(6)
})

test('a store that has nothing new leaves the state unwritten', async ($, on) => {
  rateStore(on, { planRates: keptAt(0.4) })
  const { state, clock } = spendingSession(on)
  await start($)
  const before = state.written.filter(key => key === 'planRates').length
  await clock.advance(3 * MINUTE)
  expect(state.valueOf('planRates')).toEqual(keptAt(0.4))
  expect(state.written.filter(key => key === 'planRates')).toHaveLength(before)
})

test('a slow read of the store never puts its older value over the newer one', async ($, on) => {
  const held = rateStore(on, { planRates: keptAt(2.1) })
  const { state, clock } = spendingSession(on)
  await start($)
  const answer = held.holdNextRead()
  await clock.advance(MINUTE)
  held.write('planRates', keptAt(0.4))
  await clock.advance(MINUTE)
  answer()
  await clock.advance(1000)
  expect(state.valueOf('planRates')).toEqual(keptAt(0.4))
})

test('a session starts with the values kept before it, without those that are broken', async ($, on) => {
  rateStore(on, { runs: { heavy: [priced()] }, planRates: { claude: { fiveHour: [{ resetsAt: 'x', rate: 0.1 }, { resetsAt: budgetWindow().resetsAt, rate: 0.5 }], week: 7 } } })
  budgetEngine(on)
  await start($)
  expect((await readBudget($)).result).toContain('$4 14m 5h 2%')
  expect((await readBudget($)).result).not.toContain('week 0')
})

test('a store that fails leaves the plan readings as they are', async ($, on) => {
  const { state, reads } = spendingSession(on)
  on('store.get', () => { throw new Error('no store') })
  on('store.set', () => { throw new Error('no store') })
  await start($)
  await reads(11, 101)
  await reads(16, 111)
  expect(state.usage().claude?.fiveHour?.percentUsed).toBe(16)
  expect(state.usage().spentUsd?.claude).toBe(11)
})

test("a relay's last status gives Codex's value, across a gap in the directory, and the line shows no share of it", async ($, on) => {
  const held = rateStore(on, { runs: { 'codex-sol': [priced({ model: 'gpt-6.1-sol' })] } })
  const working = { ...STATUS_ONE, state: 'running', totalTokenUsage: { ...CODEX_USAGE, input_tokens: 0, cached_input_tokens: 0, output_tokens: 0, reasoning_output_tokens: 0 } }
  const { state, clock, files } = budgetEngine(on, { env: { HOME: '/home/budget-test' }, status: working })
  await start($)
  state.seed(AGENTS, [relay({ status: 'running', endedAt: undefined })])
  await clock.advance(3000)
  files!.faults.missing = true
  await clock.advance(3000)
  files!.faults.missing = false
  // $1.48 of Sol: 200k new input at $2 a million, 800k cached at $0.1, 100k output at $10.
  // The turn's end brings the cost at once, with the plan as read before it; the writer reads the plan again, writes, and lets its lock go.
  const endedAt = (used_percent: number) => JSON.stringify({ ...STATUS_ONE, rateLimits: { ...CODEX_LIMITS, primary: { ...CODEX_LIMITS.primary, used_percent } } })
  files!.files['run-one'] = { text: endedAt(20), mtimeMs: 300 }
  files!.locked.add('run-one')
  await clock.advance(3000)
  expect(held.valueOf('planRates')).toBeUndefined()
  files!.files['run-one'] = { text: endedAt(39), mtimeMs: 301 }
  files!.locked.clear()
  await clock.advance(3000)
  expect(held.valueOf('planRates')).toEqual({ codex: { fiveHour: [{ resetsAt: new Date(CODEX_LIMITS.primary.resets_at * 1000).toISOString(), rate: 25 }] } })
  const [, estimates] = ((await readBudget($)).result as string).split('\n')
  expect(estimates).toContain('codex-sol 1 task 100% first $4 14m')
  expect(estimates).not.toMatch(/5h|week/)
})

// ---------------------------------------------------------------------------
// Clearing the finished runs from the panel's view, the run's totals kept.

test('clearing marks every finished run and leaves the running ones and the totals as they were', () => {
  const list = [run('a', { status: 'done', costUsd: 2, tokens: 100 }), run('b', { status: 'failed', costUsd: 1, tokens: 50 }),
    run('c', { status: 'running', costUsd: 3, tokens: 70 })]
  const cleared = clearFinished(list)
  expect(cleared.map(a => [a.id, a.isCleared ?? false])).toEqual([['a', true], ['b', true], ['c', false]])
  expect(totals(cleared, 0)).toEqual(totals(list, 0))
  expect(list.every(a => a.isCleared === undefined)).toBe(true)
})

test('progress with clearFinished empties Finished but keeps the totals, the running and the planned tasks', { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  await start($)
  await plan($, [{ title: 'kept', tier: 'careful' }, { title: 'later', tier: 'medium' }])
  state.seed(AGENTS, [run('kept', { description: 'kept', status: 'done', costUsd: 2, tokens: 900 }), run('live', { description: 'live', costUsd: 1, tokens: 100 })])
  const before = await panelOf($)
  expect(before.rows.some(r => r.includes('>kept<'))).toBe(true)

  const answer = await $.tool.call({ tool: 'mcp__savvy-progress__progress', clearFinished: true })
  expect(String(answer.result)).toMatch(/^ok: /)
  const after = await panelOf($)
  expect(after.rows.some(r => r.includes('>kept<'))).toBe(false)
  expect(after.rows.some(r => r.includes('>live<'))).toBe(true)
  // The planned task whose run finished stays out of Planned; the other waits.
  expect(after.rows.filter(r => r.includes('later'))).toHaveLength(1)
  expect(after.terminal).not.toContain('"Finished')
  expect(after.header).toBe(before.header)
  expect(state.agents().map(a => [a.id, a.isCleared ?? false])).toEqual([['kept', true], ['live', false]])
})

test('a worker cannot clear the panel, and a cleared run that runs again comes back', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  answering(on)
  await start($)
  await report($)
  await spawn($, 'w1')
  state.seed(AGENTS, state.agents().map(a => ({ ...a, status: 'done' as const })))
  expect((await $.tool.call({ tool: 'mcp__savvy-progress__progress', agentId: 'w1', clearFinished: true })).result).toMatch(/^ignored/)
  expect(byId(state.agents(), 'w1')?.isCleared).toBeUndefined()
  await $.tool.call({ tool: 'mcp__savvy-progress__progress', clearFinished: true })
  expect(byId(state.agents(), 'w1')?.isCleared).toBe(true)
  await stepOf($, 'w1', 1)
  expect(byId(state.agents(), 'w1')).toMatchObject({ status: 'running' })
  expect(byId(state.agents(), 'w1')?.isCleared).toBeUndefined()
})

test("the panel's clear button, beside Finished, empties it in the panel's language", { options: { theme: 'classic', language: 'it' } }, async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  await start($)
  await report($)
  state.seed(AGENTS, [run('old', { status: 'done', costUsd: 2 })])
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const [clear] = await ui.findAll({ type: 'Button', text: 'Svuota finiti' })
  expect(clear).toBeDefined()
  await ui.press({ key: 'clear-done' })
  await ui.unmount()
  expect(byId(state.agents(), 'old')?.isCleared).toBe(true)
  const after = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await after.findAll({ type: 'Button', text: 'Svuota finiti' })).toHaveLength(0)
  await after.unmount()
})

// ---------------------------------------------------------------------------
// The top-tier gate: Fable and Codex Astra are for plans only, each launch on the user's recorded yes.

const topGated = ($: Engine, on: On, usage: UsageReadings = { statuses: {}, claude: { fiveHour: budgetWindow(10, 'fiveHour', 3) } }) => {
  const { state } = budgetEngine(on)
  launching($, on)
  return { state, seed: (over: Partial<UsageReadings> = {}) => state.seed('usage', { ...usage, ...over }) }
}
const decideTier = ($: Engine, input: Record<string, unknown>) => {
  if (!transcript.length) say('Yes, for the plan.')
  return $.tool.call({ tool: 'mcp__savvy-progress__decide', answer: 'yes, for the plan', ...input })
}

test('the top-tier gate refuses Fable and Astra, either name, whatever the budget says, and names the way out', () => {
  const ok: UsageReadings = { statuses: {}, claude: { fiveHour: budgetWindow(10, 'fiveHour', 3) } }
  for (const type of ['savvy-fable', 'savvy-flow:savvy-fable', 'savvy-codex-astra', 'savvy-flow:savvy-codex-astra']) {
    const refusal = topTierGate(type, ok)
    expect(refusal).toContain('PLANS only')
    expect(refusal).toContain('decide')
    expect(refusal).toContain(type.includes('fable') ? 'Heavy (Claude)' : 'Sol (Codex)')
  }
  expect(topTierGate('savvy-flow:savvy-heavy', ok)).toBeUndefined()
  expect(topTierGate('Explore', ok)).toBeUndefined()
  expect(topTierGate('savvy-fable', ok, false, 'it')).toContain('PIANI')
})

test('an Agent call for Fable is refused without a yes even when the budget is ok, and starts nothing', async ($, on) => {
  const { state, seed } = topGated($, on)
  await start($)
  seed()
  const refused = await launch($, 'plan', { subagent_type: 'savvy-flow:savvy-fable' })
  expect(refused.deny).toContain('PLANS only')
  expect(state.agents()).toEqual([])
  expect((await launch($, 'astra', { subagent_type: 'savvy-flow:savvy-codex-astra' })).deny).toContain('Sol (Codex)')
  expect((await launch($, 'tidy', { subagent_type: 'savvy-flow:savvy-heavy' })).deny).toBeUndefined()
})

test('a recorded yes lets Fable launch once, and the second launch is refused again', async ($, on) => {
  const { state, seed } = topGated($, on)
  await start($)
  seed()
  expect((await decideTier($, { tier: 'fable', agentId: 'w1' })).result).toMatch(/^ignored/)
  expect((await decideTier($, { tier: 'fable', answer: ' ' })).deny).toBeDefined()
  expect((await decideTier($, { tier: 'opus' })).deny).toBeDefined()
  expect((await decideTier($, { tier: 'fable', family: 'codex' })).deny).toBeDefined()
  expect((await decideTier($, { tier: 'fable', uses: 0 })).deny).toBeDefined()
  expect((await decideTier($, { tier: 'fable' })).result).toBe('ok: Claude Fable allowed for 1 launch')
  expect(state.usage().topTiers?.fable).toEqual({ at: BUDGET_AT, words: 'yes, for the plan', uses: 1 })
  expect((await launch($, 'plan', { subagent_type: 'savvy-flow:savvy-fable' })).deny).toBeUndefined()
  const second = await launch($, 'build', { subagent_type: 'savvy-fable' })
  expect(second.deny).toContain('used up')
  expect(state.agents().map(a => a.description)).toEqual(['plan'])
})

test('a session yes lets Fable launch again and again; a counted yes covers that many', async ($, on) => {
  const { state, seed } = topGated($, on)
  await start($)
  seed()
  await decideTier($, { tier: 'fable', uses: 'session' })
  for (const name of ['a', 'b', 'c']) expect((await launch($, name, { subagent_type: 'savvy-fable' })).deny).toBeUndefined()
  await decideTier($, { tier: 'astra', uses: 2 })
  expect(state.usage().topTiers?.['codex-astra']?.uses).toBe(2)
  for (const name of ['x', 'y']) expect((await launch($, name, { subagent_type: 'savvy-codex-astra' })).deny).toBeUndefined()
  expect((await launch($, 'z', { subagent_type: 'savvy-codex-astra' })).deny).toContain('used up')
})

test('the Astra relay is held like Fable, and the yes of one tier does not open the other', async ($, on) => {
  const { state, seed } = topGated($, on)
  await start($)
  seed()
  await decideTier($, { tier: 'astra' })
  expect((await launch($, 'plan', { subagent_type: 'savvy-flow:savvy-fable' })).deny).toContain('PLANS only')
  expect((await launch($, 'relay', { subagent_type: 'savvy-flow:savvy-codex-astra' })).deny).toBeUndefined()
  expect((await launch($, 'relay2', { subagent_type: 'savvy-codex-astra' })).deny).toContain('used up')
  expect(state.usage().topTiers?.['codex-astra']?.uses).toBe(0)
})

test('a SendMessage resume of a top-tier worker needs a yes with a use left; other workers resume freely', async ($, on) => {
  const { state, seed } = topGated($, on)
  state.seed(AGENTS, [run('fab', { type: 'savvy-flow:savvy-fable', status: 'done' }), run('hv', { type: 'savvy-flow:savvy-heavy', status: 'done' })])
  on('tool.call', { tool: 'SendMessage' }, () => ({ result: { success: true } }))
  await start($)
  seed()
  const resume = (to: string) => $.tool.call({ tool: 'SendMessage', tool_use_id: `send-${to}`, to, message: 'go on' })
  expect((await resume('fab')).deny).toContain('resume (SendMessage)')
  expect((await resume('hv')).deny).toBeUndefined()
  await decideTier($, { tier: 'fable' })
  expect((await resume('fab')).deny).toBeUndefined()
  expect((await resume('fab')).deny).toContain('used up')
})

test('an Agent call of any type with a Fable model hits the top-tier gate and spends a permit; a resume of such a worker too', async ($, on) => {
  const { state, seed } = topGated($, on)
  state.seed(AGENTS, [run('odd', { type: 'general-purpose', model: 'claude-fable-5-2', status: 'done' })])
  on('tool.call', { tool: 'SendMessage' }, () => ({ result: { success: true } }))
  await start($)
  seed()
  expect(topTierGate('general-purpose', { statuses: {} }, false, 'en', 'FABLE')).toContain('PLANS only')
  for (const model of ['fable', 'Fable', 'FABLE', 'claude-fable-5-2']) {
    expect((await launch($, `m-${model}`, { subagent_type: 'savvy-flow:savvy-heavy', model })).deny).toContain('PLANS only')
  }
  expect((await launch($, 'plain', { subagent_type: 'Explore', model: 'sonnet' })).deny).toBeUndefined()
  await decideTier($, { tier: 'fable' })
  expect((await launch($, 'ok', { subagent_type: 'general-purpose', model: 'Fable' })).deny).toBeUndefined()
  expect((await launch($, 'again', { subagent_type: 'savvy-heavy', model: 'fable' })).deny).toContain('used up')
  const resume = $.tool.call({ tool: 'SendMessage', tool_use_id: 'send-odd', to: 'odd', message: 'go on' })
  expect((await resume).deny).toContain('used up')
})

// The plan gate: the bar tells the truth, so a savvy worker outside the current plan is refused.
const planned = ($: Engine, on: On) => {
  const { state } = engine(on, { infos: [] }, 0)
  launching($, on)
  return state
}
const careful = { subagent_type: 'savvy-flow:savvy-careful' }

test('the plan gate refuses a savvy launch outside the plan, names the way out, and starts nothing', async ($, on) => {
  const state = planned($, on)
  await start($)
  await plan($, [{ title: 'build', tier: 'careful' }])
  const refused = await launch($, 'extra', careful)
  expect(refused.deny).toBe("Plan gate: 'extra' is not a task of the current plan 'Fix bug'. Update the plan first: call progress with the new title, tasks and total (the new plan replaces the old one), then launch with description = the task's title.")
  expect(state.agents()).toEqual([])
  expect(planGate('savvy-careful', 'extra', state.flow(), 'it')).toContain('Blocco del piano')
  expect(planGate('Explore', 'extra', state.flow())).toBeUndefined()
})

test('the plan gate lets a launch whose description is a task title through', async ($, on) => {
  const state = planned($, on)
  await start($)
  await plan($, [{ title: 'build', tier: 'careful' }])
  expect((await launch($, 'build', careful)).deny).toBeUndefined()
  expect(state.agents().map(a => a.description)).toEqual(['build'])
  expect((await launch($, 'Explore the repo', { subagent_type: 'Explore' })).deny).toBeUndefined()
})

test('the plan gate lets the launch through once the plan is replaced to include it', async ($, on) => {
  planned($, on)
  await start($)
  await plan($, [{ title: 'build', tier: 'careful' }])
  expect((await launch($, 'verify', careful)).deny).toContain('Plan gate')
  await plan($, [{ title: 'build', tier: 'careful' }, { title: 'verify', tier: 'careful' }])
  expect((await launch($, 'verify', careful)).deny).toBeUndefined()
})

test('without a plan, or with a finished one, the plan gate does nothing', async ($, on) => {
  planned($, on)
  await start($)
  expect((await launch($, 'anything', careful)).deny).toBeUndefined()
  await plan($, [{ title: 'build', tier: 'careful' }])
  await $.tool.call({ tool: 'mcp__savvy-progress__progress', finished: true })
  expect((await launch($, 'later', careful)).deny).toBeUndefined()
})

test('a SendMessage resume of a worker already matched to a task passes the plan gate', async ($, on) => {
  const state = planned($, on)
  on('tool.call', { tool: 'SendMessage' }, () => ({ result: { success: true } }))
  await start($)
  await plan($, [{ title: 'build', tier: 'careful' }])
  expect((await launch($, 'build', careful)).deny).toBeUndefined()
  await plan($, [{ title: 'other', tier: 'careful' }])
  const resumed = await $.tool.call({ tool: 'SendMessage', tool_use_id: 'send-build', to: 'build', message: 'go on' })
  expect(resumed.deny).toBeUndefined()
  expect(state.agents().map(a => a.description)).toEqual(['build'])
})

// ---------------------------------------------------------------------------
// The pace policy: stay inside every window by re-tiering, never by asking.

const paceUsage = (over: Partial<UsageReadings> = {}): UsageReadings => askUsage({ policies: { claude: 'pace' }, ...over })

test('under pace the gate never refuses a costly tier for the budget, whatever the projection', () => {
  for (const tier of ['savvy-heavy', 'savvy-careful', 'savvy-flow:savvy-heavy']) {
    expect(budgetGate(tier, paceUsage(), {}, BUDGET_AT)).toBeUndefined()
  }
  const codexPace: UsageReadings = { statuses: {}, codex: { fiveHour: budgetWindow() }, policies: { codex: 'pace' } }
  expect(budgetGate('savvy-codex-sol', codexPace, {}, BUDGET_AT)).toBeUndefined()
  // The same projection under within is still refused.
  expect(budgetGate('savvy-heavy', askUsage(), {}, BUDGET_AT)).toBeDefined()
})

test('under pace a projection over 100 is retier with advice, a weekly one under 90 near its reset is spend, the rest ok', () => {
  const summary = budgetSummary(paceUsage(), BUDGET_AT).claude
  expect(summary.fiveHour).toMatchObject({ policy: 'pace', projectedAtReset: 120, verdict: 'retier' })
  expect(summary.fiveHour?.advice).toMatch(/headroom/)
  // Week 20% used 5040 min in projects to 40%, but its reset is 3.5 days away: ok.
  expect(summary.week).toMatchObject({ verdict: 'ok' })
  expect(summary.week?.advice).toBeUndefined()
  const week = (used: number, elapsedMinutes: number): UsageReadings =>
    ({ statuses: {}, claude: { week: budgetWindow(used, 'week', elapsedMinutes) }, policies: { claude: 'pace' } })
  const weekOf = (usage: UsageReadings) => budgetSummary(usage, BUDGET_AT).claude.week
  // One day left: 60% used over 8640 min projects to 70%: spend.
  expect(weekOf(week(60, 8640))).toMatchObject({ projectedAtReset: 70, verdict: 'spend' })
  expect(weekOf(week(60, 8640))?.advice).toMatch(/room/)
  // 90% and 100% exactly are ok.
  expect(weekOf(week(77.14285714285714, 8640))?.verdict).toBe('ok')
  expect(weekOf(week(85.71428571428571, 8640))?.verdict).toBe('ok')
  // Two days left or more: ok even when low; just under two days: spend.
  expect(weekOf(week(30, 7200))?.verdict).toBe('ok')
  expect(weekOf(week(30, 7201))?.verdict).toBe('spend')
  // Over 100 in the week is retier too.
  expect(weekOf(week(95, 8640))).toMatchObject({ verdict: 'retier' })
  // A five-hour window under 90 is never spend.
  const fiveHour: UsageReadings = { statuses: {}, claude: { fiveHour: budgetWindow(10, 'fiveHour', 270) }, policies: { claude: 'pace' } }
  expect(budgetSummary(fiveHour, BUDGET_AT).claude.fiveHour?.verdict).toBe('ok')
  // Other policies are unchanged.
  expect(budgetSummary(askUsage({ policies: { claude: 'full' } }), BUDGET_AT).claude.fiveHour?.verdict).toBe('over')
})

test('the bar title shows the pace policy', async ($, on) => {
  const { state } = budgetEngine(on)
  await start($)
  state.seed('usage', { statuses: {}, claude: { fiveHour: budgetWindow() }, policies: { claude: 'pace' } })
  expect((await headerOf($)).source).toContain('Claude · plan · pace')
})

test('/savvy-budget <family> pace sets the policy and lists it', async ($, on) => {
  const { state } = budgetEngine(on)
  await start($)
  expect(await budgetCommand($, 'claude pace')).toMatchObject({ text: 'Budget: Claude pace · Codex pace.' })
  expect(state.usage().policies).toEqual({ claude: 'pace' })
})

test('the decide tool records pace from the user words, and it survives a reset', async ($, on) => {
  const { state, seed } = gatedLaunch($, on, askUsage())
  await start($)
  seed()
  say(OLD_POLICY)
  expect((await launch($, 'dig', { subagent_type: 'savvy-flow:savvy-heavy' })).deny).toBeDefined()
  expect((await decideWith($, { family: 'claude', policy: 'pace', answer: OLD_POLICY })).deny).toContain('Ask the user now')
  expect((await decideWith($, { policy: 'pace', answer: 'x' })).deny).toBeDefined()
  expect((await decideWith($, { family: 'claude', policy: 'full', answer: 'x' })).deny).toBeDefined()
  say('Go on, but stay inside the budget.')
  expect((await decideWith($, { family: 'claude', policy: 'pace', answer: 'stay inside the budget' })).result).toBe('ok: Claude pace')
  expect(state.usage().policies).toEqual({ claude: 'pace', codex: 'within' })
  expect(state.usage().decisions).toBeUndefined()
  expect((await launch($, 'dig', { subagent_type: 'savvy-flow:savvy-heavy' })).deny).toBeUndefined()
  // A reading after the window reset keeps the policy.
  const later = recordPlanUsage(state.usage(), 'claude', { fiveHour: budgetWindow(5, 'fiveHour', 10) }, BUDGET_AT + 301 * MINUTE)
  expect(later.policies).toEqual({ claude: 'pace', codex: 'within' })
  expect(budgetSummary(later, BUDGET_AT + 301 * MINUTE).claude.fiveHour?.policy).toBe('pace')
})

// Advice by window: the week is the scarce budget, a 5-hour cap is recoverable after its reset.
const MOVE_FIRST = /: first move ready tasks \(no unmet dependency\) to a family with headroom whose own windows stay at or under 100%; /
const paceFiveHour = (over: Partial<UsageReadings> = {}) => budgetSummary(paceUsage(over), BUDGET_AT).claude.fiveHour

test('under pace a weekly projection over 100 advises moving ready tasks first, then cutting a tier', () => {
  const usage: UsageReadings = { statuses: {}, claude: { week: budgetWindow(95, 'week', 8640) }, policies: { claude: 'pace' } }
  const advice = budgetSummary(usage, BUDGET_AT).claude.week?.advice
  expect(advice).toMatch(/^Weekly projection over 100%/)
  expect(advice).toMatch(MOVE_FIRST)
  expect(advice).toMatch(/; then cut a tier, shrink briefs, run fewer workers in parallel\.$/)
})

test('under pace a 5-hour projection over 100 with no recorded cap advises moving first, then asking the user once', () => {
  const window = paceFiveHour()
  expect(window).toMatchObject({ verdict: 'retier', cap: null })
  expect(window?.advice).toMatch(/^5-hour projection over 100%/)
  expect(window?.advice).toMatch(MOVE_FIRST)
  expect(window?.advice).toMatch(/otherwise ask the user once how a 5-hour cap is handled/)
  expect(window?.advice).toMatch(/decide cap\.$/)
  expect(window?.advice).not.toMatch(/cut a tier/)
})

test('under pace a 5-hour projection over 100 with cap resume advises moving first, then proceeding and resuming after the reset', () => {
  const window = paceFiveHour({ caps: { claude: 'resume' } })
  expect(window).toMatchObject({ verdict: 'retier', cap: 'resume' })
  expect(window?.advice).toMatch(MOVE_FIRST)
  expect(window?.advice).toMatch(/otherwise proceed, and resume the stopped workers after the 5-hour reset/)
  expect(window?.advice).not.toMatch(/ask the user|hold costly work/)
})

test('under pace a 5-hour projection over 100 with cap hold advises moving first, then holding costly work until the reset', () => {
  const window = paceFiveHour({ caps: { claude: 'hold' } })
  expect(window).toMatchObject({ verdict: 'retier', cap: 'hold' })
  expect(window?.advice).toMatch(MOVE_FIRST)
  expect(window?.advice).toMatch(/otherwise hold costly work until the 5-hour reset/)
  expect(window?.advice).not.toMatch(/ask the user|resume the stopped workers/)
})

test('the cap rides on each family 5-hour window under every policy, never on the week', () => {
  const usage = askUsage({ caps: { claude: 'hold' }, codex: { fiveHour: budgetWindow(), week: budgetWindow(20, 'week') } })
  const summary = budgetSummary(usage, BUDGET_AT)
  expect(summary.claude.fiveHour).toMatchObject({ policy: 'within', verdict: 'ask', cap: 'hold' })
  expect(summary.claude.fiveHour?.advice).toBeUndefined()
  expect(summary.codex.fiveHour?.cap).toBeNull()
  expect('cap' in summary.claude.week!).toBe(false)
  expect('cap' in summary.codex.week!).toBe(false)
})

test('the decide tool records the user cap from their words, alone, and it persists across a reset', async ($, on) => {
  const { state } = budgetEngine(on)
  await start($)
  state.seed('usage', paceUsage())
  say('If Claude hits the five-hour limit, just pick it up again after the reset.')
  expect((await decideWith($, { family: 'claude', cap: 'resume', answer: 'pick it up again after the reset' })).result).toBe('ok: Claude 5h cap resume')
  expect(state.usage().caps).toEqual({ claude: 'resume' })
  expect(state.usage().decisions).toBeUndefined()
  expect(state.usage().policies).toEqual({ claude: 'pace' })
  expect(budgetSummary(state.usage(), BUDGET_AT).claude.fiveHour?.cap).toBe('resume')
  const later = recordPlanUsage(state.usage(), 'claude', { fiveHour: budgetWindow(5, 'fiveHour', 10) }, BUDGET_AT + 301 * MINUTE)
  expect(later.caps).toEqual({ claude: 'resume' })
  expect(budgetSummary(later, BUDGET_AT + 301 * MINUTE).claude.fiveHour?.cap).toBe('resume')
})

test('the decide tool refuses a cap mixed with tier or policy, an unknown cap, no family, or words the user never said', async ($, on) => {
  const { state } = budgetEngine(on)
  await start($)
  state.seed('usage', paceUsage())
  say('Hold costly work until it resets.')
  const answer = 'hold costly work'
  expect((await decideWith($, { family: 'claude', cap: 'hold', tier: 'fable', answer })).deny).toBe('cap is recorded alone, never with tier or policy')
  expect((await decideWith($, { family: 'claude', cap: 'hold', policy: 'pace', answer })).deny).toBe('cap is recorded alone, never with tier or policy')
  expect((await decideWith($, { family: 'claude', cap: 'later', answer })).deny).toBe('cap must be resume or hold')
  expect((await decideWith($, { cap: 'hold', answer })).deny).toBe('family must be claude or codex')
  expect((await decideWith($, { family: 'claude', cap: 'hold', answer: 'resume them' })).deny).toContain('quote')
  expect((await decideWith($, { family: 'claude', cap: 'hold', answer, agentId: 'w1' })).result).toMatch(/^ignored/)
  expect(state.usage().caps).toBeUndefined()
  expect(state.usage().topTiers).toBeUndefined()
  expect((await decideWith($, { family: 'codex', cap: 'hold', answer })).result).toBe('ok: Codex 5h cap hold')
  expect(state.usage().caps).toEqual({ codex: 'hold' })
})

// The recorded cap, shown: after the family's policy in /savvy-budget, and in the plan tile title.

test('/savvy-budget lists a recorded 5-hour cap after its family policy, and nothing for a family without one', async ($, on) => {
  const { state } = budgetEngine(on)
  await start($)
  expect(await budgetCommand($)).toMatchObject({ text: 'Budget: Claude pace · Codex pace.' })
  state.seed('usage', paceUsage({ caps: { claude: 'resume' } }))
  expect(await budgetCommand($)).toMatchObject({ text: 'Budget: Claude pace, 5h resume · Codex pace.' })
  expect(await budgetCommand($, 'codex full')).toMatchObject({ text: 'Budget: Claude pace, 5h resume · Codex full.' })
  state.seed('usage', paceUsage({ caps: { codex: 'hold' } }))
  expect(await budgetCommand($)).toMatchObject({ text: 'Budget: Claude pace · Codex pace, 5h hold.' })
})

test('in Italian /savvy-budget lists the 5-hour cap as riprendi or attendi', { options: { language: 'it' } }, async ($, on) => {
  const { state } = budgetEngine(on)
  await start($)
  expect(await budgetCommand($)).toMatchObject({ text: 'Budget: Claude ritmo · Codex ritmo.' })
  state.seed('usage', paceUsage({ caps: { claude: 'resume', codex: 'hold' } }))
  expect(await budgetCommand($)).toMatchObject({ text: 'Budget: Claude ritmo, 5h riprendi · Codex ritmo, 5h attendi.' })
  expect(await budgetCommand($, 'codex pieno')).toMatchObject({ text: 'Budget: Claude ritmo, 5h riprendi · Codex pieno, 5h attendi.' })
})

const CAP_PLAN: PlanUsage = { fiveHour: budgetWindow(36) }
const capTile = (width: number, name: string, options: Parameters<typeof planTile>[8]) =>
  planTile(0, 0, width, name, CAP_PLAN, '#000', BUDGET_AT, BUDGET_AT, { ...BUDGET_FORMAT, ...options })

test('a wide plan tile writes the 5-hour cap out after the policy', () => {
  expect(capTile(300, 'Claude', { policy: 'pace', cap: 'resume' })).toContain('>Claude · plan · pace · 5h resume<')
  expect(capTile(300, 'Codex', { policy: 'within', cap: 'hold' })).toContain('>Codex · plan · within · 5h hold<')
  expect(capTile(300, 'Claude', { policy: 'pace', cap: 'resume', lang: 'it' })).toContain('>Claude · piano · ritmo · 5h riprendi<')
  expect(capTile(300, 'Codex', { policy: 'pace', cap: 'hold', lang: 'it' })).toContain('>Codex · piano · ritmo · 5h attendi<')
})

// 177 is a two-column tile at the narrowest two-column panel (360): the written-out cap needs about 200.
test('a narrow plan tile shows the 5-hour cap as its symbol', () => {
  expect(capTile(177, 'Claude', { policy: 'within', cap: 'resume' })).toContain('>Claude · plan · within · 5h ⏵<')
  expect(capTile(177, 'Codex', { policy: 'within', cap: 'hold' })).toContain('>Codex · plan · within · 5h ⏸<')
  expect(capTile(177, 'Claude', { policy: 'within', cap: 'resume', lang: 'it' })).toContain('>Claude · piano · entro · 5h ⏵<')
})

// At 150 even 'Claude · plan · pace · 5h ⏵' (about 160) does not fit.
test('a plan tile too narrow for the cap symbol keeps the title it has without a cap', () => {
  const capped = capTile(150, 'Claude', { policy: 'pace', cap: 'hold' })
  expect(capped).toContain('>Claude · plan · pace<')
  expect(capped).not.toContain('⏸')
  expect(capped).toBe(capTile(150, 'Claude', { policy: 'pace' }))
})

test('a plan tile with no recorded cap keeps its title unchanged', () => {
  for (const cap of [null, undefined]) {
    const tile = capTile(300, 'Claude', { policy: 'pace', cap })
    expect(tile).toContain('>Claude · plan · pace<')
    expect(tile).not.toContain('· 5h ')
  }
})

// The pane draws '7d  20%  ↻ Mon 00:00 · 2m ago' 165 pixels wide (getComputedTextLength, SF Pro Text 11 px, value
// at weight 600): past the 159 of a 177 tile's meter. At 197 the meter is 179 long and the same row fits.
const ROW_PLAN: PlanUsage = { fiveHour: budgetWindow(36), week: budgetWindow(20, 'week') }
const rowTile = (width: number, lang: 'en' | 'it') =>
  planTile(0, 0, width, 'Codex', ROW_PLAN, '#000', BUDGET_AT, BUDGET_AT - 2 * MINUTE, { ...BUDGET_FORMAT, lang, locale: lang === 'it' ? 'it-IT' : 'en-GB' })

test('on a narrow tile the week reset gives way before the row runs past its meter, and the reading age stays', () => {
  const tile = rowTile(177, 'en')
  expect(tile).not.toContain('↻ Mon 00:00')
  expect(tile).toContain('>7d  20%<tspan class="s" font-weight="400"> · 2m ago</tspan>')
  expect(tile).toContain('>5h  36%  ↻ 14:30<tspan class="s" font-weight="400"> · 2m ago</tspan>')
})

test('in Italian the narrow tile drops the week reset as well, keeping the reading age', () => {
  const tile = rowTile(177, 'it')
  expect(tile).not.toContain('↻ lun 00:00')
  expect(tile).toContain('>7g  20%<tspan class="s" font-weight="400"> · 2 min fa</tspan>')
})

test('a tile whose meter holds the whole week row keeps its reset', () => {
  expect(rowTile(197, 'en')).toContain('>7d  20%  ↻ Mon 00:00<tspan class="s" font-weight="400"> · 2m ago</tspan>')
})

test('the panel header passes each family cap to its plan tile', async ($, on) => {
  const { state } = budgetEngine(on)
  await start($)
  state.seed('usage', paceUsage({ claudeReadAt: BUDGET_AT, caps: { claude: 'resume' } }))
  expect((await headerOf($)).source).toContain('>Claude · plan · pace · 5h resume<')
})

test('under pace the top-tier gate still refuses Fable without its own yes', async ($, on) => {
  const { seed } = topGated($, on)
  await start($)
  seed({ policies: { claude: 'pace' } })
  expect((await launch($, 'plan', { subagent_type: 'savvy-flow:savvy-fable' })).deny).toContain('PLANS only')
  expect(topTierGate('savvy-fable', paceUsage())).toContain('PLANS only')
})

// A family nobody set is on pace: the user never has to type /savvy-budget.

test('a family with no stored policy is on pace: the gate lets a costly tier through a projection over 100', () => {
  const unset: UsageReadings = { statuses: {}, claude: { fiveHour: budgetWindow(), week: budgetWindow(20, 'week') } }
  expect(unset.policies).toBeUndefined()
  expect(budgetSummary(unset, BUDGET_AT).claude.fiveHour).toMatchObject({ policy: 'pace', verdict: 'retier' })
  for (const tier of ['savvy-heavy', 'savvy-careful', 'savvy-flow:savvy-heavy']) {
    expect(budgetGate(tier, unset, {}, BUDGET_AT)).toBeUndefined()
  }
})

test('a policy the user stored as within still refuses, and /savvy-budget within opts back into asking', async ($, on) => {
  const within = askUsage({ policies: { claude: 'within' } })
  expect(budgetSummary(within, BUDGET_AT).claude.fiveHour).toMatchObject({ policy: 'within', verdict: 'ask' })
  expect(budgetGate('savvy-heavy', within, {}, BUDGET_AT)).toContain('/savvy-budget claude once')
  const { state } = budgetEngine(on)
  await start($)
  expect(await budgetCommand($)).toMatchObject({ text: 'Budget: Claude pace · Codex pace.' })
  expect(await budgetCommand($, 'claude within')).toMatchObject({ text: 'Budget: Claude within · Codex pace.' })
  expect(state.usage().policies).toEqual({ claude: 'within' })
})

// ---------------------------------------------------------------------------
// The Tools tier: in the plan, the panel and the estimates like the other Claude tiers, and not a gated one.

test('a planned Tools task has its own color and label, under the costume of the tier on its model', { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  await plan($, [{ title: 'capture the page', tier: 'savvy-tools' }, { title: 'second capture', tier: 'tools', effort: 'high' }])
  expect(state.flow()?.tasks.map(t => t.tier)).toEqual(['tools', 'tools'])
  const { rows: [first, second] } = await panelOf($)
  expect(first).toContain('<tspan fill="#C46686">tools</tspan>')
  expect(first).toContain('Sonnet · medium')
  expect(first).toContain('class="c-medium"')
  expect(second).toContain('Sonnet · high')
})

test('the progress tool takes the tools tier', async ($, on) => {
  const { registered } = engine(on, { infos: [] })
  await start($)
  const schema = registered.find(t => t.name === 'progress')?.inputSchema as { properties: { tasks: { items: { properties: { tier: { enum: string[] } } } } } }
  expect(schema.properties.tasks.items.properties.tier.enum).toEqual(expect.arrayContaining(['fable', 'heavy', 'careful', 'medium', 'light', 'tools', 'other']))
})

test("every theme, and the classic set, draws the Tools figure in Medium's costume, in its own color", () => {
  const faults: string[] = []
  for (const [theme, dress] of [['classic', null] as const, ...Object.entries(DRESSES)]) {
    const cls = dress ? `c-${dress.prefix}-medium` : 'c-medium'
    if (!figureSvg('tools', dress).includes(`class="${cls}`)) faults.push(`${theme}: not dressed as medium`)
  }
  expect(faults).toEqual([])
  expect(figureSvg('tools', null)).toContain('fill="#C46686"')
})

test('a planned Tools task learns the version of its model alias', () => {
  expect(plannedModel({ title: 'capture', tier: 'tools', after: [] }, { codex: {}, claude: { sonnet: 'Sonnet 5.5' } })).toBe('Sonnet 5.5 · medium')
})

test('the Tools tier has a record of its own on the estimates line', async ($, on) => {
  const { state } = budgetEngine(on)
  await start($)
  state.seed('runs', { tools: [priced({ usd: 2 })] })
  expect((await readBudget($)).result).toContain('estimates: tools 1 task 100% first $2 14m')
})

test('the Tools tier is held by neither the budget gate nor the top-tier gate', () => {
  expect(budgetGate('savvy-flow:savvy-tools', askUsage(), {}, BUDGET_AT)).toBeUndefined()
  expect(topTierGate('savvy-flow:savvy-tools', { statuses: {} })).toBeUndefined()
})

test('a plan and a run stored before the Tools tier draw without a fault', { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = engine(on, { infos: [] })
  state.seed(FLOW, flowOf({ tasks: [{ title: 'old capture', tier: 'other', after: [], agent: 'savvy-flow:savvy-tools' }, { title: 'odd', tier: 'vanished', after: [] }] }))
  state.seed(AGENTS, [run('past', { type: 'savvy-flow:savvy-tools', status: 'done', endedAt: 5 })])
  await start($)
  const { terminal } = await panelOf($)
  expect(terminal).toContain('old capture')
  expect(terminal).toContain('odd')
  expect(terminal).toContain('task past')
})

// ---------------------------------------------------------------------------
// The routing card: the skill's routing rules, given again with every plan and after a compaction or a resume.

const CARD = 'routing: re-tier each open task'
const send = ($: Engine, input: Record<string, unknown>) => $.tool.call({ tool: 'mcp__savvy-progress__progress', ...input })

test('a call that sets tasks ends with the routing card, short, after the budget line', async ($, on) => {
  engine(on, { infos: [] })
  await start($)
  const result = String((await plan($, [{ title: 'build', tier: 'careful' }])).result)
  const lines = result.split('\n')
  expect(lines[0]).toContain('ok:')
  expect(lines[1]).toContain('budget: ')
  const card = result.slice(result.indexOf(CARD))
  expect(card.split('\n').length).toBeLessThanOrEqual(8)
  expect(card.length).toBeLessThanOrEqual(700)
  expect(card).toContain('- Tools')
  expect(card).toContain('judging images')
  // The other families keep their tier twins on the card, so a resumed plan does not drift back to Claude alone.
  expect(card).toContain('Sol = Careful-Heavy')
})

test('the routing card speaks the panel language, within the same bound', { options: { language: 'it' } }, async ($, on) => {
  engine(on, { infos: [] })
  await start($)
  const result = String((await plan($, [{ title: 'build', tier: 'careful' }])).result)
  const card = result.slice(result.indexOf('instradamento:'))
  expect(card).toContain('- Tools')
  expect(card.split('\n').length).toBeLessThanOrEqual(8)
  expect(card.length).toBeLessThanOrEqual(700)
})

test('a call without tasks, with none left, or that finishes the flow carries no routing card', async ($, on) => {
  engine(on, { infos: [] })
  await start($)
  const open = [{ title: 'build', tier: 'careful' }]
  await plan($, open)
  expect((await send($, { done: 1, phase: 'review' })).result).not.toContain(CARD)
  expect((await send($, { tasks: [], total: 1, done: 1 })).result).not.toContain(CARD)
  expect((await send($, { tasks: open, finished: true })).result).not.toContain(CARD)
})

test('a worker that calls progress gets no routing card', async ($, on) => {
  engine(on, { infos: [] })
  await start($)
  const refused = await send($, { agentId: 'w1', title: 'mine', tasks: [{ title: 'x', tier: 'light' }] })
  expect(refused.result).toBe('ignored: only the main session reports the flow')
})

test('after a compaction or a resume the open plan brings the routing card back, beside what other hooks add', async ($, on) => {
  engine(on, { infos: [] })
  on('classic.SessionStart', () => ({ additionalContext: ['theirs'] }))
  await start($)
  await plan($, [{ title: 'build', tier: 'careful' }])
  for (const source of ['compact', 'resume'] as const) {
    const { additionalContext } = await $.classic.SessionStart({ source })
    expect(additionalContext?.[0]).toBe('theirs')
    expect(additionalContext?.[1]).toContain(CARD)
    expect(additionalContext).toHaveLength(2)
  }
})

test('the routing card stays away at a fresh start, in a subagent, and while no plan is open', async ($, on) => {
  engine(on, { infos: [] })
  on('classic.SessionStart', () => ({}))
  await start($)
  expect((await $.classic.SessionStart({ source: 'compact' })).additionalContext).toBeUndefined()
  await plan($, [{ title: 'build', tier: 'careful' }])
  for (const source of ['startup', 'clear'] as const) expect((await $.classic.SessionStart({ source })).additionalContext).toBeUndefined()
  expect((await $.classic.SessionStart({ source: 'compact', agent_id: 'w1' })).additionalContext).toBeUndefined()
  await send($, { finished: true, standing: false })
  expect((await $.classic.SessionStart({ source: 'compact' })).additionalContext).toBeUndefined()
})

// ---------------------------------------------------------------------------
// The fit gate: a ready procedure run through a connected tool is Tools work. The briefs are invented.

const RECIPE = 'Run the ready procedure in docs/capture.md through the browser tools: the five pages, the steps in order. Return the files.'
const WHY = `${RECIPE}\nwhy-not-tools: the procedure broke last time and its cause is unknown`

test('the fit gate refuses a ready run on a costly Claude tier, names the rule and the way through', () => {
  for (const tier of ['heavy', 'careful', 'fable']) {
    const refusal = fitGate(`savvy-flow:savvy-${tier}`, 'Shoot the settings pages', RECIPE)
    expect(refusal).toContain('Fit gate')
    expect(refusal).toContain('Connected tools')
    expect(refusal).toContain('Relaunch it as savvy-tools')
    expect(refusal).toContain(`savvy-${tier} after all`)
    expect(refusal).toContain('why-not-tools: <reason>')
  }
  expect(fitGate('savvy-careful', 'Shoot the settings pages', RECIPE, 'it')).toContain('Blocco di idoneità')
  expect(fitGate('savvy-careful-lean', 'Shoot the settings pages', RECIPE)).toBe(fitGate('savvy-careful', 'Shoot the settings pages', RECIPE))
})

test('the fit gate reads the run in the title however it is worded, and the tool and the procedure in the prompt', () => {
  const RUNS: [string, string][] = [
    ['Capture the checkout flow', 'Follow the steps of the last capture in the simulator, views unchanged.'],
    ['Photograph the second lamp model', 'Same scripts as for the first; the editor is driven through mcp__scene__run.'],
    ['Report pages: export and screenshots', 'The recipe is in RECIPE.md. Drive the app with its MCP tools.'],
    ['Re-export the icons', 'Everything is prepared: run the export on the device and list the files.'],
    ['Screenshots of the new theme', 'Repeat the previous capture in the browser with the theme switched.'],
  ]
  for (const [title, prompt] of RUNS) expect([title, fitGate('savvy-careful', title, prompt) !== undefined]).toEqual([title, true])
})

test('the fit gate lets genuine work through', () => {
  const WORK: [string, string][] = [
    // A build whose brief ends in an export, or quotes the procedure for later.
    ['New checkout layout', `Build the new layout, then export it. ${RECIPE}`],
    ['Build and export the icon set', RECIPE],
    ['Fix the flicker, capture', RECIPE],
    ['Capture flicker probe', RECIPE],
    ['Compose the page and capture it', RECIPE],
    ['Add a screenshot button', RECIPE],
    ['Tools tier in the panel', RECIPE],
    // A run with no connected tool, and a run in one with no procedure to repeat.
    ['Export the parser module', 'Follow the same steps as the lexer module: move it, export it, run the tests.'],
    ['Capture the empty state', 'Open the browser, work out how to reach the empty state, and explain why it differs.'],
    // Features whose title is a run's word; the worker's progress tool, in every brief, is no connected tool.
    ['Export orders to CSV', 'Report with mcp__savvy-progress__step. Follow the steps of the import module and run its tests.'],
    ['Record login attempts', 'Call `mcp__savvy-progress__step` first. Same method as the audit log; the tests run in CI.'],
    ['Capture webhook payloads', 'Get the endpoint ready for review. The list is read in the browser.'],
    // A title that only resembles a run.
    ['Exporter crash on empty input', RECIPE],
    ['Recorder rewrite', RECIPE],
  ]
  for (const [title, prompt] of WORK) expect([title, fitGate('savvy-careful', title, prompt)]).toEqual([title, undefined])
})

test('a why-not-tools line with a reason opens the fit gate, and an empty or placeholder one does not', () => {
  for (const line of ['why-not-tools: new camera, no recipe yet', '- Why-Not-Tools: diagnosis first', '  why-not-tools: "broken"']) {
    expect([line, fitGate('savvy-heavy', 'Shoot the pages', `${RECIPE}\n${line}`)]).toEqual([line, undefined])
  }
  for (const line of ['why-not-tools:', 'why-not-tools:   ', 'why-not-tools: <reason>', 'why-not-tools: -', 'say why-not-tools: in a line']) {
    expect([line, fitGate('savvy-heavy', 'Shoot the pages', `${line}\n${RECIPE}`) !== undefined]).toEqual([line, true])
  }
})

test('the fit gate leaves the other tiers, families and agents alone', () => {
  for (const type of ['savvy-tools', 'savvy-flow:savvy-tools', 'savvy-medium', 'savvy-light', 'savvy-codex-sol', 'savvy-codex-astra', 'Explore', 'general-purpose', 'heavy']) {
    expect([type, fitGate(type, 'Shoot the settings pages', RECIPE)]).toEqual([type, undefined])
  }
})

test('the fit gate opens on missing or unreadable text', () => {
  const CALLS: [unknown, unknown, unknown][] = [
    ['savvy-careful', undefined, RECIPE], ['savvy-careful', 'Shoot the pages', undefined], ['savvy-careful', 'Shoot the pages', ''],
    ['savvy-careful', '', RECIPE], ['savvy-careful', 7, RECIPE], ['savvy-careful', 'Shoot the pages', { text: RECIPE }],
    [undefined, 'Shoot the pages', RECIPE], [null, null, null],
  ]
  for (const call of CALLS) expect(fitGate(...call)).toBeUndefined()
})

test('a launch the fit gate refuses starts nothing and leaves the bar where it was; with the line it passes', async ($, on) => {
  const state = planned($, on)
  await start($)
  await plan($, [{ title: 'Shoot the pages', tier: 'careful' }])
  const before = state.flow()
  const writes = state.written.length
  const refused = await launch($, 'Shoot the pages', { ...careful, prompt: RECIPE })
  expect(refused.deny).toContain('Fit gate')
  expect(state.agents()).toEqual([])
  expect(state.flow()).toEqual(before)
  expect(state.written.slice(writes)).toEqual([])
  expect((await launch($, 'Shoot the pages', { ...careful, prompt: WHY })).deny).toBeUndefined()
  expect(state.agents().map(a => a.description)).toEqual(['Shoot the pages'])
})

test('the same brief relaunched as Tools passes at once', async ($, on) => {
  const state = planned($, on)
  await start($)
  await plan($, [{ title: 'Shoot the pages', tier: 'tools' }])
  expect((await launch($, 'Shoot the pages', { ...careful, prompt: RECIPE })).deny).toContain('Fit gate')
  expect((await launch($, 'Shoot the pages', { subagent_type: 'savvy-flow:savvy-tools', prompt: RECIPE })).deny).toBeUndefined()
  expect(state.agents().map(a => a.type)).toEqual(['savvy-flow:savvy-tools'])
})

test('the plan gate and the budget gate answer before the fit gate, and its line opens neither', async ($, on) => {
  const { state, seed } = gatedLaunch($, on, askUsage())
  await start($)
  await plan($, [{ title: 'Shoot the pages', tier: 'careful' }])
  expect((await launch($, 'Shoot other pages', { ...careful, prompt: WHY })).deny).toContain('Plan gate')
  seed()
  expect((await launch($, 'Shoot the pages', { ...careful, prompt: WHY })).deny).toContain('Budget gate')
  expect(state.agents()).toEqual([])
})

test("a fit refusal spends no use of a top tier's yes", async ($, on) => {
  const { state } = topGated($, on)
  await start($)
  state.seed('usage', { statuses: {}, topTiers: { fable: { at: 0, words: 'yes', uses: 1 } } })
  expect((await launch($, 'Shoot the pages', { prompt: RECIPE })).deny).toContain('Fit gate')
  expect(state.usage().topTiers?.fable?.uses).toBe(1)
})

test('a SendMessage resume of a worker is not held by the fit gate', async ($, on) => {
  const state = planned($, on)
  on('tool.call', { tool: 'SendMessage' }, () => ({ result: { success: true } }))
  await start($)
  state.seed(AGENTS, [run('w1', { status: 'done' })])
  const resumed = await $.tool.call({ tool: 'SendMessage', tool_use_id: 'send-w1', to: 'w1', summary: 'Shoot the pages', message: RECIPE })
  expect(resumed.deny).toBeUndefined()
})


// ---------------------------------------------------------------------------
// A worker's count left open: asked once at its stop, and drawn apart from work under way and work done.

const stopping = ($: Engine, agentId: string, over: Record<string, unknown> = {}) =>
  $.classic.SubagentStop({ agent_id: agentId, agent_type: 'savvy-flow:savvy-medium', agent_transcript_path: '', stop_hook_active: false, ...over })

test('a worker stopping with its count open is asked once to close it and give its report again', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  on('classic.SubagentStop', () => ({}))
  await start($)
  await spawn($, 'w1', 'savvy-flow:savvy-medium')
  await stepped($, 'w1', { done: 0, total: 5 })
  await stepped($, 'w1', { done: 3, note: 'NativeAOT pre-check' })

  const asked = await stopping($, 'w1')
  expect(asked.block).toContain('3/5')
  expect(asked.block).toContain('done: 5')
  expect(asked.block).toContain('skipped')
  expect(asked.block).toContain('final report again, in full and unchanged')
  expect(byId(state.agents(), 'w1')?.isCountNudged).toBe(true)
  // Asked once: a worker that stops again with the count still open is let go.
  expect((await stopping($, 'w1')).block).toBeUndefined()
})

test('the ask speaks Italian with the language option on it', { options: { language: 'it' } }, async ($, on) => {
  engine(on, { infos: [] }, 0)
  on('classic.SubagentStop', () => ({}))
  await start($)
  await spawn($, 'w1', 'savvy-flow:savvy-medium')
  await stepped($, 'w1', { done: 3, total: 5 })
  const { block } = await stopping($, 'w1')
  expect(block).toContain('segna ancora 3/5')
  expect(block).toContain('done: 5')
})

test('no ask while the host continues from a stop hook, with the count closed or never declared, or after a hand-back', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  on('classic.SubagentStop', () => ({}))
  handingBack(on)
  await start($)
  for (const id of ['open', 'closed', 'silent']) await spawn($, id, 'savvy-flow:savvy-medium')
  await stepped($, 'open', { done: 3, total: 5 })
  await stepped($, 'closed', { done: 5, total: 5, skipped: 1 })

  // stop_hook_active: the host is already continuing the worker from a stop hook, so an ask could loop.
  expect((await stopping($, 'open', { stop_hook_active: true })).block).toBeUndefined()
  expect(byId(state.agents(), 'open')?.isCountNudged).toBeUndefined()
  expect((await stopping($, 'closed')).block).toBeUndefined()
  expect((await stopping($, 'silent')).block).toBeUndefined()
  expect((await stopping($, 'nobody')).block).toBeUndefined()
  expect(byId(state.agents(), 'closed')?.isCountNudged).toBeUndefined()

  state.seed(AGENTS, [...state.agents(), run('worker', { type: 'savvy-flow:savvy-medium', stepDone: 2, stepTotal: 4 })])
  await $.tool.call(HANDBACK)
  expect(byId(state.agents(), 'worker')?.isHandedBack).toBe(true)
  expect((await stopping($, 'worker')).block).toBeUndefined()
  // The stop the host did not continue still gets its one ask.
  expect((await stopping($, 'open')).block).toContain('3/5')
})

test('a worker waiting on a command in the background keeps its count, and other workers beside it excuse nothing', async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  on('classic.SubagentStop', () => ({}))
  await start($)
  await spawn($, 'w1', 'savvy-flow:savvy-codex-sol')
  await stepped($, 'w1', { done: 1, total: 4 })

  const command = { id: 'shell-1', type: 'shell', status: 'running', description: 'codex exec' }
  const neighbour = { id: 'w2', type: 'subagent', status: 'running', description: 'Task' }
  expect((await stopping($, 'w1', { background_tasks: [neighbour, command] })).block).toBeUndefined()
  expect(byId(state.agents(), 'w1')?.isCountNudged).toBeUndefined()
  expect((await stopping($, 'w1', { background_tasks: [neighbour] })).block).toContain('1/4')
})

test('a count that names every step left undone is closed', async ($, on) => {
  engine(on, { infos: [] }, 0)
  on('classic.SubagentStop', () => ({}))
  await start($)
  await spawn($, 'w1', 'savvy-flow:savvy-medium')
  await stepped($, 'w1', { done: 1, total: 4, skipped: 3 })
  expect((await stopping($, 'w1')).block).toBeUndefined()
})

test("another hook's block stands as it is and spends no ask", async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  on('classic.SubagentStop', () => ({ block: 'theirs' }))
  await start($)
  await spawn($, 'w1', 'savvy-flow:savvy-medium')
  await stepped($, 'w1', { done: 3, total: 5 })
  expect((await stopping($, 'w1')).block).toBe('theirs')
  expect(byId(state.agents(), 'w1')?.isCountNudged).toBeUndefined()
})

test('a new task on the same agent may be asked again', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  state.seed(AGENTS, [run('worker', { type: 'savvy-flow:savvy-medium', status: 'done', stepDone: 3, stepTotal: 5, isCountNudged: true })])
  answering(on)
  on('tool.call', { tool: 'SendMessage' }, () => ({ result: { success: true } }))
  on('classic.SubagentStop', () => ({}))
  await start($)
  await $.tool.call(REUSED_RELAY_SEND)
  await reusedStep($)
  expect(byId(state.agents(), 'worker')?.isCountNudged).toBeUndefined()
  await stepped($, 'worker', { done: 1, total: 4 })
  expect((await stopping($, 'worker')).block).toContain('1/4')
})

test('a finished run with its count open reads counter not closed, in a neutral colour, apart from running and done rows', { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  const medium = { type: 'savvy-flow:savvy-medium' }
  state.seed(AGENTS, [
    run('open', { ...medium, description: 'open', status: 'done', endedAt: 0, stepDone: 3, stepTotal: 5, stepNote: 'NativeAOT pre-check' }),
    run('live', { ...medium, description: 'live', stepDone: 3, stepTotal: 5, stepNote: 'running the build' }),
    run('closed', { ...medium, description: 'closed', status: 'done', endedAt: 0, stepDone: 5, stepTotal: 5, stepNote: 'report' }),
  ])
  await start($)

  const { rows, terminal } = await panelOf($)
  const open = rows.find(r => r.includes('>open<'))!
  expect(open).toContain('<text class="s" x="42" y="49"')
  expect(open).toContain('>3/5 · counter not closed<')
  // The note of a step under way is stale once the run is over: it no longer reads as work in progress.
  expect(open).not.toContain('NativeAOT pre-check')
  // The bar keeps its partial length, drawn neutral rather than in the tier's colour.
  expect(open).toMatch(/<rect class="m" x="42" y="55" width="\d+" height="4" rx="2"\/>/)
  const live = rows.find(r => r.includes('>live<'))!
  expect(live).toContain('>3/5 · running the build<')
  expect(live).not.toContain('counter not closed')
  expect(live).not.toMatch(/<rect class="m" x="42" y="55"/)
  const closed = rows.find(r => r.includes('>closed<'))!
  expect(closed).toContain('>5/5 · report<')
  expect(closed).not.toContain('counter not closed')
  expect(terminal).toContain('3/5 · counter not closed · ')
  expect(terminal).toContain('3/5 · running the build · ')
})

test('the open count label speaks Italian, and a closing step clears it', { options: { theme: 'classic', language: 'it' } }, async ($, on) => {
  const { state } = engine(on, { infos: [] }, 0)
  state.seed(AGENTS, [run('w1', { type: 'savvy-flow:savvy-medium', description: 'w1', status: 'done', endedAt: 0, stepDone: 3, stepTotal: 5 })])
  await start($)
  expect((await panelOf($)).rows.find(r => r.includes('>w1<'))).toContain('>3/5 · contatore non chiuso<')
  await stepped($, 'w1', { done: 5, skipped: 1 })
  const row = (await panelOf($)).rows.find(r => r.includes('>w1<'))!
  expect(row).toContain('>4/5 · 1 saltato<')
  expect(row).not.toContain('contatore non chiuso')
})

test('an open count is left open only on a finished run, never on a failed or a pending one', () => {
  expect(isCountLeftOpen(run('w', { status: 'done', stepDone: 3, stepTotal: 5 }))).toBe(true)
  expect(isCountLeftOpen(run('w', { status: 'running', stepDone: 3, stepTotal: 5 }))).toBe(false)
  expect(isCountLeftOpen(run('w', { status: 'failed', stepDone: 3, stepTotal: 5 }))).toBe(false)
  expect(isCountLeftOpen(run('w', { status: 'done', pendingCompletion: true, stepDone: 3, stepTotal: 5 }))).toBe(false)
  expect(isCountLeftOpen(run('w', { status: 'done', stepDone: 5, stepTotal: 5 }))).toBe(false)
  expect(isCountLeftOpen(run('w', { status: 'done' }))).toBe(false)
})

// ---------------------------------------------------------------------------
// CS-20: the limits the panel and the budget tool show are the providers' own, and no verdict is inflated.

const HOUR = 60 * MINUTE
// The kit has no toBeCloseTo: projections are floating point, so compare to a millionth.
const expectNear = (actual: number | null | undefined, expected: number): void =>
  expect(Math.round((actual ?? NaN) * 1e6) / 1e6).toBe(Math.round(expected * 1e6) / 1e6)
// A window that started `minutesAgo` minutes before BUDGET_AT, as a window that starts at first use does.
const freshWindow = (percentUsed: number, key: keyof PlanUsage, minutesAgo: number) => budgetWindow(percentUsed, key, minutesAgo)

test('case 2: windows eight minutes old project the pace of an hour and a day, so 10% and 3% ask nothing', () => {
  // Live 2026-11-26: 5h 10% → 502%, week 3% → 5065%, ask on the costly tiers.
  const usage: UsageReadings = { statuses: {}, policies: { codex: 'within' },
    codex: { fiveHour: freshWindow(10, 'fiveHour', 8), week: freshWindow(3, 'week', 8) } }
  const summary = budgetSummary(usage, BUDGET_AT).codex
  expect(summary.fiveHour).toMatchObject({ used: 10, verdict: 'ok', exhaustsAt: null })
  expectNear(summary.fiveHour?.projectedAtReset, 10 + 10 / 60 * 292)
  expect(summary.week).toMatchObject({ used: 3, verdict: 'ok', exhaustsAt: null })
  expectNear(summary.week?.projectedAtReset, 3 + 3 / 1440 * 10072)
  for (const type of ['savvy-flow:savvy-codex-sol', 'savvy-codex-sol']) expect(budgetGate(type, usage, {}, BUDGET_AT)).toBeUndefined()
})

test('case 3: Claude at 2% of a week begun 105 minutes ago projects 16%, not 240%', () => {
  const usage: UsageReadings = { statuses: {}, policies: { claude: 'within' },
    claude: { fiveHour: freshWindow(14, 'fiveHour', 63), week: freshWindow(2, 'week', 105) } }
  const summary = budgetSummary(usage, BUDGET_AT).claude
  expectNear(summary.week?.projectedAtReset, 2 + 2 / 1440 * (10080 - 105))
  expect(summary.week).toMatchObject({ verdict: 'ok', exhaustsAt: null, pace: 'average' })
  // The short window keeps its own pace once it is an hour old: 14% in 63 minutes is 67% at reset, as before.
  expectNear(summary.fiveHour?.projectedAtReset, 14 * 300 / 63)
  expect(budgetGate('savvy-flow:savvy-heavy', usage, {}, BUDGET_AT)).toBeUndefined()
})

test('case 3: a six-hour session of parallel workers early in the week is not run on through the nights', () => {
  let usage: UsageReadings = { statuses: {}, policies: { claude: 'within' } }
  for (let minutes = 360; minutes >= 0; minutes -= 5) {
    usage = recordPlanUsage(usage, 'claude', { week: freshWindow(8 - 8 * minutes / 360, 'week', 360) }, BUDGET_AT - minutes * MINUTE)
  }
  const week = budgetSummary(usage, BUDGET_AT).claude.week
  // Six hours of samples are no day's slope: the average over a whole day, 8% → 62%, not 8%/6h × 162h = 224%.
  expect(week).toMatchObject({ pace: 'average', verdict: 'ok' })
  expectNear(week?.projectedAtReset, 8 + 8 / 1440 * (10080 - 360))
})

test('a real overrun still asks: 40% in the first ten hours, and a day of faster spending three days in', () => {
  const early: UsageReadings = { statuses: {}, policies: { claude: 'within' }, claude: { week: freshWindow(40, 'week', 600) } }
  expect(budgetSummary(early, BUDGET_AT).claude.week).toMatchObject({ verdict: 'ask', pace: 'average' })
  expect(budgetGate('savvy-flow:savvy-heavy', early, {}, BUDGET_AT)).toContain('Budget gate')
  let usage: UsageReadings = { statuses: {}, policies: { claude: 'within' } }
  for (let hours = 22; hours >= 0; hours--) {
    usage = recordPlanUsage(usage, 'claude', { week: freshWindow(30 - 20 * hours / 22, 'week', 4320) }, BUDGET_AT - hours * HOUR)
  }
  // The day's slope, 20% in 22 hours, runs to 117% at reset; the average since the start would say 70%.
  const week = budgetSummary(usage, BUDGET_AT).claude.week
  expect(week).toMatchObject({ pace: 'recent', verdict: 'ask' })
  expectNear(week?.projectedAtReset, 30 + 20 / 22 * 96)
})

const STALE_CODEX: UsageReadings = { statuses: {}, policies: { codex: 'within' },
  // The panel's last reading, two days old: week 50% to a reset Google has since moved, the 5h window long reset.
  codex: { fiveHour: { percentUsed: 36, resetsAt: new Date(BUDGET_AT - 2 * 1440 * MINUTE + 4 * HOUR).toISOString() },
    week: { percentUsed: 98, resetsAt: new Date(BUDGET_AT + 4 * 1440 * MINUTE).toISOString() } },
  codexReadAt: BUDGET_AT - 2 * 1440 * MINUTE, codexUpdatedAt: BUDGET_AT - 2 * 1440 * MINUTE }

test('case 1: a two-day-old reading shows its age and decides nothing; a passed reset is a new window', () => {
  const summary = budgetSummary(STALE_CODEX, BUDGET_AT).codex
  expect(summary.week).toMatchObject({ used: 98, stale: true, projectedAtReset: null, verdict: 'ok',
    readAt: new Date(BUDGET_AT - 2 * 1440 * MINUTE).toISOString() })
  expect(summary.fiveHour).toMatchObject({ used: 0, resetsAt: null, stale: true, verdict: 'ok' })
  expect(budgetGate('savvy-flow:savvy-codex-sol', STALE_CODEX, {}, BUDGET_AT)).toBeUndefined()
  const tile = planTile(0, 0, 600, 'Codex', STALE_CODEX.codex, '#000', BUDGET_AT, STALE_CODEX.codexReadAt, BUDGET_FORMAT)
  expect(tile).toContain('2d ago')
  expect(tile).not.toContain('↯')
  expect(tile).not.toContain('→')
  // Half an hour is still current.
  expect(budgetSummary({ ...STALE_CODEX, codexReadAt: BUDGET_AT - 30 * MINUTE }, BUDGET_AT).codex.week?.stale).toBe(false)
})

// Case 4: the transcript an AskUserQuestion answer leaves, as Claude Code stores it.
const asked = (id: string, question: string, answer: string) => [
  { role: 'assistant' as const, text: '', toolUses: [{ tool_use_id: id, tool: 'AskUserQuestion', input: { questions: [{ question }] } }] },
  { role: 'user' as const, text: '', toolUses: [], toolResults: [{ tool_use_id: id, isError: false,
    text: `The user answered: "${question}"="${answer}". You can now continue with the user's answers in mind.`,
    result: { questions: [{ question }], answers: { [question]: answer } } }] },
]

test('case 4: an option the user picked in AskUserQuestion is their words; the question and other tool results are not', () => {
  const messages = [
    { role: 'user' as const, text: 'go on', toolUses: [] },
    ...asked('toolu_ask', 'Codex asks: say yes to keep using Sol?', 'No, use Terra'),
    { role: 'assistant' as const, text: '', toolUses: [{ tool_use_id: 'toolu_bash', tool: 'Bash', input: {} }] },
    { role: 'user' as const, text: '', toolUses: [], toolResults: [{ tool_use_id: 'toolu_bash', isError: false, text: 'yes', result: { answers: { q: 'yes' } } }] },
  ]
  expect(userWordsOf(messages as never)).toEqual(['go on', 'No, use Terra'])
})

test('case 4: decide records a yes picked in AskUserQuestion after the gate refused', async ($, on) => {
  const { state, seed } = gatedLaunch($, on, askUsage())
  await start($)
  seed()
  expect((await launch($, 'dig', { subagent_type: 'savvy-flow:savvy-heavy' })).deny).toBeDefined()
  // The model's own question holds the word yes; quoting it is refused, the user's pick is recorded.
  ;(transcript as unknown[]).push(...asked('toolu_gate', 'Claude asks: yes, go on with Heavy, or move to Medium?', 'Sì, procedi con Heavy'))
  expect((await decideWith($, { family: 'claude', answer: 'yes, go on with Heavy' })).deny).toBeDefined()
  expect((await decideWith($, { family: 'claude', answer: 'Sì, procedi con Heavy' })).result).toBe(`ok: Claude go until ${budgetWindow().resetsAt}`)
  expect(state.usage().decisions?.claude).toMatchObject({ words: 'Sì, procedi con Heavy' })
})

test('a stale window already at its limit still asks: within a window usage only grows', () => {
  const full: UsageReadings = { ...STALE_CODEX, codex: { ...STALE_CODEX.codex, week: { ...STALE_CODEX.codex!.week!, percentUsed: 100 } } }
  expect(budgetSummary(full, BUDGET_AT).codex.week).toMatchObject({ stale: true, verdict: 'ask' })
  expect(budgetGate('savvy-flow:savvy-codex-sol', full, {}, BUDGET_AT)).toContain('Budget gate')
})

// ---------------------------------------------------------------------------
// Costs from Claude Code's own ledger: an agent's total goes on over its resumes, the session's holds its agents'.

const rounded = (usd: number | undefined): number => Math.round((usd ?? Number.NaN) * 1e7) / 1e7

// The engine with a ledger: `bill` adds to an agent's total, or to the main session's own, and so to the session's.
const onLedger = ($: Engine, on: On, session = 0) => {
  const totals: Record<string, number> = {}
  const held: { session: number | undefined; isDown: boolean } = { session, isDown: false }
  const { state, clock, asks } = engine(on, { get infos() {
    if (held.isDown) throw new Error('no roster')
    return Object.entries(totals).map(([id, usd]) => ({ ...info(id, 'running'), cost: { usd } }))
  } })
  on('session.usage', () => {
    if (held.isDown) throw new Error('no usage')
    return { value: { startedAt: 0, context: { window: 1_000_000 }, rateLimits: [], ...(held.session === undefined ? {} : { cost: { usd: held.session } }) } }
  })
  const bill = (id: string | undefined, usd: number): void => {
    if (!usd) return
    if (id !== undefined) totals[id] = (totals[id] ?? 0) + usd
    if (held.session !== undefined) held.session += usd
  }
  // What the ledger is credited during the step under way.
  let due = 0
  on('turn.step', async function* (_, e) {
    bill(e.agentId, due)
    return { turnId: e.turnId, index: e.index, answer: 'said', toolUses: [], stopReason: 'end_turn' as const, usage: USAGE }
  })
  on('tool.call', { tool: 'SendMessage' }, () => ({ result: { success: true } }))
  const step = async (agentId: string | undefined, usd: number, index = 0, turnId = 't1') => {
    due = usd
    const stream = $.turn.step({ turnId, index, model: 'claude-opus-5-5', messageCount: 1, ...(agentId ? { agentId } : {}) })
    let part = await stream.next()
    while (!part.done) part = await stream.next()
    return part.value
  }
  const costs = () => [...state.past(), ...state.agents()].map(a => [a.description, rounded(a.costUsd)])
  // The tick reads the roster again every five seconds.
  const tick = () => clock.advance(6000)
  return { state, asks, totals, held, bill, step, costs, tick }
}

test("a worker's cost is its total in the ledger at each step, not a price of the list, with one more roster a step", async ($, on) => {
  const { step, costs, asks } = onLedger($, on)
  await start($)
  await spawn($, 'worker')
  const before = asks()
  await step('worker', 0.0411365)
  expect(costs()).toEqual([['worker', 0.0411365]])
  await step('worker', 0.0398764, 1)
  expect(costs()).toEqual([['worker', 0.0810129]])
  expect(asks() - before).toBe(2)
})

test('a resumed worker starts a row from the total it had, and what was billed until then is the row before', async ($, on) => {
  const { step, bill, costs } = onLedger($, on)
  await start($)
  await spawn($, 'worker')
  await step('worker', 0.0411365)
  await step('worker', 0.0398764, 1)
  bill('worker', 0.01)
  await resume($, 'Export')
  expect(costs()).toEqual([['worker', 0.0910129], ['Export', 0]])
  await step('worker', 0.02, 0, 't2')
  expect(costs()).toEqual([['worker', 0.0910129], ['Export', 0.02]])
})

test('a queued title starts its row the same way, reading the roster once in that step', async ($, on) => {
  const { step, bill, costs, asks, tick } = onLedger($, on)
  await start($)
  await spawn($, 'worker')
  await step('worker', 0.0411365)
  await $.tool.call({ tool: 'SendMessage', tool_use_id: 'send-next', to: 'worker', summary: 'Export', message: 'Next.' })
  bill('worker', 0.01)
  const before = asks()
  await step('worker', 0.02, 0, 't2')
  expect(asks() - before).toBe(1)
  await tick()
  expect(costs()).toEqual([['worker', 0.0511365], ['Export', 0.02]])
  await step('worker', 0.03, 1, 't2')
  expect(costs()).toEqual([['worker', 0.0511365], ['Export', 0.05]])
})

test("an advisor's call billed between two steps is in the worker's cost, before the next step too", async ($, on) => {
  const { step, bill, costs, tick } = onLedger($, on)
  await start($)
  await spawn($, 'worker')
  await step('worker', 0.04)
  bill('worker', 1.5)
  await tick()
  expect(costs()).toEqual([['worker', 1.54]])
  await step('worker', 0.06, 1)
  expect(costs()).toEqual([['worker', 1.6]])
})

test("a worker's cost goes on from what it was when the ledger begins again", async ($, on) => {
  const { step, costs, totals } = onLedger($, on)
  await start($)
  await spawn($, 'worker')
  await step('worker', 2)
  totals.worker = 0
  await step('worker', 0.5, 1)
  expect(costs()).toEqual([['worker', 2.5]])
})

test('a worker that left the list keeps its last reading, and its next row starts from it', async ($, on) => {
  const { step, costs, totals } = onLedger($, on)
  await start($)
  await spawn($, 'worker')
  await step('worker', 2)
  delete totals.worker
  await step('worker', 0, 1)
  await resume($, 'Export')
  expect(costs()).toEqual([['worker', 2], ['Export', 0]])
  totals.worker = 2
  await step('worker', 0.5, 0, 't2')
  expect(costs()).toEqual([['worker', 2], ['Export', 0.5]])
})

test('a worker the ledger does not hold goes by the list, and wholly by the ledger from its first answer', async ($, on) => {
  const { step, costs, totals } = onLedger($, on)
  await start($)
  await spawn($, 'worker')
  await step('worker', 0)
  await step('worker', 0, 1)
  expect(costs()).toEqual([['worker', rounded(2 * costOf('claude-opus-5-5', USAGE))]])
  totals.worker = 0.7
  await step('worker', 0.1, 2)
  expect(costs()).toEqual([['worker', 0.8]])
})

test("the session's spend follows its ledger: the main session once, its workers in it, an advisor's call with the next step", async ($, on) => {
  const { state, step, bill } = onLedger($, on, 192.9115142)
  await start($)
  await spawn($, 'worker')
  await step(undefined, 0.1713128)
  expect(rounded(state.usage().spentUsd?.claude)).toBe(0.1713128)
  await step('worker', 0.0398764)
  expect(rounded(state.usage().spentUsd?.claude)).toBe(0.2111892)
  bill(undefined, 1.5)
  await step(undefined, 0.0642736, 1)
  expect(rounded(state.usage().spentUsd?.claude)).toBe(1.7754628)
})

test('a session ledger that begins again adds what it holds since', async ($, on) => {
  const { state, step, held } = onLedger($, on, 50)
  await start($)
  await step(undefined, 1)
  held.session = 0
  await step(undefined, 0.5, 1)
  expect(state.usage().spentUsd?.claude).toBe(1.5)
})

test("an entry's cost holds the orchestrator, its advisor and the workers, each once", async ($, on) => {
  const { step, bill } = onLedger($, on, 20)
  disk(on, { [`${ROOT}/${REGISTER}`]: cardOf('BKLG-012', '1 h · $3') })
  await start($)
  await progress($, { title: 'Orders', total: 1, entry: { id: 'BKLG-012', phase: 'P1' } })
  await step(undefined, 1)
  await spawn($, 'worker')
  await step('worker', 2)
  // Billed after the last step: the call that closes the flow reads the ledger itself.
  bill(undefined, 4)
  expect(spentLines(await progress($, { finished: true })).join()).toContain('$10"')
})

test("a flow keeps the money as it stood at its start and at its end, from which the orchestrator's part is told", async ($, on) => {
  const { state, step } = onLedger($, on, 20)
  await start($)
  await spawn($, 'worker')
  await step('worker', 1)
  await step(undefined, 5)
  await progress($, { title: 'Orders', total: 1 })
  expect((state.valueOf('course') as FlowCourse).spentBefore).toEqual({ sessionUsd: 6, workersUsd: 1 })

  await step('worker', 2, 1)
  await resume($, 'Export')
  await step('worker', 0.5, 0, 't2')
  await step(undefined, 3, 1)
  await progress($, { done: 1, finished: true })
  await step(undefined, 7, 2)
  const { spentBefore, spentAtEnd } = state.valueOf('course') as FlowCourse
  expect(orchestratorCost(spentBefore, spentAtEnd)).toBe(3)
})

test('a flow of a host with no ledger keeps no such start', async ($, on) => {
  const { state, held } = onLedger($, on)
  held.session = undefined
  await start($)
  await progress($, { title: 'Orders', total: 1 })
  expect(state.valueOf('course')).toEqual({ rounds: [] })
})

test('a roster and a usage that fail leave the step its result and its price by the list', async ($, on) => {
  const { state, held, step } = onLedger($, on)
  await start($)
  await spawn($, 'worker')
  held.isDown = true
  expect(await step('worker', 9)).toMatchObject({ answer: 'said', usage: USAGE })
  expect(byId(state.agents(), 'worker')).toMatchObject({ costUsd: costOf('claude-opus-5-5', USAGE), steps: 1 })
  expect((await progress($, { title: 'Orders', total: 1 }))).toMatch(/^ok: /)
})

// ---------------------------------------------------------------------------
// The history: a reused worker's finished tasks stay finished, and their cost stays counted.

const THREE_TASKS = flowOf({ total: 3, tasks: [
  { title: 'API orders', tier: 'careful', after: [] },
  { title: 'Export', tier: 'careful', after: [1] },
  { title: 'Guide', tier: 'light', after: [2] },
] })
const FIRST_DONE = { description: 'API orders', status: 'done', startedAt: 1000, endedAt: 5000, steps: 3, tokens: 1000, contextTokens: 1000, costUsd: 2.4 } as const

// A worker reused through SendMessage: by the loop's next turn, or by an agent.spawn that resumes it.
const REUSES = { turn: (_: Engine) => Promise.resolve(), spawn: async ($: Engine) => { await resume($) } }

const reusing = async ($: Engine, on: On, over: { rows?: AgentRun[]; flow?: Flow | null; summary?: string; by?: keyof typeof REUSES; infos?: AgentInfo[]; plan?: Flow['tasks'] } = {}) => {
  const { state } = engine(on, { infos: over.infos ?? [] })
  const by = over.by ?? 'turn'
  // A turn that reports no usage: every amount in the totals is the seeded row's.
  on('turn.step', async function* ($, e) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage: null }
  })
  on('tool.call', { tool: 'SendMessage' }, async () => {
    await REUSES[by]($)
    return { result: { success: true } }
  })
  state.seed(AGENTS, over.rows ?? [run('worker', FIRST_DONE)])
  if (over.flow !== null) state.seed(FLOW, over.flow ?? THREE_TASKS)
  await start($)
  if (over.flow !== null) state.seed(FLOW, over.flow ?? THREE_TASKS)
  if (over.plan) state.seed('plan', over.plan)
  await $.tool.call({ tool: 'SendMessage', tool_use_id: 'send-next', to: 'worker', summary: over.summary ?? 'Export', message: 'Next.' })
  if (by === 'turn') await reusedStep($)
  // The next copy of the panel holds the live values: drop the one taken before.
  state.seed('shown', null)
  return state
}

const barCount = async ($: Engine): Promise<string> => {
  const ui = await $.ui.mount({ plugin: 'savvy-progress', component: 'AbovePrompt', surface: 'desktop', props: ABOVE_PROMPT })
  const [count] = await ui.findAll({ type: 'Button', text: '×' })
  await ui.unmount()
  return String(count?.props.label)
}

for (const by of ['turn', 'spawn'] as const) {
  test(`a worker reused on the next task leaves the first one finished and its cost counted (${by})`, async ($, on) => {
    const state = await reusing($, on, { by })
    expect(state.agents().map(a => [a.description, a.round, a.costUsd])).toEqual([['Export', 1, 0]])
    expect(state.past().map(a => [a.description, a.status, a.costUsd, a.endedAt, a.isTask])).toEqual([['API orders', 'done', 2.4, 5000, true]])
    const { terminal, rows } = await panelOf($)
    expect(terminal).toContain('Claude $2.40')
    expect(rows.map(r => ['API orders', 'Export', 'Guide'].filter(t => r.includes(t)))).toEqual([['Export'], ['API orders'], ['Guide']])
    expect(await barCount($)).toBe('×3')
  })

  test(`a follow-up on a plan task keeps the task's title, adds a round and takes the summary as its note (${by})`, async ($, on) => {
    const state = await reusing($, on, { by, summary: 'Fix the refund test' })
    expect(byId(state.agents(), 'worker')).toMatchObject({ description: 'API orders', round: 2, stepNote: 'Fix the refund test' })
    const { terminal, rows } = await panelOf($)
    expect(rows.filter(r => r.includes('API orders'))).toHaveLength(1)
    expect(rows).toHaveLength(3)
    expect(terminal).toContain('Fix the refund test')
    expect(terminal).toContain('Claude $2.40')
  })

  test(`a message to a worker that mends its defects does not start the tester's rounds again (${by})`, async ($, on) => {
    const trial = { rounds: 2, changesAt: 3, sureAt: 3, outcome: { kind: 'sentBack', round: 2, defects: 'VERDICT: FAIL\n1. high: duplicate order' } } as const
    const state = await reusing($, on, { by, rows: [run('worker', { ...FIRST_DONE, status: 'running', endedAt: undefined, trial })], summary: 'Last round: the order of the rows' })
    expect(byId(state.agents(), 'worker')).toMatchObject({ description: 'API orders', round: 2, trial })
  })

  test(`without a plan a reused worker takes the summary as its title, and the cost before it stays counted (${by})`, async ($, on) => {
    const state = await reusing($, on, { by, flow: null, summary: 'Something else' })
    expect(byId(state.agents(), 'worker')).toMatchObject({ description: 'Something else', round: 1 })
    const { terminal, rows } = await panelOf($)
    expect(rows).toHaveLength(1)
    expect(terminal).toContain('Claude $2.40')
  })
}

test('a worker outside the plan is renamed by a summary outside it, and leaves no line behind', async ($, on) => {
  const state = await reusing($, on, { rows: [run('worker', { ...FIRST_DONE, description: 'Look around' })], summary: 'Look again' })
  expect(byId(state.agents(), 'worker')).toMatchObject({ description: 'Look again', round: 1 })
  expect((await panelOf($)).terminal).not.toContain('Look around')
})

test('a follow-up after the flow is finished still keeps its task', async ($, on) => {
  const state = await reusing($, on, { flow: { ...THREE_TASKS, isFinished: true }, summary: 'One more check' })
  expect(byId(state.agents(), 'worker')).toMatchObject({ description: 'API orders', round: 2, stepNote: 'One more check' })
})

test('a finished task of a reused worker stays listed after the bar is dismissed', async ($, on) => {
  const state = await reusing($, on)
  state.seed(FLOW, null)
  expect((await panelOf($)).terminal).toContain('API orders')
})

test('a task accepted and dropped from the plan stays in Finished when its worker takes the next one', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  answering(on)
  on('tool.call', { tool: 'SendMessage' }, () => ({ result: { success: true } }))
  await start($)
  await plan($, [{ title: 'API orders', tier: 'careful' }, { title: 'Export', tier: 'careful', after: [1] }])
  state.seed(AGENTS, [run('worker', FIRST_DONE)])
  await $.tool.call({ tool: 'mcp__savvy-progress__progress', done: 1, tasks: [{ title: 'Export', tier: 'careful' }] })
  await $.tool.call({ tool: 'SendMessage', tool_use_id: 'send-next', to: 'worker', summary: 'Export', message: 'Next.' })
  await reusedStep($)
  state.seed('shown', null)

  expect(state.past().map(a => [a.description, a.isTask])).toEqual([['API orders', true]])
  const { rows } = await panelOf($)
  expect(rows.map(r => ['API orders', 'Export'].filter(t => r.includes(t)))).toEqual([['Export'], ['API orders']])
})

test('a row replaced while it still reads running is kept as done', async ($, on) => {
  const state = await reusing($, on, { infos: [info('worker', 'running')], rows: [run('worker', { ...FIRST_DONE, status: 'running', endedAt: undefined, isWaiting: true, activity: 'Bash', turnId: 'before' })] })
  expect(state.past()[0]).toMatchObject({ status: 'done' })
  expect(state.past()[0]?.endedAt).toBeGreaterThan(1000)
  expect(state.past()[0]?.isWaiting).toBeUndefined()
  expect(state.past()[0]?.activity).toBeUndefined()
})
test('a failed row that is resumed is kept as failed', async ($, on) => {
  const state = await reusing($, on, { rows: [run('worker', { ...FIRST_DONE, status: 'failed' })] })
  expect(state.past().map(a => a.status)).toEqual(['failed'])
})

test('a row that never spent anything is not kept', async ($, on) => {
  const state = await reusing($, on, { rows: [run('worker', { description: 'API orders', status: 'done' })] })
  expect(state.past()).toEqual([])
})

test('the history keeps its last two hundred rows', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  answering(on)
  on('tool.call', { tool: 'SendMessage' }, () => ({ result: { success: true } }))
  state.seed(AGENTS, [run('worker', FIRST_DONE)])
  state.seed('past', Array.from({ length: 200 }, (_, i) => run(`old-${i}`, { status: 'done' })))
  await start($)
  await $.tool.call(REUSED_RELAY_SEND)
  await reusedStep($)
  expect(state.past()).toHaveLength(200)
  expect(state.past().at(0)?.id).toBe('old-1')
  expect(state.past().at(-1)?.description).toBe('API orders')
})

test('clearing the finished runs clears the tasks of reused workers too, and keeps their cost', async ($, on) => {
  const state = await reusing($, on)
  await $.tool.call({ tool: 'mcp__savvy-progress__progress', clearFinished: true })
  state.seed('shown', null)
  const { terminal } = await panelOf($)
  expect(terminal).not.toContain('API orders')
  expect(terminal).toContain('Claude $2.40')
  expect(await barCount($)).toBe('×2')
})

test('a new flow empties the history; the same flow reported again keeps it', async ($, on) => {
  const state = await reusing($, on)
  await $.tool.call({ tool: 'mcp__savvy-progress__progress', title: THREE_TASKS.title, done: 1 })
  expect(state.past()).toHaveLength(1)
  await $.tool.call({ tool: 'mcp__savvy-progress__progress', title: 'Another flow', total: 2 })
  expect(state.past()).toEqual([])
})

test('a Codex task keeps its cost after its relay takes another task', async ($, on) => {
  const { clock, state } = engine(on, { infos: [] }, 0, { HOME: '/home/worker' })
  statusFiles(on, STATUS_ONE)
  answering(on)
  on('tool.call', { tool: 'SendMessage' }, () => ({ result: { success: true } }))
  state.seed(AGENTS, [relay({ id: 'worker', agentId: 'worker', status: 'done', steps: 2, costUsd: 0.1 })])
  await start($)
  const before = /Codex \$[\d.]+/.exec((await panelOf($)).terminal)?.[0]
  expect(before).toBeDefined()
  await $.tool.call(REUSED_RELAY_SEND)
  await reusedStep($)
  await clock.advance(10_000)
  expect((await panelOf($)).terminal).toContain(before!)
})

test('the history opens no gate, runs nothing and moves no estimate', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  state.seed(FLOW, THREE_TASKS)
  state.seed(AGENTS, [run('live', { description: 'Export', costUsd: 1, steps: 1 })])
  state.seed('past', [{ ...run('old', { ...FIRST_DONE, costUsd: 900 }), isTask: true }])
  await start($)
  const { result } = await $.tool.call({ tool: 'mcp__savvy-progress__budget' })
  expect(JSON.stringify(result)).not.toContain('900')
  await $.tool.call({ tool: 'mcp__savvy-progress__progress', done: 1 })
  expect(state.flow()?.running).toBe(0)
})

// ---------------------------------------------------------------------------
// The circuit view: the button that switches to it, what it is handed, and the list it falls back to.

const TASKS = THREE_TASKS.tasks
const RUNNING = { type: 'savvy-flow:savvy-careful', effort: 'high', startedAt: 6000 } as const
// API orders delivered by w1, Export under way with w2, Guide waiting for it.
const CREW = [run('w1', { ...FIRST_DONE, effort: 'high' }), run('w2', { ...RUNNING, description: 'Export' })]

// A session whose orchestrator sent `tasks`, with `rows` and `history` in the panel.
const working = async ($: Engine, on: On, over: { tasks?: Record<string, unknown>[]; rows?: AgentRun[]; history?: PastRun[]; now?: number } = {}) => {
  const beneath = engine(on, { infos: [info('w2', 'running')] }, over.now)
  answering(on)
  await start($)
  await plan($, over.tasks ?? TASKS)
  beneath.state.seed(AGENTS, over.rows ?? CREW)
  beneath.state.seed('past', over.history ?? [])
  beneath.state.seed('shown', null)
  return beneath
}

// A fresh drawing of the panel: its circuit ('' when it draws none), what moves over it, its other drawings but the blank ones, its buttons, all its words.
const paneOf = async ($: Engine, surface: 'desktop' | 'terminal' | 'vscode' = 'desktop', bodyColumns: number = PANE.props.bodyColumns) => {
  const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, bodyColumns }, surface })
  const drawings = surface === 'desktop' ? (await ui.findAll({ type: 'Svg' })).map(e => ({ source: String(e.props.source), alt: String(e.props.alt) })).filter(d => d.alt !== '') : []
  const buttons = (await ui.findAll({ type: 'Button' })).map(e => String(e.props.label))
  const tree = JSON.stringify(await ui.drawn())
  await ui.unmount()
  const circuit = drawings.find(d => d.source.includes('id="sv-board"'))
  const actors = drawings.find(d => /<g id="sv-other(-run)?">/.test(d.source))
  return { circuit: circuit?.source ?? '', alt: circuit?.alt ?? '', actors, others: drawings.filter(d => d !== circuit && d !== actors).map(d => d.source), buttons, tree }
}

const pressed = async ($: Engine, key: string): Promise<void> => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key })
  await ui.unmount()
}

const mainStep = async ($: Engine, over: { model?: string; effort?: 'high' | 'xhigh' } = {}): Promise<void> => {
  const stream = $.turn.step({ turnId: 'main', index: 0, model: 'claude-opus-5-5', messageCount: 1, ...over })
  for await (const chunk of stream) void chunk
  await stream.result
}

const chipsIn = (circuit: string): number => circuit.split('<g class="chip"').length - 1
const wiresIn = (circuit: string): number => circuit.split('stroke-width="7"').length - 1

test('the panel opens on the list, with a button to the circuit', async ($, on) => {
  await working($, on)
  const { circuit, others, buttons } = await paneOf($)
  expect(circuit).toBe('')
  // The header and a row for each task.
  expect(others).toHaveLength(4)
  expect(buttons).toContain('Circuit view')
})

test('a press shows the circuit in place of the list and keeps the pick; a second one goes back', async ($, on) => {
  const { saved } = await working($, on)

  await pressed($, 'view')
  const drawn = await paneOf($)
  expect(chipsIn(drawn.circuit)).toBe(3)
  // The header alone stays: no rows and no Finished heading.
  expect(drawn.others).toHaveLength(1)
  expect(drawn.buttons).toContain('List view')
  expect(drawn.buttons).not.toContain('Clear finished')

  await pressed($, 'view')
  const back = await paneOf($)
  expect(back.circuit).toBe('')
  expect(back.others).toHaveLength(4)
  expect(saved).toEqual([{ key: 'savvy-progress.view', value: 'circuit' }, { key: 'savvy-progress.view', value: 'list' }])
})

test('the option opens the panel on the circuit', { options: { view: 'circuit' } }, async ($, on) => {
  await working($, on)
  expect(chipsIn((await paneOf($)).circuit)).toBe(3)
})

test('an option that names no view opens the list', { options: { view: 'spiral' } }, async ($, on) => {
  await working($, on)
  const { circuit, buttons } = await paneOf($)
  expect(circuit).toBe('')
  expect(buttons).toContain('Circuit view')
})

test('a view picked in /config is followed at once, and an unknown one is the list', async ($, on) => {
  const { told } = await working($, on)
  await $.config.set({ ...picked('circuit'), key: 'savvy-progress.view' })
  expect(chipsIn((await paneOf($)).circuit)).toBe(3)
  await $.config.set({ ...picked('spiral'), key: 'savvy-progress.view' })
  expect((await paneOf($)).circuit).toBe('')
  // A view is the user's alone: nothing about it is told to the model.
  expect(told).toEqual([])
})

const FAILED_SAVES = { 'the option refuses': () => ({ deny: 'read only' }), 'whose save fails': () => { throw new Error('no disk') } }
for (const [name, answer] of Object.entries(FAILED_SAVES)) test(`a pick ${name} still holds`, async ($, on) => {
  let asked = 0
  on('config.set', { key: 'savvy-progress.view' }, () => { asked++; return answer() })
  const { saved } = await working($, on)
  await pressed($, 'view')
  expect(chipsIn((await paneOf($)).circuit)).toBe(3)
  expect(asked).toBe(1)
  expect(saved).toEqual([])
})

// A promise and the call that settles it.
const signal = () => {
  let resolve = (): void => undefined
  const promise = new Promise<void>(done => { resolve = done })
  return { promise, resolve }
}

// Holds the plugin's own save of `key` until released.
const holding = (on: On, key: string) => {
  const reached = signal()
  const released = signal()
  let isFirst = true
  on('config.set', { key }, async (_, e, next) => {
    if (!isFirst) return next(e)
    isFirst = false
    reached.resolve()
    await released.promise
    return next(e)
  })
  return { reached: reached.promise, release: released.resolve }
}

test('a view picked in /config while a theme is being saved is followed', async ($, on) => {
  const theme = holding(on, 'savvy-progress.theme')
  await working($, on)
  const saving = $.command.run(typed('carnival'))
  await theme.reached
  await $.config.set({ ...picked('circuit'), key: 'savvy-progress.view' })
  theme.release()
  await saving
  expect(chipsIn((await paneOf($)).circuit)).toBe(3)
})

test('a theme picked in /config while the view is being saved is followed', async ($, on) => {
  const view = holding(on, 'savvy-progress.view')
  const { told } = await working($, on)
  const saving = pressed($, 'view')
  await view.reached
  await $.config.set(picked('halloween'))
  view.release()
  await saving
  expect(told.filter(t => /halloween/i.test(t))).toHaveLength(1)
})

test('only the open desktop panel has the button and the circuit', { options: { view: 'circuit' } }, async ($, on) => {
  await working($, on)
  for (const surface of ['terminal', 'vscode'] as const) {
    const { buttons, tree } = await paneOf($, surface)
    expect(buttons).toContain('Collapse')
    expect(buttons).not.toContain('List view')
    expect(tree).toContain('Export')
    expect(tree).not.toContain('sv-board')
  }
  await pressed($, 'compact')
  const collapsed = await paneOf($)
  expect(collapsed.buttons).toContain('Expand')
  expect(collapsed.buttons).not.toContain('List view')
  expect(collapsed.circuit).toBe('')
  expect(collapsed.others).toHaveLength(1)
})

test('every chip names its model, and the orchestrator its own once a step of the main session names it', { options: { view: 'circuit', theme: 'classic' } }, async ($, on) => {
  const { state } = await working($, on, { tasks: [...TASKS, { title: 'Relay', tier: 'codex-terra', after: [] }],
    rows: [...CREW, run('r', { type: 'code-reviewer', description: 'Look around', model: 'claude-sonnet-5-6' })] })
  const { circuit } = await paneOf($)
  for (const text of ['Opus 5.5 · high', 'Sonnet · low', 'Terra', 'code-reviewer', 'Sonnet 5.6', 'Outside the plan']) expect(circuit).toContain(`${text}<`)
  expect(circuit).not.toContain('xhigh')

  await mainStep($, { model: 'claude-fable-5-2', effort: 'xhigh' })
  await stepOf($, 'w2', 0)
  state.seed('shown', null)
  // The engine's reading of the model that answered, and never a worker's.
  expect((await paneOf($)).circuit).toContain('Opus 5.5 · xhigh<')
})

test("the orchestrator's model is written only when it changes", async ($, on) => {
  const { state } = await working($, on)
  await mainStep($, { effort: 'high' })
  const writes = state.written.length
  await mainStep($, { effort: 'high' })
  expect(state.written.slice(writes)).not.toContain('lead')
  await mainStep($, { effort: 'xhigh' })
  expect(state.written.slice(writes)).toContain('lead')
})

test('the circuit keeps its chips and wires when the bar is dismissed, and when the flow is finished and the plugin loads again', { options: { view: 'circuit' } }, async ($, on) => {
  const { state } = await working($, on)
  const { circuit } = await paneOf($)
  expect([chipsIn(circuit), wiresIn(circuit)]).toEqual([3, 2])

  const bar = await $.ui.mount({ plugin: 'savvy-progress', component: 'AbovePrompt', surface: 'desktop', props: ABOVE_PROMPT })
  await bar.press({ key: 'savvy-dismiss' })
  await bar.unmount()
  expect(state.flow()).toBeNull()
  state.seed('shown', null)
  expect((await paneOf($)).circuit).toBe(circuit)

  state.seed(FLOW, { ...THREE_TASKS, isFinished: true })
  await start($)
  expect(state.flow()?.isFinished).toBe(true)
  state.seed(AGENTS, CREW)
  state.seed('shown', null)
  expect((await paneOf($)).circuit).toBe(circuit)
})

test('a new flow replaces the plan on the board; the same flow reported without tasks keeps it', { options: { view: 'circuit' } }, async ($, on) => {
  const { state } = await working($, on, { rows: [] })
  await $.tool.call({ tool: 'mcp__savvy-progress__progress', title: 'Fix bug', done: 1 })
  state.seed('shown', null)
  expect(chipsIn((await paneOf($)).circuit)).toBe(3)

  await $.tool.call({ tool: 'mcp__savvy-progress__progress', title: 'Another flow', total: 1, tasks: [{ title: 'Paint', tier: 'light' }] })
  state.seed('shown', null)
  const next = (await paneOf($)).circuit
  expect(chipsIn(next)).toBe(1)
  expect(next).toContain('Paint<')

  // A new flow with no tasks yet has nothing of the old one on its board.
  await $.tool.call({ tool: 'mcp__savvy-progress__progress', title: 'A third flow', total: 1 })
  state.seed('shown', null)
  const { circuit, tree } = await paneOf($)
  expect(circuit).toBe('')
  expect(tree).toContain('No subagents yet.')
})

test('a task accepted and dropped from the plan keeps its chip and its wire', { options: { view: 'circuit' } }, async ($, on) => {
  const { state } = await working($, on)
  await $.tool.call({ tool: 'mcp__savvy-progress__progress', done: 1, tasks: [{ title: 'Export', tier: 'careful' }, { title: 'Guide', tier: 'light', after: [1] }] })
  state.seed('shown', null)
  const { circuit } = await paneOf($)
  expect([chipsIn(circuit), wiresIn(circuit)]).toEqual([3, 2])
  expect(circuit).not.toContain('Outside the plan')
  // The bar and the list's Planned section go on reading what was sent.
  expect(state.flow()?.tasks.map(t => [t.title, t.after])).toEqual([['Export', []], ['Guide', [1]]])
})

// What the board plan holds after each call of one flow, the workers having `worked` on those tasks since the first.
type Sent = { title: string; after?: number[] }
const MERGES: Record<string, { calls: [Sent[], ...Sent[][]]; worked: string[]; plan: [string, number[]][] }> = {
  'three calls in a row each dropping one task keep them all, wired as they were': {
    calls: [[{ title: 'A' }, { title: 'B', after: [1] }, { title: 'C', after: [2] }, { title: 'D', after: [3] }],
      [{ title: 'B' }, { title: 'C', after: [1] }, { title: 'D', after: [2] }], [{ title: 'C' }, { title: 'D', after: [1] }], [{ title: 'D' }]],
    worked: ['A', 'B', 'C'], plan: [['A', []], ['B', [1]], ['C', [2]], ['D', [3]]] },
  'a wire to a task dropped two calls before stays': {
    calls: [[{ title: 'A' }, { title: 'B' }, { title: 'C', after: [1] }], [{ title: 'B' }, { title: 'C' }], [{ title: 'C' }]],
    worked: ['A', 'B'], plan: [['A', []], ['B', []], ['C', [1]]] },
  'a task nobody started goes when a call leaves it out, with the wires to it': {
    calls: [[{ title: 'A' }, { title: 'B', after: [1] }, { title: 'C', after: [2] }, { title: 'D', after: [2, 3] }], [{ title: 'D' }]],
    worked: ['A', 'C'], plan: [['A', []], ['C', []], ['D', [2]]] },
  'a new task goes last, and a wire to it stands beside one to a dropped task': {
    calls: [[{ title: 'A' }, { title: 'B', after: [1] }], [{ title: 'New' }, { title: 'B', after: [1] }]],
    worked: ['A'], plan: [['A', []], ['B', [1, 3]], ['New', []]] },
  'the wires between tasks still sent are the ones just sent': {
    calls: [[{ title: 'A' }, { title: 'B', after: [1] }, { title: 'C', after: [2] }], [{ title: 'C' }, { title: 'B', after: [1] }]],
    worked: ['A'], plan: [['A', []], ['B', [1, 3]], ['C', []]] },
  'tasks that share a title are matched in order, and one more is a new task': {
    calls: [[{ title: 'Review' }, { title: 'Review', after: [1] }], [{ title: 'Review' }, { title: 'Review', after: [1] }, { title: 'Review', after: [2] }]],
    worked: [], plan: [['Review', []], ['Review', [1]], ['Review', [2]]] },
  'a title written another way is the same task, under the title just sent': {
    calls: [[{ title: 'API orders' }, { title: 'B', after: [1] }], [{ title: 'Api-orders!' }, { title: 'B', after: [1] }]],
    worked: [], plan: [['Api-orders!', []], ['B', [1]]] },
  'a wire that points nowhere, or at its own task, never becomes one to a later task': {
    calls: [[{ title: 'A', after: [3] }, { title: 'B', after: [2] }], [{ title: 'B', after: [3] }, { title: 'C', after: [2] }]],
    worked: ['A'], plan: [['A', []], ['B', []], ['C', []]] },
  'a call with an empty list of tasks changes nothing': {
    calls: [[{ title: 'A' }, { title: 'B', after: [1] }], []], worked: ['A'], plan: [['A', []], ['B', [1]]] },
}
const tiered = (tasks: Sent[]) => tasks.map(t => ({ tier: 'careful', ...t }))
for (const [name, { calls: [first, ...later], worked, plan: expected }] of Object.entries(MERGES)) test(`the board plan: ${name}`, async ($, on) => {
  const { state } = await working($, on, { tasks: tiered(first), rows: worked.map(title => run(title, { ...FIRST_DONE, description: title })) })
  for (const tasks of later) await plan($, tiered(tasks))
  expect(state.plan().map(t => [t.title, t.after])).toEqual(expected)
})

test('the board plan: a task whose worker moved on counts as started', async ($, on) => {
  const { state } = await working($, on, { rows: [run('w1', { ...RUNNING, description: 'Export' })], history: [run('w1@1000', FIRST_DONE)] })
  await plan($, [{ title: 'Export', tier: 'careful' }, { title: 'Guide', tier: 'light', after: [1] }])
  expect(state.plan()).toEqual(TASKS)
})

test('the board plan: a task sent again takes all it now declares', async ($, on) => {
  const { state } = await working($, on, { tasks: [{ title: 'Export', tier: 'careful', effort: 'max' }, { title: 'Look', tier: 'light' }] })
  await plan($, [{ title: 'Export', tier: 'heavy', model: 'fable' }, { title: 'Look', tier: 'other', agent: 'code-reviewer', effort: 'low' }])
  expect(state.plan()).toEqual([
    { title: 'Export', tier: 'heavy', after: [], model: 'fable' },
    { title: 'Look', tier: 'other', after: [], effort: 'low', agent: 'code-reviewer' },
  ])
})

test('the board plan: a delivered task the call leaves out keeps its size, and one sent again has the one it now declares', async ($, on) => {
  const { state } = await working($, on, { tasks: [{ title: 'API orders', tier: 'careful', size: 'L' }, { title: 'Export', tier: 'careful', size: 'S' }, { title: 'Guide', tier: 'light', size: 'M' }] })
  await $.tool.call({ tool: 'mcp__savvy-progress__progress', round: 'Second', tasks: [{ title: 'Export', tier: 'careful', size: 'M' }, { title: 'Guide', tier: 'light', size: 'M' }] })
  expect(state.plan().map(t => [t.title, t.size])).toEqual([['API orders', 'L'], ['Export', 'M'], ['Guide', 'M']])
})

test('the board plan: only `asks: true` is kept, and a task with anything else has the shape it always had', async ($, on) => {
  const { state } = await working($, on, { tasks: [{ title: 'API orders', tier: 'careful', asks: true }, { title: 'Export', tier: 'careful', asks: false }, { title: 'Guide', tier: 'light', asks: 'yes' }] })
  expect(state.plan()).toEqual([{ title: 'API orders', tier: 'careful', after: [], asks: true }, { title: 'Export', tier: 'careful', after: [] }, { title: 'Guide', tier: 'light', after: [] }])
})

test('the board plan: a task the call leaves out was accepted and asks no more, one sent again asks if it says so', async ($, on) => {
  const { state } = await working($, on, { tasks: ['API orders', 'Export', 'Guide'].map(title => ({ title, tier: 'careful', size: 'L', asks: true })) })
  await plan($, [{ title: 'Export', tier: 'careful' }, { title: 'Guide', tier: 'careful', asks: true }])
  expect(state.plan()).toEqual([{ title: 'API orders', tier: 'careful', after: [], size: 'L' }, { title: 'Export', tier: 'careful', after: [] }, { title: 'Guide', tier: 'careful', after: [], asks: true }])
})

test('the board plan: a call with no tasks leaves what is asked as it is', async ($, on) => {
  const { state } = await working($, on, { tasks: [{ title: 'API orders', tier: 'careful', asks: true }] })
  await $.tool.call({ tool: 'mcp__savvy-progress__progress', done: 1 })
  expect(state.plan()).toEqual([{ title: 'API orders', tier: 'careful', after: [], asks: true }])
})

test('the board plan: an empty list means that every task left was accepted, so none asks any more and none goes', async ($, on) => {
  const { state } = await working($, on, { tasks: [{ title: 'API orders', tier: 'careful', size: 'L', asks: true }, { title: 'Export', tier: 'careful', after: [1] }] })
  await $.tool.call({ tool: 'mcp__savvy-progress__progress', done: 2, total: 2, tasks: [] })
  expect(state.plan()).toEqual([{ title: 'API orders', tier: 'careful', after: [], size: 'L' }, { title: 'Export', tier: 'careful', after: [1] }])
})

test('the board plan: once the flow is finished nothing asks any more', async ($, on) => {
  const { state } = await working($, on, { tasks: [{ title: 'API orders', tier: 'careful', asks: true }] })
  await $.tool.call({ tool: 'mcp__savvy-progress__progress', done: 1, finished: true })
  expect(state.plan()).toEqual([{ title: 'API orders', tier: 'careful', after: [] }])
})

test('the Gantt of the panel says which task needs a yes and what comes after it', async ($, on) => {
  const { state } = await working($, on, { now: 3_600_000, tasks: [{ title: 'API orders', tier: 'careful', asks: true }, { title: 'Guide', tier: 'careful', after: [1] }] })
  state.seed('runs', { careful: [{ at: 1, ms: 600_000, usd: 0, model: 'm', rounds: 1, sentBack: 0 }] })
  state.seed('shown', null)
  await pressed($, 'gantt')
  const texts = textsOf((await screenOf($)).board)
  expect(texts.some(t => t.startsWith('1 ·') && t.includes('waits for your yes'))).toBe(true)
  expect(texts.some(t => /^2 · .* after your yes$/.test(t))).toBe(true)
})

test('the board plan: a new flow keeps no task of the one before, not even one still running', async ($, on) => {
  const { state } = await working($, on)
  await $.tool.call({ tool: 'mcp__savvy-progress__progress', title: 'Another flow', total: 1, tasks: [{ title: 'Paint', tier: 'light' }] })
  expect(byId(state.agents(), 'w2')?.description).toBe('Export')
  expect(state.plan()).toEqual([{ title: 'Paint', tier: 'light', after: [] }])
})

test("the board plan: with none saved, as an older version leaves it, a call adds to the flow's own tasks", async ($, on) => {
  const { state } = engine(on, { infos: [info('w2', 'running')] })
  state.seed(FLOW, THREE_TASKS)
  state.seed(AGENTS, CREW)
  await start($)
  await plan($, [{ title: 'Export', tier: 'careful' }, { title: 'Guide', tier: 'light', after: [1] }])
  expect(state.plan()).toEqual(TASKS)
})

test('two calls that overlap leave the bar and the board on the same plan', async ($, on) => {
  // The first call's read of the history is answered only after the second call is over.
  let isHeld = false
  const { promise: released, resolve: release } = signal()
  on('state.get', { key: 'past' }, async (_, e, next) => {
    if (isHeld) {
      isHeld = false
      await released
    }
    return next(e)
  })
  const { state } = engine(on, { infos: [] })
  await start($)
  await plan($, tiered([{ title: 'A' }]))
  isHeld = true
  const first = plan($, tiered([{ title: 'First' }]))
  await plan($, tiered([{ title: 'Second' }]))
  expect(isHeld).toBe(false)
  release()
  await first
  expect(state.plan()).toEqual(state.flow()?.tasks ?? [])
})

// A flow an earlier version saved: its tasks are in the flow alone.
const LEAVES: Record<string, { isFinished: boolean; leave: ($: Engine) => Promise<void> }> = {
  'finished before the plugin loads': { isFinished: true, leave: () => Promise.resolve() },
  'whose bar is dismissed': { isFinished: false, leave: async $ => {
    const bar = await $.ui.mount({ plugin: 'savvy-progress', component: 'AbovePrompt', surface: 'desktop', props: ABOVE_PROMPT })
    await bar.press({ key: 'savvy-dismiss' })
    await bar.unmount()
  } },
}
for (const [name, { isFinished, leave }] of Object.entries(LEAVES)) test(`an older version's flow ${name} keeps its chips and wires`, { options: { view: 'circuit' } }, async ($, on) => {
  const { state } = engine(on, { infos: [info('w2', 'running')] })
  state.seed(FLOW, { ...THREE_TASKS, isFinished })
  state.seed(AGENTS, CREW)
  await start($)
  await leave($)
  // Finished, it is the last flow of a session that uses savvy flow.
  if (isFinished) expect(state.flow()?.isFinished).toBe(true)
  else expect(state.flow()).toBeNull()
  state.seed('shown', null)
  const { circuit } = await paneOf($)
  expect([chipsIn(circuit), wiresIn(circuit)]).toEqual([3, 2])
})

test('a finished flow found at load does not replace the plan already kept', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  state.seed(FLOW, { ...THREE_TASKS, isFinished: true, tasks: TASKS.slice(2) })
  state.seed('plan', TASKS)
  await start($)
  expect(state.plan()).toEqual(TASKS)
})

for (const by of ['turn', 'spawn'] as const) test(`a follow-up after the bar is dismissed is a further round of its task (${by})`, async ($, on) => {
  const state = await reusing($, on, { by, flow: null, plan: TASKS, summary: 'One more check' })
  expect(byId(state.agents(), 'worker')).toMatchObject({ description: 'API orders', round: 2, stepNote: 'One more check' })
  expect(state.past().map(a => a.isTask)).toEqual([true])
})

test('a task finished before the bar was dismissed stays in Finished when its worker takes other work', async ($, on) => {
  await reusing($, on, { flow: null, plan: TASKS, summary: 'Export' })
  const { rows } = await panelOf($)
  expect(rows.map(r => ['API orders', 'Export'].filter(t => r.includes(t)))).toEqual([['Export'], ['API orders']])
})

test('a second in which nothing changes draws the same circuit, with a worker running and the plan usage known', { options: { view: 'circuit', theme: 'christmas' } }, async ($, on) => {
  const { clock, state } = await working($, on, { rows: [...CREW, run('w3', { description: 'Wait', isWaiting: true, waitingSince: 7000 })] })
  state.seed('usage', { statuses: {}, claude: { fiveHour: { percentUsed: 40 } }, claudeReadAt: 9000 })
  await clock.advance(1000)
  const before = await paneOf($)
  await clock.advance(1000)
  const after = await paneOf($)
  // The clock did move: the header tells the time.
  expect(after.others).not.toEqual(before.others)
  expect(chipsIn(after.circuit)).toBe(4)
  expect(after.circuit).toBe(before.circuit)
  expect(after.actors?.source).toBe(before.actors?.source)
})

test('what moves lies over the board at its same corner and size, and is not redrawn when a worker reports a step', { options: { view: 'circuit' } }, async ($, on) => {
  const { state } = await working($, on)
  const drawn = async () => {
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    const layers = (await ui.findAll({ type: 'Svg' })).map(e => e.props).filter(p => /id="sv-(board|other)/.test(String(p.source)))
    const over = (await ui.findAll({ type: 'Box' })).map(e => e.props).filter(p => p.position === 'absolute')
    await ui.unmount()
    return { layers, over }
  }
  const { layers: [board, actors, ...more], over } = await drawn()
  expect(more).toEqual([])
  // What moves, and the buttons over it.
  expect(over.map(p => [p.top, p.left])).toEqual([[0, 0], [0, 0]])
  expect([actors?.width, actors?.height]).toEqual([board?.width, board?.height])
  expect(actors?.alt).toBe('agents')

  state.seed(AGENTS, CREW.map(a => (a.status === 'running' ? { ...a, stepNote: 'running the tests', stepDone: 1, stepTotal: 3 } : a)))
  const { layers: [boardAfter, actorsAfter] } = await drawn()
  expect(boardAfter?.source).not.toBe(board?.source)
  expect(actorsAfter?.source).toBe(actors?.source)
})

for (const { theme, shell } of [{ theme: 'classic', shell: 'egg' }, { theme: 'christmas', shell: 'ball' }, { theme: 'christmas-eve', shell: 'ball' }, { theme: 'christmas-day', shell: 'ball' }]) {
  test(`in ${theme} a new worker comes in its ${shell}`, { options: { view: 'circuit', theme } }, async ($, on) => {
    await working($, on, { rows: [run('w9', { description: 'Export', startedAt: 10_000 })], now: 10_000 })
    const { actors } = await paneOf($)
    expect(actors?.source).toContain('class="sv-trip sv-shell"')
    expect(actors?.source).toContain(`href="#sv-${shell}-top-`)
  })
}

test('with no workers running a reply flies with no tick to land it, and a panel opened half a minute later does not show it', { options: { view: 'circuit' } }, async ($, on) => {
  const { clock, state } = await working($, on, { rows: [CREW[0]!], history: [run('v', { ...FIRST_DONE, description: 'Export', endedAt: 10_000 })], now: 10_000 })
  state.seed('now', 10_000)
  const sent = (await paneOf($)).actors?.source
  expect(sent).toContain('2s linear 0s backwards')
  const writes = state.written.length
  await clock.advance(3000)
  expect(state.written.slice(writes)).not.toContain('now')
  expect((await paneOf($)).actors?.source).toBe(sent)
  await clock.advance(27_000)
  expect((await paneOf($)).actors?.source).not.toContain('class="sv-trip"')
})

test('with no workers running the List does not advance its clock or redraw for a recent reply', async ($, on) => {
  const { clock, state } = await working($, on, { rows: [run('w1', { ...FIRST_DONE, endedAt: 10_000 })] })
  state.seed('now', 10_000)
  const before = await paneOf($)
  expect(before.others).toHaveLength(4)
  const writes = state.written.length

  await clock.advance(1000)
  await clock.advance(1000)
  const after = await paneOf($)
  expect(after.circuit).toBe('')
  expect(after.others).toEqual(before.others)
  expect(state.written.slice(writes)).not.toContain('now')
})

test('a flow too long to draw shows the list, with one line saying why', { options: { view: 'circuit', theme: 'classic' } }, async ($, on) => {
  await working($, on, { tasks: Array.from({ length: 900 }, (_, i) => ({ title: `Move the orders to the new model ${i}`, tier: 'careful', after: i ? [i] : [] })) })
  const { circuit, others, buttons, tree } = await paneOf($)
  expect(circuit).toBe('')
  // The header, the two runs, the nine hundred tasks.
  expect(others).toHaveLength(903)
  expect(buttons).toContain('List view')
  expect(tree).toContain('The circuit cannot be drawn here: showing the list.')
})

test('a plan of tasks that all wait for one another shows the list, with its line', { options: { view: 'circuit' } }, async ($, on) => {
  await working($, on, { tasks: Array.from({ length: 450 }, (_, i) => ({ title: `Task ${i}`, tier: 'careful', after: Array.from({ length: i }, (_, k) => k + 1) })) })
  const { circuit, tree } = await paneOf($)
  expect(circuit).toBe('')
  expect(tree).toContain('The circuit cannot be drawn here: showing the list.')
})

test('a row that breaks the drawing shows the list too', { options: { view: 'circuit' } }, async ($, on) => {
  const { state } = await working($, on)
  // Not a plan this version writes: a task with no title.
  state.seed('plan', [{ tier: 'careful', after: [] }])
  state.seed('shown', null)
  const { circuit, others, tree } = await paneOf($)
  expect(circuit).toBe('')
  expect(others).toHaveLength(4)
  expect(tree).toContain('The circuit cannot be drawn here: showing the list.')
})

test('state saved by an older version opens on the list, and its flow can be drawn', async ($, on) => {
  const { state } = engine(on, { infos: [info('w2', 'running')] })
  state.seed(FLOW, THREE_TASKS)
  state.seed(AGENTS, CREW)
  state.seed('shown', { flow: THREE_TASKS, agents: CREW, now: 10_000 })
  await start($)
  expect((await paneOf($)).circuit).toBe('')
  await pressed($, 'view')
  expect(chipsIn((await paneOf($)).circuit)).toBe(3)
})

test('the circuit speaks Italian', { options: { view: 'circuit', language: 'it', theme: 'classic' } }, async ($, on) => {
  const { state } = await working($, on, { rows: [...CREW, run('x', { description: 'Altro', type: 'Explore' })],
    tasks: [...TASKS, { title: 'Free', tier: 'light', after: [1] }] })
  const { circuit, buttons } = await paneOf($)
  for (const text of ['Direttore', '1/5 consegnato · 3 worker', 'aspetta 2', 'pronto a partire', 'consegnato', 'Messaggi', 'Fuori dal piano', 'nuovo compito: Export', 'consegnato: API orders']) {
    expect(circuit).toContain(`${text}<`)
  }
  expect(buttons).toContain('Vista lista')
  state.seed('plan', [{ tier: 'careful', after: [] }])
  state.seed('shown', null)
  expect((await paneOf($)).tree).toContain('Il circuito non si può disegnare: mostro la lista.')
})

test('the tally counts deliveries, workers and reuses, the last left out when there are none', { options: { view: 'circuit' } }, async ($, on) => {
  const { state } = await working($, on, { rows: [CREW[0]!] })
  expect((await paneOf($)).circuit).toContain('>1/3 delivered · 1 worker<')
  state.seed(AGENTS, [run('w1', { ...RUNNING, description: 'Export' })])
  state.seed('past', [{ ...run('w1@1000', { ...FIRST_DONE, agentId: 'w1' }), isTask: true }])
  state.seed('shown', null)
  expect((await paneOf($)).circuit).toContain('>1/3 delivered · 1 worker · 1 reuse<')
})

test('Clear finished empties the list and leaves the circuit its chips', { options: { view: 'circuit' } }, async ($, on) => {
  const { state } = await working($, on)
  const { circuit } = await paneOf($)
  await pressed($, 'view')
  expect((await paneOf($)).others).toHaveLength(4)
  await pressed($, 'clear-done')
  expect(byId(state.agents(), 'w1')?.isCleared).toBe(true)
  expect((await paneOf($)).others).toHaveLength(3)
  await pressed($, 'view')
  expect((await paneOf($)).circuit).toBe(circuit)
})

test('the circuit says in its alt text how many tasks run, are finished and wait', { options: { view: 'circuit' } }, async ($, on) => {
  await working($, on)
  expect((await paneOf($)).alt).toBe('Running · 1, Finished · 1, Planned · 1')
})

// What a chip says its row is doing: never a time, or the drawing would change every second.
const NOTES: Record<string, { row: Partial<AgentRun>; note: string }> = {
  'a step under way': { row: { stepNote: 'reading a.ts', stepDone: 1, stepTotal: 4 }, note: 'reading a.ts' },
  'a tool call that lasts': { row: { activity: 'Bash: build', activityAt: 60_000, stepNote: 'reading a.ts' }, note: 'Bash: build' },
  'a tool call just begun': { row: { activity: 'Bash: build', activityAt: 99_000, stepNote: 'reading a.ts' }, note: 'reading a.ts' },
  'a worker parked on its own work': { row: { isWaiting: true, waitingSince: 20_000, stepNote: 'reading a.ts' }, note: 'in background' },
  'a delivery': { row: { status: 'done', endedAt: 9000, stepNote: 'reading a.ts' }, note: 'delivered' },
  'a delivery with work left running': { row: { status: 'done', endedAt: 9000, isHandedBack: true, leftBackground: true }, note: 'left work running' },
  'a count never closed': { row: { status: 'done', endedAt: 9000, stepDone: 1, stepTotal: 4 }, note: 'counter not closed' },
  'a failure': { row: { status: 'failed', endedAt: 9000, stepNote: 'reading a.ts' }, note: 'error' },
}
for (const [state, { row, note }] of Object.entries(NOTES)) {
  test(`a chip says what its row is doing: ${state}`, { options: { view: 'circuit', theme: 'classic' } }, async ($, on) => {
    await working($, on, { now: 100_000, tasks: [{ title: 'Export', tier: 'careful' }], rows: [run('w2', { ...RUNNING, description: 'Export', ...row })] })
    // One column of chips, wide enough for the longest note to stand whole.
    const [, chip = ''] = /<g class="chip"[^>]*>(.*?)<!--chip-->/.exec((await paneOf($, 'desktop', 50)).circuit) ?? []
    const texts = [...chip.matchAll(/<text[^>]*>([^<]*)</g)].map(m => m[1])
    expect(texts).toContain(note)
    expect(texts.includes('1/4')).toBe(row.stepTotal !== undefined)
    expect(texts.join(' ')).not.toMatch(/\d:\d\d/)
  })
}

// A chip is narrow: the list's words for these two would be cut there.
const PARKED: Partial<AgentRun> = { isWaiting: true, waitingSince: 20_000 }
const WORK_LEFT: Partial<AgentRun> = { status: 'done', endedAt: 9000, isHandedBack: true, leftBackground: true }

const CHECK_TASK = { title: 'task worker', tier: 'careful', after: [], check: 'npm test' }
const checkCall = ($: Engine, command = 'npm test') => $.tool.call({ tool: 'Bash', agentId: 'worker', command } as Parameters<Engine['tool']['call']>[0])
const editCall = ($: Engine) => $.tool.call({ tool: 'Edit', agentId: 'worker', file_path: 'file', old_string: 'a', new_string: 'b' } as Parameters<Engine['tool']['call']>[0])
const checkedWorker = async ($: Engine, on: On, options: { tasks?: Flow['tasks']; outcome?: Record<string, unknown>; bash?: () => Promise<ToolCallResult> } = {}) => {
  const { state, clock } = engine(on, { infos: [info('worker', 'running')] }, 10_000)
  state.seed(AGENTS, [run('worker')])
  state.seed(FLOW, flowOf({ tasks: options.tasks ?? [CHECK_TASK] }))
  if (options.bash) on('tool.call', { tool: 'Bash' }, options.bash)
  on('tool.call', (_, e, next) => (e.tool === 'Bash' || e.tool === 'Edit' ? { result: options.outcome ?? { output: 'ok' } }
    : (e.tool as string) === 'SubagentHandback' ? { result: 'delivered' } : next(e)))
  on('agent.report', (_, e) => ({ text: e.text }))
  await start($)
  return { state, clock }
}
const workerReport = ($: Engine, agentId = 'worker') => $.agent.report({ agentId, subagentType: 'savvy-flow:savvy-careful', provider: { plugin: 'engine', tier: 'core' }, status: 'completed', text: 'Report.' })

test('a report without a check run is refused', async ($, on) => {
  await checkedWorker($, on)
  const refusal = (await $.tool.call(HANDBACK)).deny
  expect(refusal).toContain('npm test')
  expect(refusal).toContain('foreground after your last change')
  expect(refusal).toContain('after two refusals')
})

test('a refusal gives the same instructions in Italian', { options: { language: 'it' } }, async ($, on) => {
  await checkedWorker($, on)
  const refusal = (await $.tool.call(HANDBACK)).deny
  expect(refusal).toContain('npm test')
  expect(refusal).toContain('in primo piano dopo la tua ultima modifica')
  expect(refusal).toContain('dopo due rifiuti')
})

test('the progress plan trims checks and leaves empty checks out', async ($, on) => {
  const { state, registered } = engine(on, { infos: [] })
  await start($)
  await plan($, [{ title: 'one', tier: 'careful', check: '  npm test  ' }, { title: 'two', tier: 'light', check: '   ' }])
  expect(state.flow()?.tasks).toEqual([{ title: 'one', tier: 'careful', after: [], check: 'npm test' }, { title: 'two', tier: 'light', after: [] }])
  expect(JSON.stringify(registered.find(tool => tool.name === 'progress')?.inputSchema)).toContain('Exact command from the brief')
})

test('a planned task keeps the size it is given, in any case, and a word that is no size is as if there were none', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  await plan($, [' xl ', 'M', 'huge', '?', '', 3, undefined].map((size, i) => ({ title: `task ${i}`, tier: 'careful', size })))
  expect(state.flow()?.tasks.map(t => t.size)).toEqual(['XL', 'M', undefined, undefined, undefined, undefined, undefined])
  // As any task that declares nothing.
  expect(Object.keys(state.flow()?.tasks[2] ?? {}).sort()).toEqual(['after', 'tier', 'title'])
})

test('the size of a task has its criteria in the tool, in less than 300 characters', async ($, on) => {
  const { registered } = engine(on, { infos: [] })
  await start($)
  const schema = JSON.parse(JSON.stringify(registered.find(tool => tool.name === 'progress')?.inputSchema))
  const { type, description } = schema.properties.tasks.items.properties.size
  expect(type).toBe('string')
  expect(description).toContain('never a time')
  expect(description.length).toBeLessThan(300)
})

test('a refusal does not call the hand-back tool', async ($, on) => {
  let deliveries = 0
  const { state } = engine(on, { infos: [info('worker', 'running')] })
  state.seed(AGENTS, [run('worker')])
  state.seed(FLOW, flowOf({ tasks: [CHECK_TASK] }))
  on('tool.call', (_, e, next) => (e.tool as string) === 'SubagentHandback' ? (deliveries++, { result: 'delivered' }) : next(e))
  await start($)
  expect((await $.tool.call(HANDBACK)).deny).toContain('npm test')
  expect(deliveries).toBe(0)
})

test('an error in check observation never blocks a report', async ($, on) => {
  const { state } = await checkedWorker($, on)
  state.seed('plan', 'invalid stored plan')
  expect((await $.tool.call(HANDBACK)).result).toBe('delivered')
})

test('an error inspecting a check result lets the report through as not verified', async ($, on) => {
  let release: (() => void) | undefined
  let started: (() => void) | undefined
  const ready = new Promise<void>(resolve => { started = resolve })
  const pending = new Promise<void>(resolve => { release = resolve })
  const { state } = await checkedWorker($, on, { bash: async () => { started?.(); await pending; return { result: 'ok' } } })
  const checking = checkCall($)
  await ready
  const rows = state.agents()
  state.seed(AGENTS, 'invalid')
  release?.()
  await checking
  state.seed(AGENTS, rows)
  expect((await $.tool.call(HANDBACK)).result).toBe('delivered')
  expect((await workerReport($)).text).toContain('NOT verified')
})

test('a passing check allows the report', async ($, on) => {
  await checkedWorker($, on)
  await checkCall($)
  expect((await $.tool.call(HANDBACK)).result).toBe('delivered')
})

test('an edit after a passing check makes the report wait', async ($, on) => {
  await checkedWorker($, on)
  await checkCall($)
  await editCall($)
  expect((await $.tool.call(HANDBACK)).deny).toContain('npm test')
})

test('a failed check makes the report wait', async ($, on) => {
  const { state } = await checkedWorker($, on, { bash: async () => ({ result: 'Exit code 1', isError: true }) })
  await checkCall($)
  expect((await $.tool.call(HANDBACK)).deny).toContain('npm test')
  expect(byId(state.agents(), 'worker')?.isHandedBack).toBeUndefined()
})

test('a failed check drops an earlier pass', async ($, on) => {
  let calls = 0
  await checkedWorker($, on, { bash: async () => ++calls === 1 ? { result: 'ok' } : { result: 'Exit code 1', isError: true } })
  await checkCall($)
  await checkCall($)
  expect((await $.tool.call(HANDBACK)).deny).toContain('npm test')
})

test('the third report goes through marked not verified', async ($, on) => {
  await checkedWorker($, on)
  expect((await $.tool.call(HANDBACK)).deny).toBeDefined()
  expect((await $.tool.call(HANDBACK)).deny).toBeDefined()
  expect((await $.tool.call(HANDBACK)).result).toBe('delivered')
  expect((await workerReport($)).text).toContain('NOT verified')
})

test('a background check allows a report saying its outcome was not seen', async ($, on) => {
  await checkedWorker($, on, { outcome: { backgroundTaskId: 'job' } })
  await checkCall($)
  expect((await $.tool.call(HANDBACK)).result).toBe('delivered')
  expect((await workerReport($)).text).toContain('outcome not seen')
})

test('a later edit invalidates an unseen background outcome', async ($, on) => {
  await checkedWorker($, on, { outcome: { backgroundTaskId: 'job' } })
  await checkCall($)
  await editCall($)
  expect((await $.tool.call(HANDBACK)).deny).toContain('npm test')
})

test('a command that changes files and ends with the check is a check', async ($, on) => {
  await checkedWorker($, on)
  await checkCall($, 'cp source target && npm test')
  expect((await $.tool.call(HANDBACK)).result).toBe('delivered')
})

test('an edit overlapping a passing check invalidates it', async ($, on) => {
  let release: (() => void) | undefined
  let started: (() => void) | undefined
  const ready = new Promise<void>(resolve => { started = resolve })
  const pending = new Promise<void>(resolve => { release = resolve })
  await checkedWorker($, on, { bash: async () => { started?.(); await pending; return { result: { output: 'ok' } } } })
  const checking = checkCall($)
  await ready
  await editCall($)
  release?.()
  await checking
  expect((await $.tool.call(HANDBACK)).deny).toBeDefined()
})

test('a task without a check leaves the report untouched', async ($, on) => {
  await checkedWorker($, on, { tasks: [{ title: 'task worker', tier: 'careful', after: [] }] })
  expect((await $.tool.call(HANDBACK)).result).toBe('delivered')
  expect((await workerReport($)).text).toBe('Report.')
})

test('an agent outside the plan leaves the report untouched', async ($, on) => {
  const { state } = await checkedWorker($, on)
  state.seed(AGENTS, [run('worker', { description: 'outside plan' })])
  expect((await $.tool.call(HANDBACK)).result).toBe('delivered')
  expect((await workerReport($)).text).toBe('Report.')
})

test('a passed check is described in the English report', async ($, on) => {
  await checkedWorker($, on)
  await $.tool.call(HANDBACK)
  await checkCall($)
  const report = await workerReport($)
  expect(report.text).toContain('passed')
  expect(report.text).toContain('npm test')
  expect(report.text).toMatch(/\d{2}:\d{2}/)
  expect(report.text).toContain('sent back 1 time')
})

test('a passed check is described in the Italian report', { options: { language: 'it' } }, async ($, on) => {
  await checkedWorker($, on)
  await checkCall($)
  const report = await workerReport($)
  expect(report.text).toContain('superato')
  expect(report.text).toContain('npm test')
})

// The check's command itself cannot start: only the orchestrator can correct it.
const MISSING_SCRIPT = 'npm error Missing script: "test"'
const CANNOT_START: ToolCallResult = { result: `Error: Exit code 1\n${MISSING_SCRIPT}`, text: `Exit code 1\n${MISSING_SCRIPT}\nnpm error To see a list of scripts, run:`, isError: true }
const CHECK_FAILED: ToolCallResult = { result: 'Exit code 1\n1 failed: command not found', isError: true }
const outcomes = (...results: ToolCallResult[]) => { let call = 0; return async (): Promise<ToolCallResult> => results[Math.min(call++, results.length - 1)]! }

test('a check that cannot start does not hold the report, which says why', async ($, on) => {
  const { state } = await checkedWorker($, on, { bash: outcomes(CANNOT_START) })
  await checkCall($)
  expect((await $.tool.call(HANDBACK)).result).toBe('delivered')
  expect((await workerReport($)).text).toBe(`Report.\nCheck could not start: \`npm test\` (${MISSING_SCRIPT}). The command is the orchestrator's to correct`)
  expect(byId(state.agents(), 'worker')?.checkRefusals).toBeUndefined()
})

test('a check that cannot start is described in the Italian report', { options: { language: 'it' } }, async ($, on) => {
  await checkedWorker($, on, { bash: outcomes(CANNOT_START) })
  await checkCall($)
  expect((await workerReport($)).text).toBe(`Report.\nControllo non partito: \`npm test\` (${MISSING_SCRIPT}). Il comando va corretto dall'orchestratore`)
})

test('a worker whose last message is its report is not sent back for a check that cannot start', async ($, on) => {
  on('classic.SubagentStop', () => ({}))
  await checkedWorker($, on, { bash: outcomes(CANNOT_START) })
  await checkCall($)
  expect((await stopWorker($)).block).toBeUndefined()
  expect((await workerReport($)).text).toContain('could not start')
})

test('the error the tool stored is read when it comes without a text', async ($, on) => {
  await checkedWorker($, on, { bash: outcomes({ result: `Error: Exit code 1\n${MISSING_SCRIPT}`, isError: true }) })
  await checkCall($)
  expect((await workerReport($)).text).toContain(MISSING_SCRIPT)
})

test('an edit after a check that cannot start leaves it so', async ($, on) => {
  await checkedWorker($, on, { bash: outcomes(CANNOT_START) })
  await checkCall($)
  await editCall($)
  expect((await $.tool.call(HANDBACK)).result).toBe('delivered')
  expect((await workerReport($)).text).toContain('could not start')
})

test('a pass after a check that could not start is a pass', async ($, on) => {
  await checkedWorker($, on, { bash: outcomes(CANNOT_START, { result: 'ok' }) })
  await checkCall($)
  await checkCall($)
  expect((await $.tool.call(HANDBACK)).result).toBe('delivered')
  expect((await workerReport($)).text).toContain('Check passed')
})

test('an ordinary failure after a check that could not start makes the report wait', async ($, on) => {
  await checkedWorker($, on, { bash: outcomes(CANNOT_START, CHECK_FAILED) })
  await checkCall($)
  await checkCall($)
  expect((await $.tool.call(HANDBACK)).deny).toContain('npm test')
  expect((await workerReport($)).text).toContain('NOT verified')
})

test('a check that cannot start after a pass drops the pass', async ($, on) => {
  await checkedWorker($, on, { bash: outcomes({ result: 'ok' }, CANNOT_START) })
  await checkCall($)
  await checkCall($)
  expect((await workerReport($)).text).toContain('could not start')
})

test('a check corrected in the plan is owed again', async ($, on) => {
  const { state } = await checkedWorker($, on, { bash: outcomes(CANNOT_START) })
  await checkCall($)
  state.seed('plan', [{ ...CHECK_TASK, check: 'npm run unit' }])
  expect((await $.tool.call(HANDBACK)).deny).toContain('npm run unit')
  expect((await workerReport($)).text).toContain('NOT verified')
})

const NOT_STARTED = { check: 'npm test', reason: MISSING_SCRIPT }

test('resuming the same task keeps a check that cannot start', async ($, on) => {
  const state = await reusing($, on, { rows: [run('worker', { ...FIRST_DONE, checkNotStarted: NOT_STARTED })], summary: 'API orders', plan: [{ ...CHECK_TASK, title: 'API orders' }] })
  expect(byId(state.agents(), 'worker')?.checkNotStarted).toEqual(NOT_STARTED)
})

test('resuming by spawn on the same task keeps a check that cannot start', async ($, on) => {
  const state = await reusing($, on, { by: 'spawn', rows: [run('worker', { ...FIRST_DONE, checkNotStarted: NOT_STARTED })], summary: 'API orders', plan: [{ ...CHECK_TASK, title: 'API orders' }] })
  expect(byId(state.agents(), 'worker')?.checkNotStarted).toEqual(NOT_STARTED)
})

test('another task on the same worker starts without the check that could not start', async ($, on) => {
  const state = await reusing($, on, { rows: [run('worker', { ...FIRST_DONE, checkNotStarted: NOT_STARTED })], summary: 'Export', plan: [{ ...CHECK_TASK, title: 'API orders' }, { ...CHECK_TASK, title: 'Export' }] })
  expect(byId(state.agents(), 'worker')?.description).toBe('Export')
  expect(byId(state.agents(), 'worker')?.checkNotStarted).toBeUndefined()
})

test('resuming the same task keeps a pass and resets refusals', async ($, on) => {
  const state = await reusing($, on, { rows: [run('worker', { ...FIRST_DONE, checkPassedAt: 10000, checkChanges: 3, checkRefusals: 2 })], summary: 'API orders', plan: [{ ...CHECK_TASK, title: 'API orders' }] })
  expect(byId(state.agents(), 'worker')?.checkPassedAt).toBe(10000)
  expect(byId(state.agents(), 'worker')?.checkRefusals ?? 0).toBe(0)
})

test('resuming another task drops the previous pass', async ($, on) => {
  const state = await reusing($, on, { rows: [run('worker', { ...FIRST_DONE, checkPassedAt: 10000, checkChanges: 3 })], summary: 'Export', plan: [{ ...CHECK_TASK, title: 'API orders' }, { ...CHECK_TASK, title: 'Export' }] })
  expect(byId(state.agents(), 'worker')?.checkPassedAt).toBeUndefined()
  expect(byId(state.agents(), 'worker')?.description).toBe('Export')
})

test('resuming by spawn on the same task keeps a pass and resets refusals', async ($, on) => {
  const state = await reusing($, on, { by: 'spawn', rows: [run('worker', { ...FIRST_DONE, checkPassedAt: 10000, checkChanges: 3, checkRefusals: 2 })], summary: 'API orders', plan: [{ ...CHECK_TASK, title: 'API orders' }] })
  expect(byId(state.agents(), 'worker')?.checkPassedAt).toBe(10000)
  expect(byId(state.agents(), 'worker')?.checkRefusals ?? 0).toBe(0)
})
for (const [language, words] of Object.entries({ en: ['in background', 'left work running'], it: ['in background', 'resta lavoro attivo'] })) {
  test(`the narrowest chip says whole that its worker has background work (${language})`, { options: { view: 'circuit', theme: 'classic', language } }, async ($, on) => {
    await working($, on, { rows: [run('w1', { ...RUNNING, description: 'API orders', ...WORK_LEFT }), run('w2', { ...RUNNING, description: 'Export', ...PARKED })] })
    // 52 columns make two chips a row, each of the least width a chip has.
    const { circuit } = await paneOf($, 'desktop', 52)
    expect(circuit).toContain('data-w="170"')
    for (const text of words) expect(circuit).toContain(`>${text}<`)
  })
}

// ---------------------------------------------------------------------------
// The card and the Gantt: what a press opens, the way back, and what they cost.

const trailWith = (path: string): Trail => ({ spans: [{ kind: 'read', from: 7000, to: 8000 }], files: [{ path, reads: 1, edits: 0 }], commands: [], last: [{ kind: 'read', what: path }] })
const TRAILS = { w1: trailWith('orders/model.ts'), w2: trailWith('orders/export.ts') }

// What the panel has open, told by the class names of each drawing; the layers of it, the buttons in order.
const screenOf = async ($: Engine, bodyColumns: number = PANE.props.bodyColumns) => {
  const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, bodyColumns }, surface: 'desktop' })
  const drawings = (await ui.findAll({ type: 'Svg' })).map(e => e.props).filter(p => p.alt !== '')
  const buttons = (await ui.findAll({ type: 'Button' })).map(e => ({ key: String(e.key), label: String(e.props.label) }))
  await ui.unmount()
  const sources = drawings.map(p => String(p.source))
  const at = sources.findIndex(source => source.includes('@keyframes wc-now') || source.includes('@keyframes gt-now') || source.includes('id="sv-board"'))
  const kind = sources[at]?.includes('wc-now') ? 'card' : sources[at]?.includes('gt-now') ? 'gantt' : at < 0 ? 'list' : 'circuit'
  return { kind, board: sources[at] ?? '', actors: sources[at + 1] ?? '', layers: drawings.slice(at), buttons, labels: buttons.map(b => b.label) }
}

const pressLabel = async ($: Engine, label: string): Promise<void> => {
  const button = (await screenOf($)).buttons.find(b => b.label === label)
  if (!button) throw new Error(`no button says ${label}`)
  await pressed($, button.key)
}

test('from the circuit to the Gantt, to a worker, and back the same way', { options: { view: 'circuit' } }, async ($, on) => {
  const { state } = await working($, on, { now: 60_000 })
  state.seed('trails', TRAILS)
  const circuit = await screenOf($)
  expect(circuit.kind).toBe('circuit')
  // Guide, which nobody has taken, opens nothing.
  expect(circuit.labels.slice(-3)).toEqual(['Orchestrator: Gantt', 'A: API orders', 'B: Export'])

  await pressLabel($, 'Orchestrator: Gantt')
  const plan = await screenOf($)
  expect([plan.kind, ...plan.labels.slice(0, 2), ...plan.labels.slice(-2)]).toEqual(['gantt', 'Back', 'Collapse', 'A: API orders', 'B: Export'])
  expect(plan.labels).not.toContain('List view')

  await pressLabel($, 'B: Export')
  const card = await screenOf($)
  expect([card.kind, card.labels[0]]).toEqual(['card', 'Back'])
  expect(card.board).toContain('orders/export.ts')
  expect(card.board).not.toContain('orders/model.ts')

  await pressed($, 'back')
  expect((await screenOf($)).kind).toBe('gantt')
  await pressed($, 'back')
  expect((await screenOf($)).kind).toBe('circuit')
  expect(state.valueOf('opened')).toBeNull()
})

test('a chip opens the card of its worker, an ended one too, and Back returns to the circuit', { options: { view: 'circuit' } }, async ($, on) => {
  const { state } = await working($, on)
  await pressLabel($, 'A: API orders')
  expect(state.valueOf('opened')).toMatchObject({ kind: 'worker', worker: 'w1', from: null })
  expect((await screenOf($)).kind).toBe('card')
  await pressed($, 'back')
  expect((await screenOf($)).kind).toBe('circuit')
})

test('a verdict tag opens the ended tester’s card', { options: { view: 'circuit', theme: 'christmas' } }, async ($, on) => {
  const { state } = await working($, on, { rows: [
    run('developer', { description: 'API orders', trial: { rounds: 1, outcome: { kind: 'sentBack', round: 1, defects: 'VERDICT: FAIL\n1. high: duplicate order' } } }),
    run('reviewer', { description: 'Tester · API orders', type: 'savvy-flow:savvy-tester', status: 'done', startedAt: 1000, endedAt: 2000,
      testOf: { agentId: 'developer', title: 'API orders', round: 1 }, testResult: { kind: 'defects', highCount: 1 } }),
  ] })
  expect((await screenOf($)).board).toContain('>1 defect<')
  await pressLabel($, 'Tester: 1 defect')
  expect(state.valueOf('opened')).toMatchObject({ kind: 'worker', worker: 'reviewer' })
  const card = await screenOf($)
  expect(card.kind).toBe('card')
  expect(card.board + card.actors).toContain('#7fb4d8')
  // The chip itself opens its developer.
  await pressed($, 'back')
  await pressLabel($, 'A: API orders')
  expect(state.valueOf('opened')).toMatchObject({ kind: 'worker', worker: 'developer' })
})

test('a tile whose tester has no row opens the card of its developer', { options: { view: 'circuit' } }, async ($, on) => {
  const { state } = await working($, on, { rows: [run('developer', { description: 'API orders', trial: { rounds: 0, outcome: { kind: 'noVerdict', why: 'notStarted' } } })] })
  expect((await screenOf($)).board).toContain('>no verdict<')
  await pressed($, 'open-tester:task:1')
  expect(state.valueOf('opened')).toMatchObject({ kind: 'worker', worker: 'developer' })
})

const TRIED_ROWS = [
  run('developer', { description: 'API orders', trial: { rounds: 1, outcome: { kind: 'sentBack', round: 1, defects: 'VERDICT: FAIL\n1. high: duplicate order' } } }),
  run('reviewer', { description: 'Tester · API orders', type: 'savvy-flow:savvy-tester', status: 'done', startedAt: 1000, endedAt: 2000,
    testOf: { agentId: 'developer', title: 'API orders', round: 1 }, testResult: { kind: 'defects', highCount: 1 }, testFound: [{ grade: 'high', text: 'duplicate order' }] }),
]

for (const start of ['circuit', 'gantt'] as const) {
  test(`from the ${start} to a developer, to its tester, and back through both; pressed in turn they make no longer way`, { options: { view: 'circuit' } }, async ($, on) => {
    const { state } = await working($, on, { rows: TRIED_ROWS, now: 60_000 })
    if (start === 'gantt') await pressLabel($, 'Orchestrator: Gantt')
    await pressLabel($, 'A: API orders')
    const [toTester, toDeveloper] = ['Tester, round 1: 1 defect', 'A: API orders']
    await pressLabel($, toTester)
    expect((await screenOf($)).board).toContain('>duplicate order<')
    for (const label of [toDeveloper, toTester, toDeveloper, toTester]) await pressLabel($, label)
    expect(state.valueOf('opened')).toMatchObject({ kind: 'worker', worker: 'reviewer' })
    await pressed($, 'back')
    expect(state.valueOf('opened')).toMatchObject({ kind: 'worker', worker: 'developer' })
    await pressed($, 'back')
    expect((await screenOf($)).kind).toBe(start)
  })
}

test('from a tester opened on its tile to its developer, Back returns to the tester', { options: { view: 'circuit' } }, async ($, on) => {
  const { state } = await working($, on, { rows: TRIED_ROWS })
  await pressLabel($, 'Tester: 1 defect')
  await pressLabel($, 'A: API orders')
  await pressed($, 'back')
  expect(state.valueOf('opened')).toMatchObject({ kind: 'worker', worker: 'reviewer' })
  await pressed($, 'back')
  expect(state.valueOf('opened')).toBeNull()
})

test('whose worker has taken another task, a tester opens the work it tried, and Back finds each card again', { options: { view: 'circuit' } }, async ($, on) => {
  const [developer, reviewer] = TRIED_ROWS
  const { state } = await working($, on, { now: 60_000, rows: [run('developer', { description: 'Export', startedAt: 40_000 }), { ...reviewer!, startedAt: 11_000, endedAt: 12_000 }],
    history: [{ ...developer!, id: 'developer@10000', status: 'done', startedAt: 10_000, endedAt: 30_000, isTask: true }] })
  await pressLabel($, 'A: Export')
  expect((await screenOf($)).layers[0]?.alt).toContain('Export')
  state.seed('opened', { kind: 'worker', worker: 'reviewer', from: null, at: 0 })
  await pressLabel($, 'A: API orders')
  expect(state.valueOf('opened')).toMatchObject({ worker: 'developer', startedAt: 10_000 })
  expect((await screenOf($)).layers[0]?.alt).toContain('API orders')
  await pressed($, 'back')
  expect(state.valueOf('opened')).toMatchObject({ worker: 'reviewer' })
  state.seed('opened', { kind: 'worker', worker: 'developer', startedAt: 10_000, from: null, at: 0 })
  await pressLabel($, 'Tester, round 1: 1 defect')
  await pressed($, 'back')
  expect((await screenOf($)).layers[0]?.alt).toContain('API orders')
})

test('a card and rows that an earlier version saved are drawn, and Back works', { options: { view: 'circuit' } }, async ($, on) => {
  const { state } = await working($, on, { rows: TRIED_ROWS.map(({ testFound: _, ...row }) => row), now: 60_000 })
  state.seed('opened', { kind: 'worker', worker: 'reviewer', from: 'gantt', at: 0 })
  const card = await screenOf($)
  expect(card.kind).toBe('card')
  expect(card.board).toContain('>Tries the work of<')
  expect(card.board).toContain('>1 defect, round 1<')
  await pressed($, 'back')
  expect((await screenOf($)).kind).toBe('gantt')
})

test('the opened desktop card places one interactive timeline band after the board and actors', { options: { view: 'circuit' } }, async ($, on) => {
  const { state } = await working($, on, { now: 60_000 })
  state.seed('trails', { w2: { ...trailWith('src/a.ts'), spans: [
    { kind: 'read', from: 6_000, to: 25_000 }, { kind: 'cmd', from: 25_000, to: 60_000 },
  ] } })
  await pressLabel($, 'B: Export')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const images = await ui.findAll({ type: 'Svg' })
  await ui.unmount()
  const interactive = images.filter(image => image.props.isInteractive === true)
  expect(interactive).toHaveLength(1)
  const [band] = interactive
  const board = images.find(image => String(image.props.source).includes('@keyframes wc-now'))
  const actorsAt = images.findIndex(image => String(image.props.source).includes('@keyframes wc-bob'))
  const bandAt = images.findIndex(image => image.props.isInteractive === true)
  const above = images[bandAt - 1]
  const firstBar = /<path d="M[\d.]+ ([\d.]+)h[\d.]+v12h-/.exec(String(board?.props.source))?.[1]
  expect(actorsAt).toBeGreaterThan(images.findIndex(image => image === board))
  expect(actorsAt).toBeLessThan(bandAt - 1)
  expect(above?.props).toMatchObject({ alt: '', width: board?.props.width, height: Number(firstBar) - 1 })
  expect(above?.props.source).toContain('fill-opacity="0"')
  expect(band?.props).toMatchObject({ alt: 'Timeline details', width: board?.props.width })
  expect(band?.props.source).toContain(`height="${band?.props.height}"`)
  expect((await paneOf($, 'terminal')).tree).not.toContain('Timeline details')
})

test('the step tool names the new step and shows later activity under its first note', async ($, on) => {
  const { clock } = await working($, on, { now: 60_000 })
  expect(await stepped($, 'w2', { done: 0, total: 4, note: 'Read the orders' })).toMatchObject({ result: 'ok' })
  await clock.advance(60_000)
  await stepped($, 'w2', { done: 1, note: 'Check the totals' })
  await stepped($, 'w2', { done: 1, note: 'Compare the export' })
  await pressed($, 'open-w2@6000')

  const { kind, board } = await screenOf($)
  expect(kind).toBe('card')
  for (const label of ['1 of 4', 'Read the orders', '1 min', 'Check the totals', 'now: Compare the export', '2 more steps']) expect(board).toContain(`>${label}<`)
  await pressed($, 'back')
  expect((await panelOf($)).rows.find(row => row.includes('Compare the export'))).toContain('1/4')
})

test('the step tool names a previously unnamed step and uses the list wording for skipped steps', { options: { language: 'it' } }, async ($, on) => {
  await working($, on)
  await stepped($, 'w2', { done: 0, total: 3 })
  await stepped($, 'w2', { note: 'Controllo ordini' })
  await stepped($, 'w2', { done: 3, skipped: 2, note: 'Rapporto' })
  await pressed($, 'open-w2@6000')

  const { board } = await screenOf($)
  for (const label of ['1 di 3', 'Controllo ordini', '2 passi saltati']) expect(board).toContain(`>${label}<`)
  expect(board).not.toContain('Passo 2')
  expect(board).not.toContain('ora: Rapporto')
  expect(board).not.toContain('ancora 1 passo')
})

test('the open step of a relay says what Codex is doing now, and the note of the launch comes back when it ends', async ($, on) => {
  const open = [{ index: 1, name: 'run Codex', note: 'waiting for the run', startedAt: 0 }]
  const { state, clock } = await working($, on, { rows: [run('w2', { type: 'savvy-flow:savvy-codex-sol', codexStatus: 'run-one', codexState: 'running', stepDone: 1, stepTotal: 4, stepNote: 'patching orders.ts', stepLog: open })] })
  await pressed($, 'open-w2@0')
  expect((await screenOf($)).board).toContain('>now: patching orders.ts<')
  state.seed(AGENTS, state.agents().map(a => ({ ...a, codexState: 'done' as const })))
  await clock.advance(1000)
  expect((await screenOf($)).board).toContain('>now: waiting for the run<')
})

test('changing only the plan size keeps the card history, and a lower done starts it afresh', async ($, on) => {
  const { clock } = await working($, on)
  await stepped($, 'w2', { done: 0, total: 4, note: 'Read the orders' })
  await stepped($, 'w2', { done: 1, note: 'Check the totals' })
  await stepped($, 'w2', { total: 2 })
  await stepped($, 'w2', { total: 5 })
  await pressed($, 'open-w2@6000')
  const resized = (await screenOf($)).board
  for (const label of ['1 of 5', 'Read the orders', 'Check the totals', '3 more steps']) expect(resized).toContain(`>${label}<`)

  await stepped($, 'w2', { done: 0, note: 'Try a new order' })
  await clock.advance(2000)
  const restarted = (await screenOf($)).board
  for (const label of ['0 of 5', 'Try a new order', '4 more steps']) expect(restarted).toContain(`>${label}<`)
  expect(restarted).not.toContain('>Read the orders<')
})

test('both ways of resuming a worker start their step log afresh', async ($, on) => {
  const { clock, state } = engine(on, { infos: [] })
  state.seed(AGENTS, [run('worker', { description: 'old title', status: 'done' })])
  answering(on)
  on('tool.call', { tool: 'SendMessage' }, () => ({ result: { success: true } }))
  await start($)
  await stepped($, 'worker', { done: 0, total: 3, note: 'Old step' })

  await resume($)
  expect(byId(state.agents(), 'worker')).toMatchObject({ description: 'old title', round: 2 })
  expect(byId(state.agents(), 'worker')?.stepLog).toBeUndefined()
  await stepped($, 'worker', { done: 0, total: 2, note: 'New attempt' })
  expect(byId(state.agents(), 'worker')?.stepLog).toMatchObject([{ index: 0, name: 'New attempt' }])

  await clock.advance(1000)
  await $.tool.call(REUSED_RELAY_SEND)
  await reusedStep($)
  expect(byId(state.agents(), 'worker')?.description).toBe(REUSED_RELAY_SEND.summary)
  expect(byId(state.agents(), 'worker')?.stepLog).toBeUndefined()
})

test('in the list a row opens its card and a button beside the view one the Gantt', async ($, on) => {
  const { state } = await working($, on)
  const { labels } = await screenOf($)
  expect(labels.indexOf('Gantt')).toBe(labels.indexOf('Circuit view') + 1)

  await pressed($, 'open-w2@6000')
  expect(state.valueOf('opened')).toMatchObject({ kind: 'worker', worker: 'w2', from: null })
  await pressed($, 'back')
  expect((await screenOf($)).kind).toBe('list')

  await pressed($, 'gantt')
  expect((await screenOf($)).kind).toBe('gantt')
  await pressed($, 'back')
  expect((await screenOf($)).kind).toBe('list')
  // The controls of the list are still their own.
  await pressed($, 'done')
  expect((await screenOf($)).labels).toContain('▸ Finished · 1')
})

test('a worker listed for two tasks has a row to press for each', async ($, on) => {
  await working($, on, { rows: [run('w1', { ...RUNNING, description: 'Export' })], history: [{ ...run('w1', FIRST_DONE), isTask: true }] })
  const rows = (await screenOf($)).buttons.filter(b => b.key.startsWith('open-'))
  expect(rows.map(b => b.label)).toEqual(['Export: Opus 5.5, running', 'API orders: Opus 5.5, finished'])
  expect(new Set(rows.map(b => b.key)).size).toBe(2)
})

test('it speaks Italian', { options: { language: 'it' } }, async ($, on) => {
  await working($, on)
  await pressed($, 'gantt')
  const { labels, board } = await screenOf($)
  expect(labels[0]).toBe('Indietro')
  expect(board).toContain('Fine del piano')
})

test('a button of the drawing holds an image of its size that paints nothing, and no two share a key', { options: { view: 'circuit' } }, async ($, on) => {
  await working($, on, { rows: [run('w1', { ...RUNNING, description: 'Export' })], history: [run('w1', { ...FIRST_DONE })] })
  for (const bodyColumns of [40, 60, 115]) {
    const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, bodyColumns }, surface: 'desktop' })
    const buttons = await ui.findAll({ type: 'Button' })
    await ui.unmount()
    const over = buttons.filter(b => /^\w: |: Gantt$/.test(String(b.props.label)))
    expect(over.map(b => b.props.label)).toEqual(['Orchestrator: Gantt', 'A: API orders', 'A: Export'])
    expect(new Set(buttons.map(b => b.key)).size).toBe(buttons.length)
    for (const b of over) {
      expect(b.props.plain).toBe(true)
      expect(JSON.stringify(b)).toMatch(/<rect width=\\"\d+\\" height=\\"\d+\\" fill-opacity=\\"0\\"\/>/)
    }
  }
})

test('with nothing open neither the trails nor the durations are read, drawing or ticking', async ($, on) => {
  const { state, clock } = await working($, on)
  for (const view of ['list', 'circuit']) {
    const reads = state.reads.length
    await screenOf($)
    expect([view, state.reads.slice(reads).filter(key => ['trails', 'runs', 'recorded'].includes(key))]).toEqual([view, []])
    await clock.advance(1000)
    expect([view, state.reads.slice(reads).filter(key => ['trails', 'runs'].includes(key))]).toEqual([view, []])
    await pressed($, 'view')
  }
})

test('a new flow closes what is open', async ($, on) => {
  const { state } = await working($, on)
  await pressed($, 'gantt')
  await $.tool.call({ tool: 'mcp__savvy-progress__progress', title: 'Another flow', total: 1, phase: 'delegate', tasks: [{ title: 'Else', tier: 'light' }] })
  expect(state.valueOf('opened')).toBeNull()
})

test('Clear finished closes the card of a worker it clears, and no other', async ($, on) => {
  const { state } = await working($, on)
  const clearing = async (worker: string) => {
    state.seed(AGENTS, CREW)
    state.seed('shown', null)
    await pressed($, worker === 'w1' ? 'open-w1@1000' : 'open-w2@6000')
    await $.tool.call({ tool: 'mcp__savvy-progress__progress', clearFinished: true })
    return state.valueOf('opened')
  }
  expect(await clearing('w2')).toMatchObject({ worker: 'w2' })
  await pressed($, 'back')
  expect(await clearing('w1')).toBeNull()
})

test('a card with no trail, no usage and no plan still says what it knows', async ($, on) => {
  const { state } = await working($, on, { rows: [run('w7', { type: 'Explore', description: 'Look around', startedAt: 6000 })] })
  state.seed('plan', [])
  state.seed(FLOW, null)
  await pressed($, 'open-w7@6000')
  const { kind, board } = await screenOf($)
  expect(kind).toBe('card')
  expect(board).toContain('Look around')
})

test('what cannot be drawn leaves the view under it', async ($, on) => {
  const { state } = await working($, on)
  state.seed('opened', { kind: 'worker', worker: 'nobody', from: null, at: 0 })
  expect((await screenOf($)).kind).toBe('list')
})

test('the end is estimated with the tasks this flow finished; with none the Gantt is the order alone, and says so', async ($, on) => {
  const { state } = await working($, on)
  await pressed($, 'gantt')
  expect((await screenOf($)).board).toContain('Plan ends')
  state.seed(AGENTS, [CREW[1]!])
  state.seed('runs', {})
  state.seed('recorded', { tasks: {}, codexUsd: {} })
  state.seed('shown', null)
  const { board } = await screenOf($)
  expect(board).not.toContain('Plan ends')
  expect(board).toContain('order')
})

test('with no backlog the sizes of the tasks are in the Gantt and in the card, and the finished ones of each size move both ends alike', async ($, on) => {
  const MINUTES = 60_000
  const { state } = await working($, on, {
    now: 60 * MINUTES,
    tasks: [{ title: 'Export', tier: 'careful', size: 'L' }, { title: 'Labels', tier: 'careful', size: 'L', after: [1] }],
    rows: [run('w2', { ...RUNNING, description: 'Export', startedAt: 55 * MINUTES })],
  })
  const sampleOf = (minutes: number, at: number, size?: string) => ({ at, ms: minutes * MINUTES, usd: 0, model: 'm', rounds: 1, sentBack: 0, ...(size ? { size } : {}) })
  const drawnWith = async (isSized: boolean) => {
    const samples = (minutes: number, count: number, size: string) => Array.from({ length: count }, (_, at) => sampleOf(minutes, at, isSized ? size : undefined))
    state.seed('runs', { careful: samples(20, 11, 'M'), light: samples(80, 5, 'L') })
    state.seed('shown', null)
    await pressed($, 'gantt')
    const { board } = await screenOf($)
    await pressLabel($, 'A: Export')
    const card = (await screenOf($)).board
    await pressLabel($, 'Back')
    await pressLabel($, 'Back')
    return { gantt: board, card }
  }
  const endsOf = (board: string): string[] => board.match(/ends ~\d\d:\d\d/g) ?? []
  // Twenty minutes is the usual of the tier; what the five large ones took doubles it.
  const [plain, sized] = [await drawnWith(false), await drawnWith(true)]
  expect(textsOf(sized.gantt).some(t => t.startsWith('1 L · A'))).toBe(true)
  expect(textsOf(sized.card)).toContain('1 · careful · L')
  expect(endsOf(sized.gantt)).toHaveLength(2)
  expect(endsOf(sized.card)).toEqual(endsOf(sized.gantt))
  expect(endsOf(plain.card)).toEqual(endsOf(plain.gantt))
  const minuteOf = (end = ''): number => Number(end.slice(-5, -3)) * 60 + Number(end.slice(-2))
  expect((minuteOf(endsOf(sized.gantt)[0]) - minuteOf(endsOf(plain.gantt)[0]) + 1440) % 1440).toBe(20)
})

test('the panel gives a task the same end in the Gantt and in its worker\'s card, a look-up after the flow left out of both', async ($, on) => {
  const MINUTES = 60_000
  const { state } = await working($, on, {
    now: 60 * MINUTES,
    tasks: [{ title: 'API orders', tier: 'careful' }, { title: 'Export', tier: 'careful' }, { title: 'Labels', tier: 'careful', after: [2] }, { title: 'Prices', tier: 'careful', after: [2] }],
    rows: [run('w1', { ...FIRST_DONE, startedAt: 10 * MINUTES, endedAt: 30 * MINUTES }), run('w2', { ...RUNNING, description: 'Export', startedAt: 40 * MINUTES }),
      run('w9', { type: 'Explore', description: 'Look around', startedAt: 55 * MINUTES })],
  })
  state.seed('course', { rounds: [], finishedAt: 50 * MINUTES })
  state.seed('shown', null)
  const endsOf = (board: string): string[] => board.match(/ends ~\d\d:\d\d/g) ?? []
  await pressed($, 'gantt')
  const plan = endsOf((await screenOf($)).board)
  await pressLabel($, 'B: Export')
  const card = endsOf((await screenOf($)).board)

  // One place, so the two that wait for Export end one after the other.
  expect(new Set(plan).size).toBe(3)
  expect(card).toEqual(plan)
})

for (const [name, key] of Object.entries({ card: 'open-w2@6000', gantt: 'gantt' })) {
  test(`what moves on the ${name} is not replaced by the clock, a note or a count, and its words are`, async ($, on) => {
    const paced = CREW.map(a => a.status === 'running' ? { ...a, stepDone: 2, stepTotal: 4 } : a)
    const { state, clock } = await working($, on, { rows: paced })
    await pressed($, key)
    const opening = await screenOf($)
    expect(opening.actors).toContain('wipe')
    await clock.advance(1000)
    expect((await screenOf($)).actors).toBe(opening.actors)
    // Its entrance over, what moves is replaced once.
    await clock.advance(1000)
    const first = await screenOf($)
    expect(first.actors).not.toContain('wipe')
    state.seed(AGENTS, paced.map(a => (a.status === 'running' ? { ...a, stepNote: 'running the tests', stepDone: 3 } : a)))
    state.seed('shown', null)
    await clock.advance(60_000)
    const later = await screenOf($)
    expect(later.actors).toBe(first.actors)
    expect(later.board).not.toBe(first.board)
  })
}

test('the entrance plays at the opening alone: not when another drawing takes its place, nor on the way back', async ($, on) => {
  const { state, clock } = await working($, on)
  await pressed($, 'gantt')
  expect((await screenOf($)).actors).toContain('gt-wipe')
  await pressLabel($, 'B: Export')
  expect((await screenOf($)).actors).toContain('class="wc-in" style="animation-delay:0s"')

  await clock.advance(1000)
  state.seed('trails', TRAILS)
  state.seed('shown', null)
  expect((await screenOf($)).actors).toContain('class="wc-in" style="animation-delay:-1s"')
  await clock.advance(5000)
  // Put on the screen again by the host, with no press the plugin sees.
  const { actors, layers } = await screenOf($)
  expect(actors).not.toMatch(/wc-(in|veil|wipe)/)
  // It is as tall as its own drawing, not as the card, or it would be stretched over it.
  expect(actors).toContain(`height="${layers[1]?.height}"`)
  state.seed('trails', { w2: { ...TRAILS.w2, files: [...TRAILS.w2.files, { path: 'orders/more.ts', reads: 1, edits: 0 }] } })
  state.seed('shown', null)
  expect((await screenOf($)).actors).toBe(actors)

  await pressed($, 'back')
  expect((await screenOf($)).actors).not.toContain('gt-wipe')
})

test('while the theme picker has the focus an open card stays as it is', { options: { theme: 'auto' } }, async ($, on) => {
  on('ui.focus', { plugin: '*' }, () => ({}))
  const { state, clock } = await working($, on)
  state.seed('trails', TRAILS)
  await pressed($, 'open-w2@6000')
  await $.ui.focus(clicked('theme'))
  const reads = state.reads.length
  const before = await screenOf($)
  expect(state.reads.slice(reads)).not.toContain('trails')
  state.seed('trails', { w2: trailWith('orders/other.ts') })
  await clock.advance(1000)
  expect((await screenOf($)).board).toBe(before.board)
})

// A worker that came at 10 s, seen on its way at 11 s.
const arriving = async ($: Engine, on: On) => {
  const session = await working($, on, { rows: [CREW[0]!, run('w9', { description: 'Export', startedAt: 10_000 })], now: 11_000 })
  tripOf(await screenOf($)).toBe('under way')
  return session
}
const tripOf = (screen: { actors: string }) => expect(screen.actors.includes('sv-trip') ? 'under way' : 'over')

const REMOUNTS: Record<string, ($: Engine) => Promise<void>> = {
  'back from a card': async $ => { await pressLabel($, 'A: API orders'); await pressed($, 'back') },
  'back from the Gantt': async $ => { await pressLabel($, 'Orchestrator: Gantt'); await pressed($, 'back') },
  'the view chosen again': async $ => { await pressed($, 'view'); await pressed($, 'view') },
  'another theme': async $ => { await $.command.run(typed('halloween')) },
  'the panel expanded': async $ => { await pressed($, 'compact'); await pressed($, 'compact') },
}
for (const [name, remount] of Object.entries(REMOUNTS)) test(`${name}: a trip already seen is over, one that begins after it is not`, { options: { view: 'circuit' } }, async ($, on) => {
  const beneath = await arriving($, on)
  await remount($)
  tripOf(await screenOf($)).toBe('over')
  await beneath.clock.advance(1000)
  beneath.state.seed(AGENTS, [...beneath.state.agents(), run('w5', { description: 'Guide', startedAt: 12_000 })])
  beneath.state.seed('shown', null)
  tripOf(await screenOf($)).toBe('under way')
})

test('at another width a trip already seen is over', { options: { view: 'circuit' } }, async ($, on) => {
  await arriving($, on)
  tripOf(await screenOf($, 100)).toBe('over')
  tripOf(await screenOf($, 100)).toBe('over')
})

test('no note, count or second of the clock cuts a trip under way', { options: { view: 'circuit' } }, async ($, on) => {
  const beneath = await arriving($, on)
  const { actors } = await screenOf($)
  for (let i = 1; i < 4; i++) {
    beneath.state.seed(AGENTS, beneath.state.agents().map(a => (a.id === 'w9' ? { ...a, stepNote: `step ${i}`, stepDone: i, stepTotal: 5 } : a)))
    beneath.state.seed('shown', null)
    await beneath.clock.advance(1000)
    expect((await screenOf($)).actors).toBe(actors)
  }
})

test('a worker tool call records its command without arguments', async ($, on) => {
  const { state } = engine(on, { infos: [{ ...WAITING_WORKER_INFO, status: 'running' }] }, 1000)
  state.seed(AGENTS, [run('worker')])
  on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: '', stderr: '', interrupted: false } }))
  await start($)
  await $.tool.call({ tool: 'Bash', agentId: 'worker', command: 'bun test private.ts' })
  const trail = state.trails().worker
  expect(trail?.commands).toEqual([{ name: 'bun test', outcomes: ['ok'] }])
  expect(JSON.stringify(trail)).not.toContain('private.ts')
})

const recordedCommand = async ($: Engine, on: On, tool: 'Bash' | 'PowerShell', command: string, outcome: ToolCallResult) => {
  const { state } = engine(on, { infos: [info('worker', 'running')] }, 1000)
  state.seed(AGENTS, [run('worker')])
  on('tool.call', (_, e, next) => e.tool === tool ? outcome : next(e))
  await start($)
  const result = await $.tool.call({ tool, agentId: 'worker', command })
  return { result, trail: state.trails().worker }
}

test('red tests from a successful pipe are recorded without changing the tool result', async ($, on) => {
  const outcome = { result: { stdout: '3 fail', stderr: '', interrupted: false } }
  const { result, trail } = await recordedCommand($, on, 'Bash', 'bun test | tail', outcome)
  expect(result).toEqual(outcome)
  expect(trail?.commands).toEqual([{ name: 'bun test', outcomes: [3] }])
})

test('red tests in shell error text take precedence over a nonzero exit', async ($, on) => {
  const { trail } = await recordedCommand($, on, 'Bash', 'bun test', { result: 'Exit code 1', text: 'Exit code 1\n3 fail', isError: true })
  expect(trail?.last).toEqual([{ kind: 'cmd', what: 'bun test', red: 3 }])
})

test('an empty PowerShell search is recorded as passed', async ($, on) => {
  const { trail } = await recordedCommand($, on, 'PowerShell', 'rg pattern .', { result: 'Error: Exit code 1', isError: true })
  expect(trail?.commands).toEqual([{ name: 'rg', outcomes: ['ok'] }])
})

test('a shell denial stays an error even when it quotes a test summary', async ($, on) => {
  const { trail } = await recordedCommand($, on, 'Bash', 'bun test', { deny: 'Refused\n3 fail' })
  expect(trail?.last).toEqual([{ kind: 'cmd', what: 'bun test', failed: true }])
})

test('a background command has no recorded test result yet', async ($, on) => {
  const { trail } = await recordedCommand($, on, 'Bash', 'bun test', { result: { backgroundTaskId: 'job', stdout: '3 fail' } })
  expect(trail?.commands).toEqual([{ name: 'bun test', outcomes: ['ok'] }])
})

const relayStatus = (actions: unknown, over: Record<string, unknown> = {}) => JSON.stringify({ ...STATUS_ONE, state: 'running', actions, ...over })
const reported = (seq: number, what: unknown, over: Record<string, unknown> = {}) => ({ seq, kind: 'cmd', what, from: seq * 10_000, to: seq * 10_000 + 500, ...over })
const relayTrail = async ($: Engine, on: On, text: string) => {
  const { state, clock } = engine(on, { infos: [] }, 0, { HOME: '/home/worker' })
  const files = statusFiles(on)
  files.files['run-one'] = { text, mtimeMs: 200 }
  state.seed(AGENTS, [relay()])
  await start($)
  return { state, clock, files }
}

test('a status snapshot skips the actions it cannot read and keeps the others and its usage', () => {
  const status = codexStatusFrom(relayStatus([reported(1, 'git status'), null, reported(2, 7), reported(3, 'bun test x.ts')], { trail: { spans: 'old' } }))
  expect(status?.actions?.map(a => [a.seq, a.what])).toEqual([[1, 'git status'], [3, 'bun test']])
  expect(status?.totalTokenUsage).toEqual(CODEX_USAGE)
  expect(codexStatusFrom(relayStatus('none'))?.actions).toBeUndefined()
})

test('what Codex reports is in its relay\'s trail, and no text of a command is in the state', async ($, on) => {
  const { state } = await relayTrail($, on, relayStatus([reported(1, 'TOKEN=hidden bun test hidden.ts'), reported(2, ['/hidden/src/a.ts'], { kind: 'edit' })]))
  expect(state.trails().relay).toMatchObject({ commands: [{ name: 'bun test', outcomes: ['ok'] }], files: [{ path: 'src/a.ts', reads: 0, edits: 1 }] })
  for (const key of new Set(state.written)) expect([key, JSON.stringify(state.valueOf(key) ?? null).includes('hidden')]).toEqual([key, false])
})

test('a status read again, also by a panel loaded again, adds only its new actions and writes only then', async ($, on) => {
  const { state, clock, files } = await relayTrail($, on, relayStatus([reported(1, 'git status')]))
  const writes = () => state.written.filter(key => key === 'trails').length
  expect(writes()).toBe(1)
  files.files['run-one'] = { text: relayStatus([reported(1, 'git status')], { updatedAt: 101 }), mtimeMs: 201 }
  await clock.advance(6000)
  await start($)
  expect(writes()).toBe(1)
  files.files['run-one'] = { text: relayStatus([reported(1, 'git status'), reported(2, 'bun test')], { updatedAt: 102 }), mtimeMs: 202 }
  await clock.advance(3000)
  expect(writes()).toBe(2)
  expect(state.trails().relay?.commands).toEqual([{ name: 'git status', outcomes: ['ok'] }, { name: 'bun test', outcomes: ['ok'] }])
})

test('a relay on its second Codex session keeps the first one\'s trail, its last actions too', async ($, on) => {
  const { state, clock, files } = await relayTrail($, on, relayStatus([reported(1, 'git status')]))
  files.files['run-one'] = { text: relayStatus([reported(1, 'git status'), reported(2, 'git diff')], { state: 'done' }), mtimeMs: 201 }
  files.files['run-two'] = { text: relayStatus([reported(1, 'bun test', { from: 90_000, to: 91_000 })], { updatedAt: 300 }), mtimeMs: 300 }
  state.seed(AGENTS, [relay({ codexStatus: 'run-two' })])
  await clock.advance(3000)
  expect(state.trails().relay?.commands.map(c => c.name)).toEqual(['git status', 'git diff', 'bun test'])
})

// The store kept across sessions, as `$.store` gives it.
const runStore = (on: On, saved: Record<string, unknown> = {}) => {
  const held = { saved, version: 0 }
  on('store.get', () => ({ value: held.saved, version: held.version }))
  on('store.set', (_, e) => { held.saved = e.value as Record<string, unknown>; return { value: { isSet: true, version: ++held.version } } })
  return held
}

for (const by of ['turn', 'spawn'] as const) {
  test(`a worker reused before the next tick has its first task recorded (${by})`, async ($, on) => {
    const held = runStore(on)
    const state = await reusing($, on, { by })
    expect(state.agents().map(a => a.description)).toEqual(['Export'])
    expect(held.saved).toEqual({ careful: [{ at: 5000, ms: 4000, usd: 2.4, model: 'claude-opus-5-5', rounds: 1, sentBack: 0, isPriced: true }] })
  })
}

test('a worker reused while its answer still waits for the roster is not recorded', async ($, on) => {
  const held = runStore(on)
  const state = await reusing($, on, { rows: [run('worker', { ...FIRST_DONE, status: 'running', endedAt: undefined, pendingCompletion: true })],
    infos: [{ ...WAITING_WORKER_INFO, status: 'running' }] as AgentInfo[] })
  expect(state.past().map(a => a.description)).toEqual(['API orders'])
  expect(held.saved).toEqual({})
})

test('a run is recorded once it is settled, not before', async ($, on) => {
  const held = runStore(on)
  const { state, clock } = engine(on, { infos: [] })
  await start($)
  state.seed(AGENTS, [run('worker', { ...FIRST_DONE, pendingCompletion: true })])
  await clock.advance(1000)
  expect(held.saved).toEqual({})
  state.seed(AGENTS, [run('worker', FIRST_DONE)])
  await clock.advance(2000)
  expect(held.saved).toMatchObject({ careful: [{ ms: 4000 }] })
  expect(held.version).toBe(1)
})

test('after a reload a further round still replaces its task\'s record', async ($, on) => {
  const first = { at: 5000, ms: 4000, usd: 2.4, model: 'claude-opus-5-5', rounds: 1, sentBack: 0 }
  const held = runStore(on, { careful: [first] })
  const { state, clock } = engine(on, { infos: [] })
  state.seed('recorded', { tasks: { 'api orders': { tier: 'careful', sample: first, runs: ['worker@1000'] } }, codexUsd: {} })
  state.seed(AGENTS, [run('worker', { ...FIRST_DONE, startedAt: 6000, endedAt: 9000, round: 2, costUsd: 1 })])
  await start($)
  await clock.advance(1000)
  expect(held.saved).toEqual({ careful: [{ ...first, ms: 7000, usd: 3.4, rounds: 2 }] })
})

test('a finished task is recorded with its size, which a further round keeps once the plan no longer has it', async ($, on) => {
  const held = runStore(on)
  const { state, clock } = engine(on, { infos: [] })
  await start($)
  state.seed('plan', [{ title: 'API orders', tier: 'careful', after: [], size: 'L' }])
  state.seed(AGENTS, [run('worker', FIRST_DONE)])
  await clock.advance(1000)
  expect(held.saved).toMatchObject({ careful: [{ ms: 4000, size: 'L' }] })
  state.seed('plan', [])
  state.seed(AGENTS, [run('worker', { ...FIRST_DONE, startedAt: 6000, endedAt: 9000, round: 2 })])
  await clock.advance(2000)
  expect(held.saved).toMatchObject({ careful: [{ ms: 7000, rounds: 2, size: 'L' }] })
})

test('a run already recorded before a reload is not recorded again', async ($, on) => {
  const held = runStore(on)
  const { clock, state } = engine(on, { infos: [] })
  state.seed(AGENTS, [run('worker', FIRST_DONE)])
  await start($)
  await clock.advance(1000)
  await start($)
  await clock.advance(3000)
  expect(held.version).toBe(1)
})

test('a completed worker records a duration sample in the cross-session store', async ($, on) => {
  const listed = { infos: [{ ...WAITING_WORKER_INFO, status: 'running' }] as AgentInfo[] }
  const { state, clock } = engine(on, listed, 1000)
  state.seed(AGENTS, [run('worker', { startedAt: 1000, isHandedBack: true })])
  let saved: unknown = {}
  let version = 0
  on('store.get', () => ({ value: saved, version }))
  on('store.set', (_, e) => { saved = e.value; return { value: { isSet: true, version: ++version } } })
  on('turn.complete', () => ({ text: '' }))
  await start($)
  state.seed(AGENTS, [run('worker', { startedAt: 1000, isHandedBack: true })])
  await clock.advance(3000)
  listed.infos = [{ ...WAITING_WORKER_INFO, status: 'completed' }]
  await $.turn.complete(WAITING_WORKER_STOP)
  expect(byId(state.agents(), 'worker')?.status).toBe('done')
  expect(saved).toMatchObject({ careful: [{ ms: 3000, rounds: 1, sentBack: 0 }] })
})

test('a later round replaces its sample and preserves another session after a conflict', async ($, on) => {
  const listed = { infos: [{ ...WAITING_WORKER_INFO, status: 'running' }] as AgentInfo[] }
  const { state, clock } = engine(on, listed, 1000)
  let saved: Record<string, unknown> = {}
  let version = 0, conflict = false
  on('store.get', () => ({ value: saved, version }))
  on('store.set', (_, e) => {
    if (conflict) {
      conflict = false
      saved = { ...saved, other: [{ at: 5, ms: 8, usd: 0, model: 'm', rounds: 1, sentBack: 0 }] }
      return { value: { isSet: false, version: ++version } }
    }
    saved = e.value as Record<string, unknown>
    return { value: { isSet: true, version: ++version } }
  })
  on('turn.complete', () => ({ text: '' }))
  await start($)
  state.seed(AGENTS, [run('worker', { startedAt: 1000, isHandedBack: true })])
  await clock.advance(1000)
  listed.infos = [{ ...WAITING_WORKER_INFO, status: 'completed' }]
  await $.turn.complete(WAITING_WORKER_STOP)
  state.seed(AGENTS, [run('worker', { startedAt: 2000, round: 2, isHandedBack: true })])
  listed.infos = [{ ...WAITING_WORKER_INFO, status: 'running' }]
  await clock.advance(1000)
  listed.infos = [{ ...WAITING_WORKER_INFO, status: 'completed' }]
  conflict = true
  await $.turn.complete(WAITING_WORKER_STOP)
  expect(saved).toMatchObject({ careful: [{ ms: 2000, rounds: 2 }], other: [{ ms: 8 }] })
})

// A worker whose turn ends with a command of its own still in the background: the roster says `waiting`, and the host
// wakes it with a resume when the command is over. `cost` is its total in the ledger.
const parkedWorker = async ($: Engine, on: On, type: string) => {
  const listed = { infos: [] as AgentInfo[] }
  const { state, clock } = engine(on, listed, 0, { HOME: '/home/worker' })
  const files = statusFiles(on, { ...STATUS_ONE, state: 'running' })
  const held = runStore(on)
  answering(on)
  handingBack(on)
  on('turn.complete', () => ({ text: '' }))
  const says = (status: AgentInfo['status'], usd: number) => { listed.infos = [{ ...info('worker', status), cost: { usd } }] }
  const answered = (turnId: string) => $.turn.complete({ ...WAITING_WORKER_STOP, turnId })
  await start($)
  says('running', 0)
  await spawn($, 'worker', type)
  await stepOf($, 'worker', 0)
  return { state, clock, files, held, says, answered, wake: () => resume($, 'worker') }
}

test("a relay woken when its Codex job is over goes on with its run: one sample, with Codex's model, the whole time and both costs", async ($, on) => {
  const { state, clock, files, held, says, answered, wake } = await parkedWorker($, on, 'savvy-codex-sol')
  await stepped($, 'worker', { model: 'gpt-6.1-sol', codexStatus: 'run-one', done: 1, total: 4 })
  says('waiting', 0.25)
  await answered('t1')
  await clock.advance(600_000)
  files.files['run-one'] = { text: JSON.stringify(STATUS_ONE), mtimeMs: 300 }
  await clock.advance(3000)
  await wake()
  says('running', 0.5)
  await stepOf($, 'worker', 0)
  await clock.advance(57_000)
  says('completed', 0.5)
  await answered('t2')
  expect(state.agents().map(a => [a.round, a.stepTotal, a.costUsd])).toEqual([[1, 4, 0.5]])
  expect(state.past()).toEqual([])
  expect(held.saved).toMatchObject({ 'codex-sol': [{ model: 'gpt-6.1-sol', ms: 660_000, rounds: 1 }] })
  expect(rounded((held.saved['codex-sol'] as RunSample[])[0]?.usd)).toBe(1.98)
})

test('a worker woken by its own background work is at its first attempt still', async ($, on) => {
  const { state, clock, held, says, answered, wake } = await parkedWorker($, on, 'savvy-careful')
  says('waiting', 1)
  await answered('t1')
  await clock.advance(60_000)
  await wake()
  await stepOf($, 'worker', 0)
  says('completed', 3)
  await answered('t2')
  expect(state.agents().map(a => [a.status, a.round])).toEqual([['done', 1]])
  expect(held.saved).toMatchObject({ careful: [{ ms: 60_000, usd: 3, rounds: 1 }] })
})

test('a worker woken after its report by work it left behind makes no further round', async ($, on) => {
  const { state, clock, held, says, answered, wake } = await parkedWorker($, on, 'savvy-careful')
  await clock.advance(60_000)
  await $.tool.call(HANDBACK)
  says('waiting', 3)
  await answered('t1')
  const reported = held.saved
  expect(reported).toMatchObject({ careful: [{ ms: 60_000, usd: 3, rounds: 1 }] })
  await clock.advance(60_000)
  await wake()
  await stepOf($, 'worker', 0)
  says('completed', 3.1)
  await answered('t2')
  expect(state.agents().map(a => [a.status, a.round])).toEqual([['done', 1]])
  expect(held.saved).toEqual(reported)
})

test('a relay woken for a second Codex session keeps the cost of the first, in its record and in the header', async ($, on) => {
  const { state, clock, files, held, says, answered, wake } = await parkedWorker($, on, 'savvy-codex-sol')
  await stepped($, 'worker', { model: 'gpt-6.1-sol', codexStatus: 'run-one' })
  says('waiting', 0.25)
  await answered('t1')
  files.files['run-one'] = { text: JSON.stringify(STATUS_ONE), mtimeMs: 300 }
  await clock.advance(6000)
  await wake()
  files.files['run-two'] = { text: JSON.stringify({ ...STATUS_ONE, sessionId: 'session-two' }), mtimeMs: 400 }
  await stepped($, 'worker', { codexStatus: 'run-two' })
  await clock.advance(6000)
  says('completed', 0.5)
  await answered('t2')
  expect(rounded((held.saved['codex-sol'] as RunSample[])[0]?.usd)).toBe(3.46)
  state.seed('shown', null)
  expect((await panelOf($)).terminal).toContain('Codex $2.96')
})

test('a relay that takes its Codex session up again has it once in its record', async ($, on) => {
  const { clock, files, held, says, answered, wake } = await parkedWorker($, on, 'savvy-codex-sol')
  files.files['run-one'] = { text: JSON.stringify({ ...STATUS_ONE, totalTokenUsage: { ...CODEX_USAGE, output_tokens: 50_000 } }), mtimeMs: 300 }
  await stepped($, 'worker', { codexStatus: 'run-one' })
  says('waiting', 0.25)
  await answered('t1')
  await clock.advance(6000)
  await wake()
  files.files['run-two'] = { text: JSON.stringify(STATUS_ONE), mtimeMs: 400 }
  await stepped($, 'worker', { codexStatus: 'run-two' })
  await clock.advance(6000)
  says('completed', 0.5)
  await answered('t2')
  expect(rounded((held.saved['codex-sol'] as RunSample[])[0]?.usd)).toBe(1.98)
})

test('a relay whose Codex cost is not known keeps its time, and no cost to go by', async ($, on) => {
  const held = runStore(on)
  const { state, clock } = engine(on, { infos: [] })
  await start($)
  state.seed(AGENTS, [run('worker', { ...FIRST_DONE, type: 'savvy-codex-sol', codexModel: 'gpt-6.1-sol' })])
  await clock.advance(1000)
  expect(held.saved).toEqual({ 'codex-sol': [{ at: 5000, ms: 4000, usd: 2.4, model: 'gpt-6.1-sol', rounds: 1, sentBack: 0 }] })
})

const STOPPED = { at: 5000, ms: 0, usd: 0, model: 'claude-opus-5-5', rounds: 0, sentBack: 0, stopped: 1 }

test('a run that failed is counted once, with no time and no cost, and the record of its tier waits for a finished task', async ($, on) => {
  const held = runStore(on)
  const { state, clock } = engine(on, { infos: [] })
  await start($)
  state.seed(AGENTS, [run('worker', { ...FIRST_DONE, status: 'failed' })])
  await clock.advance(3000)
  expect(held.saved).toEqual({ careful: [STOPPED] })
  expect(held.version).toBe(1)
  expect((await $.tool.call({ tool: 'mcp__savvy-progress__budget' })).result).not.toContain('estimates:')
})

test('a stopped task that another run finishes has the stop on its sample, and the time and cost of that run', async ($, on) => {
  const held = runStore(on)
  const { state, clock } = engine(on, { infos: [] })
  await start($)
  state.seed(AGENTS, [run('worker', { ...FIRST_DONE, status: 'failed' })])
  await clock.advance(1000)
  state.seed(AGENTS, [run('second', { ...FIRST_DONE, startedAt: 6000, endedAt: 9000, costUsd: 1 })])
  await clock.advance(1000)
  expect(held.saved).toEqual({ careful: [{ at: 9000, ms: 3000, usd: 1, model: 'claude-opus-5-5', rounds: 1, sentBack: 0, isPriced: true, stopped: 1 }] })
})

test('a run taken for stopped that goes on and finishes is a finished one, with all its Codex cost', async ($, on) => {
  const held = runStore(on)
  const { state, clock } = engine(on, { infos: [] }, 10_000, { HOME: '/home/worker' })
  statusFiles(on)
  await start($)
  const relayRow = { ...FIRST_DONE, type: 'savvy-codex-sol', codexStatus: 'run-one', codexModel: 'gpt-6.1-sol' }
  state.seed(AGENTS, [run('worker', { ...relayRow, status: 'failed' })])
  await clock.advance(6000)
  expect(held.saved).toMatchObject({ 'codex-sol': [{ rounds: 0, usd: 0, model: 'gpt-6.1-sol', stopped: 1 }] })
  state.seed(AGENTS, [run('worker', { ...relayRow, endedAt: 7000 })])
  await clock.advance(1000)
  expect(held.saved).toEqual({ 'codex-sol': [{ at: 7000, ms: 6000, usd: 2.4 + 1.48, model: 'gpt-6.1-sol', rounds: 1, sentBack: 0, isPriced: true }] })
})

const stopWorker = ($: Parameters<typeof checkCall>[0], over: Record<string, unknown> = {}) =>
  $.classic.SubagentStop({ agent_id: 'worker', agent_type: 'savvy-flow:savvy-medium', agent_transcript_path: '', stop_hook_active: false, ...over })

test('a worker whose last message is its report is sent back for its check, twice at most', async ($, on) => {
  on('classic.SubagentStop', () => ({}))
  await checkedWorker($, on)
  expect((await stopWorker($)).block).toContain('npm test')
  expect((await stopWorker($, { stop_hook_active: true })).block).toContain('npm test')
  expect((await stopWorker($, { stop_hook_active: true })).block).toBeUndefined()
  expect((await workerReport($)).text).toContain('NOT verified')
})

test('a worker that ends after a passing check is not sent back', async ($, on) => {
  on('classic.SubagentStop', () => ({}))
  await checkedWorker($, on)
  await checkCall($)
  expect((await stopWorker($)).block).toBeUndefined()
  expect((await workerReport($)).text).toContain('Check passed')
})

test('a stop with other work in the background is not taken for a report', async ($, on) => {
  on('classic.SubagentStop', () => ({}))
  await checkedWorker($, on)
  expect((await stopWorker($, { background_tasks: [{ id: 'shell-1', type: 'shell', status: 'running', description: 'build' }] })).block).toBeUndefined()
  expect((await stopWorker($, { background_tasks: [{ id: 'worker', type: 'subagent', status: 'running', description: 'Task' }] })).block).toContain('npm test')
})

test('a delivered report is not asked for its check at the stop', async ($, on) => {
  on('classic.SubagentStop', () => ({}))
  await checkedWorker($, on)
  await $.tool.call(HANDBACK)
  await $.tool.call(HANDBACK)
  expect((await $.tool.call(HANDBACK)).result).toBe('delivered')
  expect((await stopWorker($)).block).toBeUndefined()
})

// ---------------------------------------------------------------------------
// The backlog entry a flow works on.

const ROOT = '/work/shop'
const OTHER_ROOT = '/work/blog'
const REGISTER = 'docs/implementations/BACKLOG.md'
const cardOf = (id: string, spent?: string, name = 'Spent'): string => `### ${id} — Orders\n\n- **Status**: in-progress\n${spent === undefined ? '' : `- **${name}**: ${spent}\n`}\n`

// The project's files by path, and every path the plugin read.
const disk = (on: On, files: Record<string, string>) => {
  const reads: string[] = []
  const stats: string[] = []
  const probes: string[] = []
  const mtimes = new Map<string, number>()
  const unreadable = new Set<string>()
  const delays = new Map<string, Promise<void>>()
  const slowReads = new Map<string, Promise<void>>()
  // An absolute path gains a drive on Windows.
  const pathOf = (path: string): string => path.replace(/\\/g, '/').replace(/^[A-Z]:(?=\/work)/i, '')
  on('session.root', () => ({ value: ROOT }))
  on('fs.exists', ($, e) => {
    const path = pathOf(e.path)
    probes.push(path)
    return { value: files[path] !== undefined }
  })
  on('fs.read', async ($, e) => {
    const path = pathOf(e.path)
    reads.push(path)
    await slowReads.get(path)
    const text = files[path]
    if (text === undefined || unreadable.has(path)) return { deny: `cannot read ${path}` }
    return { value: text }
  })
  on('fs.stat', async ($, e) => {
    const path = pathOf(e.path)
    stats.push(path)
    await delays.get(path)
    const text = files[path]
    if (text === undefined) return { deny: 'fs.stat failed: ENOENT' }
    return { value: { kind: 'file', isLink: false, size: new TextEncoder().encode(text).length, mtimeMs: mtimes.get(path) ?? 0 } }
  })
  return { files, reads, stats, probes, mtimes, unreadable, delays, slowReads }
}

const progress = async ($: Engine, input: Record<string, unknown>): Promise<string> =>
  String((await $.tool.call({ tool: 'mcp__savvy-progress__progress', ...input })).result)
const spentLines = (answer: string): string[] => answer.split('\n').filter(line => line.startsWith('spent:'))

// Minute 100 of a session with a flow under way: `at` moves to a minute, with the runs, Claude's spend and the Codex
// sessions' there. The session is not started, so that no tick runs for each second of it.
const entryFlow = async ($: Engine, on: On, files: Record<string, string>) => {
  const { state, clock } = engine(on, { infos: [] }, 100 * MINUTE)
  const project = disk(on, files)
  await progress($, { title: 'Orders', total: 2, phase: 'delegate' })
  const at = async (minute: number, claudeUsd: number, rows?: AgentRun[], codex: [name: string, sessionId: string, usd: number][] = []): Promise<void> => {
    await clock.set(minute * MINUTE)
    state.seed('usage', { statuses: Object.fromEntries(codex.map(([name, sessionId, usd]) => [name, codexStatusOf(sessionId, usd)])), spentUsd: { claude: claudeUsd } })
    if (rows) state.seed(AGENTS, rows)
  }
  const says = async (input: Record<string, unknown>): Promise<string[]> => spentLines(await progress($, input))
  return { state, project, at, says }
}
// Sol's output is $10 a million tokens.
const codexStatusOf = (sessionId: string, usd: number) => codexStatusFrom(JSON.stringify({ ...STATUS_ONE, sessionId, rateLimits: null,
  totalTokenUsage: { input_tokens: 0, cached_input_tokens: 0, output_tokens: usd * 100_000, reasoning_output_tokens: 0 } }))
const worked = (id: string, from: number, to: number, over: Partial<AgentRun> = {}): AgentRun =>
  run(id, { status: 'done', startedAt: from * MINUTE, endedAt: to * MINUTE, steps: 1, ...over })

test('with no entry the answer is what it was, nothing is read from the project and nothing more is stored', async ($, on) => {
  const { state, project, at } = await entryFlow($, on, { [`${ROOT}/${REGISTER}`]: cardOf('BKLG-012') })
  await at(110, 5, [worked('w1', 100, 110)])
  expect(await progress($, { done: 1, phase: 'review' })).toMatch(/^ok: Review 1\/2\nbudget: \{[^\n]*\}$/)
  expect(await progress($, { finished: true })).toMatch(/^ok: Done\nbudget: \{[^\n]*\}$/)
  expect(project.reads).toEqual([])
  expect(state.written).not.toContain('entry')
})

test('a phase change and the finish give what the entry has cost, on top of what it had', async ($, on) => {
  const { project, at, says } = await entryFlow($, on, { [`${ROOT}/${REGISTER}`]: cardOf('BKLG-012', '5 h 40 min · $148') })
  await at(101, 3)
  expect(await says({ entry: { id: 'BKLG-012', phase: 'P1' } })).toEqual([])
  await at(130, 7.5, [worked('w1', 101, 121)])
  expect(await says({ done: 1 })).toEqual([])
  expect(await says({ entry: { id: 'BKLG-012', phase: 'P1' } })).toEqual([])
  expect(await says({ entry: { id: 'BKLG-012', phase: 'P2' } })).toEqual(['spent: BKLG-012 "6 h · $152.5"'])
  // The register is read once: a line copied into it, or not, changes nothing.
  project.files[`${ROOT}/${REGISTER}`] = cardOf('BKLG-012', '6 h · $152.5')
  await at(140, 8.5, [worked('w1', 101, 121), worked('w2', 131, 136)])
  expect(await says({ finished: true })).toEqual(['spent: BKLG-012 "6 h 5 min · $153.5"'])
  expect(project.reads.filter(path => path.endsWith('BACKLOG.md'))).toHaveLength(1)
})

test('an entry named while the flow is still planned counts from there, and the plan need not name it again', async ($, on) => {
  const { at, says } = await entryFlow($, on, { [`${ROOT}/${REGISTER}`]: cardOf('BKLG-012') })
  await at(101, 3)
  expect(await says({ title: 'Export', phase: 'plan', entry: { id: 'BKLG-012', phase: 'P1' } })).toEqual([])
  await at(110, 5)
  expect(await says({ title: 'Export', total: 1, phase: 'delegate', tasks: [{ title: 'Write it', tier: 'light' }] })).toEqual([])
  await at(120, 6, [worked('w1', 111, 119)])
  expect(await says({ finished: true })).toEqual(['spent: BKLG-012 "8 min · $3.00"'])
})

test('the line comes before the routing card, which ends the answer', async ($, on) => {
  const { at } = await entryFlow($, on, { [`${ROOT}/${REGISTER}`]: cardOf('BKLG-012') })
  await progress($, { entry: { id: 'BKLG-012', phase: 'P1' } })
  await at(110, 5)
  const lines = (await progress($, { entry: { id: 'BKLG-012', phase: 'P2' }, tasks: [{ title: 'Next', tier: 'light' }] })).split('\n')
  expect(lines[2]).toBe('spent: BKLG-012 "< 1 min · $5.00"')
  expect(lines[3]).toMatch(/^routing:/)
})

test('an entry of another project than the session\'s is read there, and its project is named once', async ($, on) => {
  const { project, at, says } = await entryFlow($, on, {
    [`${ROOT}/${REGISTER}`]: cardOf('BKLG-012', '1 h · $1.00'), [`${OTHER_ROOT}/${REGISTER}`]: cardOf('BKLG-012', '2 h · $2.00') })
  await progress($, { entry: { id: 'BKLG-012', phase: 'P1', project: '\\work\\blog\\' } })
  await at(110, 5, [worked('w1', 100, 110)])
  expect(await says({ entry: { id: 'BKLG-012', phase: 'P2' } })).toEqual(['spent: BKLG-012 "2 h 10 min · $7.00"'])
  expect(project.reads.filter(path => path.startsWith(ROOT))).toEqual([])
})

test('workers that overlap, and one that began before the entry was named, count from there and once', async ($, on) => {
  const { at, says } = await entryFlow($, on, { [`${ROOT}/${REGISTER}`]: cardOf('BKLG-012') })
  await at(105, 0)
  await progress($, { entry: { id: 'BKLG-012' } })
  await at(130, 1, [worked('early', 90, 110), worked('w2', 108, 118), worked('w3', 112, 115)])
  expect(await says({ finished: true })).toEqual(['spent: BKLG-012 "13 min · $1.00"'])
})

test('a finish sent twice gives no bigger line, and the next flow on the entry reads the register again', async ($, on) => {
  const { project, at, says } = await entryFlow($, on, { [`${ROOT}/${REGISTER}`]: cardOf('BKLG-012') })
  await progress($, { entry: { id: 'BKLG-012' } })
  await at(110, 2, [worked('w1', 100, 110)])
  expect(await says({ finished: true })).toEqual(['spent: BKLG-012 "10 min · $2.00"'])
  await at(111, 3)
  expect(await says({ finished: true })).toEqual([])
  expect(await says({ finished: true, entry: { id: 'BKLG-012' } })).toEqual([])
  project.files[`${ROOT}/${REGISTER}`] = cardOf('BKLG-012', '10 min · $2.00')
  expect(await says({ title: 'Orders again', entry: { id: 'BKLG-012' } })).toEqual([])
  await at(120, 4, [worked('w2', 112, 116)])
  expect(await says({ finished: true })).toEqual(['spent: BKLG-012 "14 min · $3.00"'])
})

test('a call that names another entry gives the line of the one left', async ($, on) => {
  const { at, says } = await entryFlow($, on, { [`${ROOT}/${REGISTER}`]: cardOf('BKLG-012', '1 h · $10') + cardOf('BKLG-013', '2 h · $20') })
  await progress($, { entry: { id: 'BKLG-012' } })
  await at(110, 2, [worked('w1', 100, 110)])
  expect(await says({ entry: { id: 'BKLG-013' } })).toEqual(['spent: BKLG-012 "1 h 10 min · $12"'])
  await at(120, 5, [worked('w1', 100, 110), worked('w2', 111, 116)])
  expect(await says({ finished: true })).toEqual(['spent: BKLG-013 "2 h 5 min · $23"'])
})

test('a re-plan under a new title that names the entry again loses nothing of what was measured', async ($, on) => {
  const { state, at, says } = await entryFlow($, on, { [`${ROOT}/${REGISTER}`]: cardOf('BKLG-012', '1 h · $10') })
  await progress($, { entry: { id: 'BKLG-012', phase: 'P1' } })
  await at(110, 2, [worked('w1', 100, 108)])
  expect(await says({ title: 'Orders, new plan', entry: { id: 'BKLG-012', phase: 'P1' } })).toEqual([])
  expect(state.agents()).toEqual([])
  await at(120, 3, [worked('w2', 111, 116)])
  expect(await says({ entry: { id: 'BKLG-012', phase: 'P2' } })).toEqual(['spent: BKLG-012 "1 h 13 min · $13"'])
})

test('a re-plan that also changes the phase gives the line, and its rows are not counted again', async ($, on) => {
  const { at, says } = await entryFlow($, on, { [`${ROOT}/${REGISTER}`]: cardOf('BKLG-012', '1 h · $10') })
  await progress($, { entry: { id: 'BKLG-012', phase: 'P1' } })
  await at(110, 2, [worked('w1', 100, 108)])
  expect(await says({ title: 'Orders, P2', entry: { id: 'BKLG-012', phase: 'P2' } })).toEqual(['spent: BKLG-012 "1 h 8 min · $12"'])
  await at(120, 3, [worked('w2', 111, 116)])
  expect(await says({ finished: true })).toEqual(['spent: BKLG-012 "1 h 13 min · $13"'])
})

test('a new title that names no entry leaves the one there was, with its line', async ($, on) => {
  const { at, says } = await entryFlow($, on, { [`${ROOT}/${REGISTER}`]: cardOf('BKLG-012', '1 h · $10') })
  await progress($, { entry: { id: 'BKLG-012' } })
  await at(110, 2, [worked('w1', 100, 108)])
  expect(await says({ title: 'Something else' })).toEqual(['spent: BKLG-012 "1 h 8 min · $12"'])
  await at(120, 3, [worked('w2', 111, 116)])
  expect(await says({ finished: true })).toEqual([])
})

test('a new title that names another entry gives the line of the one left', async ($, on) => {
  const { at, says } = await entryFlow($, on, { [`${ROOT}/${REGISTER}`]: cardOf('BKLG-012', '1 h · $10') + cardOf('BKLG-013') })
  await progress($, { entry: { id: 'BKLG-012' } })
  await at(110, 2, [worked('w1', 100, 108)])
  expect(await says({ title: 'Export', entry: { id: 'BKLG-013' } })).toEqual(['spent: BKLG-012 "1 h 8 min · $12"'])
  await at(120, 3, [worked('w2', 111, 116)])
  expect(await says({ finished: true })).toEqual(['spent: BKLG-013 "5 min · $1.00"'])
})

test('a Codex session resumed from an earlier flow counts only what it added, across a re-plan too', async ($, on) => {
  const { at, says } = await entryFlow($, on, { [`${ROOT}/${REGISTER}`]: cardOf('BKLG-012') })
  const relayed = (id: string, from: number, to: number, codexStatus: string) => worked(id, from, to, { type: 'savvy-codex-sol', codexStatus, status: 'failed' })
  await at(110, 0, [relayed('r1', 100, 110, 'first')], [['first', 'session-one', 4]])
  await progress($, { title: 'Orders, entry', entry: { id: 'BKLG-012' } })
  await at(120, 0, [relayed('r2', 112, 117, 'second')], [['second', 'session-one', 5]])
  expect(await says({ title: 'Orders, new plan', entry: { id: 'BKLG-012', phase: 'P2' } })).toEqual(['spent: BKLG-012 "5 min · $1.00"'])
  await at(130, 0, [relayed('r3', 122, 125, 'third'), relayed('r4', 122, 125, 'other')], [['third', 'session-one', 7], ['other', 'session-two', 1]])
  expect(await says({ finished: true })).toEqual(['spent: BKLG-012 "8 min · $4.00"'])
})

test('a Codex session whose rows are long gone is known by what was recorded of it', async ($, on) => {
  const { state, at, says } = await entryFlow($, on, { [`${ROOT}/${REGISTER}`]: cardOf('BKLG-012') })
  state.seed('recorded', { tasks: {}, codexUsd: { 'session-one': 4 } })
  await progress($, { entry: { id: 'BKLG-012' } })
  await at(110, 0, [worked('r1', 105, 110, { type: 'savvy-codex-sol', codexStatus: 'first' })], [['first', 'session-one', 4.5]])
  expect(await says({ finished: true })).toEqual(['spent: BKLG-012 "5 min · $0.50"'])
})

for (const [name, files, why] of [
  ['no register', {}, 'register not read'],
  ['a config that is no JSON', { [`${ROOT}/${REGISTER}`]: cardOf('BKLG-012'), [`${ROOT}/.claude/backlog.json`]: '{' }, 'register not read'],
  ['a register outside the project', { '/work/BACKLOG.md': cardOf('BKLG-012'), [`${ROOT}/.claude/backlog.json`]: '{"docsDir":".."}' }, 'register not read'],
  ['an entry that is not in it', { [`${ROOT}/${REGISTER}`]: cardOf('BKLG-013') }, 'not in the register'],
  ['a Spent that is no time and cost', { [`${ROOT}/${REGISTER}`]: cardOf('BKLG-012', 'two days') }, 'its Spent not understood'],
] as const) {
  test(`the line is what the work added, all of it each time: ${name}`, async ($, on) => {
    const { at, says } = await entryFlow($, on, files)
    await progress($, { entry: { id: 'BKLG-012', phase: 'P1' } })
    await at(170, 12.4, [worked('w1', 100, 170)])
    const note = `(${why}, total since the entry was named: add it to the entry's own)`
    expect(await says({ entry: { id: 'BKLG-012', phase: 'P2' } })).toEqual([`spent: BKLG-012 "+1 h 10 min · +$12.4" ${note}`])
    await at(180, 13.4)
    expect(await says({ finished: true })).toEqual([`spent: BKLG-012 "+1 h 10 min · +$13.4" ${note}`])
  })
}

test('the project\'s own folder and field name are read from its config', async ($, on) => {
  const { at, says } = await entryFlow($, on, { [`${ROOT}/.claude/backlog.json`]: '{"docsDir":"docs/lavori","fieldNames":{"Spent":"Speso"}}',
    [`${ROOT}/docs/lavori/BACKLOG.md`]: cardOf('BKLG-012', '1 h · $10', 'Speso') })
  await progress($, { entry: { id: 'BKLG-012' } })
  await at(110, 2, [worked('w1', 100, 110)])
  expect(await says({ finished: true })).toEqual(['spent: BKLG-012 "1 h 10 min · $12"'])
})

for (const entry of [{ phase: 'P2' }, { id: 12 }, { id: 'BKLG-NNN' }, { id: 'PROJ-12' }, 'BKLG-013', null]) {
  test(`an entry with no id of the register's form is ignored, and the answer says so: ${JSON.stringify(entry)}`, async ($, on) => {
    const { state, at, says } = await entryFlow($, on, { [`${ROOT}/${REGISTER}`]: cardOf('BKLG-012', '1 h · $10') })
    expect((await progress($, { entry })).split('\n').slice(2)).toEqual(['entry ignored: its id must be like BKLG-012'])
    expect(state.written).not.toContain('entry')
    await progress($, { entry: { id: 'BKLG-012', phase: 'P1' } })
    await at(110, 2, [worked('w1', 100, 110)])
    expect((await progress($, { entry })).split('\n').slice(2)).toEqual(['entry ignored: its id must be like BKLG-012'])
    expect(await says({ finished: true })).toEqual(['spent: BKLG-012 "1 h 10 min · $12"'])
  })
}

test('the measuring goes on after a reload', async ($, on) => {
  const { at, says } = await entryFlow($, on, { [`${ROOT}/${REGISTER}`]: cardOf('BKLG-012', '1 h · $10') })
  await progress($, { entry: { id: 'BKLG-012' } })
  await start($)
  await at(110, 2, [worked('w1', 100, 110)])
  expect(await says({ finished: true })).toEqual(['spent: BKLG-012 "1 h 10 min · $12"'])
})

const CONFIG = `${ROOT}/.claude/backlog.json`
const BACKLOG = `${ROOT}/${REGISTER}`
const ORDER_DOC = `${ROOT}/docs/implementations/orders.md`
const HISTORY = `${ROOT}/docs/implementations/BACKLOG-HISTORY.md`
const ORDER = { id: 'BKLG-012', phase: 'P1' }
const OTHER = { id: 'BKLG-013', phase: 'P2' }
const orderCard = (spent = '1 h · $148') =>
  cardOf(ORDER.id, spent) + '- **Doc**: [Plan](orders.md)\n\n| **P1** Count orders | ✅ |\n| **P2** Load orders | 📋 |\n'
const entryPane = async ($: Engine, on: On, files: Record<string, string> = { [BACKLOG]: orderCard() }) => {
  const { state, clock } = engine(on, { infos: [] }, undefined, {}, { isUp: false })
  const project = disk(on, files)
  await start($)
  const report = (entry?: typeof ORDER & { project?: string }, title = 'Orders') => progress($, { title, tasks: [{ title: 'Write it', tier: 'light' }], ...(entry ? { entry } : {}) })
  const open = async () => {
    await pressed($, 'gantt')
    await clock.settle()
  }
  const words = async () => textsOf((await screenOf($)).board)
  return { state, clock, project, report, open, words }
}

test('one reading after the first call supplies the entry, linked phases and next entry to the Gantt', async ($, on) => {
  const { project, report, open, words } = await entryPane($, on, {
    [CONFIG]: '{}',
    [BACKLOG]: '## Open\n\n' + orderCard() + cardOf(OTHER.id).replace('Orders', 'Export'),
    [ORDER_DOC]: '| **P3** Check the order | 📋 |',
  })
  await report(ORDER)
  expect([...project.reads].sort()).toEqual([CONFIG, BACKLOG, ORDER_DOC].sort())
  expect(project.stats).toEqual([])
  await open()
  const drawn = await words()
  expect(drawn).toEqual(expect.arrayContaining(['BKLG-012', 'P1 Count orders', '$148', 'Next, in the backlog', 'BKLG-013', 'Export']))
  expect(drawn.some(word => word.startsWith('P3'))).toBe(true)
})

test('the sizes in the register reach the Gantt: the entry\'s beside its id, a phase\'s in its popup and out of its name', async ($, on) => {
  const { report, open, words } = await entryPane($, on, { [BACKLOG]: orderCard().replace('- **Doc**', '- **Size**: L\n- **Doc**').replace('Load orders', 'Load orders (S)') })
  await report({ ...ORDER, phase: 'P2' })
  await open()
  expect(await words()).toEqual(expect.arrayContaining(['BKLG-012 · L', 'P2 Load orders']))
  await pressLabel($, 'Open phase P2 Load orders')
  const popup = (await screenOf($)).layers.map(layer => textsOf(String(layer.source))).find(texts => texts.includes('S · under way'))
  expect(popup?.[0]).toBe('P2 Load orders')
})

test('the Gantt reads the project named by the flow, and remembers it at the next phase', async ($, on) => {
  on('ui.focus', { plugin: '*' }, () => ({}))
  const elsewhere = `${OTHER_ROOT}/${REGISTER}`
  const { project, report, open, words } = await entryPane($, on, { [BACKLOG]: orderCard(), [elsewhere]: orderCard().replace('Orders', 'Blog') })
  await report({ ...ORDER, project: OTHER_ROOT })
  await open()
  expect(await words()).toContain('Blog')
  await $.ui.focus(clicked('theme'))
  await progress($, { entry: { ...ORDER, phase: 'P2' } })
  expect(await words()).toContain('P2 Load orders')
  expect(project.reads).not.toContain(BACKLOG)
})

test('on opening, and after five more seconds, the Gantt looks even without a worker', async ($, on) => {
  const { project, report, open, words, clock } = await entryPane($, on, { [BACKLOG]: orderCard(), [ORDER_DOC]: '| **P3** Check | 📋 |' })
  await report(ORDER)
  project.files[BACKLOG] = orderCard().replace('Orders', 'Invoices')
  await open()
  expect(await words()).toContain('Invoices')
  expect([...project.stats].sort()).toEqual([CONFIG, BACKLOG, ORDER_DOC].sort())
  const reads = project.reads.length
  await clock.advance(4999)
  expect(project.stats).toHaveLength(3)
  await clock.advance(1)
  expect(project.stats).toHaveLength(6)
  expect(project.reads).toHaveLength(reads)
  project.files[BACKLOG] = orderCard().replace('Orders', 'Returns')
  project.mtimes.set(BACKLOG, 1)
  await clock.advance(5000)
  expect(project.stats).toHaveLength(9)
  expect(project.reads.slice(reads)).toEqual([BACKLOG])
  expect(await words()).toContain('Returns')
})

test('the Gantt picks up a linked doc appearing and disappearing, and a size-only edit', async ($, on) => {
  const { project, report, open, words, clock } = await entryPane($, on)
  await report(ORDER)
  await open()
  expect((await words()).some(word => word.startsWith('P3'))).toBe(false)
  project.files[ORDER_DOC] = '| **P3** Check | 📋 |'
  await clock.advance(5000)
  expect((await words()).some(word => word.startsWith('P3'))).toBe(true)
  project.files[BACKLOG] = orderCard().replace('Orders', 'Orders for export')
  delete project.files[ORDER_DOC]
  await clock.advance(5000)
  expect(await words()).toContain('Orders for export')
  expect((await words()).some(word => word.startsWith('P3'))).toBe(false)
})

test('the list and a closed pane do no backlog work over many ticks', async ($, on) => {
  const { project, report, open, clock } = await entryPane($, on)
  await report(ORDER)
  await clock.advance(15000)
  expect(project.stats).toEqual([])
  expect(project.reads.filter(path => path === BACKLOG)).toEqual([BACKLOG])
  await open()
  const stats = project.stats.length, reads = project.reads.length
  expect(stats).toBeGreaterThan(0)
  expect((await $.command.run({ ...typed(''), command: 'agents-info' })).text).toBe('Agents panel closed.')
  await clock.advance(15000)
  expect(project.stats).toHaveLength(stats)
  expect(project.reads).toHaveLength(reads)
})

test('reopening the pane checks the Gantt immediately', async ($, on) => {
  const { project, report, open, words, clock } = await entryPane($, on)
  await report(ORDER)
  await open()
  await $.command.run({ ...typed(''), command: 'agents-info' })
  project.files[BACKLOG] = orderCard().replace('Orders', 'Invoices')
  await $.command.run({ ...typed(''), command: 'agents-info' })
  await clock.settle()
  expect(await words()).toContain('Invoices')
})

test('a register read failure or invalid config keeps the last board, and recovery replaces it', async ($, on) => {
  const { project, report, open, words, clock } = await entryPane($, on)
  await report(ORDER)
  await open()
  project.files[BACKLOG] = orderCard().replace('Orders', 'Returns')
  project.unreadable.add(BACKLOG)
  await clock.advance(5000)
  expect(await words()).toContain('Orders')
  project.unreadable.delete(BACKLOG)
  project.files[CONFIG] = '{'
  await clock.advance(5000)
  expect(await words()).toContain('Orders')
  project.files[CONFIG] = '{}'
  await clock.advance(5000)
  expect(await words()).toContain('Returns')
})

test('a name missing from a readable register shows as not found', async ($, on) => {
  const { report, open, words } = await entryPane($, on, { [BACKLOG]: cardOf(OTHER.id) })
  await report(ORDER)
  await open()
  expect(await words()).toContain('BKLG-012 is not in the backlog')
})

test('a first reading with invalid config still shows the named entry as not found', async ($, on) => {
  const { report, open, words } = await entryPane($, on, { [CONFIG]: '{', [BACKLOG]: orderCard() })
  await report(ORDER)
  await open()
  expect(await words()).toContain('BKLG-012 is not in the backlog')
})

test('moving an open entry to history preserves the last board', async ($, on) => {
  const { project, report, open, words, clock } = await entryPane($, on)
  await report(ORDER)
  await open()
  project.files[HISTORY] = '- **BKLG-012** Orders — finished'
  project.files[BACKLOG] = cardOf(OTHER.id).replace('Orders', 'Export')
  await clock.advance(5000)
  expect(await words()).toContain('P1 Count orders')
})

test('removing an entry with only a phase in history shows it as not found', async ($, on) => {
  const { project, report, open, words, clock } = await entryPane($, on)
  await report(ORDER)
  await open()
  project.files[HISTORY] = '- **BKLG-012 P1** Counted the orders'
  project.files[BACKLOG] = cardOf(OTHER.id)
  await clock.advance(5000)
  expect(await words()).toContain('BKLG-012 is not in the backlog')
})

test('the finished flow keeps its board and final cost, and new flows choose their own entry', async ($, on) => {
  const { state, report, open, words, clock } = await entryPane($, on, { [BACKLOG]: orderCard() + cardOf(OTHER.id, '2 h · $20').replace('Orders', 'Export') })
  await report(ORDER)
  await open()
  state.seed('usage', { statuses: {}, spentUsd: { claude: 6 } })
  expect(spentLines(await progress($, { finished: true }))).toEqual(['spent: BKLG-012 "1 h · $154"'])
  expect(state.valueOf('entry')).toBeNull()
  expect(await words()).toEqual(expect.arrayContaining(['BKLG-012', '$154']))
  await clock.advance(5000)
  expect(await words()).toContain('$154')
  await report(undefined, 'Inventory')
  await open()
  expect(await words()).not.toContain('BKLG-012')
  await report(OTHER, 'Export')
  await open()
  expect(await words()).toEqual(expect.arrayContaining(['BKLG-013', '$20']))
})

test('re-planning under a new title keeps the entry and the phase the new plan names', async ($, on) => {
  const { report, open, words } = await entryPane($, on)
  await report(ORDER)
  await open()
  await report({ ...ORDER, phase: 'P2' }, 'Revised orders')
  await open()
  expect(await words()).toContain('P2 Load orders')
})

test('with no named entry the Gantt shows the flow above the project backlog', async ($, on) => {
  const { project, report, open, words, clock } = await entryPane($, on, {
    [BACKLOG]: '## Open\n' + orderCard() + cardOf(OTHER.id).replace('Orders', 'Export').replace('in-progress', 'open'),
    [ORDER_DOC]: '| **P3** Audit | 🔎 |',
  })
  expect(spentLines(await report(undefined, 'BKLG-012 Orders'))).toEqual([])
  expect(project.reads).toEqual([])
  await open()
  expect(await words()).toEqual(expect.arrayContaining([
    'Plan over time', 'Write it', 'This flow is not linked to an entry', 'Under way, in the backlog', 'BKLG-012', 'Phases 1 of 3 · 1 to verify', 'Next, in the backlog', 'Export',
  ]))
  const reads = project.reads.length
  expect([...project.reads].sort()).toEqual([BACKLOG, ORDER_DOC].sort())
  project.files[ORDER_DOC] = '| **P3** Audit | ✅ |'
  project.mtimes.set(ORDER_DOC, 1)
  await clock.advance(4999)
  expect(await words()).toContain('Phases 1 of 3 · 1 to verify')
  expect(project.reads).toHaveLength(reads)
  await clock.advance(1)
  expect(await words()).toContain('Phases 2 of 3')
  expect(project.reads.slice(reads)).toEqual([ORDER_DOC])
  expect(project.probes).toEqual([])
})

test('the overview reads only in the open Gantt, which an empty circuit can open', async ($, on) => {
  const { project, open, words, clock } = await entryPane($, on, { [BACKLOG]: '## Open\n' + orderCard() })
  const togglePane = () => $.command.run({ ...typed(''), command: 'agents-info' })
  await togglePane()
  await clock.advance(5000)
  expect(project.stats).toEqual([])
  expect(project.reads).toEqual([])
  await pressed($, 'view')
  await clock.advance(5000)
  expect((await screenOf($)).labels).toEqual(expect.arrayContaining(['List view', 'Gantt']))
  expect(project.stats).toEqual([])
  expect(project.reads).toEqual([])
  await open()
  expect(await words()).toEqual(['No flow under way', 'Under way, in the backlog', 'BKLG-012', 'Orders', 'Phases 1 of 2'])
  const stats = project.stats.length, reads = project.reads.length
  expect(project.reads).toEqual([BACKLOG])
  await togglePane()
  await clock.advance(15000)
  expect(project.stats).toHaveLength(stats)
  expect(project.reads).toHaveLength(reads)
})

test('a named entry replaces the overview, survives finish and gives way to a new unlinked flow', async ($, on) => {
  on('ui.focus', { plugin: '*' }, () => ({}))
  const { report, open, words } = await entryPane($, on, { [BACKLOG]: '## Open\n' + orderCard() })
  await report()
  await open()
  expect(await words()).toContain('Under way, in the backlog')
  await $.ui.focus(clicked('theme'))
  await progress($, { entry: { id: ORDER.id } })
  expect(await words()).toContain('Entry phases')
  expect(await words()).not.toContain('Under way, in the backlog')
  await progress($, { finished: true })
  expect(await words()).toContain('Entry phases')
  await report(undefined, 'Inventory')
  await open()
  expect(await words()).toEqual(expect.arrayContaining(['This flow is not linked to an entry', 'Under way, in the backlog', 'Phases 1 of 2']))
  expect(await words()).not.toContain('Entry phases')
})

test('an overview still reading a linked doc is discarded when the flow names an entry', async ($, on) => {
  const { project, report, open, words, clock } = await entryPane($, on, {
    [BACKLOG]: '## Open\n' + orderCard() + '## Done\n' + cardOf(OTHER.id).replace('Orders', 'Export'),
    [ORDER_DOC]: '| **P3** Audit | 🔎 |',
  })
  await report()
  let release = () => {}
  project.delays.set(ORDER_DOC, new Promise<void>(resolve => { release = resolve }))
  await open()
  expect(project.stats).toContain(ORDER_DOC)
  expect(await words()).toContain('Plan over time')
  await progress($, { entry: OTHER })
  expect(await words()).toContain('Export')
  release()
  await clock.settle()
  expect(await words()).toContain('Export')
  expect(await words()).not.toContain('Under way, in the backlog')
  project.files[CONFIG] = '{'
  await report(undefined, 'Inventory')
  await open()
  expect(await words()).toContain('Plan over time')
  expect(await words()).not.toContain('Under way, in the backlog')
})

test('the overview uses the project config and reads only linked docs of entries shown under way', { options: { language: 'it' } }, async ($, on) => {
  const dir = `${ROOT}/lavori`
  const card = (n: number, status: string) => `### BKLG-00${n} — Voce ${n}\n- **Stato**: ${status}\n- **Doc**: [Piano](p${n}.md)\n\n`
  const active = [1, 2, 3, 4].map(n => card(n, 'in corso')).join('')
  const { report, open, words, project } = await entryPane($, on, {
    [CONFIG]: JSON.stringify({ docsDir: 'lavori', fieldNames: { Status: 'Stato' }, words: { open: 'Aperte' },
      github: { statusWords: { 'in corso': 'in-progress', pronta: 'open', bloccata: 'blocked' } } }),
    [`${dir}/BACKLOG.md`]: '## Aperte\n' + active + card(5, 'pronta') + card(6, 'bloccata'),
    ...Object.fromEntries([1, 2, 3, 4, 5, 6].map(n => [`${dir}/p${n}.md`, '| **P1** Verifica | 🔎 |'])),
  })
  await report()
  await open()
  expect(await words()).toEqual(expect.arrayContaining([
    'Questo flow non è legato a una voce', 'In corso, nel backlog', 'BKLG-001', 'BKLG-002', 'BKLG-003',
    'Fasi 0 di 1 · 1 da verificare', '+1 altra', 'Poi, nel backlog', 'BKLG-005',
  ]))
  expect(await words()).not.toContain('BKLG-004')
  expect(await words()).not.toContain('BKLG-006')
  expect([...project.reads].sort()).toEqual([CONFIG, `${dir}/BACKLOG.md`, `${dir}/p1.md`, `${dir}/p2.md`, `${dir}/p3.md`].sort())
})

test('without a readable open section the Gantt keeps its usual empty drawing, and a deleted register clears the overview', async ($, on) => {
  const { project, open, words, clock } = await entryPane($, on, {})
  await $.command.run({ ...typed(''), command: 'agents-info' })
  await open()
  const today = (await screenOf($)).board
  expect(await words()).toEqual(expect.arrayContaining(['Orchestrator', 'Nothing to show yet']))
  project.files[BACKLOG] = orderCard()
  await clock.advance(5000)
  expect((await screenOf($)).board).toBe(today)
  project.files[BACKLOG] = '## Open\n' + orderCard()
  await clock.advance(5000)
  const overview = (await screenOf($)).board
  expect(await words()).toContain('Under way, in the backlog')
  project.mtimes.set(BACKLOG, 1)
  project.unreadable.add(BACKLOG)
  await clock.advance(5000)
  expect((await screenOf($)).board).toBe(overview)
  project.unreadable.delete(BACKLOG)
  delete project.files[BACKLOG]
  await clock.advance(5000)
  expect((await screenOf($)).board).toBe(today)
})

test('a spending log saved without a board leaves the Gantt as it was', async ($, on) => {
  const { state, project, report, open, words, clock } = await entryPane($, on)
  await report(ORDER)
  state.seed('entryPanel', null)
  const reads = project.reads.length
  await open()
  await clock.advance(5000)
  expect(await words()).toContain('Plan over time')
  expect(await words()).not.toContain('BKLG-012')
  expect(project.stats).toEqual([])
  expect(project.reads).toHaveLength(reads)
})

test('the entry cost changes on a progress call and on an unchanged-file look', async ($, on) => {
  const { state, project, report, open, words, clock } = await entryPane($, on)
  await report(ORDER)
  await open()
  const reads = project.reads.length
  state.seed('usage', { statuses: {}, spentUsd: { claude: 2 } })
  await progress($, { done: 1 })
  expect(await words()).toContain('$150')
  state.seed('usage', { statuses: {}, spentUsd: { claude: 4 } })
  await clock.advance(5000)
  expect(await words()).toContain('$152')
  expect(project.reads).toHaveLength(reads)
})

test('a found entry with unreadable Spent has no entry cost', async ($, on) => {
  const { state, report, open, words } = await entryPane($, on, { [BACKLOG]: orderCard('two days') })
  await report(ORDER)
  await open()
  state.seed('usage', { statuses: {}, spentUsd: { claude: 6 } })
  await progress($, { done: 1 })
  expect(await words()).toContain('BKLG-012')
  expect(await words()).not.toContain('Entry cost')
})

test('one slow look runs at a time and its result is discarded after another entry is named', async ($, on) => {
  const { project, report, open, words, clock } = await entryPane($, on, { [BACKLOG]: orderCard() + cardOf(OTHER.id).replace('Orders', 'Export') })
  await report(ORDER)
  await open()
  let release = () => {}
  project.delays.set(BACKLOG, new Promise<void>(resolve => { release = resolve }))
  project.mtimes.set(BACKLOG, 1)
  const before = project.stats.length
  await clock.advance(5000)
  const stats = project.stats.length
  expect(stats).toBeGreaterThan(before)
  await clock.advance(10000)
  expect(project.stats).toHaveLength(stats)
  await progress($, { entry: OTHER })
  expect(await words()).toContain('Export')
  release()
  await clock.settle()
  expect(await words()).toContain('Export')
  expect(await words()).not.toContain('BKLG-012')
})

// ---------------------------------------------------------------------------
// Rounds, and what runs outside the flow.

// A session at minute 0, not started, so that no tick runs: `at` moves to a minute, with the runs that are there.
const roundFlow = (on: On) => {
  const { state, clock } = engine(on, { infos: [] }, 0)
  const at = async (minute: number, rows?: AgentRun[]): Promise<void> => {
    await clock.set(minute * MINUTE)
    if (rows) state.seed(AGENTS, rows)
  }
  const inRounds = () => state.plan().map(t => [t.title, t.flowRound])
  const names = () => (state.valueOf('course') as FlowCourse).rounds.map(r => r.name)
  const movedLines = (answer: string): string[] => answer.split('\n').filter(line => /^(moved|spostati)/.test(line))
  return { state, clock, at, inRounds, names, movedLines }
}
const light = (...titles: string[]) => titles.map(title => ({ title, tier: 'light' }))
const ranOn = (title: string, from: number, to: number, over: Partial<AgentRun> = {}): AgentRun => worked(title, from, to, { description: title, costUsd: 1, tokens: 1000, ...over })
const batch = (prefix: string, count: number): string[] => Array.from({ length: count }, (_, i) => `${prefix} ${i + 1}`)
// The figures as the terminal writes them: `≈ Claude $2.00, Claude 2k tokens, 10:00`.
const summaryOf = async ($: Engine): Promise<string> => /≈ Claude [^"]*/.exec((await panelOf($)).terminal)?.[0] ?? ''

test('the round field costs every session little', async ($, on) => {
  const { registered } = engine(on, { infos: [] })
  await start($)
  const { round } = (registered.find(t => t.name === 'progress')?.inputSchema as { properties: Record<string, { type: string; description: string }> }).properties
  expect(round?.type).toBe('string')
  expect(round?.description.length).toBeLessThanOrEqual(160)
})

test('a flow that sends no round stores its tasks as it always did', async ($, on) => {
  const { state } = roundFlow(on)
  await progress($, { title: 'Orders', tasks: light('A', 'B') })
  expect(state.plan()).toEqual([{ title: 'A', tier: 'light', after: [] }, { title: 'B', tier: 'light', after: [] }])
  expect(state.valueOf('course')).toEqual({ rounds: [] })
})

test('a full plan with no rounds folds its accepted tasks and moves the open tasks with their runs', { options: { theme: 'classic' } }, async ($, on) => {
  const { state, at, inRounds, movedLines } = roundFlow(on)
  const accepted = batch('Form', 10)
  await progress($, { title: 'Orders', phase: 'delegate', tasks: light(...accepted, 'Export', 'List', 'Guide') })
  const running = run('exporter', { description: 'Export', startedAt: MINUTE })
  await at(5, [...accepted.map(title => ranOn(title, 0, 5)), running])

  const answer = await progress($, { done: 10, tasks: light('Export', 'List', 'Guide') })

  expect(answer).toContain('\nRound 1 was full (10 accepted). Round 2 now holds the open tasks.\n')
  expect(movedLines(answer)).toEqual([])
  expect(state.flow()).toMatchObject({ done: 10, total: 13 })
  expect(state.valueOf('course')).toMatchObject({ rounds: [{ openedAt: 0 }, { openedAt: 5 * MINUTE }] })
  expect(inRounds()).toEqual([...accepted.map(title => [title, undefined]), ['Export', 2], ['List', 2], ['Guide', 2]])
  expect(state.agents().find(a => a.id === running.id)).toEqual(running)
  expect(await listed($)).toEqual(['Open round 1', 'Close round 2', 'Export running', '2. List planned', '3. Guide planned'])
})

test('the progress answer reports an automatic opening in Italian', { options: { language: 'it' } }, async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  const accepted = batch('Modulo', 10)
  await progress($, { title: 'Ordini', round: 'Moduli', tasks: light(...accepted, 'Elenco', 'Guida', 'Esportazione') })
  state.seed(AGENTS, [...accepted.map(title => ranOn(title, 0, 1)), run('exporter', { description: 'Esportazione' })])

  const answer = await progress($, { done: 10, tasks: light('Elenco', 'Guida', 'Esportazione') })

  expect(answer).toContain('\nIl giro 1 era pieno (10 accettati). Il giro 2 ora contiene i compiti aperti.\n')
  expect(answer).not.toContain('spostati in questo giro')
})

test('a second full round folds on its own and keeps the flow total', async ($, on) => {
  const { state, at, inRounds, names, movedLines } = roundFlow(on)
  const first = batch('Form', 10), second = batch('Area', 10)
  await progress($, { title: 'Orders', round: 'Delivery', tasks: light(...first) })
  const firstRuns = first.map(title => ranOn(title, 0, 5))
  await at(5, firstRuns)
  await progress($, { done: 10, tasks: light(...second) })
  await at(10, [...firstRuns, ...second.map(title => ranOn(title, 5, 10))])

  const answer = await progress($, { done: 20, tasks: light('List', 'Export', 'Guide') })

  expect(answer).toContain('\nRound 2 was full (10 accepted). Round 3 now holds the open tasks.\n')
  expect(movedLines(answer)).toEqual([])
  expect(names()).toEqual(['Delivery', 'Delivery', 'Delivery'])
  expect(state.flow()).toMatchObject({ done: 20, total: 23 })
  expect(inRounds()).toEqual([...first.map(title => [title, 1]), ...second.map(title => [title, 2]), ['List', 3], ['Export', 3], ['Guide', 3]])
})

test('a planned task that never ran does not fill the round or change the answer', async ($, on) => {
  const { state, at, inRounds } = roundFlow(on)
  const accepted = batch('Form', 9)
  const tasks = light('List', 'Export', 'Guide')
  await progress($, { title: 'Orders', phase: 'delegate', tasks: [...light(...accepted, 'Unused'), ...tasks] })
  await at(5, accepted.map(title => ranOn(title, 0, 5)))

  const answer = await progress($, { done: 9, total: 12, tasks })

  expect(state.valueOf('course')).toEqual({ rounds: [] })
  expect(state.flow()).toMatchObject({ done: 9, total: 12 })
  expect(inRounds()).toEqual([...accepted, 'List', 'Export', 'Guide'].map(title => [title, undefined]))
  expect(answer).toMatch(/^ok: Tasks 9\/12\nbudget: [^\n]+\nrouting: re-tier each open task/)
  expect(answer).toEqual(await progress($, { done: 9, total: 12, tasks }))
})

test('a course write conflict checks the board again before deciding whether the round is full', async ($, on) => {
  const { state, at, inRounds } = roundFlow(on)
  const first = batch('Form', 9), tasks = light('List', 'Export', 'Guide')
  await progress($, { title: 'Orders', round: 'Forms', tasks: [...light(...first), ...tasks] })
  const settled = first.map(title => ranOn(title, 0, 5))
  await at(5, settled)
  state.beforeNextWrite('course', () => {
    state.seed('course', { rounds: [{ name: 'Forms', openedAt: 0 }] })
    state.seed('plan', [...state.plan(), { title: 'Last form', tier: 'light', after: [], flowRound: 1 }])
    state.seed(AGENTS, [...settled, ranOn('Last form', 0, 5)])
  })

  const answer = await progress($, { done: 10, tasks })

  expect(answer).toContain('\nRound 1 was full (10 accepted). Round 2 now holds the open tasks.\n')
  expect(inRounds()).toContainEqual(['Last form', 1])
  expect(inRounds()).toContainEqual(['List', 2])
})

test('tasks belong to the round their call names, and with none to the one under way', async ($, on) => {
  const { at, inRounds, names } = roundFlow(on)
  await progress($, { title: 'Orders', round: 'Forms', tasks: light('A') })
  await at(5, [ranOn('A', 0, 5)])
  await progress($, { round: 'Areas' })
  await progress($, { tasks: light('B') })
  expect(names()).toEqual(['Forms', 'Areas'])
  expect(inRounds()).toEqual([['A', 1], ['B', 2]])
})

test('the first round of a flow that has tasks comes after them', async ($, on) => {
  const { at, inRounds, names } = roundFlow(on)
  await progress($, { title: 'Orders', tasks: light('A') })
  await at(5, [ranOn('A', 0, 5)])
  await progress($, { round: 'Areas', tasks: light('B') })
  expect(names()).toEqual([undefined, 'Areas'])
  expect(inRounds()).toEqual([['A', undefined], ['B', 2]])
})

test('the name of a closed round opens a new one, the one under way does not', async ($, on) => {
  const { names } = roundFlow(on)
  await progress($, { title: 'Orders', round: 'Forms' })
  await progress($, { round: ' forms ' })
  await progress($, { round: 'Areas' })
  await progress($, { round: 'Forms' })
  expect(names()).toEqual(['Forms', 'Areas', 'Forms'])
})

test('a blank round, or one that is no text, changes nothing and is no error', async ($, on) => {
  const { names } = roundFlow(on)
  await progress($, { title: 'Orders', round: 'Forms' })
  for (const round of ['  ', 7]) expect(await progress($, { round })).toMatch(/^ok: /)
  expect(names()).toEqual(['Forms'])
})

test('a call that opens a round and gives no total adds its tasks to those done', async ($, on) => {
  const { state } = roundFlow(on)
  await progress($, { title: 'Orders', round: 'Forms', tasks: light('A', 'B') })
  expect(state.flow()).toMatchObject({ total: 2, done: 0 })
  await progress($, { done: 2, round: 'Areas', tasks: light('C', 'D', 'E') })
  expect(state.flow()).toMatchObject({ total: 5, done: 2 })
})

test('the total is as it was for a call that gives one, opens no round, or opens one with no tasks', async ($, on) => {
  const { state } = roundFlow(on)
  await progress($, { title: 'Orders', round: 'Forms', total: 7, done: 2, tasks: light('A') })
  expect(state.flow()?.total).toBe(7)
  await progress($, { round: 'Areas' })
  expect(state.flow()?.total).toBe(7)
  await progress($, { round: 'Areas', tasks: light('B', 'C', 'D') })
  expect(state.flow()).toMatchObject({ total: 3, done: 2 })
})

test('a task with runs sent again in a later round goes there with its links, and the answer says which round it left', async ($, on) => {
  const { state, at, inRounds, movedLines } = roundFlow(on)
  await progress($, { title: 'Orders', round: 'Forms', tasks: [...light('A'), { title: 'B', tier: 'light', after: [1] }] })
  await at(5, [ranOn('A', 0, 5), ranOn('B', 0, 5)])
  const answer = await progress($, { round: 'Areas', tasks: [...light('B'), { title: 'C', tier: 'light', after: [1] }] })
  expect(movedLines(answer)).toEqual(['moved to this round with their runs: "B" (from round 1, Forms)'])
  expect(inRounds()).toEqual([['A', 1], ['B', 2], ['C', 2]])
  expect(state.plan().map(t => t.after)).toEqual([[], [1], [2]])
  // Sent once more in the same round it has not moved.
  expect(movedLines(await progress($, { tasks: light('B') }))).toEqual([])
})

test('a task nobody started changes round without a word', async ($, on) => {
  const { inRounds, movedLines } = roundFlow(on)
  await progress($, { title: 'Orders', round: 'Forms', tasks: light('A') })
  expect(movedLines(await progress($, { round: 'Areas', tasks: light('A') }))).toEqual([])
  expect(inRounds()).toEqual([['A', 2]])
})

test('the answer names a round left that had no name, in the language of the panel', { options: { language: 'it' } }, async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await start($)
  await progress($, { title: 'Ordini', tasks: light('A') })
  state.seed(AGENTS, [ranOn('A', 0, 0)])
  expect(await progress($, { round: 'Aree', tasks: light('A') })).toContain('\nspostati in questo giro con le loro esecuzioni: "A" (dal giro 1)\n')
})

test('a new flow starts with no rounds, by a new title or by the same one after the end', async ($, on) => {
  const { state, at, names, inRounds } = roundFlow(on)
  await progress($, { title: 'Orders', round: 'Forms', tasks: light('A') })
  await progress($, { title: 'Invoices', tasks: light('B') })
  expect([names(), inRounds()]).toEqual([[], [['B', undefined]]])
  await progress($, { round: 'Areas', finished: true })
  await at(5)
  await progress($, { title: 'Invoices', tasks: light('C') })
  expect(state.valueOf('course')).toEqual({ rounds: [] })
  expect(inRounds()).toEqual([['C', undefined]])
})

// With savvy flow on, a round with no work takes nothing up.
test('a flow taken up after its end with no title keeps its tasks, no longer in the rounds it had', async ($, on) => {
  const { state, at, names, inRounds } = roundFlow(on)
  await progress($, { title: 'Orders', round: 'Forms', tasks: light('A') })
  await at(5, [ranOn('A', 0, 5)])
  await progress($, { round: 'Areas', tasks: light('B') })
  await at(9, [ranOn('A', 0, 5), ranOn('B', 5, 9)])
  await progress($, { finished: true, standing: false })
  await progress($, { round: 'More' })
  expect(names()).toEqual([undefined, 'More'])
  expect(inRounds()).toEqual([['A', undefined], ['B', undefined]])
  expect(state.valueOf('course')).not.toHaveProperty('finishedAt')
})

test('state an earlier version saved reads as a flow with no rounds, and its first name is round 2', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  state.seed(FLOW, THREE_TASKS)
  state.seed('plan', TASKS)
  state.seed(AGENTS, [run('w1', FIRST_DONE)])
  state.seed('shown', { flow: THREE_TASKS, agents: [run('w1', FIRST_DONE)], plan: TASKS, now: 10_000 })
  await start($)
  expect(await summaryOf($)).toBe('≈ Claude $2.40, Claude 1k tokens, 0:04')
  await progress($, { round: 'Areas', tasks: light('New') })
  expect((state.valueOf('course') as FlowCourse).rounds.map(r => r.name)).toEqual([undefined, 'Areas'])
  expect(state.plan().map(t => [t.title, t.flowRound])).toEqual([['API orders', undefined], ['New', 2]])
})

test('the rounds and the end outlive a reload', async ($, on) => {
  const { state } = engine(on, { infos: [] })
  await progress($, { title: 'Orders', round: 'Forms', tasks: light('A') })
  await progress($, { finished: true })
  const before = state.valueOf('course')
  await start($)
  expect(state.flow()).toMatchObject({ title: 'Orders', isFinished: true })
  expect(state.valueOf('course')).toEqual(before)
  expect(before).toMatchObject({ rounds: [{ name: 'Forms' }], finishedAt: 10_000 })
})

// Two days of a flow: ten minutes one day, five the next.
const TWO_DAYS = [ranOn('A', 0, 10), ranOn('B', 1440, 1445)]

test('the time is the time at work: the night between two days is not in it', async ($, on) => {
  const { at } = roundFlow(on)
  await progress($, { title: 'Orders', tasks: light('A', 'B') })
  await at(1445, TWO_DAYS)
  expect(await summaryOf($)).toBe('≈ Claude $2.00, Claude 2k tokens, 15:00')
})

const LOOK_UP = ranOn('Where is it', 1500, 1530, { type: 'Explore', costUsd: 5 })
for (const [name, afterwards] of Object.entries<Record<string, unknown>[]>({
  'with nothing said after it': [], 'closed a second time after them': [{ finished: true }], 'its list cleared after them': [{ clearFinished: true }],
})) test(`a look-up after the end changes neither the flow's cost, tokens nor time: ${name}`, async ($, on) => {
  const { at } = roundFlow(on)
  await progress($, { title: 'Orders', tasks: light('A', 'B') })
  await at(1445, TWO_DAYS)
  await progress($, { finished: true, done: 2 })
  await at(1530, [...TWO_DAYS, LOOK_UP])
  for (const input of afterwards) await progress($, input)
  expect(await summaryOf($)).toBe('≈ Claude $2.00, Claude 2k tokens, 15:00')
})

test('the desktop header, the compact panel and the Gantt leave a look-up out too', async ($, on) => {
  const { state, at } = roundFlow(on)
  await progress($, { title: 'Orders', tasks: light('A', 'B') })
  await at(1445, TWO_DAYS)
  await progress($, { finished: true })
  await at(1530, [...TWO_DAYS, LOOK_UP])
  expect((await headerOf($)).source).toContain('>Claude $2.00</text>')
  expect((await headerOf($)).source).toContain('>15:00</text>')
  state.seed('panel', { isCompact: true, isDoneCollapsed: false, autoOpenedFor: '' })
  expect((await headerOf($)).source).toContain('$2.00')
  expect((await headerOf($)).source).not.toContain('$7.00')
  state.seed('panel', { isCompact: false, isDoneCollapsed: false, autoOpenedFor: '' })
  await pressed($, 'gantt')
  const words = textsOf((await screenOf($)).board).join('\n')
  expect(words).toContain('$2.00')
  expect(words).not.toContain('$7.00')
})

// ---------------------------------------------------------------------------
// Where the money went: one cost for the flow, the orchestrator's own part in it.

const boardTexts = async ($: Engine): Promise<string[]> => textsOf((await screenOf($)).board)
/** What the money's section says, from its title on. */
const moneyTexts = async ($: Engine, title = 'Where the money went'): Promise<string[]> => {
  const texts = await boardTexts($)
  return texts.includes(title) ? texts.slice(texts.indexOf(title)) : []
}

test('the header, the card of the Gantt and the money under it give one cost, with the orchestrator in it', async ($, on) => {
  const { step, state } = onLedger($, on, 20)
  await start($)
  await progress($, { title: 'Orders', total: 2, tasks: light('worker', 'Export') })
  await step(undefined, 5)
  await spawn($, 'worker')
  await step('worker', 2)
  await resume($, 'worker')
  await step('worker', 1, 0, 't2')
  state.seed('shown', null)

  expect((await headerOf($)).source).toContain('>Claude $8.00</text>')
  expect(await summaryOf($)).toContain('≈ Claude $8.00')
  await pressed($, 'gantt')
  expect((await boardTexts($)).filter(t => t === '$8.00')).toHaveLength(2)
  expect(await moneyTexts($)).toEqual(['Where the money went', '$8.00', 'Orchestrator', '$5.00', '63%', 'Tasks, first round', '$2.00', '25%', 'Further rounds', '$1.00', '12%',
    'The costliest tasks', 'worker', '$3.00'])
})

test('a flow with nothing but its orchestrator at work has a cost already', async ($, on) => {
  const { step, state } = onLedger($, on, 20)
  await start($)
  await progress($, { title: 'Orders', total: 1, tasks: light('Export') })
  await step(undefined, 1.25)
  state.seed('shown', null)
  expect((await headerOf($)).source).toContain('>Claude $1.25</text>')
  await pressed($, 'gantt')
  expect(await moneyTexts($)).toEqual(['Where the money went', '$1.25', 'Orchestrator', '$1.25', '100%'])
})

for (const [language, title, unknown] of [['en', 'Where the money went', "Orchestrator's cost is not known here"], ['it', 'Dove sono andati i soldi', 'Il costo del direttore qui non è noto']] as const) {
  test(`${language}: with no ledger the figures are the workers', and the section says what it does not know`, { options: { language } }, async ($, on) => {
    const { state } = roundFlow(on)
    await start($)
    await progress($, { title: 'Orders', tasks: light('A', 'B') })
    state.seed(AGENTS, [ranOn('A', 0, 10), ranOn('B', 0, 10, { status: 'failed' })])
    state.seed('shown', null)
    expect((await headerOf($)).source).toContain('>Claude $2.00</text>')
    await pressed($, 'gantt')
    const texts = await moneyTexts($, title)
    expect(texts.slice(0, 2)).toEqual([title, '$2.00'])
    expect(texts).toContain(unknown)
    expect(texts.filter(t => t.endsWith('%'))).toEqual(['50%', '50%'])
  })
}

test('runs with no flow, and a flow with no cost, have no money under their Gantt', async ($, on) => {
  const { state, at } = roundFlow(on)
  await at(20, [ranOn('Look around', 0, 10)])
  await pressed($, 'gantt')
  expect(await boardTexts($)).toContain('Look around')
  expect(await moneyTexts($)).toEqual([])
  state.seed(AGENTS, [])
  await progress($, { title: 'Orders', tasks: light('A') })
  await pressed($, 'gantt')
  expect(await boardTexts($)).toContain('Plan over time')
  expect(await moneyTexts($)).toEqual([])
})

test('a flow whose bar was put away keeps its money under the plan', async ($, on) => {
  const { state, at } = roundFlow(on)
  await progress($, { title: 'Orders', tasks: light('A') })
  await at(20, [ranOn('A', 0, 10)])
  state.seed(FLOW, null)
  await pressed($, 'gantt')
  expect((await moneyTexts($)).slice(0, 2)).toEqual(['Where the money went', '$1.00'])
})

test('a look-up after the end is in no part of the flow', async ($, on) => {
  const { at } = roundFlow(on)
  await progress($, { title: 'Orders', tasks: light('A', 'B') })
  await at(20, [ranOn('A', 0, 10), ranOn('Look around', 0, 10, { costUsd: 3 })])
  await progress($, { finished: true })
  await at(1530, [ranOn('A', 0, 10), ranOn('Look around', 0, 10, { costUsd: 3 }), LOOK_UP])
  await pressed($, 'gantt')
  const texts = await moneyTexts($)
  expect(texts[1]).toBe('$4.00')
  expect(texts.slice(texts.lastIndexOf('Outside the plan')).slice(0, 3)).toEqual(['Outside the plan', '$3.00', '75%'])
})

test("the parts are the flow's cost, Claude's and Codex's, a session resumed by several rows counted once", () => {
  const plan = light('A', 'B').map(t => ({ ...t, after: [] }))
  const course = { rounds: [], spentBefore: { sessionUsd: 10, workersUsd: 0 } }
  const usage: UsageReadings = { statuses: { first: codexStatusOf('s1', 4)!, second: codexStatusOf('s1', 9)!, other: codexStatusOf('s2', 2)! }, spentUsd: { claude: 17 }, ledger: { usd: 17, at: 1 } }
  const relayOn = (title: string, from: number, codexStatus: string, over: Partial<AgentRun> = {}) => ranOn(title, from, from + 5, { id: `${title}${from}`, type: 'savvy-codex-sol', costUsd: .5, codexStatus, ...over })
  const view: PaneView = { flow: flowOf({ tasks: plan }), plan, course, usage, now: 0,
    past: [relayOn('A', 0, 'first'), ranOn('Gone', 0, 5, { id: 'gone', costUsd: 1 })].map(a => ({ ...a, isTask: true })),
    agents: [relayOn('A', 10, 'second', { round: 2 }), relayOn('B', 10, 'other', { status: 'failed' })] }
  const money = flowMoney(view)
  expect(money).toEqual({ parts: { orchestrator: 4.5, firstRound: 5.5, furtherRounds: 5.5, stopped: 2.5, outside: 0 }, families: { claude: 7, codex: 11 }, isOrchestratorKnown: true,
    tasks: [{ title: 'A', families: { claude: 1, codex: 9 }, firstRound: 4.5, furtherRounds: 5.5, stopped: 0 }, { title: 'B', families: { claude: .5, codex: 2 }, firstRound: 0, furtherRounds: 0, stopped: 2.5 }, { title: 'Gone', families: { claude: 1, codex: 0 }, firstRound: 1, furtherRounds: 0, stopped: 0 }] })
  const { claude, codex } = flowTotals(view, [...view.past!, ...view.agents], 0)
  expect([claude.cost, codex.cost]).toEqual([7, 11])
})

// A dollar takes 0.4% of Claude's 5 hours and 0.04% of its week, 13% and 2% of Codex's.
const BOTH_RATES: KeptRates = { claude: { fiveHour: [{ resetsAt: budgetWindow().resetsAt, rate: 0.4 }], week: [{ resetsAt: budgetWindow().resetsAt, rate: 0.04 }] },
  codex: { fiveHour: [{ resetsAt: budgetWindow().resetsAt, rate: 13 }], week: [{ resetsAt: budgetWindow().resetsAt, rate: 2 }] } }
/** A flow of two finished tasks: A cost Claude $9, B a relay's $0.10 and Codex `codexUsd`. */
const twoPlans = async ($: Engine, on: On, { kept = BOTH_RATES, codexUsd = 2 }: { kept?: KeptRates; codexUsd?: number } = {}) => {
  const flowing = roundFlow(on)
  await start($)
  await progress($, { title: 'Orders', tasks: light('A', 'B') })
  flowing.state.seed(AGENTS, [ranOn('A', 0, 10, { costUsd: 9 }), ranOn('B', 0, 10, { type: 'savvy-flow:savvy-codex-sol', costUsd: .1, codexStatus: 'one' })])
  flowing.state.seed('usage', { statuses: { one: codexStatusOf('s1', codexUsd)! } })
  flowing.state.seed('planRates', kept)
  flowing.state.seed('shown', null)
  return flowing
}
/** The columns of a panel just under 430 px wide. */
const PANEL_430 = 54
/** The header's texts from the cost's label to the tokens', and what its alternative text says of the costs. */
const headerCostsOf = async ($: Engine, bodyColumns?: number) => {
  const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, bodyColumns: bodyColumns ?? PANE.props.bodyColumns }, surface: 'desktop' })
  const [header] = await ui.findAll({ type: 'Svg' })
  await ui.unmount()
  const texts = [...String(header?.props.source).matchAll(/<text [^>]*>([^<]*)</g)].map(m => m[1] ?? '')
  const from = texts.findIndex(t => /^(Cost|Costo) /.test(t))
  return { texts: texts.slice(from, from + 3), alt: /≈ (.*), Claude /.exec(String(header?.props.alt))?.[1] }
}

for (const [language, label, claude, codex] of [['en', 'Cost ≈ · 5h', '5h 4%', '5h 26%'], ['it', 'Costo ≈ · 5 ore', '5 ore 4%', '5 ore 26%']] as const) {
  test(`${language}: the header gives each family's cost with the share of its own 5 hours, and says so in words`, { options: { language, theme: 'classic' } }, async ($, on) => {
    await twoPlans($, on)
    expect(await headerCostsOf($)).toEqual({ texts: [label, 'Claude $9.10 · 4%', 'Codex $2.00 · 26%'], alt: `Claude $9.10 (${claude}) · Codex $2.00 (${codex})` })
  })
}

for (const [language, label, claude, codex] of [['en', 'Cost ≈ · week', 'week 0.4%', 'week 20%'], ['it', 'Costo ≈ · settimana', 'settimana 0.4%', 'settimana 20%']] as const) {
  test(`${language}: once a family is over the whole 5 hours, both shares of the header are of the week, which the label names`, { options: { language, theme: 'classic' } }, async ($, on) => {
    await twoPlans($, on, { codexUsd: 10 })
    expect(await headerCostsOf($, PANEL_430)).toEqual({ texts: [label, 'Claude $9.10 · 0.4%', 'Codex $10.0 · 20%'], alt: `Claude $9.10 (${claude}) · Codex $10.0 (${codex})` })
  })
}

test('with no room for one of its lines, the header keeps all its dollars alone', { options: { theme: 'classic' } }, async ($, on) => {
  // Claude's line would fit; Codex's would not.
  await twoPlans($, on, { codexUsd: 1200 })
  expect(await headerCostsOf($, 52)).toEqual({ texts: ['Cost ≈', 'Claude $9.10', 'Codex $1200.0'], alt: 'Claude $9.10 · Codex $1200.0' })
  expect((await headerCostsOf($, 100)).texts).toEqual(['Cost ≈ · week', 'Claude $9.10 · 0.4%', 'Codex $1200.0 · 2400%'])
})

test('a family with no rate has its dollars alone in the header, beside the other with its share', { options: { theme: 'classic' } }, async ($, on) => {
  await twoPlans($, on, { kept: { claude: BOTH_RATES.claude! } })
  expect(await headerCostsOf($)).toEqual({ texts: ['Cost ≈ · 5h', 'Claude $9.10 · 4%', 'Codex $2.00'], alt: 'Claude $9.10 (5h 4%) · Codex $2.00' })
})

test("the money of the Gantt and a worker's card have the shares too, each worker's of its own plan", { options: { theme: 'classic' } }, async ($, on) => {
  await twoPlans($, on)
  await pressed($, 'gantt')
  const texts = await moneyTexts($)
  expect(texts.slice(0, 6)).toEqual(['Where the money went', '$11.1', 'Claude', '5h 4% · week 0.4%', 'Codex', '5h 26% · week 4%'])
  expect(texts.slice(texts.indexOf('The costliest tasks'))).toEqual(['The costliest tasks', '% of the 5 hours', 'A', '$9.00 · 4%', 'B', '$2.10 · 26%'])
  await pressLabel($, 'A: A')
  expect(await boardTexts($)).toEqual(expect.arrayContaining(['Cost · 5h', '$9.00 · 4%']))
  await pressed($, 'back')
  await pressLabel($, 'B: B')
  expect(await boardTexts($)).toEqual(expect.arrayContaining(['Cost · 5h', '$2.00 · 26%']))
})

test('the terminal says the dollars as it did, whatever the rates', { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = await twoPlans($, on)
  // The handles of the buttons change at each drawing.
  const inTerminal = async () => (await panelOf($)).terminal.replace(/"handle":\d+/g, '')
  const shared = await inTerminal()
  state.seed('planRates', {})
  expect(shared).toBe(await inTerminal())
  expect(await summaryOf($)).toContain('≈ Claude $9.10 · Codex $2.00, ')
})

test("the panel's copy carries the rates, and one an earlier version saved draws the dollars alone", { options: { theme: 'classic' } }, async ($, on) => {
  const { state, clock } = await twoPlans($, on)
  const usage = state.usage()
  await clock.advance(1000)
  await progress($, {})
  // No status file is on the test's disk, so the readings go at the first look: the copy gets them back.
  const { rates, ...older } = { ...(state.valueOf('shown') as PaneView), usage }
  expect(rates).toEqual({ claude: { fiveHour: 0.4, week: 0.04 }, codex: { fiveHour: 13, week: 2 } })
  state.seed('shown', older)
  expect((await headerCostsOf($)).texts).toEqual(['Cost ≈', 'Claude $9.10', 'Codex $2.00'])
  await pressed($, 'gantt')
  state.seed('shown', older)
  expect((await moneyTexts($)).filter(t => /5h|5 hours/.test(t))).toEqual([])
})

test('while nothing is measured the copy has no field for the rates', async ($, on) => {
  const { state, clock } = await twoPlans($, on, { kept: {} })
  await clock.advance(1000)
  await progress($, {})
  expect(state.valueOf('shown')).toMatchObject({ now: expect.any(Number) })
  expect(state.valueOf('shown')).not.toHaveProperty('rates')
})

test('a run under way at the end, and a finished task taken up again after it, are the flow\'s', async ($, on) => {
  const { at } = roundFlow(on)
  await progress($, { title: 'Orders', tasks: light('A') })
  await at(20, [ranOn('A', 0, 10)])
  await progress($, { finished: true })
  await at(60, [ranOn('A', 0, 10), ranOn('Last look', 15, 25), ranOn('a', 40, 45, { id: 'again', agentId: 'again' })])
  expect(await summaryOf($)).toBe('≈ Claude $3.00, Claude 3k tokens, 25:00')
})

test('with runs only outside the flow the header gives theirs', async ($, on) => {
  const { at } = roundFlow(on)
  await progress($, { title: 'Orders' })
  await progress($, { finished: true })
  await at(1530, [LOOK_UP])
  expect(await summaryOf($)).toBe('≈ Claude $5.00, Claude 1k tokens, 30:00')
})

for (const [language, words] of Object.entries({ en: ['attempt 2', 'another attempt: A'], it: ['tentativo 2', 'altro tentativo: A'] })) test(`a task given back is an attempt, never a round, in the list, the terminal, the chip and the letter (${language})`, { options: { language, theme: 'classic' } }, async ($, on) => {
  const { state } = await working($, on, { tasks: light('A'), rows: [run('w2', { description: 'A', round: 2 })] })
  const { rows, terminal } = await panelOf($)
  expect(rows[0]).toContain(words[0])
  expect(terminal).toContain(words[0])
  state.seed('view', 'circuit')
  const { circuit } = await paneOf($)
  for (const word of words) expect(circuit).toContain(word)
  expect(`${rows[0]}${terminal}${circuit}`).not.toMatch(/\b(round|giro) \d/)
})

// ---------------------------------------------------------------------------
// The circuit's lines: a round, or what ran outside the flow, opened and closed by a press.

const titlesIn = (source: string): string[] => [...source.matchAll(/<g class="chip".*?<!--chip-->/g)].map(([g]) => ['A', 'B', 'C', 'D', 'Where is it'].find(t => new RegExp(`>(?:\\d+\\. )?${t}<`).test(g)) ?? '')
const LINE_LABEL = /^(Open|Close|Apri|Chiudi) /
/** The circuit's chips, and what its lines say when pressed. */
const linesShown = async ($: Engine) => {
  const { circuit, buttons } = await paneOf($)
  return { chips: titlesIn(circuit), lines: buttons.filter(b => LINE_LABEL.test(b)) }
}
// Two rounds, A and B in the first and C in the second, under way at minute 20.
const inTwoRounds = async ($: Engine, on: On) => {
  const flowing = roundFlow(on)
  flowing.state.seed('view', 'circuit')
  await progress($, { title: 'Orders', round: 'Forms', tasks: light('A', 'B') })
  await flowing.at(10, [ranOn('A', 0, 5), ranOn('B', 0, 10)])
  await progress($, { round: 'Areas', tasks: light('C') })
  await flowing.at(20, [ranOn('A', 0, 5), ranOn('B', 0, 10), ranOn('C', 10, 15)])
  return flowing
}

test('a press opens a folded round, another closes it, and the one under way can be closed too', async ($, on) => {
  await inTwoRounds($, on)
  expect(await linesShown($)).toEqual({ chips: ['C'], lines: ['Open round 1: Forms', 'Close round 2: Areas'] })
  await pressLabel($, 'Open round 1: Forms')
  expect(await linesShown($)).toEqual({ chips: ['A', 'B', 'C'], lines: ['Close round 1: Forms', 'Close round 2: Areas'] })
  await pressLabel($, 'Close round 1: Forms')
  await pressLabel($, 'Close round 2: Areas')
  expect(await linesShown($)).toEqual({ chips: [], lines: ['Open round 1: Forms', 'Open round 2: Areas'] })
})

test('a round opened by hand is still open after a redraw and once the next round starts; the one before it folds', async ($, on) => {
  const { state, at } = await inTwoRounds($, on)
  await pressLabel($, 'Open round 1: Forms')
  state.seed('shown', null)
  await at(25)
  expect((await linesShown($)).chips).toEqual(['A', 'B', 'C'])
  await progress($, { round: 'Errors', tasks: light('D') })
  expect(await linesShown($)).toEqual({ chips: ['A', 'B', 'D'], lines: ['Close round 1: Forms', 'Open round 2: Areas', 'Close round 3: Errors'] })
})

test('a press shows at once while the panel still draws its copy, and is kept through a reload', async ($, on) => {
  const { state } = await inTwoRounds($, on)
  state.seed('shown', { flow: state.flow(), agents: state.agents(), past: [], plan: state.plan(), course: state.valueOf('course'), now: 20 * MINUTE })
  await pressLabel($, 'Open round 1: Forms')
  expect((await linesShown($)).chips).toEqual(['A', 'B', 'C'])
  const kept = state.valueOf('linePresses')
  await start($)
  expect(state.valueOf('linePresses')).toEqual(kept)
})

for (const [name, calls] of Object.entries<Record<string, unknown>[]>({
  'a new flow': [{ title: 'Invoices', round: 'Forms', tasks: light('A', 'B') }],
  'the flow taken up again after its end': [{ finished: true }, { tasks: light('A', 'B') }],
})) test(`${name} forgets what was opened and closed by hand`, async ($, on) => {
  const { state } = await inTwoRounds($, on)
  await pressLabel($, 'Open round 1: Forms')
  expect(state.valueOf('linePresses')).toHaveLength(1)
  for (const input of calls) await progress($, input)
  expect(state.valueOf('linePresses')).toEqual([])
})

test('what ran outside the flow is a line with its agents and their cost, that a press opens', { options: { language: 'it', theme: 'classic' } }, async ($, on) => {
  // Started, for the language: the clock stands still, or it would tick through a day.
  const { state } = engine(on, { infos: [] }, 5 * MINUTE)
  await start($)
  state.seed('view', 'circuit')
  await progress($, { title: 'Ordini', tasks: light('A') })
  await progress($, { finished: true, done: 1 })
  state.seed(AGENTS, [ranOn('A', 0, 5), LOOK_UP])
  state.seed('shown', null)
  expect(await linesShown($)).toEqual({ chips: ['A'], lines: ['Apri ciò che è fuori dal flow'] })
  const { circuit } = await paneOf($)
  expect(circuit).toContain('>1 agente · $5.00<')
  expect(circuit).toContain('>1/1 consegnato · 1 worker<')
  await pressLabel($, 'Apri ciò che è fuori dal flow')
  expect(await linesShown($)).toEqual({ chips: ['A', 'Where is it'], lines: ['Chiudi ciò che è fuori dal flow'] })
})

test('a chip of a round opened by hand opens its worker\'s card, and Back finds the round open', async ($, on) => {
  const { state } = await inTwoRounds($, on)
  await pressLabel($, 'Open round 1: Forms')
  await pressLabel($, 'A: A')
  expect(state.valueOf('opened')).toMatchObject({ kind: 'worker' })
  await pressed($, 'back')
  expect((await linesShown($)).chips).toEqual(['A', 'B', 'C'])
})

test('a round that opens folds the one before with a movement; a press moves nothing', async ($, on) => {
  const { at } = await inTwoRounds($, on)
  await progress($, { round: 'Errors', tasks: light('D') })
  await at(20.1)
  expect((await paneOf($)).actors?.source).toContain('class="sv-fold"')
  await pressLabel($, 'Open round 1: Forms')
  expect((await paneOf($)).actors?.source).not.toMatch(/sv-fold|sv-trip/)
})

test('a round named before any of its tasks is there already', async ($, on) => {
  const { state } = roundFlow(on)
  state.seed('view', 'circuit')
  await progress($, { title: 'Orders', round: 'Forms' })
  expect(await linesShown($)).toEqual({ chips: [], lines: ['Close round 1: Forms'] })
})

// ---------------------------------------------------------------------------
// The same lines in the list and in the Gantt.

const showList = (state: { seed: (key: string, value: unknown) => void }): void => state.seed('view', 'list')
/** The list from top to bottom: its lines by what a press on them does, its rows by title and state. */
const listed = async ($: Engine): Promise<string[]> => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const said = (await ui.findAll({ type: 'Svg' })).map(e => String(e.props.alt)).slice(1)
  await ui.unmount()
  return said.map(alt => alt.replace(/: .*(finished|running|planned)$/, ' $1'))
}
/** The terminal's list the same way, its buttons and its rows as they are written. */
const written = async ($: Engine): Promise<string[]> => {
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const tree = JSON.stringify(await ui.drawn())
  await ui.unmount()
  return [...tree.matchAll(/"label":"([^"]*)"|"▣"\]\},\{"type":"Text","props":\{"bold":true,"wrap":"truncate-end"\},"children":\["([^"]*)"|"▢"\]\}," ","?\d+"?,"\. ","([^"]*)"/g)].map(([, label, row, planned]) => label ?? row ?? planned ?? '')
}

test('the list docks a running tester and an ended tester directly after their respective developers', { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = await working($, on, { now: 60_000, tasks: light('Orders', 'Export'), rows: [
    run('a', { description: 'Orders', startedAt: 1000 }),
    run('b', { description: 'Export', startedAt: 2000, status: 'done', endedAt: 10_000 }),
    run('ta', { description: 'Tester · Orders', type: 'savvy-flow:savvy-tester', startedAt: 3000, testOf: { agentId: 'a', title: 'Orders' } }),
    run('tb', { description: 'Tester · Export', type: 'savvy-flow:savvy-tester', startedAt: 4000, status: 'done', endedAt: 9000, testOf: { agentId: 'b', title: 'Export' } }),
  ] })
  showList(state)
  expect(await listed($)).toEqual(['Orders running', 'Tester · Orders running', 'Export finished', 'Tester · Export finished'])
  const { layers } = await screenOf($)
  expect(layers.map(l => String(l.source)).join('')).toContain('#7fb4d8')
})

test('a finished tester sits after its running developer while finished rows are shown', async ($, on) => {
  const { state } = await working($, on, { tasks: light('Orders', 'Export'), rows: [
    run('other', { description: 'Export', startedAt: 1000 }),
    run('developer', { description: 'Orders', startedAt: 2000 }),
    run('reviewer', { description: 'Tester · Orders', type: 'savvy-flow:savvy-tester', startedAt: 3000, status: 'done', endedAt: 4000,
      testOf: { agentId: 'developer', title: 'Orders' } }),
  ] })
  showList(state)
  expect(await listed($)).toEqual(['Orders running', 'Tester · Orders finished', 'Export running'])
  await pressLabel($, '▾ Finished · 1')
  expect(await listed($)).toEqual(['Orders running', 'Export running'])
})

test('each round of the list has its rows under its line: those at work, the finished ones, both newest first, and the planned ones, with no other heading', { options: { theme: 'classic' } }, async ($, on) => {
  const { state, at } = await inTwoRounds($, on)
  showList(state)
  await progress($, { tasks: light('C', 'D', 'E', 'F') })
  await at(20, [ranOn('A', 0, 5), ranOn('B', 0, 10), ranOn('C', 10, 15), ranOn('D', 11, 16), ranOn('E', 16, 0, { status: 'running', endedAt: undefined }), ranOn('Look around', 17, 18)])
  expect(await listed($)).toEqual(['Open round 1: Forms', 'Close round 2: Areas', 'E running', 'Look around finished', 'D finished', 'C finished', '4. F planned'])
  await pressLabel($, 'Open round 1: Forms')
  expect(await listed($)).toEqual(['Close round 1: Forms', 'B finished', 'A finished', 'Close round 2: Areas', 'E running', 'Look around finished', 'D finished', 'C finished', '4. F planned'])
  const { tree, buttons } = await paneOf($)
  expect(tree).not.toMatch(/At work ·|Planned ·/)
  expect(buttons.filter(b => /Finished ·/.test(b))).toEqual([])
})

test('the rows of the list are the same with rounds as with none, only under their lines', { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = await working($, on, { tasks: light('A', 'B', 'C'), history: [{ ...ranOn('A', 0, 5, { id: 'w1', agentId: 'w1' }), isTask: true }], rows: [ranOn('B', 6, 9, { id: 'w1', agentId: 'w1' }), ranOn('Look', 7, 8)] })
  showList(state)
  const rows = await listed($)
  expect([...rows].sort()).toEqual(['3. C planned', 'A finished', 'B finished', 'Look finished'])
  state.seed('plan', state.plan().map((t, i) => ({ ...t, flowRound: i + 1 })))
  state.seed('course', { rounds: [{ openedAt: 0 }, { name: 'Two', openedAt: 6 * MINUTE }, { name: 'Three', openedAt: 9 * MINUTE }] })
  state.seed('linePresses', [1, 2].map(n => ({ line: `round:${n}`, isOpen: true, at: n })))
  state.seed('shown', null)
  expect(await listed($)).toEqual(['Close round 1', 'A finished', 'Close round 2: Two', 'Look finished', 'B finished', 'Close round 3: Three', '3. C planned'])
})

test('the list drawn from the copy the panel holds has its rows under their lines too', { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = await inTwoRounds($, on)
  showList(state)
  const live = await listed($)
  state.seed('shown', JSON.parse(JSON.stringify({ flow: state.flow(), agents: state.agents(), past: [], plan: state.plan(), course: state.valueOf('course'), now: 20 * MINUTE })))
  expect(live).toEqual(['Open round 1: Forms', 'Close round 2: Areas', 'C finished'])
  expect(await listed($)).toEqual(live)
})

test('in a list with rounds Clear finished is among the buttons at the top while a finished row is there, and the count of a line stays', { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = await inTwoRounds($, on)
  showList(state)
  await pressLabel($, 'Open round 1: Forms')
  const before = await paneOf($)
  expect(before.buttons.indexOf('Clear finished')).toBeGreaterThan(before.buttons.indexOf('Gantt'))
  expect(before.buttons.indexOf('Clear finished')).toBeLessThan(before.buttons.indexOf('Close round 1: Forms'))
  await pressed($, 'clear-done')
  expect(await listed($)).toEqual(['Close round 1: Forms', 'Close round 2: Areas'])
  const after = await paneOf($)
  expect(after.buttons).not.toContain('Clear finished')
  for (const { others } of [before, after]) expect(others.join('')).toContain('>2 tasks · 10m<')
})

test('a planned task stays under its own round when the next one opens', { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = roundFlow(on)
  showList(state)
  await progress($, { title: 'Orders', round: 'Forms', tasks: light('A') })
  await progress($, { round: 'Areas' })
  await pressLabel($, 'Open round 1: Forms')
  expect(await listed($)).toEqual(['Close round 1: Forms', '1. A planned', 'Close round 2: Areas'])
})

test('in the terminal the lines are buttons of plain text, and a press opens the rows under one', { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = await inTwoRounds($, on)
  showList(state)
  await progress($, { tasks: light('C', 'D') })
  const linesOn = async () => (await written($)).slice((await written($)).findIndex(t => /[▸▾]/.test(t)))
  expect(await linesOn()).toEqual(['▸ ✓ Round 1 · Forms   2 tasks · 10m', '▾ ○ Round 2 · Areas   1 of 2 · 5m', 'C', 'D'])
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'open-line:round:1' })
  await ui.unmount()
  expect(await linesOn()).toEqual(['▾ ✓ Round 1 · Forms   2 tasks · 10m', 'B', 'A', '▾ ○ Round 2 · Areas   1 of 2 · 5m', 'C', 'D'])
  expect((await paneOf($, 'terminal')).buttons.filter(b => b === 'Clear finished')).toHaveLength(1)
})

test('with no rounds the list keeps its headings, and what ran outside the flow goes under its line', { options: { theme: 'classic' } }, async ($, on) => {
  const { state, at } = roundFlow(on)
  showList(state)
  await progress($, { title: 'Orders', tasks: light('A') })
  await at(5, [ranOn('A', 0, 5)])
  const alone = await listed($)
  await progress($, { finished: true, done: 1 })
  await at(1531, [ranOn('A', 0, 5), LOOK_UP])
  expect(alone).toEqual(['A finished'])
  expect(await listed($)).toEqual(['A finished', 'Open what ran outside the flow'])
  expect((await paneOf($)).buttons).toEqual(expect.arrayContaining(['▾ Finished · 1', 'Clear finished']))
  await pressLabel($, 'Open what ran outside the flow')
  expect(await listed($)).toEqual(['A finished', 'Close what ran outside the flow', 'Where is it finished'])
})

test('the compact panel has no lines', { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = await inTwoRounds($, on)
  showList(state)
  state.seed('panel', { isCompact: true, isDoneCollapsed: false, autoOpenedFor: '' })
  for (const surface of ['desktop', 'terminal'] as const) expect((await paneOf($, surface)).buttons.filter(b => /round/i.test(b))).toEqual([])
})

const ganttRows = ({ labels }: { labels: string[] }): string[] => labels.filter(l => LINE_LABEL.test(l) || /^[A-Z]: /.test(l))

test('a round opened in one view is open in the other two', { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = await inTwoRounds($, on)
  await pressLabel($, 'Open round 1: Forms')
  showList(state)
  expect(await listed($)).toEqual(['Close round 1: Forms', 'B finished', 'A finished', 'Close round 2: Areas', 'C finished'])
  await pressed($, 'gantt')
  expect(ganttRows(await screenOf($))).toEqual(['Close round 1: Forms', 'A: A', 'B: B', 'Close round 2: Areas', 'C: C'])
  await pressLabel($, 'Close round 2: Areas')
  await pressed($, 'back')
  expect(await listed($)).toEqual(['Close round 1: Forms', 'B finished', 'A finished', 'Open round 2: Areas'])
  state.seed('view', 'circuit')
  expect(await linesShown($)).toEqual({ chips: ['A', 'B'], lines: ['Close round 1: Forms', 'Open round 2: Areas'] })
})

test('a press on a line of the Gantt redraws it at once, and its entrance does not play again', { options: { theme: 'classic' } }, async ($, on) => {
  const { state, at } = await inTwoRounds($, on)
  showList(state)
  await pressed($, 'gantt')
  expect((await screenOf($)).actors).toContain('gt-wipe')
  await at(21)
  state.seed('shown', { flow: state.flow(), agents: state.agents(), past: [], plan: state.plan(), course: state.valueOf('course'), now: 21 * MINUTE })
  await pressLabel($, 'Open round 1: Forms')
  const screen = await screenOf($)
  expect(ganttRows(screen)).toEqual(['Close round 1: Forms', 'A: A', 'B: B', 'Close round 2: Areas', 'C: C'])
  expect(screen.actors).not.toContain('gt-wipe')
})

test("Back from a worker's card opened in the Gantt finds the Gantt with the same lines open", { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = await inTwoRounds($, on)
  showList(state)
  await pressed($, 'gantt')
  await pressLabel($, 'Open round 1: Forms')
  const before = ganttRows(await screenOf($))
  await pressLabel($, 'A: A')
  expect((await screenOf($)).kind).toBe('card')
  await pressed($, 'back')
  const screen = await screenOf($)
  expect([screen.kind, ganttRows(screen)]).toEqual(['gantt', before])
  expect(before).toContain('B: B')
})

// ---------------------------------------------------------------------------
// The popup of a phase, and the phase in a worker's card.

const phaseCard = (id = ORDER.id, title = 'Orders'): string => cardOf(id).replace('Orders', title)
  + '| **P1** Count orders | Each order has a row | ✅ — seen in use |\n| **P2** Load orders | No order is lost | 📋 |\n\n'
/** What the popup of a phase says, none when there is none. */
const popupIn = async ($: Engine): Promise<string[]> => {
  const { layers } = await screenOf($)
  return layers.length > 2 ? textsOf(String(layers[2]?.source)) : []
}
// The one under way: what the flow has done takes the place of its note.
const COUNT = ['P1 Count orders', 'under way', 'Each order has a row', '0 of 1 task delivered']
const LOAD = ['P2 Load orders', 'not started', 'No order is lost']

test('a press on a stop opens its popup, on another stop it moves there, and a second press closes it', async ($, on) => {
  const { report, open } = await entryPane($, on, { [BACKLOG]: phaseCard() })
  await report(ORDER)
  await open()
  expect(await popupIn($)).toEqual([])
  await pressLabel($, 'Open phase P2 Load orders')
  expect(await popupIn($)).toEqual(LOAD)
  await pressLabel($, 'Open phase P1 Count orders')
  expect(await popupIn($)).toEqual(COUNT)
  await pressLabel($, 'Close phase P1 Count orders')
  expect(await popupIn($)).toEqual([])
})

test('a press on the popup itself closes it', async ($, on) => {
  const { state, report, open } = await entryPane($, on, { [BACKLOG]: phaseCard() })
  await report(ORDER)
  await open()
  await pressLabel($, 'Open phase P2 Load orders')
  await pressed($, (await screenOf($)).buttons.filter(b => b.label === 'Close phase P2 Load orders').at(-1)!.key)
  expect(await popupIn($)).toEqual([])
  expect(state.valueOf('phasePress')).toBeNull()
})

test('the popup lies over what moves, and does not play the entrance of the Gantt again', { options: { theme: 'classic' } }, async ($, on) => {
  const { report, open, clock } = await entryPane($, on, { [BACKLOG]: phaseCard() })
  await report(ORDER)
  await open()
  await clock.advance(3000)
  const before = await screenOf($)
  await pressLabel($, 'Open phase P2 Load orders')
  const { board, actors, layers } = await screenOf($)
  expect([board, actors, layers.length]).toEqual([before.board, before.actors, 3])
  expect(actors).not.toContain('gt-wipe')
})

for (const [name, next] of [['a new flow on the same entry', { title: 'Invoices', entry: ORDER }], ['a new flow with no entry', { title: 'Invoices' }], ['another entry', { entry: OTHER }]] as const) {
  test(`${name} closes the popup`, async ($, on) => {
    const { state, report, open } = await entryPane($, on, { [BACKLOG]: phaseCard() + phaseCard(OTHER.id, 'Export') })
    await report(ORDER)
    await open()
    await pressLabel($, 'Open phase P2 Load orders')
    expect(await popupIn($)).toEqual(LOAD)
    await progress($, { tasks: [{ title: 'Write it', tier: 'light' }], ...next })
    expect(state.valueOf('phasePress')).toBeNull()
    expect(await popupIn($)).toEqual([])
  })
}

test('the popup stays open through a call that keeps the entry, and through a reload', async ($, on) => {
  const { report, open } = await entryPane($, on, { [BACKLOG]: phaseCard() })
  await report(ORDER)
  await open()
  await pressLabel($, 'Open phase P2 Load orders')
  await progress($, { done: 1 })
  await start($)
  expect(await popupIn($)).toEqual(LOAD)
})

test('the popup closes when its phase leaves the table, and follows what its row says until then', async ($, on) => {
  const { state, project, report, open, clock } = await entryPane($, on, { [BACKLOG]: phaseCard() })
  await report(ORDER)
  await open()
  await pressLabel($, 'Open phase P2 Load orders')
  project.files[BACKLOG] = phaseCard().replace('No order is lost', 'Every order is kept')
  await clock.advance(5000)
  expect((await popupIn($))[2]).toBe('Every order is kept')
  project.files[BACKLOG] = phaseCard().replace('No order is lost | 📋', 'No order is lost | ⛔')
  await clock.advance(5000)
  expect(state.valueOf('phasePress')).toBeNull()
  expect(await popupIn($)).toEqual([])
})

test("a worker's card names the phase from the last reading, and the register is not read for it", async ($, on) => {
  const { state, project, report, clock } = await entryPane($, on, { [BACKLOG]: phaseCard() })
  await report({ ...ORDER, phase: 'P2' })
  state.seed(AGENTS, [run('w1', { ...RUNNING, description: 'Write it' })])
  const [reads, stats] = [project.reads.length, project.stats.length]
  await pressed($, 'open-w1@6000')
  await clock.advance(10_000)
  const { kind, board } = await screenOf($)
  expect(kind).toBe('card')
  expect(textsOf(board)).toEqual(expect.arrayContaining(['Phase', 'P2 Load orders', 'No order is lost']))
  expect([project.reads.length, project.stats.length]).toEqual([reads, stats])
})

test('the card of a run outside the flow has no phase', async ($, on) => {
  const { state, clock, report } = await entryPane($, on, { [BACKLOG]: phaseCard() })
  await report(ORDER)
  state.seed(AGENTS, [run('w1', { ...RUNNING, startedAt: 0, description: 'Write it' })])
  await clock.set(MINUTE)
  await progress($, { finished: true })
  await clock.set(2 * MINUTE)
  state.seed(AGENTS, [run('w1', { ...RUNNING, startedAt: 0, description: 'Write it' }), run('w2', { ...RUNNING, startedAt: 90_000, description: 'Where is it' })])
  await pressed($, 'open-w1@0')
  expect(textsOf((await screenOf($)).board)).toContain('Phase')
  await pressed($, 'back')
  await pressLabel($, 'Open what ran outside the flow')
  await pressed($, 'open-w2@90000')
  const { kind, board } = await screenOf($)
  expect(kind).toBe('card')
  expect(textsOf(board)).not.toContain('Phase')
})

// ---------------------------------------------------------------------------
// A worker with no sign of life: what the panel shows, what the main session is told, what the tools answer.

const NOTICE = 'Notice from the savvy-progress panel, not from the user: '

// An engine's clock that can go on with no tick: one for each second of an hour takes too long.
const skipping = (on: On) => {
  let skipped = 0
  const heard = on as unknown as (event: string, ...hook: unknown[]) => void
  const late = ((event: string, ...hook: unknown[]) => {
    const [answer] = hook.slice(-1) as [(...args: unknown[]) => { value: number } | Promise<{ value: number }>]
    if (event === 'clock.now') heard(event, async (...args: unknown[]) => ({ value: (await answer(...args)).value + skipped }))
    else heard(event, ...hook)
  }) as unknown as On
  return { late, skip: (ms: number): void => { skipped += ms } }
}

// A session whose workers the engine keeps where `listed` says; what the plugin submits is kept, or refused while `isStopped`.
// `passes` moves its clock on with the ticks of the last seconds alone.
// A PowerShell call lasts until `finish`.
const silentSession = async ($: Engine, on: On) => {
  const listed = { infos: [] as AgentInfo[] }
  const { late, skip } = skipping(on)
  const beneath = engine(late, listed, 0, { HOME: '/home/worker' })
  const passes = async (ms: number): Promise<void> => {
    const ticking = Math.min(ms, 5000)
    skip(ms - ticking)
    await beneath.clock.advance(ticking)
  }
  const { files } = statusFiles(on)
  const session = { isStopped: false, finish: (): void => undefined }
  const notices: string[] = []
  const calls: { wait?: boolean; asUser?: boolean }[] = []
  on('prompt.submit', ($, e) => {
    calls.push(e)
    if (session.isStopped) return { drop: 'a Stop stands' }
    notices.push(e.text)
    return { text: e.text }
  })
  on('tool.call', ($, e) => e.tool !== 'PowerShell' ? { result: 'ok' } : new Promise(resolve => { session.finish = () => resolve({ result: 'ok' }) }))
  on('turn.complete', () => ({ text: '' }))
  answering(on)
  await start($)
  await report($)
  const at = (id: string, status: AgentInfo['status']): void => { listed.infos = [...listed.infos.filter(i => i.id !== id), info(id, status)] }
  const launched = async (id: string, over: { type?: string; parentAgentId?: string } = {}): Promise<void> => {
    await $.agent.spawn({ tool_use_id: `toolu_${id}`, prompt: 'Do the task.', description: id, subagentType: over.type ?? 'savvy-flow:savvy-heavy',
      provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false, ...(over.parentAgentId ? { parentAgentId: over.parentAgentId } : {}) })
    at(id, 'running')
  }
  const ran = (id: string, command: string) => $.tool.call({ tool: 'Bash', tool_use_id: `call-${id}`, agentId: id, command })
  // Its command goes on in the background, and it ends its turn to wait for it.
  const parked = async (id: string): Promise<void> => {
    at(id, 'waiting')
    await $.turn.complete({ agentId: id, turnId: `turn-${id}`, answer: 'It is slow but it will finish.', durationMs: 1000, isAborted: false, reason: 'answer' })
  }
  return { state: beneath.state, passes, files, session, notices, calls, at, launched, ran, parked }
}

const rowOf = async ($: Engine, title: string): Promise<string> => (await panelOf($)).rows.find(r => r.includes(`>${title}<`)) ?? ''
const linesOf = async ($: Engine): Promise<string[]> => String((await $.tool.call({ tool: 'mcp__savvy-progress__budget' })).result).split('\n')
const workersIn = async ($: Engine): Promise<string | undefined> => (await linesOf($)).find(line => line.startsWith('workers:'))

test('a worker parked on a background command is as ever at 19 minutes, amber and told once at 20, and told no more in 5 hours', { options: { theme: 'classic' } }, async ($, on) => {
  const { passes, notices, calls, launched, ran, parked } = await silentSession($, on)
  await launched('Fix the import')
  await stepped($, 'Fix the import', { done: 2, total: 7, note: 'running the suite' })
  await ran('Fix the import', 'npm test -- --token=abc')
  await parked('Fix the import')

  await passes(19 * MINUTE)
  const calm = await rowOf($, 'Fix the import')
  expect(calm).toContain('>2/7 · waiting on background work · 19:00<')
  expect(calm).not.toContain('#E0A526')
  expect(notices).toEqual([])

  await passes(MINUTE)
  const still = await rowOf($, 'Fix the import')
  expect(still).toContain('fill="#E0A526" x="42" y="49"')
  expect(still).toContain('>2/7 · no sign for 20 min<')
  expect(still).not.toContain('waiting on background work')
  expect(notices).toEqual([`${NOTICE}no sign of life from a worker: "Fix the import" (savvy-heavy, agent Fix the import) for 20 min, last command: npm test, last note: running the suite. `
    + 'Read the output of its command now: if it waits for input or hangs, stop it with TaskStop and tell the worker with SendMessage; if it is a long job that goes on, leave it. '
    + 'To replace the worker with a fresh one, stop its agent first, then its command. There is no second notice for the same silence.'])
  // It wakes an idle session and enters a running turn, and never as the user's own words.
  expect(calls.map(({ wait, asUser }) => ({ wait, asUser }))).toEqual([{ wait: false, asUser: undefined }])

  await passes(5 * HOUR)
  expect(await rowOf($, 'Fix the import')).toContain('>2/7 · no sign for 5 h<')
  expect(notices).toHaveLength(1)
})

test('a sign ends the silence, and a silence that begins again is told again', async ($, on) => {
  const { passes, notices, launched, ran } = await silentSession($, on)
  await launched('w1')
  await passes(20 * MINUTE)
  expect(notices).toHaveLength(1)

  await ran('w1', 'git status')
  await passes(1000)
  expect(await rowOf($, 'w1')).not.toContain('no sign for')
  await passes(19 * MINUTE)
  expect(notices).toHaveLength(1)
  await passes(MINUTE)
  expect(notices).toHaveLength(2)
})

test('a foreground command under way is silence too, and the notice names it', async ($, on) => {
  const { passes, session, notices, launched } = await silentSession($, on)
  await launched('w1')
  const call = $.tool.call({ tool: 'PowerShell', tool_use_id: 'long', agentId: 'w1', command: 'dotnet test', description: 'Run the full suite' })
  await passes(1000)
  await passes(20 * MINUTE)
  expect(notices.join()).toContain('for 20 min, still in the call PowerShell: Run the full suite.')
  expect(await rowOf($, 'w1')).toContain('>no sign for 20 min<')
  session.finish()
  await call
  await passes(1000)
  expect(await rowOf($, 'w1')).not.toContain('no sign for')
})

test('the same silence is not told again after a reload', async ($, on) => {
  const { passes, notices, launched, parked } = await silentSession($, on)
  await launched('w1')
  await parked('w1')
  await passes(20 * MINUTE)
  await start($)
  await passes(HOUR)
  expect(notices).toHaveLength(1)
})

test('two workers that go still together make one notice', async ($, on) => {
  const { passes, notices, launched, parked } = await silentSession($, on)
  await launched('w1')
  await launched('w2', { type: 'savvy-flow:savvy-light' })
  await parked('w1')
  await parked('w2')
  await passes(20 * MINUTE)
  await passes(HOUR)
  expect(notices).toHaveLength(1)
  expect(notices[0]).toContain('no sign of life from 2 workers: "w1" (savvy-heavy, agent w1) for 20 min; "w2" (savvy-light, agent w2) for 20 min. Read the output of each one\'s command now')
})

test('a worker waiting for the one it started is not still while that one works, and is once that one is still too', async ($, on) => {
  const { passes, notices, launched, ran, parked } = await silentSession($, on)
  await launched('parent')
  await launched('child', { type: 'Explore', parentAgentId: 'parent' })
  await launched('grandchild', { type: 'Explore', parentAgentId: 'child' })
  await parked('parent')
  for (let quarter = 0; quarter < 4; quarter++) {
    await passes(15 * MINUTE)
    await ran('grandchild', 'git log')
  }
  expect(notices).toEqual([])
  expect(await rowOf($, 'parent')).toContain('>waiting on background work · 1:00:00<')

  await passes(20 * MINUTE)
  // An agent that is no savvy worker is never told of, nor drawn as still.
  expect(notices).toHaveLength(1)
  expect(notices[0]).toContain('from a worker: "parent"')
  expect(await rowOf($, 'grandchild')).not.toContain('no sign for')
})

const codexAt = (minute: number, updatedAt: number) => JSON.stringify({ ...STATUS_ONE, state: 'running', action: `step ${minute}`, updatedAt })

test('a relay whose Codex goes on for an hour is never still', async ($, on) => {
  const { passes, files, notices, launched } = await silentSession($, on)
  await launched('relay', { type: 'savvy-flow:savvy-codex-sol' })
  await stepped($, 'relay', { codexStatus: 'run-one' })
  for (let minute = 10; minute <= 60; minute += 10) {
    files['run-one'] = { text: codexAt(minute, minute * MINUTE), mtimeMs: minute * MINUTE }
    await passes(10 * MINUTE)
  }
  expect(notices).toEqual([])
  expect(await rowOf($, 'relay')).not.toContain('no sign for')
})

test("a relay whose Codex does nothing is still, though the status writer's heartbeat goes on", async ($, on) => {
  const { passes, files, notices, launched } = await silentSession($, on)
  await launched('relay', { type: 'savvy-flow:savvy-codex-sol' })
  await stepped($, 'relay', { codexStatus: 'run-one' })
  for (let minute = 1; minute <= 21; minute++) {
    files['run-one'] = { text: codexAt(1, minute * MINUTE), mtimeMs: minute * MINUTE }
    await passes(MINUTE)
  }
  expect(notices).toHaveLength(1)
  expect(notices[0]).toContain('(savvy-codex-sol, agent relay)')
  expect(notices[0]).toContain('last note: step 1.')
})

const OVER = [
  ['handed back its report with work left in the background', async ({ parked }: Awaited<ReturnType<typeof silentSession>>, $: Engine) => {
    await $.tool.call({ tool: 'SubagentHandback', agentId: 'w1', message: 'Done.' } as unknown as Parameters<Engine['tool']['call']>[0])
    await parked('w1')
  }],
  ['failed', async ({ at }: Awaited<ReturnType<typeof silentSession>>) => at('w1', 'failed')],
  ['was stopped', async ({ at }: Awaited<ReturnType<typeof silentSession>>) => at('w1', 'killed')],
] as const
for (const [name, ends] of OVER) {
  test(`a worker that ${name} is never told of`, async ($, on) => {
    const session = await silentSession($, on)
    await session.launched('w1')
    await ends(session, $)
    await session.passes(HOUR)
    expect(session.state.agents()[0]?.status).not.toBe('running')
    expect(session.notices).toEqual([])
  })
}

for (const [name, close] of [
  ['is finished', ($: Engine) => $.tool.call({ tool: 'mcp__savvy-progress__progress', finished: true })],
  ['was dismissed', async (_: Engine, seed: (key: string, value: unknown) => void) => seed(FLOW, null)],
] as const) {
  test(`with a flow that ${name} no silence is told`, async ($, on) => {
    const { passes, state, notices, launched, parked } = await silentSession($, on)
    await launched('w1')
    await parked('w1')
    await close($, state.seed)
    await passes(HOUR)
    expect(state.agents()[0]?.status).toBe('running')
    expect(notices).toEqual([])
  })
}

for (const [name, over] of [['', {}], [' of a workflow', { isWorkflow: true }]] as const) {
  test(`a row${name} restored from an earlier session is never told of`, async ($, on) => {
    const { passes, state, notices } = await silentSession($, on)
    state.seed(AGENTS, [run('old', { signAt: -HOUR, ...over })])
    await start($)
    await passes(HOUR)
    expect(notices).toEqual([])
  })
}

test('a row from before the signs were kept is not still until one was heard', async ($, on) => {
  const { passes, state, notices, at } = await silentSession($, on)
  at('w1', 'running')
  state.seed(AGENTS, [run('w1', { startedAt: -5 * HOUR })])
  await passes(HOUR)
  expect(notices).toEqual([])
  expect(await rowOf($, 'task w1')).not.toContain('no sign for')
})

test('a notice whose words cannot be put together yet is not lost: it goes at a later tick', async ($, on) => {
  const { passes, state, notices, launched, ran, parked } = await silentSession($, on)
  await launched('w1')
  await ran('w1', 'npm test')
  await parked('w1')
  await passes(19 * MINUTE)
  const did = state.trails()
  state.seed('trails', { w1: { last: 'broken' } })
  await passes(2 * MINUTE)
  expect(notices).toEqual([])
  state.seed('trails', did)
  await passes(3000)
  expect(notices).toHaveLength(1)
  expect(notices[0]).toContain('last command: npm test')
})

test('a notice the session refuses is offered again later, not at every tick', async ($, on) => {
  const { passes, session, notices, calls, launched, parked } = await silentSession($, on)
  session.isStopped = true
  await launched('w1')
  await parked('w1')
  await passes(20 * MINUTE)
  await passes(19 * MINUTE)
  expect(calls).toHaveLength(1)
  session.isStopped = false
  await passes(2 * MINUTE)
  expect(notices).toHaveLength(1)
  await passes(HOUR)
  expect(notices).toHaveLength(1)
})

test('the answers of progress and budget say where the workers are, and nothing with none at work', async ($, on) => {
  const { passes, launched, ran } = await silentSession($, on)
  expect(await workersIn($)).toBeUndefined()
  await launched('Fix the import')
  await launched('Look around', { type: 'Explore' })
  await stepped($, 'Fix the import', { done: 4, total: 7, note: 'running the suite' })
  await passes(MINUTE + 59_000)
  expect(await workersIn($)).toBe('workers: Fix the import · 4/7 · running the suite')
  await passes(1000)
  const line = 'workers: Fix the import · 4/7 · running the suite · no sign for 2 min'
  expect(await workersIn($)).toBe(line)
  expect(String((await report($)).result).split('\n')).toContain(line)
  await ran('Fix the import', 'npm test')
  expect(await workersIn($)).toBe('workers: Fix the import · 4/7 · running the suite')
})

test('the tools say what the workers line is', async ($, on) => {
  const { registered } = engine(on, { infos: [] })
  await start($)
  for (const name of ['progress', 'budget']) expect(registered.find(t => t.name === name)?.description).toContain('a workers: line gives the title, steps and note of each')
})

test("the panel's notice is no word of the user's", () => {
  const messages = [
    { role: 'user' as const, text: 'go on', toolUses: [] },
    { role: 'user' as const, text: `The savvy-progress plugin sent a message: ${NOTICE}no sign of life from a worker: "w1". Leave it.`, toolUses: [] },
    { role: 'user' as const, text: `${NOTICE}no sign of life from a worker.\nyes, use Fable`, toolUses: [] },
  ]
  expect(userWordsOf(messages as never)).toEqual(['go on', 'yes, use Fable'])
})

test('signs add no write to those of the calls, the steps and the ticks, and a worker that is well adds none', async ($, on) => {
  const { passes, state, launched, ran } = await silentSession($, on)
  await launched('w1')
  const writesOf = async (act: () => Promise<unknown>): Promise<Record<string, number>> => {
    const from = state.written.length
    await act()
    return state.written.slice(from).reduce<Record<string, number>>((counts, key) => ({ ...counts, [key]: (counts[key] ?? 0) + 1 }), {})
  }
  // As counted before there were signs: a call is written as it begins and as it ends.
  expect(await writesOf(() => ran('w1', 'npm test'))).toEqual({ agents: 2, trails: 2 })
  expect(await writesOf(() => stepOf($, 'w1', 0))).toEqual({ agents: 2, usage: 1 })
  expect(await writesOf(() => stepped($, 'w1', { done: 1, total: 3 }))).toEqual({ agents: 1 })
  // The clock and the panel's copy each second, the status files every three, the roster every five.
  expect(await writesOf(() => passes(5000))).toEqual({ now: 5, shown: 5, usage: 2, agents: 2 })
})

test('a still worker is amber on its card, its chip and its line of the Gantt, in the panel\'s language', { options: { theme: 'classic', language: 'it', view: 'circuit' } }, async ($, on) => {
  const { passes, launched, parked } = await silentSession($, on)
  await plan($, [{ title: 'Importa gli ordini', tier: 'heavy' }])
  await launched('Importa gli ordini')
  await parked('Importa gli ordini')
  await passes(34 * MINUTE)

  const said = async (words: string) => labelsOf((await screenOf($)).board).filter(l => l.text.includes(words)).map(l => l.fill)
  expect(await said('nessun segno da 34 min')).toEqual(['#ffb84d'])
  await pressLabel($, 'Direttore: Gantt')
  expect(await said('nessun segno da 34 min')).toEqual(['#f0b849'])
  await pressLabel($, 'A: Importa gli ordini')
  expect((await screenOf($)).kind).toBe('card')
  expect(await said('A nessun segno da 34 min')).toEqual(['#f0b849'])
})

// ---------------------------------------------------------------------------
// The tester of a task: a fresh agent tries the work at the hand-in, and the report waits for what it says.

const TESTER = 'savvy-flow:savvy-tester'
const TEST_BRIEF = '/work/briefs/orders.md'
const TEST_KEY = '/work/briefs/orders.key'
const TESTED_TASK = { title: 'task worker', tier: 'careful', after: [], tester: TEST_BRIEF }
const PASSED = 'VERDICT: PASS'
const DEFECTS = 'VERDICT: FAIL\n1. high: two rows for one order'

// The two ways a worker hands in, each with what comes back to it instead of the delivery.
const byTool = async ($: Engine): Promise<string | undefined> => (await $.tool.call(HANDBACK)).deny
const byLastMessage = async ($: Engine): Promise<string | undefined> => (await stopWorker($)).block
const ROADS = [['the hand-back tool', byTool], ['its last message', byLastMessage]] as const

type TestedOptions = {
  task?: Partial<PlannedTask>
  files?: Record<string, string>
  /** The engine's word for a tester it does not start. */
  refusal?: string
  /** What the engine waits for before it starts one. */
  held?: Promise<void>
  usage?: Partial<UsageReadings>
  now?: number
  type?: string
}

// A worker at a task with a tester. Each tester started is `tester-1`, `tester-2`…, and it is at work until it is stopped or `says` its report.
const testedWorker = async ($: Engine, on: On, { task = {}, files = {}, refusal, held, usage, now = 10_000, type = 'savvy-flow:savvy-careful' }: TestedOptions = {}) => {
  const listed = { infos: [info('worker', 'running')] }
  const testers: AgentSpawnInput[] = []
  const stopped: unknown[] = []
  // The kit raises the panel's own spawn in the Agent tool's words, and reads its answer so too; the engine makes of it the
  // event that every hook hears, which is raised here.
  on('agent.spawn', { subagent_type: TESTER } as never, async (_, e) => {
    const { description, prompt, parentAgentId } = e as unknown as AgentSpawnInput
    const started = await $.agent.spawn({ tool_use_id: `toolu_plugin_${testers.length}`, description, prompt, ...(parentAgentId ? { parentAgentId } : {}), subagentType: TESTER,
      provider: { plugin: 'savvy-flow', tier: 'user' }, parentModel: 'claude-opus-5-5', background: true, fork: false })
    return (started.deny === undefined ? { model: started.model, result: { agentId: started.agentId } } : { deny: started.deny }) as never
  })
  on('agent.spawn', { subagentType: TESTER }, async (_, e) => {
    testers.push(e)
    await held
    if (refusal !== undefined) return { deny: refusal }
    const agentId = `tester-${testers.length}`
    listed.infos = [...listed.infos, info(agentId, 'running')]
    return { model: 'claude-sonnet-5', agentId }
  })
  const { late, skip } = skipping(on)
  const { state, clock, saved, registered, commands } = engine(late, listed, now)
  const beneath = disk(on, { [TEST_BRIEF]: 'Try the orders page.', ...files })
  state.seed(AGENTS, [run('worker', { type, signAt: now, startedAt: now })])
  state.seed(FLOW, flowOf({ tasks: [{ ...TESTED_TASK, ...task }] as Flow['tasks'] }))
  if (usage) state.seed('usage', { statuses: {}, ...usage })
  on('tool.call', { tool: 'TaskStop' }, async (_, e) => {
    stopped.push(e.task_id)
    await says(String(e.task_id), '', 'stopped')
    return { result: 'stopped' }
  })
  on('tool.call', (_, e, next) => (e.tool === 'Bash' && e.run_in_background ? { result: { output: '', backgroundTaskId: 'shell-1' } }
    : ['Bash', 'Edit', 'Read'].includes(e.tool) || e.tool.startsWith('mcp__blender') ? { result: { output: 'ok' } }
    : (e.tool as string) === 'SubagentHandback' ? { result: 'delivered' } : next(e)))
  on('agent.report', (_, e) => ({ text: e.text }))
  on('classic.SubagentStop', () => ({}))
  await start($)
  const comes = async (isSo: () => boolean): Promise<void> => {
    for (let turn = 0; turn < 100 && !isSo(); turn++) await clock.advance(0)
    expect(isSo()).toBe(true)
  }
  const ends = (id: string): void => { listed.infos = listed.infos.filter(i => i.id !== id) }
  const says = async (id: string, text: string, status: 'completed' | 'failed' | 'stopped' = 'completed') => {
    ends(id)
    return $.agent.report({ agentId: id, parentAgentId: 'worker', subagentType: TESTER, provider: { plugin: 'savvy-flow', tier: 'user' }, status, text })
  }
  // A hand-in whose testers say `answers`, one each; what comes back to the worker.
  const handIn = async (road: typeof byTool, ...answers: string[]): Promise<string | undefined> => {
    const before = testers.length
    const held = road($)
    for (const [i, text] of answers.entries()) {
      await comes(() => testers.length > before + i)
      await says(`tester-${before + i + 1}`, text)
    }
    return held
  }
  const delivered = async (): Promise<string | undefined> => (await workerReport($)).text
  return { state, clock, skip, saved, registered, commands, listed, disk: beneath, testers, stopped, comes, ends, says, handIn, delivered }
}

const AGAIN = { [ROADS[0][0]]: 'Then call SubagentHandback again.', [ROADS[1][0]]: 'Then end with your final report again, in full.' }

test('a new tester’s verdict leaves of the previous one its count and a short list of what it found, and no more of its answer', async ($, on) => {
  const { state, handIn } = await testedWorker($, on)
  await handIn(byTool, DEFECTS + '\n2. medium: a loose label\nDoubts: the total was not tried')
  await editCall($)
  await handIn(byTool, PASSED)
  expect(byId(state.agents(), 'tester-1')?.testResult).toEqual({ kind: 'defects', highCount: 1 })
  expect(byId(state.agents(), 'tester-2')?.testResult).toEqual({ kind: 'passed' })
  expect(byId(state.agents(), 'tester-1')?.testFound).toEqual([{ grade: 'high', text: 'two rows for one order' }, { grade: 'medium', text: 'a loose label' }])
  expect(byId(state.agents(), 'tester-2')?.testFound).toEqual([])
  expect(JSON.stringify(state.agents())).not.toMatch(/VERDICT|the total was not tried/)
})

for (const [road, by] of ROADS) {
  test(`by ${road}: work that passes is delivered with one line added, and its tester's answer reaches nobody else`, async ($, on) => {
    const { state, says, delivered, testers, comes } = await testedWorker($, on)
    const held = by($)
    await comes(() => testers.length > 0)
    expect(testers.map(({ subagentType, parentAgentId, description }) => ({ subagentType, parentAgentId, description })))
      .toEqual([{ subagentType: TESTER, parentAgentId: 'worker', description: 'Tester · task worker' }])
    expect(testers[0]?.prompt).toContain(TEST_BRIEF)
    expect(byId(state.agents(), 'worker')?.isHandedBack).toBeUndefined()
    expect(await says('tester-1', PASSED)).toEqual({ consumed: 'the panel gives it to the worker whose work it tried' })
    expect(await held).toBeUndefined()
    expect(await delivered()).toBe('Report.\nTester: passed at round 1')
  })

  test(`by ${road}: defects come back to the worker, and the mended work gets a new tester`, async ($, on) => {
    const { handIn, delivered, testers } = await testedWorker($, on)
    const back = await handIn(by, DEFECTS)
    expect(back).toContain(`round 1 of 3. Its answer:\n\n${DEFECTS}\n\n`)
    expect(back).toContain(AGAIN[road])
    await editCall($)
    expect(await handIn(by, PASSED)).toBeUndefined()
    expect(testers).toHaveLength(2)
    expect(await delivered()).toBe('Report.\nTester: passed at round 2')
  })

  test(`by ${road}: the defects of the third round go to the orchestrator, and there is no fourth tester`, async ($, on) => {
    const { handIn, delivered, testers } = await testedWorker($, on)
    for (const round of [1, 2]) {
      expect(await handIn(by, DEFECTS)).toContain(`round ${round} of 3`)
      await editCall($)
    }
    expect(await handIn(by, DEFECTS)).toBeUndefined()
    expect(await delivered()).toBe(`Report.\nTester: NOT passed after 3 rounds. Open defects:\n${DEFECTS}`)
    await editCall($)
    expect(await handIn(by)).toBeUndefined()
    expect(testers).toHaveLength(3)
  })

  test(`by ${road}: handed in again with nothing changed, the work is disputed and gets no new tester`, async ($, on) => {
    const { handIn, delivered, testers } = await testedWorker($, on)
    await handIn(by, DEFECTS)
    await $.tool.call({ tool: 'Bash', agentId: 'worker', command: 'git status' } as Parameters<Engine['tool']['call']>[0])
    expect(await handIn(by)).toBeUndefined()
    expect(testers).toHaveLength(1)
    expect(await delivered()).toBe(`Report.\nTester: disputed. The worker changed nothing after round 1, whose defects are:\n${DEFECTS}`)
  })

  for (const [end, text, status, line] of [
    ['was stopped', '', 'stopped', 'no verdict (it was stopped)'],
    ['failed', 'I had begun', 'failed', 'no verdict (it failed)\nI had begun'],
    ['gives no verdict line', 'The server does not start.', 'completed', 'no verdict (its answer has no verdict line)\nThe server does not start.'],
  ] as const) test(`by ${road}: a tester that ${end} lets the report through, saying so`, async ($, on) => {
    const { delivered, says, testers, comes } = await testedWorker($, on)
    const held = by($)
    await comes(() => testers.length > 0)
    await says('tester-1', text, status)
    expect(await held).toBeUndefined()
    expect(await delivered()).toBe(`Report.\nTester: ${line}`)
  })

  test(`by ${road}: a tester is stopped after 15 minutes, and what it says later wakes nobody and changes nothing`, async ($, on) => {
    const { clock, skip, delivered, says, stopped, testers, comes } = await testedWorker($, on)
    let isOver = false
    const held = by($).finally(() => { isOver = true })
    await comes(() => testers.length > 0)
    skip(14 * MINUTE)
    await clock.advance(MINUTE - 1000)
    expect([isOver, stopped]).toEqual([false, []])
    // It is looked at every 20 seconds.
    await clock.advance(20_000)
    expect(isOver).toBe(true)
    expect(await held).toBeUndefined()
    expect(stopped).toEqual(['tester-1'])
    expect((await says('tester-1', DEFECTS)).consumed).toBeDefined()
    expect(await delivered()).toBe('Report.\nTester: no verdict (it was not over in 15 minutes)')
  })

  test(`by ${road}: the check comes first, and its line stands before the tester's`, async ($, on) => {
    const { handIn, delivered, testers } = await testedWorker($, on, { task: { check: 'npm test' } })
    expect(await handIn(by)).toContain('npm test')
    expect(testers).toHaveLength(0)
    await checkCall($)
    expect(await handIn(by, DEFECTS)).toContain('round 1 of 3')
    // What mends the defects drops the pass of the check, which is owed again before the next tester.
    await editCall($)
    expect(await handIn(by)).toContain('npm test')
    expect(testers).toHaveLength(1)
    await checkCall($)
    expect(await handIn(by, PASSED)).toBeUndefined()
    expect(await delivered()).toMatch(/^Report\.\nCheck passed[^\n]*\nTester: passed at round 2$/)
  })

  for (const [why, options, reason] of [
    ['is refused', { refusal: "Agent type 'savvy-flow:savvy-tester' not found" }, "Agent type 'savvy-flow:savvy-tester' not found"],
    ['has no test brief', { files: { [TEST_BRIEF]: ' \n' } }, `no test brief can be read at ${TEST_BRIEF}`],
    ['would start with a window of Claude used up', { now: BUDGET_AT, usage: { claude: { fiveHour: budgetWindow(100) } } }, "Claude's budget is held"],
    ['would start while the user waits for the reset', { now: BUDGET_AT, usage: { ...askUsage(), caps: { claude: 'hold' } } }, "Claude's budget is held"],
  ] as [string, TestedOptions, string][]) test(`by ${road}: a tester that ${why} lets the report through, saying so`, async ($, on) => {
    const { handIn, delivered, testers } = await testedWorker($, on, options)
    expect(await handIn(by)).toBeUndefined()
    expect(testers).toHaveLength(options.refusal ? 1 : 0)
    expect(await delivered()).toBe(`Report.\nTester: no verdict (it was not started: ${reason})`)
  })

  test(`by ${road}: with no tester named, nothing starts and nothing is added`, async ($, on) => {
    const { state, handIn, delivered, testers } = await testedWorker($, on, { task: { tester: undefined } })
    await editCall($)
    expect(await handIn(by)).toBeUndefined()
    expect(testers).toHaveLength(0)
    expect(await delivered()).toBe('Report.')
    expect(byId(state.agents(), 'worker')).not.toHaveProperty('trial')
    expect(byId(state.agents(), 'worker')).not.toHaveProperty('checkChanges')
  })
}

// ---------------------------------------------------------------------------
// What may have changed the work, and what cannot have.

const calls = ($: Engine, tool: string, input: Record<string, unknown>) => $.tool.call({ tool, agentId: 'worker', ...input } as unknown as Parameters<Engine['tool']['call']>[0])
const POSSIBLE_CHANGES: [tool: string, input: Record<string, unknown>][] = [
  ['Bash', { command: 'python tools/render_poses.py' }], ['Bash', { command: 'node build.mjs' }], ['Bash', { command: 'npm run build' }],
  ['Bash', { command: 'blender -b hero.blend -P pose.py' }], ['Bash', { command: 'python tools/render_poses.py', run_in_background: true }], ['mcp__blender__execute_blender_code', { code: 'x' }],
]
for (const [tool, input] of POSSIBLE_CHANGES) {
  const named = `${input.command ?? tool}${input.run_in_background ? ', in the background' : ''}`
  test(`after defects, work mended with ${named} gets a new tester`, async ($, on) => {
    const { handIn, delivered, testers } = await testedWorker($, on)
    await handIn(byTool, DEFECTS)
    await calls($, tool, input)
    expect(await handIn(byTool, DEFECTS)).toContain('round 2 of 3')
    expect(testers).toHaveLength(2)
    expect(await delivered()).not.toContain('disputed')
  })

  test(`after a pass, ${named} is a change: nothing calls the work passed, and it is tried again`, async ($, on) => {
    const { state, clock, handIn, delivered, testers } = await testedWorker($, on)
    await handIn(byTool, PASSED)
    await clock.advance(1000)
    await resume($, 'task worker')
    await calls($, tool, input)
    expect(await delivered()).toBe('Report.\nTester: no verdict (it passed, but the work may have changed since)')
    await handIn(byTool, PASSED)
    expect(testers).toHaveLength(2)
    expect(byId(state.agents(), 'worker')?.trial?.outcome).toMatchObject({ kind: 'passed', round: 1 })
  })
}

test('a change that ends while the tester is at work is not covered by its pass', async ($, on) => {
  let end: () => void = () => undefined
  const ended = new Promise<void>(resolve => { end = resolve })
  on('tool.call', { tool: 'Bash' }, async () => { await ended; return { result: { output: 'ok' } } as never })
  const { handIn, delivered, testers, comes, says } = await testedWorker($, on)
  const running = calls($, 'Bash', { command: 'node build.mjs' })
  const held = byTool($)
  await comes(() => testers.length > 0)
  end()
  await running
  await says('tester-1', PASSED)
  expect(await held).toBeUndefined()
  expect(await delivered()).toContain('no verdict (it passed, but the work may have changed since)')
  expect(await handIn(byTool, PASSED)).toBeUndefined()
  expect(await delivered()).toContain('passed at round 2')
})

const SHELL_OVER = '<task-notification>\n<task-id>shell-1</task-id>\n<status>completed</status>\n</task-notification>'
const told = ($: Engine, text: string) => $.session.append({ door: 'delivery', message: { type: 'attachment', name: 'queued_command', role: 'user', content: [{ type: 'text', text }] }, agentId: 'worker' } as unknown as Parameters<Engine['session']['append']>[0])

for (const [when, isOver, line] of [
  ['is still running', false, 'Tester: passed at round 1, with a command of the worker still running (node build.mjs): if it writes to the work, try it again'],
  ['is over before the hand-in', true, 'Tester: passed at round 1'],
] as const) test(`a pass on work whose script in the background ${when} is told as: ${line}`, async ($, on) => {
  const { handIn, delivered } = await testedWorker($, on)
  await calls($, 'Bash', { command: 'node build.mjs', run_in_background: true })
  if (isOver) await told($, SHELL_OVER)
  await handIn(byTool, PASSED)
  expect(await delivered()).toBe(`Report.\n${line}`)
})

test('a pass told beside a server stands until the server ends: the row, its record and a hand-in again', async ($, on) => {
  const { state, clock, handIn, delivered, testers } = await testedWorker($, on)
  await calls($, 'Bash', { command: 'npm run dev', run_in_background: true })
  await handIn(byTool, PASSED)
  expect(await rowOf($, 'task worker')).not.toContain('no verdict')
  expect(await handIn(byTool)).toBeUndefined()
  expect(testers).toHaveLength(1)
  await told($, SHELL_OVER)
  expect(await delivered()).toBe('Report.\nTester: no verdict (it passed, but the work may have changed since)')
  state.seed(AGENTS, state.agents().map(a => ({ ...a, tokens: 10, steps: 1 })))
  await handIn(byTool, PASSED)
  await clock.advance(1000)
  await resume($, 'task worker')
  expect(state.past().filter(a => a.agentId === 'worker').map(a => a.testDecision)).toEqual([undefined])
})

test('a script left in the background ends with the run of its worker: a further attempt can pass again', async ($, on) => {
  const { state, clock, handIn, delivered } = await testedWorker($, on)
  await calls($, 'Bash', { command: 'node build.mjs', run_in_background: true })
  await handIn(byTool, PASSED)
  await clock.advance(1000)
  await resume($, 'task worker')
  expect(byId(state.agents(), 'worker')?.openWork).toBeUndefined()
  await handIn(byTool, PASSED)
  expect(await delivered()).toBe('Report.\nTester: passed at round 1')
})

test('the row that a further attempt closes keeps no pass that a change came after', async ($, on) => {
  const { state, clock, handIn } = await testedWorker($, on)
  state.seed(AGENTS, state.agents().map(a => ({ ...a, tokens: 10, steps: 1 })))
  await handIn(byTool, PASSED)
  await calls($, 'Bash', { command: 'node build.mjs' })
  await clock.advance(1000)
  await resume($, 'task worker')
  expect(state.past().filter(a => a.agentId === 'worker').map(a => a.testDecision)).toEqual(['noVerdict'])
})

test('the row a worker leaves for another task keeps the round of its last tester, and why it gave no verdict', async ($, on) => {
  const { state, clock, handIn } = await testedWorker($, on)
  state.seed(AGENTS, state.agents().map(a => ({ ...a, tokens: 10, steps: 1 })))
  await handIn(byTool, DEFECTS)
  await editCall($)
  await handIn(byTool, 'It looks fine.')
  await clock.advance(1000)
  await resume($, 'another task')
  expect(state.past().filter(a => a.agentId === 'worker')).toMatchObject([{ testDecision: 'noVerdict', testStanding: { round: 2, why: 'its answer has no verdict line' } }])
  await pressed($, 'view')
  state.seed('opened', { kind: 'worker', worker: 'tester-1', from: null, at: 0 })
  await pressLabel($, 'A: task worker')
  expect((await screenOf($)).labels).toEqual(expect.arrayContaining(['Tester, round 1: 1 defect', 'Tester, round 2: no verdict']))
})

test('where the second tester of a round could not start, neither its tile nor its bubble opens the one set aside', async ($, on) => {
  const { state, disk: { files }, comes, says, testers } = await testedWorker($, on, { files: { [TEST_KEY]: 'p04 fault' } })
  const held = byTool($)
  await comes(() => testers.length === 1)
  files[TEST_BRIEF] = ''
  await says('tester-1', 'VERDICT: PASS\np01 PASS\np04 PASS')
  await held
  expect(testers).toHaveLength(1)
  state.seed('opened', { kind: 'worker', worker: 'worker', from: null, at: 0 })
  const card = await screenOf($)
  expect(card.board).toContain('>no verdict, round 1<')
  expect(card.labels.filter(label => label.startsWith('Tester'))).toEqual([])
})

test("the task's own check is no change of the work", async ($, on) => {
  const { state, clock, handIn, delivered, testers } = await testedWorker($, on, { task: { check: 'npm test' } })
  await checkCall($)
  await handIn(byTool, PASSED)
  await clock.advance(1000)
  await resume($, 'task worker')
  await checkCall($)
  expect(await handIn(byTool)).toBeUndefined()
  expect(testers).toHaveLength(1)
  expect(await delivered()).toContain('Tester: passed at round 1')
  expect(byId(state.agents(), 'worker')?.possibleChanges).toBeUndefined()
})

// The worker's word that the defects are not real, in the report of either road.
const REASON = 'Report.\nDISPUTED: the brief asks for two rows.'
const disputes: Record<string, typeof byTool> = {
  [ROADS[0][0]]: async $ => (await $.tool.call({ ...HANDBACK, message: REASON } as typeof HANDBACK)).deny,
  [ROADS[1][0]]: async $ => (await stopWorker($, { last_assistant_message: REASON })).block,
}
for (const [road, by] of ROADS) {
  test(`by ${road}: a worker that ran something to prove its point disputes the defects at once with its word`, async ($, on) => {
    const { handIn, delivered, testers } = await testedWorker($, on)
    expect(await handIn(by, DEFECTS)).toContain('a line that starts with `DISPUTED:` and the reason')
    await calls($, 'Bash', { command: 'python tools/show_rows.py' })
    expect(await handIn(disputes[road]!)).toBeUndefined()
    expect(testers).toHaveLength(1)
    expect(await delivered()).toBe(`Report.\nTester: disputed. The worker holds in its report that these defects of round 1 are not real, and was seen to edit nothing since:\n${DEFECTS}`)
  })

  test(`by ${road}: the word does not stand for work that was edited`, async ($, on) => {
    const { handIn, testers } = await testedWorker($, on)
    await handIn(by, DEFECTS)
    await editCall($)
    expect(await handIn(disputes[road]!, PASSED)).toBeUndefined()
    expect(testers).toHaveLength(2)
  })

  for (const [verdict, rounds, line] of [
    ['disputed', 1, `Tester: disputed. The worker changed nothing after round 1, whose defects are:\n${DEFECTS}`], ['not passed', 3, `Tester: NOT passed after 3 rounds. Open defects:\n${DEFECTS}`],
  ] as const) test(`by ${road}: a question to a worker whose work went through as ${verdict} starts no tester, and the verdict stays`, async ($, on) => {
    const { state, clock, handIn, delivered, testers } = await testedWorker($, on)
    await handIn(by, DEFECTS)
    for (let round = 2; round <= rounds; round++) {
      await editCall($)
      await handIn(by, DEFECTS)
    }
    if (rounds === 1) await handIn(by)
    const outcome = byId(state.agents(), 'worker')?.trial?.outcome
    await clock.advance(1000)
    await resume($, 'Why two rows?')
    await calls($, 'Read', { file_path: 'orders.ts' })
    await calls($, 'Bash', { command: 'git diff' })
    expect(await handIn(by)).toBeUndefined()
    expect(testers).toHaveLength(rounds)
    expect(await delivered()).toBe(`Report.\n${line}`)
    expect(byId(state.agents(), 'worker')?.trial?.outcome).toEqual(outcome)
    // Once it changes something the work is tried as any other.
    await editCall($)
    expect(await handIn(by, DEFECTS)).toContain('round')
    expect(testers).toHaveLength(rounds + 1)
  })

  test(`by ${road}: a pass is delivered with the slight defects its tester listed`, async ($, on) => {
    const { handIn, delivered } = await testedWorker($, on)
    expect(await handIn(by, 'VERDICT: FAIL\n1. medium: the label is loose\n2. low: a gap')).toBeUndefined()
    expect(await delivered()).toBe('Report.\nTester: passed at round 1\n- medium: the label is loose\n- low: a gap')
  })
}

test('a test brief that is not there lets the report through, saying so', async ($, on) => {
  const { disk: { files }, handIn, delivered, testers } = await testedWorker($, on)
  delete files[TEST_BRIEF]
  expect(await handIn(byTool)).toBeUndefined()
  expect(testers).toHaveLength(0)
  expect(await delivered()).toBe(`Report.\nTester: no verdict (it was not started: no test brief can be read at ${TEST_BRIEF})`)
})

test('a verdict that only asks about the costly tiers holds no tester back, and a yes of the user frees one', async ($, on) => {
  const { handIn, delivered, state } = await testedWorker($, on, { now: BUDGET_AT, usage: askUsage() })
  expect(await handIn(byTool, DEFECTS)).toContain('round 1 of 3')
  state.seed('usage', { ...askUsage({ claude: { fiveHour: budgetWindow(100) } }), decisions: { claude: { until: budgetWindow().resetsAt, at: BUDGET_AT, by: 'user' } } })
  await editCall($)
  await handIn(byTool, PASSED)
  expect(await delivered()).toContain('passed at round 2')
})

test('the words are Italian where the panel is', { options: { language: 'it' } }, async ($, on) => {
  const { handIn, delivered } = await testedWorker($, on)
  expect(await handIn(byTool, DEFECTS)).toContain('giro 1 di 3')
  expect(await handIn(byTool)).toBeUndefined()
  expect(await delivered()).toContain('Tester: contestato.')
})

test('a relay of Codex has its work tried as any worker', async ($, on) => {
  const { handIn, delivered } = await testedWorker($, on, { type: 'savvy-codex-sol' })
  await handIn(byTool, DEFECTS)
  await $.tool.call({ tool: 'Bash', agentId: 'worker', command: 'codex exec --json - < brief.md' } as Parameters<Engine['tool']['call']>[0])
  await handIn(byTool, PASSED)
  expect(await delivered()).toContain('passed at round 2')
})

// ---------------------------------------------------------------------------
// One tester for each hand-in.

test('two hand-ins at once have one tester, and both hear what it says at once', async ($, on) => {
  const { clock, comes, says, testers, delivered, handIn } = await testedWorker($, on)
  const both = [byTool($), byTool($)]
  await comes(() => testers.length > 0)
  await clock.advance(0)
  await says('tester-1', DEFECTS)
  // The clock stands: neither waits for the end of its slice.
  expect((await Promise.all(both)).map(back => back?.includes('round 1 of 3'))).toEqual([true, true])
  expect(testers).toHaveLength(1)
  // They were one round: two are left.
  await editCall($)
  expect(await handIn(byTool, PASSED)).toBeUndefined()
  expect(await delivered()).toContain('passed at round 2')
})

test('a second hand-in that began while the tester was being started, and asks for one once it is there, gets the same', async ($, on) => {
  const gate = () => {
    let open: () => void = () => undefined
    return { wait: new Promise<void>(resolve => { open = resolve }), open: () => open() }
  }
  const [spawning, reading] = [gate(), gate()]
  const { clock, comes, says, testers, state, disk: files } = await testedWorker($, on, { held: spawning.wait })
  const first = byTool($)
  await comes(() => testers.length > 0)
  files.slowReads.set(TEST_KEY, reading.wait)
  const second = byTool($)
  await comes(() => files.reads.filter(path => path === TEST_KEY).length === 2)
  spawning.open()
  await comes(() => byId(state.agents(), 'worker')?.trial?.run?.testerId === 'tester-1')
  reading.open()
  await clock.advance(1000)
  await says('tester-1', PASSED)
  await clock.advance(MINUTE)
  expect(await Promise.all([first, second])).toEqual([undefined, undefined])
  expect(testers).toHaveLength(1)
})

test('the stop that the host raises inside the hand-back starts no second tester', async ($, on) => {
  let stop: { block?: string } | undefined
  on('tool.call', { tool: 'SubagentHandback' } as never, async () => {
    stop = await stopWorker($)
    return { result: 'delivered' }
  })
  const { handIn, testers } = await testedWorker($, on)
  expect(await handIn(byTool, PASSED)).toBeUndefined()
  expect(stop?.block).toBeUndefined()
  expect(testers).toHaveLength(1)
})

for (const [when, answer] of [['is still at it', undefined], ['has answered meanwhile', { status: 'completed', text: DEFECTS }]] as const) {
  test(`after a reload of the panel the hand-in goes by the tester under way, which ${when}`, async ($, on) => {
    const { state, handIn, says, testers, clock } = await testedWorker($, on)
    // The state is what outlives the reload.
    state.seed(AGENTS, [run('worker', { trial: { rounds: 0, run: { round: 1, startedAt: 9000, testerId: 'tester-0', ...(answer ? { answer } : {}) } } }),
      run('tester-0', { type: TESTER, testOf: { agentId: 'worker', title: 'task worker' }, parentId: 'worker' })])
    const held = handIn(byTool)
    await clock.advance(0)
    if (!answer) await says('tester-0', DEFECTS)
    expect(await held).toContain('round 1 of 3')
    expect(testers).toHaveLength(0)
  })
}

const SHELL_TASK = { id: 'shell-1', type: 'shell', status: 'running', description: 'build' }

for (const command of ['npm test', 'cat build.log']) test(`a wait on ${command} of its own in the background is no hand-in, though it changes nothing`, async ($, on) => {
  const { testers, handIn, delivered } = await testedWorker($, on, { task: { check: 'npm test' } })
  await calls($, 'Bash', { command, run_in_background: true })
  expect((await stopWorker($, { background_tasks: [SHELL_TASK] })).block).toBeUndefined()
  expect(testers).toHaveLength(0)
  expect(await delivered()).toContain(`Tester: not tried yet, for the worker still has work running in the background (${command})`)
  if (command === 'npm test') {
    await handIn(byTool, PASSED)
    expect(await delivered()).toContain('Tester: passed at round 1')
    expect(await delivered()).not.toContain('still running')
  }
})

test('a command in the background that the worker did not start stops no tester: another worker has it, or nobody knows who', async ($, on) => {
  const { state, testers, handIn, delivered } = await testedWorker($, on)
  state.seed(AGENTS, [...state.agents(), run('other', { openWork: [{ id: 'shell-2', command: 'npm run dev' }] })])
  const elsewhere: typeof byTool = async $ => (await stopWorker($, { background_tasks: [{ ...SHELL_TASK, id: 'shell-2' }, { ...SHELL_TASK, id: 'shell-3' }] })).block
  expect(await handIn(elsewhere, PASSED)).toBeUndefined()
  expect(testers).toHaveLength(1)
  expect(await delivered()).toBe('Report.\nTester: passed at round 1')
})

test('another worker\'s command in the background does not let a check still owed through to the tester', async ($, on) => {
  const { testers } = await testedWorker($, on, { task: { check: 'npm test' } })
  await editCall($)
  expect((await stopWorker($, { background_tasks: [{ ...SHELL_TASK, id: 'shell-2' }] })).block).toContain('npm test')
  expect(testers).toHaveLength(0)
})

test('a pause on background work of its own is no hand-in, and another worker beside it is no pause', async ($, on) => {
  const { testers, comes, says } = await testedWorker($, on)
  await calls($, 'Bash', { command: 'node build.mjs', run_in_background: true })
  expect((await stopWorker($, { background_tasks: [SHELL_TASK] })).block).toBeUndefined()
  expect(testers).toHaveLength(0)
  const held = stopWorker($, { background_tasks: [{ id: 'other', type: 'subagent', status: 'running', description: 'Export' }] })
  await comes(() => testers.length > 0)
  await says('tester-1', DEFECTS)
  expect((await held).block).toContain('round 1 of 3')
})

// ---------------------------------------------------------------------------
// A further attempt at the same task.

test('a further attempt has its three rounds again', async ($, on) => {
  const { state, clock, handIn, delivered } = await testedWorker($, on)
  for (const _ of [1, 2]) {
    await handIn(byTool, DEFECTS)
    await editCall($)
  }
  await handIn(byTool, DEFECTS)
  expect(await delivered()).toContain('NOT passed after 3 rounds')
  await clock.advance(1000)
  await resume($, 'task worker')
  expect(byId(state.agents(), 'worker')?.round).toBe(2)
  await editCall($)
  expect(await handIn(byTool, DEFECTS)).toContain('round 1 of 3')
})

test('a question to a worker whose work has passed costs no tester, and a change does', async ($, on) => {
  const { clock, handIn, delivered, testers } = await testedWorker($, on)
  await handIn(byTool, PASSED)
  await clock.advance(1000)
  await resume($, 'task worker')
  expect(await handIn(byTool)).toBeUndefined()
  expect(testers).toHaveLength(1)
  expect(await delivered()).toContain('passed at round 1')
  await clock.advance(1000)
  await resume($, 'task worker')
  await editCall($)
  await handIn(byTool, PASSED)
  expect(testers).toHaveLength(2)
})

// ---------------------------------------------------------------------------
// The key: known pieces judge the tester before it judges the work.

const KEYED_WORK = { files: { [TEST_KEY]: 'p04 fault\np13 good\n' } }
const listing = (...pieces: string[]): string => ['VERDICT: FAIL', ...pieces, '1. high, p02: the arm is wrung'].join('\n')
// Its high is on the known fault: one on a new piece that passed would be quoted.
const RIGHT = listing('p01 PASS', 'p02 PASS', 'p04 FAIL', 'p13 PASS').replace('high, p02', 'high, p04')
const BLIND = listing('p01 PASS', 'p02 FAIL', 'p04 PASS', 'p13 PASS')

test('with a key the known pieces do not count: every new one passed is a pass, though the whole says FAIL', async ($, on) => {
  const { handIn, delivered, testers } = await testedWorker($, on, KEYED_WORK)
  expect(await handIn(byTool, RIGHT)).toBeUndefined()
  expect(testers[0]?.prompt).toContain('every piece')
  expect(testers[0]?.prompt).not.toContain('.key')
  expect(await delivered()).toBe('Report.\nTester: passed at round 1')
})

test('with a key a new piece that failed comes back, saying which pieces are known ones', async ($, on) => {
  const { handIn } = await testedWorker($, on, KEYED_WORK)
  const back = await handIn(byTool, listing('p01 PASS', 'p02 FAIL', 'p04 FAIL', 'p13 PASS'))
  expect(back).toContain('mixed in to try the tester: p04, p13. Leave out what it says of them.')
  expect(back).toContain('p02 FAIL')
})

test('a tester wrong on a known piece is set aside: another one starts in the same round, and the worker never hears of it', async ($, on) => {
  const { handIn, delivered, testers } = await testedWorker($, on, KEYED_WORK)
  expect(await handIn(byTool, BLIND, RIGHT)).toBeUndefined()
  expect(testers).toHaveLength(2)
  expect(await delivered()).toBe('Report.\nTester: passed at round 1')
})

test('two in a row set aside: the report goes through saying that no tester could be trusted', async ($, on) => {
  const { handIn, delivered, testers } = await testedWorker($, on, KEYED_WORK)
  expect(await handIn(byTool, BLIND, BLIND)).toBeUndefined()
  expect(testers).toHaveLength(2)
  // Its one defect is on the piece that both failed.
  expect(await delivered()).toBe('Report.\nTester: not trusted. Two in a row were wrong on the same known pieces: p04 (fault, passed). Look at these first: can the fault be seen at all?'
    + '\nNew pieces that both failed, not counted. Mend each, or tell the user with the testers\' grade; never lower it in silence:\n- p02: the arm is wrung')
})

test('a tester set aside is told as not trusted, the first too while the second is at work, and the row left for another task keeps it', async ($, on) => {
  const { state, clock, comes, says, testers } = await testedWorker($, on, KEYED_WORK)
  state.seed(AGENTS, state.agents().map(a => ({ ...a, tokens: 10, steps: 1 })))
  const held = byTool($)
  await comes(() => testers.length === 1)
  await says('tester-1', BLIND)
  await comes(() => testers.length === 2)
  const resultsOf = () => ['tester-1', 'tester-2'].map(id => byId(state.agents(), id)?.testResult?.kind)
  expect(resultsOf()).toEqual(['untrusted', undefined])
  await says('tester-2', BLIND)
  await held
  expect(resultsOf()).toEqual(['untrusted', 'untrusted'])
  await clock.advance(1000)
  await resume($, 'another task')
  expect(state.past().filter(a => a.agentId === 'worker')).toMatchObject([{ testDecision: 'untrusted', testStanding: { round: 1, why: 'Two in a row were wrong on the same known pieces: p04 (fault, passed)' } }])
})

test('a key that cannot be read is not the same as none: no tester starts, and the line says why', async ($, on) => {
  const { disk: { unreadable }, handIn, delivered, testers } = await testedWorker($, on, KEYED_WORK)
  unreadable.add(TEST_KEY)
  expect(await handIn(byTool)).toBeUndefined()
  expect(testers).toHaveLength(0)
  expect(await delivered()).toBe(`Report.\nTester: no verdict (the key beside the test brief cannot be read: ${TEST_KEY})`)
})

test('a key with no line that can be understood starts no tester, and one with a broken line says how many', async ($, on) => {
  const { disk: { files }, handIn, delivered, testers } = await testedWorker($, on, { files: { [TEST_KEY]: 'p04 = fault?\n' } })
  expect(await handIn(byTool)).toBeUndefined()
  expect(testers).toHaveLength(0)
  expect(await delivered()).toBe(`Report.\nTester: no verdict (the key beside the test brief has no line that can be understood: ${TEST_KEY})`)
  files[TEST_KEY] = 'p04 fault\np13 good\np20 perhaps\n'
  await editCall($)
  await handIn(byTool, RIGHT)
  expect(await delivered()).toBe('Report.\nTester: passed at round 1\nKey of the test brief: 1 line was not understood and left out')
})

// ---------------------------------------------------------------------------
// The option.

const TESTER_COMMAND = ($: Engine, args = '') => $.command.run({ ...typed(args), command: 'savvy-tester' })

test('off, by the option: the field is ignored', { options: { tester: 'off' } }, async ($, on) => {
  const { handIn, delivered, testers } = await testedWorker($, on)
  expect(await handIn(byTool)).toBeUndefined()
  expect(testers).toHaveLength(0)
  expect(await delivered()).toBe('Report.')
})

test('/savvy-tester says the value, sets it for the work under way and keeps it in the option', async ($, on) => {
  const { handIn, testers, saved, commands } = await testedWorker($, on)
  expect(commands.find(c => c.name === 'savvy-tester')?.argumentHint).toBe('[auto|off|always]')
  expect((await TESTER_COMMAND($)).text).toBe('Tester: auto. The tasks that the plan names get one.')
  expect((await TESTER_COMMAND($, 'off')).text).toBe('Tester: off. No task gets one.')
  expect(await handIn(byTool)).toBeUndefined()
  expect(testers).toHaveLength(0)
  expect((await TESTER_COMMAND($, ' Always ')).text).toBe('Tester: always. The plan is asked for one on every task that changes something.')
  expect(await handIn(byTool, PASSED)).toBeUndefined()
  expect((await TESTER_COMMAND($, 'never')).text).toBe('Usage: /savvy-tester <auto|off|always>')
  expect((await TESTER_COMMAND($)).text).toContain('Tester: always.')
  expect(saved).toEqual([{ key: 'savvy-progress.tester', value: 'off' }, { key: 'savvy-progress.tester', value: 'always' }])
})

test('a value picked in /config is followed at once, and an unknown one is auto', async ($, on) => {
  await testedWorker($, on)
  await $.config.set({ ...picked('off'), key: 'savvy-progress.tester' })
  expect((await TESTER_COMMAND($)).text).toContain('Tester: off.')
  await $.config.set({ ...picked('sometimes'), key: 'savvy-progress.tester' })
  expect((await TESTER_COMMAND($)).text).toContain('Tester: auto.')
})

test('the answer to a call that sets tasks says the value when it is not auto', async ($, on) => {
  await testedWorker($, on)
  const said = async (input: Record<string, unknown>) => (await progress($, { title: 'Fix bug', ...input })).split('\n').filter(line => line.startsWith('tester:'))
  const tasks = [{ title: 'Orders', tier: 'careful', tester: TEST_BRIEF }]
  expect(await said({ tasks })).toEqual([])
  await TESTER_COMMAND($, 'always')
  expect(await said({ tasks })).toEqual(['tester: always'])
  expect(await said({ done: 1 })).toEqual([])
  await TESTER_COMMAND($, 'off')
  expect(await said({ tasks })).toEqual(['tester: off'])
})

test('the plan keeps the path of a test brief, and leaves an empty one out', async ($, on) => {
  const { state, registered } = await testedWorker($, on)
  await plan($, [{ title: 'one', tier: 'careful', tester: `  ${TEST_BRIEF} ` }, { title: 'two', tier: 'light', tester: ' ' }, { title: 'three', tier: 'light', tester: 7 }])
  expect(state.flow()?.tasks.map(t => t.tester)).toEqual([TEST_BRIEF, undefined, undefined])
  const schema = JSON.parse(JSON.stringify(registered.find(tool => tool.name === 'progress')?.inputSchema))
  expect(schema.properties.tasks.items.properties.tester.description).toContain('Absolute path of the test brief')
})

test('a tester that a model launches is a launch as any other: the plan gate holds one the plan does not name', async ($, on) => {
  const { testers } = await testedWorker($, on)
  expect((await launch($, 'Tester · task worker', { subagent_type: TESTER })).deny).toContain('Tester · task worker')
  expect(testers).toHaveLength(0)
})

// ---------------------------------------------------------------------------
// What a tester is not: silence of its worker, a task, a run of a tier.

test('a worker whose report is with its tester is not still, whatever the time: nobody is told and nothing is amber', async ($, on) => {
  const notices: string[] = []
  on('prompt.submit', (_, e) => { notices.push(e.text); return { text: e.text } })
  const { state, clock } = await testedWorker($, on, { now: 60 * MINUTE })
  const quiet = run('worker', { signAt: 30 * MINUTE, startedAt: 30 * MINUTE })
  state.seed(AGENTS, [{ ...quiet, trial: { rounds: 1, run: { round: 2, startedAt: 50 * MINUTE, testerId: 'tester-0' } } }])
  await clock.advance(2000)
  expect(notices).toEqual([])
  const row = await rowOf($, 'task worker')
  expect(row).toContain('>with the tester, round 2<')
  expect(row).not.toContain('#E0A526')
  // The same worker with no tester at it is told of.
  state.seed(AGENTS, [quiet])
  await clock.advance(2000)
  expect(notices).toHaveLength(1)
})

test('while the defects are being mended the row says so', async ($, on) => {
  const { handIn } = await testedWorker($, on)
  await handIn(byTool, DEFECTS)
  expect(await rowOf($, 'task worker')).toContain('>mending, round 1<')
})

test("a tester's cost is in its task's sample, and in no tier's record, count of tasks or round", async ($, on) => {
  const held = runStore(on)
  const { state, clock, handIn, listed } = await testedWorker($, on)
  await handIn(byTool, DEFECTS)
  await editCall($)
  const second = handIn(byTool, PASSED)
  await second
  const costs: Record<string, number> = { worker: 2, 'tester-1': 0.25, 'tester-2': 0.5 }
  listed.infos = []
  state.seed(AGENTS, state.agents().map(a => ({ ...a, costUsd: costs[a.id] ?? 0, steps: 1, status: 'done' as const, endedAt: 12_000, turnId: 't1' })))
  await clock.advance(3000)
  expect(held.saved).toMatchObject({ careful: [{ usd: 2.75, rounds: 1, sentBack: 0 }] })
  expect(Object.keys(held.saved)).toEqual(['careful'])
  expect(state.agents()).toHaveLength(3)
})

test('a tester at work is no worker of the flow: neither in the count at work nor in the workers line', async ($, on) => {
  const { state, clock, comes, says, testers } = await testedWorker($, on)
  const held = byTool($)
  await comes(() => testers.length > 0)
  await clock.advance(1000)
  expect(state.agents().map(a => a.status)).toEqual(['running', 'running'])
  expect(state.flow()?.running).toBe(1)
  expect(await workersIn($)).toBe('workers: task worker')
  await says('tester-1', PASSED)
  await held
})

test("the entry's Spent has the tester's cost", async ($, on) => {
  const { at, says } = await entryFlow($, on, { [`${ROOT}/${REGISTER}`]: cardOf('BKLG-012') })
  await says({ entry: { id: 'BKLG-012', phase: 'P1' } })
  // Claude's spend has it, as that of every agent; the time is the worker's, whose report waited meanwhile.
  await at(110, 5, [worked('w1', 100, 110, { costUsd: 4 }), worked('tester-1', 105, 108, { type: TESTER, costUsd: 1, testOf: { agentId: 'w1', title: 'task w1' } })])
  expect(await says({ finished: true })).toEqual(['spent: BKLG-012 "10 min · $5.00"'])
})

// ---------------------------------------------------------------------------
// Nothing the engine does loses a report, or holds one for ever.

test('a worker stopped while its report is tried has its tester stopped, once', async ($, on) => {
  on('turn.complete', () => ({ text: '' }))
  const { clock, comes, stopped, testers, listed } = await testedWorker($, on)
  const held = byTool($)
  await comes(() => testers.length > 0)
  await clock.advance(5000)
  expect(stopped).toEqual([])
  listed.infos = listed.infos.filter(i => i.id !== 'worker')
  await $.turn.complete({ ...WAITING_WORKER_STOP, reason: 'aborted', isAborted: true })
  await clock.advance(3000)
  expect(stopped).toEqual(['tester-1'])
  await held
})

for (const [name, fails, tries] of [['at first is told again, until it stops', 1, 2], ['is told five times and no more', Infinity, 5]] as const) {
  test(`a tester nobody waits for whose stop fails ${name}`, async ($, on) => {
    let asked = 0
    on('tool.call', { tool: 'TaskStop' }, () => (++asked <= fails ? { result: 'no such task', isError: true } : { result: 'stopped' }) as never)
    const { state, clock, listed } = await testedWorker($, on)
    listed.infos = [info('tester-0', 'running')]
    state.seed(AGENTS, [run('worker', { status: 'done', endedAt: 9000 }), run('tester-0', { type: TESTER, startedAt: 9000, testOf: { agentId: 'worker', title: 'task worker' } })])
    await clock.advance(10_000)
    expect(asked).toBe(tries)
  })
}

test('a tester gone without a word lets the report through', async ($, on) => {
  const { clock, comes, ends, testers, delivered } = await testedWorker($, on)
  let isOver = false
  const held = byTool($).finally(() => { isOver = true })
  await comes(() => testers.length > 0)
  ends('tester-1')
  await clock.advance(MINUTE)
  expect(isOver).toBe(true)
  expect(await held).toBeUndefined()
  expect(await delivered()).toBe('Report.\nTester: no verdict (it ended with no answer)')
})

test('a state that breaks while the tester is at work lets the report through, and its line does not call the work passed', async ($, on) => {
  const { state, clock, comes, testers, delivered } = await testedWorker($, on)
  let isOver = false
  const held = byTool($).finally(() => { isOver = true })
  await comes(() => testers.length > 0)
  const rows = state.agents()
  state.seed(AGENTS, 'invalid')
  await clock.advance(MINUTE)
  expect(isOver).toBe(true)
  state.seed(AGENTS, rows)
  expect(await held.catch(() => undefined)).toBeUndefined()
  expect(await delivered()).toBe('Report.\nTester: no verdict (it ended with no answer)')
})

test('the last wait of the panel for a tester ends with its 15 minutes, not with a whole slice', async ($, on) => {
  const { clock, skip, comes, testers, stopped } = await testedWorker($, on)
  const held = byTool($)
  await comes(() => testers.length > 0)
  skip(14 * MINUTE + 10_000)
  await clock.advance(49_000)
  expect(stopped).toEqual([])
  await clock.advance(1000)
  expect(stopped).toEqual(['tester-1'])
  await held
})

test('a tester that cannot be stopped holds the report no longer than one that can', async ($, on) => {
  on('tool.call', { tool: 'TaskStop', task_id: 'tester-1' } as never, () => { throw new Error('no such task') })
  const { clock, skip, comes, testers, delivered } = await testedWorker($, on)
  let isOver = false
  const held = byTool($).finally(() => { isOver = true })
  await comes(() => testers.length > 0)
  skip(14 * MINUTE)
  await clock.advance(MINUTE + 20_000)
  expect(isOver).toBe(true)
  expect(await held).toBeUndefined()
  expect(await delivered()).toContain('it was not over in 15 minutes')
})

test('at the narrowest the row says whole that the work is with the tester, and the figures give way', { options: { theme: 'classic' } }, async ($, on) => {
  const { state } = await testedWorker($, on)
  const row = run('worker', { signAt: 10_000, startedAt: 10_000, stepDone: 3, stepTotal: 7, costUsd: 2.5, tokens: 1_234_000, steps: 40 })
  const drawnAt = async (columns: number, rows: AgentRun[]): Promise<string> => {
    state.seed(AGENTS, rows)
    state.seed('shown', null)
    const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, bodyColumns: columns }, surface: 'desktop' })
    const drawings = (await ui.findAll({ type: 'Svg' })).map(e => String(e.props.source))
    await ui.unmount()
    return drawings.find(source => source.includes('>task worker<')) ?? ''
  }
  const tried: AgentRun = { ...row, trial: { rounds: 1, run: { round: 2, startedAt: 10_000, testerId: 'tester-0' } } }
  expect(await drawnAt(30, [tried])).toContain('>3/7 · with the tester, round 2<')
  expect(await drawnAt(30, [tried])).not.toContain('$2.50')
  expect(await drawnAt(30, [row])).toContain('$2.50')
  expect(await drawnAt(80, [tried])).toContain('$2.50')
})

// ---------------------------------------------------------------------------
// Savvy flow stays on for the session: the reminder to open a flow for the next work, and what the bar and the panel say.

const REMINDER = 'savvy flow is on in this session and the panel has no flow open'
const EDITED = '/work/shop/src/a.ts'

// A session of the project /work/shop. What the model is given beside a message or a call is returned; `isRefusing` drops
// the messages, `answer` is what the tools beneath give.
const standingSession = async ($: Engine, on: On, before: Record<string, unknown> = {}) => {
  const beneath = engine(on, { infos: [] })
  const world = { isRefusing: false, answer: { result: 'ok' } as ToolCallResult }
  const entered: (readonly string[] | undefined)[] = []
  on('session.root', () => ({ value: '/work/shop' }))
  on('prompt.submit', ($, e) => {
    if (world.isRefusing) return { drop: 'refused' }
    entered.push(e.context)
    return { text: e.text }
  })
  on('tool.call', () => world.answer)
  on('classic.SessionStart', () => ({}))
  on('turn.complete', () => ({ text: '' }))
  for (const [key, value] of Object.entries(before)) beneath.state.seed(key, value)
  await start($)
  const says = async (over: Record<string, unknown> = {}): Promise<readonly string[] | undefined> => {
    const count = entered.length
    await $.prompt.submit({ text: 'Now the release.', wait: false, origin: { kind: 'composer' }, ...over } as Parameters<Engine['prompt']['submit']>[0])
    return entered.length > count ? entered.at(-1) : ['not entered']
  }
  const calls = async (tool: string, input: Record<string, unknown> = {}): Promise<readonly string[] | undefined> =>
    (await $.tool.call({ tool, tool_use_id: 'toolu_1', ...input } as Parameters<Engine['tool']['call']>[0])).context
  const edits = async (count: number, input: Record<string, unknown> = {}): Promise<(readonly string[] | undefined)[]> => {
    const given: (readonly string[] | undefined)[] = []
    for (let i = 0; i < count; i++) given.push(await calls('Edit', { file_path: EDITED, old_string: 'a', new_string: 'b', ...input }))
    return given
  }
  const explores = (input: Record<string, unknown> = {}) => calls('Agent', { description: 'look', prompt: 'Look.', subagent_type: 'Explore', ...input })
  const returns = async (source: 'compact' | 'resume' | 'startup' | 'clear'): Promise<string[] | undefined> => (await $.classic.SessionStart({ source })).additionalContext
  const opensFlow = (title = 'Backups') => send($, { title, total: 1, phase: 'delegate', tasks: [{ title: 'build', tier: 'light' }] })
  const closesFlow = () => send($, { finished: true })
  return { ...beneath, world, says, calls, edits, explores, returns, opensFlow, closesFlow }
}
// As it stands once a flow was closed, the next message had its reminder and one more passed.
const betweenWorks = async ($: Engine, on: On) => {
  const session = await standingSession($, on)
  await session.opensFlow()
  await session.closesFlow()
  await session.says()
  await session.says()
  return session
}
const wordsOf = (source: string): string[] => [...source.matchAll(/<text[^>]*>([^<]*)</g)].map(m => m[1] ?? '')
const reminded = (given: (readonly string[] | undefined)[]): number[] => given.flatMap((context, i) => (context?.some(text => text.startsWith(REMINDER)) ? [i + 1] : []))
const only = (context: readonly string[] | undefined): string | undefined => (context?.length === 1 ? context[0]?.slice(0, REMINDER.length) : JSON.stringify(context))
const putsBarAway = async ($: Engine) => {
  const ui = await $.ui.mount({ plugin: 'savvy-progress', component: 'AbovePrompt', surface: 'desktop', props: ABOVE_PROMPT })
  await ui.press({ key: 'savvy-dismiss' })
  await ui.unmount()
}
const standingBar = async ($: Engine, over: Record<string, unknown> = {}, surface: 'desktop' | 'terminal' = 'desktop') => {
  const ui = await $.ui.mount({ plugin: 'savvy-progress', component: 'AbovePrompt', surface, props: { ...ABOVE_PROMPT, ...over } })
  const [row] = surface === 'desktop' ? await ui.findAll({ type: 'Svg' }) : []
  const tree = JSON.stringify(await ui.drawn())
  await ui.unmount()
  return { alt: row ? String(row.props.alt) : undefined, source: String(row?.props.source ?? ''), tree }
}

test('the first message after a flow is closed brings the reminder beside it, once for each close', async ($, on) => {
  const { says, opensFlow, closesFlow } = await standingSession($, on)
  expect(await says()).toBeUndefined()
  for (const title of ['Backups', 'Release']) {
    await opensFlow(title)
    expect(await says()).toBeUndefined()
    await closesFlow()
    expect(only(await says())).toBe(REMINDER)
    expect(await says()).toBeUndefined()
  }
  // Closed once more, it is no new close.
  await closesFlow()
  expect(await says()).toBeUndefined()
})

test('the reminder stands after what other hooks attached', async ($, on) => {
  const { says, opensFlow, closesFlow } = await standingSession($, on)
  await opensFlow()
  await closesFlow()
  const context = await says({ context: ['theirs'] })
  expect(context?.[0]).toBe('theirs')
  expect(context?.[1]).toContain(REMINDER)
})

const NOT_THEIRS: Record<string, Record<string, unknown>> = {
  'a message the user does not see': { isMeta: true },
  "a worker's notice": { origin: { kind: 'task-notification' } },
  'a slash command': { command: { name: 'backlog', args: '' } },
}
for (const [name, over] of Object.entries(NOT_THEIRS)) test(`${name} has no reminder and does not use it up`, async ($, on) => {
  const { says, opensFlow, closesFlow, edits } = await standingSession($, on)
  await opensFlow()
  await closesFlow()
  expect(await says(over)).toBeUndefined()
  expect(only(await says())).toBe(REMINDER)
  await says()
  // Nor does it start the count of the edits again.
  await edits(3)
  await says(over)
  expect(reminded(await edits(1))).toEqual([1])
})

test('a message refused on its way in does not use the reminder up', async ($, on) => {
  const { world, says, opensFlow, closesFlow } = await standingSession($, on)
  await opensFlow()
  await closesFlow()
  world.isRefusing = true
  await says()
  world.isRefusing = false
  expect(only(await says())).toBe(REMINDER)
})

test('after a compaction or a resume with no flow open the reminder comes where the routing card does', async ($, on) => {
  const { returns, opensFlow, closesFlow } = await standingSession($, on)
  expect(await returns('compact')).toBeUndefined()
  await opensFlow()
  expect((await returns('compact'))?.join()).toContain(CARD)
  await closesFlow()
  for (const source of ['compact', 'resume'] as const) expect(only(await returns(source))).toBe(REMINDER)
  for (const source of ['startup', 'clear'] as const) expect(await returns(source)).toBeUndefined()
  expect((await $.classic.SessionStart({ source: 'compact', agent_id: 'w1' })).additionalContext).toBeUndefined()
})

test('a session loaded twice hears a compaction once', async ($, on) => {
  const { returns } = await betweenWorks($, on)
  await start($)
  expect(await returns('compact')).toHaveLength(1)
})

test('the fourth edit of a message brings the reminder beside its result, once', async ($, on) => {
  const { says, edits, calls } = await betweenWorks($, on)
  expect(reminded(await edits(6))).toEqual([4])
  await says()
  expect(reminded(await edits(3))).toEqual([])
  expect(only(await calls('NotebookEdit', { notebook_path: '/work/shop/a.ipynb', new_source: 'x' }))).toBe(REMINDER)
  await says()
  await edits(2)
  await calls('Write', { file_path: '/work/shop/b.ts', content: 'x' })
  const { result, context } = await $.tool.call({ tool: 'Write', tool_use_id: 'toolu_2', file_path: '/work/shop/c.ts', content: 'x' })
  expect(result as unknown).toBe('ok')
  expect(only(context)).toBe(REMINDER)
})

test('the first worker of a message brings the reminder, and a launch that is refused does not', async ($, on) => {
  const { world, says, explores, edits } = await betweenWorks($, on)
  world.answer = { deny: 'no' }
  expect(await explores()).toBeUndefined()
  world.answer = { result: 'ok' }
  expect(only(await explores())).toBe(REMINDER)
  expect(await explores()).toBeUndefined()
  expect(reminded(await edits(5))).toEqual([])
  await says()
  expect(only(await explores())).toBe(REMINDER)
})

test('a savvy worker launched with no plan opens no flow of its own: the next message has its reminder too', async ($, on) => {
  const { says, explores, edits } = await betweenWorks($, on)
  expect(only(await explores({ subagent_type: 'savvy-flow:savvy-light' }))).toBe(REMINDER)
  expect((await standingBar($)).alt).toMatch(/^Savvy on · closed \d\d:\d\d: Backups$/)
  await says()
  expect(reminded(await edits(4))).toEqual([4])
})

test('closing the flow once more, reporting late or clearing the list leaves the bar on the last one', async ($, on) => {
  const { opensFlow, closesFlow } = await standingSession($, on)
  await opensFlow()
  await closesFlow()
  await closesFlow()
  await send($, { done: 1, total: 1 })
  await send($, { clearFinished: true })
  expect((await standingBar($)).alt).toMatch(/^Savvy on · closed \d\d:\d\d: Backups$/)
})

test("a worker's own calls, other folders, failed edits, commands and reading never count", async ($, on) => {
  const { world, edits, calls, explores } = await betweenWorks($, on)
  expect(reminded(await edits(5, { agentId: 'w1' }))).toEqual([])
  expect(await explores({ agentId: 'w1' })).toBeUndefined()
  expect(reminded(await edits(5, { file_path: '/work/shop-notes/a.md' }))).toEqual([])
  world.answer = { result: 'no such text', isError: true }
  expect(reminded(await edits(5))).toEqual([])
  world.answer = { result: 'ok' }
  for (let i = 0; i < 5; i++) {
    expect(await calls('Bash', { command: 'npm test' })).toBeUndefined()
    expect(await calls('Read', { file_path: EDITED })).toBeUndefined()
  }
  expect(reminded(await edits(4))).toEqual([4])
})

test('with a flow open nothing counts, not even once it is closed', async ($, on) => {
  const { edits, explores, opensFlow, closesFlow } = await betweenWorks($, on)
  await opensFlow('Release')
  expect(reminded(await edits(6))).toEqual([])
  expect(await explores()).toBeUndefined()
  await closesFlow()
  expect(reminded(await edits(4))).toEqual([4])
})

test('one message has one reminder: none at its edits after the one it came with, or after a compaction meanwhile', async ($, on) => {
  const { says, edits, explores, returns, opensFlow, closesFlow } = await betweenWorks($, on)
  await opensFlow('Release')
  await closesFlow()
  expect(only(await says())).toBe(REMINDER)
  expect(reminded(await edits(5))).toEqual([])
  await says()
  await returns('compact')
  expect(reminded([...await edits(5), await explores()])).toEqual([])
  await says()
  expect(only(await explores())).toBe(REMINDER)
  // Between two messages it goes with the next one.
  await $.turn.complete({ turnId: 'main', reason: 'completed', answer: 'Done.', messages: [] } as unknown as Parameters<Engine['turn']['complete']>[0])
  await returns('compact')
  await says()
  expect(reminded(await edits(5))).toEqual([])
})

test('a session that never opened a flow has no reminder, whatever it does', async ($, on) => {
  const { says, edits, explores, returns } = await standingSession($, on)
  expect([await says(), await says(), ...await edits(5), await explores(), await returns('compact'), await returns('resume')]).toEqual(Array(10).fill(undefined))
})

test('standing false alone ends the reminders and leaves the closed flow as it is; a new flow turns them on again', async ($, on) => {
  const { state, says, edits, explores, returns, opensFlow, closesFlow } = await standingSession($, on)
  await opensFlow()
  await closesFlow()
  const [flow, course] = [state.flow(), state.valueOf('course')]
  const { result } = await send($, { standing: false })
  expect(String(result)).toMatch(/^ok: Done\nbudget: /)
  expect([state.flow(), state.valueOf('course')]).toEqual([flow, course])
  expect([await says(), ...await edits(5), await explores(), await returns('compact')]).toEqual(Array(8).fill(undefined))
  expect((await standingBar($)).alt).toBe('Backups: Done, 100%')
  await opensFlow('Release')
  await closesFlow()
  expect(only(await says())).toBe(REMINDER)
})

test('standing false with a flow open leaves it open, and its later calls do not turn savvy flow on again', async ($, on) => {
  const { state, says, opensFlow, closesFlow } = await standingSession($, on)
  await opensFlow()
  await send($, { standing: false })
  expect(state.flow()).toMatchObject({ title: 'Backups', isFinished: false })
  await send($, { done: 1 })
  await closesFlow()
  expect(state.valueOf('standing')).toBe(false)
  expect(await says()).toBeUndefined()
})

test('standing true alone turns it on and opens no flow', async ($, on) => {
  const { state, explores } = await standingSession($, on)
  await send($, { standing: true })
  expect(state.flow() ?? null).toBeNull()
  expect((await standingBar($)).alt).toBe('Savvy on · no work open')
  expect(only(await explores())).toBe(REMINDER)
})

test("a worker's call says nothing of the session's savvy flow", async ($, on) => {
  const { state, opensFlow } = await standingSession($, on)
  await opensFlow()
  await send($, { standing: false, agentId: 'w1' })
  expect(state.valueOf('standing')).toBe(true)
})

test('a state of an older version with a named flow closed is on: its bar, and the reminder at the work that follows', async ($, on) => {
  const { state, says, edits } = await standingSession($, on, { [FLOW]: flowOf({ title: 'Backups', isFinished: true, phase: 'close' }), course: { rounds: [], finishedAt: 5 } })
  expect(state.valueOf('standing')).toBe(true)
  expect((await standingBar($)).alt).toMatch(/^Savvy on · closed \d\d:\d\d: Backups$/)
  await says()
  expect(reminded(await edits(4))).toEqual([4])
})

const CLOSED_AND_OFF: Record<string, Record<string, unknown>> = {
  'a flow with no name closed by an older version': { [FLOW]: flowOf({ title: 'savvy-flow', isFinished: true, phase: 'close' }) },
  'a named flow closed after the user said to stop': { [FLOW]: flowOf({ isFinished: true, phase: 'close' }), standing: false },
}
for (const [name, before] of Object.entries(CLOSED_AND_OFF)) test(`${name} leaves savvy flow off`, async ($, on) => {
  const { state, says, edits } = await standingSession($, on, before)
  expect(state.flow()).toBeNull()
  expect([await says(), ...await edits(5)]).toEqual(Array(6).fill(undefined))
  expect((await standingBar($)).alt).toBeUndefined()
})

test("an older version's open flow turns savvy flow on, and its close is followed by the reminder", async ($, on) => {
  const { state, says, closesFlow } = await standingSession($, on, { [FLOW]: flowOf() })
  expect(state.valueOf('standing')).toBe(true)
  await closesFlow()
  expect(only(await says())).toBe(REMINDER)
})

test('whether savvy flow is on is kept with the conversation, so that a resume in a new process finds it', async ($, on) => {
  const kept: unknown[] = []
  on('state.set', { plugin: 'savvy-progress', key: 'standing' }, ($, e, next) => {
    kept.push([e.value, e.lasts])
    return next(e)
  })
  const { opensFlow } = await standingSession($, on)
  await opensFlow()
  await send($, { standing: false })
  expect(kept).toEqual([[true, 'transcript'], [false, 'transcript']])
})

test('resumed in a new process, only that savvy flow is on comes back: the reminder and the bar go by it', async ($, on) => {
  const { returns, says, explores } = await standingSession($, on, { standing: true })
  expect((await standingBar($)).alt).toBe('Savvy on · no work open')
  expect(only(await returns('resume'))).toBe(REMINDER)
  // It was read with the message that comes next.
  await says()
  expect(await explores()).toBeUndefined()
})

test('a fault of the reminder breaks no message, no call and no compaction', async ($, on) => {
  let isBroken = false
  on('state.get', { plugin: 'savvy-progress', key: 'reminders' }, ($, e, next) => {
    if (isBroken) throw new Error('no state')
    return next(e)
  })
  const { says, edits, explores, returns, opensFlow, closesFlow } = await standingSession($, on)
  await opensFlow()
  await closesFlow()
  isBroken = true
  expect(await says()).toBeUndefined()
  expect(await edits(1)).toEqual([undefined])
  expect(await explores()).toBeUndefined()
  expect(await returns('compact')).toBeUndefined()
})

test('with savvy flow on and the flow closed the bar is one quiet line, cut from its end', { options: { theme: 'christmas' } }, async ($, on) => {
  const { opensFlow, closesFlow } = await standingSession($, on)
  await opensFlow('Backups & restores')
  expect((await standingBar($)).alt).toBe('Backups & restores: Tasks 0/1, 0%')
  await closesFlow()
  const { alt, source } = await standingBar($)
  expect(alt).toMatch(/^Savvy on · closed \d\d:\d\d: Backups & restores$/)
  expect(source.match(/<text/g)).toHaveLength(1)
  expect(source).toContain('class="m"')
  expect(source).toContain(': Backups &amp; restores</text>')
  // No figure, no sparkle, no bar.
  expect(source).not.toMatch(/<rect|<circle|animation|dusk/)
  expect((await standingBar($, { bodyColumns: 34 })).source).toMatch(/>Savvy on · closed \d\d:\d\d: B[^<]*…<\/text>/)
  expect((await standingBar($, {}, 'terminal')).tree).toMatch(/Savvy on · closed \d\d:\d\d: Backups & restores/)
  expect((await standingBar($, { hasSurvey: true })).alt).toBeUndefined()
})

test('the bar and the reminder speak the panel language', { options: { language: 'it' } }, async ($, on) => {
  const { says, opensFlow, closesFlow } = await standingSession($, on)
  await opensFlow('Copie')
  await closesFlow()
  expect((await standingBar($)).alt).toMatch(/^Savvy acceso · chiuso alle \d\d:\d\d: Copie$/)
  expect((await says())?.[0]).toContain('savvy flow è acceso in questa sessione')
})

test('the bar put away stays away until a flow opens', async ($, on) => {
  const { says, opensFlow, closesFlow } = await standingSession($, on)
  await opensFlow()
  await closesFlow()
  await says()
  await putsBarAway($)
  expect((await standingBar($)).alt).toBeUndefined()
  // The close said once more is no new one, and brings no bar back.
  expect((await send($, { finished: true })).result).toMatch(/^ok: Done\n/)
  expect((await standingBar($)).alt).toBeUndefined()
  expect(await says()).toBeUndefined()
  await opensFlow('Release')
  await closesFlow()
  expect((await standingBar($)).alt).toMatch(/: Release$/)
})

test("putting the quiet line away hides the line alone: the panel's header keeps the last flow", { options: { theme: 'classic' } }, async ($, on) => {
  const { state, clock, opensFlow, closesFlow } = await standingSession($, on)
  await opensFlow()
  await closesFlow()
  await putsBarAway($)
  await clock.advance(1000)
  expect((await standingBar($)).alt).toBeUndefined()
  expect(state.flow()).toMatchObject({ title: 'Backups', isFinished: true })
  expect(wordsOf((await headerOf($)).source)[1]).toMatch(/^last: Backups, closed/)
  // Put away it stays, also once savvy flow is off.
  await send($, { standing: false })
  expect((await standingBar($)).alt).toBeUndefined()
})

const OPENS_NO_WORK: Record<string, Record<string, unknown>> = {
  'a round alone': { round: 'Areas' }, 'the close said again': { finished: true }, 'the close said again with its title': { title: 'Backups', finished: true },
  'a late count': { done: 1, total: 1 }, 'a clean list': { clearFinished: true },
}
for (const [name, input] of Object.entries(OPENS_NO_WORK)) test(`after a close ${name} leaves the flow and its course as they were`, async ($, on) => {
  const { state, clock, closesFlow } = await standingSession($, on)
  await send($, { title: 'Backups', round: 'Forms', tasks: [{ title: 'build', tier: 'light' }] })
  await closesFlow()
  const [flow, course] = [state.flow(), state.valueOf('course')]
  expect(course).toMatchObject({ rounds: [{ name: 'Forms' }], finishedAt: 10_000 })
  await clock.advance(60_000)
  await send($, input)
  expect([state.flow(), state.valueOf('course')]).toEqual([flow, course])
})

test('a round with work after a close opens a flow, with a course of its own', async ($, on) => {
  const { state, opensFlow, closesFlow } = await standingSession($, on)
  await opensFlow()
  await closesFlow()
  await send($, { round: 'Areas', tasks: [{ title: 'draw', tier: 'light' }] })
  expect(state.flow()?.isFinished).toBe(false)
  expect((state.valueOf('course') as FlowCourse).rounds.at(-1)).toMatchObject({ name: 'Areas' })
  expect(state.valueOf('course')).not.toHaveProperty('finishedAt')
})

test('a stop that lands during another call stands', async ($, on) => {
  // The stop lands right after the call has read whether savvy flow is on for the nth time.
  let readsLeft = 0
  let stops = (): void => undefined
  on('state.get', { plugin: 'savvy-progress', key: 'standing' }, async ($, e, next) => {
    const held = await next(e)
    if (readsLeft > 0 && --readsLeft === 0) stops()
    return held
  })
  const { state, opensFlow } = await standingSession($, on)
  await opensFlow()
  let landed = 0
  stops = () => {
    landed++
    state.seed('standing', false)
  }
  for (let nth = 1; nth <= 6; nth++) {
    state.seed('standing', true)
    readsLeft = nth
    const before = landed
    await send($, { done: 1 })
    readsLeft = 0
    expect(state.valueOf('standing')).toBe(landed === before)
  }
  expect(landed).toBeGreaterThan(0)
})

test('putting the bar away does not close the flow: no reminder and no line until it is closed', async ($, on) => {
  const { says, edits, explores, returns, opensFlow, closesFlow } = await standingSession($, on)
  await opensFlow()
  await putsBarAway($)
  expect((await standingBar($)).alt).toBeUndefined()
  expect([await says(), ...await edits(5), await explores(), await returns('compact')]).toEqual(Array(8).fill(undefined))
  // The bar comes back with the flow's next call, as it does with savvy flow off, and can be put away again.
  await send($, { done: 1, phase: 'review' })
  expect((await standingBar($)).alt).toContain('Review')
  await putsBarAway($)
  await says()
  expect(reminded(await edits(5))).toEqual([])
  await closesFlow()
  expect((await standingBar($)).alt).toMatch(/^Savvy on · closed \d\d:\d\d: Backups$/)
  expect(only(await says())).toBe(REMINDER)
})

test('a flow whose bar was put away is the same one when its title is sent again: standing false still holds', async ($, on) => {
  const { state, opensFlow } = await standingSession($, on)
  await opensFlow()
  await send($, { standing: false })
  await putsBarAway($)
  await opensFlow()
  expect(state.valueOf('standing')).toBe(false)
})

test('a reminder given between two messages is the one of the next, a close before it included', async ($, on) => {
  const { says, edits, returns, opensFlow, closesFlow } = await standingSession($, on)
  const endsTurn = () => $.turn.complete({ turnId: 'main', reason: 'completed', answer: 'Done.', messages: [] } as unknown as Parameters<Engine['turn']['complete']>[0])
  await says()
  await opensFlow()
  await closesFlow()
  await endsTurn()
  expect(only(await returns('compact'))).toBe(REMINDER)
  expect([await says(), ...await edits(5), await says()]).toEqual(Array(7).fill(undefined))
  // Another flow closed after it was given has its own.
  await endsTurn()
  await returns('compact')
  await opensFlow('Release')
  await closesFlow()
  expect(only(await says())).toBe(REMINDER)
})

test('a reload keeps the closed flow in the bar while savvy flow is on', async ($, on) => {
  const { opensFlow, closesFlow } = await standingSession($, on)
  await opensFlow()
  await closesFlow()
  await start($)
  expect((await standingBar($)).alt).toMatch(/: Backups$/)
})

test("the panel's header says it in two lines, over the closed flow's figures and runs", { options: { theme: 'classic' } }, async ($, on) => {
  const { state, clock, opensFlow, closesFlow } = await standingSession($, on)
  await opensFlow()
  state.seed(AGENTS, [run('w1', { description: 'build', status: 'done', endedAt: 9000 })])
  await clock.advance(1000)
  const open = await headerOf($)
  expect(wordsOf(open.source)[0]).toBe('Backups')
  await closesFlow()
  await clock.advance(1000)
  const closed = await headerOf($)
  const [first, second] = wordsOf(closed.source)
  expect(first).toBe('Savvy on · the next work opens a new flow')
  expect(second).toMatch(/^last: Backups, closed \d\d:\d\d$/)
  // The figures begin under the two lines, and the drawing makes room for them.
  const tileAt = (source: string): number => Number(/class="tile" x="0" y="([\d.]+)"/.exec(source)?.[1])
  expect([tileAt(open.source), tileAt(closed.source)]).toEqual([28, 44])
  expect(closed.height - open.height).toBe(16)
  const { rows, terminal } = await panelOf($)
  expect(rows.some(source => source.includes('>build<'))).toBe(true)
  expect(terminal).toContain('Savvy on · the next work opens a new flow')
  expect(terminal).toContain('last: Backups, closed')
})

test("a long title is cut before its time in the panel's header", { options: { theme: 'classic' } }, async ($, on) => {
  const { clock, opensFlow, closesFlow } = await standingSession($, on)
  await opensFlow('The nightly backups of the shop and of its three warehouses')
  await closesFlow()
  await clock.advance(1000)
  expect(wordsOf((await headerOf($, 30)).source)[1]).toMatch(/^last: The nightly.*…, closed \d\d:\d\d$/)
})

test('with savvy flow off the header of a closed flow is as it was', { options: { theme: 'classic' } }, async ($, on) => {
  const { clock, opensFlow, closesFlow } = await standingSession($, on)
  await opensFlow()
  await closesFlow()
  await send($, { standing: false })
  await clock.advance(1000)
  const { source, height } = await headerOf($)
  expect(source).not.toContain('Savvy')
  expect(height).toBe(60)
})

test('the standing field costs every session little', async ($, on) => {
  const { registered } = engine(on, { infos: [] })
  await start($)
  const { standing } = (registered.find(t => t.name === 'progress')?.inputSchema as { properties: Record<string, { type: string; description: string }> }).properties
  expect(standing?.type).toBe('boolean')
  expect(standing?.description).toContain('False when the user says to stop')
  expect(standing?.description.length).toBeLessThanOrEqual(80)
})
