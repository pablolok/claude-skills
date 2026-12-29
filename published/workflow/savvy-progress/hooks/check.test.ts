import { expect, test } from 'claude-code/testing'
import { isChange, isCheckRun } from './check'

const check = 'npm test'

test('a check alone, at the end of a chain, or redirected is recognized', () => {
  for (const command of ['npm   test', 'cd app && npm test', 'echo ok; npm test', 'echo ok\nnpm test', 'echo ok &> out && npm test', 'echo ok 2>&1 && npm test', 'npm test > out 2>&1', 'npm test >> out', 'npm test &> out']) {
    expect(isCheckRun(command, check)).toBe(true)
  }
})

test('a check under a time limit is recognized, with the options of the limit', () => {
  for (const command of ['timeout 60 npm test', 'cd app && timeout 2m npm test 2>&1', 'timeout -k 5 60s npm test', 'timeout --foreground 60 npm test']) {
    expect(isCheckRun(command, check)).toBe(true)
  }
  for (const command of ['timeout npm test', 'timeout 60 npm test --watch', 'timeout 60 npm test | tail', 'timeout 60 echo npm test', 'timeout --preserve-status 60 npm test']) {
    expect(isCheckRun(command, check)).toBe(false)
  }
})

test('a redirection-like string inside a quoted check is part of the command', () => {
  expect(isCheckRun("echo 'hello > file'", "echo 'hello > file'")).toBe(true)
})

test('a check may itself be a chain or include output redirection', () => {
  expect(isCheckRun('cd app && npm test', 'cd app && npm test')).toBe(true)
  expect(isCheckRun('echo start; cd app && npm test > out', 'cd app && npm test')).toBe(true)
  expect(isCheckRun('npm test > out', 'npm test > out')).toBe(true)
})

test('a command before the check can contain supplementary Unicode characters', () => {
  expect(isCheckRun("echo '😀' && npm test > out", check)).toBe(true)
})

test('a check that holds a pipe or an alternative is recognized when it is run as written', () => {
  for (const own of ['npm test | grep pass', 'npm test || node report.js']) {
    expect(isCheckRun(own, own)).toBe(true)
    expect(isCheckRun(`cd app && ${own}`, own)).toBe(true)
    expect(isCheckRun('npm test', own)).toBe(false)
  }
})

test('a backslash closes nothing inside single quotes', () => {
  expect(isCheckRun("ls 'C:\\app\\' && npm test", check)).toBe(true)
})

test('a pipe, alternative, background operator, extra arguments or substring is not a check', () => {
  for (const command of ['npm test | tail', 'false || npm test', 'echo x & npm test', 'npm test --watch', 'echo npm test', 'npm test && echo ok']) {
    expect(isCheckRun(command, check)).toBe(false)
  }
})

test('editing tools are changes', () => {
  for (const tool of ['Edit', 'Write', 'NotebookEdit']) expect(isChange(tool, {})).toBe(true)
})

test('shell commands that can write count as changes', () => {
  for (const command of ['echo a > file', 'echo a > "some file.txt"', 'echo a >> file', 'sed -i s/a/b/ file', 'perl -i -pe x file', 'perl -pi -e x file', 'sed -Ei s/a/b/ file', 'sed -i.bak s/a/b/ file', 'sed --in-place s/a/b/ file', 'echo a | tee file', 'python -', 'python -c x', 'node -e x', 'bun -e x', 'codex exec x', 'git checkout x', 'git -C repo checkout x', "git -C 'some path' checkout x", 'git restore x', 'git reset', 'git apply x', 'git am x', 'git stash', 'git merge x', 'git rebase x', 'git pull', 'git cherry-pick x', 'git revert x', 'git clean -f', 'git mv a b', 'git rm a', 'rm a', 'mv a b', 'cp a b', 'Set-Content a b', 'Out-File a', 'Add-Content a b', 'Remove-Item a', 'Move-Item a b', 'Copy-Item a b']) {
    expect(isChange('Bash', { command })).toBe(true)
  }
  expect(isChange('PowerShell', { command: 'Set-Content a b' })).toBe(true)
})

test('reads, harmless redirects, git bookkeeping and quoted comparisons do not count as changes', () => {
  for (const command of ['cat file', 'echo a > /dev/null', 'echo a > NUL', 'echo a 2>&1', 'echo a > build.log', 'echo a > "build log.log"', 'git add .', 'git commit -m x', 'git push', 'git status', 'git diff', 'git log', 'sed -n 1,5p src/a-i.ts', 'perl -ne print file', 'echo "a => b"', "echo 'a -> b'", 'echo "a >= b"']) {
    expect(isChange('Bash', { command })).toBe(false)
  }
  expect(isChange('Read', { command: 'rm file' })).toBe(false)
})
