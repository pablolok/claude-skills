// Who tried whose work, and what came of each round: the circuit and the worker's card both ask here, so neither
// says of a tester what the other does not.
import type { CircuitRun } from './circuit'
import { inOrder, isOpen } from './run-order'
import type { TestTag } from './tester'

/** The testers of each run whose work was tried, oldest first. */
export type Tests = ReadonlyMap<CircuitRun, readonly CircuitRun[]>
/** `tester`: the one whose card can be opened; none when none started, or its row is gone. */
type Standing = { round?: number; tag: TestTag; tester?: CircuitRun }
/** What a tester said in a round, and `why` there is no verdict on the work. `isDisputed`: its worker holds that the defects are not real. */
export type TestRound = Standing & { why?: string; isDisputed?: true }

/** A tester goes with the run of its worker that was under way when it started. */
export const testsIn = (runs: readonly CircuitRun[]): Tests => {
  const rows = inOrder(runs.filter(r => r.testOf === undefined))
  const tests = new Map<CircuitRun, CircuitRun[]>()
  for (const tester of inOrder(runs.filter(r => r.testOf !== undefined))) {
    const developer = rows.findLast(r => r.worker === tester.testWorker && r.key === tester.testOf && r.startedAt <= tester.startedAt
      && (r.endedAt === undefined || r.endedAt >= tester.startedAt))
    if (developer) tests.set(developer, [...(tests.get(developer) ?? []), tester])
  }
  return tests
}

// Only a tester gives these: with none in this attempt, the verdict is the one kept from the attempt before.
const isVerdict = ({ kind }: TestTag): boolean => kind === 'passed' || kind === 'defects' || kind === 'disputed'

/** The testers a run's tag is about. */
export const testersOf = (developer: CircuitRun, tests: Tests): readonly CircuitRun[] => {
  const own = tests.get(developer)
  if (own || !developer.trialTag || !isVerdict(developer.trialTag.tag)) return own ?? []
  return [...tests].findLast(([before]) => before.worker === developer.worker && before.key === developer.key && before.startedAt < developer.startedAt)?.[1] ?? []
}

export const roundOf = (developer: CircuitRun, testers: readonly CircuitRun[], i: number): number => {
  const { trialTag } = developer
  const tester = testers[i]
  return tester?.testRound ?? (tester && tester.worker === trialTag?.testerId ? trialTag.round : undefined) ?? i + 1
}

/** What the tester itself said, whatever was made of it since; undefined where nothing tells. */
export const resultOf = (developer: CircuitRun, testers: readonly CircuitRun[], i: number): TestTag | undefined => {
  const current = developer.trialTag?.tag.kind === 'trying' ? developer.previousTest : developer.trialTag
  const round = roundOf(developer, testers, i)
  const tag = current?.round === round && !testers.slice(i + 1).some(later => later.testRound === round) ? current.tag : undefined
  const saved = testers[i]?.testResult
  if (saved?.kind === 'defects' && saved.highCount === undefined && tag?.kind === 'defects') return tag
  return saved ?? (tag?.kind === 'disputed' ? { kind: 'defects' } : tag)
}

const tagOf = (tester: CircuitRun): TestTag => tester.testResult ?? { kind: isOpen(tester) ? 'trying' : 'noVerdict' }

/** What holds of the task's trial now. */
export const standingTest = (developer: CircuitRun, testers: readonly CircuitRun[]): Standing | undefined => {
  const held = developer.trialTag
  const last = testers.at(-1)
  const tag = held?.tag ?? (last && tagOf(last))
  if (!tag) return undefined
  const isLastRound = last?.testRound === undefined || held?.round === undefined || last.testRound === held.round
  const isAtIt = last !== undefined && isOpen(last)
  const tester = held?.isUnstarted ? undefined : held?.testerId !== undefined ? testers.find(t => t.worker === held.testerId)
    : isLastRound && (tag.kind !== 'trying' || isAtIt) ? last : undefined
  const round = held?.round ?? (last && roundOf(developer, testers, testers.length - 1))
  return { tag, ...(round === undefined ? {} : { round }), ...(tester ? { tester } : {}) }
}

/** Whether it is known what came of a tester, or that nothing will: one that has just ended waits for it. */
export const isJudged = (tester: CircuitRun, developer: CircuitRun, testers: readonly CircuitRun[]): boolean => {
  const standing = standingTest(developer, testers)
  return tester.testResult !== undefined || !(isOpen(tester) || (standing?.tester === tester && standing.tag.kind === 'trying'))
}

/** One for each round, oldest first: where two testers had the same one, the later. The last is of the tester `standingTest` has,
 * with what it said: a dispute, or work changed since, does not alter that. */
export const roundsTried = (developer: CircuitRun, testers: readonly CircuitRun[]): TestRound[] => {
  const rounds = new Map<number | undefined, TestRound>()
  testers.forEach((tester, i) => {
    const round = roundOf(developer, testers, i)
    rounds.set(round, { round, tester, tag: resultOf(developer, testers, i) ?? tagOf(tester) })
  })
  const standing = standingTest(developer, testers)
  if (!standing) return [...rounds.values()]
  const { round, tag, tester } = standing
  const isDisputed = tag.kind === 'disputed'
  const said = (tester && tag.kind !== 'trying' ? resultOf(developer, testers, testers.indexOf(tester)) : undefined) ?? (isDisputed ? { kind: 'defects' } : tag)
  const { testWhy: why } = developer
  rounds.set(round, { ...standing, tag: said, ...(isDisputed ? { isDisputed } : why === undefined ? {} : { why }) })
  return [...rounds.values()]
}

/** The run whose work a tester tried, with what that says of the tester, and its rounds: `own` is this tester's, in the place of the
 * one that came after it in the same round. */
export const triedBy = (tester: CircuitRun, tests: Tests): { developer: CircuitRun; result?: TestTag; rounds: TestRound[]; own: TestRound } | undefined => {
  for (const [developer, testers] of tests) {
    const i = testers.indexOf(tester)
    if (i < 0) continue
    // One that has ended and is not judged yet has said nothing.
    const result = isJudged(tester, developer, testers) ? resultOf(developer, testers, i) ?? tagOf(tester) : undefined
    const rounds = roundsTried(developer, testers)
    const own = rounds.findLast(round => round.tester === tester) ?? { round: roundOf(developer, testers, i), tester, tag: result ?? { kind: 'trying' } }
    return { developer, ...(result ? { result } : {}), rounds: rounds.map(one => (one.round === own.round ? own : one)), own }
  }
  return undefined
}
