// A ruling as the drawings tell it: its word, its color and what is written beside it, the same on the tile, in the cards and over the pictures.
import type { Ruling } from '../types'
import type { Ruled } from './ruling'
import { BOARD_COLOR, COLOR, YES_COLOR } from './sketch'

type Outcome = Ruling['outcome']

export type RuledWords = {
  outcomes: Readonly<Record<Outcome, string>>
  redoneIn: (task: number) => string
  /** In the place of `kept`, where the tester passed the work: nobody is gone against. */
  accepted: string
  /** Who decides. */
  by: string
  left: string
  open: string
  pictures: (count: number) => string
  /** Under a picture whose file is another one now. */
  changedSince: string
}

export const RULED_WORDS: Readonly<Record<'en' | 'it', RuledWords>> = {
  en: { outcomes: { redone: 'redone', kept: 'kept', waits: 'waits for you', approved: 'approved by you' }, redoneIn: n => `redone in ${n}`, accepted: 'accepted', by: 'Orchestrator', left: 'Left',
    open: 'open', pictures: n => `${n} ${n === 1 ? 'picture' : 'pictures'}`, changedSince: 'The file has changed since the decision.' },
  it: { outcomes: { redone: 'rifatto', kept: 'tenuto', waits: 'aspetta te', approved: 'approvato da te' }, redoneIn: n => `rifatto nel ${n}`, accepted: 'accettato', by: 'Orchestratore', left: 'Resta',
    open: 'apri', pictures: n => `${n} ${n === 1 ? 'immagine' : 'immagini'}`, changedSince: 'Il file è cambiato dopo la decisione.' },
}

// Red stays for what nobody has decided.
const OUTCOME_COLOR: Readonly<Record<Outcome, string>> = { redone: BOARD_COLOR.quiet, kept: COLOR.model, waits: YES_COLOR, approved: BOARD_COLOR.done }

export type RuledTag = { word: string; color: string }

/** `isPassed`: the tester passed the work. */
export const ruledTag = ({ ruling: { outcome }, redoneIn }: Ruled, isPassed: boolean, words: RuledWords): RuledTag =>
  outcome === 'kept' && isPassed ? { word: words.accepted, color: BOARD_COLOR.done }
    : { word: outcome === 'redone' && redoneIn !== undefined ? words.redoneIn(redoneIn) : words.outcomes[outcome], color: OUTCOME_COLOR[outcome] }
