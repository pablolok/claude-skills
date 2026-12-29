// Tests of the backlog mod: the command opens the pane and reads the register through the skill's own script; the
// pane's rows open an entry, its document, and filter the documents. Labels follow the `language` option (English
// unless it says Italian), so most checks address elements by their keys.
import { expect, mock, test } from 'claude-code/testing'

const SNAPSHOT = {
  root: '/work',
  board: {
    project: { name: 'shop', backlog: 'docs/implementations/BACKLOG.md', history: 'docs/implementations/BACKLOG-HISTORY.md', docsDir: 'docs/implementations', citation: 'wiki' },
    totals: {
      open: 2, inProgress: 1, blocked: 0, notStarted: 1, closed: 1, pending: 1,
      byPriority: { high: 1, medium: 1, low: 0, none: 0 },
      phases: { done: 1, verify: 0, active: 1, planned: 1, dropped: 1 },
    },
    entries: [
      {
        id: 'BKLG-002', title: 'Import pipeline', status: 'in-progress', statusText: 'in-progress — P2 dedupe',
        priority: 'high', added: '2026-10-01', summary: 'Import the bank file.', fields: { Slice: '—' },
        docs: [{ label: 'spec', path: 'docs/implementations/features/import/spec.md' }],
        phases: [
          { name: 'P1', label: 'parse', state: 'done', note: '' },
          { name: 'P2', label: 'dedupe', state: 'active', note: '' },
          { name: 'P3', label: 'report', state: 'planned', note: '' },
          { name: 'P4', label: 'background job', state: 'dropped', note: '**dropped** — the import takes 2 s, see [[BKLG-003]]' },
        ],
        phaseCounts: { done: 1, verify: 0, active: 1, planned: 1, dropped: 1 },
        waitsOn: [], cites: ['BKLG-003'], citedBy: [], unblocks: [],
        last: { date: '2026-10-08T10:00:00Z', sha: 'c2', subject: 'BKLG-002 P2: dedupe' },
        block: '## BKLG-002 — Import pipeline\n- **Status**: in-progress — P2 dedupe\n- **Summary**: see [[BKLG-003]]',
      },
      {
        id: 'BKLG-003', title: 'Retry flow', status: 'open', statusText: 'open', priority: 'medium', added: '2026-10-02',
        summary: '', fields: {}, docs: [], phases: [], phaseCounts: { done: 0, verify: 0, active: 0, planned: 0, dropped: 0 },
        waitsOn: [], cites: [], citedBy: ['BKLG-002'], unblocks: [], last: null, block: '## BKLG-003 — Retry flow',
      },
    ],
    inProgress: ['BKLG-002'],
    blocked: [],
    next: [{ id: 'BKLG-003', unblocks: 0, citedBy: 1, priority: 'medium', added: '2026-10-02' }],
    pending: [{ kind: 'verification', items: [{ label: 'Review', text: '[[BKLG-002]] — look at the report', ids: ['BKLG-002'] }] }],
    closed: [{ id: 'BKLG-001', phase: '', title: 'First', text: 'First — shipped', day: '2026-09-29', docs: [] }],
    activity: [{ sha: 'c2', date: '2026-10-08T10:00:00Z', subject: 'BKLG-002 P2: dedupe', ids: ['BKLG-002'], mentions: [] }],
  },
  tree: [
    { group: 'register', docs: ['docs/implementations/BACKLOG.md'] },
    { group: 'work', docs: ['docs/implementations/features/import/spec.md'] },
    { group: 'architecture', docs: [] },
    { group: 'archive', docs: [] },
    { group: 'other', docs: ['README.md'] },
  ],
}

const SPEC = '# Import\n\nSee [the register](../../BACKLOG.md) and [[BKLG-003]].\n'

const PANE = {
  plugin: 'backlog',
  component: 'Pane',
  requestId: 'backlog-dashboard',
  surface: 'terminal',
  viewport: { columns: 120, rows: 40 },
  props: { title: 'Backlog', isFocused: true, bodyColumns: 90, placement: 'inline', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

/** The stubs every test needs: the pane opens, the session's folder, the script's answer, the documents. */
function stubs(on, runs: string[][], answer = { exitCode: 0, stdout: JSON.stringify(SNAPSHOT), stderr: '' }) {
  mock.clock(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.cwd', () => ({ value: '/work' }))
  on('process.run', ($, e) => {
    runs.push([...e.argv])
    return { value: answer }
  })
  on('fs.read', ($, e) => ({ value: e.path.endsWith('spec.md') ? SPEC : '# Register' }))
}

test('the command opens the pane and reads the register through the skill script, for the session folder', async ($, on) => {
  const runs: string[][] = []
  stubs(on, runs)
  const answer = await $.command.run({ command: 'backlog-dashboard', args: '' })
  expect(answer).toEqual({})
  expect(runs.length).toBe(1)
  expect(runs[0][0]).toBe('node')
  expect(runs[0][1]).toMatch(/scripts\/dashboard\.mjs$/)
  expect(runs[0].slice(2)).toEqual(['--json', '--root', '/work'])

  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ key: 'entry-BKLG-002' })).toBeDefined()
  expect(await ui.find({ key: 'next-BKLG-003' })).toBeDefined()
  expect(await ui.find({ key: 'now-BKLG-002' })).toBeDefined()
  expect(await ui.find({ key: 'tab-docs' })).toBeDefined()
  expect(await ui.find({ key: 'back' })).toBeUndefined()
})

test('an entry opens with its phases, its docs and its links; its doc opens with pressable links', async ($, on) => {
  stubs(on, [])
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'entry-BKLG-002' })
  expect(await ui.find({ key: 'back' })).toBeDefined()
  expect(await ui.find({ key: 'cite-BKLG-003' })).toBeDefined()
  expect(await ui.find({ key: 'phase-BKLG-002-P2' })).toBeDefined()

  await ui.press({ key: 'edoc-docs/implementations/features/import/spec.md' })
  const md = await ui.find({ key: 'doc-md' })
  expect(md).toBeDefined()
  expect(md.props.text).toContain('(file:///work/docs/implementations/BACKLOG.md)')
  expect(md.props.text).toContain('[BKLG-003](file:///work/docs/implementations/BACKLOG.md#BKLG-003)')
  expect(await ui.find({ key: 'link-docs/implementations/BACKLOG.md' })).toBeDefined()
  expect(await ui.find({ key: 'usedby-BKLG-002' })).toBeDefined()

  await ui.press({ key: 'back' })
  expect(await ui.find({ key: 'cite-BKLG-003' })).toBeDefined()
})

const DIAGRAM_DOC = 'Intro\n\n```mermaid\nflowchart TD\n  A --> B\n```\n\nOutro\n'
const DRAWING = '<svg width="300" height="200" viewBox="0 0 300 200"><text>A to B</text></svg>'

/** `stubs`, but a document with a diagram, and the diagram script answering with `segments`. */
function diagramStubs(on, runs: string[][], diagram: Record<string, unknown>) {
  mock.clock(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.cwd', () => ({ value: '/work' }))
  on('fs.read', ($, e) => ({ value: e.path.endsWith('spec.md') ? DIAGRAM_DOC : '# Register' }))
  on('process.run', ($, e) => {
    runs.push([...e.argv])
    const segments = [
      { kind: 'text', text: 'Intro\n\n' },
      { kind: 'diagram', source: 'flowchart TD\n  A --> B', id: 'x', ...diagram },
      { kind: 'text', text: '\n\nOutro\n' },
    ]
    return { value: { exitCode: 0, stdout: JSON.stringify(e.argv[1].endsWith('dashboard-mermaid.mjs') ? { segments } : SNAPSHOT), stderr: '' } }
  })
}

test('a document with a diagram is cut at it once the script has drawn it: text as markdown, the diagram as an Svg', async ($, on) => {
  const runs: string[][] = []
  diagramStubs(on, runs, { svg: DRAWING, reason: null })
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'entry-BKLG-002' })
  await ui.press({ key: 'edoc-docs/implementations/features/import/spec.md' })

  const asked = runs.find((r) => r[1].endsWith('dashboard-mermaid.mjs'))
  expect(asked?.slice(2)).toEqual(['--root', '/work', '--doc', 'docs/implementations/features/import/spec.md'])
  const drawings = await ui.findAll({ type: 'Svg' })
  expect(drawings.map((d) => d.props.source)).toContain(DRAWING)
  expect(await ui.find({ key: 'doc-md-0' })).toBeDefined()
  expect(await ui.find({ key: 'doc-md-2' })).toBeDefined()
  expect(await ui.find({ key: 'doc-md' })).toBeUndefined()
})

test('a diagram the script could not draw stays as its source, with the reason under it', async ($, on) => {
  diagramStubs(on, [], { svg: null, reason: 'no-renderer' })
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'entry-BKLG-002' })
  await ui.press({ key: 'edoc-docs/implementations/features/import/spec.md' })

  const source = await ui.find({ key: 'doc-diagram-1' })
  expect(source.props.text).toContain('```mermaid\nflowchart TD\n  A --> B\n```')
  expect(await ui.find({ type: 'Text', text: /scripts\/mermaid\.mjs|mermaid\.mjs/ })).toBeDefined()
})

test('when the diagram script fails the pane says so, with its first line, instead of showing the code in silence', async ($, on) => {
  mock.clock(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.cwd', () => ({ value: '/work' }))
  on('fs.read', ($, e) => ({ value: e.path.endsWith('spec.md') ? DIAGRAM_DOC : '# Register' }))
  on('process.run', ($, e) =>
    e.argv[1].endsWith('dashboard-mermaid.mjs')
      ? { value: { exitCode: 1, stdout: '', stderr: '\nchrome not found\n    at launch (render.js:1)\n' } }
      : { value: { exitCode: 0, stdout: JSON.stringify(SNAPSHOT), stderr: '' } })
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'entry-BKLG-002' })
  await ui.press({ key: 'edoc-docs/implementations/features/import/spec.md' })

  expect(await ui.find({ type: 'Text', text: /chrome not found/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /render\.js/ })).toBeUndefined()
  expect(await ui.find({ key: 'doc-md' })).toBeDefined()
})

test('a document with no diagram never calls the diagram script', async ($, on) => {
  const runs: string[][] = []
  stubs(on, runs)
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'entry-BKLG-002' })
  await ui.press({ key: 'edoc-docs/implementations/features/import/spec.md' })
  expect(runs.some((r) => r[1].endsWith('dashboard-mermaid.mjs'))).toBe(false)
})

test('the documents tab lists every document and filters them by path', async ($, on) => {
  stubs(on, [])
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'tab-docs' })
  expect(await ui.find({ key: 'doc-README.md' })).toBeDefined()
  await ui.input({ key: 'doc-filter', text: 'spec' })
  expect(await ui.find({ key: 'doc-README.md' })).toBeUndefined()
  expect(await ui.find({ key: 'doc-docs/implementations/features/import/spec.md' })).toBeDefined()
})

test('on the desktop the overview is drawn as vector cards and its rows stay pressable', async ($, on) => {
  stubs(on, [])
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const drawings = await ui.findAll({ type: 'Svg' })
  expect(drawings.length).toBeGreaterThan(1)
  const sources: string[] = drawings.map((d) => d.props.source)
  expect(sources.every((s) => s.startsWith('<svg') && !s.includes('NaN'))).toBe(true)
  expect(sources.some((s) => s.includes('shop'))).toBe(true)
  expect(sources.some((s) => s.includes('stroke-dasharray'))).toBe(true)
  // The entry worked on last (newest commit naming it) is a card with its phases, each pressable, and that commit.
  expect(await ui.find({ key: 'now-BKLG-002' })).toBeDefined()
  expect(await ui.find({ key: 'phase-BKLG-002-P3' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /BKLG-002 P2: dedupe/ })).toBeDefined()
  // Each phase's label sits in a column as wide as its block of the track, so the labels line up with the blocks.
  const cells = await Promise.all(['P1', 'P2', 'P3', 'P4'].map((p) => ui.find({ key: `phase-cell-BKLG-002-${p}` })))
  expect(cells.every(Boolean)).toBe(true)
  expect(cells.every((c) => c.props.flexGrow === 1 && c.props.width === cells[0].props.width && c.props.justifyContent === 'center')).toBe(true)
  expect(await ui.find({ key: 'entry-BKLG-002' })).toBeDefined()
  expect(await ui.find({ key: 'next-BKLG-003' })).toBeDefined()
  await ui.press({ key: 'entry-BKLG-002' })
  expect(await ui.find({ key: 'back' })).toBeDefined()
})

test('a phase pressed shows its whole note under the phases, with pressable links; pressed again it closes', async ($, on) => {
  stubs(on, [])
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ key: 'phase-md-BKLG-002-P4' })).toBeUndefined()

  await ui.press({ key: 'phase-BKLG-002-P4' })
  const detail = await ui.find({ key: 'phase-md-BKLG-002-P4' })
  expect(detail).toBeDefined()
  expect(detail.props.text).toContain('the import takes 2 s')
  expect(detail.props.text).toContain('[BKLG-003](file:///work/docs/implementations/BACKLOG.md#BKLG-003)')
  expect(await ui.find({ type: 'Text', text: /P4 · / })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'background job' })).toBeDefined()

  await ui.press({ key: 'phase-BKLG-002-P4' })
  expect(await ui.find({ key: 'phase-md-BKLG-002-P4' })).toBeUndefined()
})

function overviewStubs(on, board: Partial<typeof SNAPSHOT.board>) {
  stubs(on, [], { exitCode: 0, stdout: JSON.stringify({ ...SNAPSHOT, board: { ...SNAPSHOT.board, ...board } }), stderr: '' })
}

function sizeStubs(on, entrySize: string, phaseSize: string) {
  const [entry, next] = SNAPSHOT.board.entries
  const phases = entry.phases.map((p) => p.name === 'P2' ? { ...p, size: phaseSize } : p)
  const sizedEntry = { ...entry, size: entrySize, phases }
  overviewStubs(on, { entries: [sizedEntry, next] })
}

test('the entry size is visible and included in the accessible text on its progress row', async ($, on) => {
  sizeStubs(on, 'M', 'L')
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'tab-progress' })
  expect(await ui.find({ type: 'Text', text: /Size: M/ })).toBeDefined()
  const row = (await ui.findAll({ type: 'Svg' })).find((d) => d.props.alt.startsWith('BKLG-002:'))
  expect(row?.props.alt).toContain('Size: M')
})

test('a sized phase has a short desktop button label and a size in the track alt text', async ($, on) => {
  sizeStubs(on, 'M', 'L')
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ key: 'phase-BKLG-002-P2' })).props.label).toBe('◐ P2 (L)')
  const track = (await ui.findAll({ type: 'Svg' })).find((d) => d.props.alt.startsWith('BKLG-002: 1/3 phases'))
  expect(track?.props.alt).toContain('P2 · Size: L')
})

test('the Italian entry view labels entry and phase sizes Taglia', { options: { language: 'it' } }, async ($, on) => {
  sizeStubs(on, 'M', 'L')
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'entry-BKLG-002' })
  expect(await ui.find({ type: 'Text', text: 'Taglia: M' })).toBeDefined()
  expect((await ui.find({ key: 'phase-BKLG-002-P2' })).props.label).toContain('Taglia: L')
  await ui.press({ key: 'phase-BKLG-002-P2' })
  expect(await ui.find({ type: 'Text', text: 'Taglia: L' })).toBeDefined()
})

test('entries and phases with no size have no size label', async ($, on) => {
  stubs(on, [])
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount(PANE)
  expect((await ui.find({ key: 'phase-BKLG-002-P2' })).props.label).toBe('◐ P2')
  await ui.press({ key: 'entry-BKLG-002' })
  expect((await ui.find({ key: 'phase-BKLG-002-P2' })).props.label).toBe('◐ P2 dedupe')
  expect(await ui.find({ type: 'Text', text: /Size:/ })).toBeUndefined()
})

for (const surface of ['desktop', 'terminal'] as const) {
  test(`on ${surface}, a commit naming an entry wins over the first in progress`, async ($, on) => {
    overviewStubs(on, {
      activity: [
        { sha: 'c3', date: '2026-10-09T10:00:00Z', subject: 'BKLG-003: reproduce retry', ids: ['BKLG-003'], mentions: [] },
        ...SNAPSHOT.board.activity,
      ],
    })
    await $.command.run({ command: 'backlog-dashboard', args: '' })
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ key: 'entry-BKLG-002' })).toBeDefined()
    expect(await ui.find({ key: 'now-BKLG-002' })).toBeUndefined()
    expect(await ui.find({ key: 'now-BKLG-003' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /· BKLG-003: reproduce retry$/ })).toBeDefined()
  })

  test(`on ${surface}, Working on now uses the first entry in In progress when no subject names an entry`, async ($, on) => {
    const [importEntry, retryEntry] = SNAPSHOT.board.entries
    overviewStubs(on, {
      activity: [{ sha: 'c4', date: '2026-10-09T10:00:00Z', subject: 'Update docs', ids: [], mentions: ['BKLG-003'] }],
      entries: [{ ...retryEntry, status: 'in-progress', statusText: 'in-progress' }, { ...importEntry, last: null }],
      inProgress: ['BKLG-002', 'BKLG-003'],
      next: [],
      totals: { ...SNAPSHOT.board.totals, inProgress: 2, notStarted: 0 },
    })
    await $.command.run({ command: 'backlog-dashboard', args: '' })
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ key: 'now-BKLG-002' })).toBeDefined()
    expect(await ui.find({ key: 'now-BKLG-003' })).toBeUndefined()
    const card = (await ui.findAll({ type: 'Box' })).find((box) =>
      box.children.some((child) => child?.props?.key === 'now-BKLG-002'))
    expect(card.text).toContain('no commit names it yet')
    expect(card.text).not.toContain('Update docs')
    expect((await ui.find({ key: 'phase-BKLG-002-P2' })).props.label).toBe('◐ P2')
    await ui.press({ key: 'phase-BKLG-002-P4' })
    expect((await ui.find({ key: 'phase-md-BKLG-002-P4' })).props.text).toContain('the import takes 2 s')
    await ui.press({ key: 'now-BKLG-002' })
    expect(await ui.find({ key: 'back' })).toBeDefined()
    expect(await ui.find({ key: 'edoc-docs/implementations/features/import/spec.md' })).toBeDefined()
  })

  test(`on ${surface}, the fallback card shows the entry's own last commit`, async ($, on) => {
    overviewStubs(on, { activity: [] })
    await $.command.run({ command: 'backlog-dashboard', args: '' })
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ key: 'now-BKLG-002' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /· BKLG-002 P2: dedupe$/ })).toBeDefined()
  })

  test(`on ${surface}, there is no Working on now card without a matching commit or in-progress entry`, async ($, on) => {
    const [importEntry, retryEntry] = SNAPSHOT.board.entries
    overviewStubs(on, {
      activity: [],
      entries: [{ ...importEntry, status: 'open', statusText: 'open', last: null }, retryEntry],
      inProgress: [],
      totals: { ...SNAPSHOT.board.totals, inProgress: 0, notStarted: 2 },
    })
    await $.command.run({ command: 'backlog-dashboard', args: '' })
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ key: 'next-BKLG-003' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: 'Working on now' })).toBeUndefined()
    expect(await ui.find({ key: 'now-BKLG-002' })).toBeUndefined()
    expect(await ui.find({ key: 'now-BKLG-003' })).toBeUndefined()
  })
}

test('on the entry page every phase is pressable and opens its detail in place', async ($, on) => {
  stubs(on, [])
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'entry-BKLG-002' })
  await ui.press({ key: 'phase-BKLG-002-P2' })
  expect(await ui.find({ key: 'phase-md-BKLG-002-P2' })).toBeUndefined() // P2 has no note: its label is the detail
  expect(await ui.find({ type: 'Text', text: /P2 · / })).toBeDefined()
  await ui.press({ key: 'phase-BKLG-002-P4' })
  expect(await ui.find({ key: 'phase-md-BKLG-002-P4' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /P2 · / })).toBeUndefined()
})

/** The snapshot of a register whose entries declare no phase table: nothing to count, so no share to show. */
const NO_PHASES = {
  ...SNAPSHOT,
  board: {
    ...SNAPSHOT.board,
    totals: { ...SNAPSHOT.board.totals, phases: { done: 0, verify: 0, active: 0, planned: 0, dropped: 0 } },
    entries: SNAPSHOT.board.entries.map((e) => ({ ...e, phases: [], phaseCounts: { done: 0, verify: 0, active: 0, planned: 0, dropped: 0 } })),
  },
}
/** A zero percent standing alone (not the end of 100%). */
const ZERO_PERCENT = /(^|[^\d])0%/

test('with no phase table the phases share is a dash with its reason, never 0%, in the drawing and its alt', async ($, on) => {
  stubs(on, [], { exitCode: 0, stdout: JSON.stringify(NO_PHASES), stderr: '' })
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const desktop = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const drawings = await desktop.findAll({ type: 'Svg' })
  const ring = drawings.find((d) => d.props.source.includes('stroke-dasharray'))
  expect(ring).toBeDefined()
  expect(ring.props.source).toContain('>—</text>')
  expect(ring.props.source).toContain('>33%</text>') // control: the entries closed still have a share (1 of 3)
  expect(ring.props.source.match(/stroke-dasharray/g).length).toBe(1) // the empty ring draws no arc, not even a dot
  expect(drawings.some((d) => ZERO_PERCENT.test(d.props.source) || ZERO_PERCENT.test(d.props.alt))).toBe(false)
  expect(ring.props.alt).toContain('—')
  expect(ring.props.alt).not.toContain('(0 ') // the caption says why there is no share, not "0 of 0"
  expect(drawings.some((d) => /0\/0/.test(d.props.source) || /0\/0/.test(d.props.alt))).toBe(false)
})

test('control: with phases the share is a percent, not a dash', async ($, on) => {
  stubs(on, [])
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const desktop = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const ring = (await desktop.findAll({ type: 'Svg' })).find((d) => d.props.source.includes('stroke-dasharray'))
  expect(ring.props.source).toContain('>33%</text>') // phases: 1 done of 3 not dropped
  expect(ring.props.source).not.toContain('>—</text>')
})

test('a dropped phase is drawn apart from one not started: its own fill and its own mark', async ($, on) => {
  stubs(on, [])
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const sources: string[] = (await ui.findAll({ type: 'Svg' })).map((d) => d.props.source)
  const track = sources.find((s) => s.includes('dropped-hatch') && s.includes('url(#dropped-hatch)'))
  expect(track).toBeDefined()
  expect(track).toContain('>1/3 phases</text>')
  expect(track).not.toContain('to verify')
  const fills = [...track.matchAll(/<rect x="[^"]+" y="26"[^>]*fill="([^"]+)"/g)].map((m) => m[1])
  expect(fills.length).toBe(4)
  expect(new Set(fills).size).toBe(4) // done, active, planned and dropped: four different fills
  const p3 = await ui.find({ key: 'phase-BKLG-002-P3' })
  const p4 = await ui.find({ key: 'phase-BKLG-002-P4' })
  expect(p3.props.label.slice(0, 1)).not.toBe(p4.props.label.slice(0, 1))
})

const VERIFY_PHASES = [
  SNAPSHOT.board.entries[0].phases[0],
  { name: 'P5', label: 'preview', state: 'verify', note: '' },
  ...SNAPSHOT.board.entries[0].phases.slice(1),
  { name: 'P6', label: 'export', state: 'verify', note: '' },
]

const VERIFY_COUNTS = { done: 1, verify: 2, active: 1, planned: 1, dropped: 1 }

function verifyStubs(on, phases = VERIFY_PHASES, phaseCounts = VERIFY_COUNTS) {
  const [first, second] = SNAPSHOT.board.entries
  const board = {
    ...SNAPSHOT.board,
    totals: { ...SNAPSHOT.board.totals, phases: phaseCounts },
    entries: [{ ...first, phases, phaseCounts }, second],
  }
  stubs(on, [], { exitCode: 0, stdout: JSON.stringify({ ...SNAPSHOT, board }), stderr: '' })
}

test('phases to verify have their own fill and list mark, and appear in the track key in drawing order', async ($, on) => {
  verifyStubs(on)
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const drawings = await ui.findAll({ type: 'Svg' })
  const track = drawings.find((d) => d.props.alt === 'BKLG-002: 1/5 phases · 2 to verify')
  expect(track).toBeDefined()
  const fills = [...track.props.source.matchAll(/<rect x="[^"]+"[^>]*height="10" rx="5" fill="([^"]+)"/g)].map((m) => m[1])
  expect(fills.length).toBe(6)
  expect(new Set(fills).size).toBe(5)
  expect(fills[1]).toBe(fills[5])
  expect(track.props.source).toMatch(/>done<.*>to verify<.*>in progress<.*>not started<.*>dropped</)

  const marks: string[] = []
  for (const phase of ['P1', 'P2', 'P3', 'P4', 'P5']) {
    const button = await ui.find({ key: `phase-BKLG-002-${phase}` })
    marks.push(button.props.label.split(' ')[0])
  }
  expect(new Set(marks).size).toBe(5)
})

test('the phase track counts phases to verify in the total and names how many in English', async ($, on) => {
  verifyStubs(on)
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const drawings = await ui.findAll({ type: 'Svg' })
  expect(drawings.some((d) => d.props.alt === 'BKLG-002: 1/5 phases · 2 to verify')).toBe(true)
  expect(drawings.some((d) => d.props.source.includes('>1/5 phases · 2 to verify</text>'))).toBe(true)
})

test('the phase track names how many phases to verify in Italian', { options: { language: 'it' } }, async ($, on) => {
  verifyStubs(on)
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const drawings = await ui.findAll({ type: 'Svg' })
  expect(drawings.some((d) => d.props.alt === 'BKLG-002: 1/5 fasi · 2 da verificare')).toBe(true)
})

test('a narrow pane row shows the full phase count when there are phases to verify', async ($, on) => {
  verifyStubs(on)
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop', props: { ...PANE.props, bodyColumns: 30 } })
  await ui.press({ key: 'tab-progress' })
  const row = (await ui.findAll({ type: 'Svg' })).find((d) => d.props.alt.startsWith('BKLG-002:'))
  expect(row).toBeDefined()
  expect(row.props.source).toContain('1/5 phases · 2 to verify')
})

test('the pane shows the first phase to verify as current when none is active', async ($, on) => {
  const phases = VERIFY_PHASES.map((p) => p.name === 'P2' ? { ...p, state: 'planned' } : p)
  verifyStubs(on, phases, { done: 1, verify: 2, active: 0, planned: 2, dropped: 1 })
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: 'P5 · preview' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'P6 · export' })).toBeUndefined()
})

test('the pane keeps the active phase current when an earlier phase is to verify', async ($, on) => {
  verifyStubs(on)
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: 'P2 · dedupe' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'P5 · preview' })).toBeUndefined()
})

test('a script that fails shows its message, not an empty pane', async ($, on) => {
  stubs(on, [], { exitCode: 1, stdout: '', stderr: 'dashboard: EACCES: permission denied, open BACKLOG.md' })
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: /permission denied/ })).toBeDefined()
  expect(await ui.find({ key: 'entry-BKLG-002' })).toBeUndefined()
})

test('a project with no register shows where one would start, not an error', async ($, on) => {
  const missing = JSON.stringify({ root: '/work', missing: 'docs/implementations/BACKLOG.md' })
  stubs(on, [], { exitCode: 0, stdout: missing, stderr: '' })
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ key: 'no-register' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /docs\/implementations\/BACKLOG\.md/ })).toBeDefined()
  const colors = (await ui.findAll({ type: 'Text' })).map((t) => t.props.color)
  expect(colors.length).toBeGreaterThan(0)
  expect(colors).not.toContain('error')
})

/** `stubs`, plus the option writes the pane makes, in order. */
function languageStubs(on) {
  const saved: { key: string; value: unknown }[] = []
  stubs(on, [])
  on('config.set', ($, e) => {
    saved.push({ key: e.key, value: e.value })
    return { value: e.value }
  })
  return saved
}

test('with the language option on it, the pane speaks Italian and offers English', { options: { language: 'it' } }, async ($, on) => {
  languageStubs(on)
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount(PANE)
  expect((await ui.find({ key: 'tab-overview' })).props.label).toBe('Panoramica')
  expect((await ui.find({ key: 'language' })).props.label).toBe('English')
})

test('the language key switches the pane at once and keeps the pick in the option', async ($, on) => {
  const saved = languageStubs(on)
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'language' })
  expect((await ui.find({ key: 'tab-overview' })).props.label).toBe('Panoramica')
  expect(await ui.find({ key: 'entry-BKLG-002' })).toBeDefined()
  await ui.press({ key: 'language' })
  expect((await ui.find({ key: 'tab-overview' })).props.label).toBe('Overview')
  expect(saved).toEqual([{ key: 'backlog.language', value: 'it' }, { key: 'backlog.language', value: 'en' }])
})

test('with no option the pane speaks English, whatever the locale, and offers Italian', async ($, on) => {
  languageStubs(on)
  await $.command.run({ command: 'backlog-dashboard', args: '' })
  const ui = await $.ui.mount(PANE)
  expect((await ui.find({ key: 'tab-overview' })).props.label).toBe('Overview')
  expect((await ui.find({ key: 'language' })).props.label).toBe('Italiano')
})

test('a pane drawn before anything was read (the plugin reloaded under it) reads the register by itself', async ($, on) => {
  const runs: string[][] = []
  stubs(on, runs)
  const ui = await $.ui.mount(PANE)
  await ui.find({ key: 'tab-overview' })
  await ui.unmount()
  const again = await $.ui.mount(PANE)
  expect(await again.find({ key: 'entry-BKLG-002' })).toBeDefined()
  expect(runs.length).toBe(1)
})
