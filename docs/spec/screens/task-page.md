# Task page

Covers: the Task page's head and actions, Park and Unpark, the Kind, the drop note, Start and the queue, planning actions, the Needs you card and Before Ready, the Pipeline rail, its rounds and the Pipeline diagram, and Stage history, the record's tabs (Overview, Changes, Attachments, Engine), the record blocks (the Bug section, the GitHub issue, the CI failure, the Devices section with Use a Project device and, not built yet, the Android emulator and its screen among them, and History), the Task menu, the Delete branch window, run controls, Gate actions, Conflict resolution, publishing, a Routine's Task (its mark, the Ready to publish card, who found a finding), the mark of a Task made from an Experiment's try, and the Task's conversation.

## Where it is

- Route: `/tasks/<id>`.
- Open it from a card on the Work board ([work-board.md](work-board.md)), a link to a Task, or a Notification.
- The page title and crumb are the Task's title; the parent crumb is "Work", leading to `/work`.
- Search params: `recordTab` (`changes`, `attachments` or `engine`; none is Overview), `taskThread` (a person's tab by Role key or Thread id, or a Stage run's id to open its Stage history), `decision` (lands on that Decision's card).
- The rail lights Tasks, and on a phone the top bar keeps Back and has no section switcher ([shell.md](shell.md#a-surfaces-sections)).
- A Task that can't be read shows a missing-record view (see States).

## Layout

- The head.
- The Pipeline rail across the page, under the head.
- Below it two columns: the record on the left, the conversation on the right.
- The record column holds, top to bottom: the Needs you card, the record's tabs, the tab's content.
- The conversation sticks beside the record; its height is fitted so its foot stays in the window.
- At 900px and below the conversation is a drawer (see Conversation drawer).
- Phone (600px and below): one column, the conversation a full-screen drawer; the page never scrolls sideways ([4.1 › Phone](../4.1-ui-rules.md#phone)).

## Head

- Left: the Project chip, then the title (`h2`) with its badges, then a line of facts.
- A pencil icon button "Edit the title" beside the title turns it into a text field; Enter or the check button saves, Esc or the cancel button cancels; a refusal shows its reason. Hidden on a Done or Dropped Task ([2.1.3](../2.1.3-tasks.md#title)).
- Badges: the Task's state ([2.1.3](../2.1.3-tasks.md#task-states)); "Waiting on you" when a Decision or Gate waits on the user; **Archived <day>** once archived; the Stand-in mark.
- A Task Stopped at its current Stage shows the state "Stopped" while the Task itself stays Paused; a Paused Task shown without its Stages reads "Paused".
- Stand-in mark: while a started Task's run works on Stand-in Engines, an info badge "On a Stand-in Engine: <stand-in> for <engine>" (several joined), the reasons on hover; a Stage's switch mid-run refreshes it.
- Facts line: on an Off-board Task, the badge **Off-board Task** first ([2.1.3](../2.1.3-tasks.md#off-board-tasks)); the Kind's glyph with its name ("Feature", "Bug" or "Chore", [2.1.3](../2.1.3-tasks.md#task-kind)); the priority glyph with "<High|Normal|Low> priority"; "Pipeline <name>"; the Task's tokens; its Tags.
- Routine mark: on a Routine's Task, the facts line has "Routine · run 12" (calendar-clock icon), linking to the Routine on its Project's page ([project-page.md](project-page.md#an-open-routine), [2.20](../2.20-routines.md#the-routines-task)).
- Experiment mark: on a Task made from a try, the facts line has "From the Experiment <title>, try 9" (flask icon), linking to `/work/experiments/<id>/tries/9` ([2.21](../2.21-experiments.md#a-task-from-a-try)); once the Experiment is removed, the title stays with no link.
- Pipeline fact: the Pipeline's name, with the "edited for this Task" label once the Task has its own Stages; "Pipeline Not chosen yet" while none is chosen, never "removed".
- Tokens: a plain count labelled "tokens", or a meter against the Planner's estimate when the Task has one.
- Tags: the shell's tags input, saved as each is added or removed, in any state; the last change sent wins.
- Right: the Go to icons (see Head actions), then **More**.
- Under the head: the Off-board Task note, the drop note, then the control bar (see Head actions), which holds the Start notes (see Start and the queue).
- Off-board Task note: on an Off-board Task, "The Office started this Off-board Task at once and keeps it off the Work board. Follow it here or on <Project>'s page.", the last words a link to the Project page's Onboarding (an Onboard Task) or Run environment (a "Set up the run environment" Task).
- Drop note: on a Task dropped with a reason, "Dropped: <the reason>", as written (an older "won't fix" or "can't reproduce" reads as it did), or "Dropped as a duplicate of <Task>" (linked, with its state badge), then when; none for a Task dropped with no reason ([2.1.3](../2.1.3-tasks.md#drop-reason)); gone once the Task is reopened, the reason staying in History.
- Phone: **More** sits at the top right, on the Project chip's line; the title wraps; the title's pencil and More are 44px targets; the facts line wraps.
- Phone: the Stand-in Engines' reasons are a caption under the facts line, and a pull request's merged or closed mark stays in the facts line with its details (method, who, when) as a caption.

## Head actions

- Every action has one place ([the design](../../design/head-actions.html), C): **Go to** icons in the head, then in the control bar under it **hold** actions, a divider, and the **next step** last.
- The head holds only the Go to icons and **More**: the places the Task leads to, each a link drawn as a ghost icon button, with its words in its tooltip and no tone.
- The control bar is a card under the head: an icon and a sentence on where the Task is, then its buttons; it wraps the buttons under the sentence, at its end, on a narrow page and shows the sentence alone when the Task offers no button, as on a Done Task.
- The sentence, by state: "Shaping.", "Backlog. Plan it with <Planner>, or mark it Ready as it stands." (while the Planner's Thread is open: "Backlog. Talk it through with <Planner>, who moves it to Planning when you ask, or mark it Ready as it stands."), "Planning. <Planner> is making its plan.", "Ready. Start it to begin its Pipeline.", "Queued, place <n>.", "In progress. Pause holds it once the Agent's turn ends; Stop interrupts it now.", "Waiting on you. A Decision or a Gate needs you; Pause or Stop hold it meanwhile.", "Paused. Resume goes on from where you paused it, or pick another way back from its menu.", "Parked. It counts against no limit until you unpark it." (waiting for Tasks: "Parked until \"<title>\" is Done.", or "until <n> Tasks are Done"; its resume queued: "Parked, its resume queued, place <n>."; before the turn ends: "Parking once the Agent's current turn ends.") (a Task The Office holds: "The Office holds it and goes on by itself when it can."), "Done.", "Dropped."
  - Parked by its Routine's cap: "Parked · Routine's cap (50% of the 5-hour window) · resumes 14:30. Its resume is queued, place <n>, and goes on by itself."; a queued resume that another usage cap holds reads the same way with that cap ([2.20](../2.20-routines.md#parked-by-the-cap)).
- The Start notes (see Start and the queue) sit in the bar under the sentence.
- Hold zone: **Pause** (a split button with **Park…** in its menu), **Park…** (on a Paused Task), **Stop**, **Queue behind it**, **Move up**, **Take out of the queue**, **Back to Backlog** (on a Planning Task, or a Ready one that hasn't started); amber and red, Back to Backlog secondary with no tone. Next step: **Start**, **Start despite overlap**, **Start past usage caps**, **Start past the limit**, **Mark Ready**, **Plan with <Planner>**, **Resume**, **Unpark**, **Reopen…**, **Restore**; the one primary, always last.
- Go to icons: **Open pull request**, **Browse files**; the planning Thread isn't one on a Task.
- **More** lists only what the head and the bar don't show (see Task menu).
- Each button is coloured by its tone ([Action tones](../4.1-ui-rules.md#action-tones)).
- Planning actions: **Plan with <Planner>**, **Back to Backlog** and **Mark Ready** (see Planning actions).
- Run controls: **Pause**, **Park…**, **Stop**, **Resume**, **Unpark**, with **Restart from…** and **Start over** in Resume's split menu (see Run controls).
- **Reopen…**: on a Dropped Task, after the planning actions (see Reopen window).
- **Open pull request**: an icon that opens the pull request in a new tab, shown once the newest finished Publish opened a pull request, or the ended pull request's address is known.
- Once the pull request ended, a badge sits beside the icon: "Pull request merged" or "Pull request closed"; hover says the method, who ("on GitHub" for the code host) and when.
- The Task's record gets a line for it, such as "Pull request #12 (<url>) merged (squash) by the user Ann Lee on …".
- **Browse files**: an icon to the Project's Files tab with `?branch=office/<task id>` (a Publishing Task's: its Initiative's branch), shown only while that branch is known on this workstation; it never fetches.
- **Restore**: shown on an archived Task; one click, no confirmation; the Task is back on the board in the state it had.
- Phone: **Go to** moves into More, so the head shows no Go to icons ([Task menu](#task-menu)); the control bar's hold actions share one line, the next step takes a full line of its own at full width, and every button is at least 44px; a split button's menu opens as a Sheet.

## Task menu

- **More for <title>** (ellipsis).
- First what the head and the bar don't show (none today on a Task), then:
- While not started: a **Priority** heading with **High**, **Normal**, **Low**, a check on the current one; choosing one toasts "<title> is now <priority> priority."
- Until it ends: a **Kind** heading with **Feature**, **Bug**, **Chore**, each with its glyph and a check on the current one; choosing one toasts "<title> is now a <Kind>." ([2.1.3](../2.1.3-tasks.md#task-kind)).
- **Archive**: on a Done or Dropped Task that isn't archived.
- **Edit Stages for this Task**: until it ends, never in Shaping; opens the Stage editor (see Edit for this Task).
- **Move to another Project…**: until it ends; shown even where it is refused, as its window says why.
- **Delete branch…**: on a Done or Dropped Task while its branch `office/<task id>` is known here, locally or as a remote-tracking ref (`GET /tasks/:id/branch`, no fetch); a Publishing Task and a Conflict resolution Task show none (see Delete branch window).
- **Reopen…**: on a Dropped Task, as in the head; on an archived one it is offered once the Task is Restored.
- A divider, then **Drop…** (danger), until it ends.
- Drop… opens "Drop <title>?" (Small) with the button **Drop the Task**; it says the Task moves to Done as dropped, stays readable there, and can be reopened later; a refusal shows as "The Task can't be dropped"; success toasts "Task dropped."
- Its optional **Reason** (hint "Optional."): a radio list of **None** (picked at first), **Reason**, **Custom reason** and **Duplicate of a Task** ([2.1.3](../2.1.3-tasks.md#drop-reason)); a Gate's Drop step holds the same field.
  - **Reason**, a saved reason, shows a searchable select of the saved reasons, last used first, each with "Last used <date>" or "Not used yet" under it, and **+** (Add a reason) beside it; the line says how many are saved. It lists the 10 last used and typing narrows it to any of them; "No saved reason matches" when nothing does.
  - **+** opens "New reason" under the select: an input with **Add** and **Cancel**. Add (or Enter) saves the reason at once and picks it, with "“<words>” saved and picked." under it; Cancel, Esc or **+** again closes it, keeping what was picked.
  - New words equal to a saved reason, ignoring case, add nothing: it is picked, with "“<words>” is saved already, so it's picked."
  - With the list full, Add says "The list holds 100 reasons: remove one in Settings › Drop reasons first." and keeps the words.
  - With no saved reason yet, picking Reason opens New reason at once, and the select says "No saved reason yet. Add one with +".
  - **Custom reason** shows a one-line input "Why it is dropped" (1 to 500 characters) with "For this Task alone: it isn't saved."
  - **Duplicate of a Task** shows "Find a Task by its title", a searchable select of every other Task in any Project and state, with the hint "The Task this one duplicates. Required for Duplicate."
  - Drop the Task waits, with why on hover: "Pick a saved reason first", "Add or cancel the new reason first" (New reason open), "Write the reason first" (empty Custom reason), "Pick the Task it duplicates".
  - When the Task has a GitHub issue and its Project closes issues of dropped Tasks, and a saved or custom reason is picked: "GitHub issue #<n> will be closed with this reason, as <Project> closes issues of dropped Tasks."
  - A picked reason is unsaved input, so closing asks first.
- Phone: the menu is a Sheet titled with the Task and starts with a **Go to** heading and its places: **Browse files** while the branch is known, **Open pull request** once there is one.

## Delete branch window

- "Delete <branch>?" (Small), shared with the Initiative page; it judges the branch as it opens (`GET …/branch-deletion`, fetching first), with "Checking the branch…" meanwhile ([5.5](../5.5-git-and-isolation.md#deleting-merged-branches)).
- It lists what goes: the local branch, the remote copy (`origin/<branch>`), and the worktree when one holds it.
- **Safe:** "Everything on it is in <base branch>." with the button **Delete branch** (danger).
- **Holds work:** a warning "It holds <n> commits <base branch> doesn't have; they are lost once it's deleted:" with up to 5 commit subjects and "and <m> more"; for an Initiative's branch also the Tasks landed on it that no Publish took to the base, by title; the button **Delete anyway** (danger).
- **Refused:** the reason as a danger alert, and no button.
- The delete sends the commits it judged; a branch that moved meanwhile is refused "The branch changed since it was checked; check again."
- A refusal of the delete shows in the window as a danger alert; success closes it and toasts "Branch <branch> deleted."

## Move to another Project

- Window "Move <title> to another Project", button **Move**.
- It reads the service's check first; while it refuses, an alert "This Task can't move to another Project" lists the reasons and only Close is offered.
- Otherwise: "It is in <Project> now.", then "Move it to" with the other Projects in the [Project picker](shell.md#project-picker).
- With no other Project: "There is no other Project to move it to. Add one on the Projects page first."
- It lists what the Move does: no Pipeline in the new Project until one is chosen and Stages edited for this Task are set aside; its state (Shaping stays Shaping until its Initiative is confirmed; Ready goes back to Backlog and out of the queue; otherwise it stays in Backlog); its Plan and Definition of Done keep their words, both Not confirmed; its Initiative, dependencies, Attachments and Threads stay with it.
- A refusal shows as "The Task can't be moved"; success toasts "<title> is in <Project> now."
- The Description's Origin section shows where the Task moved from.

## Start and the queue

- **Start**: on a Ready Task; disabled until the start check is read or while a refusal (such as a vacant Role) holds it; it starts the Task and toasts "<title> started."
- With an Overlap with a Task in progress: **Queue behind it** (hold zone) and **Start despite overlap** (primary).
- With a blocker (a Task it waits for): only **Queue behind it** (**Queue behind them** for several), counting its blockers and Overlaps together.
- While its Initiative waits for an Idea or an Initiative not yet Done, the same: only **Queue behind it** (**Queue behind them**), counting each record not yet Done with its blockers and Overlaps ([2.1.5](../2.1.5-planning-and-start.md#a-waiting-initiatives-tasks-are-held)).
- A Start that only joins the queue toasts "<title> is queued, place <n>: <reasons>".
- A queued Task shows, instead of Start: **Move up** (a split button whose menu holds **Move to top**; none for the first place), and **Take out of the queue**.
- Move up and Move to top bring its queued blockers along ([2.1.5](../2.1.5-planning-and-start.md#blockers-first-in-the-queue)); they toast "Moved up in the queue." or "Moved to the top of the queue.", or name what moved along, such as "Moved with its blocker, <title>."
- While only its usage holds it ([2.1](../2.1.5-planning-and-start.md#start-past-usage-caps)), **Start past usage caps** (primary) comes first; disabled, with why on hover, while every engine its Stages could run on has a used-up window.
  - A Routine's cap is one it passes, on a queued Start or in **Unpark**'s menu on a queued resume ([2.20](../2.20-routines.md#parked-by-the-cap)).
  - It asks first in a dialog, "Start <title> past usage caps?": the caps it passes ("It starts now, past these usage caps:", one per line, such as "Personal: 5-hour window cap (90%) · resets 14:30"), the engines it runs on ("Its Stages run on Personal, standing in for Work."), and that its Usage estimate counts as usual; **Start past usage caps** starts it and toasts "<title> started.", and a refusal shows in the dialog.
- While the Office-wide limit or its Project limit holds it ([2.1](../2.1.5-planning-and-start.md#start-past-the-limit)), queued or not, **Start past the limit** (secondary, next step zone) follows the other Start buttons; disabled, with why on hover, while anything else holds it.
  - It asks first in a dialog, "Start <title> past the limit?", naming each limit it passes, one per line, such as "Office-wide limit reached (3)", and each Overlap not yet answered ("Overlap with “<title>”"); **Start past the limit** starts it at once, past the queue, and toasts "<title> started.", and a refusal shows in the dialog.
- Take out of the queue toasts "Taken out of the queue; it stays Ready."
- Start notes, a line each, in the control bar under its sentence, none with nothing to say:
  - "Overlap: “<title>” is in progress and expects to change some of the same files." (files icon);
  - what holds Start: the refusals and waits (lock icon);
  - "Start joins the queue: <waits>" (clock icon);
  - the Usage estimate line.
- A queued Task shows a **Queued** badge with "Place <n> · <reasons>" in the notes instead.
  - A reset a reason names is in the reader's time zone ([shell](shell.md), "an instant a text names"), and a Daily cap names the office's next midnight in local time ("It resets at 00:00" when the browser is on the office's clock).
- Ready's Needs you words: "Ready: start it when you want; nothing starts by itself."

## Planning actions

- **Plan with <Planner>** (map icon): on a Backlog Task; opens the Planner's planning Thread and switches to the Planner's tab, the Task staying in Backlog; once the Thread is open the button only switches to the tab; none while nobody holds Plans ([2.1.5](../2.1.5-planning-and-start.md#plan-with)).
- **Back to Backlog**: in the hold zone, secondary, on a Planning Task or a Ready one that hasn't started, but not a Ready Task The Office made for its own work; toast "<title> is back in Backlog: its Plan and Definition of Done are kept, not confirmed." ([2.1.5](../2.1.5-planning-and-start.md#back-to-backlog)).
- **Make a plan**: in Backlog, in the Planner's conversation tab, with the **Auto mode** switch; the Task moves to Planning and the Planner plans from the title and the Description at once, in the open Thread when there is one.
- The switch starts at the Task's effective Auto mode when the Task has its own switch or is in an Initiative, else at the remembered default; the choice made sets the Task's own switch (in an Initiative only when it differs from the Initiative's) and becomes the remembered default ([2.1.5](../2.1.5-planning-and-start.md#auto-mode)).
- On a board card the Backlog Task's Plan is an icon button "Plan", in the Task's effective Auto mode its tooltip names ([work-board.md](work-board.md)).
- A Task planning in Auto mode says so above the Planner's Thread: "Planning with <Planner>, in auto mode: once the plan is written, the Task is marked Ready without your Confirm."
- The Planner's move to Planning with `start_planning` follows the Task's Auto mode too.
- **Mark Ready** (check icon, primary): offered in Planning and in Backlog once a Pipeline is chosen and no Decision is open; disabled in Planning until then.
- With the Plan or the Definition of Done not confirmed, Mark Ready first asks in a small window "Mark <title> Ready?": it names what isn't written or confirmed, says "Marking it Ready confirms the Plan and the Definition of Done as they stand.", and its button is **Mark Ready anyway**.
- Rules: [2.1.5](../2.1.5-planning-and-start.md), [2.1.3](../2.1.3-tasks.md#mark-ready).

## Run controls

- **Pause** and **Stop**: while the Task is In progress or Waiting on you.
- Pause hint: "Hold the Task once the Agent's current turn ends, keeping the Stage's edits"; toast "Pausing once the Agent's current turn ends."
- Stop hint: "Interrupt the Agent now and discard the Stage's uncommitted edits"; toast "Stopped: the Stage's uncommitted edits are discarded."
- **Park…** (in Pause's split menu while In progress or Waiting on you; a button of its own on a Paused Task, where Pause isn't shown): opens the Park window; shown disabled with the reason where Park is refused ([2.4.5](../2.4.5-stopping-and-restarts.md#park-and-unpark)); toast "Parking once the Agent's current turn ends." (on a Paused Task: "Parked: its slot is free.").
- Park window: title "Park <title>?"; the optional field **Wait for Tasks**, one or several, with the Add window's "Find a Task by its title" search and its candidates (archived Tasks and those already waiting for it left out) as checkboxes; no candidates: "No other Task can hold it back: the rest are Done, Dropped, or already wait for it."; no match: "No Task's title has “<search>”."; button **Park the Task**.
  - A refusal, such as a pick that closes a cycle, shows in the window as "The Task can't be parked" with the reason; a redundant wait is left out and the window says which Task it already waits through.
  - Summary: "It waits for no Task: it stays parked until you unpark it." / "It waits for 1 Task. Once it's Done, it resumes by itself." / "It waits for <n> Tasks. Once each is Done, it resumes by itself."
- **Unpark** (play, primary, a split button): on a Parked Task; its menu keeps the ways back, **Restart from…** and **Start over**, and **Start past the limit**, **Start past usage caps** or **Take out of the queue** while its resume is queued; toast "Resumed." when nothing holds it, else the queue's own "<title> is queued, place <n>: <reasons>"; taking it out of the queue: "Taken out of the queue; it stays Parked." **Resume** isn't offered on a Parked Task.
- Dependencies stay editable while Parked ([2.4.5](../2.4.5-stopping-and-restarts.md#park-and-unpark)).
- History reads "Parked by <who>" (", waiting for “<title>”"), "Unparked by <who>" (": its resume is queued, place <n>" when it didn't start at once) and "Rejoined the queue: “<title>” is Done".
- **Resume** (play, primary, a split button): on a Paused Task; its label and hint say how the Task goes on (from the latest run, its Thread's context and whether a Decision is open); toast "Resumed."
- **Restart from…** and **Start over**: in Resume's split menu, on a Paused Task (a Parked one's too, in Unpark's), including one Stopped; an Agent's call to either is in Work › Gates and runs, ruled by its [Authority](../6-permissions-and-safety.md#authority) ([6](../6-permissions-and-safety.md#authority-by-role)), not [the user's alone](../6-permissions-and-safety.md#the-users-alone); while the fire alarm, a usage window or a paused Initiative holds the Task they are refused with the reason, as Pause and Stop are.
- Restart from… opens a window "Restart <title> from…" with a **Restart from** picker of every Stage of the Pipeline, later ones too, optional **Feedback**, and the button **Restart**; it says the held run ends and the Stage's uncommitted edits Pause kept are discarded; toast "Restarted from <Stage>."
- Start over opens "Start <title> over?" (Small): it says the held run ends, the Task goes back, not queued, and its earlier Stage runs stay as history; the button **Start over**.
- Radios **Start over to**: **To Ready**, the default, with "Its Plan, Definition of Done and Pipeline stay confirmed, to start again from its first Stage."; **To Backlog**, with "Its Plan, Definition of Done and Pipeline stay but go back to Not confirmed, to plan again, and its Stages edited for this Task are dropped."
- For a Task that had started, the checkbox **Reset the branch to <Target branch>**, checked, <Target branch> being the Task's Target branch.
- Toast "Started over: the Task is Ready.", or "Started over: the Task is in Backlog, to plan again."
- A Task whose Publish pushed its branch or opened a pull request can be started over, its reset unchecked and disabled: "Not reset: Its work has left the workstation, so its branch isn't reset: the next Publish pushes onto the same branch and pull request."
- After a Start over, the Pipeline's picker and **Edit for this Task** treat a Stage as started only for a run since it: the first Stage's person can be changed again.
- Rules: [2.4.5](../2.4.5-stopping-and-restarts.md#stop-and-pause), [Park and Unpark](../2.4.5-stopping-and-restarts.md#park-and-unpark), [Restart from](../2.4.5-stopping-and-restarts.md#restart-from), [Start over](../2.4.5-stopping-and-restarts.md#start-over).

## Reopen window

- "Reopen <title>?" (Small), button **Reopen the Task**, from the head or **More** on a Dropped Task.
- Radios **To Backlog** and **To Ready**; To Ready is disabled with the reason unless the Plan, Definition of Done and Pipeline are confirmed.
- For a Task that had started: the checkbox **Reset the branch to <base>**, checked, and the words that its earlier Stage runs stay as history; once Publish pushed, unchecked and disabled with "Not reset: …", as in Start over.
- It notes a closed GitHub issue is reopened, and that the Decisions the Drop closed stay closed.
- A refusal shows in the window ("The Task can't be reopened", with the reason); success toasts "Reopened to <Backlog|Ready>."
- Rules: [2.1.3](../2.1.3-tasks.md#reopen).

## Pipeline rail

- A section named "Pipeline · <name>" across the page, with the caption "<progress> · select a Stage for its history".
- Caption words: "Not started"; "At <Stage>: <state>"; "<n> of <m> Stages finished"; "All <n> Stages finished" once Done; in Planning "Starts once you confirm the Plan, the Definition of Done and the Pipeline".
- **Open diagram** (ghost button, before Edit for this Task): whenever the rail has Stages; opens the [Pipeline diagram](#pipeline-diagram).
- **Edit for this Task** (ghost button in its header): until the Task ends, never in Shaping.
- Until the Task has its own copy the rail shows the library Pipeline's Stages.
- The Stages stand in the order the walk first reached them in this start, then the Stages a Restart from… jumped over right after the Stage it left, then the Stages not reached yet, faint, in Pipeline order; before any run, in Pipeline order.
- The line is solid under the reached Stages and dashed under the rest.
- The current Stage, the one of the latest run while the Task isn't Done or Dropped, has a "Now" tag over its mark in its state's colour.
- A Stage with two rounds or more shows once, with "Round <n> of ≤<N>" (amber at the last), or "Round <n>" when nothing bounds it ([Rounds](#rounds)).
- Each Stage is a column with: its mark, its name (a button that opens the Stage history), its worker, its state words, its runs and tokens.
- Mark: the Stage kind by shape, its state by colour and icon (done check, failed x, waiting or paused pause, stopped square, skipped minus, not taken skip-forward); a running Stage's line is live.
- Worker: the Role's person, "You" at a Gate, the command for a Script Stage, or "<label> · nobody holds it" for a duty nobody holds.
- State words: Pending, Running, Waiting on you, Paused, Stopped, Done, Skipped, Not taken, Failed, with "· went back to <Stage>" when a route back sent the work back; "Waiting for a run environment" for a Script Stage whose command hasn't started.
- Runs words: "Not started", "Not run yet", "Not needed" (skipped), "Not run" (not taken), else the count and time ("so far" while running).
- When the Stages don't fit (150px a Stage at least) the rail scrolls sideways and keeps the current Stage in view.
- A Task whose Pipeline was removed from the library shows "Its Pipeline was removed from the library."
- A Publishing Task that waits shows "Waits for “<blocker>” before its next Stage." ([initiative-page.md](initiative-page.md#pipelines-block)).
- Rules: [2.3.1](../2.3.1-stages.md), [2.3.2](../2.3.2-flows.md).
- Phone: a Stage is 128px at least, the rail scrolls in its own box with each Stage snapping at its centre and the current Stage centred, with no scrollbar and an edge fade; **Open diagram** and **Edit for this Task** are 44px icon buttons.

## Timeline

- Not built yet. Drawn in [task-charts.html](../../design/task-charts.html); its rules are [2.1.8](../2.1.8-timeline.md).

### The strip

- At the foot of the Pipeline rail, once the Task has started: how long it took ("6 h 12 min", "1 h 52 min so far"), "Its Stages ran 50 min", the two longest waits with their kind, and "and 18 min more" for the rest.
- Under them, one thin bar to scale with every stretch, and **Open Timeline** (ghost button) at the end of the row.
- Loading: two lines of the block's loader. A failed read: "Couldn't read where its time went." with **Try again**. Not started: no strip.
- Phone: its parts stand one under another.

### The window

- An extra-large window, "Timeline: <Task>", with Maximize and Close; closing returns focus to Open Timeline.
- The [sentence](../2.1.8-timeline.md#totals-and-the-sentence), with the days and times it covers under it.
- Its switches: **Fold long waits** (when a wait is over an hour), **Show Planning** (when it was planned in The Office), **Show as a table**.
- After a Start over or a Reopen, a **Start** segmented control ("1 of 2 · 27 Dec 13:20"), the latest picked, with who started it over and when.
- The totals are the legend: one button per kind with its swatch, time and share; pressing one dims every other kind, pressing it again brings them back.
- The kinds differ by pattern as well as colour: Working plain, Retrying striped, Waiting on you with a dark foot, With a Consultant in upright lines, Queued a dashed outline, Paused in level lines, Planning dotted, No record a faint hatch.

### The lanes

- **The whole Task** first, then **In the queue**, then a lane per Stage in the order the walk reached them, each with its mark, its rounds and how long it ran.
- A bar wide enough prints its length; every bar has it in its tooltip and accessible name.
- The axis has round times, the day's name where a day begins, a line at each midnight and, while the Task runs, a **Now** line.
- Folded bars have two cuts and their length; under the chart: "Waits over an hour are folded and not to scale. A folded bar has two cuts and says how long it was."
- The chart is one tab stop: Left and Right go through the stretches, Home and End to the first and last.
- The longest stretch is picked at first; the picked one is ringed, its time shaded across every lane.

### The stretch's details

- A side panel, under the chart on a narrow page: the kind, "9 of 16" with Earlier and Later, how long, **When**, **Where** (the Stage and its round), what happened in a sentence, and "Also waiting on you" when a second reason held.
- One button: **Open run in Stage history**, **Open the Decision**, **Open the Consultation** or **Open the Planning Thread**; it closes the window and opens that on the Task page. A stretch in the queue has none.

### As a table, on a phone, and states

- **Show as a table**: From, What, Stage, Round, How long, Also.
- Phone: in place of the lanes, the thin bar and a list of the stretches in order under their days, a longer one taller; a press opens its details under it. Fold long waits isn't there, as the list isn't to scale.
- Loading: the block's loader. A failed read: "Couldn't read this Task's Timeline", "The Office didn't answer. The Task itself isn't affected." and **Try again**.
- An older Task: the note "Part of this one wasn't kept", with why.

## Rounds

- A round is one arrival of the walk at a Stage; a run resumed after a Decision, a Pause or a used-up window is the same round.
- N is 1 + the limits of the routes back spanning the Stage in Pipeline order, each its latest limit with the times allowed past it.
- "Round <n> of ≤<N>" when every spanning route back has a limit and n ≤ N; else "Round <n>".
- The Initiative page's track shows rounds the same way ([initiative-page.md](initiative-page.md#pipelines-block)).
- Rules: [2.3.2](../2.3.2-flows.md#a-routes-limit).

## Pipeline diagram

- An extra-large window of one height, "Pipeline diagram: <Pipeline>", opened by Open diagram, with Maximize.
- Under the head: the rail's caption, the Publishing wait, "Started over by <user>. The earlier start's <n> runs stay in each Stage's history." after a Start over, and a legend of the Stage states and the lines.
- The Pipeline's flow, read-only, drawn in this browser's Route drawing ([pipeline-flow-editor.md](pipeline-flow-editor.md#route-drawing)), with the editor's canvas tools, without Full screen, filling the window's height; a scroll zooms around the pointer, and a sideways or Shift + scroll moves the view ([Moving and zooming](pipeline-flow-editor.md#moving-and-zooming)).
- Before the Task has its own copy, the library Pipeline's Stages and End position, all Pending.
- Each Stage shows its state by its mark, its edge and its words (done, running, waiting on you, failed, pending, not taken); the current one is ringed; a Stage with rounds shows its round.
- A route the walk followed in this start is drawn heavy with its count ("3×", "2 of ≤3"); one out of a Stage that ran and isn't current that it didn't follow, or touching a Not taken or Skipped Stage, is dimmed.
- Pressing a Stage shows it in the side panel: its worker, state, rounds, its runs with the route each left by, and Open Stage history, which closes the window and opens the Stage history; pressing a route picks nothing.
- The walk, under it: every run of this start in order, "<Stage> · Round <n>" with the route it left by in Stage history's words; a step picks its Stage; before any run, "The walk starts when the Task starts."
- Closing returns focus to Open diagram.

## Pipeline not chosen

- A Task with no Pipeline shows a dashed rail "Pipeline · Not chosen yet" with no Stages, and the proposal when there is one.
- In Backlog the rail has **Choose a Pipeline** (primary, centred on the rail), which opens "Choose a Pipeline for <Task>" (see Edit for this Task).

## Pipeline proposal

- At the rail's foot, a row that wraps: the badge "Proposed by <Planner>", the Pipeline's name ("(the one it follows)" when it is the current one) and the reason.
- **Use <name>**, or **Confirm** when it is the current one; **Keep <current>** (none for a Task with no Pipeline); and an **Another Pipeline…** picker for the rest.
- A proposed Pipeline that can't be chosen can't be taken: Use or Confirm is disabled with why, and an alert "<name> can't be taken" says why.
- A refusal shows as "The Pipeline wasn't set".
- Each choice ends the proposal.

## Broken Pipeline flag

- A Task that hasn't started, on a Project Pipeline that was Broken before The Office updated and isn't saved since, with no Stages edited for it, can't start ([2.3.5](../2.3.5-library.md#the-move-to-routes-back-and-publish-stages)).
- At the rail's foot, before the proposal, a warning "<name> was Broken before The Office updated" with why, "The Task can't start until it is saved in <Project>'s Pipelines, or another Pipeline is chosen for it.", and **Choose another Pipeline**, which opens Edit for this Task.
- Rules: [2.3.5](../2.3.5-library.md).

## Edit for this Task

- Window "Stages of <Task>" (one height, large); for a Task with no Pipeline "Choose a Pipeline for <Task>".
- It edits the Task's own copy of the Stages and the Pipeline swap before Start, both a draft until **Save for this Task**.
- Each Stage with a run is locked, with its state's words.
- Script Stages are offered the Project's commands, never Publish; a Publish Stage is a kind of its own in Add a Stage ([pipeline-flow-editor.md](pipeline-flow-editor.md#stage-templates)).
- A swap or an edit naming a command the Project lacks is refused by the service, shown as an alert.
- With no Pipeline chosen yet, the picker opens on the default for the Task's Kind, its Stages shown, so one press of Save chooses it; it is listed first and badged "Default for Features", "Default for Bugs" or "Default for Chores" ("Project default" when the Kind has none of its own, [2.1.1](../2.1.1-projects.md#project-settings)), then the Project's own Pipelines and the office-wide ones; one that can't be chosen (a Project Pipeline the move left from a Broken one, not saved since, [2.3.5](../2.3.5-library.md#the-move-to-routes-back-and-publish-stages)) is listed with why and never chosen, and with none to open on Save is disabled with "Choose a Pipeline first."; Save sets the Pipeline, then saves the Stages if edited.

## Stage history

- A large window opened by pressing a Stage on the rail, or Open Stage history in the [Pipeline diagram](#pipeline-diagram).
- Title: "Stage history: <Stage>", the worker, a badge with the state, and the hint "← → Stages".
- Under the title: the Pipeline in small, in the rail's order, to move between Stages, then a line saying what the Stage is for and who works it.
- Left: the runs, newest first, as buttons "Run <n>" with an outcome badge, a "Briefed with what failed" mark when it carried a failure, then time, tokens, the engine ("Stand-in for <engine>" when it ran on a Stand-in Engine) and a gist.
- Right: the run picked; it stays picked while the window is open.
- An ended run names the route it followed, with its count: "Went on to Review", "Went back to Implement (2 of at most 3)", or "Went to End".
- An Agent's choice shows with its reason: "Chose Review: the change touches what the user sees"; a Publish Stage's result with what shipped: "Published: pull request #212 opened", "Conflict with main in 3 files".
- A Stage Skipped by a restart shows Skipped, with "Not needed" on the rail.
- A run the user's Restart from… held reads "Restarted from <Stage> by <user>" with its feedback, and the run the restart ran shows the feedback as well; a Script Stage keeps it on its run.
- A Start over shows "Started over by <user>" (with "Branch reset to <base>, old head kept as <ref>" when it reset) and a divider "Earlier start" before the runs of an earlier start, which are history only ([2.4.5](../2.4.5-stopping-and-restarts.md#start-over)).
- A Stage with no runs says "Runs once the Task starts." (not started) or "Hasn't run yet."
- ← and → move to the previous or next Stage in the rail's order, heard on the document, unless a field is typed in or an Attachment viewer is over the window.
- Closing returns focus to the Stage on the rail.
- Open state: kept in the page, not the address, unless `taskThread` names a run id (as a Decision's "in Implement, run 6" does) or a Stage's Thread with no `decision`, which opens at the latest run and clears from the address as it closes.
- A link leading elsewhere, or the way to a Decision's card, closes it.
- The Initiative page opens the same window for a Publishing Task's Stage ([initiative-page.md](initiative-page.md#pipelines-block)).
- Phone: Stage history is a full-screen window with no ←→ hint; Back closes it.

## Run details

- The head names the model and the engine the session ran on, with a "Stand-in for <engine>" badge whose hover says why.
- A run opens on **Summary** (ended) or **Thread** (running); a third tab **Sub-agents and processes** with its count shows only for a run whose Thread had any.
- The Summary says each move to a Stand-in Engine on a line of its own, such as "Claude Code's 5-hour window was used up until 14:00, so the Stage went on on Claude Code 2".
- A run held by a used-up window whose context is over Settings › Engines' ask-above size says it waits for the user's choice of the Stand-in Engine or the reset.
- A Handover note in the Thread shows its first lines and "Read it in full", which opens the Summary of the run that kept it, in whichever Stage.
- A Project command's run shows its outcome and each command's line, result, duration and output (the last 64 KB).
- A running Script Stage's run shows what its install, command and re-run print as they print it, as a test instance's Log does: a "Streaming" live dot, a **Follow** switch that keeps the newest line in view until the reader scrolls up, "Nothing written yet." while it is empty. When the run ends it shows each command's line, result, duration and output as above ([2.3.1](../2.3.1-stages.md#a-script-stages-live-output)).
- An ended Stage's Thread keeps the run's last context reading in the row above it ("Ended at 132k of 200k"; [2.5](../2.5-context-policy.md)).
- A Gate's run links to Needs you and shows its Attachments of every kind.
- The Thread follows live (it leaves a reader who scrolled up be), has a **Details** switch, and while the Stage runs takes a message at the next safe point; the draft is kept as the tab or run changes; a closed Thread says why.
- The Thread view: [thread.md](thread.md).
- Rules: [2.9.3](../2.9.3-streaming-and-ui.md), [5.4.6](../5.4.6-stand-in-engines-and-usage-windows.md).

## Needs you card

- First in the record column, a section "Needs you" with a count badge, a summary ("<n> Decisions · a Gate · a Stand-in Engine choice · <n> waiting on a Consultant") and the items.
- Items: the Task's unanswered Decisions, the Gate it waits at, and, while the Task is Paused by a used-up usage window and a Stage waits for the user's choice, The Office's Stand-in choice for this Task.
- Decisions are answered in place with the Decision card ([decision-card.md](decision-card.md)); each has a place link "in <Stage>, run <n> · <time>" to the Stage history, "in <Person>'s Thread · <time>" (opens the conversation), or "in the Initiative's planning Thread · <time>" (to the Initiative page's Thread, `?initiativeThread=`).
- Decisions the Planner opened in the Initiative's planning Thread show here too, answerable while the Planner works.
- A Decision with a Consultant is shown and not counted.
- The count is the Decisions waiting on the user, plus the Gate, plus the Stand-in choice.
- A `?decision=` link lands on its card; only this card carries the element id.
- While the card is out of view, a slim bar "Needs you" with the count, the first question and **Show** takes its place, sticky at both edges of the record column.
- With nothing waiting the card says where the Task stands: "Nothing needs you right now. You'll see it here first."; "Nothing needs you: this Task is Done."; "This Task was dropped."; Ready's line (see Start and the queue) with the Usage estimate unless queued; in Shaping "Waiting for its Initiative to be confirmed: it can't be planned or started until then." with a link to the Initiative.
- A Dropped Task's card says it was dropped over anything left open.
- Rules: [2.4.2](../2.4.2-decisions.md), [2.4.3](../2.4.3-consultations.md).

## Before Ready

- Shown under any Decision on the Needs you card, in Planning, and in Backlog once the Plan or the Definition of Done is written.
- A read-only checklist (list-checks icon, title **Before Ready**): one line per condition, a check when met.
- Each unmet line says where it is settled and links there:
  - Plan: "Write it" or "Confirm it" "on the Plan" (shows Overview, opens the block and scrolls to it);
  - Definition of Done: the same, "on the Definition of Done";
  - Pipeline: "<Planner> proposes <name> · confirm it on the rail", "Choose a Pipeline on the rail", ending ": <name> is the default for <Bugs|Features|Chores>" when the Task's Kind has a default of its own (Backlog), "<Planner> proposes one while planning", or, for a current or proposed Pipeline that can't be chosen, "<name>, which was Broken before The Office updated · choose another on the rail" ("<Planner> proposes <name>, which …" when proposed; [Broken Pipeline flag](#broken-pipeline-flag));
  - Decisions: "<n> open, in Needs you".

## Gate

- A waiting Gate shows in Needs you as the Gate card ("Gate · <name>"): what it waits for, a line of its facts (files changed, tests, Definition of Done) and the buttons **Continue** (or **Continue and publish anyway** while Definition of Done statements are still to meet) and **Show details**.
- At the Gate that is the Definition of Done check, the card and the window list the statements still to meet under "Not reported met" and, apart, the user's own under "Yours to check once it is done", an Out of reach one with "Out of reach: <why>".
- In Auto mode ([2.3.3](../2.3.3-gates-and-checks.md#gates-in-auto-mode)) the Gate card adds lines: "In Auto mode, <Name> decides here in your place"; "<Reviewer> worked a Stage of this Task, so it passed to <Name>" for each person passed over; and "Nobody could decide in your place: <reasons>" when none could, as the Gate then waits on you. Your own Continue or Send back works at any time and closes the Decision. While it is put to a person, Needs you shows no Gate card for it.
- **Ready to publish**: a Routine's Task that waits before publishing shows this card, with a Gate's facts, statements, **Show details** and window ([2.20](../2.20-routines.md#the-wait-before-publishing)):
  - its actions are **Publish**, **Send back with notes…** and **Drop**;
  - it is never put to a person, so it shows here in Auto mode too.
  - the Pipeline rail shows it as a Gate of that name before the Publish Stage, while it waits and once passed.
- Show details opens the large Gate window: the four facts (Files changed, Lines, Tests, Definition of Done), the statements as the card lists them, the Attachments of this round, and in the bar **Continue**, **Open Changes**, **Continue with notes…** (when an Agent Stage follows), **Send back with notes…** (when targets exist) and **Drop**.
- Continue with notes and Send back (fields "Send back to", "Your feedback") and Drop's confirmation, which holds the same Reason as the Drop window (see Task menu), are steps over the window; their buttons stay disabled until the notes are written ("Write your notes first", "Write your feedback first").
- On a phone the Gate window is full screen:
  - the bar is **Continue** (widest), **More actions** and **Close**;
  - More actions holds **Open Changes**, **Continue with notes…** (when an Agent Stage follows), **Send back with notes…** (when targets exist) and **Drop**, in danger;
  - **Back** or **Cancel** on a step returns to the Gate;
  - the Gate card's buttons are at least 44px high and its facts show two by two ([4.1 Phone](../4.1-ui-rules.md#phone)).
- A refusal shows as "The Task didn't continue" or "The work wasn't sent back".
- An Attachment shows on the Gate when no earlier Gate run of the Task showed it.
- Open Changes closes the window and shows the Changes tab.
- Rules: [2.3.3](../2.3.3-gates-and-checks.md).

## Record tabs

- Tabs **Overview**, **Changes** (count of changed files), **Attachments** (count), **Engine**; kept in the address as `recordTab`.
- Phone: the tabs are 44px high, scroll as a row and snap; the selected tab scrolls into view without moving the page.

## Overview

- Blocks, top to bottom: **Description**, **Plan**, **Definition of Done**, **Check yourself** (a Done Task with a list), **Commit message**, **Devices**, **History**.
- Each is a fold remembered per Task in this browser; a folded body stays mounted, so an editor keeps what was typed, and **Edit** opens the fold first.
- Open at the start: Description always; Plan and Definition of Done in Planning; Check yourself; Commit message and History folded.
- Each fold's header has an icon, title, a summary line while folded, and its actions.
- Phone: a fold's header is at least 52px: the title, then its summary under it while folded; side buttons are 44px.

### Description

- The user's words, in Markdown; summary: its first line (or "None"), plus a dependencies summary.
- **Edit** until Start: editor labelled "Description" with the hint "What you want, in your own words, in Markdown; type @ to mention a Task, Initiative, Decision or Idea. The title alone is enough to plan from."
- Empty: "None: the title is all there is."
- A refusal shows as "The Description wasn't saved".
- Sections below the text: Bug, GitHub issue, CI failure, Dependencies, Caused bugs, Duplicates, Found while working on, Conflict resolution, Initiative, Auto mode, Publishes into, Origin.
- Rules: [2.1.3](../2.1.3-tasks.md#description).

### Auto mode

- Section "Auto mode" in the Description, after Initiative, for every Task, an Off-board Task too.
- In an Initiative, a choice of three: **Follow the Initiative (On)** or **Follow the Initiative (Off)**, naming its value, **On** and **Off**.
- In no Initiative, an **On**/**Off** switch.
- A line names where the value comes from: "On: set on this Task.", "Off: from its Initiative." or "Off: no Initiative and no switch on this Task."
- Each change saves at once with a toast ("Auto mode is on for <title>." / "Auto mode is off for <title>." / "<title> follows its Initiative's Auto mode."); a refusal shows as "Auto mode wasn't changed" with the reason.
- Read-only once Done or Dropped; the line stays.
- Rules: [2.1.3](../2.1.3-tasks.md#a-tasks-auto-mode).

### Bug

- Section "Bug" (bug glyph), only on a Bug; another Kind keeps its rows hidden ([2.1.3](../2.1.3-tasks.md#bug-details)).
- **Caused by**: the Task, linked with its Kind, Project and state badge, or "Not known"; **Add what caused it** opens "What caused it?", the Task picker of Dependencies' Add listing Done and archived Tasks too and never this one ("There is no other Task to pick."); a remove button "Remove what caused it"; a refusal shows as "It can't be what caused it".
- **Found in version**: the version or "Not known"; **Add the version** or **Change** opens a searchable select of the Project's `v*` tags, newest first, and takes typed words as free text up to 64 characters (placeholder "A release tag, or your own words", or "The version, in words" with no tags); a remove button "Remove the version"; a refusal shows as "The version wasn't saved".
- Until Done or Dropped it is editable; then read-only, its empty rows hidden.

### GitHub issue

- Section "GitHub issue" (github icon), only on a Task made from an issue ([2.1.1](../2.1.1-projects.md#github-issues)).
- One line: the issue's state icon (open or closed), "#<n> <title>" linking to GitHub, "opened by <login>" linking to its author, "· imported by <user, or The Office>, <when>".
- Closed on GitHub, while the Task hasn't started: an info alert "Closed on GitHub, <when>" with "The issue was closed before this Task started. Nothing changes here: check whether the Task is still needed, or drop it."; once it has started, a muted line "Closed on GitHub, <when>".
- A write-back GitHub refused shows its problem in a muted line until it succeeds or stops being tried.

### CI failure

- Section "CI failure" (activity icon), only on a Task a failed CI run opened ([2.1.1](../2.1.1-projects.md#ci-failure-tasks)).
- When the Planner reported it isn't the code's, a warning alert **Not the code's** with the reason and "What to do: <what to do>".
- **Workflow**: its name, as plain text.
- **Passed since**: "Run #<n> passed, <when>" (success), or "No run has passed since".
- The failed runs, a row each: "Opened for" on the first and "Joined by" on each later one, then "#<n>" linking to the run on the code host in a new tab, "attempt <n>" from the second attempt, the branch, the first 7 characters of the commit and when it was recorded.
- Under each run its failed jobs, as "<job>: <failed steps>", or "The code host didn't say which jobs failed."
- It follows `ci-runs.changed`.

### Dependencies

- Section "Dependencies": "Must be Done first" (the blockers, each a link with its Project, title and state badge) and "Waiting for this Task".
- Before the Task starts: **Add** and a remove button "Stop waiting for <title>" per blocker; once started the section shows only with something to show.
- Empty: "It waits for no Task, and none waits for it."
- **Add** opens "What must be Done first?": a "Find a Task" search ("Find a Task by its title"), radios of candidates (archived Tasks left out), button **Add**; no candidates: "No other Task can hold it back: the rest are Done, Dropped, or already wait for it."; no match: "No Task's title has “<search>”."
- A refusal shows as "It can't wait for that Task".
- Rules: [2.1.3](../2.1.3-tasks.md#dependencies).

### Caused bugs and Duplicates

- Section "Caused bugs": the Bugs whose Caused by names this Task, each linked with its state.
- Section "Duplicates": the Tasks dropped as duplicates of this one.
- Each shows only with something to show.

### Found while working on

- Section "Found while working on", on a Task of any Kind that has one: the Task it was found while working on, linked with its Kind, Project and state badge; never changed, so never editable ([2.1.3](../2.1.3-tasks.md#found-while-working-on)).
- A Task with none shows no section.
- On a finding's Task ([2.20](../2.20-routines.md#findings)), under the Task:
  - "Found by Routine <title>, run 13", linking to the Routine;
  - "Found again by run 13", a line for each later run that found it again;
  - **Came back**: the Done Task the same finding had before, linked.

### Conflict resolution

- Section "Conflict resolution", on a Task that has Conflict resolution Tasks: "Conflicts resolved by: <Task (state)>".
- On a Conflict resolution Task: "Resolves the conflicts of: <Task (state)>".
- The Task is made from Work › Pull requests' **Resolve conflicts** ([pull-requests.md](pull-requests.md)).

### Initiative

- Section "Initiative": the Initiative the Task is in, linked, with its state badge and **Take out**; or, for a Task in none, "In no Initiative. Add it to one being shaped or active, before it starts." with **Add to an Initiative**.
- Both only before the Task starts and never for a Task The Office made; once it can't change, only the Initiative it is in shows.
- Add to an Initiative: window of the same name, a searchable "Initiative" select ("Find an Initiative", "No Initiative matches") of Shaping (Task in Backlog only) or active ones; a hint says what joining does to its state; button **Add to the Initiative**; toast "<title> is in <Initiative> now."
- Take out: "Take <title> out of <Initiative>?" with a danger button **Take out**; it says what happens to its state ("It goes to Backlog.", "It stays in <state>.", planned-in-Initiative cases) and "What it waits for stays."; toast "<title> is out of <Initiative>, in <state>."
- Rules: [2.1.3](../2.1.3-tasks.md#joining-and-leaving-an-initiative).

### Publishes into

- Section "Publishes into", beside Initiative: a picker of the Task's Target branch, the Project's base branch (default) and any other local or remote branch, one entry per name, a local-only one marked "Only on this workstation".
- The page and **Change** use the branches the repository already has (`GET /tasks/:id/target-branches`), so a slow or unreachable remote never holds up the page.
- **Change** opens the picker at once with those branches and fetches the remote once (`?fetch=1`), with "Fetching branches…" meanwhile; the branches it finds join the list, and the choice made is kept. Task events don't fetch again.
- A failed fetch shows a warning with the reason, or "The branches can't be fetched" with the service's words; the branches already listed stay usable.
- Editable until Start (Backlog, Planning, Ready); after it, read-only.
- For a Task made in an Initiative with a branch in its Project it is read-only: "The Initiative decides it."
- A refused change toasts "The Target branch wasn't changed" with the reason (uncommitted changes in the worktree).
- While the Task is in Auto mode, its Project publishes by pull request and it doesn't land on its Initiative's branch (which merges anyway), a quiet line under the picker: "Auto mode: Publish merges into <branch>, with no pull request" ([2.3.4](../2.3.4-publish.md#publish-in-auto-mode)).
- Rules: [2.1.3](../2.1.3-tasks.md#target-branch).

### Origin

- Section "Origin": the Idea it was shaped from (linked to Work › Ideas, with its Project chip and "captured <day and time>", then its notes), and one line per Project move "Moved from <A> to <B> · <time>".
- Absent when there is neither.

### Plan

- Markdown text, then "Files to change" (paths in `code`), then "The Planner expects the whole Pipeline to use about <n> tokens." when it has an estimate.
- Header: **Confirmed** or **Not confirmed** with **Confirm** (Backlog and Planning only), and **Edit** (Backlog, Planning, Ready; never Shaping).
- Summary: "No Plan yet", or its first line with "· <n> files".
- Editor: "Plan" ("How the Task will be implemented, in Markdown.") and "Files to change" ("One path per line, from the repository's root; a folder covers the files under it."), **Save**, **Cancel**.
- Saving a change leaves it unconfirmed.
- While the Task is Ready, a line beside Save says: "Saving a change moves this Task back to Planning, to confirm and mark Ready again." (Backlog for one never planned; "takes this Task out of the queue and moves it" while queued).
- Empty: "No Plan yet." with "Make a plan with <Planner> from the conversation, or write it yourself." (Backlog), "<Planner> proposes it while planning, or write it yourself." or, in Shaping, "It is written once the Initiative is confirmed."
- Refusals: "The Plan wasn't saved", "The Plan wasn't confirmed".
- Rules: [2.1.5](../2.1.5-planning-and-start.md#plan-and-definition-of-done).

### Commit message

- The message of the one commit Publish lands the Task as, in monospace.
- Summary: its subject; "Default · <subject>" while none is written; "Published · <subject>".
- **Edit** until Publish lands it or the Task is Done or Dropped; hint "The message of the one commit Publish lands the Task as: a subject line, a blank line, then the body. Leave it empty for the default."
- None written: "None written: Publish uses the Task's title with a short summary below it."
- Once landed: "Published as one commit."
- Refusal: "The commit message wasn't saved".
- Rules: [2.1.3](../2.1.3-tasks.md#commit-message), [2.3.4](../2.3.4-publish.md).

### Definition of Done

- A list of statements, one per line in its editor ("One statement per line: what must be true when the Task is done.").
- Before Start: **Confirmed** / **Not confirmed** with **Confirm**, and **Edit**; summary "<n> statements · not confirmed yet".
- From Start on: the badge "<n> / <m>" or "All Reported met", and the summary "<n> of <m> Reported met", with "· <k> yours to check" when some are; the user's own statements count in neither number. It is read from the Task's Stages, never worked out here.
- From Start on each of the user's own statements is marked **Yours to check**, an Out of reach one with "Out of reach: <why>" under it; when all are the user's, the badge and the summary read "Yours to check".
- Empty: "Not written yet." with "<Planner> proposes it while planning, or write it yourself; a Task can't be Ready without one."
  - On a [Publishing Task](../2.1.4-initiatives.md#publishing-tasks): "None: the Initiative's Done Tasks in this Project have none.", summary "None".
- Refusals: "The Definition of Done wasn't saved", "The Definition of Done wasn't confirmed".

### Check yourself

- Only on a Done Task, archived or not, that has a list; nothing shows without one.
- Badge, and the summary while folded: "<n> of <m> checked".
- Each row: a tick box, the statement, **Not reported met** where it applies, "Out of reach: <why>", "Checked by <you|name>, <when>" once ticked, and **Open a Bug Task** (secondary), or the Bug's link once one was opened.
- Toast once a Bug is opened: "Bug Task opened in Backlog."
- Refusals: "The Check yourself list wasn't read", "The tick wasn't saved", "The Bug Task wasn't opened".
- Rules: [2.1.3](../2.1.3-tasks.md#check-yourself).

### Devices

- The Devices section (plug icon), shown only while the Project's Run environment is On and its Connected devices are switched on ([Feature switches](../2.1.1-projects.md#feature-switches)); open at the start while the Task has a device not Disconnected.
- Summary: "<n> connected", or "None connected".
- A list, one row per device not Disconnected: its name, a badge for its kind (**Android phone over USB**, **Serial board over USB**, **Android phone over wireless debugging**), its state (**Connecting**, **Connected**, **Waiting for the run environment**), "connected by <user> · <when>" (<user> reads "you" for yourself), its endpoint in monospace once Connected (`127.0.0.1:<port>` for an Android phone over USB, the serial path such as `/dev/ttyACM0` for a serial board, then " · " and its RFC 2217 address such as `rfc2217://127.0.0.1:2217`), for a serial board "<baud> baud · round trip <n> ms" once each is known, and **Disconnect**.
- An Android phone over USB's endpoint reads "adb serial 127.0.0.1:<port>", as `adb devices` lists it.
- An Android phone over wireless debugging's name is its IP address until adb connects, then its model; its endpoint reads "adb serial <address>:<port>".
- While a phone waits for the user to let adb in, its row says "Allow USB debugging on the phone, and tick Always allow from this computer."; the line goes once the phone lets adb in.
- Below it, a fold "Disconnected" lists the Task's earlier devices with why and "disconnected <when>", each as [2.13](../2.13-connected-devices.md#states) names it.
- **Connect a device** is a menu: the USB kinds this build has a way to reach in the browser, each opening the browser's own device picker (an Android phone with WebUSB, a serial board with Web Serial), then a divider and **Pair over wireless debugging**.
  - Its USB choices: **Android phone over USB** (WebUSB) and **Serial board over USB** (Web Serial) in this build.
  - A choice this browser can't reach is greyed, with why under its name: "Needs Chrome or Edge" (no WebUSB, or no Web Serial), or "Needs The Office over HTTPS or localhost" (the page isn't a secure one).
  - While the phone picker is open, and after it closed with no phone picked, the section says "Don't see the phone? Turn on USB debugging in Developer options."
  - A serial board the browser can't open shows "This board is open in another tab or program."
  - The note "Keep this tab open: closing it disconnects the device."
- **Pair over wireless debugging** is never greyed: it works in every browser.
  - It opens the window **Pair over wireless debugging**, with the fields, each with its hint:
    - **IP address** (placeholder "192.168.1.20"; hint "From the phone's Wireless debugging screen, under IP address & Port.");
    - **Port** ("The number after the colon on the same screen.");
    - **Pairing port** ("From Wireless debugging › Pair device with pairing code: the number after the colon there.");
    - **Pairing code** ("From the phone's Wireless debugging › Pair device with pairing code. Used once, never kept.").
  - The note "Pairing starts the Task's run environment.", and the button **Pair**.
  - Each field is checked before sending, its words under it: "Enter the phone's IP address.", "Enter an IPv4 or IPv6 address, such as 192.168.1.20.", "Enter the port.", "A port is a number from 1 to 65535.", "Enter the pairing code.", "The pairing code is 6 digits."
  - **Pair** empties the Pairing code field as it sends, since a code works once.
  - Once the record is made the window closes with the toast "Pairing with the phone at <address>…"; its row shows Connecting while adb pairs, then Connected, or it moves to the Disconnected fold as error with adb's words.
  - A refusal shows in the window as the service words it (**The device wasn't connected**), the phone named "The phone at <address>": among them an address the run environment can't reach (loopback, unspecified, multicast, link-local, [6](../6-permissions-and-safety.md#connected-devices)), and a phone this Task holds already, Waiting, which is Disconnected before it is paired again.
- **Use a Project device**, beside Connect a device, is a menu of the Project's devices ([project-page.md](project-page.md#devices)), each with its name, its kind badge and its state at rest:
  - a device at rest is a choice; picking one connects it to this Task's run environment with no pairing ([2.13](../2.13-connected-devices.md#lent-to-a-task)), with the toast "<name> connected.";
  - a device in use elsewhere is listed disabled, naming its holder: "In use by <the Task's title | the Action run or test instance>";
  - a device over USB opens without the browser's picker when this browser allowed it before, else the picker opens; its choice is greyed in a browser without WebUSB or Web Serial, as Connect a device's are, and the note "Keep this tab open: closing it disconnects the device." applies;
  - a device picked there that isn't it is let go of and refused, under the section: "<name> isn't plugged into this computer, or the browser can't open it.";
  - with no Project devices: "<Project> has no devices yet." with a link "Add one under Devices".
- A lent device's row says "From <Project>'s devices", the Project's Devices section linked; its **Disconnect** gives it back to the Project, at rest again, with the toast "<name> given back to <Project>'s devices."
- A phone over wireless debugging that didn't answer at a run environment's start shows in the Disconnected fold as "device unplugged: The phone didn't answer at <address>:<port>; pair it again."
- An Android phone over USB whose run environment has no adb ends Disconnected as error; its why in the Disconnected fold reads "error: adb isn't in this Project's run environment. Add Android's platform-tools to .devcontainer, then try again.", with no warning above the list and no link.
- A serial board's notices ([2.13](../2.13-connected-devices.md#notices)) show on its row, one line each, in the warning tone unless said:
  - slow round trip: "Uploads will be slow: each step waits <n> ms for the round trip.";
  - no answer after a reset: "The board didn't answer after its reset; its bootloader may not wait for the <n> ms round trip. Press its reset button as the upload starts.";
  - 1200-baud touch: "This board resets into a new USB device to upload (1200-baud touch, as Leonardo and Micro do); that isn't carried through the browser.";
  - esptool's sync unanswered: "Use --port rfc2217://127.0.0.1:<port> for esptool's automatic reset, or hold BOOT, tap reset and upload with --before no_reset.", with the board's own RFC 2217 address; without one, "esptool's automatic reset isn't carried on this port. Hold BOOT, tap reset, and upload with --before no_reset.";
  - board busy: "The board is busy: one tool at a time can have it open, at <path> or at <rfc2217 address>. Close the other one first.";
  - no upload tool, in the info tone: "Neither avrdude nor arduino-cli is in the run environment's image; add the Project's upload tool to .devcontainer."
  - Before the round trip is measured, the words leave out "<n> ms".
- A device already connected to another Task is refused with "<device> is connected to <Task>. Disconnect it there first.", the Task linked.
- Toasts "<name> connected.", "<name> disconnected."; a refusal shows under the section as the service words it (**The device wasn't connected**).
- The browser's own refusals of an Android phone show the same way:
  - interface claimed elsewhere: "The phone is in use by adb on this computer (Android Studio or adb). Run adb kill-server, then connect again.";
  - no serial number: "The phone reports no serial number, so The Office can't tell it from another phone.";
  - no ADB interface: "The phone doesn't offer USB debugging. Turn on USB debugging in Developer options, then connect again.";
  - the system denied access: "This computer didn't let the browser open the phone.", then on Linux a udev rule for the phone's vendor id (`SUBSYSTEM=="usb", ATTR{idVendor}=="<vid>", MODE="0660", GROUP="plugdev"` in `/etc/udev/rules.d/51-android.rules`, in the plugdev group), on Windows the WinUSB driver (the Google USB Driver, or the phone maker's), both elsewhere, and "Then unplug the phone and connect again."
- Rules: [2.13](../2.13-connected-devices.md).

### The Android emulator

- Its rules are [2.13.1](../2.13.1-android-emulator.md). Not built yet, and drawn in [android-emulator.html](../../design/android-emulator.html): Waiting for a turn with Leave the line, when it was used and the warning before it shuts down, Watch the screen with the screen itself, and an Agent's recordings.
- **Start an Android emulator** is the last choice of [Connect a device](#devices), after a divider, "A clean Android phone, run on the workstation for this Task." under its name. It works in every browser and needs no tab kept open.
  - It is greyed, with why in place of that line: "Reading what the workstation has…" for a moment, "This Task has one.", "The fire alarm is on.", or what the workstation lacks, its first sentence ([2.13.1](../2.13.1-android-emulator.md#what-is-missing)).
- A refused start shows under the list, titled **The Android emulator wasn't started**: until turns are built, "An Android emulator already runs for the Task «<title>», and only one runs at a time.", the Task linked, or what the workstation lacks, whole.
- The note "Keep this tab open: closing it disconnects the device." isn't shown while an emulator is the only device.
- One an Agent started shows the same row, live, with nothing to press first.
- Its row, first in the list, has its Android version as its name ("API 37.2 · Google APIs"), the badge **Android emulator** and its state:
  - **Waiting for a turn** (warning): "2nd in line. In use by <the Tasks that hold the emulators, linked>.", with a link **Android emulators at once** to [Settings](settings.md#at-once); or "Waiting for memory: it needs 6 GB free, and 3.2 GB is." or "Waiting for disk: it needs 8 GB free, and 5 GB is."; under the fire alarm "Waits for the all clear.";
  - **Starting** (info, with the loader): "Android is booting, which takes about a minute.";
  - **Connected** (success): "adb serial 127.0.0.1:<port>", then "Used <when>" or "Not used yet";
  - **Waiting for the run environment** (warning): "Android is running. Commands reach it once the Task's run environment starts."
- Under each state "started by <user | person, by Role> · <when>"; while it waits, "asked for by".
- In its last 5 minutes unused, a warning line: "Shuts down at <time> unless a command uses it. Watching isn't use."
- At the row's end:
  - **Watch the screen** (eye icon), from Connected on; it opens the screen under the row and becomes **Hide the screen**;
  - **Shut down**, or **Leave the line** while it waits. Neither asks first: a new one starts clean in about a minute. Toasts "Android emulator shut down." and "Out of the line."
- **The screen**, under the row while watched:
  - the phone's screen, 270 × 600, or turned with it, no wider than the section; it takes no click and no key, and the pointer over it stays an arrow;
  - beside it, under it on a phone: "Showing the screen as it changes." with a green dot, "To watch only: the Agent's commands work it.", and **What the app reaches**: "The internet, and this Task's run environment. Not the workstation, and not your network.";
  - before the first picture: the block loader "Waiting for the screen…";
  - with the connection lost: the last picture dimmed, "The screen stopped coming. Trying again…";
  - while an Agent records: a red dot and "Recording, 0:12".
  - It is closed again when the page is opened anew, and nothing is read while it is closed.
- The section's summary says what a user would open it for: "Android emulator 2nd in line", "Android emulator starting", else "<n> connected".
- In the Disconnected fold it reads as [2.13.1](../2.13.1-android-emulator.md#states) names its ends: "shut down by <user>", "not used for 15 minutes", "Task parked", "The Office restarted", "error: Android didn't start within 3 minutes."
- The Agent's screenshots and recordings are the Stage's Attachments, in the Attachments tab by round and on a Gate's card. A recording's thumbnail has a play mark and its length; it plays in the viewer, with the browser's own controls and no sound.

### History

- A fold "History" (history icon), last, starting folded.
- Summary: "Nothing yet", or "<n> changes · last <when>".
- One row per entry, oldest first: "Created in Backlog by …", "Moved from Ready to Planning by …", "Moved from Planning to Backlog by …", "Title edited by …", "Tags edited by …", "Reopened to Ready by …", "Started over by …", each with its day and clock.
- A Decision routed in Auto mode is one entry: when and to whom it was put, each pass-on with its category, and who answered ([2.1.5](../2.1.5-planning-and-start.md#decisions-in-auto-mode)).
- Who reads as [2.1.3 History](../2.1.3-tasks.md#history) names them: "the user Ann Lee", "the person in the Role planner".
- The changes the Task's work made in the Files spaces are rows too, one per Stage run or per turn of another Thread, listing each file it changed as a link ([2.17 Changes on the work's History](../2.17-files-space.md#changes-on-the-works-history)).
- A Task's git-state operations on its worktree are rows too, merged by when each started ([5.5](../5.5-git-and-isolation.md#the-record-of-git-state-operations)):
  - "Worktree released by <who>, asked by <user>, allowed by <user>: <why>", and "Uncommitted changes discarded (<n> files) by …: <why>"; the asked and allowed clauses are left out when nobody;
  - while it runs, "Worktree release by …: <why> — running" (a discard: "Discard of uncommitted changes (<n> files) by …"); failed, "… — failed: <git's words>"; interrupted, "… — didn't finish: The Office stopped while it ran";
  - names of people and users are resolved when read; a removed user reads "a former user";
  - a discard's paths are listed under its line, the first 20 shown and the rest under a fold "and <n> more";
  - `read_task` lists a discard's paths after its line;
  - the event `project.git-state-operation` with this Task's id refreshes the History.
- Empty: "Nothing has changed yet."; a failed read shows a danger alert "The History wasn't read" with the service's message.
- Rules: [2.1.3](../2.1.3-tasks.md#history).

## Changes tab

- A block "Files changed · <n>", read as it opens and after each Stage.
- Buttons **Unfold all**, **Fold all** and **Open in editor** (while the Task has its worktree).
- **Open in editor** opens the worktree in VS Code through a `vscode://file/<worktree path>` link; each file's editor link is the same with the file's path. The Office launches no editor itself.
- Each file is a row folded to its header (path, "<old> → <new>" for a rename, "· deleted", added and removed line counts or "binary") that unfolds its diff against the base branch; a link opens it in the editor.
- A diff cut short says "The diff stops here: the rest is too long to show." (a file after the cut: "The diff stops before this file: the rest is too long to show.").
- "Tests:" with a badge per test result, or "not run".
- Empty: "No changes yet."; unreadable: "The changes can't be read: <reason>".
- After the Task's branch is deleted, it still shows what the Task changed, read from the tip The Office kept ([5.5](../5.5-git-and-isolation.md#what-a-deletion-does)).
- Phone: file rows are at least 48px and their paths wrap; **Unfold all** and **Fold all** are 44px; a diff keeps its lines whole and scrolls in its own box (at most 60dvh high), never widening the page; no editor links, which open nothing there.

## Attachments tab

- Block "Attachments" with **Select** and **Add**; the shell's gallery shows a Task's by round from its Stages ([2.1.2](../2.1.2-ideas-and-attachments.md)).
- **Select** (ghost, list-checks icon, tooltip "Pick Attachments you added, to remove them") sits before **Add**, and shows only when the Task has Attachments.
- It is disabled when none was added by the signed-in user, its tooltip saying "None of these was added by you" with the rule "Only the user who added an Attachment can remove it." ([2.1.2](../2.1.2-ideas-and-attachments.md#removing-an-attachment)).
- Pressing it turns the block into a selection: the selection bar replaces Select and Add, above the gallery, and Esc or **Cancel** leaves it.
- The bar has a box "Select all yours" with "<yours> of <all>" (indeterminate while some are picked), "<n> selected", **Remove** (danger, trash icon) and **Cancel**; on a narrow screen Remove and Cancel drop to a row of their own.
- **Remove** is disabled until one is picked, its tooltip saying "Pick an Attachment you added first".
- A thumbnail or chip of the user's own has a box and is ringed and tinted once picked; Shift-press picks or clears the run from the one pressed last, in the order shown, oldest round first.
- Another user's or an Agent's is dimmed with no box, shows who added it, and its tooltip says "Added by <name>" with the rule; pressing it does nothing, and nothing opens while selecting.
- A folded round's heading counts its picks ("<n> picked"); Select all yours picks in every round, folded ones too.
- **Remove** opens the small window "Remove <n> Attachment(s)?": it says "They leave this Task for everyone, and their files are deleted. This can't be undone." ("It leaves … its file is deleted" for one; the file part is left out when all are links).
- The window lists up to four names and "and <n> more", says "A message that carried a removed image shows “Image removed” in its place." when an image is among them, and says the Task's History keeps a line for each with its name, who removed it and when.
- The window's **Remove** (red) is first, **Close** is on the right; it can't be closed while removing.
- All or none: a refusal (an Attachment someone else added, or already gone) keeps the window open under the alert "The Attachments weren't removed" (or "The Attachment wasn't removed") with the service's reasons, and removes nothing.
- On success the window closes, the selection ends and a toast says "Attachment removed" or "<n> Attachments removed", with no Undo.
- The viewer, the document window and the HTML preview opened from this tab end their bar with **Remove** (danger label on a secondary button, trash icon, after Previous and Next in the viewer); it is disabled for another's Attachment, its tooltip naming who added it.
- Remove turns the window's bar into a step: "Remove “<name>” for good? It leaves this Task for everyone. This can't be undone." (an image adds "A message that carried it shows “Image removed”."), **Remove the image** (or **document**, **file**; red) and **Cancel**; Esc cancels the step first.
- After the removal the document window and the preview close; the viewer steps on to the image now at the same place, or closes after the last; a toast says "Attachment removed".

### Files space links

The Attachments' Files space links ([2.1.2 Files space link](../2.1.2-ideas-and-attachments.md#files-space-link)).

- **Add** becomes a menu: **Upload files** and **From a Files space**; on a phone a Sheet.
- **From a Files space** opens the [Files space picker](files-space-picker.md#attaching), the Task's Project spaces first under **For this work**, where files and folders are picked, many at once and across folders.
- Its **Attach <n> links** adds a Files space link per pick; **Attach copies** adds ordinary file Attachments instead ([2.1.2 Attach a copy](../2.1.2-ideas-and-attachments.md#attach-a-copy)), disabled while a folder is picked.
- A Files space link shows in the gallery as a chip with its file or folder icon, its name and "<Files space> › <folder path>", and a small link mark that tells it from a file Attachment; a folder's adds its item count.
- Opening a file's link opens it as an Attachment of its kind opens; a folder's opens the folder in the Files space.
- A link whose file is missing shows its state on the chip: "In the bin until <day>", "Deleted", "Gone", "Files space removed" or "Unreachable" with **Try again** ([2.17 What a link shows](../2.17-files-space.md#what-a-link-shows)).
- A copy shows "Copied from <Files space> › <path>" under its name.
- A file Attachment's viewer, document window and HTML preview offer **Save to a Files space**, which opens the [Files space picker](files-space-picker.md#choosing-a-folder) as a step of that window to choose a folder, and asks as an upload does when the name is already there ([2.1.2 Save to a Files space](../2.1.2-ideas-and-attachments.md#save-to-a-files-space)); the toast "<name> saved to <Files space> › <folder>." has **Open**.
- Removing a Files space link removes the link alone: the Remove window says "The file stays in its Files space." in place of the file part ("The folder stays …" for a folder; "The files stay in their Files spaces." for several, naming folders, or files and folders, as they are).
- Removing uploaded files and links together keeps the file part for the uploaded ones, "… and the uploaded files are deleted.", then "The linked files stay in their Files spaces."

## Engine tab

- A fold "Engine" (cpu icon), starting open.
- Summary: the engine it runs on and where it comes from, with " · models set for this Task" added while the second switch is on: "<engine> · set for this Task · no stand-ins", "<engine> · from its Initiative · no stand-ins", "<engine> · from the Project" or "<engine> · from the Office default".
- A switch **Override the engine**; off, a line names the engine the Task follows ("Runs on <engine>, from the Project, with the Project's Stand-in Engines." or "… from its Initiative, with no stand-ins."); while its Initiative has an override, the switch's hint reads "Turn it on to run this Task on another engine than its Initiative's."
- On, an **Engine** select over the listed engines, grouped by engine type with each type's icon, starting on the engine it followed; no model: each person works with their own model and effort for its type.
- Under it, an info note: "No stand-ins: when <engine>'s usage window is used up, the Task waits for the reset."
- Each change saves at once with a toast ("<title> runs on <engine>, with no stand-ins." / "<title> follows its <Initiative's or Project's> engine again."); a refusal shows under the field, headed "The engine wasn't saved".
- Under the engine part, a second switch **Override models and efforts**, with the hint "Set a model and an effort for each person on this Task. Unchanged keeps their usual settings."; it works apart from the engine switch. On, each person in "Runs on" gets a **Model** select and an **Effort** select over what the Task's engine type offers, labelled "Model" and "Effort" inside a group named by the person, each starting on **Unchanged**; they sit side by side under the person's lines, one under another in a narrow list (400px or less); "Unchanged · <value>" names what the levels below give, and reads plain "Unchanged" where the Task's own setting shows. Off clears every person's settings.
- Each such change saves at once with a toast ("<title>: <person> works with <model> · <effort>." / "<title>: everyone works with their usual models and efforts again."); a refusal shows under the field, headed "The models and efforts weren't saved".
- Read-only once the Task is Done or Dropped, with "Kept as it was: the engine, models and efforts of a Done or Dropped Task don't change."
- While a Stage runs, a note says that session finishes on the engine it started on and a change applies from each next session, which starts fresh on a new engine.
- A "Runs on" list names the Planner and each Role its Stages name, with the model and effort each works with on the engine they run on and where each came from: "<model> · <effort>", then "from <person>'s Role card", "from the Project's setting for <person>", "forced by the Project", "set for this Task" or "the engine's default"; a Stage that sets its own effort adds "<effort> on <Stage>".
- A person on another engine than the place's own also shows that engine and its level, "<engine>, from the person's engine"; the Model and Effort selects follow that person's engine type.
- The list is one bordered block per person, a divider between them: the person's avatar and name on the left and "<model> · <effort>" on the right (under the name when they don't fit on one line), then where it came from and each Stage's own effort under the name, as captions.
- Rules: [2.1.3](../2.1.3-tasks.md#a-tasks-engine), [5.4.5](../5.4.5-engines-and-cascade.md#the-engine-cascade), [5.4.6](../5.4.6-stand-in-engines-and-usage-windows.md#a-forced-engine-has-no-stand-ins).

## Conversation

- A tab per person, from the Task's conversation: the Planner first, then whoever worked a Stage, then a Consultant; each holds that person's one Thread on the Task with its composer.
- A tab shows a live dot while that person's Stage runs and a count of messages that landed while out of view.
- The head of the panel: the person's name and title, a line of what they did ("Plans this Task", "Hasn't planned this Task", "Worked on <Stages>", "In a Consultation on this Task", "Answered a Consultation on this Task"), and the **Details** switch.
- The first tab is chosen once; only the address moves it; pressing a tab writes the Role key to `taskThread`.
- `taskThread` names a tab by Role key or any of its Threads.
- While a person's Stage runs, a banner "<Person> is working on <Stage> now. To write into that work, open its Stage history." with **Open the Stage history**.
- Stage Threads are read in the Stage history; an ended run's foot has "Ask <name> about it".
- A tab with no Thread has a composer ("Ask <name> anything about this Task…") and the first message opens the Thread; looking at a tab opens nothing; a draft is kept per Task and person; the context label shows what the Thread would start on.
- In Backlog the Planner's tab has **Make a plan** with its Auto mode switch.
  - Once the Planner's Thread is open, the Thread and its composer show under Make a plan.
  - Until then the tab has the line "Or Plan with <Planner> in the head, to talk it through first." and no composer.
- Empty tab words: "No conversation yet. Ask <name> anything about this Task." (Planner), "No messages yet. Ask <name> anything about this Task: <name> worked on <Stages>."
- A Consultant's Consultations sit above the Thread: "Consultation · <name> is on it" (live, read-only, the user can't join it) or "Consultation · <time>" with the answer in words.
- The Planner's tab while the Task is planned in its Initiative's planning Thread says so, links **Open the planning Thread**, and has no composer.
- In Shaping an empty tab says "Waiting for its Initiative to be confirmed: …" with a link.
- A Done or Dropped Task's tabs are read-only with the reason.
- The "new messages" button works on the shown tab only and never moves a reader who scrolled up.
- The To line, composer and context bar are the shared Thread view's ([thread.md](thread.md)).
- Rules: [2.4.1](../2.4.1-threads.md#a-persons-thread-on-a-task), [2.4.3](../2.4.3-consultations.md).

## Conversation drawer

- At 900px and below, the conversation is a drawer opened by the round **Conversation** button (message icon, with the unread count).
- The panel is always mounted, so a draft, folds and the unread count survive closing.
- **Close the conversation**, Esc and a press outside shut it.
- On a phone it fills the screen over the Tab bar, down to the keyboard while the keyboard is open; **Close the conversation** is a 44px target.
- On a phone the **Conversation** button is a round 56px button above the Tab bar, and hides while the keyboard is open.
- On a phone it adds one history entry and Back closes it; **Close the conversation** and Esc leave no entry.
- A link to a Thread opens it; the way to an open Decision's card closes it.
- Opening it closes the Needs you panel and the Activity panel, and leaves the chat drawer open under it; opening any of the three closes it ([4 Side panels](../4-ux-direction.md#side-panels)).

## States

- Loading: nothing shows until the Task and the Pipelines are read.
- Missing: an empty state "Back to Work" with the service's message when the Task is gone (404), or "The Task can't be shown." with its reason.
- Shaping: Plan, Definition of Done and Pipeline are read-only; the Needs you card and every conversation tab say what they wait for.
- Archived: the head shows **Archived <day>** and **Restore**.
- Done and Dropped: no Edit, Edit Stages or Move; Drop is gone; **Archive** is in the menu.
- Narrow window (900px and below): the conversation is a drawer.
- Phone (600px and below): see [4.1 › Phone](../4.1-ui-rules.md#phone); Stage history, the Pipeline diagram and the Task's windows are full screen, and Back closes the topmost.
- Pause and Stop appear only while running; Resume only while Paused.

## Domain facts

- [Task states](../2.1.3-tasks.md#task-states), [Ready](../2.1.3-tasks.md#ready), [Mark Ready](../2.1.3-tasks.md#mark-ready)
- [Plan and Definition of Done](../2.1.5-planning-and-start.md), [Auto mode](../2.1.5-planning-and-start.md#auto-mode)
- [Stages](../2.3.1-stages.md), [Gates](../2.3.3-gates-and-checks.md), [Publish](../2.3.4-publish.md)
- [Decisions](../2.4.2-decisions.md), [Consultations](../2.4.3-consultations.md), [Threads](../2.4.1-threads.md)
- [Stop and Pause](../2.4.5-stopping-and-restarts.md#stop-and-pause)
- [Park and Unpark](../2.4.5-stopping-and-restarts.md#park-and-unpark)
- [A worktree per Task](../5.5-git-and-isolation.md#a-worktree-per-task), [Deleting merged branches](../5.5-git-and-isolation.md#deleting-merged-branches)
- [Connected devices](../2.13-connected-devices.md)
- [Routines](../2.20-routines.md)
- [Experiments](../2.21-experiments.md)
- Related screens: [work-board.md](work-board.md), [initiative-page.md](initiative-page.md), [thread.md](thread.md), [decision-card.md](decision-card.md), [pull-requests.md](pull-requests.md)
