import { expect, test } from 'claude-code/testing'

import type { RulingPicture } from '../types'
import { leftOutLine, picturesSeen, picturesShown } from './ruling-pictures'
import type { PictureFiles } from './ruling-pictures'

const MIB = 1024 * 1024
const sideBytes = (side: number): number[] => [side >>> 24, (side >>> 16) & 255, (side >>> 8) & 255, side & 255]
const png = (w: number, h: number): string => btoa(String.fromCharCode(137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, ...sideBytes(w), ...sideBytes(h)))

type File = { head?: string; whole?: string; size?: number; kind?: string; mtimeMs?: number }
/** The files there are, and how many bytes of each were asked for. */
const holding = (files: Record<string, File>) => {
  const asked: [string, number][] = []
  const fileOf = (path: string): File => {
    const file = files[path]
    if (!file) throw new Error('ENOENT')
    return file
  }
  const port: PictureFiles = {
    stat: async path => { const { kind = 'file', size = 1000, mtimeMs = 5 } = fileOf(path); return { kind, size, mtimeMs } },
    head: async (path, length) => { asked.push([path, length]); return fileOf(path).head ?? png(800, 600) },
  }
  return { port, asked }
}

test('a PNG is shown with its words and the time of its file, and only its header is read', async () => {
  const { port, asked } = holding({ 'C:/shots/a.png': { mtimeMs: 77 }, '/shots/b.png': {} })
  expect(await picturesShown([{ file: ' C:/shots/a.png ', says: ' the page ' }, { file: '/shots/b.png', says: '' }], port)).toEqual({
    pictures: [{ file: 'C:/shots/a.png', says: 'the page', modifiedAt: 77 }, { file: '/shots/b.png', modifiedAt: 5 }], leftOut: [] })
  expect(asked).toEqual([['C:/shots/a.png', 24], ['/shots/b.png', 24]])
})

const CASES: [name: string, file: string, held: File | undefined, fault: string][] = [
  ['a relative path', 'shots/a.png', {}, 'notAbsolute'],
  ['no path', ' ', {}, 'noPath'],
  ['a file that is not there', '/a.png', undefined, 'unreadable'],
  ['a folder', '/a.png', { kind: 'dir' }, 'notPng'],
  ['a JPEG named as a PNG', '/a.png', { head: btoa('\xff\xd8\xff\xe0 and then the rest of it') }, 'notPng'],
  ['an empty file', '/a.png', { head: '', size: 0 }, 'notPng'],
  ['a header cut short', '/a.png', { head: btoa(atob(png(8, 8)).slice(0, 20)) }, 'notPng'],
  ['a PNG with no width', '/a.png', { head: png(0, 600) }, 'notPng'],
  ['one too wide', '/a.png', { head: png(4097, 600) }, 'tooWide'],
  ['one too tall', '/a.png', { head: png(800, 70_000) }, 'tooWide'],
  ['one over 2 MiB', '/a.png', { size: 2 * MIB + 1 }, 'tooLarge'],
]
for (const [name, file, held, fault] of CASES) test(`${name} is left out, and the picture after it is shown`, async () => {
  const { port } = holding({ ...(held ? { [file]: held } : {}), '/good.png': {} })
  expect(await picturesShown([{ file }, { file: '/good.png' }], port)).toEqual({
    pictures: [{ file: '/good.png', modifiedAt: 5 }], leftOut: [{ file: file.trim(), fault }] })
})

test('a PNG of 4096 pixels a side and 2 MiB is still shown', async () => {
  const { port } = holding({ '/a.png': { head: png(4096, 4096), size: 2 * MIB } })
  expect((await picturesShown([{ file: '/a.png' }], port)).leftOut).toEqual([])
})

test('of two that are too large together the second is left out, and a smaller one after it is shown', async () => {
  const { port } = holding({ '/a.png': { size: 1.5 * MIB }, '/b.png': { size: MIB }, '/c.png': { size: .5 * MIB } })
  const { pictures, leftOut } = await picturesShown([{ file: '/a.png' }, { file: '/b.png' }, { file: '/c.png' }], port)
  expect(pictures.map(({ file }) => file)).toEqual(['/a.png', '/c.png'])
  expect(leftOut).toEqual([{ file: '/b.png', fault: 'tooLargeTogether' }])
})

test('four are shown at most, and no file after them is looked at', async () => {
  const names = ['/1.png', '/2.png', '/3.png', '/4.png', '/5.png']
  const { port, asked } = holding(Object.fromEntries(names.map(name => [name, {}])))
  const { pictures, leftOut } = await picturesShown(names.map(file => ({ file })), port)
  expect(pictures).toHaveLength(4)
  expect(leftOut).toEqual([{ file: '/5.png', fault: 'tooMany' }])
  expect(asked).toHaveLength(4)
})

test('what is no list of files is left out as it is', async () => {
  const { port } = holding({})
  expect(await picturesShown('/a.png', port)).toEqual({ pictures: [], leftOut: [{ file: '', fault: 'noPath' }] })
  expect(await picturesShown([null], port)).toEqual({ pictures: [], leftOut: [{ file: '', fault: 'noPath' }] })
  expect(await picturesShown([], port)).toEqual({ pictures: [], leftOut: [] })
})

test('one line says which are left out and why, in both languages, and none when all are shown', () => {
  const leftOut = [{ file: '/a.jpg', fault: 'notPng' }, { file: '', fault: 'noPath' }] as const
  expect(leftOutLine('Orders', leftOut, 'en')).toEqual(['pictures left out of the ruling on "Orders", which holds without them: /a.jpg (not a PNG), (no `file`). To show them make smaller PNG copies, and give the whole ruling again.'])
  expect(leftOutLine('Ordini', leftOut, 'it')).toEqual(['immagini lasciate fuori dalla decisione su "Ordini", che vale anche senza: /a.jpg (non è un PNG), (senza `file`). Per mostrarle fanne copie PNG più piccole, e ridai la decisione intera.'])
  expect(leftOutLine('Orders', [], 'en')).toEqual([])
})

// ---------------------------------------------------------------------------
// Looked at again, with their bytes.

/** A file with that header, and its `size` in bytes. */
const wholeOf = (head = png(800, 600), size = 1000): string => btoa(atob(head).padEnd(size, ' '))

const seenOf = (files: Record<string, File>, pictures: RulingPicture[]) => {
  const { port } = holding(files)
  return picturesSeen(pictures, { ...port, whole: async path => files[path]?.whole ?? wholeOf(files[path]?.head) })
}

test('each picture is given with its bytes and its sides, and says whether its file is another since', async () => {
  expect(await seenOf({ '/a.png': { mtimeMs: 5 }, '/b.png': { head: png(20, 90), mtimeMs: 9 }, '/c.png': {} }, [{ file: '/a.png', says: 'the page', modifiedAt: 5 }, { file: '/b.png', modifiedAt: 5 }, { file: '/c.png' }])).toEqual([
    { file: '/a.png', says: 'the page', png: wholeOf(), width: 800, height: 600, isChanged: false },
    { file: '/b.png', png: wholeOf(png(20, 90)), width: 20, height: 90, isChanged: true },
    { file: '/c.png', png: wholeOf(), width: 800, height: 600, isChanged: false },
  ])
})

test('one gone, no image any more or grown too large says why in its place, and the others are given', async () => {
  const pictures = ['/gone.png', '/text.png', '/large.png', '/good.png'].map(file => ({ file }))
  const seen = await seenOf({ '/text.png': { head: btoa('only some words, as long as a header') }, '/large.png': { size: 3 * MIB }, '/good.png': {} }, pictures)
  expect(seen.map(one => ('fault' in one ? one.fault : one.png))).toEqual(['unreadable', 'notPng', 'tooLarge', wholeOf()])
})

test('a file that goes between the look at its header and its reading is as one gone', async () => {
  const { port } = holding({ '/a.png': {} })
  expect(await picturesSeen([{ file: '/a.png' }], { ...port, whole: async () => { throw new Error('ENOENT') } })).toEqual([{ file: '/a.png', fault: 'unreadable' }])
})

const TURNED: [name: string, whole: string, fault: string][] = [
  ['no PNG any more', btoa('some words, as long as the header of a picture'), 'notPng'],
  ['cut short', btoa(atob(png(8, 8)).slice(0, 20)), 'notPng'],
  ['one with a side too long', wholeOf(png(4097, 600)), 'tooWide'],
  ['one over 2 MiB', wholeOf(png(800, 600), 2 * MIB + 1), 'tooLarge'],
]
for (const [name, whole, fault] of TURNED) test(`a file that is ${name} once read is told by what was read, not by the look before`, async () => {
  expect(await seenOf({ '/a.png': { whole }, '/b.png': {} }, [{ file: '/a.png' }, { file: '/b.png' }])).toMatchObject([{ file: '/a.png', fault }, { file: '/b.png', png: wholeOf() }])
})

test('the sides are those of the bytes read, and the 2 MiB together count what was read', async () => {
  const seen = await seenOf({ '/a.png': { size: 10, whole: wholeOf(png(30, 40), 1.5 * MIB) }, '/b.png': { size: 10, whole: wholeOf(png(8, 8), .5 * MIB + 1) }, '/c.png': { size: 1.9 * MIB, whole: wholeOf(png(8, 8), .5 * MIB) } },
    ['/a.png', '/b.png', '/c.png'].map(file => ({ file })))
  expect(seen[0]).toMatchObject({ width: 30, height: 40 })
  expect(seen.map(one => ('fault' in one ? one.fault : 'shown'))).toEqual(['shown', 'tooLargeTogether', 'shown'])
})
