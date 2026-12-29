#!/usr/bin/env node
/**
 * **What the history of commits says about the entries** — the dashboard's "last touched" and its activity feed.
 *
 * Pure over the text `git log` prints with `LOG_ARGS`; running git is the caller's job. An entry is touched by a
 * commit whose SUBJECT names its id (`BKLG-020 K9: …`) — the convention every commit of a tracked change follows. A
 * subject that names none falls back on the files: the commit is of the one entry whose own documents it changed
 * (`withInferredIds`). An id in the body only is a mention (a related entry, a pointer), kept apart: counted as work,
 * it made one entry's commits the "last activity" of every entry they cited.
 */

/** Separators git cannot print inside a field: unit (fields), record (commits) and, with `-z`, file paths. */
const UNIT = "\x1f";
const RECORD = "\x1e";
const PATH_END = "\0";

/** How many commits the dashboard reads: enough for weeks of work, bounded so a large history stays fast. */
const LOG_LIMIT = 400;

/**
 * The `git` arguments whose output `parseLog` reads: each commit's hash, author date (ISO), subject, body, then the
 * files it changed. The record separator opens a commit, because git prints the files after the format.
 *   -z            paths as they are: without it git quotes and escapes the non-ASCII ones;
 *   --relative    paths from the folder git runs in (the project root, which may be a subfolder of the work tree);
 *   --no-renames  both sides of a move, whatever the user's git config says.
 */
export const LOG_ARGS = Object.freeze([
  "log", `-n${LOG_LIMIT}`, "-z", "--name-only", "--relative", "--no-renames",
  `--format=${RECORD}%H${UNIT}%aI${UNIT}%s${UNIT}%b${UNIT}`,
]);

/** Every id a text names, in order, once each. */
const idsIn = (text) => [...new Set([...String(text).matchAll(/BKLG-(\d+)/g)].map((m) => `BKLG-${m[1].padStart(3, "0")}`))];

/** The paths of a commit's file list; git opens the list with a line break. */
const filesIn = (list) => list.replace(/^\0\n/, "").split(PATH_END).filter(Boolean);

/**
 * The commits of a `git log` output (`LOG_ARGS`), newest first, each with the entries its subject names (`ids`), those
 * only its body mentions (`mentions`) and the files it changed (`files`; none for a merge, as git lists none).
 * @param {string} text
 * @returns {Array<{sha:string, date:string, subject:string, ids:string[], mentions:string[], files:string[]}>}
 */
export function parseLog(text) {
  return String(text)
    .split(RECORD)
    .map((record) => record.replace(/^\s+/, ""))
    .filter(Boolean)
    .map((record) => {
      const [sha, date, subject = "", body = "", files = ""] = record.split(UNIT);
      const ids = idsIn(subject);
      return { sha, date, subject: subject.trim(), ids, mentions: idsIn(body).filter((id) => !ids.includes(id)), files: filesIn(files) };
    })
    .filter((c) => c.sha && c.date);
}

/**
 * The commits with the entry their files point at, where the subject names none: the one entry whose own documents
 * the commit changed. Documents of two or more are a sweep, not work on one, and give none. The files served only to
 * decide it, so they are left out of the result.
 * @param {ReturnType<typeof parseLog>} commits
 * @param {(file:string) => Iterable<string>} ownersOf the ids of the entries a file is a document of
 */
export function withInferredIds(commits, ownersOf) {
  return commits.map(({ files = [], ...commit }) => {
    if (commit.ids.length) return commit;
    const owners = new Set(files.flatMap((file) => [...ownersOf(file)]));
    return owners.size === 1 ? { ...commit, ids: [...owners] } : commit;
  });
}

/**
 * The newest commit of each entry: id → { date, sha, subject }.
 * @param {Array<{sha:string, date:string, subject:string, ids:string[]}>} commits newest first
 */
export function lastTouched(commits) {
  const last = new Map();
  for (const c of commits) {
    for (const id of c.ids) if (!last.has(id)) last.set(id, { date: c.date, sha: c.sha, subject: c.subject });
  }
  return last;
}
