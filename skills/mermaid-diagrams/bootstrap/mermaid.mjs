#!/usr/bin/env node
/**
 * Run the `mermaid-diagrams` skill's validator or renderer on this project with one stable command, whatever
 * version of the plugin is installed (the plugin cache path changes with every version). Copy this file into the
 * project (e.g. `scripts/mermaid.mjs`) and commit it; it is the only place the project pins the skill's version.
 *
 *   node scripts/mermaid.mjs check <file.md> [file.md ...]     # check-mermaid.mjs: parse + render under jsdom
 *   node scripts/mermaid.mjs render <diagrams-folder>          # render-svg.mjs: every .mmd to a sibling .svg
 *
 * Other arguments pass through, the exit code is the script's, and the cwd stays the caller's: the scripts resolve
 * mermaid, jsdom and mermaid-cli from the cwd first, then from the skill's own folder.
 *
 * Where the skill comes from, first match wins:
 *   1. MERMAID_SKILL_DIR — a folder holding the skill (check-mermaid.mjs inside);
 *   2. `.claude/skills/mermaid-diagrams` in the project, when the project keeps a copy of the skill there at this
 *      same version;
 *   3. a shallow clone of the skill repo at the pinned tag, cached under CLAUDE_SKILLS_CACHE (default: the user's
 *      `.cache/claude-skills`) — fetched once, then reused offline. A clone has no node_modules: when mermaid or
 *      jsdom resolve neither from the cwd nor from the clone, the skill's own package.json is installed there once
 *      (`bun install`, or `npm install` without bun).
 *
 * Same shape and names as the `backlog` skill's bootstrap/backlog-gate.mjs, on purpose: the two are meant to merge
 * into one generic launcher (a skill name, its published path and its subcommands as the only differences).
 */
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The skill and the version this project uses: change it here to upgrade. */
const SKILL = "mermaid-diagrams";
const VERSION = "1.1.5";
const REPO_URL = "https://github.com/pablolok/claude-skills.git";
const PUBLISHED_PATH = "published/workflow/mermaid-diagrams";
/** What starts its messages. */
const NAME = "mermaid";

/** The subcommands and the skill script each one runs. */
const COMMANDS = { check: "check-mermaid.mjs", render: "render-svg.mjs" };
/** What the scripts import; a cached clone without them gets the skill's package.json installed. */
const DEPENDENCIES = ["mermaid", "jsdom"];
/** What an install needs of the skill. */
const INSTALL_FILES = ["package.json", "bun.lock"];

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

const cacheDir = () => process.env.CLAUDE_SKILLS_CACHE || path.join(homedir(), ".cache", "claude-skills");

/** The skill's folder, fetching the pinned tag once when no local copy matches; `cached` when it is that clone. */
function skillDir(root) {
  if (process.env.MERMAID_SKILL_DIR) return { dir: process.env.MERMAID_SKILL_DIR, cached: false };
  const installed = path.join(root, ".claude", "skills", SKILL);
  if (versionOf(installed) === VERSION) return { dir: installed, cached: false };
  const tag = `${SKILL}@${VERSION}`;
  const cache = cacheDir();
  const clone = path.join(cache, tag);
  const isUsable = (folder) => existsSync(path.join(folder, PUBLISHED_PATH, COMMANDS.check));
  stopOn(keepInCache(cache, clone, isUsable, (fresh) => {
    const r = spawnSync("git", ["-c", "advice.detachedHead=false", "clone", "-q", "--depth", "1", "--branch", tag, REPO_URL, fresh], { stdio: "inherit" });
    return r.status === 0 ? "" : `could not fetch ${tag} from ${REPO_URL} (offline? set MERMAID_SKILL_DIR).`;
  }));
  return { dir: path.join(clone, PUBLISHED_PATH), cached: true };
}

/** True when `name` resolves from one of `roots` — the same lookup the skill's scripts make. */
const resolvable = (name, roots) => roots.some((root) => {
  try {
    createRequire(path.join(root, "package.json")).resolve(name);
    return true;
  } catch {
    return false;
  }
});

/** Install the skill's own dependencies for the cached clone, once: bun when it is on PATH, npm otherwise. Not in the clone
 * itself, where two installs at once break each other: its `node_modules` are moved there whole. */
function installDependencies(dir) {
  const hasModules = (folder) => DEPENDENCIES.every((name) => resolvable(name, [path.dirname(folder)]));
  stopOn(keepInCache(cacheDir(), path.join(dir, "node_modules"), hasModules, (fresh) => {
    const own = path.dirname(fresh);
    for (const file of INSTALL_FILES) if (existsSync(path.join(dir, file))) copyFileSync(path.join(dir, file), path.join(own, file));
    const hasBun = spawnSync("bun", ["--version"], { stdio: "ignore" }).status === 0;
    const tool = hasBun ? "bun" : "npm";
    console.log(`mermaid: installing the skill's dependencies in ${dir} (${tool} install), once.`);
    // npm is npm.cmd on Windows, which spawnSync runs only through a shell.
    const r = spawnSync(tool, ["install"], {
      cwd: own, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], shell: !hasBun && process.platform === "win32",
    });
    if (r.status !== 0) return `${tool} install failed for ${dir}\n${r.stderr ?? r.error ?? ""}`;
    return hasModules(fresh) ? "" : `${tool} install brought no ${DEPENDENCIES.join(" or no ")} for ${dir}`;
  }));
}

const [command, ...args] = process.argv.slice(2);
if (!Object.hasOwn(COMMANDS, command ?? "")) {
  console.error("usage: node mermaid.mjs check <file.md> [file.md ...]\n       node mermaid.mjs render <diagrams-folder>");
  process.exit(2);
}
const { dir, cached } = skillDir(projectRoot());
const script = path.join(dir, COMMANDS[command]);
if (!existsSync(script)) {
  console.error(`mermaid: no ${COMMANDS[command]} in ${dir} (${SKILL}@${VERSION})`);
  process.exit(2);
}
if (cached && !DEPENDENCIES.every((name) => resolvable(name, [process.cwd(), dir]))) installDependencies(dir);
const run = spawnSync(process.execPath, [script, ...args], { stdio: "inherit" });
process.exit(run.status ?? 1);
