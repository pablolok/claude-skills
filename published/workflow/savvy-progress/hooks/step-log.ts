import type { AgentRun, RunStep } from '../types'

const STEPS_KEPT = 40
const NOTE_LENGTH = 120

type StepReport = Readonly<{ done: number; total: number; note?: string }>
type StepHistory = Pick<AgentRun, 'stepDone' | 'stepLog'>

/** Apply one report to the snapshot in the updater, using the time of the call even on a retry. */
export const recordStep = (previous: StepHistory, { done, total, note }: StepReport, at: number): readonly RunStep[] | undefined => {
  if (!total) return previous.stepLog
  const history = done < (previous.stepDone ?? 0) ? [] : previous.stepLog ?? []
  const hasOpenStep = done < total
  const steps = history.map(step => step.endedAt === undefined && (!hasOpenStep || step.index !== done) ? { ...step, endedAt: at } : step)
  if (!hasOpenStep) return steps

  const existing = steps.find(step => step.index === done)
  const said = Array.from(note?.trim() ?? '').slice(0, NOTE_LENGTH).join('') || undefined
  const name = existing?.name ?? said
  const latest = said ?? existing?.note
  const startedAt = existing && existing.endedAt === undefined ? existing.startedAt : at
  const current: RunStep = {
    index: done, startedAt,
    ...(name ? { name } : {}), ...(latest && latest !== name ? { note: latest } : {}),
  }
  return [...steps.filter(step => step.index !== done), current].slice(-STEPS_KEPT)
}
