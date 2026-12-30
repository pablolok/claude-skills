// The tester of a task: what it is asked, how its answer is read, and what the answer makes of the report it holds. Pure: the
// waiting is in `tester-run.ts`, the engine's part in the hooks.
import type { AgentRun, OpenWork, SlightDefect, TesterAnswer, TesterResult, TesterRun, TriedAt, Trial, TrialOutcome } from '../types'
import { changesOf } from './changes'
import type { Changes } from './changes'
import { BOARD_COLOR, MINUTE_MS } from './sketch'

export const TESTER_TYPE = 'savvy-flow:savvy-tester'
/** A launch of a tester that the panel itself makes; one made by a model is a launch as any other. */
export const isOwnLaunch = (plugin: string, subagentType: string): boolean => plugin === 'savvy-progress' && subagentType === TESTER_TYPE
/** Testers whose verdict counted, for one attempt at a task: after them the report goes through whatever they said. */
export const TRIAL_ROUNDS = 3
export const TESTER_MAX_MS = 15 * MINUTE_MS

/** `off`: a task's `tester` is as if it were not there. `always` is for the orchestrator, who names a tester for more tasks. */
export const TESTER_MODES = ['auto', 'off', 'always'] as const
export type TesterMode = (typeof TESTER_MODES)[number]
const MODE_ALIASES: Readonly<Record<string, TesterMode>> = { spento: 'off', sempre: 'always' }
export const testerModeOf = (value: unknown): TesterMode | undefined => {
  const name = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return TESTER_MODES.find(mode => mode === name) ?? (Object.hasOwn(MODE_ALIASES, name) ? MODE_ALIASES[name] : undefined)
}

// ---------------------------------------------------------------------------
// The key: which pieces of the work are known ones, mixed in to try the tester.

export type KnownPiece = 'fault' | 'good'
export type Key = ReadonlyMap<string, KnownPiece>
const NO_KEY: Key = new Map()

/** Beside the test brief, under its name. */
export const keyPathOf = (brief: string): string => `${brief.replace(/\.[^./\\]+$/, '')}.key`

const nameOf = (piece: string): string => piece.toLowerCase().replace(/[*`"']/g, '').replace(/\s+/g, ' ').trim()

const KEY_LINE = /^\s*([^#\s].*?)\s+(fault|good)\s*(?:#.*)?$/i

export const keyFrom = (text: string): Key => new Map(text.split(/\r?\n/).flatMap((line): [string, KnownPiece][] => {
  const [, piece = '', known = ''] = KEY_LINE.exec(line) ?? []
  return piece ? [[nameOf(piece), known.toLowerCase() === 'fault' ? 'fault' : 'good']] : []
}))

/** How many lines of a key name a piece in a way that is not understood. */
export const lostKeyLines = (text: string): number => text.split(/\r?\n/).filter(line => /^\s*[^#\s]/.test(line) && !KEY_LINE.test(line)).length

/** The same words for the same brief: a spawn made again with them, by a copy of the module that took over, is the first one. */
export const promptOf = (brief: string, hasKey: boolean): string => [
  `Read the test brief at ${brief} and follow it: it holds all there is to know.`,
  'Answer with the verdict first, on a line of its own: VERDICT: PASS or VERDICT: FAIL.',
  ...(hasKey ? ['Then every piece the brief names, each on a line of its own: its name, then PASS or FAIL.'] : []),
].join(' ')

// ---------------------------------------------------------------------------
// The answer.

type Verdict = 'PASS' | 'FAIL'

// What follows the verdict on its line is a remark, not the other half of `PASS or FAIL`.
const VERDICT = /^[\s*_`#>~|-]*verdict[\s*_`]*:[\s*_`]*(pass|fail)(?:ed)?(?:[\s*_`.|~]*$|[\s*_`]*[,;:.(–—-])/i
const verdictAt = (lines: readonly string[]): number => lines.findIndex(line => VERDICT.test(line))
const asVerdict = (word: string | undefined): Verdict => (word?.toLowerCase().startsWith('pass') ? 'PASS' : 'FAIL')

// The verdict is the last word of the line, or the last before a remark set off from it: a name may hold the same word, or end with it.
const PIECE = /^[\s>|•*+-]*(?:\d+[.)]\s+)?(.*?\S)[\s:=|*_–—-]+(PASS|FAIL)(?:ED)?(?![\s:=|*_–—-]+(?:PASS|FAIL)(?:ED)?[\s*_`.|~]*$)(?=[\s*_`~]*(?:$|[|.,;:(–—-]))/
const LOOSE_PIECE = /^[\s>|•*+-]*(?:\d+[.)]\s+)?(.*\S)[\s:=|*_–—-]+(PASS|FAIL)(?:ED)?\b/
const TABLE_RULE = /^[\s|:+-]*$/

type Piece = { name: string; verdict: Verdict }
/** `isLoose`: also with a remark that nothing sets off, which prose has too. */
const pieceOf = (line: string, isLoose: boolean): Piece | undefined => {
  const [, name, verdict] = PIECE.exec(line) ?? (isLoose ? LOOSE_PIECE.exec(line) : undefined) ?? []
  return name === undefined ? undefined : { name: nameOf(name), verdict: asVerdict(verdict) }
}

// Each defect is a line of its own: its grade, then the rest, on lines set in under it where it takes more than one. A hyphen
// within a word, as in `Low-poly tree`, follows no grade.
const GRADE = /^(?:(?:\d+[.)]|[-*+])\s+)?(?:\*\*|__)?\[?(high|medium|low)\]?(?:\*\*|__)?\s*([:,.–—]|-(?![\p{L}\p{N}]))\s*(?:\*\*|__)?\s*(\S.*)/iu
const SECTION = /^(?:#+\s*)?(?:\*\*|__)?(?:defects|defect list)\b[:*_\s]*$/i
const DOUBTS = /^(?:#+\s*)?(?:\*\*|__)?doubts\b(?:[:*_\s]|$)/i

const ONE_SECTION = /^(?:#+\s*)?(?:\*\*|__)?defect(?:\*\*|__|:)*$/i
const DEFECTS_TITLE = /^(?:#+\s*)?(?:\*\*|__)?defects?\b/i

/** The pieces the answer lists under its verdict, in one group or more, down to the defects told after them. */
const piecesIn = (lines: readonly string[]): ReadonlyMap<string, Verdict> => {
  const pieces = new Map<string, Verdict>()
  // Out of the list, a line of prose that holds the word of a verdict names no piece.
  let isInList = true
  for (const raw of lines) {
    const line = raw.trim()
    if (TABLE_RULE.test(line) || VERDICT.test(line)) continue
    if (pieces.size && (GRADE.test(line) || DOUBTS.test(line))) break
    const piece = pieceOf(line, isInList)
    if (!piece && pieces.size && DEFECTS_TITLE.test(line)) break
    isInList = !!piece || !pieces.size
    if (piece && !pieces.has(piece.name)) pieces.set(piece.name, piece.verdict)
  }
  return pieces
}

type Defect = { grade: string; piece?: string; text: string }

/** The graded defects under a verdict, down to the doubts. `isWhole`: every line among them was read, so that none is a defect with
 * no grade; `isCountable`: and in the plain form whose defects the panel counts. `hasFailedPiece`: a piece listed before them failed. */
const defectsIn = (body: readonly string[]): { defects: Defect[]; isWhole: boolean; isCountable: boolean; hasFailedPiece: boolean } => {
  const defects: Defect[] = []
  let isWhole = true
  let isPlain = true
  let hasFailedPiece = false
  for (const raw of body) {
    const line = raw.trim()
    if (DOUBTS.test(line)) break
    if (!line || SECTION.test(line)) continue
    if (ONE_SECTION.test(line)) { isPlain = false; continue }
    const [, grade, separator, detail = ''] = GRADE.exec(line) ?? []
    const last = defects.at(-1)
    if (grade) {
      const piece = separator === ',' && detail.includes(':') ? nameOf(detail.slice(0, detail.indexOf(':'))) : undefined
      defects.push({ grade: grade.toLowerCase(), text: detail, ...(piece === undefined ? {} : { piece }) })
    } else if (last && /^\s{2,}\S/.test(raw)) {
      const [marker = ''] = /^(?:\d+[.)]|[-*+])\s+/.exec(line) ?? []
      if (marker) isPlain = false
      last.text += ` ${line.slice(marker.length)}`
    } else if (last) isWhole = false
    else {
      const piece = pieceOf(line, true)
      if (!piece) isWhole = false
      else if (piece.verdict === 'FAIL') hasFailedPiece = true
    }
  }
  return { defects, isWhole, isCountable: isWhole && isPlain, hasFailedPiece }
}

const NOTHING = /^(?:none|nothing|no defects?|n\/a|0)(?:\s+(?:found|seen|to report))?[\s._]*$/i
const isSlight = (grade: string): grade is SlightDefect['grade'] => grade === 'medium' || grade === 'low'
const isAbout = (text: string, piece: string): boolean => {
  const named = nameOf(text)
  return named.startsWith(piece) && !/^[\p{L}\p{N}]/u.test(named.slice(piece.length))
}

/** The medium and low ones, without those on the known pieces. */
const slightIn = (defects: readonly Defect[], key: Key): SlightDefect[] => defects.flatMap(({ grade, text }) => {
  const plain = text.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim()
  return !isSlight(grade) || NOTHING.test(plain) || [...key.keys()].some(piece => isAbout(plain, piece)) ? [] : [{ grade, text: plain }]
})

const passedWith = (slight: SlightDefect[]): Judgement => ({ kind: 'passed', ...(slight.length ? { slight } : {}) })

const EXPECTED: Readonly<Record<KnownPiece, Verdict>> = { fault: 'FAIL', good: 'PASS' }

/** What an answer says once it is held against the key. */
export type Judgement =
  | { kind: 'passed'; slight?: SlightDefect[] }
  | { kind: 'failed'; defects: string; known: string[] }
  | { kind: 'untrusted'; missed: string[] }
  | { kind: 'noVerdict'; why: 'stopped' | 'failed' | 'noLine' | 'noPieces' | KeyFault; said?: string }

const withSaid = (text: string): { said?: string } => (text.trim() ? { said: text.trim() } : {})

// The word alone: a remark after it may say what the list does not.
const BARE_VERDICT = /(?:pass|fail)(?:ed)?[\s*_`.|~]*$/i

/** With a key the overall line decides nothing: the known faults make every right tester fail the whole. Without one only high
 * fails the work, and it always does: a `PASS` over a high defect is none, a `FAIL` whose defects are all read, and none high, is one. */
export const judged = ({ status, text }: TesterAnswer, key: Key = NO_KEY): Judgement => {
  if (status !== 'completed') return { kind: 'noVerdict', why: status, ...withSaid(text) }
  const lines = text.split(/\r?\n/)
  const at = verdictAt(lines)
  if (at < 0) return { kind: 'noVerdict', why: 'noLine', ...withSaid(text) }
  const failed: Judgement = { kind: 'failed', defects: text.trim(), known: [...key.keys()] }
  const line = lines[at] ?? ''
  const { defects, isWhole, hasFailedPiece } = defectsIn(lines.slice(at + 1))
  const slight = slightIn(defects, key)
  if (!key.size) {
    const isPass = asVerdict(VERDICT.exec(line)?.[1]) === 'PASS' ? !defects.some(({ grade, text: found }) => grade === 'high' && !NOTHING.test(found))
      : (slight.length > 0 && isWhole && !hasFailedPiece && defects.every(({ grade }) => isSlight(grade)) && BARE_VERDICT.test(line))
    return isPass ? passedWith(slight) : failed
  }

  const pieces = piecesIn(lines.slice(at + 1))
  const missed = [...key].filter(([name, known]) => pieces.get(name) !== EXPECTED[known]).map(([name]) => name)
  if (missed.length) return { kind: 'untrusted', missed }
  const own = [...pieces].filter(([name]) => !key.has(name))
  if (!own.length) return { kind: 'noVerdict', why: 'noPieces', ...withSaid(text) }
  return own.some(([, verdict]) => verdict === 'FAIL') ? failed : passedWith(slight)
}

/** Counts explicit high defects. In a keyed answer each high defect must also name its piece. */
export const defectCount = (answer: string, known: readonly string[] = []): number | undefined => {
  const lines = answer.split(/\r?\n/)
  const verdict = verdictAt(lines)
  if (verdict < 0) return undefined
  const body = lines.slice(verdict + 1)
  const { defects, isCountable } = defectsIn(body)
  if (!isCountable) return undefined
  const pieces = known.length ? piecesIn(body) : undefined
  const high = defects.filter(({ grade }) => grade === 'high')
  if (pieces && high.some(({ piece }) => !piece || !pieces.has(piece))) return undefined
  const own = high.filter(({ piece }) => piece === undefined || !known.includes(piece))
  if (pieces && own.some(({ piece }) => piece && pieces.get(piece) !== 'FAIL')) return undefined
  return own.length || undefined
}

export const testerResult = (outcome: TrialOutcome): TesterResult => {
  if (outcome.kind === 'passed') return { kind: 'passed' }
  if ('defects' in outcome) {
    const highCount = defectCount(outcome.defects, outcome.known)
    return highCount === undefined ? { kind: 'defects' } : { kind: 'defects', highCount }
  }
  return { kind: 'noVerdict' }
}

export type TestTag = TesterResult | { kind: 'trying' | 'disputed' }
export type TrialTag = { tag: TestTag; round?: number; testerId?: string }

type Tried = Pick<AgentRun, 'trial' | 'possibleChanges' | 'openWork' | 'checkChanges'>

/** An outcome as it is told: `running` has the commands of the worker that still run beside a pass. */
export type ToldOutcome = TrialOutcome & { running?: readonly string[] }

/** What came of the trial, told now: a pass is one only for the work as it was tried. */
export const standingOutcome = ({ trial, ...worked }: Tried): ToldOutcome | undefined => {
  const outcome = trial?.outcome
  if (!trial || outcome?.kind !== 'passed') return outcome
  const changes = changesOf(worked)
  if (!isAsTried(trial, changes)) return { kind: 'noVerdict', why: 'changedSince' }
  const running = (changes.open ?? []).flatMap(({ command }) => command ?? [])
  return { ...outcome, ...(running.length ? { running } : {}) }
}

export const trialTagOf = (row: Tried & Partial<Pick<AgentRun, 'testDecision' | 'status' | 'isHandedBack'>>): TrialTag | undefined => {
  const { trial, testDecision, status, isHandedBack } = row
  if (testDecision) return { tag: { kind: testDecision } }
  if (trial?.run) return { tag: { kind: isHandedBack || (status && status !== 'running') ? 'noVerdict' : 'trying' },
    round: trial.run.round, testerId: trial.run.testerId }
  const outcome = standingOutcome(row)
  if (!trial?.outcome || !outcome) return undefined
  return { tag: outcome.kind === 'disputed' ? { kind: 'disputed' } : testerResult(outcome), round: 'round' in trial.outcome ? trial.outcome.round : trial.rounds + 1 }
}

export const TEST_TAG_COLORS: Readonly<Record<TestTag['kind'], string>> = {
  trying: '#b79bff', defects: '#ff8a7a', passed: BOARD_COLOR.done, disputed: BOARD_COLOR.waiting, noVerdict: BOARD_COLOR.waiting,
}

export type TestTagWords = {
  tag: (result: TestTag) => string
  letter: (result: TestTag, round: number) => string
}

export const TEST_TAG_WORDS: Readonly<Record<'en' | 'it', TestTagWords>> = {
  en: {
    tag: result => result.kind === 'defects' && result.highCount !== undefined ? `${result.highCount} ${result.highCount === 1 ? 'defect' : 'defects'}`
      : ({ trying: 'trying', defects: 'defects', passed: 'passed', disputed: 'disputed', noVerdict: 'no verdict' })[result.kind],
    letter: (result, round) => `${result.kind === 'trying' ? 'to try' : TEST_TAG_WORDS.en.tag(result)}, round ${round}`,
  },
  it: {
    tag: result => result.kind === 'defects' && result.highCount !== undefined ? `${result.highCount} ${result.highCount === 1 ? 'difetto' : 'difetti'}`
      : ({ trying: 'in prova', defects: 'difetti', passed: 'promosso', disputed: 'contestato', noVerdict: 'nessun esito' })[result.kind],
    letter: (result, round) => `${result.kind === 'trying' ? 'da provare' : TEST_TAG_WORDS.it.tag(result)}, giro ${round}`,
  },
}

// ---------------------------------------------------------------------------
// What a hand-in does, by what the worker's testers have said so far.

const NO_TRIAL: Trial = { rounds: 0 }

/** `due`: a tester starts. `open`: one of this worker's is at it already. `settled`: nothing more is tried. */
export type HandIn = { kind: 'due'; trial: Trial; run: TesterRun } | { kind: 'open'; trial: Trial; run: TesterRun } | { kind: 'settled'; trial: Trial; outcome: TrialOutcome }

const settledAs = (trial: Trial, outcome: TrialOutcome, { changesAt, sureAt }: TriedAt): HandIn & { kind: 'settled' } =>
  ({ kind: 'settled', outcome, trial: { rounds: trial.rounds, outcome, ...(changesAt === undefined ? {} : { changesAt }), ...(sureAt === undefined ? {} : { sureAt }) } })

const triedAt = ({ possible, sure }: Changes): TriedAt => ({ sureAt: sure, changesAt: possible })

/** Nothing that may have changed the work since it was tried. What still runs may, at any moment: beside a command, a server
 * perhaps, a pass alone holds, and is told with it. */
const isAsTried = ({ outcome, changesAt }: Trial, { possible, open = [] }: Changes): boolean =>
  changesAt === possible && (!open.length || (outcome?.kind === 'passed' && open.every(({ command }) => command !== undefined)))

const DISPUTE = /^[\s>*_#+-]*DISPUTED[*_]*:[*_\s]*[^\s*_]/m
/** The report has the line by which a worker holds that the defects are not real; what it ran to prove it is then no change. */
export const isDisputing = (report: string): boolean => DISPUTE.test(report)

/** `changes`: what the worker has changed in this attempt. `isDisputed`: its report says that the defects are not real. */
export const handedIn = (trial: Trial = NO_TRIAL, changes: Changes, at: number, isDisputed = false): HandIn => {
  const { run, outcome, rounds } = trial
  if (run) return { kind: 'open', trial, run }
  const isSame = isAsTried(trial, changes)
  if (outcome && (isSame || (isDisputed && 'defects' in outcome && trial.sureAt === changes.sure))) {
    // Handed in again as it was: the worker holds that nothing in it is to be mended.
    return settledAs(trial, outcome.kind === 'sentBack' ? { ...outcome, kind: 'disputed', ...(isSame ? {} : { isClaimed: true }) } : outcome, triedAt(changes))
  }
  if (rounds >= TRIAL_ROUNDS) return settledAs(trial, outcome && 'defects' in outcome ? { ...outcome, kind: 'notPassed' } : { kind: 'noVerdict', why: 'noRounds' }, triedAt(changes))
  const next: TesterRun = { round: rounds + 1, startedAt: at, ...triedAt(changes) }
  return { kind: 'due', run: next, trial: { ...trial, run: next } }
}

/** The trial after an answer, which is on the work as it was when its tester started. One set aside gives its place to another
 * tester, once in a hand-in, and takes no round. `lost`: how many lines of the key were not understood. */
export const answered = (trial: Trial, judgement: Judgement, changes: Changes, at: number, lost = 0): HandIn => {
  const round = trial.run?.round ?? trial.rounds + 1
  const settled = (rounds: number, outcome: TrialOutcome): HandIn =>
    settledAs({ rounds }, { ...outcome, ...(lost ? { lostKeyLines: lost } : {}) }, trial.run ?? {})
  switch (judgement.kind) {
    case 'passed': return settled(round, { kind: 'passed', round, ...(judgement.slight ? { slight: judgement.slight } : {}) })
    case 'failed': {
      const { defects, known } = judgement
      return settled(round, { kind: round < TRIAL_ROUNDS ? 'sentBack' : 'notPassed', round, defects, ...(known.length ? { known } : {}) })
    }
    case 'untrusted': {
      if (trial.run?.isSecond) return settled(trial.rounds, { kind: 'untrusted', missed: judgement.missed })
      const run: TesterRun = { round, startedAt: at, isSecond: true, ...triedAt(changes) }
      return { kind: 'due', run, trial: { ...trial, run } }
    }
    case 'noVerdict': {
      const { why, said } = judgement
      return settled(trial.rounds, { kind: 'noVerdict', why, ...(said ? { said } : {}) })
    }
    default: return judgement satisfies never
  }
}

/** Why a key that is there tells nothing. */
export type KeyFault = 'keyUnreadable' | 'keyNotUnderstood'

export const notTried = (trial: Trial, why: 'late' | 'lost' | 'notStarted' | KeyFault, said?: string): HandIn =>
  settledAs(trial, { kind: 'noVerdict', why, ...(said ? { said } : {}) }, trial.run ?? {})

/** Tells one tester of a worker from the next, which can start in the same instant as the one it takes the place of. */
export const runKeyOf = ({ round, startedAt, isSecond }: TesterRun): string => `${startedAt}:${round}${isSecond ? ':second' : ''}`

/** The end of `run` counts once: where another hand-in of the same worker has seen to it, what came of it stands. */
export const stepAfter = (trial: Trial | undefined, run: TesterRun, step: (trial: Trial) => HandIn): HandIn | undefined => {
  if (!trial) return undefined
  if (trial.run && runKeyOf(trial.run) === runKeyOf(run)) return step(trial)
  return trial.run ? { kind: 'open', trial, run: trial.run } : trial.outcome && { kind: 'settled', trial, outcome: trial.outcome }
}

const DELIVERED: ReadonlySet<TrialOutcome['kind']> = new Set(['passed', 'notPassed', 'disputed'])

/** What a further attempt at the same task keeps: the verdict its report went through with, which stands until the worker changes
 * something. A question to it is no new work. */
export const trialKept = ({ outcome, changesAt, sureAt }: Trial): Trial | undefined =>
  outcome && DELIVERED.has(outcome.kind) ? settledAs(NO_TRIAL, outcome, { changesAt, sureAt }).trial : undefined

/** What came of a trial, once its worker's report has gone through: with a tester still open, the wait for it broke. */
export const outcomeToTell = (row: Tried): ToldOutcome | undefined => (row.trial?.run ? { kind: 'noVerdict', why: 'lost' } : standingOutcome(row))

// A tester past its time whose end nobody saw holds its worker no longer.
const END_SEEN_WITHIN = MINUTE_MS

/** The round of the tester the worker waits for, while it does. */
export const roundUnderWay = ({ status, trial }: Pick<AgentRun, 'status' | 'trial'>, at: number): number | undefined =>
  status === 'running' && trial?.run && at - trial.run.startedAt < TESTER_MAX_MS + END_SEEN_WITHIN ? trial.run.round : undefined

/** The round whose defects the worker is at. */
export const roundUnderRepair = ({ status, trial }: Pick<AgentRun, 'status' | 'trial'>): number | undefined =>
  status === 'running' && !trial?.run && trial?.outcome?.kind === 'sentBack' ? trial.outcome.round : undefined

type TesterRow = Pick<AgentRun, 'agentId' | 'status' | 'isHandedBack' | 'startedAt' | 'testOf' | 'trial'>

/** The testers at work that nobody waits for: their worker was stopped, has reported or is at something else, or they are past
 * their time and the stop did not reach them. */
export const orphanTesters = (rows: readonly TesterRow[], at: number): string[] => rows.flatMap(({ agentId, status, isHandedBack, startedAt, testOf }) => {
  if (!agentId || !testOf || status !== 'running' || isHandedBack) return []
  const isAwaited = rows.some(a => a.agentId === testOf.agentId && a.status !== 'failed' && !a.isHandedBack && a.trial?.run?.testerId === agentId)
  return isAwaited && at - startedAt < TESTER_MAX_MS + END_SEEN_WITHIN ? [] : [agentId]
})

// ---------------------------------------------------------------------------
// The words: for the developer, for the orchestrator under the report, and in the panel.

export type TesterWords = {
  /** Before the task's title, in the name of its tester's row. */
  tester: string
  withTester: (round: number) => string
  underRepair: (round: number) => string
  /** What the worker reads; `again` is how it hands in. */
  sentBack: (round: number, defects: string, again: string) => string
  handBackAgain: string
  reportAgain: string
  known: (pieces: string) => string
  passed: (round: number) => string
  /** After the words of a pass. */
  stillRunning: (commands: readonly string[]) => string
  /** In place of an outcome, while the worker waits on work of its own. */
  notYet: (behind: string) => string
  ownAgent: string
  /** After the slight defects of a pass that are listed. */
  more: (count: number) => string
  lostKeyLines: (count: number) => string
  notPassed: (rounds: number) => string
  disputed: (round: number) => string
  /** Disputed by the worker's word, after it ran something. */
  claimed: (round: number) => string
  /** The report arrived with no further hand-in after its defects. */
  leftOpen: (round: number) => string
  untrusted: (missed: string) => string
  noVerdict: (why: string) => string
  why: Readonly<Record<Extract<TrialOutcome, { kind: 'noVerdict' }>['why'], string>>
  noBrief: (path: string) => string
  noWait: string
  budgetHeld: string
}

export const TESTER_WORDS: Readonly<Record<'en' | 'it', TesterWords>> = {
  en: {
    tester: 'Tester',
    withTester: round => `with the tester, round ${round}`,
    underRepair: round => `mending, round ${round}`,
    sentBack: (round, defects, again) => `The tester did not pass this work: round ${round} of ${TRIAL_ROUNDS}. Its answer:\n\n${defects}\n\n` +
      'Mend what is real. Say in the report which defects are not, and why. If none is, and you mended nothing, put in it a line that ' +
      `starts with \`DISPUTED:\` and the reason: the work then goes on as disputed, with no new tester. Then ${again}`,
    handBackAgain: 'call SubagentHandback again.',
    reportAgain: 'end with your final report again, in full.',
    known: pieces => `Known pieces, mixed in to try the tester: ${pieces}. Leave out what it says of them.`,
    passed: round => `Tester: passed at round ${round}`,
    notYet: behind => `Tester: not tried yet, for the worker still has work running in the background (${behind}): it is tried when that ends and the worker reports again`,
    ownAgent: 'an agent',
    stillRunning: commands => `, with ${commands.length === 1 ? 'a command' : `${commands.length} commands`} of the worker still running (${commands.join('; ')}): ` +
      `if ${commands.length === 1 ? 'it' : 'one'} writes to the work, try it again`,
    more: count => `and ${count} more`,
    lostKeyLines: count => `Key of the test brief: ${count} ${count === 1 ? 'line was' : 'lines were'} not understood and left out`,
    notPassed: rounds => `Tester: NOT passed after ${rounds} rounds. Open defects:`,
    disputed: round => `Tester: disputed. The worker changed nothing after round ${round}, whose defects are:`,
    claimed: round => `Tester: disputed. The worker holds in its report that these defects of round ${round} are not real, and was seen to edit nothing since:`,
    leftOpen: round => `Tester: NOT passed at round ${round}, and not tried again since. Open defects:`,
    untrusted: missed => `Tester: not trusted. Two in a row were wrong on known pieces (the last on ${missed}): the test brief is not clear`,
    noVerdict: why => `Tester: no verdict (${why})`,
    why: {
      stopped: 'it was stopped', failed: 'it failed', late: 'it was not over in 15 minutes', lost: 'it ended with no answer', noLine: 'its answer has no verdict line',
      noPieces: 'its answer lists no new piece', noRounds: 'changed again after the last round', notStarted: 'it was not started',
      changedSince: 'it passed, but the work may have changed since', keyUnreadable: 'the key beside the test brief cannot be read',
      keyNotUnderstood: 'the key beside the test brief has no line that can be understood',
    },
    noBrief: path => `no test brief can be read at ${path}`,
    noWait: 'the panel cannot wait for one in this session',
    budgetHeld: "Claude's budget is held",
  },
  it: {
    tester: 'Tester',
    withTester: round => `dal tester, giro ${round}`,
    underRepair: round => `corregge, giro ${round}`,
    sentBack: (round, defects, again) => `Il tester non ha passato questo lavoro: giro ${round} di ${TRIAL_ROUNDS}. La sua risposta:\n\n${defects}\n\n` +
      'Correggi quello che è vero. Scrivi nel resoconto quali difetti non lo sono, e perché. Se non lo è nessuno, e non hai corretto niente, ' +
      `metti nel resoconto una riga che inizia con \`DISPUTED:\` e il motivo: il lavoro va avanti come contestato, senza un nuovo tester. Poi ${again}`,
    handBackAgain: 'chiama di nuovo SubagentHandback.',
    reportAgain: 'chiudi ripetendo il resoconto finale, completo.',
    known: pieces => `Pezzi noti, mescolati per mettere alla prova il tester: ${pieces}. Lascia stare quello che ne dice.`,
    passed: round => `Tester: passato al giro ${round}`,
    notYet: behind => `Tester: non ancora provato, perché il worker ha altro in corso in sottofondo (${behind}): si prova quando finisce e il worker consegna di nuovo`,
    ownAgent: 'un agente',
    stillRunning: commands => `, con ${commands.length === 1 ? 'un comando' : `${commands.length} comandi`} del worker ancora in corso (${commands.join('; ')}): ` +
      `se ${commands.length === 1 ? '' : 'uno '}scrive nel lavoro, riprovalo`,
    more: count => (count === 1 ? 'e un altro' : `e altri ${count}`),
    lostKeyLines: count => `Chiave del documento di prova: ${count === 1 ? '1 riga non è stata capita ed è rimasta fuori' : `${count} righe non sono state capite e sono rimaste fuori`}`,
    notPassed: rounds => `Tester: NON passato dopo ${rounds} giri. Difetti aperti:`,
    disputed: round => `Tester: contestato. Il worker non ha cambiato niente dopo il giro ${round}, i cui difetti sono:`,
    claimed: round => `Tester: contestato. Il worker sostiene nel resoconto che questi difetti del giro ${round} non sono veri, e da allora non lo si è visto modificare niente:`,
    leftOpen: round => `Tester: NON passato al giro ${round}, e non più provato. Difetti aperti:`,
    untrusted: missed => `Tester: non affidabile. Due di fila hanno sbagliato sui pezzi noti (l'ultimo su ${missed}): il documento di prova non è chiaro`,
    noVerdict: why => `Tester: nessun verdetto (${why})`,
    why: {
      stopped: 'è stato fermato', failed: 'è fallito', late: 'non ha finito in 15 minuti', lost: 'è finito senza risposta', noLine: 'la sua risposta non ha la riga del verdetto',
      noPieces: 'la sua risposta non elenca nessun pezzo nuovo', noRounds: "cambiato ancora dopo l'ultimo giro", notStarted: 'non è partito',
      changedSince: 'era passato, ma poi il lavoro può essere cambiato', keyUnreadable: 'la chiave accanto al documento di prova non si può leggere',
      keyNotUnderstood: 'la chiave accanto al documento di prova non ha nessuna riga che si capisca',
    },
    noBrief: path => `nessun documento di prova si legge in ${path}`,
    noWait: 'il pannello non può aspettarne uno in questa sessione',
    budgetHeld: 'il budget di Claude è in attesa',
  },
}

const defectsWith = ({ defects, known }: { defects: string; known?: string[] }, words: TesterWords): string =>
  known?.length ? `${words.known(known.join(', '))}\n${defects}` : defects

/** What the worker is told, when its report comes back to it. */
export const refusalOf = (outcome: TrialOutcome, words: TesterWords, again: string): string | undefined =>
  outcome.kind === 'sentBack' ? words.sentBack(outcome.round, defectsWith(outcome, words), again) : undefined

const SLIGHT_SHOWN = 5
const SLIGHT_LENGTH = 200

const slightLine = ({ grade, text }: SlightDefect): string => {
  const chars = [...text]
  return `- ${grade}: ${chars.length > SLIGHT_LENGTH ? `${chars.slice(0, SLIGHT_LENGTH - 1).join('').trimEnd()}…` : text}`
}

// What was said goes after the reason, in its brackets: it is the reason itself, or the file.
const SAID_WITHIN: ReadonlySet<string> = new Set(['notStarted', 'keyUnreadable', 'keyNotUnderstood'])

const linesOf = (outcome: ToldOutcome, words: TesterWords): string => {
  switch (outcome.kind) {
    case 'passed': {
      const { round, slight = [], running } = outcome
      const more = slight.length - SLIGHT_SHOWN
      return [`${words.passed(round)}${running ? words.stillRunning(running) : ''}`, ...slight.slice(0, SLIGHT_SHOWN).map(slightLine), ...(more > 0 ? [words.more(more)] : [])].join('\n')
    }
    case 'notPassed': return `${words.notPassed(outcome.round)}\n${defectsWith(outcome, words)}`
    case 'sentBack': return `${words.leftOpen(outcome.round)}\n${defectsWith(outcome, words)}`
    case 'disputed': return `${outcome.isClaimed ? words.claimed(outcome.round) : words.disputed(outcome.round)}\n${defectsWith(outcome, words)}`
    case 'untrusted': return words.untrusted(outcome.missed.join(', '))
    case 'noVerdict': {
      const { why, said } = outcome
      if (!said) return words.noVerdict(words.why[why])
      return SAID_WITHIN.has(why) ? words.noVerdict(`${words.why[why]}: ${said}`) : `${words.noVerdict(words.why[why])}\n${said}`
    }
    default: return outcome satisfies never
  }
}

/** What the orchestrator reads under the report; `behind`: what the worker has running, for a report that is a pause. */
export const reportLine = (outcome: ToldOutcome | undefined, words: TesterWords, behind: readonly OpenWork[] = []): string => {
  if (outcome) return `${linesOf(outcome, words)}${outcome.lostKeyLines ? `\n${words.lostKeyLines(outcome.lostKeyLines)}` : ''}`
  return behind.length ? words.notYet(behind.map(work => work.command ?? words.ownAgent).join('; ')) : words.noVerdict(words.why.notStarted)
}
