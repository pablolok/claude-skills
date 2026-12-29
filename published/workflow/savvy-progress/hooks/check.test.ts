import { expect, test } from 'claude-code/testing'
import { isChange, isCheckRun, startFailure } from './check'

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

// The outputs below are what the tools and the package runners print, the exit code on the first line.
const NOT_FOUND = '/usr/bin/bash: line 1: nosuch: command not found'
const PWSH = "The term 'nosuch' is not recognized as a name of a cmdlet, function, script file, or executable program."
const PWSH_HINT = 'Check the spelling of the name, or if a path was included, verify that the path is correct and try again.'

const CANNOT_START: Record<string, { check: string; output: string; reason: string }> = {
  'no such command in Bash': { check: 'nosuch --all', output: `Exit code 127\n${NOT_FOUND}`, reason: NOT_FOUND },
  'the stored form of the error': { check: 'nosuch', output: `Error: Exit code 127\r\n${NOT_FOUND}\r\n`, reason: NOT_FOUND },
  'output of a command before the check': { check: 'nosuch', output: `Exit code 127\nready\n${NOT_FOUND}`, reason: NOT_FOUND },
  'a note of the tool after the output': { check: 'nosuch', output: `Exit code 127\n${NOT_FOUND}\nShell cwd was reset to /work`, reason: NOT_FOUND },
  'a path whose backslashes Bash took away': { check: 'C:\\apps\\check.cmd --all', output: 'Exit code 127\n/usr/bin/bash: line 1: C:appscheck.cmd: command not found', reason: '/usr/bin/bash: line 1: C:appscheck.cmd: command not found' },
  'a quoted path with a space': { check: '"/opt/my tools/run" --all', output: 'Exit code 127\n/bin/bash: line 1: /opt/my tools/run: No such file or directory', reason: '/bin/bash: line 1: /opt/my tools/run: No such file or directory' },
  'a script that is not there': { check: 'bash nosuch.sh', output: 'Exit code 127\nbash: nosuch.sh: No such file or directory', reason: 'bash: nosuch.sh: No such file or directory' },
  'a file that cannot be executed': { check: './check.sh', output: 'Exit code 126\n/usr/bin/bash: line 1: ./check.sh: Permission denied', reason: '/usr/bin/bash: line 1: ./check.sh: Permission denied' },
  'no such command under a time limit': { check: 'timeout 60 nosuch', output: "Exit code 127\ntimeout: failed to run command 'nosuch': No such file or directory", reason: "timeout: failed to run command 'nosuch': No such file or directory" },
  'no such command in zsh': { check: 'cd app && CI=1 nosuch', output: 'Exit code 127\n(eval):1: command not found: nosuch', reason: '(eval):1: command not found: nosuch' },
  'no such command in a shell that does not say its own name': { check, output: 'Exit code 127\nnpm: command not found', reason: 'npm: command not found' },
  'no such command in PowerShell': { check: 'nosuch --all', output: `Exit code 1\nnosuch: ${PWSH}\n${PWSH_HINT}`, reason: PWSH.slice(0, -1) },
  'no such command on a later line in PowerShell': { check: 'nosuch --all', output: `Exit code 1\nnosuch: \nLine |\n   2 |  nosuch --all\n     |  ~~~~~~\n     | ${PWSH}\n${PWSH_HINT}`, reason: PWSH.slice(0, -1) },
  'no such command in Windows PowerShell': { check: 'nosuch', output: `Exit code 1\nnosuch : The term 'nosuch' is not recognized as the name of a cmdlet, function, script file, or operable \nprogram. ${PWSH_HINT}\nAt line:1 char:1`, reason: "The term 'nosuch' is not recognized as the name of a cmdlet, function, script file, or operable program" },
  'no such command in a PowerShell of another language': { check: '& "C:\\no dir\\x.exe" --all', output: "Exit code 1\n&: Il termine 'C:\\no dir\\x.exe' non è riconosciuto come nome di un cmdlet, di una funzione, di un file di script o di un programma eseguibile.", reason: "Il termine 'C:\\no dir\\x.exe' non è riconosciuto come nome di un cmdlet, di una funzione, di un file di script o di un programma eseguibile" },
  'no such command for cmd': { check: 'nosuch --all', output: "Exit code 9009\n'nosuch' is not recognized as an internal or external command,\noperable program or batch file.", reason: "'nosuch' is not recognized as an internal or external command," },
  'no such script in npm': { check: 'cd app && npm run nope', output: 'Exit code 1\nnpm error Missing script: "nope"\nnpm error\nnpm error To see a list of scripts, run:', reason: 'npm error Missing script: "nope"' },
  'no such script in npm after its own warning': { check: 'npm test', output: 'Exit code 1\nnpm warn Unknown project config "x".\nnpm error Missing script: "test"', reason: 'npm error Missing script: "test"' },
  'no such script in an older npm': { check: 'npm run nope', output: 'Exit code 1\nnpm ERR! missing script: nope', reason: 'npm ERR! missing script: nope' },
  'no such npm command': { check: 'npm nope', output: 'Exit code 1\nUnknown command: "nope"\n\nTo see a list of supported npm commands, run:', reason: 'Unknown command: "nope"' },
  'no such script in pnpm': { check: 'pnpm run nope', output: 'Exit code 1\n\u2009ERR_PNPM_NO_SCRIPT\u2009 Missing script: nope\n\nCommand "nope" not found.', reason: 'ERR_PNPM_NO_SCRIPT Missing script: nope' },
  'no such script in yarn': { check: 'yarn nope', output: 'Exit code 1\nyarn run v1.22.22\nwarning package.json: No license field\nerror Command "nope" not found.', reason: 'error Command "nope" not found.' },
  'no such script in a later yarn': { check: 'yarn nope', output: `Exit code 1\n\u001b[31m\u001b[1mUsage Error\u001b[22m\u001b[39m: Couldn't find a script named "nope".`, reason: `Usage Error: Couldn't find a script named "nope".` },
  'no such script in bun': { check: 'bun run nope', output: 'Exit code 1\nerror: Script not found "nope"', reason: 'error: Script not found "nope"' },
}
for (const [name, { check: own, output, reason }] of Object.entries(CANNOT_START)) {
  test(`the check could not start: ${name}`, () => {
    expect(startFailure(own, output)).toBe(reason)
  })
}

const ORDINARY: Record<string, { check: string; output: string }> = {
  'a failing test': { check, output: 'Exit code 1\n> app@1.0.0 test\n> jest\n\n1 failed' },
  'a compile error': { check: 'npx tsc', output: "Exit code 2\nsrc/a.ts(1,1): error TS2304: Cannot find name 'x'." },
  'a module missing from the code': { check: 'node check.js', output: "Exit code 1\nnode:internal/modules/cjs/loader:1459\n  throw err;\nError: Cannot find module './orders'" },
  'a test that prints "command not found"': { check, output: 'Exit code 1\ncommand not found\nbash: line 1: npm: command not found' },
  'a test that ends with 127 for a reason of its own': { check: 'ffmpeg -i a.mp4 b.mp4', output: 'Exit code 127\nError opening input: Function not implemented\nError opening input files.' },
  'the 127 of a tool the script runs': { check, output: 'Exit code 127\n> app@1.0.0 test\n> jest\n\nsh: 1: jest: not found' },
  'the 127 of a tool that is only an argument of the check': { check: 'npm run jest', output: 'Exit code 127\n> app@1.0.0 jest\n> jest\n\nsh: 1: jest: not found' },
  'the 127 of a command inside the script': { check: 'bash nested.sh', output: 'Exit code 127\nready\nnested.sh: line 2: nosuch: command not found' },
  'the 127 of a command before the check': { check, output: 'Exit code 127\n/usr/bin/bash: line 1: nosuch: command not found' },
  'a 127 with nothing printed': { check, output: 'Exit code 127\n\n\n(Bash returned no output)' },
  'the shell complaint in the middle of a 127': { check: 'nosuch', output: `Exit code 127\n${NOT_FOUND}\n1 failed` },
  'a cmd complaint about another command': { check: '.\\check.cmd', output: "Exit code 9009\n'nosuch' is not recognized as an internal or external command,\noperable program or batch file." },
  'a PowerShell complaint printed by a test': { check: 'nosuch', output: `Exit code 1\n1 failed\nnosuch: ${PWSH}` },
  'a PowerShell complaint about another command': { check, output: `Exit code 1\nnosuch: ${PWSH}` },
  'a missing script printed by a test': { check: 'npm run nope', output: 'Exit code 1\n> app@1.0.0 nope\nnpm error Missing script: "nope"' },
  'a script the check runs that has no script of its own': { check: 'yarn check', output: `Exit code 1\nUsage Error: Couldn't find a script named "nope".` },
  'a missing script of a runner the check starts': { check: 'make test', output: 'Exit code 2\nnpm error Missing script: "test"' },
  'an error with no output': { check, output: '' },
}
for (const [name, { check: own, output }] of Object.entries(ORDINARY)) {
  test(`an ordinary failure: ${name}`, () => {
    expect(startFailure(own, output)).toBeUndefined()
  })
}

test('the reason is one line, cut when it is long', () => {
  const long = `./${'a'.repeat(300)}`
  const reason = startFailure(long, `Exit code 127\n/usr/bin/bash: line 1: ${long}: No such file or directory`) ?? ''
  expect(reason).toHaveLength(160)
  expect(reason).toMatch(/^\/usr\/bin\/bash: line 1: \.\/a+…$/)
})
