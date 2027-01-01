# A tester for the tasks worth it

Read once, when planning. A `savvy-tester` that was told nothing of the work tries it before you see it, and its defects
go to the developer. The panel starts it when the worker hands in its report; you choose the tasks and write the briefs.

## Which tasks

Ask: *if this were wrong and the check were green, who would notice, and what would it cost?* Usually yes: permissions,
money, personal data, stored data deleted or migrated, an interface other parts use, a behaviour no automated test
shows, a result judged by eye. A purely mechanical task, never. The plan you show names each one, with its reason in a
few words. When the `progress` answer says the tester is `off`, name none; `always`, every task that changes something.

## The test brief

One file a task, outside the repository, written before its path goes in the task's `tester`. Write it from the user's
request, never from the plan or the solution:
- what to try, and what should happen;
- how to run it: commands, paths, test data;
- what is given and no fault;
- what the grades mean here, where it is not plain: high (wrong or impossible) alone fails; medium (right in substance,
  something slight off) passes and is listed.

Nothing on what changed, why or by whom.

## Work judged by eye

- **Known faults and goods, mixed in and not told**: two faults the user refused, one grave yet easy to miss, and two results
  they accepted, still right today and like the new pieces; what they refuse later joins them. The worker's brief gives
  their paths, and asks for a script that mixes them with the new pieces under neutral names (`p01`, `p02`…) in one
  folder, and keeps the list of which is which elsewhere.
- The script also writes the key, beside the test brief and with its name, ending in `.key`: one line for each known
  piece, `p04 fault` or `p13 good`. The test brief names the folder and its pieces, never the key.
- **When something that existed was mended**, from the second round on, the brief also asks for before against after,
  blind: pairs with their sides shuffled by the script, and for each which is better and what the other does worse.
- **When pictures must tell an action or an order**, the test brief also asks, first and with no hint, what is happening
  in them: a wrong reading is a defect no PASS or FAIL shows.

## The line under the report

| It says | You |
|---|---|
| passed, at round N | go on to the diff review, with the slight defects listed |
| defects still open after three rounds | not passed: change the method or ask the user, never a fourth round of the same |
| disputed by the worker | weigh each: a true one goes back, or to the user as not passed; "true, but left" is no pass |
| a piece fails that an earlier round passed, unchanged | testers differ on a doubtful piece: look at it yourself |
| no verdict, with the reason | not tried as it is now: mend the reason (a shorter brief, the key) and start a tester yourself |
| not tried yet: a command of the worker still runs | wait for its next report; a server, have it stopped first |
| no tester could be trusted | both failed one known good: look at it first. Else the test brief is unclear: rewrite the givens and the grades |

A tester replaces your own checks of that task along the way. The diff review (section 5) stays yours, and so does the
last look, at the same enlarged pictures: show the user the result with what is still wrong.

## Without the panel

When the `progress` tool is missing or its schema offers no `tester`, start `savvy-tester` yourself before you accept,
as a task of its own in the plan. Its prompt is the test brief's path alone. Compare its answer with the key yourself,
return the defects to the worker, and take a new tester each round, three at most.
