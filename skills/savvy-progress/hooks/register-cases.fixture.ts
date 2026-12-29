// The entries of a register as two readers must see them: this panel's and the backlog skill's. Plain data, with no
// import and no type syntax, so that Node loads the same file too. `spent` is the field's text as written; `sizes` are
// the entry's and those of its phases in order, null for none.
export const REGISTER_CASES = [
  {
    name: 'an entry under the open section, with its fields',
    config: null,
    register: '# Backlog\n\n## Open\n\n### BKLG-012 — Faster search\n\n- **Status**: in-progress\n- **Spent**: 5 h 40 min · $148\n- **Summary**: the index is rebuilt.\n',
    id: 'BKLG-012',
    entry: { title: 'Faster search', spent: '5 h 40 min · $148' },
  },
  {
    name: 'a level 2 heading, with a subheading inside the entry',
    config: null,
    register: '## Open\n\n## BKLG-012 - Faster search\n\n### Phases\n\n- **Spent**: 45 min · $3.20\n\n## BKLG-013 — Export\n\n- **Spent**: 2 h · $9.00\n',
    id: 'BKLG-012',
    entry: { title: 'Faster search', spent: '45 min · $3.20' },
  },
  {
    name: 'the open section under a name of its own that is not declared',
    config: null,
    register: '## Aperti\n\n### BKLG-012 — Ricerca veloce\n\n- **Spent**: 2 h · $12.4\n',
    id: 'BKLG-012',
    entry: { title: 'Ricerca veloce', spent: '2 h · $12.4' },
  },
  {
    name: 'an entry with no Spent does not take the next one\'s',
    config: null,
    register: '### BKLG-012 — Faster search\n\n- **Status**: open\n\n### BKLG-013 — Export\n\n- **Spent**: 2 h · $9.00\n',
    id: 'BKLG-012',
    entry: { title: 'Faster search' },
  },
  {
    name: 'an entry ends at a heading of its own level',
    config: null,
    register: '### BKLG-012 — Faster search\n\n- **Status**: open\n\n### Notes\n\n- **Spent**: 2 h · $9.00\n',
    id: 'BKLG-012',
    entry: { title: 'Faster search' },
  },
  {
    name: 'an entry ends at a history line',
    config: null,
    register: '### BKLG-012 — Faster search\n\n- **Status**: open\n- **BKLG-007** Import — done\n- **Spent**: 2 h · $9.00\n',
    id: 'BKLG-012',
    entry: { title: 'Faster search' },
  },
  {
    name: 'the field under the project\'s name for it, in any case',
    config: { fieldNames: { Spent: 'Speso' } },
    register: '### BKLG-012 — Ricerca veloce\n\n- **speso**: 1 h 5 min · $20\n',
    id: 'BKLG-012',
    entry: { title: 'Ricerca veloce', spent: '1 h 5 min · $20' },
  },
  {
    name: 'a value that wraps onto an indented line',
    config: null,
    register: '### BKLG-012 — Faster search\n\n- **Spent**: 5 h 40 min\n  · $148\n- **Doc**: —\n',
    id: 'BKLG-012',
    entry: { title: 'Faster search', spent: '5 h 40 min · $148' },
  },
  {
    name: 'a field with nothing in it yet',
    config: null,
    register: '### BKLG-012 — Faster search\n\n- **Spent**: —\n- **Doc**: —\n',
    id: 'BKLG-012',
    entry: { title: 'Faster search', spent: '—' },
  },
  {
    name: 'an indented item belongs to the value above it',
    config: null,
    register: '### BKLG-012 — Faster search\n\n- **Summary**: the parts:\n  - **Spent**: 2 h · $9.00\n',
    id: 'BKLG-012',
    entry: { title: 'Faster search' },
  },
  {
    name: 'a register with Windows line ends',
    config: null,
    register: '### BKLG-012 — Faster search\r\n\r\n- **Spent**: < 1 min · $0.40\r\n- **Doc**: —\r\n',
    id: 'BKLG-012',
    entry: { title: 'Faster search', spent: '< 1 min · $0.40' },
  },
  {
    name: 'a heading with no title',
    config: null,
    register: '### BKLG-012\n\n- **Spent**: 2 h · $9.00\n',
    id: 'BKLG-012',
    entry: { title: '', spent: '2 h · $9.00' },
  },
  {
    name: 'an entry that is only cited, or whose number only begins the same',
    config: null,
    register: '### BKLG-0123 — Export, after [[BKLG-012]]\n\n- **Spent**: 2 h · $9.00\n',
    id: 'BKLG-012',
    entry: null,
  },
  {
    name: 'the card wins over linked docs and archived docs supply no phases',
    config: null,
    register: '## Open\n\n### BKLG-014 — Clean export\n\n'
      + '- **Doc**: [design](features/export.md) [again](./features/export.md#phases) [old](archive/export.md) [web](https://example.test/export)\n'
      + '  [checks](features/checks.md)\n\n'
      + '| Phase | Work | Where | State |\n|---|---|---|---|\n'
      + '| **P1** | the contract | workspace | ✅ |\n| **P2** Verify empty inputs | 🔎 — ready |\n'
      + '| **Rows** per file | 1200 |\n',
    id: 'BKLG-014',
    entry: { title: 'Clean export' },
    docPaths: ['docs/implementations/features/export.md', 'docs/implementations/features/checks.md'],
    docTexts: [
      { path: 'docs/implementations/features/checks.md', text: '| **P5** Try limits | 📋 |\n| **P6** Old format | ⛔ |\n' },
      { path: 'docs/implementations/features/export.md', text: '| **P1** Earlier contract | 📋 |\n| **P3** Write output | ⏳ |\n| **P4** Add options | 🔨 |\n' },
      { path: 'docs/implementations/archive/export.md', text: '| **P0** Old output | ✅ |\n' },
    ],
    phases: [
      { name: 'P1', label: 'the contract · workspace', state: 'done' },
      { name: 'P2', label: 'Verify empty inputs', state: 'verify' },
      { name: 'P3', label: 'Write output', state: 'active' },
      { name: 'P4', label: 'Add options', state: 'active' },
      { name: 'P5', label: 'Try limits', state: 'planned' },
      { name: 'P6', label: 'Old format', state: 'dropped' },
    ],
  },
  {
    name: 'the open section, fields and values use the project vocabulary',
    config: {
      docsDir: 'notes/work',
      fieldNames: { Doc: 'Design', Status: 'Stage', Priority: 'Rank' },
      words: { open: 'Ready (work)' },
      github: { statusWords: { under: 'open', ' Under way ': 'in-progress', waiting: 'blocked' }, priorityWords: { urgent: 'high', normal: 'medium' } },
    },
    register: '## Open\r\n### BKLG-019 — Outside\r\n## ready (work)  \r\n'
      + '## BKLG-015 — Clean import\r\n- **stage**: ⏳ Under way — parsing\r\n- **rank**: Urgent today\r\n'
      + '- **design**: [design](features/import.md#plan)\r\n\r\n'
      + '### Notes\r\n| **P1** Read headers | ✅ |\r\n'
      + '### BKLG-016 — Cache results\r\n- **Stage**: Waiting for input\r\n- **Rank**: Normal\r\n'
      + '### BKLG-017 — Trim output\r\n- **Status**: open\r\n- **Priority**: low\r\n'
      + '### BKLG-018 — Keep a log\r\n- **Stage**: Understudy\r\n- **Rank**: urgentish\r\n'
      + '## Done\r\n### BKLG-020 — Also outside\r\n',
    id: 'BKLG-015',
    entry: { title: 'Clean import' },
    docPaths: ['notes/work/features/import.md'],
    docTexts: [{ path: 'notes/work/features/import.md', text: '| **P2** Check fields | 🔎 |\r\n' }],
    phases: [
      { name: 'P1', label: 'Read headers', state: 'done' },
      { name: 'P2', label: 'Check fields', state: 'verify' },
    ],
    open: [
      { id: 'BKLG-015', title: 'Clean import', status: 'in-progress', priority: 'high' },
      { id: 'BKLG-016', title: 'Cache results', status: 'blocked', priority: 'medium' },
      { id: 'BKLG-017', title: 'Trim output', status: 'open', priority: 'low' },
      { id: 'BKLG-018', title: 'Keep a log', status: null, priority: null },
    ],
  },
  {
    name: 'marked rows inside fenced examples are phases on the open board',
    config: null,
    register: '## Open\n### BKLG-021 — Move files\n- **Doc**: [design](move.md)\n\n'
      + '```md\n| **P0** Card example | 📋 |\n```\n| **P1** Move inputs | ✅ |\n',
    id: 'BKLG-021',
    entry: { title: 'Move files' },
    docTexts: [{ path: 'docs/implementations/move.md', text: '~~~md\n| **P2** Doc example | ⛔ |\n~~~\n' }],
    phases: [
      { name: 'P0', label: 'Card example', state: 'planned' },
      { name: 'P1', label: 'Move inputs', state: 'done' },
      { name: 'P2', label: 'Doc example', state: 'dropped' },
    ],
  },
  {
    name: 'an open entry with no table has no phases',
    config: null,
    register: '## Open\n### BKLG-022 — Label samples\n- **Status**: ongoing\n',
    id: 'BKLG-022',
    entry: { title: 'Label samples' },
    phases: [],
    open: [{ id: 'BKLG-022', title: 'Label samples', status: null, priority: null }],
  },
  {
    name: 'a size ends the name or the label of a phase and is no part of it, and other brackets are',
    config: null,
    register: '## Open\n### BKLG-023 — Count parcels\n- **Size**: m — two files\n\n'
      + '| **P1** Read the numbers (L) | 📋 |\n| **P2 (m)** | the totals | ✅ |\n| **P3** (XL) | the totals | ✅ |\n'
      + '| **P4** | the totals (S) | ⏳ |\n| **P5** Guess the rest (?) | 📋 |\n'
      + '| **P6 (all)** Print (M4) | 📋 |\n| **P7** Print (M) again | 📋 |\n',
    id: 'BKLG-023',
    entry: { title: 'Count parcels' },
    phases: [
      { name: 'P1', label: 'Read the numbers', state: 'planned' },
      { name: 'P2', label: 'the totals', state: 'done' },
      { name: 'P3', label: 'the totals', state: 'done' },
      { name: 'P4', label: 'the totals', state: 'active' },
      { name: 'P5', label: 'Guess the rest', state: 'planned' },
      { name: 'P6 (all)', label: 'Print (M4)', state: 'planned' },
      { name: 'P7', label: 'Print (M) again', state: 'planned' },
    ],
    sizes: { entry: 'M', phases: ['L', 'M', 'XL', 'S', '?', null, null] },
  },
  {
    name: 'the size under the project\'s name for it, in any case',
    config: { fieldNames: { Size: 'Taglia' } },
    register: '## Open\n### BKLG-024 — Conta i pacchi\n- **taglia**: XL(da dividere)\n',
    id: 'BKLG-024',
    entry: { title: 'Conta i pacchi' },
    sizes: { entry: 'XL', phases: [] },
  },
  {
    name: 'a size not known yet is one',
    config: null,
    register: '## Open\n### BKLG-025 — Count parcels\n- **size**: ?\n',
    id: 'BKLG-025',
    entry: { title: 'Count parcels' },
    sizes: { entry: '?', phases: [] },
  },
  {
    name: 'a word that is no size is none',
    config: null,
    register: '## Open\n### BKLG-026 — Count parcels\n- **Size**: XXL\n',
    id: 'BKLG-026',
    entry: { title: 'Count parcels' },
    sizes: { entry: null, phases: [] },
  },
]
