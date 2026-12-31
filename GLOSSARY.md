# The Office

A workspace for a few users, each signed in, run like an office, where AI agents turn ideas into published changes across the users' projects while the users plan, steer and tune the work. Always written with "The".

## Language

### Work

**Project**:
A repository The Office works on, with its own commands and settings.
_Avoid_: Repo (in the UI), workspace

**Project command**:
One of a Project's named commands, beside its install command: a key, fixed once added, by which Pipelines and Agents name it, a name, a Command kind and a command line. Every Project starts with Build, Lint and Test.

**Feature switch**:
A Project's on/off setting for one of The Office's features: Connected devices, Test targets, GitHub issues and Run environment (its Run environment setting). Connected devices, Test targets and GitHub issues are on unless set; a feature that needs another can't be on while that is off. A Project has no kind, so any mix is possible. Set on the Project page's Features tab or proposed by Devops at onboarding.
_Avoid_: Project kind, toggle, flag

**Command kind**:
What a Project command does: build, lint or test. A run of a test command, under any key, gets the test handling: the worktree restored, the files it wrote moved out of it, and its Re-run command run in its place once when it fails.
_Avoid_: Command type

**Re-run command**:
A test command's optional second command line, which The Office runs once in its place when it fails, such as one running only the failed tests; a pass there is a flake. Blank means no re-run: the failure fails the Stage.
_Avoid_: Retry command, flaky re-run

**Before publishing**:
A Project's optional command line that runs in the Task's worktree before Publish ships anything, with the Project's own variables; what it changes is committed and shipped. Not a Project command: it has no key, and blank runs nothing. It runs again each time Publish runs.
_Avoid_: Pre-publish hook, publish command

**After publishing**:
A Project's optional command line that runs in the Task's worktree once Publish opened the pull request or merged, with the Project's own variables and what shipped. Not a Project command: it has no key, and blank runs nothing. Its failure ends the Publish Stage with the Publish result After publishing failed, which its routes may take; with none, it goes to the CTO, then the user.
_Avoid_: Post-publish hook, publish command

**Mark**:
A Project's short label on a colour, one of four offered or a custom one, shown with its name, and what any picture of the Project falls back to.
_Avoid_: Avatar, initials

**Icon**:
A Project's image, in a light and a dark version, uploaded or copied from its repository, shown in place of its Mark's label and colour wherever the Mark shows, in the version for the palette shown.
_Avoid_: Avatar, thumbnail

**Logo**:
A Project's image, in a light and a dark version, uploaded or copied from its repository, shown at its own proportions, larger than the Mark, on the Project's page and card, in the version for the palette shown.
_Avoid_: Banner

**Install inputs**:
The files of a Project whose change makes a worktree run the install command again, such as a lockfile.
_Avoid_: Dependency files, install files

**Repository URL**:
The https or ssh git URL a Project was added from; The Office clones it into its data directory. A Project added by path has none.
_Avoid_: Remote, clone URL, Git URL (in the UI)

**Repository file browser**:
The window for picking one file committed on a Project's base branch, shown as a tree of one commit, each folder read as it unfolds; the caller says which extensions show.
_Avoid_: File picker, repo browser

**Office identity**:
The only credentials The Office's git uses, shared by every Project and separate from the user's own: Sign in with GitHub and the Office ssh key. Other hosts over https are reached anonymously.
_Avoid_: Machine credentials, service account, bot

**Sign in with GitHub**:
The Office's sign-in to GitHub through a GitHub App the user registers and installs once; its user token, kept fresh by The Office and never seen by Agents, fetches, pushes and opens pull requests for every GitHub Project. It is The Office's own git identity, one and shared by every user; a user signing in to The Office with their GitHub account is Continue with GitHub, which uses the same App but never this sign-in or its token.
_Avoid_: GitHub login, GitHub token, OAuth (in the UI)

**Office ssh key**:
The ssh key The Office generates and keeps for ssh remotes on any host; the user adds its public half to each host.
_Avoid_: Deploy key, SSH identity

**Trusted host**:
An ssh host whose key The Office's ssh accepts: GitHub's from GitHub's published list, any other once the user confirmed its fingerprint.
_Avoid_: Known host, allowed host, verified host

**Unconfirmed host**:
An ssh host an Office git command was refused for because its key isn't confirmed yet; the user compares its fingerprint with the host's own and confirms it, which makes it a Trusted host.
_Avoid_: Waiting host, pending host, unknown host

**Idea**:
A thought captured quickly and not yet shaped into work; it may become an Initiative or a Task, or be dropped.
_Avoid_: Draft, note, backlog item

**Initiative**:
A multi-task effort toward one outcome, whose Tasks are ordered by dependencies. In each Project it spans it may have an Initiative's Pipeline, and then works there on the Initiative's branch.
_Avoid_: Plan, epic, effort

**Waits for**:
Between Ideas and Initiatives: an Idea or Initiative waits for any number of Ideas and Initiatives, in any Project, until each is Done (an Idea counts through the Initiative it is shaped into) or Dropped; a cycle is refused, an Idea's waits move to its Initiative when it is shaped, and a waiting Initiative's Tasks are queued at Start. Between Tasks the same words name a Task's dependency on its blocker.
_Avoid_: Depends on, blocked by (for Ideas and Initiatives), prerequisite

**Roadmap**:
A named plan with a one-line goal and one or several Projects, holding Ideas and Initiatives, each in at most one Roadmap, listed in the order their waits give, each with its state (Waiting, Ready to shape, Shaping, Active, Done or Dropped), and its progress "<done> of <counted> done". It has no branch, Pipeline or Auto mode, is never Done by itself, and is archived by hand.
_Avoid_: Milestone, release plan, epic

**Ready to shape**:
A new Idea none of whose waits still holds: the state of such an Idea in a Roadmap, and, on Now, the nudge to shape one that had a wait once the last is Done or Dropped.
_Avoid_: Unblocked Idea, ready Idea

**Ready to start**:
On Now, an active Initiative none of whose Tasks has started, whose last wait has just been Done or Dropped, nudging the user to start it. Not a Task state: a Task is Ready.
_Avoid_: Unblocked Initiative, startable

**Initiative's Pipeline**:
The Pipeline an Initiative has in one of the Projects it spans, an office-wide Pipeline or that Project's own Project Pipeline, chosen while shaping, None by default; whether a Project has one is fixed at Confirm. With one, the Initiative works on the Initiative's branch in that Project, and the Pipeline runs only in that Project's Publishing Task.
_Avoid_: Initiative workflow, release Pipeline

**Initiative's branch**:
`initiative/<short name>`, made from the base branch in each Project where an Initiative has a Pipeline. Its Tasks start from it and publish into it, it keeps up with the base, and it is kept until deleted by hand or by Delete branches once merged.
_Avoid_: Feature branch, integration branch, epic branch

**Target branch** (a Task's):
The branch a Task's own branch (`office/<id>`, the Task's branch) starts from and that Publish lands into, by merge or by a pull request. The Project's base branch by default; the user or an Agent can choose another until the Task starts, and a Task made in an Initiative with a branch is locked to the Initiative's branch. Shown as "Publishes into".
_Avoid_: Base of the Task, working branch

**Git state**:
What git holds for a Task, an Initiative or a Project, as The Office reads it: its branches and where each is checked out, a worktree's HEAD and uncommitted changes, how a branch stands to its Target branch and to the remote's copy, whether a Stage runs, and whether the repository's lock is held. `read_git_state` answers it.
_Avoid_: Repo status, git status (for the whole answer)

**The Office's own clone**:
A Project's own checkout when The Office cloned it into its `repositories/` folder, for a Project added by Repository URL. A Project added by its folder has none: its checkout is the user's own checkout.
_Avoid_: Managed checkout, mirror

**Git-state operation**:
One of the five Office actions that change git state: release a worktree, discard a Task's or The Office's own clone's uncommitted changes, fast-forward a branch, and detach The Office's own clone. Each is judged afresh against the state the Agent read, never deletes a branch or pushes, and is recorded with who made it and why. See [5.5](docs/spec/5.5-git-and-isolation.md#git-state-operations).
_Avoid_: Git command, git action

**Release a worktree**:
Remove a Task's worktree folder, with its ignored files, while its branch and commits stay; the next Planning or Start makes it again. The Office does it as a Task ends, and a person with `release_worktree` for a Task in Backlog, Ready, Done or Dropped. See [5.5](docs/spec/5.5-git-and-isolation.md#git-state-operations).
_Avoid_: Delete the worktree, clean up, prune

**Destructive operation**:
A git-state operation that loses something nothing else keeps: today only discarding uncommitted changes. It is under the destructive cap. See [6](docs/spec/6-permissions-and-safety.md#the-destructive-cap).
_Avoid_: Dangerous operation, unsafe action

**Short name** (an Initiative's):
The name of its Initiative's branch, one for the whole Initiative, made from its title once any of its Projects has a Pipeline, editable while shaping and fixed at Confirm.
_Avoid_: Slug, key

**Publishing Task**:
The Task "<Initiative> → <Project>" that The Office adds in each Project where an Initiative has a Pipeline, once every other Task of the Initiative is Done or Dropped. It follows its Project's Initiative's Pipeline on the Initiative's branch, and its Publish puts the whole change into the base branch.

**Conflict resolution Task**:
The Task "Resolve conflicts: <Task>" that The Office makes when the user presses Resolve conflicts on a pull request in Work › Pull requests whose mergeable status is Conflicts. It works on the pull request's own branch in the built-in **Resolve conflicts** Pipeline: an Agent Stage merges the base into the branch and resolves the conflicts, a Test Stage checks it, and Publish pushes the branch to the same pull request. It belongs to its Project and never joins an Initiative; at most one is open for a Task.
_Avoid_: Merge fix, Rebase Task
_Avoid_: Release Task, merge Task, final Task

**Publish a branch Task**:
The Task "Merge <source> into <target>" or "Open pull request: <source> → <target>" that The Office makes when the user presses Publish a branch in the Publish a branch window, or a person's `publish_branch` call is approved. It is a Chore on the Project's Pipeline for publishing a branch, works on the source branch itself and publishes into the target branch. It never joins an Initiative and can't be moved.
_Avoid_: Merge Task, Branch Task, Ship Task

**Source branch** (a Publish a branch Task's):
The branch the Task works on and publishes: any local or remote branch of the Project, an Initiative's branch, a proof-of-concept branch, or the branch of a paused or stopped (Paused or Parked), Dropped or Done Task; never one a running or Ready Task works on. Its target is the **Target branch** it publishes into.

**Publish a branch Pipeline**:
The built-in Pipeline (`publish-a-branch`) a Publish a branch Task follows by default: Tests, then Review the diff (a Gate), then Publish. Seeded and protected as Resolve conflicts is.

**Pipeline for publishing a branch** (a Project's):
The Project setting that names the Pipeline its Publish a branch Tasks follow, the Publish a branch Pipeline until another is chosen, with the Stages ticked by default in the window. A Stage left unticked ends Skipped as the Task starts.

**Squash into one commit**:
A Publish a branch choice, for a merge or a pull request: the source branch lands as one commit with a message the user writes or accepts. On a pull request it is recorded and Merge in Work › Pull requests recommends "Squash and merge".

**Keep the commits**:
A Publish a branch choice, for a merge or a pull request: the source branch's commits reach the target unchanged, as a Publishing Task carries an Initiative's. On a pull request it is recorded and Merge recommends "Create a merge commit".

**Task**:
One unit of work in a Project, done when its Definition of Done is met: a published change, an Attachment, or both.
_Avoid_: Job, ticket, issue

**Task kind**:
What a Task is: **Feature**, new or changed behaviour; **Bug**, something that doesn't work as it should; **Chore**, upkeep such as an update or a clean-up. It shows as "Kind" on a Task. New Tasks are Features. The Tasks The Office adds on its own (the Off-board Tasks, Publishing, Conflict resolution) are Chores.
_Avoid_: Type, Issue type, Category, Issue (as an entity)

**Off-board Task**:
A Task The Office makes and starts at once, kept off the Work board: a Project's Onboard Task ("Onboard") and its "Set up the run environment" Task. It is still a Task, with its page, worktree, Stages, Decisions, Pause, Stop, Resume, Drop, commit message and Publish; "without a Task" means only no Ready step, no Start and no board card, never no record. It starts through the normal start-or-queue, so every limit holds and with no room it is Queued; at most one of each kind is open per Project. Its Project page, Now and Activity follow it. Publishing and Conflict resolution Tasks aren't Off-board Tasks.
_Avoid_: Background Task, hidden Task, system Task, set-up Task

**Drop reason**:
Why a Task was Dropped, optional: a saved Drop reason, a custom reason written for that Task alone, or Duplicate (of another Task).
_Avoid_: Resolution, Close reason

**Saved Drop reason**:
One of the Office-wide list's reasons, offered under Reason at every Drop and kept in Settings › Drop reasons.
_Avoid_: Preset, template, Other

**Custom reason**:
A Drop reason's words written for one Task, never saved.
_Avoid_: Other, free text

**History**:
A Task's, an Idea's or an Initiative's record of what happened to it, oldest first: its state changes and each edit of its fields (which field, when, and who: the user, a person or The Office), never the old or new text. Shown on the record's page and read by Agents with its record. See [2.1.3](docs/spec/2.1.3-tasks.md#history). Not the Stage history, which is a Task's Stage runs.
_Avoid_: Audit log, changelog, activity (Activity is what The Office is running)

**Caused by**:
The Task whose change brought a Bug in. The other Task lists it under "Caused bugs".
_Avoid_: Regression of, Introduced by

**Found in version**:
The release a Bug was seen in: one of the Project's `v*` tags, or free text.
_Avoid_: Affected version

**Found while working on**:
The Task a Task of any Kind, or an Idea, was found while working on: the Task whose Agent proposed it as a Bug Task or opened it as a finding, or the Task whose Thread it was created or captured in. Set only as the record is made, never changed. See [2.1.3](docs/spec/2.1.3-tasks.md#found-while-working-on).
_Avoid_: Parent, Origin task

**GitHub issue**:
An issue in a Project's GitHub repository. Importing one makes a Task from it, once only, and the Task lists it in its linked records.
_Avoid_: Ticket, External issue

**Shaping** (a Task state):
The first state of a Task added to an Initiative still being shaped: off the Work board, and it can't be planned or started until Confirm moves it to Backlog. Dropping the Initiative drops it too.
_Avoid_: Draft, on hold, pending

**Description**:
A Task's optional account, in the user's own words, of what they want; it sits above the Plan, and the Planner plans from it and the title.
_Avoid_: Summary, brief, notes, using "description" for the Plan

**Plan**:
How a Task will be implemented, written by the user or with the Planner before implementation starts.
_Avoid_: Using "plan" for an Initiative or for the Description

**Definition of Done**:
A Task's plain-language statement of what must be true when it is done; the Task ends when it is met.
_Avoid_: Acceptance criteria, DoD (in the UI)

**Commit message** (a Task's):
The message of the one commit Publish lands a Task as (of a Publishing Task, the message of its Stages' commits), following its Project's commit convention: suggested by the Planner, updated by its Agent Stages, editable by the user until Publish lands it; with none written, the title with a short summary below it. A pull request takes its first line as the title and the rest as the body.
_Avoid_: Squash message, PR description, Stage commit (a Stage's own commit on the Task's branch)

**Pull request**:
What Publish by Push + PR opens on the Project's code host for a Task's branch. The Office records each one, linked to its Task, refreshes it every minute while it is open, and drops it from its list once merged or closed.
_Avoid_: PR (in the UI), Merge request

**Merge method**:
How a pull request's commits reach its base when merged from Work › Pull requests: a merge commit ("Create a merge commit"), "Squash and merge" or "Rebase and merge", only those the repository allows.
_Avoid_: Merge strategy, merge type

**Checks** (of a pull request):
The host's automated results on a pull request's head commit: Passing, Failing, Running, No checks or Can't read.
_Avoid_: CI, Build status, Pipeline (a Pipeline is The Office's own)

**CI run**:
One run of a workflow on a Project's code host, such as a GitHub Actions run, listed on Work › CI runs with its status: Queued, Waiting, Running, Succeeded, Failed, Cancelled, Skipped or Unknown. A failed or cancelled one can be re-run, all its jobs or only the failed ones. The host keeps it; The Office lists it, and stores a record of a CI failure alone.
_Avoid_: Build, Workflow run (in the UI), Stage run (a Stage run is a Stage of The Office's own Pipeline running on a Task)

**CI failure**:
A failed CI run on a Project's base branch or a tag, while the Project's "Failed CI runs create Tasks" is on. It opens a Bug Task, joins the one its Workflow and branch have, or gets none, and The Office keeps which. See [2.1.1](docs/spec/2.1.1-projects.md#ci-failure-tasks).
_Avoid_: Broken build, red build, incident

**Not the code's**:
What the Planner reports of a CI failure no change to the repository would fix, such as a broken runner, the network or an expired secret: its Task is Dropped with the reason, and the user is told what to do. See [2.1.1](docs/spec/2.1.1-projects.md#ci-failure-tasks).
_Avoid_: Flaky, infrastructure failure, false alarm

**Workflow**:
A file of a Project's repository that its code host runs as CI runs, such as a GitHub Actions workflow under `.github/workflows/`. One that declares a start by hand (GitHub's `workflow_dispatch`) can be started from Work › CI runs, or by an Agent with the `start_workflow` Office action, on a branch or tag, with the inputs its file declares there.
_Avoid_: Pipeline (a Pipeline is The Office's own Stages a Task runs through), "GitHub Action" and "Action" (an Action is a Project's on-demand run in The Office, which may start a Workflow), Job

**Save** (a Plan or a Definition of Done):
The user keeping their edit of the part. It never confirms: a change leaves the part Not confirmed, and moves a Ready Task back to Planning, or to Backlog when it was never in Planning; the same words change nothing.
_Avoid_: Save and confirm

**Confirm** (a Plan or a Definition of Done):
The user taking the part as it reads, the user's only way to confirm it (Auto mode confirms on their behalf); a part not confirmed yet shows **Not confirmed**, whoever wrote it.
_Avoid_: Proposed (for a part's badge), approve

**Auto mode** (planning a Task):
The choice, made with a switch beside Make a plan, that once the Planner marks the Task planned (`mark_planned`) with no Decision on it open, The Office confirms the Plan, the Definition of Done and the proposed Pipeline on the user's behalf and marks the Task Ready; the last choice is the remembered default, an Office setting, off until first made.
_Avoid_: Autopilot, auto-accept, autonomous planning

**Plan the Initiative**:
The action on an active Initiative's page that opens one planning Thread with the Planner on the Initiative, who plans its Backlog Tasks in dependency order, moving each to Planning as its turn comes (`start_planning`) and writing its parts by its Task id, in auto mode or not; that Thread counts as the planning Thread of each Task planned in it.
_Avoid_: Bulk planning, plan all, batch planning

**Tag**:
A free-form word on a Task, set by the user or the Planner, to find Tasks by.
_Avoid_: Label, category; "tag" for a Mention

**Days**:
The Work section that shows what The Office did on one office day: the Initiatives and Tasks done, pull requests merged, Tasks failed or Dropped, Ideas captured, Tasks started and tokens used.
_Avoid_: Daily summary, end-of-day report, journal

**Office day**:
A calendar day on the service's clock, from local midnight to the next, which Tokens today, Stats and Days all count by.
_Avoid_: Today (alone), 24 hours

**Archive** (a Task or Initiative):
Taking a Done or Dropped Task or Initiative off its board (the Work board, or the Initiatives section), by the user or automatically once it has been finished for the Archive period, or at once after a Routine's quiet end.
_Avoid_: Hide, delete, clean up

**Archive period**:
How many days a Done or Dropped Task or Initiative stays on its board, from when it finished or was last restored, before a daily run archives it; set Office-wide in Settings › Office limits, 30 until changed.
_Avoid_: Retention, expiry, archive delay

**Archived**:
A mark on a Done or Dropped Task or Initiative that is archived; not a state, so it stays Done or Dropped.
_Avoid_: Archived as a Task or Initiative state, closed

**Restore** (an archived Task or Initiative):
Returning an archived Task or Initiative to its board in the state it had; a dropped Idea has a Restore of its own.
_Avoid_: Unarchive (Reopen is another action, on a Dropped Task)

**Restart from** (a Task):
The user's action on a paused or stopped Task that has the walk run a chosen Stage next, any Stage of the Pipeline, with optional feedback; the held run ends, Stages jumped over are Skipped, and it is no route. See [2.4.5](docs/spec/2.4.5-stopping-and-restarts.md#restart-from).
_Avoid_: Rewind, Retry, Send back (a Gate's)

**Start over** (a Task):
The user's action on a paused or stopped Task that takes it back to Ready, or to Backlog to be planned again, optionally resetting its branch to the base; earlier Stage runs stay as history only. See [2.4.5](docs/spec/2.4.5-stopping-and-restarts.md#start-over).
_Avoid_: Reset the Task, Restart (that is Restart from)

**Back to Backlog** (a Planning or Ready Task):
The action that returns a Task in Planning, or a Ready one that hasn't started, to Backlog, keeping its Plan, Definition of Done, Pipeline, Tags, worktree and planning Thread, with both parts Not confirmed. See [2.1.5](docs/spec/2.1.5-planning-and-start.md#back-to-backlog).
_Avoid_: Start over (that is for a started Task), Unplan

**Reopen** (a Dropped Task):
Returning a Dropped Task to Backlog or Ready, started over when it had started; not Restore, which only returns an archived Task to its board. See [2.1.3](docs/spec/2.1.3-tasks.md#reopen).
_Avoid_: Undrop, Restore

**Move** (a Task):
Putting a Task in another Project; not a change of state, though it can return the Task to Backlog.
_Avoid_: Transfer, migrate, reassign

**Saved view**:
A named set of the Work board's filters (search, priority, Initiative, Blocked), shown under "Views"; it never holds the Project filter.
_Avoid_: Filter preset, query, perspective

**Project filter**:
The top bar's choice of which Projects every surface shows; it also narrows the rail's Work section counts; Office-wide numbers, the rail badge, the fire alarm and Notifications ignore it.
_Avoid_: Scope, workspace switcher, Project picker (for the choice itself)

**Queue**:
The one Office-wide line of Tasks that Start couldn't run yet because a blocker wasn't Done or Dropped yet, a desk, their Project limit or their person's Task limit wasn't free or a Window cap, a Daily cap or its Routine's usage cap would be passed (a Window cap only when no Stand-in Engine has room either, which its reason then says; a Task with an Engine override gets no stand-in, so it waits for the reset), each with its reason; they start by themselves, in the queue's order, and hold no desk until they do. They stay Ready, and the board shows them in a Queued column of their own.
_Avoid_: Backlog (a Task state), waiting list, pending

**Short reason**:
A queued Task's reason in a few words, such as "Office-wide limit reached (3)", "5-hour window cap (80%) · resets 14:30", "No stand-in with room" or "Work is set for this Task · resets 14:30", which its board card shows, with the full reason on hover.
_Avoid_: label, summary, short form

**Overlap**:
Two Tasks in one Project whose Plans expect to change some of the same files; Start warns of it before a Task joins one in progress.
_Avoid_: Conflict (git's, found at Publish), collision, clash

**Start Ready Tasks**:
The action on an active Initiative's page that runs Start on each of its Ready Tasks, a blocker inside the Initiative first and the board's order otherwise, every rule of Start applying; a Task that overlaps one already started is queued behind it without asking, one refused doesn't stop the rest, and the page then says what started, what was queued and what was refused.
_Avoid_: Start all, bulk start, launch the Initiative

**Park**:
The action that holds a Task In progress, Waiting on you or Paused once the Agent's current turn ends, like Pause, but frees its slot: it counts against no limit, and it can wait for named Tasks to be Done. Edits, branch, worktree and session are kept. See [2.4.5](docs/spec/2.4.5-stopping-and-restarts.md#park-and-unpark).
_Avoid_: Shelve, freeze, suspend

**Parked**:
The side state of a Task after Park. It resumes by Unpark, or by itself once the Tasks it waits for are Done or, for one parked by its Routine's usage cap, once the use is under that cap again.
_Avoid_: Shelved, on hold

**Unpark**:
The action on a Parked Task that queues its resume, which goes on at once when nothing holds it; it goes on from the held Stage, as Resume does. See [2.4.5](docs/spec/2.4.5-stopping-and-restarts.md#park-and-unpark).
_Avoid_: Unshelve

**Pause the Initiative**:
The action on an active Initiative's page that pauses each of its Tasks In progress or Waiting on you, as the user's own Pause does, and holds every Start of its Tasks, which queue with the reason "The Initiative is paused.", until **Resume the Initiative**; the Initiative shows Paused, a mark beside its state. While it is paused, Resume on one of its Tasks is refused, and Stop and Drop still work.
_Avoid_: Freeze, suspend, hold the Initiative

**Resume the Initiative**:
The action on a paused Initiative's page that resumes exactly the Tasks its Pause paused, leaving a Task the user paused themselves Paused, and lets its queued Tasks start as the queue allows; while the fire alarm is on, those Tasks resume at the all clear.
_Avoid_: Unpause, unfreeze, restart the Initiative

**Budget** (a Stage's):
An Agent Stage's limit on its own tokens (input, output and cache writes) over all its runs since the Task's latest Start over, with the Consultations it asked for; reaching it asks the user to raise it. See [2.3.1](docs/spec/2.3.1-stages.md#a-stages-budget). Not an Experiment's budget of tries and tokens ([2.21](docs/spec/2.21-experiments.md#the-budget)).
_Avoid_: Token limit, cap, quota

**Usage estimate**:
What a Ready Task's whole Pipeline is expected to use on each engine it uses, in the measures ticked in Settings › Office limits (tokens, the 5-hour window, the 7-day window, cost); from done Tasks of the same Project and Pipeline, else the Planner's estimate in the Plan.
_Avoid_: Budget (a Stage's token limit), forecast, quota estimate

**Usage window**:
One of an engine's limits on use over time, each with a reset time: on a Claude Code engine signed in with an account the 5-hour window, the 7-day window or a model's weekly window; on a Codex engine on a ChatGPT plan the 5-hour and the 7-day window its plan gives (a window of any other length, such as the Free plan's one 30-day window, is left unread). A Claude Code or Codex engine on an API key, a Copilot CLI engine and a Gemini CLI engine have none (Copilot's monthly premium requests aren't read as one). It is **used up** when the engine refuses turns until its reset; a Task whose turn is refused then is paused by the usage window ([2.1](docs/spec/2.1.5-planning-and-start.md#a-pause-by-the-usage-window)). Not a Window cap, which is the user's own limit on what a Start may spend of a window.
_Avoid_: Quota, rate limit, plan limit

**Window cap**:
The cap of an engine with Usage windows (a Claude Code engine signed in with an account, a Codex engine on a ChatGPT plan), one for each of its windows, on how much of a Usage window (the 5-hour or the 7-day window) a Start may bring the window to, with its Usage estimate, before it waits in the Queue for the reset. A Start that would pass it first runs the Task on a Stand-in Engine with room, and waits only when none has.
_Avoid_: Quota gate, budget, limit (the Office-wide limit, Project limits and Task limits count started Tasks), threshold

**Window start**:
An engine with usage windows (a Claude Code engine signed in with an account, a Codex engine signed in with ChatGPT) starting its 5-hour window by itself with one small turn on its cheapest model, at set times or right after each reset, unless a fresh reading shows the window running or the weekly window (nearly) used up ([5.4.6](docs/spec/5.4.6-stand-in-engines-and-usage-windows.md#starting-the-5-hour-window)). Off unless set.
_Avoid_: Session window, session start, warm-up, keep-alive

**Daily cap**:
An engine's cap on the tokens, or the dollars, used on it in one day; a Start that would pass it, with its Usage estimate, waits in the Queue until midnight. Off unless set.
_Avoid_: Budget, quota, daily limit

**Model price**:
What a model costs per million tokens of each kind (input, output, cache writes, cache reads), set in Settings › Engines: one per Claude model, shared by every Claude Code engine, one per Codex model, shared by every Codex engine, and one per engine and model on the Copilot CLI, Gemini CLI and OpenAI-compatible API engines; every cost in The Office is priced by it.
_Avoid_: Rate, pricing, price table

**Reading source**:
Where a reading of the usage windows came from: the account's usage endpoint, or the rate-limit headers of the engine's last model reply. The two round differently, so the window % per token a Usage estimate uses is learnt only from successive readings of one source; a reading whose source is unknown is paired with none.
_Avoid_: Full answer, short answer, kind

**Workstation command**:
One shell command an Agent runs on the workstation through The Office to repair a Project's environment, such as installing a missing toolchain, with the Office tool `run_workstation_command`. The Workstation commands row of Authority rules it; each run is recorded with its output on the Project page's Environment tab. It never needs root: sudo and system package managers are refused.
_Avoid_: Install command (the Project's install is a Project command), shell command, host command

**Workstation figure**:
The status strip's CPU and memory figures for the computer The Office runs on: the CPU use now and its logical cores, opening a panel with the CPU, the memory, The Office's own memory and the uptime; refreshed every 2 s while the tab is visible.
_Avoid_: System monitor, host stats, machine load

**Files to change**:
The files and folders a Plan expects to change, written by the Planner with the Plan and confirmed with it; a folder covers the files under it. Start weighs an Overlap on them.
_Avoid_: Touch set, affected files, scope

**Resolve**:
An ordinary Agent Stage of a Pipeline's conflict chain, made from the built-in Resolve Stage template and linked to it: a Publish Stage's Conflict route leads to it, it merges the base first and its Agent (the holder of Implements by default) edits the conflicted files, then a Script Stage runs the Project's Test before the walk goes back to Publish.
_Avoid_: Rebase, merge fix, conflict Stage

**Attachment**:
Anything attached to an Idea, an Initiative, a Task or a message in a Thread by the user or an Agent, such as a document, a screenshot, a file or a link; it can be a Task's result. An image pasted into a message is kept as an Attachment of the Task or Initiative its Thread is on, else of the Thread.
_Avoid_: Artifact, asset, output

**Files space**:
A storage the user adds to The Office (the local disk, an S3-compatible provider or an SMB share) with a root folder chosen in it, below which The Office reads and writes the user's files and folders. Every Files space is office-wide, and every Project's work reaches it; a file lives in one Files space, at one path. See [2.17](docs/spec/2.17-files-space.md#files-space).
_Avoid_: workspace, space (alone), drive, office-wide space

**Bin**:
Where a Files space keeps the files and folders deleted in The Office, each restorable to where it was until the bin period deletes it for good. Each Files space has its own. See [2.17](docs/spec/2.17-files-space.md#the-bin).
_Avoid_: trash, recycle bin, deleted items

**Files space picker**:
The window for picking files and folders of the Files spaces to attach, or one folder to save, move or copy to or to set as a Project space. Never the Repository file browser, which picks a file committed on a Project's base branch. See [Files space picker](docs/spec/screens/files-space-picker.md).
_Avoid_: File picker, file chooser, Files browser

**Project space**:
A Project's setting naming one folder of a Files space, at any depth under its root, where The Office and Agents look for and write the Project's own files first. A location, not a storage of its own.
_Avoid_: Project storage, Project folder

**Files space link**:
An Attachment that refers to a file or folder of a Files space by its id, never its name or path, so it shows the file as it is now and follows it through moves. Attach copies attaches a file's bytes as an ordinary file Attachment instead. See [2.1.2](docs/spec/2.1.2-ideas-and-attachments.md#files-space-link).
_Avoid_: shortcut, alias, reference (alone), Files space attachment

**The work's places**:
Where a Task's or an Initiative's work writes the Files spaces without asking: the Project spaces of its Projects, and the files and folders a user linked to it. Files space › Write files has one value there and one elsewhere; a chat has none. See [2.17](docs/spec/2.17-files-space.md#the-works-places).
_Avoid_: own folders, allowed folders, work folder

**Text file**:
A file Attachment whose bytes are text, a document among them; Agents read it by its lines and it opens in the document window. Its kind stays what it is: a CSS file is a file that is a text file.
_Avoid_: Plain-text file, source file, text document

**Decision**:
A form an Agent puts to the user, or to a Consultant, and waits on before continuing: one or more questions in order, its context, a general comment, and two ways to send it, Submit or Ask me again; the asking session gets it all back together as its next message. Waiting on the user it shows under Needs you, except in a chat, where it shows inline. Asked in an Initiative's planning Thread, it names one of the Initiative's Tasks or none; asked in its shaping Thread, none. A person the user asks to may answer one waiting on the user for them; it then reads "answered by <person> at your request" (`atUsersRequest` in code). Dropping its Task closes one still open: it leaves Needs you unanswered, and its card says the Task was dropped. Approval of a call past a Hard switch is never one of its questions: it stays a card of its own. The one exception is The Office's own Decision on Stages waiting for a Stand-in Engine: Office-wide, in no Thread, answered Stage by Stage and closed on its own when none is left.
_Avoid_: Approval (its own card), prompt, questionnaire, survey, question (one part of it)

**Topic** (of a Decision):
What a Decision an Agent opens in a Stage or a planning Thread is about (review and quality, design and architecture, the machine, or anything else), which decides, in Auto mode, whose duty it goes to in the user's place. See [2.1.5](docs/spec/2.1.5-planning-and-start.md#decisions-in-auto-mode).
_Avoid_: Category (that is the critical one), tag

**Critical** (category):
One of the plain choices a person answering a Decision in Auto mode may pass it on to the user by; The Office doesn't judge whether it is truly critical, and the card shows the category and the reason for the user to judge. See [2.1.5](docs/spec/2.1.5-planning-and-start.md#what-always-reaches-the-user).
_Avoid_: Severity, priority, urgent

**Bug Task Decision**:
A Decision an Agent opens with `propose_bug_task` on its own Task, for a big issue outside its scope. "Create the Bug Task" makes a Bug Task in Backlog from the form as edited; "Fix now" makes none, and the Agent fixes the issue within its own Task. It isn't a Proposal: it waits on the user as a Decision does.
_Avoid_: Bug report, Bug Task proposal

**Question**:
One part of a Decision's form: a choice, a choice of several or an open question, with an optional comment. A Decision recorded before the form reads as a form of one question.
_Avoid_: Item, field, prompt

**Choice**:
A question answered by picking one of its options, the Agent's recommended option preselected with the reason it gives; picking none, its comment alone is the answer, in words.
_Avoid_: Multiple choice, select, poll

**Choice of several**:
A question answered by picking every option that applies, one or more, as checkboxes, the Agent's recommended options checked at first with the reason it gives; picking none, its words are the answer, as for a choice (`choice-of-several` in code).
_Avoid_: Multiple choice, multi-select, checklist

**Open question**:
A question answered in words, with no options; a Request is a Decision of one open question.
_Avoid_: Free-text question, text question

**Comment**:
The optional words the user adds to one question of a Decision, beside its answer, sent with it on Submit.
_Avoid_: Note (that is a Memory note or a Handover note), remark

**General comment**:
The optional words the user adds to a Decision as a whole: sent with the answers on Submit, and alone on Ask me again, saying what to explain or change.
_Avoid_: Summary, overall note, feedback (that is a Gate's)

**Submit**:
Sending a Decision with every question's answer and comment and the general comment; it needs every question answered, and the Decision is then answered.
_Avoid_: Answer (as the button), send, confirm

**Ask me again**:
Sending a Decision with only the general comment and no answers, so the Agent explains and asks again in a new form; the Decision closes as asked again. The Office's own Decisions and approvals have none.
_Avoid_: Reject, decline, skip, cancel

**Asked again**:
The state of a Decision closed by Ask me again: no longer waiting, never reopened, its general comment kept; the Agent's new form follows it in the Thread.
_Avoid_: Rejected, declined, cancelled, reopened

**Dismiss**:
Closing a Decision unanswered, with an optional general comment, only for an open Decision from a person the user talks to; the asker learns of it with the user's next message in the Thread. Approvals, The Office's own Decisions, Stage Threads' and Consultants' Decisions have none.
_Avoid_: Reject, delete, skip, cancel

**Dismissed**:
The state of a Decision closed by Dismiss: no longer waiting, never reopened, its questions not answered, its general comment kept.
_Avoid_: Rejected, deleted, skipped, cancelled

**Thread**:
One continuous exchange within a conversation on a Task, an Initiative or a person's chat; a fresh Thread starts without the previous one's context. On a Task, each person has one Thread of their own, in their tab, and each Stage run has its Stage Thread, shown in the Stage history.
_Avoid_: Session, chat (for the record), channel

**Drawn part**:
A chart, stat cards, a comparison or a list of Tasks drawn inside a person's message, from a `drawn` block in its text. Display only. People are told of them in chats while Settings' "Answer with drawn parts in chats" is On.
_Avoid_: widget, generative UI, artifact, OpenUI

**Sample chat**:
The chat of recorded answers with the Caretaker that a test instance of The Office starts with, to show drawn parts without a model.
_Avoid_: demo chat, seed data

**Chat drawer**:
The side panel on the right edge where the user talks with a person in their chat, opened from any page; it lists direct chats only. Not the conversation's drawer, which is a Task's or an Initiative's own conversation folded on a narrow page.
_Avoid_: Chat modal, chat window, chat panel

**Tab bar**:
The phone's bottom bar, in the rail's place at 600px and under: Now, Work, Chat, Needs you and More.
_Avoid_: Bottom nav, bottom bar, tab strip

**More sheet**:
The Sheet the Tab bar's More tab opens: the surfaces the bar doesn't hold, Settings, Theme, Account and Sign out.
_Avoid_: More menu (that is a Task's menu), hamburger menu, drawer

**A surface's sections**:
The places listed under a surface in the rail, each a link to its route: Work's seven (Tasks, Ideas, Initiatives, Pull requests, CI runs, Days and Archived, with their counts), People's two (People and Authority) and Stats' two (Tokens and cost and System health).
_Avoid_: tabs, views

**Section sheet**:
The Sheet a section's title opens on a phone, and the Tab bar's Work tab on a Work section: the surface's sections, a check on the one shown.
_Avoid_: Work sheet, Work menu

**Figures sheet**:
The Sheet a phone's status strip opens, titled "Status strip": every figure of the wide strip, one 48px row each, and the Office Notifications.
_Avoid_: Status sheet, stats sheet, strip menu

**Sheet**:
The phone's window: it rises from the bottom over a dimmed backdrop and closes on Esc, its X or a press outside. Not the chat drawer, a side panel, nor a window (the `Dialog`).
_Avoid_: Bottom sheet, modal, popup

**Turn**:
One author's neighbouring messages in a Thread, shown together under one name.
_Avoid_: Bubble

**Consultation**:
A Thread in which a Consultant answers what another person asks them: a Decision, answered as the same form the user would answer, approval of a call past a Hard switch, or a Request. It is on the asker's Task, or in the Consultant's own chat for a call made outside a Task; the Consultant works in it with their own tools and permissions and changes no file, but for one exception: on a Task, a Consultant whose Role has the Run environment capability writes `.devcontainer/` with `write_run_environment_definition`, committed on the Task's branch ([§6](docs/spec/6-permissions-and-safety.md#the-one-exception-the-run-environment-definition)). On a Task the user can read it or take it over, but not join it.
_Avoid_: Delegation, escalation (for this), handoff

**Request**:
A consult asking a person to do something the asker can't, such as "ask Devops to set that up": a Decision put to them as a form of one open question, which they answer in their own words, saying what they did, such as a Proposal they drafted, or why they can't.
_Avoid_: Task (for this), delegation, ticket

**Mention**:
A Task, Initiative, Idea or Decision named in a chat message, in a Task's Description, in an Idea's notes or in an Initiative's outcome, picked with `@` or pasted as the link to its page, or a Server or an Installed app, by its chat button or its link; in a chat message the Agent there is given its record with the message, and in a Description, notes or outcome the link carries its id for an Agent to read it.
_Avoid_: Reference, tag, attachment (an image is attached to a message, but a record is mentioned in it, never attached)

**Open page**:
The Task, Initiative, Idea, person or Project whose page is open beside the chat drawer as the user sends a message there; the person answering is given its record with the message when the message mentions it as `@open page`.
_Avoid_: Current page, page context, focus, selection

**Brief**:
What a new session is given to pick up work: the record of the Task or Initiative, which user asked, the person's memory when they keep one, the records mentioned in the message it starts on and its Open page's, and the previous Stage's Handover note.
_Avoid_: Prompt, context dump, summary

**Details**:
The switch on a conversation that shows or hides tool activity and the context lines with their Brief.
_Avoid_: Verbose, debug, show tools

**Handover note**:
A few lines written for whoever continues: by an Agent at the end of a Stage (where it is, what is left, what to watch), or by the Office Manager when it points the user to someone else.
_Avoid_: Summary, transcript, report

**Memory**:
What a person with the Shared memory capability keeps across Tasks and conversations: a list of Memory notes, only ever added to, read into the Brief of each new session. Shown on the Memory tab of the person's page. Not the Knowledge base, which is The Office's own.
_Avoid_: History, context

**Knowledge base**:
The Office's spec (`docs/spec/`, its index `docs/spec/README.md`) and this glossary, shipped with every install, which every session reads, read-only, about The Office itself; each Brief names its index.
_Avoid_: Docs, wiki, manual

**Memory note**:
One short entry in a Memory, with its date and where it came from (an Agent's Thread, or the user). Written by an Agent with the `remember` tool or by the user; deleted one at a time or all together, never edited.
_Avoid_: Fact, memo, entry (note alone means nothing: an Idea is not a note)

**Fire alarm**:
The one Office-wide switch that pauses all automated work until the user gives the all clear; talking to Agents stays possible while it is on.
_Avoid_: Emergency stop, kill switch, global pause

**Sound the alarm**:
The user's act that turns the Fire alarm on, in one of its three ways; nothing new starts under any of them.
_Avoid_: Trigger, panic, stop all

**Way** (of the Fire alarm):
How the alarm was sounded, kept with it: **Safe pause ASAP** (every Stage, waiting Task and Consultation stops at its next safe point), **Safe pause after the current Stages** (running Stage runs end, then their Tasks pause), **Safe pause after the current Tasks** (started Tasks walk on to their end). It can only be made stricter until the all clear.
_Avoid_: Mode, level, kind

**All clear**:
The user's act that turns the Fire alarm off, after seeing on Now what will resume, how and at what cost, with Resume, Hold or Drop per Task.
_Avoid_: Lift, reset, unpause

**Office update**:
Moving The Office itself to something newer, as its install allows: a checkout to the newest commit of its upstream, a release install or a container install to the newest Office release. Found by its daily check, scheduled by the user's Update in Settings › Updates, held until nothing is busy, then installed by the launcher (a checkout or a release install) or the Office updater (a container install), which goes back to the previous version when it fails. Not a Skill's Update.
_Avoid_: Upgrade, self-update, release, deploy

**Office restart**:
The Office stopping and starting again as it is, installing nothing, for a setting that applies only at its next start. Scheduled by the user's Restart The Office in Settings › Updates (or on the Telemetry card), it holds work as an Office update does until nothing is busy; then the service exits and its launcher, or a container's Docker restart policy, starts it again. Offered only where one of them would.
_Avoid_: Reboot, reload, relaunch

**Office release**:
A version of The Office cut from `main` by the Release workflow: the tag `v<version>`, its GitHub Release, a tarball for each Linux CPU and the container image, with the version Settings › Updates shows. Not an Office update, which moves an install to a newer version.
_Avoid_: Build, distribution, package, update

**Compose install**:
The Office installed with Docker Compose: a folder holding an Office release's `docker-compose.yml` and its `.env`, which run the release's container image as the service `office` beside a Postgres of its own, with the host's Docker socket and the Office data folder at the same path. Not the dev stack, the repository's own `docker-compose.yml`.
_Avoid_: Docker install, container install

**Direct install**:
The Office installed by `install.sh` on Debian/Ubuntu as a systemd service from a release tarball: the release under `/opt/the-office/releases/`, `/etc/the-office/office.env`, the user `the-office` and the machine's own PostgreSQL. Settings › Updates calls it "Installed from a release tarball". Not a checkout, which runs from git.
_Avoid_: Native install, bare-metal install

**Launcher**:
What `npm start` and a release install's unit run: it starts The Office's service, and when the service stops for an Office update, installs the update (a checkout's newest commit, or a release's tarball into `releases/` and the switch of `current`) and starts it again, going back to the previous version when the update fails; when it stops for an Office restart, starts it again as it is.
_Avoid_: Supervisor, wrapper, runner

**Office updater**:
The short-lived container a container install's Office update runs in: started by The Office from its own image, it pulls the new image, sets the version in the compose folder's `.env`, recreates The Office's container through Docker Compose and waits for it to be healthy, or puts the previous version back.
_Avoid_: Watchtower, update container, sidecar

**Notification**:
A signal outside the page the user is on that something waits for them or has happened; it opens that thing and is cleared for everyone by handling it, never by reading the Notification itself; each user's own settings decide where it reaches them.
_Avoid_: Alert, inbox item, notice

**Waiting for you**:
Now's list, beside Needs you, of what waits on the user without blocking anyone: open Proposals, pull requests with failing checks or conflicts, Skill updates, an Office update found, and Initiatives whose shaper waits on the user's reply; it has its own count, never in the tab title, and raises no Notification.
_Avoid_: To do, backlog, reminders, FYI

**Quiet hours**:
A daily window of each user's own, off until they set it, in which no Notification goes to their desktop except "the service or an Agent engine down"; one summary comes when it ends.
_Avoid_: Do not disturb, silent mode, mute

**Pipeline**:
A named flow of Stages joined by routes, each with an optional condition and its limit, that a Task's work follows from its first Stage to End, one path at a time; a Publishing Task follows its Project's Initiative's Pipeline. Its Stages keep an order, the Pipeline's order, the order of its Stages' list; each also has a position on the canvas, which is layout alone; a route may lead to any Stage, so routes back go round again, each loop held by a route limit. It is an office-wide Pipeline or a Project Pipeline. "Flow" says what shape it has, as in the flow editor, and never names it.
_Avoid_: Workflow, graph, process (a Process is a session's background command)

**Position** (a Stage's):
Where a Stage's card stands on the flow editor's canvas, its top-left corner in canvas units; layout alone, never part of how the Pipeline runs. End may have one too.
_Avoid_: Place, coordinates, cell

**Auto-align**:
The flow editor's button that lays out the whole Pipeline as a layered diagram from left to right in the Pipeline's order, undone by one Undo.
_Avoid_: Tidy up, auto-layout, arrange

**Route**:
A link in a Pipeline from one Stage to any Stage, itself or an earlier one included, or to End, that the walk follows as the Stage ends when its condition holds, while its route limit lasts; the first route out of a Stage that holds is followed, and one with no condition (Otherwise) always holds.
_Avoid_: Edge, arrow, transition, branch (a branch is git's)

**Route back**:
A route to its own Stage or one before it in the Pipeline's order, how the work goes round again: test-fix and review-fix rounds, repair after a failed Stage, Resolve after a conflict. It starts with a route limit of 3 and is drawn as any route, its limit marked on its line.
_Avoid_: Loop, On failure, retry, loop-back

**Route drawing**:
How the flow editor draws its routes, this browser's choice from the head's switch: **Right angles** (the default; level and upright stretches around Stages, lines side by side kept apart) or **Curves** (one smooth curve per route). It changes only the picture, never the Pipeline.
_Avoid_: Edge style, line style, routing mode, connector

**Round** (of a Stage):
One arrival of a Task's walk at a Stage, counted on the Pipeline rail; a run resumed after a Decision or a Pause is the same round.
_Avoid_: Loop, iteration, attempt

**Route limit**:
How many times the walk may follow one route in a walk, "at most N times" from 1 to 9, or No limit; a route back starts at 3, a route on at No limit, and every loop of routes needs one route with a limit. When the walk would follow a route past it, the holder of Asked first when a Stage runs out of tries, then the user, chooses: follow it once more, go on by another route, or drop the Task.
_Avoid_: Rounds, retries, loop, max attempts

**Choice** (an Agent Stage's route):
A route out of an Agent Stage that its Agent chooses, worded as a condition in plain words ("the review found something to fix"); the Agent chooses one with the `choose_route` Office tool and a reason before it ends done; the walk weighs the Stage's routes in order, so the chosen route is followed unless a When these hold row above it holds first. Not a Decision's Choice.
_Avoid_: Agent route, decision route, branch

**Condition**:
What a route needs to be followed: built-in tests of the previous Stage or a named one (ended Done, ended Failed, was Skipped, changed files, changed no files, ran N or more times, and for a Publish Stage the Publish result it ended with) or of the Definition of Done (all Reported met, some not Reported met), and Project-command tests that hold when the command exits 0, combined in All of and Any of groups; or, for an Agent Stage's choice, plain words its Agent chooses by.
_Avoid_: Rule, guard, filter, expression

**Join**:
A Stage into which routes from more than one Stage lead, where paths of a Pipeline meet again; it runs each time the walk arrives, never waiting for another path.
_Avoid_: Merge (git's), sync point

**End**:
Where a Pipeline's walk finishes; a route to it ends the walk, and the Task completes.
_Avoid_: Finish node, exit, sink

**Final Stage**:
A Stage with a route to End. Every other Stage needs a route to another Stage, so a Stage is never final by a missing route.
_Avoid_: Last Stage (which is the last in the Pipeline's order), terminal Stage

**Walk**:
A Task's way through its Pipeline: the Stages it ran and the routes it followed, from its first Stage to End, one Stage at a time, going back only by a route back, a Gate's Send back, a failed Script Stage's send-back to the last Agent Stage or one more round of the Definition of Done check.
_Avoid_: Run (a run is one Stage's), execution, journey

**Not taken**:
Said of a Stage the walk went past on another path: it holds no run, and the Pipeline rail shows it so. A Stage the user skipped is Skipped instead.
_Avoid_: Skipped, bypassed, inactive

**Pipeline library**:
The office-wide Pipelines and, beside them, the Stage templates, edited in Settings › Pipelines or changed by the Proposals of the holder of Onboards and repairs Projects (Devops by default). Project Pipelines are not in it: each is edited on its Project's page.
_Avoid_: Pipeline catalog, Pipeline templates

**Project Pipeline**:
A full Pipeline that belongs to one Project, with its own Stages, routes and positions, made on its Project's page as a copy of an office-wide Pipeline or of another of the Project's own, and then changed in any way; it keeps the name it was copied from and when ("Copied from Full on 12 Nov"), for its words alone, and no later edit of either reaches the other. Only that Project's Tasks, its default and an Initiative's Pipeline in that Project can choose it.
_Avoid_: Custom Pipeline, derived Pipeline, Project-owned Pipeline, base Pipeline

**Office-wide Pipeline**:
A Pipeline of the library that belongs to no Project, which every Project and Initiative can choose; the built-in Pipelines are office-wide.
_Avoid_: Global Pipeline, shared Pipeline

**Onboarding**:
Making a Project build and test in a fresh worktree on the workstation, done by the holder of Onboards and repairs Projects (Devops by default) in the Project's Onboard Task, an Off-board Task started at once by applying Devops' Project Proposal, or by Onboard or Onboard again on the Project page. One open per Project; the Project's onboarding (Onboarding, Onboarded) reads its latest Onboard Task.
_Avoid_: Setup, initialization, provisioning

**Run environment**:
A Project's containers, defined by its repository's `.devcontainer/` (devcontainer.json and the compose files it names), that its checks run in when the Project's Run environment setting is On; Off, the default, they run on the workstation. A Task's run environment is built from the `.devcontainer/` on the Task's own branch, and a Task whose branch has no valid one fails its Stage while the setting is On. "Set up run environment" turns it On at once when there is one, else makes and starts the Project's "Set up the run environment" Off-board Task, in which Devops writes it with The Office's `write_run_environment_definition`, which checks it first, and its Done turns the setting On.
_Avoid_: dev container, sandbox

**CPU limit**:
The CPUs each service of a run environment may use, set Office-wide in Settings › Office limits: Automatic (the default) follows this computer's cores, the checks' service getting all but 2 and every other service 2; Fixed gives every service one number. A change applies from each run environment's next start. Beside it in the same card, Settings edits Memory per service and Processes per service, which apply the same way.
_Avoid_: CPU cap, CPU quota, cpus

**Run environments at once**:
How many run environments may be running together across The Office, 2 by default, set in Settings › Office limits' At once tab. A Stage past it shows "Waiting for a run environment" until one stops; raising it lets a waiting Stage start at once, lowering it stops none.
_Avoid_: run environment slots, concurrency limit

**Test target**:
A named entry in a Project's settings for what can be launched on a branch to try the work: a key, a name, a kind and that kind's settings, pointing only to the repository's own entry points (a file, a package script, a Gradle task, a `.devcontainer/` service). Stored in the database only, never in a repository; written on the Project page or by a Proposal of `change_project_settings`, which the user applies.
_Avoid_: preview config, deploy target, environment

**Set up test targets**:
Setting up a Project's test targets in a chat, never a Task: the Project page's "Ask <Person> to set up test targets", in its Test targets section, starts a chat Thread "Set up test targets: <Project>" with the holder of Onboards and repairs Projects, on the Project's base checkout (read-only, no worktree), its draft waiting in the chat drawer. Devops reads the repository, changes no file and ends with a `change_project_settings` Proposal in the chat, which the user applies. The page follows that chat until its Proposal is applied or dismissed. The built-in "Set up test targets" Pipeline stays only for the Tasks made on it before.
_Avoid_: test target wizard, auto-detect targets

**Test instance**:
One launch of one Test target on one branch in one Project (an Initiative's, a Task's or any other), on its own checkout, with its own data and only the target's own variables. Building, then Running and Stopped (Hosted), Built (Build to install) or Installing and Installed (Install on a device), or Failed.
_Avoid_: preview, staging, sandbox, deploy, review app

**Hosted**:
The kind of Test target that runs in the Project's run environment and is opened in a browser, at a port of its own behind The Office's sign-in. Built now.
_Avoid_: web preview, server target

**Build to install**:
The kind of Test target that builds files the user installs, such as an APK, downloaded from the Initiative's page or by its QR code, built in the Project's run environment or on the workstation. Needs no Proxy port. Built now.
_Avoid_: artifact, release build, deploy

**Install on a device**:
The kind of Test target that installs what its Build to install target builds on one of the Project's devices, an Android phone, with adb: Building (or reusing the files already Built from that commit), then Installing, then Installed, or Failed. Nobody downloads the APK or scans a QR code. See [2.12](docs/spec/2.12-test-instances.md#install-on-a-device).
_Avoid_: deploy to device, sideload

**Connected device**:
A device connected to one run environment so the commands run there reach it: an Android phone over USB, a Serial board over USB, an Android phone over wireless debugging or an Android emulator. It belongs to a Task, connected by the user on the Task page, or comes from a Project device, held by an Action run, a test instance or a Task it is lent to. One device to one environment at a time, recognised by its device key. Connecting, Connected, Waiting for the run environment, or Disconnected with why: by a user, tab closed, Task ended, device unplugged, Run environment turned Off, or error. Never a signed-in device, which is a browser a user signed in from.
_Avoid_: attached device, hardware, peripheral, device session

**Android emulator**:
An Android phone The Office runs as a program on the workstation for one Task, started by an Agent or by a user on the Task page and reached over adb from that Task's run environment. A kind of Connected device, clean at each start and wiped as it is shut down. Waiting for a turn, Starting, Connected, Waiting for the run environment, or Disconnected with why. See [2.13.1](docs/spec/2.13.1-android-emulator.md).
_Avoid_: virtual device, AVD, simulator, test phone

**Android version**:
Which of the Android system images installed on the workstation a Project's Android emulators run: Newest installed, or one named by its API level and image. See [2.13.1](docs/spec/2.13.1-android-emulator.md#the-android-version).
_Avoid_: system image (in the UI), API target

**Project device**:
A device kept by a Project between uses, added in the Project page's Devices section, so an Action or a test target reaches it with nobody connecting it first: of any of a Connected device's kinds but the Android emulator. At rest it is Paired, Didn't answer, Not paired or Over USB; In use while an environment holds it as a Connected device; it can be lent to a Task. A phone over wireless debugging is paired once with the Project's adb key. See [2.13](docs/spec/2.13-connected-devices.md#a-projects-device).
_Avoid_: saved device, shared device, device pool

**Action**:
A named entry in a Project's settings that the user runs on demand, outside the Task queue, such as "Install on my phone" or "Release": a Project command, a test target or a Workflow, run from a branch, a Task or an Initiative. Stored in the database only; written on the Project page or by a Proposal of `change_project_settings`; started only by a signed-in user, never by an Agent. Not an Office action, which is something the user or an Agent does on a record, nor a GitHub Actions run, which is a CI run. See [2.15](docs/spec/2.15-actions.md#action).
_Avoid_: "Project action", job, script

**Action run**:
One start of one Action, on what was chosen: a Project command run in its own checkout (Running, then Succeeded, Failed or Stopped), a test instance, or a Workflow's CI run. It keeps its log and its place in the Action's history; one run of each Action at a time. See [2.15](docs/spec/2.15-actions.md#action-run).
_Avoid_: job run, execution, Stage run (a Stage run is a Stage of a Task's Pipeline)

**Leaves the workstation**:
The mark on an Action whose run pushes, publishes, deploys or releases: anything that reaches people or systems outside this Office. The user sets and clears it; a Workflow Action has it when added; a Proposal may set it, never clear it. Such an Action runs from the base branch only. See [2.15](docs/spec/2.15-actions.md#leaves-the-workstation).
_Avoid_: external, dangerous, production Action

**Routine**:
A Task template with a schedule, belonging to one Project: each time it is due, The Office makes a Task from it and starts it. The user confirms its Plan, Definition of Done and Pipeline once, and it is switched On and Off. It has a usage cap of its own. Not an Action, which a user runs on demand outside the Task queue. See [2.20](docs/spec/2.20-routines.md#routine).
_Avoid_: Scheduled Task, recurring Task, cron job, automation

**Run** (a Routine's):
One time a Routine was due, or was run by hand with **Run now**: numbered, with the Task it made and its result, such as Nothing found, Findings, Published or Failed; a Skipped run and one that Couldn't start made no Task. "Run" alone means this only where the Routine is named. See [2.20](docs/spec/2.20-routines.md#runs).
_Avoid_: Execution, job run; Stage run, Action run and CI run, which are other things

**Finding**:
Something a Routine's run found that isn't a change to publish, such as a flaky test it can't fix. Its Agent opens it with `open_finding`, and it becomes a Task in Backlog at once, or is noted as found again. See [2.20](docs/spec/2.20-routines.md#findings).
_Avoid_: Issue, report, alert; Bug Task Decision (which waits on the user)

**Finding key**:
The few words an Agent gives a finding to name what it is about, the same from run to run, so the same finding isn't opened twice. See [2.20](docs/spec/2.20-routines.md#findings).
_Avoid_: Fingerprint, hash, finding id

**Quiet end**:
How a Routine's run ends when it reached End and its branch holds no change: its Task is Done and archived at once, with no Notification. One that opened findings ends quietly too. See [2.20](docs/spec/2.20-routines.md#a-quiet-end).
_Avoid_: Silent success, no-op, empty run

**Ready to publish**:
The card a Routine's Task waits at before a Publish Stage when it has a change to publish that the user hasn't let through: a Gate The Office puts there, which always reaches the user, with Publish, Send back with notes… and Drop. Not Ready, a Task's state before it starts. See [2.20](docs/spec/2.20-routines.md#the-wait-before-publishing).
_Avoid_: Approval, publish request, release gate

**Experiment**:
A search for a better version of a Project's code where "better" can be measured: an Agent makes one change at a time, and The Office scores each and keeps it only when the score improves. Its states are Draft, Running, Held, Paused and Ended. Not a Task, a Pipeline or a Routine. See [2.21](docs/spec/2.21-experiments.md#experiment).
_Avoid_: Optimisation run, research loop, benchmark job

**Try**:
One change an Experiment's Agent makes to the code, numbered from 1, which The Office scores and then keeps or undoes. See [2.21](docs/spec/2.21-experiments.md#a-try).
_Avoid_: Attempt, iteration, trial; Run (a Routine's), Stage run and Action run, which are other things

**Score**:
The number The Office reads from the output of an Experiment's score command, by its label; higher or lower is better, as the Experiment says. See [2.21](docs/spec/2.21-experiments.md#reading-a-score).
_Avoid_: Metric, result, fitness

**Score command**:
The Project command an Experiment runs to score a version of the code. The Office runs it, never the Agent. See [2.21](docs/spec/2.21-experiments.md#the-score-command).
_Avoid_: Benchmark command, eval, metric command

**Starting score**:
The score of the base branch's tip as an Experiment starts, which every try has to beat. See [2.21](docs/spec/2.21-experiments.md#the-start).
_Avoid_: Baseline, initial score

**Check** (an Experiment's):
Something a kept try mustn't make worse: a command that must pass, or a second number that must not get worse. Not the Checks of a pull request, nor Check yourself. See [2.21](docs/spec/2.21-experiments.md#checks).
_Avoid_: Guard (an Installed app's), constraint, test

**Final check**:
An Experiment's optional second command, run on the start and on the best tries once the tries have ended, which no Agent sees. It changes no try's place in the ranking. See [2.21](docs/spec/2.21-experiments.md#the-final-check).
_Avoid_: Holdout, validation, Check (which runs on each improving try)

**Locked files**:
The files an Experiment's try never changes, whatever its files that may change say. See [2.21](docs/spec/2.21-experiments.md#what-may-change).
_Avoid_: Protected files, frozen files

**Kept** / **Undone**:
What becomes of an Experiment's try: Kept, its score improved enough and no check got worse, so it is the new best version; else Undone, with why. See [2.21](docs/spec/2.21-experiments.md#a-trys-result).
_Avoid_: Accepted, rejected, reverted, discarded

**Held** (an Experiment's):
The state of a started Experiment that waits, such as after giving way or at its usage cap, and goes on by itself. Not Paused, which the user does. See [2.21](docs/spec/2.21-experiments.md#states).
_Avoid_: Queued, Parked (a Task's), Waiting

**Steady score** / **Varying score**:
Which kind of score the runs at an Experiment's start show: Steady, all equal; Varying, different, so the best is scored again beside each try. See [2.21](docs/spec/2.21-experiments.md#steady-and-varying-scores).
_Avoid_: Deterministic, noisy, flaky

**Waiting for the run environment**:
The state of a Connected device whose Task's run environment isn't running; it comes back when the environment starts. Connecting a device never starts one, except pairing a phone over wireless debugging. Not "Waiting for a run environment", a Stage's wait for a free slot.
_Avoid_: Offline, Paused device

**Devices section**:
The Task page's Devices tab, shown while the Project's Run environment is On and its Connected devices are switched on, where any signed-in user connects a device over USB or pairs a phone over wireless debugging, sees the Task's Connected devices and disconnects them, and starts an Android emulator and watches its screen; its Use a Project device lends one of the Project's devices at rest to the Task. The Project page has a Devices section of its own, where Project devices are added and paired.
_Avoid_: Devices panel, device manager

**Activity**:
Everything The Office is running, in one list: Tasks at a desk, Off-board Tasks (Onboarding runs and Run environment set-ups), Failed and Stopped Tasks with nothing open on them, test instances, CI runs, environment checks, Connected devices, Experiments at work and pull requests ready to merge. An ended item stays listed for each user until that user has seen it. Not the user being active, which Now's Since you left reads.
_Avoid_: running list, jobs, processes, dashboard

**Office device helper**:
The Office's own program, one static Linux executable mounted read-only into a Task's run environment, that the relay of a device over USB ends in: it listens on `127.0.0.1` for adb, or makes a pseudo-terminal for a serial board. Shipped with The Office, never with the Project.
_Avoid_: agent, bridge, daemon, relay server

**Deployed elsewhere**:
The kind of Test target that would deploy to a host the user names. Outlined only, not built; refused for now.
_Avoid_: staging, deploy, remote preview

**Built**:
The state a Build to install Test instance ends in once its files are ready to download; nothing of it runs.
_Avoid_: Done, finished, Stopped (for a build)

**Build cache volume**:
The one named Docker volume per Project that holds the build tools' caches for Build to install builds in the run environment, kept between builds so they stay fast and the Android debug signing key stays the same. **Clear** removes it, the key with it.
_Avoid_: cache folder, artifact cache

**Shared cache**:
A copy of what a Project's tools download, one per Project, which The Office fills from the base branch alone by one of the Project's commands. Each new Task, Experiment and Action run starts with its own copy of it, in the volumes the Project's compose file labels `office.shared-cache: "true"`. Not the Build cache volume, which Build to install builds write.
_Avoid_: seed, dependency cache, Gradle cache

**Fill** (of a Shared cache):
One run of the Project's chosen command on the base branch, from empty volumes, whose downloads replace what the Shared cache holds once it passes. It starts when a listed file or `.devcontainer/` changed on the base branch, or by **Fill now**, and gives way to Stages. **Clear** empties the Shared cache.
_Avoid_: seeding, warm-up, refresh

**Test instances at once**:
How many Test instances may be Building, Installing or Running together across The Office, 2 by default, 1 to 6, set in Settings › Office limits' At once tab; counted apart from Run environments at once. A launch over it is refused.
_Avoid_: preview slots, sandbox limit

**Idle time**:
How long a Running Hosted Test instance may go with no request before The Office stops it, 30 minutes by default, set in Settings › Office limits' Services tab.
_Avoid_: timeout, TTL, sleep

**Proxy ports**:
The range of ports on `OFFICE_HOST` the test instance proxy gives out, one per Hosted Test instance while it is Building or Running, 4400 to 4419 by default, set in Settings › Office limits' Services tab. Opened in a firewall only to reach Test instances from the local network.
_Avoid_: preview ports, instance ports

**Hand-off link**:
The single-use link, good for about a minute, that **Open** on the Initiative's page gives the browser for one Hosted Test instance's port; the proxy exchanges it for that instance's own cookie.
_Avoid_: magic link, share link, preview link

**Test instance banner**:
The amber "Test instance" banner every page of a test instance of The Office (`OFFICE_TEST_INSTANCE=true`) shows above the rail and the top bar, Sign in included, so it is never taken for the real Office.
_Avoid_: staging banner, sandbox warning

**Server**:
A machine The Office can reach over ssh, in one Office-wide list, Servers in the rail, with its address, its port and the host key the user confirmed. It has no account and no key of its own: The Office signs in to it only as an Installed app. Never an MCP server. See [2.18](docs/spec/2.18-installed-apps.md#server).
_Avoid_: host, node, remote machine, Server for an MCP server

**Installed app**:
One Project's app on one Server, marked Production (the default) or Test, with its own commands, Notes, permissions, account, key and record. A Server may hold several, of one Project or of several. Not a Test instance, which The Office launches and stops itself. See [2.18](docs/spec/2.18-installed-apps.md#installed-app).
_Avoid_: deployment, instance (alone), environment, installation

**Production**:
The mark of an Installed app that people rely on, the default: its Update backs up first, and skipping that backup needs the user when an Agent asks. Its other mark is **Test**. See [2.18](docs/spec/2.18-installed-apps.md#update).
_Avoid_: live, prod, staging (for Test)

**Operation**:
One of the five things done on an Installed app: Status, Logs, Restart, Back up and Update, each by its own command, and off while it has none. Not an Action, which the user names in a Project's settings, nor an Office action. See [2.18](docs/spec/2.18-installed-apps.md#operations-and-commands).
_Avoid_: Action, job, task

**Notes**:
An Installed app's one free-text field (paths, useful commands, quirks), which an Agent reads before it looks for anything on the app. The user writes them or applies a person's Proposal of them; they never allow anything and hold no secrets. See [2.18](docs/spec/2.18-installed-apps.md#notes).
_Avoid_: instructions, documentation, memory (a person's own)

**Texts to hide**:
Values the user adds to an Installed app, each with a name, that show as `[hidden]` in everything its Server prints, as The Office can't know them. Kept as Secret variables are, and never shown again. See [2.18](docs/spec/2.18-installed-apps.md#masking).
_Avoid_: secrets, masks, filters

**Level**:
A named set of an Installed app's permission settings (Off, Asked first or Allowed, per operation and for any command) that the user picks in one go: Nothing (the default), Look only, Look and approved operations, or Full access. Only the settings are stored and checked; settings that fit no level show as Custom. See [2.18](docs/spec/2.18-installed-apps.md#levels).
_Avoid_: role, access tier, permission group

**Full access**:
The level that lets Agents run **any command** on an Installed app's Server, as root, and so reaches every other app on it. It works only while the user has it on in The Office and on the Server both. See [2.18](docs/spec/2.18-installed-apps.md#full-access).
_Avoid_: admin mode, root access, unrestricted

**Setup command**:
The block an Installed app shows for the user to run on its Server themselves: it makes the app's restricted account, puts its key and commands in place, and is run again when a command changes. The **removal command** takes all of it away. See [2.18](docs/spec/2.18-installed-apps.md#the-setup).
_Avoid_: install script, agent, bootstrap

**Guard**:
The program the setup command puts on the Server, the only one an Installed app's key can start: it runs that app's own commands as the user set them up there, and refuses everything else. See [2.18](docs/spec/2.18-installed-apps.md#the-guard).
_Avoid_: gate (a Gate is a Stage), agent, wrapper

**Record**:
An Installed app's list of all that was done on it and changed about it, newest first: what ran, who asked and approved, how it ended and what it printed, masked. Nobody edits it. See [2.18](docs/spec/2.18-installed-apps.md#the-record). A Shelf tool has a record of its own ([2.19](docs/spec/2.19-tool-shelf.md#the-record)).
_Avoid_: audit log, history, Logs (what the app itself prints)

**Tool shelf**:
The one Office-wide list of small tools that Agents built for the users, Tool shelf in the rail; every user sees and opens the same ones. See [2.19](docs/spec/2.19-tool-shelf.md#tool-shelf).
_Avoid_: toolbox, app store, plugins, Library

**Shelf tool**:
One tool on the Tool shelf: a page of a few small files an Agent wrote, with its versions, saved data, access and record, and no Project, branch or Pipeline. "Tool" on the Tool shelf's own screens; elsewhere with its name, "the tool Release radar". Never an Office tool, which an Agent calls, nor an MCP server's tool. See [2.19](docs/spec/2.19-tool-shelf.md#tool-shelf).
_Avoid_: app, widget, plugin, mini app, Installed app

**Tool version**:
What each saved change of a Shelf tool makes: its files and declaration as they were, numbered from 1 and never changed. Exactly one is **in use**, unless the first still waits. See [2.19](docs/spec/2.19-tool-shelf.md#versions).
_Avoid_: revision, release, build

**Version that waits for you**:
A Tool version not put in use until the user reviews it, or a person a user allows to gives it what it asks for, as it asks for more access than the tool has, its maker may not do themselves what the tool may, a person went back to it or made it though it reads an older shape of the saved data, or it was made from one that waits. It is in Needs you, never in Waiting for you. See [2.19](docs/spec/2.19-tool-shelf.md#a-version-that-waits-for-you).
_Avoid_: draft, pending version, Proposal

**Declaration** (of a Shelf tool):
Its file `tool.json`, part of each Tool version: its page, its background part, and the access it asks for with the tool's own reasons. See [2.19](docs/spec/2.19-tool-shelf.md#the-declaration).
_Avoid_: manifest, config

**Tool access**:
What the users, or a person a user allows to, let one Shelf tool read and do of The Office, and whether it may reach the home network, starting with nothing; "access" on the tool's own screens. It binds the tool, whoever has it open, as Authority binds a person. See [2.19](docs/spec/2.19-tool-shelf.md#access).
_Avoid_: Authority (a person's), permissions, scopes

**Home network**:
The devices and services on the private networks round the workstation, which a Shelf tool reaches only with its access `reach-home-network`. Told by the address a request connects to; never The Office or its workstation, which no tool reaches. See [2.19](docs/spec/2.19-tool-shelf.md#the-home-network).
_Avoid_: LAN, local network, intranet

**Named site**:
An internet site a Shelf tool's declaration says it uses, by its exact host name and with the tool's reason. A tool that names its sites is **held to** them: The Office refuses it every other one. See [2.19.1](docs/spec/2.19.1-tool-access.md#named-sites).
_Avoid_: allowlist, whitelisted domain, origin

**Private reading**:
An access of a Shelf tool that reads what isn't for everyone's eyes: its folder, repositories, Threads, Attachments, Installed apps or a person's answers. A tool that asks for one names its sites. See [2.19.1](docs/spec/2.19.1-tool-access.md#named-sites).
_Avoid_: sensitive scope, secret (a value the user types)

**Tools' folder**, **tool folder**:
The one folder of a Files space, set in Settings, that holds a folder for each Shelf tool allowed to keep files; the second is one tool's own, the only one it reaches. See [2.19.1](docs/spec/2.19.1-tool-access.md#files).
_Avoid_: global folder, workspace, Project space (a Project's)

**Daily token limit** (of a Shelf tool):
How many tokens a tool's questions to people and the Tasks it started may use in an office day, set by the user; at it the tool starts nothing new. See [2.19.1](docs/spec/2.19.1-tool-access.md#the-daily-token-limit).
_Avoid_: Daily cap (an engine's), Budget (a Stage's), usage cap (a Routine's)

**Thread a tool started**:
A chat Thread The Office opened with a person to put a Shelf tool's question, marked with the tool. What is off limits to every tool stays refused in it for good, whoever writes there. See [2.19.1](docs/spec/2.19.1-tool-access.md#asking-a-person).
_Avoid_: tool chat, bot Thread, Consultation

**Background part**:
The one file of a Shelf tool that runs on the server, whether its page is open or closed, on the events it declared, once the user allows it. See [2.19](docs/spec/2.19-tool-shelf.md#background-running).
_Avoid_: worker, service, Process (a session's background command)

**Background run**:
One start of a Shelf tool's background part, in a container of its own, with the events that wait for it. See [2.19](docs/spec/2.19-tool-shelf.md#runs).
_Avoid_: job, Action run, Stage run, execution

**Event** (of a Shelf tool):
Something that happened in The Office which a Shelf tool declared, such as a Task Done or the user's answer to what it asked first: it names the record and never what it holds, but for a person's answer to the tool's question. The tool's open page and its background part are told of it. See [2.19](docs/spec/2.19-tool-shelf.md#events).
_Avoid_: trigger, hook, webhook, Notification

**Page pass**:
The random part of an open Shelf tool's page address: it reads that one version's files while the tool is open, and does nothing else. See [2.19](docs/spec/2.19-tool-shelf.md#how-it-is-served).
_Avoid_: token, sign-in, Hand-off link

**Stage**:
One node of a Pipeline's flow, with its routes out, each with its condition and its route limit; of one of four kinds: an Agent Stage (work by an Agent in a Role, or in the Role holding a duty), a Script Stage (a Project command run without an Agent), a Gate, or a Publish Stage.
_Avoid_: Phase, step (as a noun for the record)

**Stage template**:
A Stage kept in the Pipeline library, made from scratch or saved from a Stage, the built-in Stages among them (Resolve too). Added to a Pipeline's Stages it stays linked to them as a Linked Stage; added to a Task's own Stages it is a copy. Saving an edit of it lists its linked Stages, and the user chooses which get the edit.
_Avoid_: Stage preset, Stage blueprint

**Linked Stage**:
A Pipeline's Stage that is linked to the Stage template it was added from or saved as; it may still be edited, and then differs from the template in those fields. **Take the template's** sets one field, or all, back to the template's; **Unlink** makes it a plain copy, its fields as they are. Its name, key, place and routes are its Pipeline's own.
_Avoid_: Synced Stage, inherited Stage, template instance

**Merge the base first**:
An Agent Stage's setting, off by default: as the Stage starts The Office merges the base into the Task's branch with one merge commit and leaves any conflicted files for its Agent to resolve, which The Office commits as the Stage ends. The Resolve Stage template has it on.
_Avoid_: Rebase first, auto-merge, update branch (the `update_branch` Office tool, which an Agent asks for)

**Publish Stage**:
The Stage kind that publishes a Task's work by The Office's own git code and credentials, out of every Agent's reach: by the Project's publishing mode (push + PR, or merge), or pushing the Task's branch only. It runs no Agent and no Project command, and ends with one of its Publish results, which its routes take.
_Avoid_: Publish command, publish script, `publish` Script Stage

**Publish result**:
How a Publish Stage ends, which its routes name: **Published** (the work shipped and any After publishing line passed), **Nothing to publish** (the branch holds no change), **Conflict** (it would conflict with the base; nothing left), **After publishing failed** (it shipped, but the After publishing line failed), or Failed (nothing shipped for another reason).
_Avoid_: Publish status, publish outcome, exit code

**Conflict chain**:
The Stages of a Pipeline's own flow that take a Publish Stage's Conflict: Publish → (Conflict) Resolve → a Script Stage running the Project's Test → Publish again, drawn and edited like any routes. **Conflict handling** is the Stages the walk runs from a Publish that ended Conflict until it reaches a Publish again; the Definition of Done check doesn't run again there.
_Avoid_: Resolve loop, conflict Stage, After a conflict

**Gate**:
A Stage at which the Task waits for the user to look at the work so far and let it continue. A Gate with no Agent Stage between it and Publish is the Definition of Done check: its Continue calls the Definition of Done met.
_Avoid_: Checkpoint, approval step

**Pipeline rail**:
The full-width line on the Task page that shows every Stage of the Task and where the Task is.
_Avoid_: Timeline (that is the Task's time), progress bar, stepper

**Timeline** (a Task's):
Where a Task's hours went: each Stage run and each wait as a stretch on a time axis, of one kind (Working, Retrying, Waiting on you, With a Consultant, Queued, Paused or No record), with a total per kind. Short under the Pipeline rail, whole in its window. See [2.1.8](docs/spec/2.1.8-timeline.md).
_Avoid_: Gantt, history (that is what was done, not where time went), activity

**Stage history**:
The window that opens when a Stage is selected on the Pipeline rail: the Pipeline in small to move between Stages, the Stage's runs as a list, and the run picked with its Summary (outcome and Handover note) and its Thread, or a Project command's output.
_Avoid_: Run log, Stage details

**Reported met**:
A Definition of Done statement that an Agent Stage reported met; it stays met when later reports leave it out, until one lists it as no longer met. An Agent's word, which nobody verified.
_Avoid_: Checked, verified, done

**Check yourself**:
A Done Task's list of the Definition of Done statements left to the user: those beginning "You check: ", those Out of reach, and those let through as not reported met in a Project that doesn't ask. The user ticks each off, or opens a Bug Task from it. See [2.1.3](docs/spec/2.1.3-tasks.md#check-yourself).
_Avoid_: Manual checks, to-do list, follow-ups

**Out of reach**:
A Definition of Done statement an Agent Stage reported it can't verify where it works, with why, such as a live check on the user's workstation, and no later report met or took back. It is the user's to check and holds nothing up: it goes on the Done Task's Check yourself list.
_Avoid_: Unverifiable, manual check, skipped

**Before Ready**:
The read-only card on a Task page that lists what Ready needs (Plan confirmed, Definition of Done confirmed, Pipeline chosen, No Decision open), each unmet line linking to where it is settled; it takes Needs you's place when nothing waits, and is not part of Needs you.
_Avoid_: To confirm, checklist

### Agents

**Role**:
A job the user hires for, filled by one named person: its responsibilities, instructions, tools and authority.
_Avoid_: Persona, profile, agent type

**Role card**:
Everything that defines a Role: its person's name and title, responsibilities, instructions, model and effort for each engine type, capabilities (shared memory, chat, Consultant, Run environment: in an Agent Stage or a Consultation on a Task, writing a Project's run environment definition through The Office's `write_run_environment_definition`), permission profile, authority, Task limit and Skills.
_Avoid_: Role config, definition, settings

**Duty**:
A built-in job The Office gives to whichever hired Role holds it, set in Settings › Duties: Default person to talk to, Shapes Initiatives, Asked first when a Stage runs out of tries, Answers for the user in Auto mode, Onboards and repairs Projects, Looks after Servers and Installed apps, Builds tools (whom the Tool shelf's buttons ask), Default Consultant for MCP tool hard switches, Plans, Implements and Reviews. A Role **holds** a duty and is its **holder**; each duty has one holder or none, and falls back while nobody holds it. Where the spec names the Planner, the CTO, Devops or the Office Manager for a duty's job, it means that duty's holder. A duty is a job (who does it, and who is asked first), never a permission: what a person may do with Office tools is their authority. See [2.2](docs/spec/2.2-people.md#duty).
_Avoid_: Responsibility (the Role card has responsibilities), assignment, function

**Office action**:
One thing the user can do on a record, such as adding a Task to an Initiative, declared once with its tool area, its group and its default authority; its route on the record's page and its Office tool for Agents both come from that declaration. A person is offered its tool where their [Authority](docs/spec/6-permissions-and-safety.md#authority) for it isn't Never, loaded by its area; in an Agent Stage only the Stage's tools ([5.4.1](docs/spec/5.4.1-engine-kinds.md#office-actions)). Not an Action, which is a Project's on-demand run; and a tool on the Tool shelf is a Shelf tool, never an Office tool.
_Avoid_: Command, operation, endpoint (in the UI), capability (a Role card's capabilities are another thing)

**Avatar**:
A person's own picture, uploaded on their Overview tab, which shows in place of their initials wherever they are drawn. It is not part of the Role card: changing it adds no card version, and Agents never see it.
_Avoid_: Profile picture, photo

**Office instructions**:
The one text of general guidelines the user writes in Settings, which every person's session gets with their Role's instructions; a Role's instructions and a Project's `CLAUDE.md` win where they disagree.
_Avoid_: Global instructions, guidelines, house rules, agents.md

**Prompt template**:
One text The Office gives an Agent or a session, such as Resolve's Brief, with a default that ships with The Office and the variables it can use in `{{ }}`; the user can change it in Settings and reset it to its default.
_Avoid_: system prompt, template (alone)

**Engine**:
What a session runs on, listed by the user in Settings › Engines with a name, a default model and a default effort: one account of an Engine type. A Claude Code account, signed in in its own folder, with the `-p` fallback as its switch; a Codex account (ChatGPT or an OpenAI API key), signed in in its own folder; a GitHub account with Copilot on the Copilot CLI (a **Copilot CLI engine**), signed in in its own folder or by a pasted token; a Gemini API key on the Gemini CLI (a **Gemini CLI engine**), with its own folder; or an API endpoint of the OpenAI-compatible API. Caps and usage are kept per Engine. The one a session runs on comes from the Engine cascade.
_Avoid_: Provider, backend, account (as the thing picked), engine id; Copilot, Copilot engine, GitHub engine (for a Copilot CLI engine); Gemini, Gemini engine, Google engine (for a Gemini CLI engine)

**Engine type**:
What an Engine runs on: Claude Code, Codex, Copilot CLI, Gemini CLI or the OpenAI-compatible API. Each Engine is one account of its type; a person's Model and effort are set per type, never per account, and its models are those its Engines offer together.
_Avoid_: Engine kind, provider, engine family

**Engine cascade**:
Where a session runs: an Engine type and one of its accounts, from the most specific level set of the Office default, the Project default, the person's engine (on the Role card), the Initiative's engine override and the Task's engine override; the two overrides win over a person's engine.
_Avoid_: Engine resolution, engine chain

**Model and effort cascade**:
How a person works on the Engine a session landed on: the model and the effort each from the most specific level set of the Engine's default, the person's Model and effort for its Engine type, the Project's setting for the person, the Project's Forced model and effort, the Stage's effort, and the Task's setting for the person.
_Avoid_: Model cascade, model override

**Office default**:
The Engine type and one of its accounts every session runs on unless a more specific level names another; set in Settings › Engines.
_Avoid_: Global engine, default engine setting

**Stand-in Engine**:
An Engine in an ordered list, the Office-wide one in Settings › Engines or a Project's own, which takes over for another Engine that has run out of its 5-hour or 7-day Usage window: the first in order that has room, of any Engine type. On the same type a session is carried over; on another type a Thread or a new session starts fresh with the person's Model and effort for it, and a running Stage pauses until the reset instead. An Engine override uses none. Beside the Office's list, the context size above which a switch of a running Stage asks the user first.
_Avoid_: Fallback engine, backup engine, failover

**Project's own stand-in list**:
A Project's ordered list of Stand-in Engines, turned on in its Engine block with "Use this Project's own list", which replaces the Office's list in that Project; empty unless filled, so then its work gets no stand-in. While it is off the Office's list applies, shown greyed out there.
_Avoid_: Project stand-ins override, project fallback list

**Project default**:
The Engine type and one of its accounts a Project's sessions run on, each "Office's default" unless set, set in the Project page's Engine block.
_Avoid_: Project engine, project override

**Task's setting for the person**:
A model and an effort set on a Task's Engine tab for one person its work names ("Override models and efforts"), kept per Engine type, each "Unchanged" unless set; the most specific level of the Model and effort cascade, apart from the Task's Engine override.
_Avoid_: Task model override, per-Task Role override

**Engine override**:
One Engine an Initiative or a Task forces on its page, turned on with "Override the engine": an Initiative's covers its shaping and planning Threads and every Task in it with no override of its own; a Task's covers every session about it (its Stage runs, its planning Thread, Consultations on it). It names no model, uses no Stand-in Engine, and when its Usage window is used up the Task pauses until the reset.
_Avoid_: Task's engine, Initiative's engine (as a setting), forced engine setting

**Model and effort**:
What a person works with on one Engine type, set on their Role card per type, each "Engine's default" unless set; a Project can set its own for a person and type, and its Forced model and effort win over both there.
_Avoid_: Role override, Role engine, model override, Stage model

**Forced model and effort**:
A Project's "Force this model and effort for everyone", which sets the model and the effort of every person in the Project on its default's Engine type, past their own and the Project's settings for them; it needs the Project default to name an Engine type, and a Stage's effort still wins.
_Avoid_: Use for every Role, project model override

**OpenAI-compatible API**:
The API that an Engine of this Engine type works on, a model served on it such as a local LLM; The Office runs the agent loop itself.
_Avoid_: API engine, local engine, LLM provider

**API endpoint**:
A server on the OpenAI-compatible API, added in Settings → Engines as an Engine of its own: its name, base URL, key and models.
_Avoid_: Provider, backend, model server, connection

**Sees images**:
An API endpoint model's setting, off by default: the model is given a message's images as pictures; otherwise the message names each image and its Attachment and says the model can't see pictures.
_Avoid_: Vision, multimodal, image support

**Search endpoint**:
The web search service set Office-wide that WebSearch goes through for the OpenAI-compatible API (SearXNG).
_Avoid_: Search provider, search engine

**Agent**:
A Role's person at work on one thing, a Task or a conversation; the same person can be at work on several things at once.
_Avoid_: Bot, worker, assistant, instance

**Sub-agent**:
An agent that an Agent's session starts to do part of its work in a context of its own, such as a search or a review, and that reports back to whoever started it; Running, then Finished, Failed or Stopped, and viewable, read-only, for the rest of the session. Only Claude Code engines start them.
_Avoid_: Subagent, child agent, helper, task (Claude Code's own word for it)

**Process**:
A command an Agent's session, or one of its Sub-agents, runs in the background, such as a dev server or a long test run, with its output; Running, then Finished, Failed or Stopped, and viewable, read-only, for the rest of the session. Not a Pipeline, and not one of the operating system's processes that Processes per service counts.
_Avoid_: Background task, shell, job, background command (in the UI)

**Consultant**:
A person whom other people of The Office may consult or call, with a Decision, for an approval or with a Request, in a Consultation.
_Avoid_: Expert, advisor, Staff

**Task limit**:
How many of a person's Agents may work Stages at once; "none" means the person only talks and never works a Stage.
_Avoid_: Capacity, slots, concurrency

**Project limit**:
How many of a Project's Tasks may be started at once (In progress, Waiting on you or Paused), 1 unless the user raises it on the Project page; only the Project's own Tasks count against it.
_Avoid_: Project capacity, parallelism, concurrency

**Delete branches once merged**:
A Project's setting, Off by default: with it On, The Office deletes a Task's branch, here and on the remote, once it is merged, and an Initiative's once it is Done and its work is in the base; a branch holding work the base lacks is never deleted by it. **Delete branch…** deletes one by hand.
_Avoid_: Branch cleanup, prune, auto-delete

**Hard limit**:
The context size, 180k tokens by default, past which The Office stops an Agent Stage's turn and asks for a Handover note alone, so a fresh session carries the Stage on; set Office-wide in Settings, or per Stage.
_Avoid_: Max context, cutoff

**Authority**:
What a person may do with Office tools, and when. It is set on the Role card, one authority setting per Office tool or group of tools. See [6](docs/spec/6-permissions-and-safety.md#authority).
_Avoid_: Permissions (the permission profile is another thing), access, rights

**Authority setting**:
The value of one Office tool's or group's authority: Allowed (the call runs), Consult _person_ (the call waits on that person's approval), Ask me (it waits on the user's approval), Proposal (the call drafts a Proposal, which the user applies) or Never (the tool isn't offered). A Change Project settings value missing from a Role card reads as Ask me, the Caretaker's as Allowed. See [6](docs/spec/6-permissions-and-safety.md#authority).
_Avoid_: Permission level, flag, mode

**Tool area**:
The Office tools of one part of The Office, such as Work or Library: what a session loads together, and a section of the Role card's Authority. See [6](docs/spec/6-permissions-and-safety.md#tool-areas).
_Avoid_: Tool category, toolset, module

**Core**:
The Office tools every session has loaded from the start. Not a tool area and not one settable group: reading and `consult` are always on, `answer_decision` on a Decision waiting on the user (never on an approval or a Proposal), `remember` while Shared memory is on, and `capture_idea` with its row in Ideas. See [6](docs/spec/6-permissions-and-safety.md#tool-areas).
_Avoid_: Basics, default tools

**Hard switch**:
One of four named groups of authority settings: Run installs, Publish outside the Pipeline, Change Roles and Change Project settings, each an authority setting like any other, Change Roles capped as part of the [trust anchor](docs/spec/6-permissions-and-safety.md#the-trust-anchor). Two of them hold Office tools; the other two are followed by the Agent, because no Office tool exists for them yet. See [6](docs/spec/6-permissions-and-safety.md#hard-switches).
_Avoid_: Permission flag, guard, gate (for this)

**Own work**:
For one person, the Tasks, Ideas and Initiatives they created, plus every Task whose Stages they work or have worked and every Initiative they have a shaping Thread on. Some authority settings are about own work only. See [6](docs/spec/6-permissions-and-safety.md#authority).
_Avoid_: Their records, assigned work

**Trust anchor**:
The Office tools that change the rules binding Agents: Role cards and their authority settings, Hard switches, approving held calls, passing a Gate on one's own work, and Secret values. Their setting is settable only to Proposal or Ask me, or Never (not offered), never Allowed or Consult a person, and The Office enforces the cap. See [6](docs/spec/6-permissions-and-safety.md#the-trust-anchor).
_Avoid_: Root of trust, admin tools, protected tools

**The destructive cap**:
The cap on an Authority row whose tools are destructive operations (Discard uncommitted changes): settable only to Ask me or Never, never Allowed, Consult a person or Proposal, so the approval card in the moment is the user's confirmation. See [6](docs/spec/6-permissions-and-safety.md#the-destructive-cap).
_Avoid_: Danger cap, hard cap

**The user's alone**:
The one list of actions no Agent takes, each with its reason: it holds the trust anchor's cap and the actions that have no Office tool at all. See [6](docs/spec/6-permissions-and-safety.md#the-users-alone).
_Avoid_: Admin-only, forbidden actions, user-only

**Change Project settings**:
The Hard switch, enforced by The Office, behind the Office tools with which an Agent changes a Project's commands, test targets, Actions, environment variables and Run environment itself, recorded as its change. The Publishing settings (capped, [the user's alone](docs/spec/6-permissions-and-safety.md#the-users-alone)) and the other Project settings (Server values that aren't secret, the Engine, the Default Pipeline and Project Pipelines) are groups of their own in Projects and settings, and Secret variables' values are in the [trust anchor](docs/spec/6-permissions-and-safety.md#the-trust-anchor). See [6](docs/spec/6-permissions-and-safety.md#hard-switches).
_Avoid_: Settings permission, config access

**Project setting change**:
The record of one change to a Project's commands, test targets, Actions, environment or Run environment: the setting, what changed by name (never a Secret variable's value), who made it (a user, a Proposal a user applied, or a person on a Task) and when; the Project page's Recent activity lists them.
_Avoid_: Settings audit, config log

**Skill**:
A packaged set of instructions and files from The Office's library that a person may use when the work calls for it.
_Avoid_: Plugin, tool, ability

**Skill command**:
A message the user sends as "/<skill> [input]", "/" its first character, which runs that Skill of the session's in it with the input, as Claude Code's slash commands do; it reaches the engine as such, with no user-message heading, and shows in the Thread as a skill command. A Skill marked `disable-model-invocation: true` runs only this way.
_Avoid_: Slash command, skill invocation, macro

**Office command**:
A command typed in a Thread's message box as "/<name>" that The Office carries out itself, never reaching the engine: /clear (Start fresh for the next message) and /help (the commands the Thread offers). Its name wins over a Skill of the same name.
_Avoid_: Slash command, built-in command, system command

**Skill use**:
One Skill tool call or skill command in a session, on any engine, counted for the Skill that session got from The Office under that name; each Skill shows its uses in the last 7 days wherever Skills are listed.
_Avoid_: Invocation, run, call count

**Soft limit**:
The context size, 100k tokens by default, past which The Office asks an Agent Stage's Agent to finish its part and end the turn with a Handover note, so a fresh session carries the Stage on; set Office-wide in Settings, or per Stage.
_Avoid_: Warning threshold, compaction

**Source**:
The git repository an installed Skill comes from (`owner/repo` on GitHub, or a git URL), with the Skill's folder in it. Written and uploaded Skills have none.
_Avoid_: Origin, registry, upstream

**Pinned version**:
The release of its Source an installed Skill is held at: the Source's newest tag when it was installed or updated, or its newest commit when the Source has no tags. It moves only when the user applies an update Proposal.
_Avoid_: Latest, tracked version

**Update**:
A newer pinned version than an installed Skill's, found by The Office's daily check of its Source and shown as "Update available". The holder of Onboards and repairs Projects drafts it as a Proposal; applying it saves the Skill's next version, as an edit or an upload does, and pins it there. Not an Office update, nor an Installed app's Update operation.
_Avoid_: Upgrade, new release

**MCP server**:
A server from The Office's library, a local command or a remote URL, whose tools a person may use when their Role card assigns it; off until the user reviews it.
_Avoid_: Integration, connector, plugin, tool server

**Language server**:
A program installed on the workstation that answers the LSP tool for the files of its language. Every session on a Claude Code engine gets those found as it starts, whatever its Role; unlike an MCP server, no Role card assigns one.
_Avoid_: LSP server, code intelligence

**Server value**:
A named value an MCP server needs (an environment variable or a header), plain or secret, set Office-wide and overridden on a Project's page. Never a value of a [Server](docs/spec/2.18-installed-apps.md#server), the machine Installed apps run on.
_Avoid_: Variable, parameter, credential, config

**Secret variable**:
A variable in a Project's environment whose value is never shown again once it is saved, and shows as `[secret NAME]` wherever it would appear in output. Its commands and Agents get it as they get the others.
_Avoid_: Secret, credential, hidden variable, masked variable

**Office Manager**:
The preset that holds Default person to talk to by default, the person the user goes to: it drafts Roles for the user to confirm, captures Ideas, answers for the state of The Office and redirects the user to whoever is responsible.
_Avoid_: Receptionist, HR, router

**Link card**:
What the default person to talk to posts in a chat to point the user to whoever is responsible: that person (or the Task) with a Handover note the user can edit or drop before opening the thread. It never relays.
_Avoid_: Redirect message, referral, forward

**Office status**:
The default person to talk to's read-only, Office-wide view in a chat: who is on what, what waits on the user and what is paused.
_Avoid_: Dashboard, report, overview

**Page bridge**:
What lets the user show a person in a Thread what one open tab of the web app really does: the person reads its page, console, network requests, performance and app state, and changes nothing. The user starts and stops it alone, and a Role reads the page only where its card allows Read the page.
_Avoid_: Screen share, remote control, debugger

**Shared tab**:
One open browser tab of the web app that the user shares with one Thread through the page bridge, off until they share it, shared from the chat drawer's input row with the Thread open there, with a popup that says "Shared with <Thread>" and has a Stop sharing.
_Avoid_: Shared session, shared screen, remote tab

**Live view**:
The main menu item showing The Office as an isometric pixel-art office, each person a figure doing what they are doing now: working, consulting, waiting on you, idle, joining or leaving.
_Avoid_: Office map, visualisation, live office, dashboard

**Stats**:
The main menu item, between Projects and the Live view, showing how The Office performs, in sections: Tokens and cost, System health and, not built yet, Pipelines ([2.11](docs/spec/2.11-stats.md)).
_Avoid_: Dashboard, analytics, statistics page, insights, reports

**Tokens and cost**:
Stats' first tab, at `/stats`: what The Office spends in tokens and Usage windows, always the Basic stats, and the Full stats once Grafana answers.
_Avoid_: Usage tab, spend, costs tab, token stats

**System health**:
Stats' second tab, at `/stats/system-health`: how well The Office itself runs, Office-wide. It shows how long its work waits (the event loop lag), its CPU and memory and the workstation's, its requests with the slowest routes, its database queries with the slowest queries and the queries waiting for a connection, its External calls with the slowest and how many failed, and what is running now. The last hour comes from the Health readings, always; 24 h, 7 d and 30 d come from Grafana once it answers.
_Avoid_: Performance, monitoring, health dashboard, metrics tab, observability

**Health reading**:
What The Office measures of itself every 5 seconds, whether telemetry is On or Off: the event loop lag, its CPU and memory, the workstation's, and the requests, queries and External calls of those 5 seconds. It keeps an hour of them, in memory only, and sends them to Grafana as metrics while telemetry is On.
_Avoid_: Sample, snapshot, metric (a metric is what is sent to Grafana), health check, probe

**External call**:
A call The Office itself makes to another machine: a git command that reaches a remote, a GitHub request, an ssh read of a Server, a request to a Files space's storage or to a sign-in provider. System health shows each by its service, operation and Project, with how long it took and whether it failed, never the address called. What engines and Agents call, and the app commands run on a Server (Restart, Back up, Update), are none.
_Avoid_: Outgoing request, API call, integration call, third-party call

**Statement shape**:
A database statement with its values and parameters made `?`, and its IN lists and VALUES rows made one `?`, by which System health's slowest queries of the last hour are named, with up to 3 places in The Office's code it was run from. It is kept in memory only, never sent as telemetry.
_Avoid_: Query text, SQL, fingerprint, normalised query

**Basic stats**:
What Stats' Tokens and cost tab shows from data The Office already keeps, with no cost: tokens per day by kind for the last 30 days and the Usage windows now, both Office-wide; the Tasks with the most tokens this week; and Tasks done and Stage retries this week.
_Avoid_: Simple stats, local stats, summary

**Full stats**:
What Stats' Tokens and cost tab adds once Grafana answers, drawn by The Office itself from Grafana's data: tokens and estimated cost over time by model, Role, Stage, Pipeline or Project; the most expensive Tasks and Initiatives, with their cost per Stage and per retry; and how full the Usage windows were over time, beside what was running. They cover only what The Office has sent since its telemetry was added.
_Avoid_: Grafana dashboards, panels, advanced stats, analytics

**Grafana read address**:
The address of the user's own Grafana that Stats reads the Full stats from, set in Settings › Telemetry beside the user's own endpoint. Stats reads the bundled Grafana at its own address, with no setting.
_Avoid_: Grafana URL, dashboard address, query endpoint (the endpoint is where telemetry is sent)

**Read token**:
The Grafana Viewer service account token Stats reads the user's own Grafana with, set in Settings › Telemetry. Kept readable by The Office's owner only and never shown again once saved.
_Avoid_: API key, Grafana token, access token, header (the export headers are for the endpoint)

**Pipeline heat**:
A Pipeline's flow drawn from many Tasks' runs, in Stats' section Pipelines: a Stage is warmer the more of its rounds went wrong, a line thicker the more often its route was taken. Not one Task's walk, which is the Pipeline diagram. Not built yet. See [2.11.4](docs/spec/2.11.4-pipeline-heat.md).
_Avoid_: Heatmap, bottlenecks, Pipeline stats

**Estimates against tokens used**:
The block of Stats' Tokens and cost that sets each done Task's Usage estimate, as kept at its latest Start, against the tokens its Stage runs used since, and says whether the estimates are about right, too low or too high. See [2.11.2](docs/spec/2.11.2-tokens-and-cost.md#estimates-against-tokens-used).
_Avoid_: Accuracy, forecast, estimate against actual

**Stage retry**:
A Stage run whose Stage already had a run on the same Task, whenever that one ran: a route back, a Stage sent back at a Gate, or a failed Stage run again. Counted in the week its run started.
_Avoid_: Rerun, attempt, repeat

**Proposal**:
A change drafted for the user to apply, which takes effect only when the user applies it: a generic Proposal (kind `office-action`), drafted by any call whose authority setting is Proposal instead of running, whose applying runs the same handler as the user's click; or a per-kind Proposal from a `propose_*` tool not yet folded in, such as a new or changed Role card, Office setting or Prompt template. See [2.4.2](docs/spec/2.4.2-decisions.md#proposals-and-approvals).
_Avoid_: Suggestion, draft, request

**Caretaker**:
The built-in person who looks after the workstation and The Office: always present, never hired or let go, with a chat only. It never holds a duty, and is the default person to talk to while nobody holds that duty.
_Avoid_: Admin, sysadmin, system agent

**Allow changes**:
A Caretaker Thread's switch, confirmed by the user, under which the Caretaker can do everything on the workstation but touch secrets; kept per Thread, off in a new one.
_Avoid_: Admin mode, unlock, elevated mode

**Palette**:
The set of colours the app is shown in, picked in Account › Appearance or from the rail's Theme menu, each user's own: Light, Dark, Graphite, Paper, Midnight, Mist, Mocha, Sage, Lagoon, Cobalt, Contrast light or Contrast dark, or following the system. Dark, Graphite, Midnight, Mocha, Lagoon and Contrast dark are dark, and Light, Paper, Mist, Sage, Cobalt and Contrast light light. It changes colours only, never layout.
_Avoid_: Theme, mode, colour scheme

**Density**:
How much air the app is shown with, picked in Account › Appearance or from the rail's Theme menu, each user's own: Compact, Comfortable or Relaxed. It changes spacing, control heights and text sizes only, never colours.
_Avoid_: Size, zoom, scale

### Users and signing in

**User**:
Someone who signs in to The Office with an account. The first user is created at first run; any user adds an account for someone else and can remove one. Every user can do everything. A user is never a person of The Office: people are the Roles users hire.
_Avoid_: Person, member, admin, operator, login

**Account**:
A user's own record and page: their name, email, password, authenticator, recovery codes, linked identities, passkeys and signed-in devices, opened from the top bar's user menu. Not an engine's account, which is the Claude account a Claude Code engine runs on.
_Avoid_: Profile, login, user settings

**Setup token**:
The one-time token that unlocks creating the first user, so whoever reaches The Office first over the network can't claim it. The first start prints one on the host, and `npm run setup-token` prints a new one, which ends the old; the first user uses it up.
_Avoid_: Setup code, install key, claim token, admin token

**First-run setup**:
The wizard of a new Office: the first user, with the setup token, then the basics, each skippable (the engine and its login, Sign in with GitHub, telemetry), until the first user finishes or skips them, which closes it for good.
_Avoid_: Onboarding, Office setup (People's hiring setup), installer

**One-time password**:
The password The Office makes when a user adds an account for someone else, shown once to the adding user to pass on; it works for one sign-in, at which the new user sets their own password.
_Avoid_: Temporary password, invite code, OTP

**Signed-in device**:
A browser a user signed in from, kept with a hashed token, the browser it came from and when it was last used; listed on the user's account with Sign out. Never called a session, which means only the engine's session behind a Thread.
_Avoid_: Session, login, token, device session

**Sign out**:
Ends a signed-in device: this one from the top bar's user menu, any of a user's from their account.
_Avoid_: Log out, log off

**Authenticator**:
An app on a user's phone or computer that shows a new 6-digit **authenticator code** every 30 seconds, set up from the user's account; once set up, The Office asks for a code after a password, Continue with GitHub, Continue with Google or Continue with <name>.
_Avoid_: 2FA, MFA, TOTP, OTP, verification code (in the UI)

**Recovery code**:
One of a set of codes shown once when a user sets up their authenticator, each standing in once for an authenticator code; making a new set ends the old one.
_Avoid_: Backup code, reset code

**Passkey**:
A key a user's device or password manager keeps for The Office at one address, added from the user's account; it signs the user in alone, with no password or authenticator code. It works only at `localhost` or the public address it was added at.
_Avoid_: WebAuthn, security key, FIDO (in the UI)

**Linked identity**:
A user's GitHub, Google or OpenID Connect identity, linked from their account; Continue with GitHub, Continue with Google and Continue with <name> sign in only an identity linked this way, found by the provider's own id, never by matching an email.
_Avoid_: Social login, connected account, external account

**Continue with GitHub**:
Signing in to The Office with a user's linked GitHub identity, through the GitHub App registered for Sign in with GitHub, which it never changes; offered at every address once the App is registered. Not Sign in with GitHub, The Office's own git identity.
_Avoid_: Sign in with GitHub, GitHub login, GitHub OAuth

**Continue with Google**:
Signing in to The Office with a user's linked Google identity, through a Google OAuth client a user sets up in Settings › Signing in; offered at `localhost` and the public address only.
_Avoid_: Sign in with Google, Google login, Google OAuth

**Continue with <name>**:
Signing in to The Office with a user's linked identity at the Office's OpenID Connect provider, named by the user who set it up and shown as "Continue with Zitadel", say; offered at every address once the provider is saved.
_Avoid_: SSO, Sign in with <name>, OIDC login

**OpenID Connect provider**:
The one outside identity provider (Zitadel, Authentik, Keycloak and others) a user sets up in Settings › Signing in with a name, an issuer URL, a client ID and a client secret, shared by every user; Continue with <name> signs in through it, and the user is found only by the provider's `sub`.
_Avoid_: OIDC, SSO provider, identity provider (in the UI)

**Public address**:
The HTTPS address with a domain at which The Office is reached through the reverse proxy the user sets up, given to The Office as `OFFICE_PUBLIC_ADDRESS` when it starts.
_Avoid_: Domain, external URL, base URL

**Lockout**:
The time a user's password and codes are refused after too many wrong tries in a row, shown on the sign-in page with when to try again; a passkey and the recovery command still get the user in.
_Avoid_: Ban, block, rate limit (in the UI)
