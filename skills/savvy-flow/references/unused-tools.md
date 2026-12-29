# Connected tools this project does not use

Read when `scripts/unused-tools.mjs` lists servers at the start of a flow. The names and instructions of every connected tool
are read again at every turn, by you and by the workers with all tools: the ones a project never calls are paid for nothing.

## Before asking

- Take out of the list what this work needs: a server the request names, or one a task of the plan will drive. "Never used so
  far" is not "not needed today".
- The list also holds servers called a few times (`calls` above 0). A call is not proof of use: Claude may have only
  looked at a price or a list. Never tell the user they use a server because of a count; give the count and let them say.
- A `name` that is a bare id is an older record: take the name from the session's own server listing; when it is not
  there either, leave that server out.
- A list left empty asks nothing.

## The question

One question, in the start batch (section 0), in the user's language. It says:

- the servers by their readable `name`, with how many tools each has, the never used apart from the rarely used;
- the evidence: no call in this project in the last `days` days, or how many (`partial: true`: say that not every session was read);
- what a yes does: they are blocked **in this project only**, for all its sessions, through deny rules in
  `.claude/settings.local.json`. The account, the other projects and the servers' sign-ins stay as they are, and it can be
  undone at any time;
- that they can keep some and block the rest.

Never put a figure of tokens or money you have not measured in this session.

## The answer

Run the script again from the project's root, with the `server` values of the list, never the readable names:

| the user says | run |
|---|---|
| yes | `block <server>...` |
| only some | `block <those>...`, then `keep <the others>...` |
| no | `keep <all of them>...` |
| nothing: another subject, or the flow has a goal and nobody is there | nothing; the plan goes on |

- Only the user's answer to this question allows `block`. `keep` is remembered: those servers are not proposed again here.
- `ignoredByGit: false` in its answer: tell the user, since the file would go into their repository; do not edit the ignore
  file unasked. A refusal (a settings file it cannot read) is reported, never worked around by editing the file by hand.
- Say in one line what was blocked and how to undo it: `unblock <server>...`, or deleting the lines.
- The blocked tools leave the session at once. The lists already in the conversation go at its next summary: do not
  promise a saving on the spot.
- A task that turns out to need a blocked server: say which one and why, and ask before `unblock`.

Never use a switch that turns a connector off for the whole account, even when a host tool offers it: other projects use it.
