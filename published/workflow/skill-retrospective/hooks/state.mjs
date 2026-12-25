/**
 * Where the project is, and where the retrospective keeps its state (`.claude/.state/`).
 *
 * The project is `CLAUDE_PROJECT_DIR`, which the harness sets for every hook (tests point it at a temporary folder),
 * and nothing else. `process.cwd()` is NOT the project: the shell the model works in drifts into subfolders. Nor is
 * the hooks' own folder: they run from the plugin, installed in the user's plugin cache, far from any project.
 * Without `CLAUDE_PROJECT_DIR` there is no project: both hooks do nothing and write no state anywhere (fail-open).
 *
 * Codex sets no such variable: it hands the session's folder in the event (`cwd`). Its hook command says so with
 * `--codex`, and the project is then the git work tree of that folder (`codexEnv`), never guessed otherwise.
 *
 * The state folder ignores itself (a `.gitignore` holding `*`), so the skill never has to edit the project's own
 * `.gitignore`: the state is per machine and never belongs in git.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

/** The last retrospective's commit; the skill writes it. */
export const MARK = "last-retrospective";
/** The skills used since then, one per line; the skill empties it. */
export const USED = "skills-used.txt";

/** The project root: `CLAUDE_PROJECT_DIR`, or `undefined` when the harness did not set it. */
export function projectRoot(env = process.env) {
  return env.CLAUDE_PROJECT_DIR || undefined;
}

/** The flag the Codex plugin's hook command passes. */
export const CODEX_FLAG = "--codex";

/**
 * The hook's environment under Codex: `CLAUDE_PROJECT_DIR` set to the git work tree of the event's `cwd`, or unset
 * when there is none. A Codex run started from inside a Claude Code session (`CLAUDECODE`) is a worker of that session,
 * whose own hook watches the same project: it gets no project, so the retrospective is never asked for twice.
 */
export function codexEnv(event, env = process.env) {
  const { CLAUDE_PROJECT_DIR: _inherited, ...rest } = env;
  if (env.CLAUDECODE || typeof event?.cwd !== "string" || !event.cwd) return rest;
  try {
    const root = execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd: event.cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    // git prints forward slashes on Windows too: the project is handed on in the platform's own form.
    return root ? { ...rest, CLAUDE_PROJECT_DIR: resolve(root) } : rest;
  } catch {
    return rest; // not a git work tree: no project
  }
}

/**
 * The state folder, created on first use together with the `.gitignore` that keeps it out of git; `null`, with
 * nothing created, when there is no project.
 */
export function stateDir(env = process.env) {
  const root = projectRoot(env);
  if (!root) return null;
  const dir = join(root, ".claude", ".state");
  mkdirSync(dir, { recursive: true });
  const ignore = join(dir, ".gitignore");
  if (!existsSync(ignore)) writeFileSync(ignore, "*\n");
  return dir;
}
