import { expect, test } from 'claude-code/testing'

import { entryIn, entryPhases, nextEntriesIn, openEntriesIn, overviewEntriesIn, overviewPhases, registerFile } from './backlog'
import { REGISTER_CASES } from './register-cases.fixture'

for (const { name, config, register, id, entry, docPaths, docTexts, phases, open, sizes } of REGISTER_CASES) {
  test(`shared case: ${name}`, () => {
    const file = registerFile(config === null ? undefined : JSON.stringify(config))
    if (!file) throw new Error('Expected a register')
    const found = entryIn(register, id, file)
    expect(found && { title: found.title, ...(found.spent === undefined ? {} : { spent: found.spent }) }).toEqual(entry ?? undefined)
    if (docPaths) expect(found?.docs).toEqual(docPaths)
    // The other cells of a row are this reader's alone, tested below.
    if (phases) expect(found && entryPhases(found, new Map(docTexts?.map(({ path, text }) => [path, text]))).map(({ name, label, state }) => ({ name, label, state }))).toEqual(phases)
    if (sizes) expect(found && { entry: found.size ?? null, phases: entryPhases(found).map(p => p.size ?? null) }).toEqual(sizes)
    if (open) expect(openEntriesIn(register, file)).toEqual(open)
  })
}

test('with no config the register is where the backlog skill puts it', () => {
  expect(registerFile(undefined)).toMatchObject({ path: 'docs/implementations/BACKLOG.md', docsDir: 'docs/implementations', spentName: 'Spent', openWord: 'Open' })
})

test('the config moves the register, its slashes in either direction', () => {
  expect(registerFile('{"docsDir":"docs\\\\work/"}')).toMatchObject({ path: 'docs/work/BACKLOG.md', docsDir: 'docs/work', spentName: 'Spent' })
  expect(registerFile('{"docsDir":"docs/../work"}')?.path).toBe('docs/../work/BACKLOG.md')
})

for (const docsDir of ['../other', 'docs/../../other', '/etc', '\\\\server\\share', 'C:/other', 'c:other']) {
  test(`a docsDir that leaves the project is refused: ${docsDir}`, () => {
    expect(registerFile(JSON.stringify({ docsDir }))).toBeUndefined()
  })
}

for (const [name, text] of [['no JSON', '{'], ['no object', '[]'], ['a docsDir that is no text', '{"docsDir":7}'], ['an empty docsDir', '{"docsDir":" "}'],
  ['field names that are no object', '{"fieldNames":"Effort"}'], ['a field name that is no text', '{"fieldNames":{"Spent":7}}'],
  ['a renamed Doc field that is no text', '{"fieldNames":{"Doc":null}}'], ['words that are no object', '{"words":[]}'],
  ['an open section name that is no text', '{"words":{"open":true}}'], ['an empty open section name', '{"words":{"open":" "}}'],
  ['GitHub settings that are no object', '{"github":null}'], ['status words that are no map', '{"github":{"statusWords":[]}}'],
  ['priority words that are no map', '{"github":{"priorityWords":true}}'],
  ['an unknown canonical status', '{"github":{"statusWords":{"ready":"available"}}}'],
  ['a canonical priority that is no text', '{"github":{"priorityWords":{"urgent":7}}}']]) {
  test(`a config that cannot be trusted gives no register: ${name}`, () => {
    expect(registerFile(text)).toBeUndefined()
  })
}

const defaultFile = () => {
  const file = registerFile(undefined)
  if (!file) throw new Error('Expected the default register')
  return file
}

test('only normalized paths inside the docs folder belong to the entry', () => {
  const register = '### BKLG-001 — Reports\n- **Doc**: [spec](features/../spec.md#plan) [same](spec.md)'
    + ' [other](../architecture/other.md) [sibling](../implementations-old/spec.md) [old](./archive/old.md)'
    + ' [old Windows path](archive\\old.md) [Windows escape](..\\other.md) [local](file+v1:spec.md)'
    + ' [drive](C:/outside.md) [root](/outside.md) [section](#phases)\n- **Summary**: [example](example.md)'
  expect(entryIn(register, 'BKLG-001', defaultFile())?.docs).toEqual(['docs/implementations/spec.md'])
})

test('next is capped at three and ordered by priority, progress and register order', () => {
  const register = `## Open
### BKLG-009 — Current
- **Priority**: high
### BKLG-006 — First high
- **Priority**: high
- **Status**: unknown
### BKLG-002 — Second high
- **Priority**: high
### BKLG-003 — Blocked high
- **Priority**: high
- **Status**: blocked — waiting for input
### BKLG-004 — Active medium
- **Priority**: medium
- **Status**: in-progress
### BKLG-005 — Active high
- **Priority**: high
- **Status**: in-progress
## Done
### BKLG-007 — Outside
- **Priority**: high
- **Status**: in-progress`

  expect(nextEntriesIn(register, 'BKLG-009', defaultFile())).toEqual([
    { id: 'BKLG-005', title: 'Active high', priority: 'high' },
    { id: 'BKLG-006', title: 'First high', priority: 'high' },
    { id: 'BKLG-002', title: 'Second high', priority: 'high' },
  ])
})

test('next keeps unknown priorities last and leaves their priority absent', () => {
  const register = `## Open
### BKLG-001 — Active unknown
- **Status**: in-progress
- **Priority**: someday
### BKLG-002 — Low
- **Priority**: low
### BKLG-003 — Medium
- **Priority**: medium`

  expect(nextEntriesIn(register, 'BKLG-000', defaultFile())).toEqual([
    { id: 'BKLG-003', title: 'Medium', priority: 'medium' },
    { id: 'BKLG-002', title: 'Low', priority: 'low' },
    { id: 'BKLG-001', title: 'Active unknown' },
  ])
})

test('next is empty without an open section even when a card can be found', () => {
  const register = '## Pending\n### BKLG-001 — Tidy reports\n- **Priority**: high'
  const file = defaultFile()
  expect(entryIn(register, 'BKLG-001', file)?.title).toBe('Tidy reports')
  expect(nextEntriesIn(register, 'BKLG-000', file)).toEqual([])
})

test('a 47-row table is returned whole and in order', () => {
  const numbers = Array.from({ length: 47 }, (_, i) => i + 1)
  const rows = numbers.map(n => `| **P${n}** Step ${n} | 📋 |`)
  const register = ['### BKLG-001 — Import', '| Phase | State |', '|---|---|', ...rows].join('\n')
  const entry = entryIn(register, 'BKLG-001', defaultFile())
  if (!entry) throw new Error('Expected the entry')
  expect(entryPhases(entry)).toEqual(numbers.map(n => ({ name: `P${n}`, label: `Step ${n}`, state: 'planned' })))
})

/** The one phase of a table with this row. */
const phaseIn = (row: string) => {
  const entry = entryIn(['### BKLG-001 — Import', '| Phase | What | State |', '|---|---|---|', row].join('\n'), 'BKLG-001', defaultFile())
  if (!entry) throw new Error('Expected the entry')
  return entryPhases(entry)[0]
}
for (const [name, row, phase] of [
  ['the other cells say what it delivers', '| **P1** Orders | Each order has a row | a week | 📋 |', { name: 'P1', label: 'Orders', state: 'planned', about: 'Each order has a row · a week' }],
  ['with a size alone beside the name the cells before the state are the label', '| **P1** (M) | Orders | 📋 |', { name: 'P1', label: 'Orders', state: 'planned', size: 'M' }],
  ['cells after the state count too', '| **P1** Orders | 📋 | Each order has a row |', { name: 'P1', label: 'Orders', state: 'planned', about: 'Each order has a row' }],
  ['with no label beside the name the cells before the state are the label alone', '| **P1** | Orders | in | ⏳ | Each order has a row |', { name: 'P1', label: 'Orders · in', state: 'active', about: 'Each order has a row' }],
  ['the text after the mark is its note, without the dash', '| **P1** Orders | ✅ — 2026-12-01, seen in use |', { name: 'P1', label: 'Orders', state: 'done', note: '2026-12-01, seen in use' }],
  ['a note needs no dash', '| **P1** Orders | 🔎 to see at the end of the month |', { name: 'P1', label: 'Orders', state: 'verify', note: 'to see at the end of the month' }],
  ['cells that are empty or a dash alone say nothing', '| **P1** Orders | — |  | 📋 — |', { name: 'P1', label: 'Orders', state: 'planned' }],
  ['Markdown is taken off both', '| **P1** Orders | **Each** `order_id` of [the plan](a/b.md) and [[BKLG-012]] | ✅ — *seen* in [use](c.md) |',
    { name: 'P1', label: 'Orders', state: 'done', about: 'Each order_id of the plan and BKLG-012', note: 'seen in use' }],
  ['a pipe written with a backslash is part of its cell', '| **P1** Orders | One \\| two | ✅ — a \\| b |', { name: 'P1', label: 'Orders', state: 'done', about: 'One | two', note: 'a | b' }],
  ['stars that are no Markdown stay, and so does what is in a code span', '| **P1** Orders | Files src/*.ts and 2 * 3 * 4, `**kept**` | 📋 |',
    { name: 'P1', label: 'Orders', state: 'planned', about: 'Files src/*.ts and 2 * 3 * 4, **kept**' }],
] as const) test(`the words of a phase: ${name}`, () => {
  expect(phaseIn(row)).toEqual(phase)
})

test('the overview ranks each list, counts the extra active entries and reads phases for those shown', () => {
  const card = (n: number, status: string, priority = '') =>
    `### BKLG-00${n} — Entry ${n}\n- **Status**: ${status}\n- **Priority**: ${priority}\n`
  const register = '## Open\n'
    + card(1, 'in-progress') + card(2, 'in-progress', 'low')
    + card(3, 'in-progress', 'medium') + card(4, 'in-progress', 'medium')
    + card(5, 'in-progress', 'high') + '- **Doc**: [Plan](plan.md)\n\n| **P1** Draft | ✅ |\n'
    + card(6, 'blocked', 'high') + card(7, 'unknown', 'high')
    + card(8, 'open', 'low') + card(9, 'open', 'medium')
    + '### BKLG-010 — Later low\n- **Priority**: low\n## Done\n### BKLG-011 — Outside\n- **Priority**: high\n'
  const overview = overviewPhases(overviewEntriesIn(register, defaultFile()), new Map([['docs/implementations/plan.md', '| **P2** Check | 🔎 |']]))
  expect(overview).toEqual({
    active: [
      { id: 'BKLG-005', title: 'Entry 5', priority: 'high', phases: [{ name: 'P1', label: 'Draft', state: 'done' }, { name: 'P2', label: 'Check', state: 'verify' }] },
      { id: 'BKLG-003', title: 'Entry 3', priority: 'medium', phases: [] },
      { id: 'BKLG-004', title: 'Entry 4', priority: 'medium', phases: [] },
    ],
    moreActive: 2,
    next: [
      { id: 'BKLG-007', title: 'Entry 7', priority: 'high' },
      { id: 'BKLG-009', title: 'Entry 9', priority: 'medium' },
      { id: 'BKLG-008', title: 'Entry 8', priority: 'low' },
    ],
  })
})
