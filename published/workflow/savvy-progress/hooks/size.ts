// How much work something holds, in one word: a task as the plan sends it, a backlog entry and its phases as their file
// writes them. Pure.
import type { EntrySize, Size } from '../types'

export const SIZES: readonly Size[] = ['S', 'M', 'L', 'XL']
/** Written in a register for a size that is not known. */
const UNKNOWN = '?'

/** The size of a planned task; undefined for anything else, `?` too. */
export const sizeFrom = (value: unknown): Size | undefined => {
  const word = typeof value === 'string' ? value.trim().toUpperCase() : ''
  return SIZES.find(size => size === word)
}

const entrySizeFrom = (word: string | undefined): EntrySize | undefined => (word === UNKNOWN ? UNKNOWN : sizeFrom(word))

/** The size an entry's `Size` field opens with; a comment may follow it. */
export const sizeOfField = (value: string | undefined): EntrySize | undefined => entrySizeFrom(/^[^\s(—–]+/.exec(value ?? '')?.[0])

/** A phase's text and the size in the brackets that end it. Other brackets are part of the text. */
export const sizedText = (written: string): { text: string; size?: EntrySize } => {
  const suffix = /(?:^|\s)\(([^()]*)\)$/.exec(written)
  const size = entrySizeFrom(suffix?.[1])
  return suffix && size ? { text: written.slice(0, suffix.index).trimEnd(), size } : { text: written }
}
