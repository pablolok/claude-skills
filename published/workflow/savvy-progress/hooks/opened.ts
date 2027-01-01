// The way through the cards: what a press opens, and what Back returns to.
import type { CardRun, Opened, OpenedCard } from '../types'

const runOf = ({ worker, startedAt }: CardRun): CardRun => ({ worker, ...(startedAt === undefined ? {} : { startedAt }) })

/** The card of a run, pressed from `here`, which is null for the list or the circuit. A card already on the way is gone
 * back to, so that pressing a worker and its tester in turn makes the way no longer. */
export const cardFrom = (here: Opened | null, pressed: CardRun): Omit<OpenedCard, 'at' | 'origin'> => {
  const card = { kind: 'worker', ...runOf(pressed) } as const
  if (here?.kind !== 'worker') return { ...card, from: here && 'gantt' }
  const way = [...here.via ?? [], runOf(here)]
  const at = way.findIndex(({ worker, startedAt }) => worker === pressed.worker && startedAt === pressed.startedAt)
  const via = at < 0 ? way : way.slice(0, at)
  return { ...card, from: here.from, ...(via.length ? { via } : {}) }
}

/** The pictures of what was decided of the task of a card. */
export const picturesFrom = ({ origin: _, ...card }: OpenedCard): Omit<Extract<Opened, { kind: 'pictures' }>, 'at'> => ({ kind: 'pictures', card: { ...card, at: 0 } })

/** What Back returns to; null for the list or the circuit. */
export const backFrom = (here: Opened | null): Opened | null => {
  if (here?.kind === 'pictures') return here.card
  if (here?.kind !== 'worker') return null
  const { from, via = [] } = here
  const last = via.at(-1)
  if (!last) return from && { kind: 'gantt', at: 0 }
  return { kind: 'worker', ...last, from, ...(via.length > 1 ? { via: via.slice(0, -1) } : {}), at: 0 }
}
