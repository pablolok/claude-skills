import { expect, test } from 'claude-code/testing'
import { OUTCOME_CASES, SEARCH_CASES } from './outcome-cases.fixture'
import { isNoMatchSearch, redTests } from './outcome'

for (const { name, command, output, red } of OUTCOME_CASES) {
  test(`test summary: ${name}`, () => {
    expect(redTests(command, output)).toBe(red)
  })
}

for (const { name, command, output, code, passed } of SEARCH_CASES) {
  test(`search exit: ${name}`, () => {
    expect(isNoMatchSearch(command, output, code)).toBe(passed)
  })
}
