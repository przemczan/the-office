# Initiative page

Covers: the Initiative page's head and actions (Confirm, Back to Shaping, Plan the Initiative, Plan with…, Start Ready Tasks, Pause, Resume, Add a Task, Drop, Archive), the Tasks block and its graph, membership (Add an existing Task, Take out), the Pipelines block and its editor, the Auto mode switch, the Engine fold, the Test instances block (Launch, states, Open, Download and the QR code, Stop, Log), the Waiting badge and its Roadmap, Add to a Roadmap and Take out of the Roadmap, the record's folds (Waits for, Outcome, Attachments, Origin, History), and the shaping and planning Threads.

## Where it is

- Route: `/work/initiatives/<id>`.
- Open it from an Initiative card on Work › Initiatives ([initiatives-tab.md](initiatives-tab.md)), a block or group head on the Work board ([work-board.md](work-board.md)), a Task page's Initiative section ([task-page.md](task-page.md#initiative)), or a Notification.
- The page title and crumb are the Initiative's name; the parent crumb is "Initiatives", leading to `/work/initiatives`.
- Search params: `initiativeThread` (a person's tab by Role key, or a Thread id), `decision` (lands on that Decision's card in a Thread).
- The rail lights Initiatives, and on a phone the top bar keeps Back and has no section switcher ([shell.md](shell.md#a-surfaces-sections)).

## Layout

- The head.
- Under the head, once Start Ready Tasks has run: its note.
- The Tasks block, across the page.
- Below it two columns: the record on the left, the conversation on the right.
- The record column holds, top to bottom: the shaping note (while shaping), Waits for, Pipelines, Test instances (once active), Outcome, Attachments, Origin, History.
- At 900px and below the conversation is a drawer, as on the Task page ([task-page.md](task-page.md#conversation-drawer)).
- Phone (600px and below): one column, the Tasks a list instead of the graph ([Phone](#phone)).

## Head

- The name (`h2`).
- Badges: the state ("Shaping with <Shaper>" while someone shapes Initiatives, else "Shaping"; "Active"; "Done"; "Dropped"), **Paused** (pause icon) while paused, and **Archived <day>** once archived.
- **Waiting** (hourglass icon) while it waits for anything not yet Done ([2.1.4](../2.1.4-initiatives.md#what-counts-as-done-for-a-wait)), tooltip "Waits for <name>", the first not Done, with "and N more" after it.
- The Project chips of its Tasks, or "No Project yet".
- While it is in a Roadmap, the Roadmap chip (route icon, the Roadmap's name, linking to its page) after the Project chips ([2.1.7](../2.1.7-roadmaps.md#items)).
- "· <done> of <counted> Tasks done" with "· <n> ready to start" when Ready Tasks wait for no Task; a Dropped Task no longer counts; Publishing Tasks count.
- Once it has a planning Thread: "· <planned> of <n> Tasks planned" with "· <n> waiting for your answer" (see Task planning steps).
- Right: the Go to icons (see Head actions) and **More for <name>**.
- Under the head: the control bar (see Head actions).

## Head actions

- Every action has one place ([the design](../../design/head-actions.html), C): **Go to** icons in the head, then in the control bar under it the **hold** action, a divider, and the **next step** last.
- The head holds only the Go to icons (**Planning Thread**, **Browse files**) and **More**, each a link drawn as a ghost icon button, with its words in its tooltip and no tone.
- The control bar is a card under the head: an icon and a sentence on where the Initiative is, then its buttons; it wraps the buttons under the sentence, at its end, on a narrow page and shows the sentence alone when the Initiative offers no button, as on a Done one.
- The sentence, by state: "Shaping with <Shaper>. Confirm it to move its <n> Tasks to Backlog, for <Planner> to plan.", "Active. <n> Tasks are Ready to start, and <n> wait in Backlog for a Plan." (each count only when it has a Task; with neither, "Its Tasks are on their way."), "Paused. None of its Tasks starts until you resume it.", "Waits for <name>. None of its Tasks starts until it is Done." (active and waiting, naming the first record not Done, "and N more" after it; Start Ready Tasks still queues its Ready Tasks), "Done. <done> of <counted> Tasks done.", "Dropped."
- Hold zone: **Pause the Initiative**. Next step, the one primary last: **Confirm the Initiative**, **Plan the Initiative**, **Start Ready Tasks**, **Resume the Initiative**, **Restore**.
- The one primary is **Resume the Initiative** while it is paused, else **Start Ready Tasks**, else **Plan the Initiative**; the others are secondary.
- **Add a Task** and **Add an existing Task** are in the Tasks block's head ([Tasks block](#tasks-block)); **Back to Shaping** is only in **More**.
- Each button is coloured by its tone ([Action tones](../4.1-ui-rules.md#action-tones)).
- **Confirm the Initiative** (check, primary): while shaping; toast "Initiative confirmed. Its Tasks moved to Backlog, to wait until <Planner> plans them." or "Initiative confirmed, and done: its Tasks are."
- **Planning Thread**: a Go to icon (messages-square) to the Initiative's latest planning Thread (`?initiativeThread=`), once it has one.
- **Plan the Initiative** (map, a split button): offered while it is active with a Task in Backlog and someone holds Plans.
  - Its menu has an **Auto mode** heading with **On** and **Off**, a check on the Initiative's current switch, then **Plan with <Planner>**; while Auto mode is on the button carries a small "Auto" tag.
  - A choice sets the Initiative's switch, kept in its History, and becomes the remembered default.
  - One planning Thread with the Planner, who plans its Backlog Tasks in their dependency order; the conversation then opens on it ([2.1.4](../2.1.4-initiatives.md#plan-the-initiative)).
  - Toast: "<Planner> is planning the Initiative's Tasks in Backlog, in their dependency order, in Auto mode: each Task in it is marked Ready once planned." or "… . You confirm each one as it is planned."
  - Disabled while the Initiative's latest planning Thread's person is answering there, with the hint "<Planner> is still planning in the planning Thread: write there, or wait until they finish."; **Planning Thread** stays the way in.
  - The service's other refusals show as a toast.
- **Plan with <Planner>** (message icon, in Plan the Initiative's menu): same offer, disabled with the same hint while the latest planning Thread's person is answering; opens a new planning Thread where the Planner waits for the user's first message on how to plan; each Task is planned in its own Auto mode; toast "<Planner> waits for your message: say how to plan the Initiative's Tasks in Backlog."; the conversation then opens on that Thread.
- **Start Ready Tasks** (play, primary): while it is active and a Task of it is Ready; the normal Start on each Ready Task, an Overlap queued behind; toast "<n> started, <n> queued, <n> refused"; a refusal of the whole action shows as a toast.
- **Back to Shaping** (undo icon): only in More, while it is active; opens the confirm window ([Back to Shaping](#back-to-shaping)).
- **Pause the Initiative** (pause): while it is active and not paused; holds its running Tasks once each Agent's current turn ends and starts none of its Tasks; hint "Hold its running Tasks once each Agent's current turn ends, and start none of its Tasks"; toast "Initiative paused: <n> Tasks paused. None of its Tasks starts until you resume it." (or "none of its Tasks was running").
- **Resume the Initiative** (play): while paused; hint "Resume the Tasks its Pause held and let its Tasks start again"; toast "Initiative resumed: <n> Tasks resumed.", or "… go on at the fire alarm's all clear." while the fire alarm is on, or "Initiative resumed: its Tasks may start again." when none were held.
- A refusal of Pause or Resume shows its reason as a toast.
- **Add a Task** (plus, a split button whose menu holds **Add an existing Task**, list-plus): in the Tasks block's head, while it is Shaping or active (see Membership).
- **Browse files**: a Go to icon to the Project's Files tab with `?branch=` the Initiative's branch, one per Project it spans where that branch is known on this workstation ("Browse files in <Project>" when it spans several); it never fetches.
- **Restore**: while archived; back on the board in Done or Dropped, as it was.
- Rules: [2.1.4](../2.1.4-initiatives.md), [2.1.5](../2.1.5-planning-and-start.md).

## Initiative menu

- **More for <name>** (ellipsis): **Back to Shaping** while it is active, then:
- **Copy link**.
- **Add to a Roadmap…** (route icon), while it is in none and not Dropped: the window "Add <name> to a Roadmap" with a select of the Roadmaps not archived, labelled "Roadmap", and **Add**; toast "<name> is in the Roadmap <Roadmap>."; the alert "The Initiative can't be added" shows a refusal ([2.1.7](../2.1.7-roadmaps.md#items)).
- **Take out of the Roadmap** (route icon), while it is in one, in place of Add to a Roadmap…: toast "<name> is no longer in the Roadmap <Roadmap>."
- **Archive**: once Done or Dropped and not archived.
- **Drop the Initiative** (danger): while Shaping or active.

## Back to Shaping

- Window "Back to Shaping?", button **Back to Shaping**.
- It says how many Tasks move back to Shaping and from how many Projects the Initiative's branch is removed.
- Toast: "Initiative back in Shaping. Its Tasks wait in Shaping until you confirm it again."
- A refusal shows as "The Initiative can't go back to Shaping", with the reasons.
- Rules: [2.1.4](../2.1.4-initiatives.md#back-to-shaping).

## Drop the Initiative

- Window "Drop <name>?", button **Drop the Initiative**.
- It says how many of its Tasks not yet Done or Dropped it drops, and how many started: "It drops its 1 Task not yet Done or Dropped, which has started: its Stage stops." / "none of them started" / "<n> of them started: their Stages stop"; with none: "Its Tasks are all Done or Dropped already, so it drops none."
- Then "Its branches are kept. " (when it has branches) "It moves to Done as dropped and stays readable there; a dropped Initiative can't be picked up again."
- The counts are kept from the click on, as the Tasks' events land before the answer.
- A refusal shows as "The Initiative can't be dropped".
- Toast: "Initiative dropped, with its <n> open Tasks." or "Initiative dropped."

## Start Ready Tasks note

- An alert under the head, titled "Start Ready Tasks: <summary>" (warning while any was refused, else info), closable.
- Groups **Started**, **Queued** (each with "place <n>" and reasons) and **Refused** (with reasons); each Task is a link.
- It is page state for that Initiative alone: a reload or Close drops it.

## Tasks block

- A fold "Tasks" (git-fork icon), open by default, remembered per Initiative in this browser.
- Summary: "None yet"; "<n> across <m> Projects"; "· in Shaping until you confirm" while shaping; else with "· <n> done · <n> in progress · <n> waiting on you · <n> dropped", each only when a Task is in it.
- **Take out a Task** at its side while a Task of it hasn't started, and **Add a Task** beside it (see Head actions, Membership).
- Empty: "No Tasks yet." with, while shaping and someone shapes, "<Shaper> drafts them with you in the conversation, straight onto this page."
- Publishing Tasks are left out of the graph and shown in the Pipelines block; progress counts them.

## Task graph

- A legend "What the arrows mean": "must be Done first", "its blocker is Done" (green), "from outside this Initiative" (dashed); each shown only when such an edge is drawn.
- The graph: columns by dependency depth, a Task standing right of every Task it waits for; across Projects.
- Arrows run from the blocker to the Task waiting for it, routed square from the measured boxes.
- The graph leaves room above and below its Tasks for every arrow routed around them, so none is cut off.
- Hovering or focusing a Task highlights its arrows: those from its blockers red, or green while that blocker is Done.
- The arrows from a highlighted Task to the Tasks waiting for it are blue.
- Every other arrow is dimmed while a Task is highlighted.
- Each node is a link to the Task page: Project mark, title, the state badge.
- A blocker outside the Initiative is drawn too, marked with "Initiative <name>" or "outside this Initiative", its edge dashed.
- Once the Initiative has a planning Thread, a node names its planning step: **Waiting**, **Planning**, **Waiting for your answer**, **Planned, waiting for your Confirm**, **Ready** (Planning and Ready are the state badge's own words).
- A Task with an open Decision shows "Waiting for your answer" before any other step.
- The page reads the Task list and the open Decisions; Task and Decision events refresh it.
- Phone: the graph is a list in the order the Tasks can start, with no legend and no highlight ([Phone](#phone)).

## Membership

- **Add a Task**: the New Task dialog ([shell.md](shell.md)) given this Initiative, its Project (the one of the Idea it was shaped from, until it has Tasks) and the Tasks it can wait for.
- **Add an existing Task**: window "Add an existing Task to <name>", a "Find a Task" search ("Find a Task by its title"), radios of Tasks in no Initiative that can join (with Project and state), a hint saying what joining does to its state, button **Add the Task**; toast "<title> is in <name> now."
- Joining a Shaping Initiative: "It moves to Shaping, and to Backlog once the Initiative is confirmed."; joining an active one: "It stays in <state>."
- No candidates: "No Task can join: each is in an Initiative already, has started, or is one The Office made" (", or isn't in Backlog" while shaping).
- A refusal shows as "The Task can't be added".
- **Take out a Task**: window "Take a Task out" (radios) or, for one candidate, "Take <title> out of <name>?"; it says what happens to its state ("It goes to Backlog.", "It stays in <state>.") and "What it waits for stays."; button **Take out**; toast "<title> is out of <name>, in <state>."
- Only a Task that hasn't started can leave; a Task The Office made never can.
- Rules: [2.1.3](../2.1.3-tasks.md#joining-and-leaving-an-initiative), [2.1.4](../2.1.4-initiatives.md).

## Shaping note

- While shaping, an info alert in the record column.
- With a Shaper: "<Shaper> drafts the outcome and the Tasks with you in the conversation, straight onto this page. Once you confirm the Initiative, each change <Shaper> wants is a Proposal you apply."
- With none: "Write the outcome and add the Tasks, then confirm the Initiative to make it active."

## Pipelines block

- A fold "Pipelines" (route icon), the first block of the record.
- Open at the start unless it was confirmed with None in every Project; remembered per Initiative.
- Summary: Project by Project what each publishes through (while shaping "<Project>: <Pipeline> · …"); "None: each Task publishes on its own" (shaping) or "None: publishes Task by Task"; once active, where each Publishing Task is ("<Project> at <Stage>, waiting on you", "ready to start", "published", "has no Publishing Task yet"); "Published in <n> Projects"; "Done · no Publishing Task was needed"; "Dropped · <n> branches kept", "Dropped · branches deleted" once none is known here, or "Dropped · no Initiative's branch was made".
- With no Project on an Initiative's branch:
  - shaping: "**No Initiative's branch.** Each Task publishes into its Project's base branch on its own, as it is done. Press Edit to work on an Initiative's branch instead and publish the whole change at once, through a Pipeline."
  - confirmed: "None: publishes Task by Task." and "Each Task publishes on its own, as it is done. Whether its Projects have a Pipeline was fixed at Confirm."
- Facts: **Initiative's branch** with the branch in `code` (`initiative/<Short name>`), a note ("made at Confirm" while shaping) and, for several Projects, "in <A and B>"; once Done or Dropped, per Project, **Delete branch…** while the branch is known here (`GET /initiatives/:id/branches`, no fetch), opening the Task page's [Delete branch window](task-page.md#delete-branch-window), or "deleted" once it is gone; **Task by Task** with the Projects that publish each Task on its own.
- Then a block per Project with a Pipeline (a list "Projects"):
  - its head: Project mark and name, the Pipeline's name and its shape ("5 Stages, 1 Gate", "3 Stages, no Gate");
  - once active: its Publishing Task's link, state badge, how it published when Done ("Merged into <base>" or "By a pull request into <base>"; with the Initiative in Auto mode its publishing words note that it merges, [2.3.4](../2.3.4-publish.md#publish-in-auto-mode)) and "Stages edited for this Task"; "No Publishing Task yet" before it is added;
  - a started Publishing Task's open blocker: "Waits for “<blocker>” before its next Stage."
  - while shaping, a Pipeline with no Gate shows a warning "Publishes without your review": "No Stage of <Pipeline> is a Gate, so the Initiative's branch in <Project> is published into <base> without you looking at it first."
- A track of the Pipeline's Stages: across, or stacked a Stage a row when each Stage can't get 96px of the track's width; the Task page's Stage marks.
- The track takes the Task page rail's order, "Now" tag and round chip ([task-page.md](task-page.md#pipeline-rail), [Rounds](task-page.md#rounds)); stacked, a Stage's row says its round ("Implement · Round 3 of at most 4") and carries the Now tag beside its name; no routes back are drawn.
- The track has no Open diagram.
- Each Stage of a Publishing Task's track opens that Task's Stage history on this page ([task-page.md](task-page.md#stage-history)); before a Publishing Task exists the track is a dashed placeholder from the Pipeline's Stages.
- Foot line: shaping "Once every other Task is Done or Dropped, each Project with a Pipeline gets a Publishing Task that walks its Stages."; active with none added "Once every other Task is Done or Dropped, The Office adds a Publishing Task in each Project with a Pipeline whose branch holds work, to publish its whole change; you start it, or Start Ready Tasks does. A Project's Pipeline can still change, by Edit or by whoever shapes Initiatives, until its Publishing Task starts.", its last sentence alone once a Publishing Task is added; "Their Publishing Tasks have started, so these Pipelines no longer change." once every one has started; Dropped "Dropped: no Publishing Task is added any more."
- Each Project offers its own Project Pipelines too, grouped as a Task's picker groups them.
- Rules: [2.1.4](../2.1.4-initiatives.md), [5.5](../5.5-git-and-isolation.md#the-initiatives-branch), [2.3.4](../2.3.4-publish.md).

## Pipelines editor

- **Edit** in the block's header, while shaping and while active; Done and Dropped have none.
- Once active the editor shows only the Pipeline picker of each Project already on an Initiative's branch; the switch and the branch name show as fixed: "Fixed at Confirm: go Back to Shaping to change them"; a Project whose Publishing Task has started shows read-only with the reason.
- Once active, the Short name can't change; the change follows the rules of an applied Proposal ([2.1.4](../2.1.4-initiatives.md#an-initiatives-pipeline)).
- One form, three steps (a step is dimmed while it doesn't apply):
  1. **Work on an Initiative's branch?**: a switch per Project; on: "Works on `initiative/<name>`, published into <base> by its Publishing Task."; off: "Task by Task: each Task publishes into <base> as it is done." Hint: "On, the Initiative's Tasks start from its own branch and publish into it, and one Publishing Task puts the whole change into the base branch at the end. Off, each Task publishes on its own, as it is done. Fixed at Confirm."
  2. **Branch name**: the Short name, `initiative/` shown before it, one for all its Projects, hint "The Initiative's Short name, one for all its Projects: lower-case a–z, 0–9 and -, at most 40 characters."; switching a Project on fills it from the title when empty (accents dropped, lower-case, each run of other characters one `-`, at most 40 characters cut at a word); with every Project off: "Only with an Initiative's branch: a Project publishing Task by Task needs none."
  3. **Pipeline**: a picker "<Project>'s Pipeline" per Project switched on, placeholder "Choose a Pipeline", no None; switching a Project on picks its Project default Pipeline.
- Save checks before sending: the Short name's form ("Name the branch: the Initiative works on it in each Project switched on." / "Use only lower-case a–z, 0–9 and -, with no - at either end or two in a row.") and a Pipeline for each Project on ("Choose a Pipeline: a Project on an Initiative's branch publishes through one.").
- **Save** sends it all at once; **Cancel** throws the draft away; a refusal shows as "The Pipelines weren't saved" (a Short name another Initiative holds is refused).

## Auto mode

- A section "Auto mode" in the record, after Pipelines and before the Engine fold, in every state, with a switch, Off for a new Initiative, with the hint "Its Tasks follow it unless a Task has a switch of its own: a Task in Auto mode is marked Ready once planned."
- It saves at once with a toast ("Auto mode is on for <name>." / "Auto mode is off for <name>."); a refusal shows as "Auto mode wasn't changed" with the reason.
- It is the one Plan the Initiative's menu shows and sets; read-only while Done or Dropped.
- Rules: [2.1.4](../2.1.4-initiatives.md#an-initiatives-auto-mode).

## Engine fold

- A fold "Engine" (cpu icon) right after Auto mode, starting folded; remembered per Initiative.
- Summary: the engine it forces, "<engine> · set for this Initiative · no stand-ins", else "<engine> · from the Project" or "<engine> · from the Office default" ("Each Project's engine" across several Projects).
- A switch **Override the engine**; off, the hint reads "Its Threads and Tasks run on their Project's engine, or the Office default where the Project sets none, with that Project's Stand-in Engines."
- On, an **Engine** select over the listed engines, grouped by engine type with each type's icon, starting on the first Project's engine; no model: each person works with their own model and effort for its type.
- Under it, an info note: "No stand-ins: when <engine>'s usage window is used up, its Tasks wait for the reset."
- Each change saves at once with a toast ("<name> runs on <engine>, with no stand-ins." / "<name> has no engine of its own now: its Threads and Tasks run on their Project's engine from their next session."); a refusal shows under the field, headed "The engine wasn't saved".
- Read-only once Done or Dropped.
- An "Its Tasks" list shows which of its Tasks follow its override and which override it with their own engine.
- Rules: [2.1.4](../2.1.4-initiatives.md#an-initiatives-engine), [5.4.5](../5.4.5-engines-and-cascade.md#the-engine-cascade), [5.4.6](../5.4.6-stand-in-engines-and-usage-windows.md#a-forced-engine-has-no-stand-ins).

## Test instances

- A fold "Test instances" (flask icon), shown once the Initiative is active, open while one is Building, Installing or Running; remembered per Initiative.
- Summary: "<n> running · <n> building · <n> built" (each only when not 0), "None running" once every instance has ended, or "None launched yet".
- With no Project on an Initiative's branch: "Test instances launch on an Initiative's branch, and this Initiative publishes Task by Task."
- A group per Project with a branch, its mark and name; one with no test target says "No test targets in <Project>." with a link to its Test targets section.
- A Project with Test targets switched off ([Feature switches](../2.1.1-projects.md#feature-switches)) has no group, and the fold is hidden when no Project on the Initiative's branches has them on.
- A Project whose Run environment isn't On says "Needs Run environment On to launch." on its group, with a link to its Run environment section; its **Launch** is disabled, saying why (the service refuses it too).
- It also shows the instances launched from the Project page on the Initiative's branch ([project-page.md](project-page.md#test-instances)), which are linked to it ([2.12](../2.12-test-instances.md#linking-to-an-initiative)).
- A row per test target: its name, its kind badge, and its newest instance:
  - none yet: its entry point and **Launch** (play icon);
  - **Building** (info, spinner) with **Stop** and **Log**;
  - **Running** (success) with "localhost:<port>" (or "<LAN IP>:<port>") as plain text, not a link, **Open** (a new tab, through the hand-off link), **Stop** and **Log**;
  - **Open** opens it at the address the page was opened at; when the port is reached at more than one address ([2.12](../2.12-test-instances.md#reaching-a-hosted-instance)), it is a split button whose arrow, "Open at another address", lists each as "<address>:<port>" under "Open at", opening it there;
  - **Built** (success) with each file's name and size, **Download**, a **QR code** button and **Log**;
  - for an Install on a device target ([2.12](../2.12-test-instances.md#install-on-a-device)): **Installing** (info, spinner) on "<device>" with **Stop** and **Log**, and **Installed** (success) "on <device>" with **Log**; while it builds it shows Building, and its build shows on the Build to install target's row, "Built for <target>";
  - **Stopped** (neutral) or **Failed** (danger, with why) with **Log** and **Remove** (trash icon; no confirmation, it leaves the list and its log stays, [2.12](../2.12-test-instances.md#removing-an-instance)); each earlier instance of those states has **Remove** too;
  - with **Launch again** once the newest has ended or is Built, and "<short commit> · <time>" of the instance shown, with "Newer commits on the branch" when the branch has moved past it.
- **Launch** shows no toast: the row turns Building.
- A refusal is a toast "<name> can't launch" with the service's reason, and the row stays as it was: over [Test instances at once](../2.12-test-instances.md#test-instances-at-once), Run environment not On, an entry point missing on the branch, no Proxy port free.
- **Stop** asks nothing; toast "<name> stopped."
- **Log** opens a large window "<name> · <state>":
  - under its head: the state, the Project, the branch at its commit, who launched it and when, and the address while Running;
  - the masked log in monospace, The Office's own lines (its steps: checkout, run environment, entry point) set apart from the output, and why it failed in danger;
  - while Building, Installing or Running it streams, reading on from where it is; **Follow** (on at first) keeps the newest line in view, and scrolling up turns it off;
  - its bar: **Open** while Running, with its list of addresses as in the row, **Stop** (danger) while Building, Installing or Running, **Close**.
- **QR code** opens a window "Install <file> on a phone": the QR code, "Works for this file only, for 1 hour." and the link with **Copy link**.
  - At `localhost`: "A phone can't reach localhost. Open The Office at its LAN address to make a QR code that works there." in place of the code.
- Earlier instances of a target fold under its row, "<n> earlier", each with its state, commit, time and **Log**.
- A test instance's Notification opens the page with `testInstance=<id>`: the fold opens, an earlier instance's fold too, and its row scrolls into view ([2.7](../2.7-notifications.md#test-instance-outcomes)).
- Done or Dropped: read-only; Launch is gone, and Built files show until removed ("Removed 7 days after the Initiative ended.").
- A Built instance whose files were removed (an older build past the newest 3, or after the Initiative ended) shows no Download or QR code, and says "Its files were removed.", with its **Log**.
- Rules: [2.12](../2.12-test-instances.md).

## Waits for

- A fold "Waits for" (hourglass icon), shown while the Initiative waits for something, something waits for it, or it is shaping or active; open by default while it waits for anything not yet Done, else folded.
- Summary: "Nothing", "Waits for <n>, <n> not done", or "Waits for nothing · waited for by <n>".
- Two lists ([2.1.4 Waits for](../2.1.4-initiatives.md#waits-for)):
  - **Waits for**: a row per Idea or Initiative it waits for, with its lightbulb or flag icon, its title or name linking to it, its Project chip and its state badge; a Done one marked done, a Dropped one struck through with "dropped";
  - **Waited for by**: a row per Idea or Initiative that waits for it, in the same form.
- A record from an Idea shaped into the Initiative reads as the Initiative ([2.1.4 Waits carried over on shaping](../2.1.4-initiatives.md#waits-carried-over-on-shaping)).
- While it is shaping or active, **Add a wait** sits at the fold's side, and each row of Waits for has a remove button, "Stop waiting for <name>"; toast "<Initiative> no longer waits for <name>."
- **Add a wait** opens the window "What does <name> wait for?": one search field over Ideas and Initiatives in every Project, labelled "Idea or Initiative", which offers new Ideas and Initiatives Shaping, Active or Done, and the button **Add**; toast "<Initiative> now waits for <name>."
- The alert "The wait can't be added" shows a refusal, such as a cycle, in the service's words.
- Done, Dropped or archived: the lists are read-only.

## Outcome

- A fold "Outcome" (target icon), open by default.
- Summary: its first line, or "Not written yet".
- **Edit** while shaping only: editor "Outcome" ("What must be true once the Initiative is done, in Markdown; type @ to mention a record."), **Save**, **Cancel**; refusal "The outcome wasn't saved".
- Once active only whoever shapes Initiatives changes it, as their Authority rules ([2.1.4](../2.1.4-initiatives.md#the-ctos-changes-to-an-initiative)).
- Empty: "Not written yet."

## Attachments

- A fold "Attachments" (paperclip), open by default, with **Select** and **Add** at its side; either opens the fold.
- Summary: "None" or "<n> Attachments".
- The Initiative's Attachments in one gallery ([2.1.2](../2.1.2-ideas-and-attachments.md)).
- **Select** picks the Attachments the signed-in user added to remove them, and everything about it, from the selection bar to the window, its refusal, the toast and Remove in the viewer, is the Task page's ([Attachments tab](task-page.md#attachments-tab)), with "this Initiative" for "this Task".
- **Add** is a menu of **Upload files** and **From a Files space**, which opens the [Files space picker](files-space-picker.md#attaching) with the Project spaces of the Projects the Initiative spans first, under **For this work**; links, copies and their states show as on the Task page ([Task page › Files space links](task-page.md#files-space-links)).

## Origin

- A fold "Origin" (lightbulb), folded by default, shown only when the Initiative was shaped from an Idea.
- Summary "Idea: <title>"; body: the Idea linked to Work › Ideas, its Project chip, "captured <day and time>" and its notes.

## History

- A fold "History" (history icon), after Origin, starting folded.
- Summary: "Nothing yet", or "<n> changes · last <when>".
- One row per entry, oldest first: "Created in Backlog by …", "Moved from Ready to Planning by …", "Title edited by …", each with its day and clock.
- The changes the Initiative's work made in the Files spaces are rows too, one per Stage run or per turn of another Thread, listing each file it changed as a link ([2.17 Changes on the work's History](../2.17-files-space.md#changes-on-the-works-history)).
- Who reads as [2.1.3 History](../2.1.3-tasks.md#history) names them: "the user Ann Lee", "the person in the Role planner".
- Empty: "Nothing has changed yet."; a failed read shows a danger alert "The History wasn't read" with the service's message.
- Rules: [2.1.3](../2.1.3-tasks.md#history).

## Conversation

- A tab per person, built from the Initiative's Threads: the Shaper's tab (whoever holds Shapes Initiatives) first, then the Planner's, each always shown; one tab when one Role holds both; then anyone else with a Thread in the order they joined; a former holder keeps their Threads on their own tab.
- A duty nobody holds gets a placeholder tab named by its label, with the note that nobody holds it.
- A tab's line: "Shapes the outcome and the Tasks with you, and plans them", "Shapes the outcome and the Tasks with you", "Plans the Initiative's Tasks", "Talks with you on this Initiative".
- A tab with one Thread shows it directly; with several, each is a chapter folded to a line of tokens, New-marked when added while the page is open.
- The **To** line goes to the person's newest Thread; a pick among their Threads holds until a newer one starts, and a draft holds it.
- The composer keeps a draft per Thread; the Sub-agents and processes line sits above it.
- An empty tab says why: the Shaper's "No conversation with <name> on <Initiative> yet." with **Shape it with <Shaper>**; the Planner's "No planning on <Initiative> yet. Once it is active with a Task in Backlog, Plan the Initiative has <name> start at once, or Plan with <name> lets you say first how to plan it." with **Plan with <Planner>** while offered; a placeholder "No conversation on <Initiative> yet: nobody holds <duty>."
- An ended Initiative's Threads are read-only with the reason; its empty tabs say "No conversation with <name> on <Initiative>."
- The Planner's decisions in the planning Thread show as Decision cards ([decision-card.md](decision-card.md)); `?initiativeThread=<thread>&decision=<decision>` opens the drawer at that Thread and the timeline lands on the card.
- `initiativeThread` names a tab by Role key (a placeholder's by the duty's key) or by one of the person's Threads, which then unfolds and takes the To line; pressing a tab writes the Role key.
- The first tab (the person with the newest Thread) is chosen once; only the address moves it.
- The Thread view, composer and To line: [thread.md](thread.md).
- Rules: [2.4.1](../2.4.1-threads.md), [2.1.4](../2.1.4-initiatives.md#decisions-in-the-planning-thread).

## Phone

Phone is 600px and below ([4.1 › Phone](../4.1-ui-rules.md#phone)); from 601px up nothing here applies.

- The head and the control bar follow the Task page ([task-page.md](task-page.md#layout)): the name wraps and is never cut off, and the badges, the Project chips and the progress lines wrap.
- The Tasks fold shows the **Tasks list** in place of the Task graph; the graph is never mounted beside it.
- The list is a group named "Tasks in the order they can start", under the line "In the order they can start: each Task stands under every Task it waits for."
- Every Task stands after every Task it waits for; Tasks at the same depth keep the graph's order.
- A Publishing Task has no row, as in the graph.
- Each row is a link to the Task page, at least 48px high: Project mark and title, a lock icon with what it waits for, the state badge, and the planning step when the badge doesn't say it.
- What it waits for reads "Waits for nothing", or "Waits for “A”, “B”", a Done blocker marked "(Done)".
- A blocker outside the Initiative is named in the row, marked "(Initiative <name>)" or "(outside this Initiative)", and has no row of its own.
- A list of more than 5 Tasks shows the first 4 and a full-width **Show <n> more**, which shows the rest.
- Every fold head is a row of at least 48px, and the buttons at its side (Add a Task, Take out a Task, Select, Add) wrap under its title at 44px.
- Nothing in a fold makes the page scroll sideways: the Pipelines track stacks its Stages when they don't fit across ([Pipelines block](#pipelines-block)), and the Test instance rows wrap.
- **Add a Task**, **Add an existing Task** and **Take out a Task** open full screen or as a Sheet ([4.1 › Windows](../4.1-ui-rules.md#windows)); Add a Task's split menu is a Sheet.
- The conversation opens as a full-screen drawer from its button, from the head's Planning Thread icon and from `?initiativeThread=`; a link to a Decision (`?decision=`) lands on its card.
- A Thread's rename button shows on touch without hover.
- Back closes the topmost window, Sheet or the drawer first, and leaves the page only when none is open.

## States

- Loading: nothing shows until the Initiative and the Tasks are read.
- Missing: an empty state with **Back to Work** and the service's message when it is gone (404), or "The Initiative can't be shown." with its reason.
- Active: **Back to Shaping** while no Task has started; Pipelines editable as above.
- Shaping: the shaping note; Outcome and Pipelines editable; its Tasks sit in Shaping.
- Paused: a **Paused** badge and **Resume the Initiative**; its Tasks show Paused and the queue's reason.
- Waiting: the **Waiting** badge, the control bar's "Waits for <name>." sentence, and its queued Tasks show the reason "Waits for <name>" ([2.1.5](../2.1.5-planning-and-start.md#a-waiting-initiatives-tasks-are-held)); shaping and planning go on.
- Done and Dropped: no Pause, Plan or Add, and Auto mode read-only; **Archive** in the menu; Pipelines read-only; Threads read-only.
- Archived: **Archived <day>** and **Restore**.
- Narrow window (900px and below): the conversation is a drawer.
- Phone (600px and below): [Phone](#phone).

## Domain facts

- [Initiative](../2.1.4-initiatives.md#initiative), [Initiative states](../2.1.4-initiatives.md#initiative-states)
- [Plan the Initiative](../2.1.4-initiatives.md#plan-the-initiative), [Plan with…](../2.1.4-initiatives.md#plan-with-on-an-initiative), [Auto mode](../2.1.4-initiatives.md#an-initiatives-auto-mode)
- [Joining and leaving an Initiative](../2.1.3-tasks.md#joining-and-leaving-an-initiative)
- [Waits for](../2.1.4-initiatives.md#waits-for), [A waiting Initiative's Tasks are held](../2.1.5-planning-and-start.md#a-waiting-initiatives-tasks-are-held), [Roadmaps](../2.1.7-roadmaps.md)
- [The Initiative's branch](../5.5-git-and-isolation.md#the-initiatives-branch), [Deleting merged branches](../5.5-git-and-isolation.md#deleting-merged-branches), [Publish](../2.3.4-publish.md)
- [Test instance](../2.12-test-instances.md#test-instance), [its states](../2.12-test-instances.md#test-instance-states), [reaching a Hosted instance](../2.12-test-instances.md#reaching-a-hosted-instance), [Build to install](../2.12-test-instances.md#build-to-install)
- Related screens: [initiatives-tab.md](initiatives-tab.md), [work-board.md](work-board.md), [task-page.md](task-page.md), [thread.md](thread.md), [decision-card.md](decision-card.md), [archived.md](archived.md)
