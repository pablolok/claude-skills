# Backlog

Open work on this repository's plugins. savvy-flow keeps its own register of orchestration rules
(`skills/savvy-flow/BACKLOG.md`). Work is verified with the plugin's own tests (`claude plugin test`), `claude plugin
validate` and the Python suite in `tests/`; it ships through `skills/skill-publisher/SKILL.md`.

## Pending verification

- **Real panel**: [[BKLG-001]] P1 — in a real flow, reuse a worker on its next task: the first one stays in Finished and the
  cost does not drop. 1.32.0 still loses the row when the orchestrator drops the accepted task before the reuse; 1.33.0 fixes it
- **Real panel**: [[BKLG-001]] P2 — the button switches at once, the figures move, the texts stay in their chips; over five
  minutes with work running the app uses no more CPU than with the list (in a browser, 15 s a run: 6% more in classic, half in christmas)
- **Real panel**: [[BKLG-001]] P3 — in a real flow a new worker walks out of the orchestrator, a reused one walks from its last
  chip, letters go both ways, and all is still two seconds later, also when the last worker has ended

## Open

## BKLG-001 — savvy-progress: a Circuit view beside the list

- **Status**: in-progress — design approved on 2026-12-28; P1 (history) shipped in savvy-progress 1.32.0. P2 (the Circuit view) shipped in 1.33.0, P3 (movement) in 1.34.0; none yet checked in the real panel, P4 (PC strip) is next
- **Priority**: medium
- **Added**: 2026-12-28
- **Manual**: yes (look at the view in the real panel, in the desktop app, during a real flow)
- **Architecture**: —
- **Doc**: [spec.md](features/circuit-view/spec.md)
- **Summary**: the agents panel gains a second view that draws tasks, dependencies and workers as a circuit. The list
  stays. The first phase also fixes the list: a finished task whose worker is reused goes back to "Planned" and its
  cost leaves the total.
