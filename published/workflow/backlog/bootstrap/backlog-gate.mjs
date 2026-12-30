#!/usr/bin/env node
/**
 * Run one of the `backlog` skill's gates on this project from places that have no Claude session: CI, git hooks,
 * package scripts. Copy this file into the project (e.g. `scripts/backlog-gate.mjs`) and commit it; it is the only
 * place the project pins the skill's version.
 *
 *   node scripts/backlog-gate.mjs check-doc-refs
 *   node scripts/backlog-gate.mjs backlog-anchor --all
 *   node scripts/backlog-gate.mjs phase-tables
 *   node scripts/backlog-gate.mjs next-id
 *   node scripts/backlog-gate.mjs backlog-github-sync sync-all --execute
 *
 * Where the skill comes from, first match wins:
 *   1. BACKLOG_SKILL_DIR — a folder holding the skill (its `scripts/` inside);
 *   2. `.claude/skills/backlog` in the project, when the project keeps a copy of the skill there at this same version;
 *   3. a shallow clone of the skill repo at the pinned tag, cached under CLAUDE_SKILLS_CACHE (default: the user's
 *      `.cache/claude-skills`) — fetched once, then reused offline.
 * The gate runs with CLAUDE_PROJECT_DIR set to this project, whatever the cwd.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The skill and the version this project uses: change it here to upgrade. */
const SKILL = "backlog";
const VERSION = "1.17.2";
const REPO_URL = "https://github.com/pablolok/claude-skills.git";
const PUBLISHED_PATH = "published/workflow/backlog";
/** What starts its messages. */
const NAME = "backlog-gate";

const projectRoot = () => {
  try {
    return execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd: path.dirname(fileURLToPath(import.meta.url)), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return process.cwd();
  }
};

const versionOf = (dir) => {
  try {
    return JSON.parse(readFileSync(path.join(dir, "metadata.json"), "utf8")).version;
  } catch {
    return null;
  }
};

// ---------------------------------------------------------------------------
// The shared cache. This part is the same in every launcher of these skills.

const TRIES = 10;
const WAIT_MS = 200;
const pause = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, WAIT_MS);

/** Best effort: what cannot be removed takes room in the cache and stops nothing. */
const discard = (folder) => {
  try {
    rmSync(folder, { recursive: true, force: true });
  } catch {
    // Another program holds a file of it.
  }
};

/** Take what an interrupted run left half made out of `place`, into `aside`. */
function clearPlace(place, aside, isUsable) {
  try {
    mkdirSync(path.dirname(aside), { recursive: true });
    renameSync(place, aside);
    // Another run may have put a good one there just before: moved and not removed, it can go back.
    if (isUsable(aside)) renameSync(aside, place);
  } catch {
    // Refused for a moment, or another run did it first: the next try sees which.
  }
}

/** Rename `fresh` into `place`, or leave there the usable one another run was faster to put. False when neither can be. */
function moveInto(place, fresh, own, isUsable) {
  for (let tried = 0; tried < TRIES; tried += 1) {
    if (isUsable(place)) return true;
    try {
      renameSync(fresh, place);
      return true;
    } catch {
      // Something is there already, or Windows refuses while another program, an antivirus for one, reads the files.
      if (existsSync(place) && !isUsable(place)) clearPlace(place, path.join(own, String(tried), path.basename(place)), isUsable);
    }
    pause();
  }
  return isUsable(place);
}

/** Have at `place`, in the cache, what `make(fresh)` prepares. Several runs can start at once on what none has yet: each
 * prepares it in a folder of its own, then renames it into place. `make` answers what went wrong, "" when nothing did,
 * and so does this. */
function keepInCache(cache, place, isUsable, make) {
  if (isUsable(place)) return "";
  let own;
  let problem;
  try {
    mkdirSync(cache, { recursive: true });
    own = mkdtempSync(path.join(cache, `${SKILL}@${VERSION}-`));
    const fresh = path.join(own, path.basename(place));
    problem = make(fresh);
    if (!problem && !moveInto(place, fresh, own, isUsable)) problem = `could not fill ${place}: another program may hold it. If it is there, remove it and run again.`;
  } catch (error) {
    problem = `cannot write in ${cache} (${error.code ?? error.message})`;
  }
  if (own) discard(own);
  // What went wrong here may have gone well in another run.
  return isUsable(place) ? "" : problem;
}

const stopOn = (problem) => {
  if (!problem) return;
  console.error(`${NAME}: ${problem}`);
  process.exit(2);
};

// ---------------------------------------------------------------------------

/** The skill's folder, fetching the pinned tag once when no local copy matches. */
function skillDir(root) {
  if (process.env.BACKLOG_SKILL_DIR) return process.env.BACKLOG_SKILL_DIR;
  const installed = path.join(root, ".claude", "skills", SKILL);
  if (versionOf(installed) === VERSION) return installed;
  const tag = `${SKILL}@${VERSION}`;
  const cache = process.env.CLAUDE_SKILLS_CACHE || path.join(homedir(), ".cache", "claude-skills");
  const clone = path.join(cache, tag);
  const isUsable = (folder) => existsSync(path.join(folder, PUBLISHED_PATH, "scripts"));
  stopOn(keepInCache(cache, clone, isUsable, (fresh) => {
    const r = spawnSync("git", ["-c", "advice.detachedHead=false", "clone", "-q", "--depth", "1", "--branch", tag, REPO_URL, fresh], { stdio: "inherit" });
    return r.status === 0 ? "" : `could not fetch ${tag} from ${REPO_URL} (offline? set BACKLOG_SKILL_DIR).`;
  }));
  return path.join(clone, PUBLISHED_PATH);
}

const [gate, ...args] = process.argv.slice(2);
if (!gate) {
  console.error("usage: node backlog-gate.mjs <gate> [args]   e.g. check-doc-refs, backlog-anchor --all");
  process.exit(2);
}
const root = projectRoot();
const script = path.join(skillDir(root), "scripts", `${gate.replace(/\.mjs$/, "")}.mjs`);
if (!existsSync(script)) {
  console.error(`backlog-gate: no gate "${gate}" in ${SKILL}@${VERSION}`);
  process.exit(2);
}
const run = spawnSync(process.execPath, [script, ...args], {
  stdio: "inherit", env: { ...process.env, CLAUDE_PROJECT_DIR: root },
});
process.exit(run.status ?? 1);
