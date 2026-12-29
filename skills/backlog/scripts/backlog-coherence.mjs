#!/usr/bin/env node
/**
 * **An entry lives in one place.**
 *
 * Closing an entry is a move across two files by hand, and it half-succeeds as easily as it succeeds: entries were
 * found open AND closed at once — the history line written, the card still under `## Open` — while their commits
 * said "closed". None of the other gates could see it (each answers one question: do pointers resolve, do docs have
 * their sections, does a declared doc cite its entry), so this is a gate of its own.
 *
 * Three contradictions, one question:
 *   1. the same id open in BACKLOG.md and closed (whole) in BACKLOG-HISTORY.md;
 *   2. the same id twice among the open entries;
 *   3. the same label twice among the closed lines (`BKLG-077` and `BKLG-077 F1` are different labels: a phase).
 *
 * A register that cannot be read is SAID, not counted as zero: "0 contradictions" on a file never opened is
 * indistinguishable from a real 0.
 *
 * Open entries also need a size. Missing or invalid sizes fail the gate for work in progress.
 *
 * Usage: node <skill>/scripts/backlog-coherence.mjs
 * Exit 1 for a contradiction, a register unread, or an in-progress entry needing a size.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { canonicalField } from "./backlog-github-sync.mjs";
import { DEFAULTS, SIZE_FIELD, WORDS, fieldName, project } from "./project.mjs";
import { SIZE_MEANINGS, UNKNOWN_SIZE, closedIds, closedLines, entrySize, openEntries, openIds } from "./register.mjs";
import { isEntryPoint } from "./entry-point.mjs";

const repeated = (items) => [...new Set(items.filter((x, i) => items.indexOf(x) !== i))].sort();

/**
 * The contradictions between the two registers' texts. Pure. A label closed twice is the history, not a mistake,
 * when one of its lines says the entry was reopened (`words.reopened`).
 */
export function contradictions(openText, historyText, words = WORDS) {
  const open = openIds(openText);
  const closed = closedIds(historyText);
  const lines = closedLines(historyText);
  const labels = lines.map((c) => c.label);
  const reopened = new RegExp(`(^|[^\\p{L}\\p{N}])(${words.reopened.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?=$|[^\\p{L}\\p{N}])`, "iu");
  const reopenedLabels = new Set(lines.filter((c) => reopened.test(c.text)).map((c) => c.label));
  const closedSet = new Set(closed);
  return {
    openAndClosed: [...new Set(open.filter((id) => closedSet.has(id)))].sort(),
    openTwice: repeated(open),
    closedTwice: repeated(labels).filter((l) => !reopenedLabels.has(l)),
    counts: { open: open.length, closed: closed.length, phases: labels.length - closed.length },
  };
}

const NOT_STARTED_LIMIT = 10;

/** Size diagnostics for the open section. Cards already flagged as open and closed need the move resolved first. */
export function sizeReport(openText, config = DEFAULTS, openAndClosed = []) {
  const inProgress = [];
  const notStarted = [];
  let unknown = 0;
  for (const { id, title, fields } of openEntries(openText, config)) {
    if (openAndClosed.includes(id)) continue;
    const size = entrySize(fields);
    if (size === UNKNOWN_SIZE) unknown++;
    if (size) continue;
    const list = canonicalField(fields, "Status", config) === "in-progress" ? inProgress : notStarted;
    list.push(`   · ${id} — ${title}`);
  }

  const name = fieldName(config, SIZE_FIELD);
  const failed = inProgress.length > 0;
  const lines = [`Sizes marked ${UNKNOWN_SIZE} (not known yet): ${unknown}.`];
  if (failed) {
    lines.push(`\n⛔ ${inProgress.length} in progress with missing or invalid ${name}:`, ...inProgress);
  }
  if (notStarted.length) {
    lines.push(`\n📋 ${notStarted.length} not started with missing or invalid ${name} (advisory):`, ...notStarted.slice(0, NOT_STARTED_LIMIT));
    const omitted = notStarted.length - NOT_STARTED_LIMIT;
    if (omitted > 0) lines.push(`   · ${omitted} more`);
  }
  if (failed || notStarted.length) {
    lines.push(
      `\n   Write - **${name}**: <value> on each entry. Propose a size and say it in the reply so the person can correct it.`,
      ...Object.entries(SIZE_MEANINGS).map(([size, meaning]) => `   ${size} — ${meaning}.`),
    );
  }
  return { failed, lines };
}

function read(root, rel) {
  try {
    return readFileSync(path.join(root, rel), "utf8");
  } catch {
    return null;
  }
}

function main() {
  const { root, config, backlog, history } = project();
  const openText = read(root, backlog);
  const historyText = read(root, history);
  if (openText === null || historyText === null) {
    console.log(`⛔ coherence: cannot read ${openText === null ? backlog : history} in ${root} — nothing compared.`);
    return 1;
  }
  const { openAndClosed, openTwice, closedTwice, counts } = contradictions(openText, historyText, config.words);
  console.log(
    `backlog coherence: ${counts.open} open entries · ${counts.closed} closed entries` +
      ` (+ ${counts.phases} closed phases) in ${backlog} and ${history}`,
  );
  const coherent = !openAndClosed.length && !openTwice.length && !closedTwice.length;
  if (coherent) console.log("✅ every entry lives in one place.");
  if (openAndClosed.length) {
    console.log(`\n⛔ open AND closed (${openAndClosed.length}): ${openAndClosed.join(", ")}`);
    console.log(`   The close wrote the history line and left the card under ## ${config.words.open} (or the reverse): finish the move.`);
  }
  if (openTwice.length) console.log(`\n⛔ open twice (${openTwice.length}): ${openTwice.join(", ")} — two truths about one piece of work: merge them.`);
  if (closedTwice.length) console.log(`\n⛔ closed twice (${closedTwice.length}): ${closedTwice.join(", ")} — keep one history line.`);
  const sizes = sizeReport(openText, config, openAndClosed);
  for (const line of sizes.lines) console.log(line);
  return !coherent || sizes.failed ? 1 : 0;
}

if (isEntryPoint(import.meta.url)) {
  process.exit(main());
}
