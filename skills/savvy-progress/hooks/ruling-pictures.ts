// The pictures of a ruling: which of the files named can be shown, by what the app's `Image` draws. Only their first bytes are
// read as the ruling is given; the whole of them when they are looked at. No byte is kept here.
import type { RulingPicture } from '../types'

const PICTURES_MOST = 4
const SIDE_MOST = 4096
const MIB = 1024 * 1024
/** For all the pictures on the screen together, which are those of one ruling. */
const BYTES_MOST = 2 * MIB

/** What is asked of a file. Both reject where it cannot be read. */
export type PictureFiles = {
  stat: (path: string) => Promise<{ kind: string; size: number; mtimeMs: number }>
  /** Its first bytes, in base64. */
  head: (path: string, length: number) => Promise<string>
}

export type Fault = 'noPath' | 'notAbsolute' | 'unreadable' | 'notPng' | 'tooWide' | 'tooLarge' | 'tooLargeTogether' | 'tooMany'
/** `file` as the call has it. */
export type LeftOut = { file: string; fault: Fault }
export type Shown = { pictures: RulingPicture[]; leftOut: LeftOut[] }

// The signature, then the first chunk: its length, its name, the two sides.
const PNG_START = '\x89PNG\r\n\x1a\n\0\0\0\rIHDR'
const SIDE_BYTES = 4
const HEADER_BYTES = PNG_START.length + 2 * SIDE_BYTES

/** The sides a PNG's header gives; undefined for another kind of file. */
const sidesOf = (head: string): number[] | undefined => {
  const bytes = atob(head)
  if (!bytes.startsWith(PNG_START) || bytes.length < HEADER_BYTES) return undefined
  return [PNG_START.length, PNG_START.length + SIDE_BYTES].map(at =>
    [...bytes.slice(at, at + SIDE_BYTES)].reduce((side, byte) => side * 256 + byte.charCodeAt(0), 0))
}

const isAbsolute = (path: string): boolean => /^(?:[a-z]:[\\/]|\/|\\\\)/i.test(path)

type Sides = { width: number; height: number }
type Looked = Sides & { size: number; modifiedAt: number }

/** What the first bytes of a file and its size say of it; `room` is what those before it leave. */
const judged = (head: string | undefined, size: number, room: number): Sides | Fault => {
  const [width = 0, height = 0] = head === undefined ? [] : sidesOf(head) ?? []
  if (!width || !height) return 'notPng'
  if (Math.max(width, height) > SIDE_MOST) return 'tooWide'
  if (size > BYTES_MOST) return 'tooLarge'
  return size > room ? 'tooLargeTogether' : { width, height }
}

const looked = async (file: string, room: number, files: PictureFiles): Promise<Looked | Fault> => {
  if (!file) return 'noPath'
  if (!isAbsolute(file)) return 'notAbsolute'
  try {
    const { kind, size, mtimeMs } = await files.stat(file)
    const found = judged(kind === 'file' ? await files.head(file, HEADER_BYTES) : undefined, size, room)
    return typeof found === 'string' ? found : { ...found, size, modifiedAt: mtimeMs }
  } catch {
    return 'unreadable'
  }
}

const textOf = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/** The pictures of one ruling, in order, and those left out. */
export const picturesShown = async (asked: unknown, files: PictureFiles): Promise<Shown> => {
  const pictures: RulingPicture[] = []
  const leftOut: LeftOut[] = []
  let room = BYTES_MOST
  for (const one of Array.isArray(asked) ? asked as unknown[] : [asked]) {
    const named: { file?: unknown; says?: unknown } = typeof one === 'object' && one !== null ? one : {}
    const [file, says] = [textOf(named.file), textOf(named.says)]
    const found = pictures.length < PICTURES_MOST ? await looked(file, room, files) : 'tooMany'
    if (typeof found === 'string') {
      leftOut.push({ file, fault: found })
      continue
    }
    room -= found.size
    pictures.push({ file, ...(says ? { says } : {}), modifiedAt: found.modifiedAt })
  }
  return { pictures, leftOut }
}

/** A picture as it is when it is looked at: its bytes in base64 and its sides, or why it cannot be shown any more. `isChanged`: its
 * file is another than the one the ruling was given on. */
export type SeenPicture = Pick<RulingPicture, 'file' | 'says'> & ({ png: string; width: number; height: number; isChanged: boolean } | { fault: Fault })

// Base64 writes three bytes in four signs.
const HEAD_SIGNS = HEADER_BYTES / 3 * 4
const sizeOf = (bytes: string): number => bytes.length / 4 * 3 - (/=*$/.exec(bytes)?.[0].length ?? 0)

/** `whole` rejects as the others do. */
type WholeFiles = PictureFiles & { whole: (path: string) => Promise<string> }

// The look before keeps a huge file from being read; what was read is what counts, since the file may be another by then.
const readNow = async (file: string, room: number, files: WholeFiles): Promise<Looked & { png: string } | Fault> => {
  const before = await looked(file, BYTES_MOST, files)
  if (typeof before === 'string') return before
  const png = await files.whole(file).catch(() => undefined)
  if (png === undefined) return 'unreadable'
  const size = sizeOf(png)
  const found = judged(png.slice(0, HEAD_SIGNS), size, room)
  return typeof found === 'string' ? found : { ...found, png, size, modifiedAt: before.modifiedAt }
}

/** The pictures of a ruling with their bytes, in order, each file looked at again. */
export const picturesSeen = async (pictures: readonly RulingPicture[], files: WholeFiles): Promise<SeenPicture[]> => {
  const seen: SeenPicture[] = []
  let room = BYTES_MOST
  for (const { file, says, modifiedAt } of pictures) {
    const named = { file, ...(says === undefined ? {} : { says }) }
    const found = await readNow(file, room, files)
    if (typeof found === 'string') {
      seen.push({ ...named, fault: found })
      continue
    }
    const { png, size, width, height } = found
    room -= size
    seen.push({ ...named, png, width, height, isChanged: modifiedAt !== undefined && found.modifiedAt !== modifiedAt })
  }
  return seen
}

type PictureWords = { gone: string; notShown: (fault: string) => string; faults: Readonly<Record<Fault, string>>; leftOut: (title: string, files: string) => string }

const PICTURE_WORDS: Readonly<Record<'en' | 'it', PictureWords>> = {
  en: {
    gone: 'The file is gone, or cannot be read.', notShown: fault => `It can no longer be shown: ${fault}.`,
    faults: {
      noPath: 'no `file`', notAbsolute: 'not an absolute path', unreadable: 'cannot be read', notPng: 'not a PNG', tooWide: `a side over ${SIDE_MOST} pixels`,
      tooLarge: 'over 2 MiB', tooLargeTogether: 'over 2 MiB with those before it', tooMany: `more than ${PICTURES_MOST}`,
    },
    leftOut: (title, files) => `pictures left out of the ruling on "${title}", which holds without them: ${files}. To show them make smaller PNG copies, and give the whole ruling again.`,
  },
  it: {
    gone: 'Il file non c\'è più, o non si legge.', notShown: fault => `Non si può più mostrare: ${fault}.`,
    faults: {
      noPath: 'senza `file`', notAbsolute: 'percorso non assoluto', unreadable: 'non si legge', notPng: 'non è un PNG', tooWide: `un lato oltre ${SIDE_MOST} pixel`,
      tooLarge: 'oltre 2 MiB', tooLargeTogether: 'oltre 2 MiB con quelle prima', tooMany: `più di ${PICTURES_MOST}`,
    },
    leftOut: (title, files) => `immagini lasciate fuori dalla decisione su "${title}", che vale anche senza: ${files}. Per mostrarle fanne copie PNG più piccole, e ridai la decisione intera.`,
  },
}

/** Which pictures of a ruling are not shown and why, in a line; none when all are. */
export const leftOutLine = (title: string, leftOut: readonly LeftOut[], lang: 'en' | 'it'): string[] => {
  const words = PICTURE_WORDS[lang]
  return leftOut.length ? [words.leftOut(title, leftOut.map(({ file, fault }) => [file, `(${words.faults[fault]})`].filter(Boolean).join(' ')).join(', '))] : []
}

/** Why a picture of a ruling is not there any more, under its path. */
export const faultLine = (fault: Fault, lang: 'en' | 'it'): string => {
  const words = PICTURE_WORDS[lang]
  return fault === 'unreadable' ? words.gone : words.notShown(words.faults[fault])
}
