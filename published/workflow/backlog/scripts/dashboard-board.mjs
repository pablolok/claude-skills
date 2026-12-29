#!/usr/bin/env node
/**
 * **The dashboard's picture of the register** — where the work stands, what is moving, what comes next.
 *
 * Pure: the two registers' texts, the entries' docs, the project's config and the parsed commits go in; one plain
 * object comes out. Nothing is stored: every request rebuilds it from the register and git, the only sources.
 *
 * Every reading of the register is `register.mjs`'s (where an entry starts, its fields, the history lines) and the
 * Status/Priority words are the project's (`canonicalField`); this module only adds what the dashboard asks of them:
 *
 *   - **phases** — the rows of an entry's phase table (in its card or its own docs) whose state cell opens with a mark;
 *     the totals count the closed entries' phases too (their history line or card and the docs it links), so closing
 *     an entry never lowers the share done;
 *   - **pending** — the `## Pending <kind>` ledgers above the open section, one item per list line;
 *   - **links between entries** — what a blocked entry waits on (the ids its Status names), who cites whom;
 *   - **next** — the open entries not started: first what blocked entries wait on (a review's strongest criterion it
 *     can read from the register), then the written priority and the age. Only a hint — picking the move is the
 *     review's (`review-backlog`), which weighs what no register says (an open window, a defect wrong in silence).
 */
import path from "node:path";
import { lastTouched, withInferredIds } from "./dashboard-activity.mjs";
import { canonicalField } from "./backlog-github-sync.mjs";
import { ACTIVITY_KINDS } from "./check-doc-refs.mjs";
import { citedEntries } from "./docIndex.mjs";
import { DEFAULTS, PRIORITIES } from "./project.mjs";
import { ISO_DAY, SIZE_MEANINGS, canonicalSize, closeDayOf, closedLines, entrySize, isOpenHeading, openEntries } from "./register.mjs";

/** A phase row's state, by the mark its state cell opens with (the backlog skill's set, and 🔨 for "building"). */
export const PHASE_MARKS = Object.freeze({
  done: ["✅"],
  verify: ["🔎"],
  active: ["⏳", "🔨"],
  planned: ["📋"],
  dropped: ["⛔"],
});

/** The phase states, in the order a progress bar draws them. */
export const PHASE_STATES = Object.freeze(Object.keys(PHASE_MARKS));

/** How many recent commits the board carries for the activity feed. */
export const ACTIVITY_SIZE = 40;

/** A pending ledger's heading, `## <word> <kind>`, with the project's `words.pending` and the English word: the kind, or null. */
function pendingKind(line, config) {
  const words = new Set(["Pending", ...(config.words?.pending ?? [])]);
  for (const word of words) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = new RegExp(`^## ${escaped}\\s+(.+?)\\s*$`, "i").exec(line);
    if (match) return match[1];
  }
  return null;
}

/** A markdown link: label and target. */
const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g;

/** A text with its fenced code blocks blanked: a fence shows the format by example, its lines are not entries. */
export function withoutFences(text) {
  let fenced = false;
  return String(text).split(/\r?\n/).map((line) => {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      return "";
    }
    return fenced ? "" : line;
  }).join("\n");
}

/** The state a cell declares by its leading mark, or null when it opens with none. */
function markState(cell) {
  const text = cell.trim();
  for (const state of PHASE_STATES) {
    if (PHASE_MARKS[state].some((mark) => text.startsWith(mark))) return state;
  }
  return null;
}

/** A table row's cells (the outer pipes dropped). */
const cells = (line) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|");

/** Take a final size from phase text, leaving other parentheses in place. */
function sizedPhaseText(text) {
  const suffix = /(?:^|\s)\(([^()]*)\)$/.exec(text);
  const size = canonicalSize(suffix?.[1]);
  return { text: suffix && size ? text.slice(0, suffix.index).trimEnd() : text, size };
}

/**
 * The phases a text's tables declare: a row whose first cell opens with a bold name (`**P1** parse the file`) and a
 * later cell opening with a state mark. Other tables (measures, mappings) carry no mark and are not phases.
 * The label is the text after the name; a name alone in its cell (`| **F1** | the contract | workspace | ✅ |`) takes
 * the cells between it and the state instead.
 * @param {string} text
 * @returns {Array<{name:string, label:string, state:string, note:string, size?:string}>}
 */
export function phasesIn(text) {
  const phases = [];
  for (const line of String(text).split(/\r?\n/)) {
    if (!/^\s*\|/.test(line)) continue;
    const [first, ...rest] = cells(line);
    const heading = /^\s*\*\*([^*]+)\*\*\s*(.*)$/.exec(first ?? "");
    if (!heading) continue;
    const stateAt = rest.findIndex((c) => markState(c));
    if (stateAt < 0) continue;
    const stateCell = rest[stateAt];
    const between = rest.slice(0, stateAt).map((c) => c.trim()).filter(Boolean).join(" · ");
    const inline = heading[2].trim();
    const name = sizedPhaseText(heading[1].trim());
    const label = sizedPhaseText(inline || between);
    const size = label.size ?? name.size;
    phases.push({
      name: name.text,
      label: inline && !label.text ? between : label.text,
      ...(size ? { size } : {}),
      state: markState(stateCell),
      note: stateCell.trim().replace(/^\S+\s*(?:[—–-]\s*)?/u, ""),
    });
  }
  return phases;
}

/** Each phase name once: the entry's own card first, then its docs in the order they are linked. */
function uniquePhases(lists) {
  const seen = new Set();
  return lists.flat().filter((p) => !seen.has(p.name) && seen.add(p.name));
}

/** How many phases are in each state. */
function phaseCounts(phases) {
  return Object.fromEntries(PHASE_STATES.map((s) => [s, phases.filter((p) => p.state === s).length]));
}

/**
 * The docs a `Doc` value links, as paths from the project root (the register's links are relative to its folder).
 * @param {string|undefined} value
 * @param {string} docsDir
 */
export function docLinks(value, docsDir) {
  return [...String(value ?? "").matchAll(LINK)]
    .filter((m) => !/^[a-z]+:/i.test(m[2]))
    .map((m) => ({ label: m[1], path: path.posix.normalize(`${docsDir}/${m[2].split("#")[0]}`) }));
}

/** The docs of an entry that are its own (a link into `archive/` is someone else's finished report). */
export const ownDocs = (docs, docsDir) => docs.filter((d) => !d.path.startsWith(`${docsDir}/archive/`));

/**
 * The `## Pending <kind>` ledgers: each top-level list line an item, with the entries it cites.
 * @param {string} text BACKLOG.md
 * @param {object} config
 */
export function pendingLedgers(text, config = DEFAULTS) {
  const ledgers = [];
  let current = null;
  for (const line of String(text).split(/\r?\n/)) {
    const kind = pendingKind(line, config);
    if (kind !== null) {
      current = { kind, items: [] };
      ledgers.push(current);
      continue;
    }
    if (/^## /.test(line) || isOpenHeading(line, config)) {
      current = null;
      continue;
    }
    if (!current) continue;
    const item = /^[-*]\s+(.*)$/.exec(line);
    if (item) {
      const label = /^\*\*([^*]+)\*\*\s*:?\s*/.exec(item[1]);
      current.items.push({
        label: label ? label[1].trim() : "",
        text: label ? item[1].slice(label[0].length) : item[1],
        ids: [...citedEntries(item[1], config)],
      });
    } else if (current.items.length && /^\s+\S/.test(line)) {
      const last = current.items[current.items.length - 1];
      last.text = `${last.text} ${line.trim()}`;
    }
  }
  return ledgers;
}

/** A line that opens a block of its own (a list item, a heading, a fence, a quote): it cannot continue a paragraph. */
const BLOCK_START = /^([-*+]\s|\d+[.)]\s|#{1,6}\s|>|```|~~~)/;

/**
 * The lines an entry wraps onto, trimmed: as in Markdown, its paragraph goes on — indented or not (a lazy
 * continuation line) — until a blank line or a line at the margin that opens another block.
 */
function wrappedLines(lines, index) {
  const wrapped = [];
  for (let i = index + 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim() || BLOCK_START.test(line)) break;
    wrapped.push(line.trim());
  }
  return wrapped;
}

/** A card's body: its lines up to the next heading, kept as they are, the trailing blank ones dropped. */
function cardBody(lines, index) {
  const next = lines.findIndex((line, i) => i > index && /^#{1,6}\s/.test(line));
  const body = lines.slice(index + 1, next < 0 ? undefined : next);
  while (body.length && !body[body.length - 1].trim()) body.pop();
  return body;
}

/**
 * The closed entries of BACKLOG-HISTORY.md, newest first as the history keeps them: id, phase, title, text, day, docs.
 * Each is read whole — a list line with the lines it wraps onto, a card to the next heading — so a title, a close
 * day or a link written below the first line is still the entry's.
 * @param {string} text
 * @param {object} config
 */
export function closedEntries(text, config = DEFAULTS) {
  const lines = withoutFences(text).split("\n");
  return closedLines(lines.join("\n")).map((c) => {
    const afterId = c.text
      .replace(/^-\s+\*\*[^*]+\*\*\s*/, "")
      .replace(/^#{2,3}\s+BKLG-\d+\s*[—–-]?\s*/, "")
      .replace(/^[—–-]\s*/, "");
    // A list line is one paragraph, its wrapped lines joined; a card keeps its lines: the detail draws Markdown.
    const more = c.card ? cardBody(lines, c.index) : wrappedLines(lines, c.index);
    const text = c.card ? [afterId, ...more].join("\n") : [afterId, ...more].filter(Boolean).join(" ");
    const whole = [c.text, ...more].join("\n");
    return {
      id: c.id,
      phase: c.phase,
      title: c.title,
      text,
      day: closeDayOf(whole, config),
      docs: docLinks(whole, config.docsDir),
    };
  });
}

/**
 * The phases of the entries closed whole (a history line per phase closes that phase only: its entry, still open,
 * counts its own), each read once — from its history line or card and the docs that line links, archived ones
 * included: once closed, those are its own. A closed entry has no work left, so a row neither done nor dropped is
 * counted dropped. An id still open as well is left to the open side (a contradiction for `backlog-coherence`), and so
 * is a doc an open entry reads (a closed line citing a live spec) or a register itself: none is counted twice.
 * @param {ReturnType<typeof closedEntries>} closed
 * @param {Set<string>} openIds
 * @param {Map<string,string>} docTexts
 * @param {(path:string)=>boolean} counted whether a doc's phases are already the open side's
 */
function closedPhases(closed, openIds, docTexts, counted) {
  const seen = new Set();
  return closed
    .filter((c) => c.phase === "" && !openIds.has(c.id) && !seen.has(c.id) && seen.add(c.id))
    .flatMap((c) => uniquePhases([phasesIn(c.text), ...c.docs.filter((d) => !counted(d.path)).map((d) => phasesIn(docTexts.get(d.path) ?? ""))]))
    .map((p) => (p.state === "done" || p.state === "dropped" ? p : { ...p, state: "dropped" }));
}

/** Rank of a canonical priority: high first; none last. */
const priorityRank = (p) => (p ? PRIORITIES.indexOf(p) : PRIORITIES.length);

/**
 * The open entries, each with what the dashboard shows of it.
 * @param {ReturnType<typeof openEntries>} entries
 * @param {Map<string,string>} docTexts root-relative doc path → its text (the docs an entry links; absent = unread)
 * @param {Map<string,{date:string,sha:string,subject:string}>} touched
 * @param {object} config
 */
function shapeEntries(entries, docTexts, touched, config) {
  const ids = new Set(entries.map((e) => e.id));
  const shaped = entries.map((e) => {
    const docs = docLinks(e.fields.Doc, config.docsDir);
    const phases = uniquePhases([
      phasesIn(e.block),
      ...ownDocs(docs, config.docsDir).map((d) => phasesIn(docTexts.get(d.path) ?? "")),
    ]);
    const status = canonicalField(e.fields, "Status", config);
    const size = entrySize(e.fields);
    const cites = [...citedEntries(e.block, config)].filter((id) => id !== e.id && ids.has(id));
    return {
      id: e.id,
      title: e.title,
      status,
      statusText: e.fields.Status ?? "",
      priority: canonicalField(e.fields, "Priority", config),
      added: ISO_DAY.exec(e.fields.Added ?? "")?.[1] ?? null,
      summary: e.fields.Summary ?? "",
      fields: e.fields,
      ...(size ? { size } : {}),
      docs,
      phases,
      phaseCounts: phaseCounts(phases),
      waitsOn: status === "blocked" ? [...citedEntries(e.fields.Status ?? "", config)].filter((id) => id !== e.id) : [],
      cites,
      citedBy: [],
      unblocks: [],
      last: touched.get(e.id) ?? null,
      block: e.block,
    };
  });
  const byId = new Map(shaped.map((e) => [e.id, e]));
  for (const e of shaped) {
    for (const id of e.cites) byId.get(id)?.citedBy.push(e.id);
    for (const id of e.waitsOn) byId.get(id)?.unblocks.push(e.id);
  }
  return shaped;
}

/**
 * The entries to start next, in order: those blocked entries wait on, then the written priority, then the oldest —
 * each with the numbers that put it there. Being cited is shown, not ranked: a tracker or an umbrella entry is cited
 * by everything it gathers, which makes it a parent, not a prerequisite.
 */
function nextUp(entries) {
  return entries
    .filter((e) => e.status !== "in-progress" && e.status !== "blocked")
    .map((e) => ({ id: e.id, unblocks: e.unblocks.length, citedBy: e.citedBy.length, priority: e.priority, added: e.added }))
    .sort((a, b) =>
      b.unblocks - a.unblocks ||
      priorityRank(a.priority) - priorityRank(b.priority) ||
      String(a.added ?? "9999").localeCompare(String(b.added ?? "9999")) ||
      a.id.localeCompare(b.id));
}

/** Newest activity first; an entry never touched by a commit after those that were. */
const byLastTouched = (a, b) => String(b.last?.date ?? "").localeCompare(String(a.last?.date ?? "")) || priorityRank(a.priority) - priorityRank(b.priority);

/** The two registers' paths: a link into them is a citation, never a doc with phases of its own. */
const registerFiles = (config) => [`${config.docsDir}/BACKLOG.md`, `${config.docsDir}/BACKLOG-HISTORY.md`];

/** A link's path as git writes it: a space or an accent may be percent-encoded in the link, never in git's output. */
function decodedPath(linkPath) {
  try {
    return decodeURIComponent(linkPath);
  } catch {
    return linkPath; // a bare `%` that encodes nothing: the path is already as written
  }
}

/** The work folder a path is or lies in (`<docsDir>/<kind>/<name>`), or null: any other folder is shared, no entry's own. */
function workFolderOf(rel, docsDir) {
  if (!rel.startsWith(`${docsDir}/`)) return null;
  const [kind, name] = rel.slice(docsDir.length + 1).split("/");
  return ACTIVITY_KINDS.includes(kind) && name ? `${docsDir}/${kind}/${name}` : null;
}

/**
 * Which open entries a file is a document of: those whose own docs link it, else those with an own doc in the file's
 * work folder. The registers are nobody's, even linked: every change of any entry edits them.
 * @param {ReturnType<typeof openEntries>} entries
 * @param {object} config
 * @returns {(file:string) => Set<string>}
 */
function documentOwners(entries, config) {
  const { docsDir } = config;
  const byDoc = new Map();
  const byFolder = new Map();
  const claim = (owners, key, id) => owners.set(key, (owners.get(key) ?? new Set()).add(id));
  for (const { id, fields } of entries) {
    for (const doc of ownDocs(docLinks(fields.Doc, docsDir), docsDir)) {
      const rel = decodedPath(doc.path);
      const folder = workFolderOf(rel, docsDir);
      claim(byDoc, rel, id);
      if (folder) claim(byFolder, folder, id);
    }
  }
  const registers = new Set(registerFiles(config));
  const nobody = new Set();
  return (file) => (registers.has(file) ? nobody : byDoc.get(file) ?? byFolder.get(workFolderOf(file, docsDir)) ?? nobody);
}

/**
 * The whole board.
 * @param {{backlog:string, history:string, config?:object, docTexts?:Map<string,string>, commits?:ReturnType<import("./dashboard-activity.mjs").parseLog>}} input
 */
export function buildBoard({ backlog, history, config = DEFAULTS, docTexts = new Map(), commits = [] }) {
  const open = openEntries(backlog, config);
  const activity = withInferredIds(commits, documentOwners(open, config));
  const entries = shapeEntries(open, docTexts, lastTouched(activity), config);
  const closed = closedEntries(history, config);
  const closedWhole = closed.filter((c) => c.phase === "");
  const pending = pendingLedgers(backlog, config);
  const inProgress = entries.filter((e) => e.status === "in-progress").sort(byLastTouched);
  const blocked = entries.filter((e) => e.status === "blocked");
  const openDocs = new Set([...registerFiles(config), ...entries.flatMap((e) => ownDocs(e.docs, config.docsDir).map((d) => d.path))]);
  const phases = phaseCounts([
    ...entries.flatMap((e) => e.phases),
    ...closedPhases(closed, new Set(entries.map((e) => e.id)), docTexts, (p) => openDocs.has(p)),
  ]);
  return {
    sizeOrder: Object.keys(SIZE_MEANINGS),
    totals: {
      open: entries.length,
      inProgress: inProgress.length,
      blocked: blocked.length,
      notStarted: entries.length - inProgress.length - blocked.length,
      closed: closedWhole.length,
      pending: pending.reduce((n, l) => n + l.items.length, 0),
      byPriority: Object.fromEntries([...PRIORITIES, "none"].map((p) => [p, entries.filter((e) => (e.priority ?? "none") === p).length])),
      phases,
    },
    entries,
    inProgress: inProgress.map((e) => e.id),
    blocked: blocked.map((e) => e.id),
    next: nextUp(entries),
    pending,
    closed,
    activity: activity.slice(0, ACTIVITY_SIZE),
  };
}

/**
 * The root-relative docs the board reads phases from: every open entry's own docs, then the docs the history's whole
 * closes link (usually in `archive/`), so a closed entry's phases still count.
 * @param {string} backlog BACKLOG.md
 * @param {object} config
 * @param {string} history BACKLOG-HISTORY.md ("" reads the open entries' docs only)
 */
export function docsToRead(backlog, config = DEFAULTS, history = "") {
  const open = openEntries(backlog, config).flatMap((e) => ownDocs(docLinks(e.fields.Doc, config.docsDir), config.docsDir));
  const closed = closedEntries(history, config).filter((c) => c.phase === "").flatMap((c) => c.docs);
  const registers = new Set(registerFiles(config));
  return [...new Set([...open, ...closed].map((d) => d.path))].filter((rel) => !registers.has(rel));
}
