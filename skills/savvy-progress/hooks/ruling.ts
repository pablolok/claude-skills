// A ruling: what the orchestrator decided of a task that had a tester. Pure: which tasks a `progress` call may not close
// without one, how one is read from the call, which are kept, and the words; the files it shows are in `ruling-pictures.ts`.
import type { Flow, PlannedTask, Ruling, TaskRuling } from '../types'
import type { CircuitRun, CircuitTask } from './circuit'
import { taskKeyOf } from './rounds'
import { currentOf, inOrder, isOpen } from './run-order'
import { standingTest, testersOf, testsIn } from './test-rounds'
import { TEST_TAG_WORDS } from './tester'
import type { TestTag } from './tester'
import { norm } from './text'

type Outcome = Ruling['outcome']
/** A ruling with the number on the board of the task that does the work again. */
export type Ruled = { ruling: TaskRuling; redoneIn?: number }
const OUTCOMES: readonly Outcome[] = ['redone', 'kept', 'waits', 'approved']

// ---------------------------------------------------------------------------
// The tasks that owe one.

/** The last word of a task's tester, as the panel tells it. */
type LastWord = { tag: TestTag; round?: number }

/** By the key of its task, for those with no worker at work. Where the last run has no word of a tester, that of the run before
 * it stands. */
const lastWords = (runs: readonly CircuitRun[]): ReadonlyMap<string, LastWord> => {
  const tests = testsIn(runs)
  const words = new Map<string, LastWord>()
  const rows = inOrder(runs.filter(run => run.testOf === undefined))
  for (const key of new Set(rows.map(run => run.key))) {
    const own = rows.filter(run => run.key === key)
    const current = currentOf(own)
    if (!current || isOpen(current)) continue
    const word = own.map(run => standingTest(run, testersOf(run, tests))).findLast(standing => standing !== undefined)
    if (word) words.set(key, word)
  }
  return words
}

/** Whether a ruling is owed after that word, and told beside it: with a tester still at it nothing is said yet. */
export const OWES: Readonly<Record<TestTag['kind'], boolean>> = { passed: false, trying: false, defects: true, disputed: true, noVerdict: true, untrusted: true }

// ---------------------------------------------------------------------------
// The call.

/** A `progress` call, as far as rulings go. `sent`: its tasks, when it has any word of them. `opensFlow`: it starts with a clean board. */
export type RulingCall = { rulings?: unknown; sent?: readonly PlannedTask[]; isFinished: boolean; opensFlow: boolean }
/** What is there as the call comes: `flow` is the one open, `board` the tasks it has had so far. */
export type RulingBoard = { flow: Flow | null; board: readonly PlannedTask[]; runs: readonly CircuitRun[]; kept: readonly TaskRuling[] }
/** `pictures` as they came: nothing is known of the files yet. */
export type AskedRuling = Omit<TaskRuling, 'pictures' | 'at'> & { pictures?: unknown }

const textOf = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

type Titles = { tested: ReadonlySet<string>; all: ReadonlySet<string> }

/** One ruling of the call, or what is wrong with it. */
const askedRuling = (value: unknown, titles: Titles, words: RulingWords): AskedRuling | string => {
  const { title: named, outcome: decided, why: reason, left: open, by: other, pictures } = isRecord(value) ? value : {}
  const [title, why, left, by] = [textOf(named), textOf(reason), textOf(open), textOf(other)]
  if (!title) return words.noTitle
  if (!titles.tested.has(norm(title))) return words.noTester(title)
  const outcome = OUTCOMES.find(one => one === decided)
  if (!outcome) return words.noOutcome(title, String(decided))
  if (!why) return words.noWhy(title)
  if (outcome === 'redone' && (!titles.all.has(norm(by)) || norm(by) === norm(title))) return words.noOther(title)
  return { title, outcome, why, ...(left ? { left } : {}), ...(outcome === 'redone' ? { by } : {}), ...(pictures === undefined ? {} : { pictures }) }
}

const keysOf = (tasks: readonly { title: string }[]): string[] => tasks.map(({ title }) => norm(title))

const titlesOf = ({ sent = [], opensFlow }: RulingCall, { flow, board, runs, kept }: RulingBoard): Titles => {
  const tasks = opensFlow ? sent : [...sent, ...flow?.tasks ?? [], ...board]
  const tried = opensFlow ? [] : runs.flatMap(run => (run.testOf ?? (run.trialTag ? run.key : [])))
  // One ruled before may be ruled again, also with no row left of it.
  return { all: new Set(keysOf(tasks)), tested: new Set([...keysOf(tasks.filter(task => task.tester)), ...tried, ...opensFlow ? [] : keysOf(kept)]) }
}

/** The flow's tasks that end with the call. */
const closedBy = ({ sent, isFinished, opensFlow }: RulingCall, flow: Flow | null): readonly PlannedTask[] => {
  if (!flow || flow.isFinished || opensFlow) return []
  const open = new Set(keysOf(sent ?? flow.tasks))
  return flow.tasks.filter(({ title }) => isFinished || !open.has(norm(title)))
}

const wordOf = ({ tag, round }: LastWord, lang: 'en' | 'it'): string =>
  [TEST_TAG_WORDS[lang].tag(tag), ...(round === undefined ? [] : [TEST_TAG_WORDS[lang].round(round)])].join(', ')

/** The rulings of a call, or why all of it is refused: one of them does not hold, or it closes a task that owes one. */
export const ruledBy = (call: RulingCall, held: RulingBoard, lang: 'en' | 'it'): { refused: string } | { asked: AskedRuling[] } => {
  const words = RULING_WORDS[lang]
  const { rulings = [] } = call
  const list: unknown[] = Array.isArray(rulings) ? rulings : []
  const titles = titlesOf(call, held)
  const read = list.map(one => askedRuling(one, titles, words))
  const faults = [...(Array.isArray(rulings) ? [] : [words.noList]), ...read.filter(one => typeof one === 'string')]

  // One named in the call with a fault is told once.
  const ruled = new Set([...keysOf(held.kept.filter(isStanding)), ...list.map(one => norm(textOf(isRecord(one) ? one.title : undefined)))])
  const said = lastWords(held.runs)
  const owed = new Map(closedBy(call, held.flow).flatMap(({ title }): [string, string][] => {
    const word = said.get(norm(title))
    return word && OWES[word.tag.kind] && !ruled.has(norm(title)) ? [[norm(title), `- "${title}": ${wordOf(word, lang)}`]] : []
  }))
  if (!faults.length && !owed.size) return { asked: read.filter(one => typeof one !== 'string') }
  return { refused: [words.refused, ...faults.map(fault => `- ${fault}`), ...(owed.size ? [words.owed, ...owed.values()] : []), words.again].join('\n') }
}

// ---------------------------------------------------------------------------
// The rulings kept.

const isStanding = ({ lapsedFrom }: TaskRuling): boolean => lapsedFrom === undefined

/** The rulings once a worker's `run` has been at its task: that of the task lapses, for good, when the run may have changed something
 * since (`hasChanged`), or began after it with nobody to tell its changes. `kept` itself where none does. */
export const lapsedBy = (kept: TaskRuling[], { title, startedAt }: { title: string; startedAt: number }, hasChanged: boolean): TaskRuling[] => {
  const ends = (ruling: TaskRuling): boolean => isStanding(ruling) && norm(ruling.title) === norm(title) && (hasChanged || startedAt > ruling.at)
  return kept.some(ends) ? kept.map(ruling => (ends(ruling) ? { ...ruling, lapsedFrom: startedAt } : ruling)) : kept
}

/** The last ruling of a task takes the place of the one before, and its pictures when it says nothing of them (an empty list takes
 * them off): not those of one that has lapsed. */
export const withRulings = (kept: readonly TaskRuling[], given: readonly TaskRuling[]): TaskRuling[] =>
  given.reduce<TaskRuling[]>((all, { pictures: named, ...ruling }) => {
    const isSame = ({ title }: TaskRuling): boolean => norm(title) === norm(ruling.title)
    const pictures = named ?? all.find(one => isSame(one) && isStanding(one))?.pictures ?? []
    return [...all.filter(one => !isSame(one)), { ...ruling, ...(pictures.length ? { pictures } : {}) }]
  }, [...kept])

/** The line of what is left to the user; none when nothing is. */
export const waitsLine = (kept: readonly TaskRuling[], lang: 'en' | 'it'): string[] => {
  const waiting = kept.filter(ruling => ruling.outcome === 'waits' && isStanding(ruling)).map(({ title }) => `"${title}"`)
  return waiting.length ? [RULING_WORDS[lang].waiting(waiting.join(', '))] : []
}

/** The line of a call whose rulings came too late for their flow. */
export const overtakenLine = (given: readonly TaskRuling[], lang: 'en' | 'it'): string[] =>
  given.length ? [RULING_WORDS[lang].overtaken(given.map(({ title }) => `"${title}"`).join(', '))] : []

/** What was decided of the task of a run, its worker's or its tester's; once it has lapsed, nothing for the run that changed the work
 * and those after. `tasks` are the board's,
 * in its order: `redoneIn` is the number there of the task that does it again, and is absent for another outcome or when that task is
 * gone. */
export const rulingOf = (run: Pick<CircuitRun, 'key' | 'testOf' | 'startedAt'>, tasks: readonly Pick<CircuitTask, 'key'>[], kept: readonly TaskRuling[]): Ruled | undefined => {
  const ruling = kept.find(({ title }) => norm(title) === taskKeyOf(run))
  if (!ruling || run.startedAt >= (ruling.lapsedFrom ?? Infinity)) return undefined
  const by = ruling.by === undefined ? undefined : norm(ruling.by)
  const at = tasks.findIndex(({ key }) => key === by)
  return { ruling, ...(at < 0 ? {} : { redoneIn: at + 1 }) }
}

// ---------------------------------------------------------------------------
// The words.

type RulingWords = {
  refused: string
  noList: string
  noTitle: string
  noTester: (title: string) => string
  noOutcome: (title: string, outcome: string) => string
  noWhy: (title: string) => string
  noOther: (title: string) => string
  /** Before the tasks that owe a ruling, each with what its tester said. */
  owed: string
  again: string
  waiting: (titles: string) => string
  overtaken: (titles: string) => string
}

const RULING_WORDS: Readonly<Record<'en' | 'it', RulingWords>> = {
  en: {
    refused: 'Refused: nothing of this call was applied.',
    noList: '`rulings` must be a list',
    noTitle: 'a ruling has no `title`',
    noTester: title => `"${title}": no task of the board with a tester has this title`,
    noOutcome: (title, outcome) => `"${title}": the outcome "${outcome}" is not known`,
    noWhy: title => `"${title}": \`why\` is empty`,
    noOther: title => `"${title}": \`by\` must be the title of another task of the plan, the one that redoes it`,
    owed: 'These tasks would close, and their tester did not pass them:',
    again: [
      'Call again with the same fields and, in `rulings`, a { title, outcome, why } for each:',
      'redone: another task does it with another method; `by` is its title',
      'kept: accepted as it is; `why` is the proof that the tester is wrong',
      'waits: left to the user, the rest goes on; `why` is what they have to decide',
      'approved: the user said yes; `why` holds their words',
      '`left` says what is still wrong; `pictures` are PNG files that show the result.',
    ].join('\n'),
    waiting: titles => `waits for the user: ${titles}. Ask them, and give their answer with a new ruling.`,
    overtaken: titles => `rulings not kept: ${titles}. Another flow was opened meanwhile.`,
  },
  it: {
    refused: 'Rifiutata: di questa chiamata non è stato applicato nulla.',
    noList: '`rulings` deve essere una lista',
    noTitle: 'una decisione non ha `title`',
    noTester: title => `"${title}": nessun compito della lavagna con un tester ha questo titolo`,
    noOutcome: (title, outcome) => `"${title}": l'esito "${outcome}" non è conosciuto`,
    noWhy: title => `"${title}": \`why\` è vuoto`,
    noOther: title => `"${title}": \`by\` deve essere il titolo di un altro compito del piano, quello che lo rifà`,
    owed: 'Questi compiti si chiuderebbero, e il loro tester non li ha promossi:',
    again: [
      'Richiama con gli stessi campi e, in `rulings`, un { title, outcome, why } per ciascuno:',
      'redone: lo rifà un altro compito con un altro metodo; `by` è il suo titolo',
      'kept: accettato così com\'è; `why` è la prova che il tester sbaglia',
      'waits: lasciato all\'utente, il resto va avanti; `why` è che cosa deve decidere',
      'approved: l\'utente ha detto sì; `why` riporta le sue parole',
      '`left` dice che cosa resta sbagliato; `pictures` sono file PNG che mostrano il risultato.',
    ].join('\n'),
    waiting: titles => `aspetta l'utente: ${titles}. Chiedi, e riporta la risposta con una nuova decisione.`,
    overtaken: titles => `decisioni non conservate: ${titles}. Nel frattempo è stato aperto un altro flusso.`,
  },
}

/** `rulings` in the input of the `progress` tool. */
export const RULINGS_SCHEMA = {
  type: 'array',
  description: 'What you decided of a task that had a tester, in the call that closes it or later; for one its tester passed it is a choice. The last of a task replaces the one before; once the task is worked on again and something may have changed it counts no more.',
  items: {
    type: 'object',
    properties: {
      title: { type: 'string' },
      outcome: { type: 'string', enum: [...OUTCOMES], description: 'redone: another task does it with another method. kept: accepted. waits: left to the user, the rest goes on. approved: the user said yes.' },
      why: { type: 'string', description: "For kept against the tester the proof that it is wrong, for approved the user's words." },
      left: { type: 'string', description: 'What is still wrong, in a few words.' },
      by: { type: 'string', description: 'For redone: the title of the task that does it.' },
      pictures: {
        type: 'array',
        description: 'The last pictures of the result, for the user to see: four PNG files at most, 2 MiB in all. Left out, those of the ruling before stay; [] takes them off.',
        items: { type: 'object', properties: { file: { type: 'string', description: 'Absolute path.' }, says: { type: 'string' } }, required: ['file'] },
      },
    },
    required: ['title', 'outcome', 'why'],
  },
}
