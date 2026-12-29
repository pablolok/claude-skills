import { expect, test } from 'claude-code/testing'

import { entryIn, registerFile } from './backlog'
import { REGISTER_CASES } from './register-cases.fixture'

for (const { name, config, register, id, entry } of REGISTER_CASES) {
  test(`shared case: ${name}`, () => {
    const file = registerFile(config === null ? undefined : JSON.stringify(config))
    expect(file && entryIn(register, id, file)).toEqual(entry ?? undefined)
  })
}

test('with no config the register is where the backlog skill puts it', () => {
  expect(registerFile(undefined)).toEqual({ path: 'docs/implementations/BACKLOG.md', spentName: 'Spent' })
})

test('the config moves the register, its slashes in either direction', () => {
  expect(registerFile('{"docsDir":"docs\\\\work/"}')).toEqual({ path: 'docs/work/BACKLOG.md', spentName: 'Spent' })
  expect(registerFile('{"docsDir":"docs/../work"}')?.path).toBe('docs/../work/BACKLOG.md')
})

for (const docsDir of ['../other', 'docs/../../other', '/etc', '\\\\server\\share', 'C:/other', 'c:other']) {
  test(`a docsDir that leaves the project is refused: ${docsDir}`, () => {
    expect(registerFile(JSON.stringify({ docsDir }))).toBeUndefined()
  })
}

for (const [name, text] of [['no JSON', '{'], ['no object', '[]'], ['a docsDir that is no text', '{"docsDir":7}'], ['an empty docsDir', '{"docsDir":" "}'],
  ['field names that are no object', '{"fieldNames":"Speso"}'], ['a field name that is no text', '{"fieldNames":{"Spent":7}}']] as const) {
  test(`a config that cannot be trusted gives no register: ${name}`, () => {
    expect(registerFile(text)).toBeUndefined()
  })
}
