# A tester for the tasks worth it

A `savvy-tester` told nothing of the work tries it at the hand-in, started by the panel; its defects go to the developer.

## Which tasks

Ask: *if this were wrong and the check were green, who would notice, and what would it cost?* Usually yes: permissions,
money, personal data, stored data deleted or migrated, an interface other parts use, a behaviour no automated test
shows, a result judged by eye. Mechanical: no. The plan you show names each, with a short reason.
When the `progress` answer says the tester is `off`, name none; `always`, every task that changes something.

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
  they accepted, still right today and made or drawn as the new ones; what they refuse later joins them. The worker's brief gives their paths, and asks for a script that mixes them with the new pieces under neutral
  names (`p01`, `p02`…) in one folder, and keeps the list of which is which elsewhere.
- The script also writes the key, beside the test brief under its name, ending in `.key`: a line for each known
  piece, `p04 fault` or `p13 good`. The test brief names the folder and its pieces, never the key.
- **When something that existed was mended**, from the second round on, the brief also asks for before against after,
  blind: pairs with sides shuffled by the script, and for each which is better and what the other does worse.
- **When pictures must tell an action or an order**, the test brief also asks, first and with no hint, what is happening
  in them: a wrong reading is a defect.

## The line under the report

| It says | You |
|---|---|
| passed, at round N | go on to the diff review, with the slight defects listed |
| defects still open after three rounds | not passed: rule on it, never a fourth round of the same |
| disputed by the worker | weigh each: a true one goes back; "true, but left" is no pass |
| a piece fails that an earlier round passed, unchanged | a doubtful piece: look at it yourself |
| no verdict, with the reason | mend the reason (a shorter brief, the key), start a tester yourself |
| not tried yet: a command of the worker still runs | wait for its next report; a server, have it stopped first |
| no tester could be trusted | look first at the known pieces it names, replace those not right; check each new one that both failed, its grade standing until then. Wrong on different pieces: rewrite the givens and grades |

It replaces your own checks of that task. The diff review (section 5) and the last look, at the same enlarged
pictures, stay yours.

## The ruling

A task not passed, or not trusted, is closed by a ruling (`rulings` of `progress`; no such field: tell the user), shown under its tester:
- `redone`: by another method, in the task named `by`. The first choice;
- `kept`: only with a proof, in `why`, that the tester is wrong: the same picture without what hid the part. Not agreeing
  is none;
- `waits`: all else. The user gets the picture, its grade and both readings; the other work goes on;
- `approved`: their yes, in their words.

`left` is what is still wrong, with its grade. Work judged by eye, passed or not, has `pictures`: the last, as PNG, the
doubtful first.

## Without the panel

When the `progress` tool is missing or its schema offers no `tester`, start `savvy-tester` yourself before you accept,
as a task of the plan. Its prompt is the test brief's path alone. Compare its answer with the key,
return the defects, a new tester each round, three at most.
