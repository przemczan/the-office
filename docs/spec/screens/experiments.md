# Experiments section

Covers: the Work page's Experiments section: the Experiments list (Going on, Drafts, Ended), New Experiment and Change the set-up, an Experiment's page (its head, control bar, Score card and chart, Budget card, Final check card, the Tries, Set-up and Thread tabs), the windows Make a Task, Stop, Raise the budget and Remove, and their states.

> **Built in part.** Built: the list with its three groups, New Experiment and Change the set-up, an Experiment's page with its head, control bar, the cards The start, Score and Budget, the Final check card with its lines on a try, the Tries tab with its ranking, the open try and its page, the Set-up and Thread tabs, **Go on past the cap once**, "Gave way 3 times" in the Budget card, Stop with its two ways, Make a Task, Copy the set-up, and Remove. Not built yet: **Pause**, and **Raise…** in the Budget card. They are drawn in [docs/design/experiments.html](../../design/experiments.html).

## Where it is

- Route `/work/experiments`, the Experiments section of [Work](work-board.md), after Initiatives in the rail's Work sections ([shell.md](shell.md#a-surfaces-sections)), with the flask icon; its count is of those Running, Held and Paused.
- An Experiment's page is `/work/experiments/<id>`, and an open try is `/work/experiments/<id>/tries/<n>`, so a link opens the try.
- On an Experiment's page the page title and crumb are its title, the parent crumb "Experiments", and the rail lights Experiments.
- The Project filter in the top bar narrows the list and its counts, never an Experiment's page.

## Experiments list

- Head: the line "An Agent tries one change after another, and only what improves the score is kept." and **New Experiment** (plus icon, primary) at its end.
- Three groups, each with its count and left out while empty:
  - **Going on**: Running, Held and Paused, the one started first on top;
  - **Drafts**: the one changed last on top;
  - **Ended**: the one that ended last on top.
- One row per Experiment: its title (a link to its page), its state's badge, or its result's once Ended, its Project chip and one line of what it is doing:
  - Running: "Making try 17", "Scoring try 17", "Scoring the start" or "Running the final check";
  - Held: what holds it, such as "Waiting for Faster unit tests, which started first";
  - a Draft: "Never started", or "Couldn't start: <reason>";
  - Ended: when, and "the final check has run" when it has, never how it went.
- At its end, once a try has finished: the chart in small, the start's score and the best with the difference ("61.2 s → 41.8 s", "−31.7%"), or the start's score and "nothing better", then "16 of 24 tries" and its tokens.
- Under the rows, the note "N more Experiments in other Projects" with **Show all projects**, while the Project filter leaves any out ([shell.md](shell.md#project-filter)).

## An Experiment's page

### Head

- The title (`h2`), its state's badge and, once Ended, its result's: **Better found** (green), **Nothing better** and **Stopped** (neutral), **Failed** (red).
- The goal on the line under it, then its Project chip and "Set up by <name> on <day>".
- **More for <title>** at its end: **Copy link**, **Copy the set-up** and **Remove…** (danger).

### Control bar

- One line of what is happening and a smaller one under it, with the actions at the end: the hold zone, then the next step last ([4.1 › Action tones](../4.1-ui-rules.md#action-tones)).
- Its edge is green while Running and amber while Held or Paused.

| State | It says | Actions |
|---|---|---|
| Draft | "Never started", or "It couldn't start" | **Change the set-up**, then **Start** (primary) |
| Running | what runs now, with how long: "Making try 17", "Scoring try 17: the best beside it, run 2 of 3", "Running the final check on try 9, the 2nd of 3" | **Pause**, **Stop…** |
| Held | what holds it, and when it goes on: "Gave way to <Task>", "Usage cap (50% of the 5-hour window)", "Held by the fire alarm", "Waiting for <Experiment>, which started first" | **Pause**, **Stop…**; at the usage cap also **Go on past the cap once** |
| Paused | "Paused by <name> at 10:41, while scoring try 17" | **Stop…**, then **Resume** (primary) |
| Ended | why it ended: "Ended after 16 tries: the Agent had no idea left", with the Agent's words | **Copy the set-up**, then **Make a Task from try <n>** (primary) once a try was kept, while that try has no Task but a Dropped one; **Run the final check** first, when a try was kept and its final check wasn't run or failed |

- Which try the next step names is [2.21's](../2.21-experiments.md#a-task-from-a-try).
- A Draft whose set-up [can't start yet](../2.21-experiments.md#the-start) lists every reason under the bar's words, after "Before it can start:", and **Start** is disabled meanwhile; the final check's own are in its card alone.
- A start refused all the same shows the alert "The Experiment wasn't started" with every reason under the bar.
- Scored, with no try made yet, it says "The start is scored: 61.2 s" and "The score every try has to beat."
- **Go on past the cap once** refused, as when no cap holds it any more, shows the alert "The Experiment didn't go on" with every reason under the bar.
- A Draft whose start failed shows the alert "Couldn't start: <reason>" under the bar, with the command, how it exited, the end of its output and **Change the set-up**, or **Change the label** when no line had it.
- When it was the final check that failed, the alert says only "Couldn't start: its final check didn't run through.", and the Final check card under it has the command, why and the output, to users alone.

### The start

- A card from the moment it starts, which stays once the start is scored and after it failed; Stop before any try takes it away.
- Its subtitle names the commit scored.
- The starting score, the median of the runs, with "Steady: every run gave the same" or "Varying: its runs differed by 4.1%"; while they go on, "The score of the runs so far", and neither word before a second run.
- A line per run, in order: the install, the commands before, each run of the score command and of the checks. Each has its command line and:
  - the numbers it printed, "Done" or "Passed";
  - running: how long so far; to come: "Next", then "Then";
  - failed: "Exited with code 1" or "Failed", and "Not run" for those after it.
- **Show the output** on each run that ended opens the end of what it printed under it, or "It was removed after 30 days." ([2.21](../2.21-experiments.md#output-kept)).
- Under them each check, with its number at the start and **Passed**, **Didn't pass** or **Not run**; the final check's row is marked private.

### Score card

- Shown once a try has finished.
- The start's score, an arrow and the best score, with the difference from the start; while nothing beat it, the start's score alone and "No try was kept so far, so the start is still the best."
- "Try 14 is the best so far: <change>."
- The chart, named "Scores by try", the tries along the bottom:
  - the best score as a green line in steps, one step per kept try, the ground between it and the start tinted;
  - the start as a dashed line;
  - a dot per try at its score: filled when Kept, hollow when Undone, a cross at the foot with No score;
  - a spinner at the try being made or scored, and the tries left of the budget shaded, with "8 left".
- A dot is a button named "Try 14, 41.8 s, Kept" that opens its try; the open try's dot is ringed.
- The legend names the marks and says "Lower is better" or "Higher is better".
- The foot says whether the score is [steady or varying](../2.21-experiments.md#steady-and-varying-scores), from how much an improvement counts, and, while it varies, that a try takes twice the time and, from a spread of 5%, that more runs per try would lower it.
- The ranking holds all the chart shows, in words.

### Budget card

- Beside the Score card, under it while the page is narrower than 960px.
- A bar each for Tries, Tokens ("1.1M of 3M", or "1.5M, no limit"), In a row with nothing better ("2 of 10", left out while switched off) and, while it goes on, the engine's window nearest its usage cap, the cap marked on it.
- A bar turns amber from 90% of the tries, from 8 of 10 in a row, and at the usage cap.
- While it goes on: **Raise…**, and "Gave way 3 times so far. No finished try was lost." ("once" for one, left out for none). Once Ended: "Scoring uses no tokens."

### Final check card

- Shown when the Experiment has a [final check](../2.21-experiments.md#the-final-check) and a try has finished, or when it kept the start from going through; with a lock and "Only users see this".
- The start's final score, "the final score to beat", then each of the last 3 kept tries with its score, its final score and **Holds up** (green) or **Doesn't hold up** (amber), "Running…" or "Next", or why it failed.
- Before the tries have ended it shows the start's alone.
- Its foot says in a sentence when the best try doesn't hold up, and that the ranking stays as it is.
- Not run, or failed: why, such as "Not run, as you stopped the Experiment at once.", with **Change…** for its command, which opens the window **Change the final check**.
- **Show the output** on each run that ended, as at the start.
- Run after the end, it shows how far it is here, with **Stop**, and the Experiment stays Ended.
- This card, the final check's part of the set-up, its lines on a try and, once it has run at the end, the button that makes a Task from the try it chose are marked `data-private` ([6 Page bridge](../6-permissions-and-safety.md#page-bridge)).

### Tabs

- **Tries** with its count of finished tries, **Set-up** and **Thread**; before the first try begins only Set-up.
- Tries and Thread stay when the Experiment ends during its first try.

### Tries tab

- The list beside the open try, the next step's try open first, else the best place.
- The head switches the list between **Ranking** and **As they came**.
- A row: its place, its score and the difference from the start, its change, "Try 14" and why it was undone, and its result: **Kept** (green), **Undone** (neutral) or **No score** (neutral); once the final check comes to it, a line with its final score and **Holds up** or **Doesn't hold up**, marked private.
- A try that isn't finished has no place, and stands last in the ranking.
- The start stands among them at its own score, with its runs; it opens nothing.
- With the page narrower than 900px only the list or the open try shows, with **All tries** back to the list.

### An open try

- Its result, "Try 14" and its place, **Make a Task** when it has a score and no Task but a Dropped one, then its change as the title.
- The Task made from it, with that Task's state, while it has one.
- Undone: an alert with why, amber when it has no score.
- Its reason, in the Agent's words.
- **Score**: this try's score beside what it was held against; while the score varies, each run as a dot on one scale, the median as a line, for the best and the try, with "Beside the start, 45.1 s stands at 41.8 s."
- **Final check**: its final score, Holds up or Doesn't hold up, and the start's, once it ran.
- **Checks**: each with its figures ("412 → 366") and **Passed**, **Didn't pass**, **No worse**, **Got worse** or **Not run**.
- **Changes**: **This try alone** or **Everything up to it, 4 tries**, the files with their lines added and removed, and their diff; "No change was finished, so none is kept." for a try cut off before that.
- **Output of <command>**, folded, with the line the score was read from marked; "Its output was removed 30 days after the Experiment ended." once it was.

### Set-up tab

- Every part of the set-up in words, read-only; a Draft has **Change**.
- Once started: "Fixed since it started, but for the budget, which can be raised."
- The final check's command shows here to users alone, with the lock; "None" without one.

### Thread tab

- The Experiment's own Thread, read-only: what The Office told the Agent, and what the Agent wrote and did ([thread.md](thread.md)).
- Its foot: "Only The Office and <name> write here. It opens no Decision, so it never waits for you."

## Windows

### New Experiment and Change the set-up

- One window in parts, each with its line of help beside the fields:
  - **What to improve**: Project, Title, Goal;
  - **The score**: Score command (the Project's commands, the command line shown under it), Runs before it, Score's label, Better is **Lower** or **Higher**, how many times it runs per try and for how many minutes at most, and the smallest improvement;
  - **Checks**: a row per check, **Must pass** with a command, or **Must not get worse** with where it is read from, its label, which way is better and how much worse it may get; **Add a check**;
  - **What may change**: Files that may change, with how many files each matches now under them, and Never these; the note "What The Office can't tell";
  - **Budget**: Tries, Tokens, and the switch "Also end when nothing is better" with, while on, **Tries in a row**;
  - **Final check**: the switch "Check the best tries at the end"; on, the note "Only users see this part" ([2.21](../2.21-experiments.md#how-it-stays-hidden)) over Command line, Data folder (with the warning of a Project whose Run environment is Off), Score's label, Better is and its minutes at most;
  - **Who runs the tries**: Person, Engine, and a slider for each window of the engine, or one for its Daily cap, with the use now marked under it.
- **Save and start** (primary) and **Save as Draft**; closing with something entered asks first.
- Save as Draft needs a Project and a title alone, and refuses what is given and can't work: the alert "The Experiment wasn't saved" names every reason, and each field its own.
- The final check is saved after the rest. When it alone is refused, the set-up stays saved, the alert "The set-up is saved, but its final check wasn't" says why, and the window stays open on the Draft.
- Save and start refuses what [can't work](../2.21-experiments.md#the-start): the alert "The Experiment wasn't started" names every reason, and each field its own.
- Toasts: "Started. The start is scored first." and "Saved as a Draft."; its page opens. **Copy the set-up** says "Copied as a Draft." and opens the copy.

### Make a Task

- "Make a Task from try <n>", with an alert first:
  - "main has 34 new commits since", when the change still fits, its score measured without them; none when the base branch hasn't moved;
  - "The change no longer fits: 2 files conflict", naming them;
  - "This try was undone", with why.
- **Title** and **Description**, filled in ([2.21](../2.21-experiments.md#a-task-from-a-try)); a line of where the Task goes and what its branch starts with; **Make the Task** (primary).
- Toast "Task made in Backlog, with the change on its branch.", with a link to the Task. A refusal keeps the window open under the alert "The Task wasn't made", with every reason.

### Stop…

- "Stop <title>": **Stop after this try**, chosen first, or **Stop now**, each with what happens to the running try and, with a final check, whether it is run.
- "The 16 finished tries stay, and you can make a Task from any of them. It can't be started again."; **Stop the Experiment** (danger).
- During the final check it says that only that is cut off, and can be run again.
- With no try being made or scored, it asks nothing but to confirm; before the first try it says the Experiment goes back to Draft and the scores of its start are dropped.

### Raise the budget

- **Tries** and **Tokens**, each with what is spent and the least it can be; **Save**.

### Remove

- "Remove <title>?", saying what goes with it and that the Tasks made from it stay; **Remove the Experiment** (danger). One that is going on is stopped first, which the window says.

## Phone

- The control bar's buttons stand under its words, at least 44px high.
- The cards stand one under another; the chart is lower and keeps its dots, and the ranking under it opens the same tries.
- The list's rows put the chart in small and the figures under the title; the tokens aren't shown.
- The windows fill the screen; a set-up part's help stands over its fields ([4.1 › Windows](../4.1-ui-rules.md#windows)).

## States

- Loading: nothing is drawn until the Experiments are read; an Experiment's page until it, its tries and its final check are read.
- Error: a danger alert with the service's message.
- No Experiment at all: "No Experiments yet", with when one helps and **New Experiment**.
- All in other Projects: "No Experiment in the Projects shown."
- Missing: an empty state with **Back to Experiments** and the service's message, as one can be removed.
- The page follows the Experiment's events, so a finished try, a hold or an end shows at once; a try the user opened stays open.

## Domain facts

- [Experiments](../2.21-experiments.md): [States](../2.21-experiments.md#states), [A try](../2.21-experiments.md#a-try), [Comparing a try](../2.21-experiments.md#comparing-a-try), [The ranking](../2.21-experiments.md#the-ranking), [What ends it](../2.21-experiments.md#what-ends-it), [What is kept](../2.21-experiments.md#what-is-kept).
- Related screens: [work-board.md](work-board.md), [project-page.md](project-page.md), [task-page.md](task-page.md), [now.md](now.md), [activity.md](activity.md), [stats.md](stats.md).
