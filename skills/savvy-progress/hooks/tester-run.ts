// The wait for a tester: a worker's report is held while one tries the work, and goes back or through by what it answers.
// What it asks of the session comes in as a port; the rules are in `tester.ts`.
import type { TesterAnswer, TesterRun, Trial, TrialOutcome } from '../types'
import type { Changes } from './changes'
import { answered, handedIn, judged, keyFrom, keyPathOf, lostKeyLines, notTried, promptOf, runKeyOf, stepAfter, TESTER_MAX_MS } from './tester'
import type { HandIn, Key, KeyFault } from './tester'

export type TesterPort = {
  now: () => Promise<number>
  /** Hands over the worker's trial as it stands and its changes so far, and keeps the trial that comes back, when one does. */
  move: (change: (trial: Trial | undefined, changes: Changes) => HandIn | undefined) => Promise<HandIn | undefined>
  /** The text of the key, or undefined where there is none; it rejects for one that is there and cannot be read. */
  readKey: (path: string) => Promise<string | undefined>
  /** Why no tester can start now, in words. */
  obstacle: () => Promise<string | undefined>
  start: (prompt: string, run: TesterRun) => Promise<{ id: string } | { refused: string }>
  /** The tester's answer as soon as it is there; undefined when it has none within the time one wait can last, or within `most`. */
  wait: (testerId: string, most: number) => Promise<TesterAnswer | undefined>
  isAtWork: (testerId: string) => Promise<boolean>
  stop: (testerId: string) => Promise<void>
}

type Start = ReturnType<TesterPort['start']>
/** Runs one hand-in of a worker; what that starts goes through `once`. */
export type DuringHandIn = <T>(workerId: string, handIn: (once: (run: TesterRun, start: () => Start) => Start) => Promise<T>) => Promise<T>

/** One start for each run while a hand-in of its worker is under way: a second one finds that of the first, also when it asks
 * once that one is over. */
export const sharedStarts = (): DuringHandIn => {
  const underWay = new Map<string, { handIns: number; starts: Map<string, Start> }>()
  return async (workerId, handIn) => {
    const own = underWay.get(workerId) ?? { handIns: 0, starts: new Map<string, Start>() }
    underWay.set(workerId, own)
    own.handIns++
    try {
      return await handIn((run, start) => {
        const key = runKeyOf(run)
        const starting = own.starts.get(key) ?? start()
        own.starts.set(key, starting)
        return starting
      })
    } finally {
      own.handIns--
      if (!own.handIns) underWay.delete(workerId)
    }
  }
}

type Ending = TesterAnswer | 'late' | 'lost'

const endingOf = async (port: TesterPort, testerId: string, startedAt: number): Promise<Ending> => {
  // Its report and the end of its run come one after the other: only one gone since the wait before has no answer to give.
  let wasGone = false
  const timeLeft = async (): Promise<number> => Math.max(0, startedAt + TESTER_MAX_MS - await port.now())
  for (;;) {
    const answer = await port.wait(testerId, await timeLeft())
    if (answer) return answer
    if (!await timeLeft()) {
      await port.stop(testerId)
      return 'late'
    }
    const isGone = !await port.isAtWork(testerId)
    if (isGone && wasGone) return 'lost'
    wasGone = isGone
  }
}

const isEnding = (ending: Ending): ending is 'late' | 'lost' => ending === 'late' || ending === 'lost'

type KeyReading = { key?: Key; lost?: number; fault?: KeyFault }

// An unproven tester is not to be believed: a key that is there but tells nothing is not the same as none.
const keyOf = async (port: TesterPort, path: string): Promise<KeyReading> => {
  let text: string | undefined
  try {
    text = await port.readKey(path)
  } catch { return { fault: 'keyUnreadable' } }
  if (text === undefined || !text.trim()) return {}
  const key = keyFrom(text)
  return key.size ? { key, lost: lostKeyLines(text) } : { fault: 'keyNotUnderstood' }
}

/** What comes of a report handed in with the test brief at `brief`; undefined when its worker is no longer there. `isDisputed`:
 * the report says that the defects it was sent back with are not real. */
export const triedReport = async (port: TesterPort, brief: string, isDisputed = false): Promise<TrialOutcome | undefined> => {
  const at = await port.now()
  let next = await port.move((trial, changes) => handedIn(trial, changes, at, isDisputed))
  while (next && next.kind !== 'settled') next = await afterTester(port, brief, next.kind, next.run)
  return next?.outcome
}

const afterTester = async (port: TesterPort, brief: string, kind: 'due' | 'open', run: TesterRun): Promise<HandIn | undefined> => {
  const settle = (...reason: [why: 'late' | 'lost' | 'notStarted' | KeyFault, said?: string]) =>
    port.move(trial => stepAfter(trial, run, open => notTried(open, ...reason)))
  const obstacle = kind === 'due' ? await port.obstacle() : undefined
  if (obstacle) return settle('notStarted', obstacle)
  const keyPath = keyPathOf(brief)
  const { key, lost, fault } = await keyOf(port, keyPath)
  if (fault && run.testerId === undefined) return settle(fault, keyPath)
  // An open one with no name yet was being started when this copy of the module took over: the same call finds it.
  const started = run.testerId === undefined ? await port.start(promptOf(brief, !!key?.size), run) : { id: run.testerId }
  if ('refused' in started) return settle('notStarted', started.refused)
  let ending: Ending = 'lost'
  try {
    ending = await endingOf(port, started.id, run.startedAt)
  } catch {
    // Nobody can wait for it any more, so nobody would read what it finds.
    await port.stop(started.id)
  }
  if (isEnding(ending)) return settle(ending)
  const at = await port.now()
  // A tester already at work when its key broke: what it says cannot be held against anything.
  const judgement = fault ? { kind: 'noVerdict', why: fault, said: keyPath } as const : judged(ending, key)
  return port.move((trial, changes) => stepAfter(trial, run, open => answered(open, judgement, changes, at, lost)))
}
