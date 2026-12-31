# Agents and git state

Design notes of 2026-12-08 for the Task "Agents can manage Tasks, Initiatives and their git state when the user asks and their Role allows it". They say how a person, as far as their Role's Authority allows, reads and changes a Task's, an Initiative's or a Project's git state, and makes the lifecycle moves the user can make. Once approved, the spec is the source of truth: these notes record the options weighed and why each one was chosen, and they are not kept up to date afterwards.

The build Tasks change the spec pages named in [8](#8-the-spec-changes), with the code, as AGENTS.md requires. This Task changes no code, spec page or migration.

## What is fixed before this design

The Task's Description and the spec fix these, so they are not weighed again here:

- **A general capability, not one action per case:** a small set of operations over Tasks, Initiatives, their branches and worktrees, and the Project's checkout.
- **Authority as it is** ([6 Authority](../spec/6-permissions-and-safety.md#authority)): areas and groups on the Role card; Allowed, Consult _person_, Ask me, Proposal and Never; one ruling step before the handler; a tool's own check, made before a call is held and again on the repeat after Allow once ([5.4.1 One ruling step](../spec/5.4.1-engine-kinds.md#one-ruling-step)); caps; a domain rule as the floor no setting lifts.
- **Off unless granted:** the new rows are Never on every preset and for a Role from scratch. The Caretaker gets them.
- **Reading is always allowed:** reading git state is Core, like `read_task`.
- **Safety lives in The Office's code, not in the Agent:** every rule below is a refusal in the handler.
- **Deleting a branch stays [the user's alone](../spec/6-permissions-and-safety.md#the-users-alone)** ([5.5 Deleting by hand](../spec/5.5-git-and-isolation.md#deleting-by-hand)).
- **What landed since the Task was written:** both Tasks this design builds on are Done on main:
  - [Publish a branch updates its target branch and frees a managed checkout itself](/tasks/f15a816b-5056-46de-bf8b-7d375ca520b4) (c508a774);
  - [A Done or Dropped Task's worktree no longer blocks its branch](/tasks/0be75dc5-6d67-4559-9047-3f82caf5af6e) (d96e20f4).
  So an ended Task already loses its worktree by itself. A Publish a branch merge already catches its target up and detaches The Office's own clean clone. The user's two examples would no longer get stuck. What remains is the general case: an Agent asked to look at git state and change it safely.

## Terms

These terms are new. The [glossary](../../GLOSSARY.md) carries them once the design is approved.

- **Git state:** what git holds for a Task, an Initiative or a Project, as The Office reads it:
  - branches and where each is checked out;
  - a worktree's HEAD and its uncommitted changes;
  - how a branch stands to its Target branch and to the remote's copy;
  - whether a Stage runs, and whether the repository's lock is held.
- **The Office's own clone:** a Project's own checkout when The Office cloned it into `<office-data>/repositories/` (a Project added by Repository URL). The spec already uses the words ([5.5](../spec/5.5-git-and-isolation.md#a-publish-a-branch-tasks-target-branch)); the glossary gets them as a term. A Project added by folder has none: its checkout is **the user's own checkout**.
- **Git-state operation:** one of the Office actions of [2](#2-the-git-state-operations). Each changes git state and is recorded.
- **Release a worktree:** remove a Task's worktree folder, its branch and commits staying. This is what The Office already does as a Task ends.
- **Destructive operation:** a git-state operation that loses something nothing else keeps. Here that is only discarding uncommitted changes.
- **The destructive cap:** a row that takes only Ask me or Never ([4](#4-authority)).

## 1. The lifecycle moves: what exists and what is missing

### The question

Do the lifecycle moves the user asks for ("start/stop/restart this Task", "take it out of the Initiative", "publish these two branches") need new tools, or only Authority?

### What exists

Every lifecycle move on the Task page and the Initiative page is already an Office action. Each shares its route's handler (`packages/contracts/src/work.ts`, `pipelines.ts`):

| Area › group | Office actions |
|---|---|
| Work › Task records | `change_task_title`, `change_task_description`, `change_task_kind`, `change_task_priority`, `choose_target_branch`, `change_task_plan`, `change_task_definition_of_done`, `drop_task`, `archive_task`, `restore_task`, `write_commit_message`, `attach_link` |
| Work › Moving work | `set_task_auto_mode`, `mark_task_ready`, `confirm_task_plan`, `confirm_task_definition_of_done`, `choose_task_pipeline`, `choose_task_engine`, `place_task`, `make_a_plan`, `plan_with`, `move_back_to_backlog`, `start_task`, `pause_task`, `stop_task`, `resume_task`, `park_task`, `unpark_task`, `move_task`, `take_out_of_queue`, `move_up_in_queue`, `move_to_top_of_queue`, `move_in_queue`, `resolve_conflicts`, `edit_task_stages`, `switch_to_stand_in`, saved views |
| Work › Gates and runs | `start_task_over`, `reopen_task`, `restart_task_from` (Skip a Stage is a Restart from a later Stage, [2.4.5](../spec/2.4.5-stopping-and-restarts.md#restart-from)), `send_back_at_gate`, `drop_at_gate`, `continue_at_gate` on others' work |
| Work › Continue at a Gate on own work (capped) | `continue_at_gate` on own work |
| Work › `publish_branch` | `publish_branch` |
| Initiatives › Initiative records | `add_dependency`, `remove_dependency`, `add_to_initiative`, `take_out_of_initiative`, `add_task`, `choose_pipeline`, `write_initiative_outcome`, `drop_initiative`, `archive_initiative`, `restore_initiative`, `set_initiative_engine`, `set_initiative_auto_mode`, `write_initiative_short_name` |
| Initiatives › Running an Initiative | `confirm_initiative`, `initiative_back_to_shaping`, `start_ready_tasks`, `pause_initiative`, `resume_initiative` |
| Projects and settings › Project upkeep | `fetch_base_branch`, `close_pull_request`, `import_issues`, `rerun_ci_run`, `start_workflow` |

### What is missing

No lifecycle move about Tasks or Initiatives lacks an Office action, except these:

- **Delete branch…** on a Task and on an Initiative: the user's alone. It stays so ([2](#history-that-is-rewritten-and-branches-that-are-deleted-stay-out)).
- **Opening an Initiative's shaping or planning Thread** (`POST /initiatives/:id/shaping`, `/planning`, `/plan-with`): `knownGaps` in `write-routes.ts`, as Threads to open, not moves of work. They are left to the register's own Tasks.
- **Merging a pull request** (`POST /pull-requests/:id/merge`) is the user's alone in the register, as running an Action is. It is a Project's move, not a Task's, and stays so: `publish_branch` covers "publish these two branches".
- An Initiative goes Done by itself, and a Stage out of tries is a Decision (`answer_decision`, or the CTO), so neither is a missing move.

### Conclusion

The gap for lifecycle moves is **authority, not tools**. The Caretaker has every one of those groups at Never ([2.2 Caretaker](../spec/2.2-people.md#caretaker); `CARETAKER_AUTHORITY` in `apps/service/src/modules/people/domain/authority.ts`). [4](#4-authority) settles its values. Git state has **no** Office tool at all, which [2](#2-the-git-state-operations) adds.

## 2. The git-state operations

### Options

**A. One action per case,** such as "free the target for Publish a branch" and "remove the worktree that blocks a source".
- Each case is safe and narrow.
- This is the shape the user asked us to leave: each new case waits for a Task, and the Agent still ends in a shell.

**B. A small general set of operations,** each one bounded move with its own refusals, plus one reading tool.
- They compose: read, then release, discard, fast-forward or detach.
- Each is an Office action sharing its route's handler, so the write-route register stays whole.

**C. One generic "run git" tool,** ruled by a deny list.
- Most reach.
- A deny list over git's command line is what [5.5 Guards](../spec/5.5-git-and-isolation.md#guards) already says can be bypassed. Safety would rest on parsing, not on The Office's own judgement of state.
- `run_workstation_command` already refuses `git push` and The Office's data folder, so this would be a second, looser path.

### Recommendation: B

Five operations, and no other. All of them act in one Project's repository, under that repository's lock.

| Tool | Input | What it changes | Refused when (besides [5](#5-safety-rules-in-code)) |
|---|---|---|---|
| `read_git_state` (Core, reading) | One of `taskId`, `initiativeId` or `projectId`; optional `fetch` (default false) | Nothing. `fetch` updates only remote-tracking refs, as the Delete branch window does when it opens | Never |
| `release_worktree` | `taskId`, `expectedHead`, `why` | Stops the Task's run environment first, as its containers mount the folder. Removes the Task's worktree folder with its ignored files (dependencies, screenshots). The branch and its commits stay. The Task's idle Thread sessions end, and a Thread on the Task meanwhile reads the checkouts as a chat does. The next Planning or Start makes the worktree again from the branch (`Worktrees.open`) | The Task isn't Backlog, Ready, Done or Dropped; the worktree has uncommitted changes (discard them first); a turn runs in a Thread on the Task; no worktree is there |
| `discard_task_changes` (destructive) | `taskId`, `expectedHead`, `paths` (the uncommitted paths exactly as read), `why` | Drops every uncommitted change in the Task's worktree, untracked files included. Ignored files stay | The Task isn't Backlog, Ready, Done or Dropped. A Paused or Parked Task's kept edits are refused with "Stop, Restart from… or Start over discards them as part of the move". Also refused when the paths differ from what is uncommitted now, or when there are over 500 paths ("too many to list on an approval; ask the user") |
| `discard_clone_changes` (destructive) | `projectId`, `expectedHead`, `paths`, `why` | The same, in The Office's own clone | The Project has no Office clone (a folder-added Project's checkout is the user's); the paths differ |
| `fast_forward_branch` | `projectId`, `branch`, `from`, `to` (the local and remote commits as read), `why` | Fetches the branch, then moves the local branch from `from` to `to`, only forward. Where it is checked out nowhere, only the ref moves (`moveRef` with `from` expected). Where The Office's own clean clone has it checked out, the clone fast-forwards and its files move | The branch is `office/*` or `initiative/*` (The Office's own, moved only by its Task's or Initiative's own operations). The local branch has commits the remote's copy lacks (never a non-fast-forward move). It has no remote copy, or no local copy (nothing to fast-forward; judged before `freshExistingBranch`, which would make one). It is checked out in a Task's worktree, the user's own checkout, any other worktree, or a dirty Office clone. Nothing would move |
| `detach_office_clone` | `projectId`, `expectedHead`, `why` | Detaches The Office's own clone at the commit it is at. Its files stay, and the branch it had checked out is free | The Project has no Office clone; it is already detached; it has uncommitted changes |

**`read_git_state`'s answer.** It reads only what is known here unless `fetch` is given.
- **For a Task:**
  - its state;
  - whether a Stage run is running;
  - its branch with its local and remote commits;
  - ahead and behind its Target branch and the remote's copy;
  - where the branch is checked out;
  - its worktree's path, HEAD and uncommitted paths (up to 500, with the count);
  - the refs The Office kept for it (`refs/office/<kind>/<task id>…`: started-over, published, landed, moved-to and branch-tip among them).
- **For an Initiative:** per Project, its branch as for a Task's, and each of its Tasks' worktree in one line.
- **For a Project:**
  - its base branch as for a Task's branch;
  - its own checkout: Office clone or the user's, the branch or detached, HEAD, uncommitted paths;
  - every worktree of the repository (`git worktree list`), each named as a Task's worktree (with the Task, its state and whether a Stage runs), a base or Initiative base checkout (`bases/`, `initiative-bases/`, detached), a throwaway, test instance or Action run checkout, or elsewhere;
  - whether the repository's lock is held now.

  Naming the lock's holder would mean labelling every `exclusively` call. Held or not, with the running Stage runs, answers the question.
- Every value an operation's input asks for (`expectedHead`, `paths`, `from`, `to`) is in the answer, so an Agent reads first and then calls.
- It is served by `GET /tasks/:id/git-state`, `GET /initiatives/:id/git-state` and `GET /projects/:id/git-state`, which a later screen can use.

**Not in the set, and why:**
- **Moving a managed checkout to another branch:** nobody works in The Office's clone (spec 5.5), so detaching frees whatever a merge needs. A checkout would also move its files for no reader.
- **Releasing a Paused or Parked Task's worktree:** it keeps the edits and session on purpose. Stop, Start over and Drop are the moves that end them.
- **A test instance's, an Action run's or a throwaway checkout:** The Office removes these itself. `remove_test_instance` already exists.
- **Fetching alone:** `fetch_base_branch` (Project upkeep) already fetches the base branch and moves no local branch; `fast_forward_branch` is the move.
- **Reverting committed changes** (`git revert`): that is code work, a new commit on a Task's branch, which belongs to a Stage (Restart from… with feedback) or to Start over. It is not a git-state move.

### History that is rewritten and branches that are deleted stay out

- **No reset, force-move or rebase in the set.** The one history rewrite The Office makes on a Task's branch is Start over's reset to its Target branch. It keeps the old head under `refs/office/started-over/<task id>/<n>`, is refused once the branch left the workstation, and is the Task's own move in Gates and runs (`BranchUpdates.resetToBase`). An Agent that needs a branch back at its base asks for Start over, which is already ruled and recorded.
- A general reset would lose commits that no ref keeps, and could move a pushed branch so that the next Publish needs a force push. The spec allows neither.
- **No branch deletion and no push** in any operation. Publish pushes; deleting stays the user's alone. Deleting would turn a recoverable mistake into an unrecoverable one, and the Delete branch window already judges and warns.

## 3. Where the operations live, and the code they reuse

### Options

**A. All in Projects,** which owns git.
- Projects can't read a Task's state or Stage runs without depending on Work and Pipelines, which reverses today's direction.

**B. Split by what each rule is about.**
- Projects judges and changes git:
  - folders, cleanliness, fast-forward only, expected state;
  - every step under the repository's lock;
  - and the record.
- Work owns the Office actions on Tasks and Initiatives, judges the Task's rules (its state; that no Stage or turn runs), and calls Projects through a port.
- Project-level operations are Projects' own actions.

### Recommendation: B

This is the shape `ProjectWorktrees`→`TaskWorktrees` and `ProjectBranchDeletions`→`BranchDeletions` already have (`apps/service/src/modules/work/MAP.md`).

**Projects:**
- A new application service `GitStateOperations` (`projects/application/git-state-operations.ts`) holds the four changing operations and `GitStates`, the reading.
- Each operation takes the caller's author (who, the user who asked, the user who allowed, the Task or the Stage run) and `why`.
- Inside `git.exclusively(project.path)` each operation:
  1. judges the state afresh;
  2. compares it with the input's expected state;
  3. writes the record;
  4. changes;
  5. ends the record.
- `fast_forward_branch`, `detach_office_clone` and `discard_clone_changes` are Projects' own Office actions. Their subject is the Project.

**Work:**
- A new `TaskGitState` service holds `release_worktree` and `discard_task_changes`. Their subject is the Task.
- It judges the Task's state and runs holding the Task's lock (`TaskLocks`, Work), which Start over and Reopen… hold throughout, and Resume, Restart from…, Park and every Drop take.
- Start, Make a plan and Plan with don't take that lock today. Task 3 makes them take it, so a Start or a Planning asked meanwhile waits for the release and is judged after, on the Task's new state. Without it a Start judged Ready could open the worktree the release is removing.
- It asks Pipelines whether a Stage run is running through a read port filled by Pipelines, as `StageResults` is, and asks Conversations whether a turn runs on the Task's Threads.
- It then calls `ProjectGitState`→`GitStateOperations`.

**Reused, not written again:**

| Need | Existing code | From |
|---|---|---|
| Who has a branch checked out: The Office's clone (clean or not), the user's own checkout, a Task's worktree, elsewhere; realpath'd, inside `repositories/` | `TargetBranchCheckouts.of` / `checkoutIn` (`projects/application/target-branch-checkouts.ts`) | Task f15a816b |
| Detach a clean Office clone under the lock | `TargetBranchCheckouts.free` → `Git.detachHead` | Task f15a816b |
| Refusal words for a checked-out target ("Commit or discard them there", "Check out another branch there", "Once that Task is Done or Dropped") | `targetCheckedOutRefusal` | Task f15a816b |
| Fetch a branch and tell fast-forward from diverged | `TaskBases.freshExistingBranch` (`projects/application/task-bases.ts`) | Task f15a816b (catch the target up) |
| Move a local branch only from the commit judged | `Git.moveRef` with `expected`, as `BranchPublishing.moveTarget` | Task f15a816b |
| Remove an ended Task's worktree, branch kept: the Publishing Task's under its Initiative branch's hold, a Publish a branch Task's through `releaseSourceBranch`, idle sessions ended, the file of earlier Stage runs removed | `EndedTaskWorktrees.release` (`pipelines/application/ended-task-worktrees.ts`) → `Worktrees.remove`, `Worktrees.releaseSourceBranch` | Task 0be75dc5 |
| Which Task a folder is the worktree of; which Tasks have worktrees | `Worktrees.taskOfWorktree`, `Worktrees.tasksWithWorktrees` | both |
| Drop uncommitted changes, untracked included, ignored kept | `Git.discard` (`Worktrees.discard` for a Task) | Stop's discard |
| Uncommitted paths, HEAD, where branches are checked out | `Git.uncommittedPathsUnder(…, ".")`, `Git.head`, `Git.checkedOutBranches` | existing |

`EndedTaskWorktrees.release` becomes the one "release a Task's worktree" step, which both the end of a Task and `release_worktree` call. Today it catches and logs. It is split so the caller gets the error, and the event handler and sweep keep logging. `release_worktree` on a Done or Dropped Task is that same step run again now, instead of waiting for the next start's sweep.

## 4. Authority

### Options

**A. Put the operations in an existing group,** such as Project upkeep or Moving work.
- No new row.
- Devops has Project upkeep Allowed, and the CTO and Office Manager have Moving work at Ask me, so git moves would come to them silently. That breaks "off unless granted".

**B. One new group, Branches and worktrees, plus a capped group for discarding.**
- The group is Never everywhere until a card grants it.
- Discarding can never be made Allowed, so the user's approval is the confirmation.

**C. One new group with the cap on all of it.**
- Releasing, fast-forwarding and detaching lose nothing git tracks or that The Office keeps elsewhere: the rules in [5](#5-safety-rules-in-code) refuse them on uncommitted work. A release drops only ignored files, as every Task's end already does, and its card says so. Capping them would force a click on every harmless move with no gain in safety.

### Recommendation: B

**Where it sits:** the Work area.
- The operations exist to unblock work: Tasks' worktrees, branches that Publish a branch Tasks use.
- The user asks for them in the same breath as Start and Stop.
- Projects and settings › Project upkeep would hand them to Devops' Allowed row.

**The rows:**

| Row | Holds | Takes | Default |
|---|---|---|---|
| Work › Branches and worktrees (group `branchesAndWorktrees`) | `release_worktree`, `fast_forward_branch`, `detach_office_clone` | Allowed, Consult _person_, Ask me, Never; no Proposal, as the tool acts on state that moves (as [Workstation commands](../spec/6-permissions-and-safety.md#workstation-commands)), through the row's `onlyValues`; one value, no own and others' pair | Never on every preset and from scratch |
| Work › Discard uncommitted changes (group `discardUncommittedChanges`, the destructive cap) | `discard_task_changes`, `discard_clone_changes` | Ask me or Never | Never on every preset and from scratch |

**The destructive cap:**
- A third `AuthorityCap` value, `"destructive"`, beside `"trust-anchor"` and `"users-alone"`.
- `valuesTakenBy` gives it Ask me and Never only; today every capped row takes Proposal, Ask me and Never, so the list goes by the cap's kind. Proposal is left out: a Proposal applied days later would discard what is there then, which only the fingerprint would catch. The approval card in the moment is the confirmation the user asked for.
- `heldToCap` turns Allowed, Consult and Proposal into Ask me, so a hand-edited card still holds the call. Today it turns Allowed and Consult only; Proposal joins them for this cap alone.
- The card marks the row as capped, reading "Ask me or Never only" and linking to its reason in [6](../spec/6-permissions-and-safety.md).
- **The spec already says Workstation commands takes no Proposal, but its row in `AUTHORITY_AREAS` sets no `onlyValues`, so the service accepts Proposal there.** The web's fixture already lists four values. Task 3 sets `onlyValues` on Workstation commands as it does on Branches and worktrees, since both use the same mechanism.
- Consult _person_ is left out for the same reason as the trust anchor's cap: a colleague's Allow once would let one Agent destroy another's work.

**From scratch is Never here.** For Discard uncommitted changes that is the rule already: a capped row is Never from scratch. For Branches and worktrees it is an exception to "a Role hired from scratch starts every group at Ask me". The Task asks for off unless granted. A Role from scratch is the one most likely to be given broad words and little review.

**A missing value reads as Never:** a card from before the update, a rollback's included, reads both rows as Never ([A missing authority value](../spec/6-permissions-and-safety.md#a-missing-authority-value)).

**The Caretaker's fixed Authority.** These rows change. Every other row stays as it is.

| Row | Today | Now |
|---|---|---|
| Work › Moving work | Never | Ask me |
| Work › Gates and runs | Never | Ask me |
| Work › Continue at a Gate on own work (capped) | Never | Never: the Caretaker creates Tasks (this one among them), and its own work passing its own Gate is what the trust anchor keeps with the user. On Tasks it neither created nor worked a Stage of, Continue goes through Gates and runs |
| Work › `publish_branch` | Never | Ask me, as every preset that has it |
| Work › Branches and worktrees | (new) | Ask me |
| Work › Discard uncommitted changes (capped) | (new) | Ask me |
| Initiatives › Initiative records | Never | Ask me (`take_out_of_initiative` and the dependencies are here) |
| Initiatives › Running an Initiative | Never | Ask me |

Why Ask me and not Allowed for the Caretaker:
- **It is fixed:** the user can't narrow it on its card, so its value must be the safe one for every user.
- **It runs in the user's own Thread:** Ask me costs the user one Allow once on a card inline, in the conversation where they asked, with nothing to retry in a dialog. That is the pain the Task names.
- **Allowed would make the Caretaker the widest-reaching person in The Office for moving work,** past the CTO and the Office Manager, who are at Ask me.

**Not changed:** the presets. The CTO, Devops and the Office Manager get Branches and worktrees only when a user sets it on their card. Their defaults can be revisited once the Caretaker's use shows what is needed.

## 5. Safety rules in code

Each rule is a domain rule: a refusal in the handler for every setting, Allowed included.
- Each is made by the tool's own check before the call is held, and again on the repeat after Allow once ([5.4.1](../spec/5.4.1-engine-kinds.md#one-ruling-step)).
- Each is made a third time inside the repository's lock as the operation runs.
- Each refusal says the cause and what to do, in the shape of `targetCheckedOutRefusal`.

1. **Only The Office's folders change.**
   - An operation changes files only in a Task's worktree (`Worktrees.pathOf`, a Task id directly under `<office-data>/worktrees/<project>/`) or in The Office's own clone (`TargetBranchCheckouts.checkoutIn` → `office-clone`, realpath'd inside `<office-data>/repositories/`).
   - The user's own checkout, a Project added by folder, is read only. So is any other worktree. "<folder> is outside The Office's folders: check out another branch there yourself."
   - The repository's refs are shared with the user's checkout, and The Office already moves them at Publish. Rule 4 keeps a ref move off any branch checked out there.
2. **No running Stage's worktree, nor a held one's.**
   - A Task's worktree is released or discarded only while the Task is Backlog, Ready, Done or Dropped, with no Stage run running (asked of Pipelines) and no turn running in a Thread on it.
   - In progress and Waiting on you are refused. So is Planning, whose Planner reads the worktree. So are Paused and Parked, whose edits and session are kept on purpose: "Stop, Restart from… or Start over discards them as part of the move".
   - The check runs holding the Task's lock (`TaskLocks`), which Start, Make a plan and Plan with take too once Task 3 lands ([3](#3-where-the-operations-live-and-the-code-they-reuse)), so no Start, Planning, Resume or Restart from… slips in between.
   - The Task's run environment is stopped before the folder goes. A running container keeps the folder it mounted (the run-environments module's trap).
3. **No move of a Task's or an Initiative's branch.**
   - `fast_forward_branch` refuses every `office/*` and `initiative/*` branch, whatever the Task's state. Those move only through The Office's own moves of Tasks and Initiatives: Stage commits, `update_branch`, Start over, Publish, a Publish a branch Task's Stages on its source, Back to Shaping. "office/<id> is <Task>'s branch: it moves only with that Task."
   - This is stricter than "not while the Task has Stage runs", and checkable by name with `TaskBases.taskOfBranch` and the `initiative/` prefix (`initiativeBranchOf`).
   - The other branches a Task works on are a Conflict resolution Task's pull request branch and a Publish a branch Task's source. Each is checked out in that Task's worktree from its Start until it ends, as neither Task goes back to Backlog or Ready once started (Start over and Reopen… are refused for both, [2.4.5](../spec/2.4.5-stopping-and-restarts.md#start-over), [2.1.3](../spec/2.1.3-tasks.md#reopen)), and a release is refused outside Backlog, Ready, Done and Dropped (rule 2). So rule 4 keeps them still while the Task has Stage runs.
   - No other operation moves a branch: release, discard and detach leave every ref where it is.
4. **No ref moved under a working copy.**
   - A branch checked out anywhere other than a clean Office clone is never fast-forwarded: in a Task's worktree, the user's own checkout or elsewhere, a moved ref would leave the files behind HEAD.
   - The words are `targetCheckedOutRefusal`'s.
5. **No uncommitted work lost unless confirmed.**
   - Release, detach and a fast-forward in the clone refuse any uncommitted change, untracked files included (`Git.hasUncommittedChanges`).
   - Only the two discard tools drop changes. They drop exactly the `paths` the call lists, judged equal to what is uncommitted now, and only through the destructive cap ([6](#6-confirming-a-destructive-operation)).
6. **Fast-forward only, never rewritten.**
   - `fast_forward_branch` moves only when `to` contains `from` (`TaskBases.freshExistingBranch` decides, its "diverged" refusal reused). It moves with `Git.moveRef(…, expected: from)` or `Git.fastForward`, which git refuses otherwise.
   - No operation resets, force-moves or rebases.
7. **No branch deletion and no push.**
   - No operation calls `Git.deleteRemoteBranch`, `Git.push`, `Git.pushCommit` or removes a `refs/heads/*` ref. A test asserts this over every operation with a recording Git fake.
8. **One writer at a time.**
   - Every operation judges and changes inside `Git.exclusively(project.path)`, the lock Publish, branch deletion and worktree creation take.
9. **Judged afresh, against what was read.**
   - The input names the state the Agent read (`expectedHead`, `paths`, `from`, `to`). Inside the lock, an operation whose state differs is refused: "<what> changed since it was read; read the git state again." Nothing changes.

The fire alarm holds these calls as it holds every Office tool call, and a test instance of The Office has no real Project to act on ([6 Test instances](../spec/6-permissions-and-safety.md#test-instances)).

## 6. Confirming a destructive operation

### Options

**A. A Decision the Agent opens** ("May I discard these files?"), then the call.
- The Agent writes the question, so it can leave things out, and nothing ties the answer to the call.

**B. The held call's approval card is the confirmation.**
- The destructive cap makes every discard an Ask me.
- The card lists, from the call's own input, exactly what goes.
- Allow once lets that one call run once, judged afresh.

### Recommendation: B

- **The card** is the existing approval card ([2.4.2](../spec/2.4.2-decisions.md#proposals-and-approvals)), with the tool's approval lines in place of its input:
  - "Discard the uncommitted changes in <Task>'s worktree" or "in <Project>'s own checkout (The Office's clone)";
  - the folder's path;
  - the commit it stays at (`expectedHead`, short);
  - every path that goes, one per line, folded after the first 20 with "and <n> more", the fold opening to all of them. The 500-path limit keeps the card readable;
  - "Ignored files, such as dependencies, stay";
  - the Agent's `why`.
- **The non-destructive operations,** where a card holds them (Ask me or Consult), list:
  - release: the folder, "<branch> stays at <commit>" and "Ignored files, such as dependencies and screenshots, go with the folder";
  - fast-forward: "<branch>: <from> → <to>, <n> commits" with up to 5 subjects;
  - detach: the folder, "<branch> is free; the checkout stays at <commit>".
- **Allow once is judged afresh.** The repeat has the same input, so the tool's check runs again and then the operation judges again inside the lock (rule 9). It is refused, with nothing done, if any of these changed since the card was shown:
  - the HEAD;
  - one path more or fewer;
  - the Task's state;
  - a Stage that started.

  The Agent reads the state again, and a new card is shown.
- **Deny** leaves everything as it is, as for any held call.
- **Auto mode** doesn't change it: an approval of a held call always reaches the user ([2.1.5](../spec/2.1.5-planning-and-start.md#decisions-in-auto-mode)).

## 7. The record

### Options

**A. Lines in the Task's existing History tables** (`task_state_changes`, `record_edits`).
- A Project's clone operations have no Task to hang on.
- The before and after don't fit an edit's shape, which keeps no values.

**B. One table of git-state operations in Projects,** which Work's History and the Project page read.
- One record for Task and Project operations alike.
- It follows the model of the Project setting change and of `workstation_command_runs` (why, who asked, who allowed).

### Recommendation: B

**The table, `git_state_operations`** (Projects; expand only, a new table, so the release before ignores it):

| Column | Holds |
|---|---|
| `id` uuid | |
| `project_id` text, not null | |
| `task_id` uuid, null | The Task, for a Task's operation |
| `operation` text | `release-worktree`, `discard-task-changes`, `discard-clone-changes`, `fast-forward-branch`, `detach-office-clone` |
| `folder` text, null; `branch` text, null | What it acted on |
| `why` text, not null | The Agent's required `why`, or the user's when a later screen runs it |
| `made_by` jsonb, not null | The author row History uses: a user, or a person by Role, name and title, with the Thread or Stage run |
| `asked_by` text, null; `allowed_by` text, null | The user who asked, as [History](../spec/2.1.3-tasks.md#history) decides it, and the user (or Consultant) who allowed a held call |
| `before` jsonb, not null | HEAD and branch, the uncommitted paths for a discard, `from` for a fast-forward |
| `after` jsonb, null | HEAD and branch after, `to` for a fast-forward, the dropped paths |
| `outcome` text, not null | `started`, `done`, `failed` or `interrupted` |
| `detail` text, null | git's words when it failed |
| `started_at`, `ended_at` | |

**Not one transaction, and why.** A git change can't share a database transaction, unlike a Project setting change.
- So the row is written `started` inside the lock, before the git change, and ended `done` (with `after`) or `failed` (with git's words) right after, still inside the lock.
- As The Office starts, a row still `started` becomes `interrupted`, and its line reads "didn't finish: The Office stopped while it ran".
- So no change happens without a record, at the cost of a rare record of a change that may half have happened. For a worktree removal or a discard, that change is the one asked for anyway.

**Where it shows:**
- **The Task page's History:** a Task's operations merge into its History by time, which `GET /tasks/:id/history` and `read_task` give. Work reads them through a port filled by Projects. Examples:
  - "Worktree released by the person in the Role caretaker, asked by Ann Lee, allowed by Ann Lee: <why>";
  - "Uncommitted changes discarded (3 files) by …", the paths in its detail;
  - "… failed: <git's words>".
- **An Initiative's History** shows none of its own: its operations are on its Tasks or its Projects.
- **The Project page:**
  - a block "Git operations" below Workstation commands, in the Environment section: the Project's newest 20, from `GET /projects/:id/git-state-operations`, each with its operation, badge (**Done**, **Failed**, **Didn't finish**), when, "Asked by", "Allowed by" or "Allowed by their Authority", why, and the before and after;
  - Recent activity's timeline gets a line "Git: <operation> by <who>".
- **Web events:** `project.git-state-operation` (Project id, Task id or none), which refreshes the Project page's block and, with a Task id, the Task's History.
- **Kept** with the Project, removed with it. A Task's rows stay when the Task is archived, as its History does.

## 8. The spec changes

Made by the build Tasks, in each page's fixed form.

**[6 Permissions and safety](../spec/6-permissions-and-safety.md)**
- Tool areas table, the Work row: add "Branches and worktrees; Discard uncommitted changes (capped, destructive)".
- A new section **Git state by Agents**:
  - `read_git_state` in Core;
  - the two rows and what each holds;
  - Branches and worktrees takes no Proposal;
  - the refusals made up front and again after Allow once;
  - "the operations and their rules are in [5.5 Git state by Office tools](../spec/5.5-git-and-isolation.md#git-state-by-office-tools)";
  - the record, linking to 2.1.3 History.
- The trust anchor section, or a new heading **The destructive cap** beside it:
  - Ask me or Never only;
  - why Proposal and Consult are left out;
  - the card marks the row with this reason.
- The user's alone, "Not the user's alone": add "releasing a worktree, fast-forwarding a branch and detaching The Office's clone: Work › Branches and worktrees; discarding uncommitted changes: Work › Discard uncommitted changes, under the destructive cap". The bullet for deleting a branch stays, adding "no git-state operation deletes a branch or pushes".
- Core's reading tools: add `read_git_state`.
- Defaults › Authority by role: two rows, Never in every column, from scratch included, with a bullet for the from-scratch exception.
- A missing authority value: "Branches and worktrees and Discard uncommitted changes missing from a card read as Never."

**[2.2 People](../spec/2.2-people.md#caretaker)**
- The Caretaker's fixed Authority table: the rows of [4](#4-authority) (Moving work, Gates and runs, `publish_branch`, Branches and worktrees, Discard uncommitted changes, Initiative records, Running an Initiative at Ask me; Continue at a Gate on own work Never).
- Its words "equals its reach before Authority came, nothing more" become "its reach before Authority came, and the moves of work and git state the user asks of it, each at Ask me".

**[5.5 Git and isolation](../spec/5.5-git-and-isolation.md)**
- A worktree per Task: "The Office owns every git change" gains "and the git-state operations a person runs through Office tools ([Git state by Office tools](../spec/5.5-git-and-isolation.md#git-state-by-office-tools))".
- A new section **Git state by Office tools** holds:
  - the five operations with their input, change and refusals ([2](#2-the-git-state-operations));
  - the domain rules 1 to 9 ([5](#5-safety-rules-in-code));
  - that history is never rewritten and branches never deleted or pushed;
  - that a released worktree is made again at the next Planning or Start, its run environment stopped first;
  - that a row still `started` becomes `interrupted` as The Office starts.
- The Covers line and the [topic map](../spec/README.md#topic-map) gain "git state by Office tools".

**[2.1.3 Tasks](../spec/2.1.3-tasks.md)**
- History: a bullet "A Task's History also holds each git-state operation on it, with who, who asked and allowed, why and what it did ([5.5](../spec/5.5-git-and-isolation.md#git-state-by-office-tools))".
- Office actions on a Task: a bullet naming `release_worktree` and `discard_task_changes` with their rows.

**[2.1.1 Projects](../spec/2.1.1-projects.md#recent-activity)**
- Recent activity: the Git line.

**[5.4.1 Engine kinds](../spec/5.4.1-engine-kinds.md#office-actions)**
- Office actions: the new actions in the list of declared actions, if the page lists them by area.

**[screens/task-page.md](../spec/screens/task-page.md#history-tab)**
- History: the lines' words, and the fold showing a discard's paths.

**[screens/project-page.md](../spec/screens/project-page.md)**
- The Git operations block below Workstation commands, and the Recent activity line.

**[screens/people.md](../spec/screens/people.md#role-card-tab)**
- The capped mark's reasons gain "Destructive", and a row under the destructive cap reads "Ask me or Never only" where the others read "Proposal, Ask me or Never only".

**[GLOSSARY.md](../../GLOSSARY.md)**
- Git state, The Office's own clone, Release a worktree, Destructive operation, the destructive cap ([Terms](#terms)).

## 9. The build breakdown

They go as **one Initiative**, "Agents manage git state", in the-office: four Tasks with an order between them and one outcome to check against. Its dependencies are inside it. The two Tasks this design builds on are Done, so nothing outside waits.

| # | Task | Kind | Changes | Waits for |
|---|---|---|---|---|
| 1 | The Caretaker can move work, publish branches and run Initiatives at Ask me | Feature | `CARETAKER_AUTHORITY` (Moving work, Gates and runs, `publish_branch`, Initiative records, Running an Initiative at Ask me); its tests; 2.2 Caretaker table and words; 6 › Authority by role's Caretaker bullet | none |
| 2 | Agents read a Task's, an Initiative's or a Project's git state | Feature | Projects `GitStates`; the three `GET …/git-state` routes; the Core reading tool `read_git_state`; RepositoryLocks answers whether a repository's lock is held; tests on real git; 6 Core list; 5.5 a first heading for the reading | none |
| 3 | Agents release worktrees, fast-forward branches, detach The Office's clone and discard uncommitted changes, as far as their Role allows | Feature | Authority rows `branchesAndWorktrees` and `discardUncommittedChanges`, the `destructive` cap (contracts and People), the Caretaker's two rows at Ask me; the five Office actions and their routes and approval lines; Projects `GitStateOperations` reusing the code in [3](#3-where-the-operations-live-and-the-code-they-reuse) (`EndedTaskWorktrees.release` split out); `onlyValues` on Branches and worktrees and on Workstation commands (no Proposal); Work `TaskGitState` under `TaskLocks`, with Start, Make a plan and Plan with made to take that lock too, and the Pipelines and Conversations read ports; the Task's run environment stopped before a release; the `git_state_operations` table and migration; the `interrupted` sweep; the event; tests of every rule in [5](#5-safety-rules-in-code) on real git, and of the cap; spec 6, 5.5, 2.1.3, screens/people.md, glossary | 2 |
| 4 | The Task page and the Project page show git-state operations | Feature | Work's History reads the operations (port to Projects); `GET /projects/:id/git-state-operations`; the Task page's History lines; the Project page's Git operations block and Recent activity line; the web event's handling; screens/task-page.md, screens/project-page.md, 2.1.1 Recent activity | 3 |

- **Task 1 is the cheap, independent win:** with it alone, "start/stop/restart this Task", "take it out of the Initiative" and "publish these two branches" work from the Caretaker's Thread.
- **Task 3 is the large one** (contracts, People, Projects, Work, migration). Its Plan should split it for sub-agents along those layers, the contracts and the Authority rows first.
- **Task 4 could fold into 3** if 3's Plan finds it small. It is kept apart so 3's review stays on the safety rules.
