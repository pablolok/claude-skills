import { expect, test } from 'claude-code/testing'

import { commandName } from './shell'

const NAMES: Record<string, [command: string, name: string][]> = {
  'the program stays when its arguments are quoted or substituted': [
    ['git commit -m "fix(x): y"', 'git commit'],
    ['bun test "a (1).ts"', 'bun test'],
    ['echo $(printf hidden; secret)', 'echo'],
    ['curl -H "Authorization: hidden" https://example.com', 'curl'],
    ['git commit -m "$(cat <<\'EOF\'\nit\'s (hidden); "secret"\nEOF\n)"', 'git commit'],
    ['node app.js `cat hidden; secret`', 'node'],
  ],
  'a quoted path is a program': [
    ['"C:/Program Files/Git/bin/git.exe" status', 'git status'],
    ['& "C:/x/python.exe" -m pytest', 'python'],
    ['C:\\tools\\node.exe x.js', 'node'],
    ['"$TOOLS/bin/python" x.py', 'python'],
  ],
  'the last command that does something wins over the ones that only print, move or filter': [
    ['cd "$(pwd)" && npm test', 'npm test'],
    ['npm test; echo $?', 'npm test'],
    ['npm test | tail -5', 'npm test'],
    ['npm test 2>&1 | grep -c "x" | head -1', 'npm test'],
    ['npm run build && npm test', 'npm test'],
    ['grep -rn hidden . | head -3; echo done', 'grep'],
    ['cd app', 'cd'],
  ],
  'a redirection is no part of the command': [
    ['npm test > out.log 2>&1', 'npm test'],
    ['npm test &> hidden', 'npm test'],
    ['> hidden npm test', 'npm test'],
    ['npm test 2>/dev/null || true', 'npm test'],
    ['sort <(printf hidden) <<< secret', 'sort'],
  ],
  'groups, loops, conditions and cases are read inside': [
    ['(cd app && npm test)', 'npm test'],
    ['for f in a b; do cat $f; done', 'cat'],
    ['for f in hidden secret\ndo\n  npm test\ndone | tail -1', 'npm test'],
    ['if [ -f hidden ]; then npm test; else echo secret; fi', 'npm test'],
    ['while read hidden; do git add x; done < secret', 'git add'],
    ['case "$1" in hidden) npm test;; secret) echo no;; esac', 'npm test'],
    ['echo "$(case $1 in hidden) printf x;; esac) secret; hidden"', 'echo'],
    ['{ npm test; }', 'npm test'],
    ['run() { npm test "$1"; }; run hidden', 'npm test'],
    ['((hidden = 5)); echo x', 'echo'],
  ],
  'a program that runs another gives its name': [
    ['timeout 60 bun test', 'bun test'],
    ['timeout -s KILL -k 5 60 bun test', 'bun test'],
    ['sudo -nu hidden npm test', 'npm test'],
    ['env -u HIDDEN X=y npm test', 'npm test'],
    ['ls | xargs -I{} -n 1 rm {}', 'rm'],
    ['bash -lc "cd app && npm test"', 'npm test'],
    ['"C:\\Program Files\\PowerShell\\7\\pwsh.exe" -NoProfile -Command \'git status\'', 'git status'],
    ['cmd /c npm test', 'npm test'],
    ['bash deploy.sh hidden', 'bash'],
  ],
  'an option that takes a value is stepped over, an unknown one ends the name': [
    ['git -C hidden status', 'git status'],
    ['git -c user.name=hidden commit', 'git commit'],
    ['git --unknown hidden', 'git'],
    ['sudo --unknown hidden', 'sudo'],
    ['claude -p hidden', 'claude'],
    ['npm --prefix hidden run build', 'npm run'],
  ],
  'an assignment gives neither its name nor its value': [
    ['TOKEN=hidden npm test', 'npm test'],
    ['TOKEN="hidden secret" npm test', 'npm test'],
    ['TOKEN=hidden', ''],
    ['out=$(npm test); echo "$out"', 'npm test'],
    ['n=$((hidden + 1))', ''],
    ['list=(hidden secret); npm test', 'npm test'],
    ["$token = 'hidden'", ''],
    ['$out = npm test', 'npm test'],
    ["$headers = @{\n  Authorization = 'hidden'\n  secret = 1\n}\ncurl x", 'curl'],
  ],
  'the body of a heredoc or a here-string is no command': [
    ['cat <<EOF\nhidden; secret\nEOF\nTOKEN=abc bun test src/a.ts', 'bun test'],
    ["python - <<'EOF'\nhidden = \"it's\"\n  EOF\nsecret\nEOF", 'python'],
    ['cat <<-EOF > hidden\n\tsecret\n\tEOF\nnpm test', 'npm test'],
    ["@'\nhidden\nsecret\n'@ | git apply", 'git apply'],
    ['cat <<EOF\nhidden; secret', 'cat'],
  ],
  'a line that cannot be read has no name': [
    ['npm test "hidden', ''],
    ["npm test 'hidden; secret", ''],
    ['echo "a" "b; secret', ''],
    ['echo ${VALUE:-one;secret}', ''],
    ['echo "$(@\'\nhidden', ''],
    ['"$RUNNER" hidden', ''],
    ['"hidden secret"', ''],
    ["'hidden' | clip", 'clip'],
    ['', ''],
  ],
  'comments, continued lines and escapes are read as the shell does': [
    ['echo safe # hidden; secret', 'echo'],
    ['# hidden\nnpm test', 'npm test'],
    ['npm test \\\n  hidden', 'npm test'],
    ['npm test `\n  hidden', 'npm test'],
    ['echo one\\; secret', 'echo'],
    ['find . -name "*.hidden" -exec rm {} \\;', 'find'],
    ['Write-Host "a`"b; secret"', 'Write-Host'],
  ],
}

for (const [behaviour, cases] of Object.entries(NAMES)) test(behaviour, () => {
  for (const [command, name] of cases) expect([command, commandName(command)]).toEqual([command, name])
})
