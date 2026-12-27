# Ideas section

Covers: the Ideas section of Work, New Ideas and their cards, shaping an Idea into a Task or an Initiative, planning it at once, editing, attaching, removing Attachments, dropping and restoring, an Idea's History, an Idea's waits, its Roadmap, Shaped and Dropped Ideas, a linked Idea.

## Where it is

- Route: `/work/ideas`, a section of Work in the rail ([work-board.md](work-board.md#sections)).
- A link to an Idea, as one mentioned in a chat, is `/work/ideas?idea=<id>`: the page scrolls to that Idea, centred, and marks it (`aria-current`, the `linked-to` outline).
- An Idea is captured with the top bar's **Idea** ([shell.md](shell.md)); this section has no capture button.
- The section shows a count of the new Ideas while it is above 0 ([work-board.md](work-board.md#sections)).

## Layout

- The note of Ideas in other Projects, above the page.
- Two panels side by side: **New** (with its count) and **Shaped** (with its count).
- The Shaped panel ends with the **Dropped** fold.
- On a phone the two panels stack in one column, each as wide as the page.

## Project filter

- The page shows the Ideas whose Project the Project filter shows; an Office-wide Idea (no Project) follows the filter's own rule ([shell.md](shell.md)).
- The Idea a link opened at shows whatever the filter is.
- The note "<n> more Ideas in other Projects" with **Show all projects** counts the Ideas the filter hides.

## New panel

- Heading: lightbulb icon, **New**, count.
- One Idea card per new Idea, in the order the service lists them.
- A danger alert with the error's message shows above the cards when the Ideas can't be read.
- Empty: `No new Ideas. Capture one with "Idea" in the top bar.`

### Idea card

- The card is an article labelled by the Idea's title.
- Head: lightbulb icon, the title, and the **More** menu (label "More for <title>").
- Under it: the Project chip, then "· <name> captured it · <day and clock>". The name is "You" for the signed-in user ([shell.md](shell.md)).
- Under that, for an Idea found while working on a Task: "Found while working on <Task>", the Task's title with its icon linking to its page, or "a Task no longer readable" once it can't be read ([2.1.3](../2.1.3-tasks.md#found-while-working-on)).
- The notes, when there are any, rendered as Markdown as a turn's text is ([thread.md](thread.md#the-log)), their links to Tasks, Initiatives and Ideas shown as chips.
- The Idea's waits, when it has any or something waits for it ([Waits](#waits)).
- The Idea's Attachments as a gallery ([2.1.2](../2.1.2-ideas-and-attachments.md)).
- A row of actions, as many as fit one line; the More menu lists every one.
- Last, a fold **History** (history icon), folded; the History is read only once it is unfolded ([History](#history)).
- While the Idea is in a Roadmap, the line under the head ends with the Roadmap chip: route icon and the Roadmap's name, linking to its page ([2.1.7](../2.1.7-roadmaps.md#items)).
- While it waits for something not yet Done, the head shows a **Waiting** badge after the title, tooltip "Waits for <name>", the first not Done, with "and N more" after it.

### Waits

- Two lines, each shown while it has an entry ([2.1.4 Waits for](../2.1.4-initiatives.md#waits-for)):
  - "Waits for" and a chip per Idea or Initiative the Idea waits for: lightbulb or flag icon, its title or name linking to it, its Project chip, and its state, "done" or "dropped" (struck through) when it is;
  - "Waited for by" and a chip per Idea or Initiative that waits for it, in the same form.
- Each chip of "Waits for" has a remove button, "Stop waiting for <name>"; toast "<title> no longer waits for <name>."
- **Add a wait…** (in the More menu) opens the window "What does <title> wait for?": one search field over Ideas and Initiatives in every Project, labelled "Idea or Initiative", which offers new Ideas and Initiatives Shaping, Active or Done, and the button **Add**; toast "<title> now waits for <name>."
- The alert "The wait can't be added" shows a refusal, such as a cycle, in the service's words ([2.1.4](../2.1.4-initiatives.md#waits-for)).
- The waits are read with the Ideas, so a change by anyone shows at once through the work events.

### History

- One row per entry, oldest first: "Captured by …", "Moved from Ready to Planning by …", "Title edited by …", "Dropped by …", each with its day and clock.
- Who reads as [2.1.3 History](../2.1.3-tasks.md#history) names them: "the user Ann Lee", "the person in the Role planner".
- Empty: "Nothing has changed yet."; a failed read shows a danger alert "The History wasn't read" with the service's message.
- Rules: [2.1.3](../2.1.3-tasks.md#history).

### Idea actions

- Each is coloured by its tone, in the buttons and in the More menu ([Action tones](../4.1-ui-rules.md#action-tones)).
- **Shape into a Task** (list-checks icon): makes a Feature Task in Backlog in the Idea's Project; toast "<title> is a Task in Backlog."
  - It is a split button: its arrow, "Shape into a Task of another Kind", offers **Shape into a Feature Task**, **Shape into a Bug Task** and **Shape into a Chore Task**, each with its Kind's glyph ([2.1.2](../2.1.2-ideas-and-attachments.md#idea)).
  - Shaping a Bug from an Idea with no notes gives the Task the Bug outline as its Description ([shell.md](shell.md#create)); an Idea with notes keeps its notes, whatever the Kind.
- **Plan as a Task with <name>** (map icon), "whoever holds Plans" when nobody holds it; offered only while someone holds Plans. It makes the Task in Backlog and opens <name>'s planning Thread on it, as Plan with… does; toast "<title> is in Backlog: talk it through with <name>, who moves it to Planning when you ask." and the Task page opens on <name>'s tab ([task-page.md](task-page.md)).
- **Shape into an Initiative with <name>** (flag icon), "Shape into an Initiative" when nobody holds shaping; makes an Initiative in Shaping and opens its page ([initiative-page.md](initiative-page.md)).
- A refusal shows as a toast with the service's reason.
- An action that is pending can't be chosen again.
- The same actions show in a new Idea item's menu on its Roadmap's page ([roadmaps.md › Item menu](roadmaps.md#item-menu)).

### Which Project is the Task in?

- A window that opens when the Idea is Office-wide and **Shape into a Task** or **Plan as a Task** is pressed: "<Idea> is Office-wide. A Task belongs to one Project."
- The Project in the [Project picker](shell.md#project-picker) (the first option offered chosen), and the confirming button named as the action that opened it.
- For Shape into a Task, a **Kind** row as in New Task, on the Kind chosen from the split button (Feature for its main part).
- The alert "The Idea can't be shaped" shows the service's reason.

### More menu

- The actions above, then a divider.
- **Edit…**: the window "Edit the Idea" with **Idea** (placeholder "Show battery level on the device list"), **Notes** (hint "Optional. Type @ to mention a Task, Initiative, Decision or Idea.", three rows, saved with each mention as a Markdown link to its page, as a Task's Description is) and **Where** (Office-wide or one Project, in the [Project picker](shell.md#project-picker)), the button **Save**; toast "Idea saved: <title>." The alert "The Idea can't be saved yet" shows a refusal. Closing with changes asks first.
- **Attach…**: adds an Attachment ([2.1.2](../2.1.2-ideas-and-attachments.md)).
- The More menu has **Attach from a Files space…** right after **Attach…**, which opens the [Files space picker](files-space-picker.md#attaching) to attach files and folders as Files space links ([Task page › Files space links](task-page.md#files-space-links)).
- **Remove Attachments…** (list-checks icon), after Attach…: starts a selection above the card's gallery, which is the Task page's ([Attachments tab](task-page.md#attachments-tab)) with "this Idea" for "this Task"; it is disabled when none of the Idea's Attachments was added by the signed-in user.
- **Add a wait…** (hourglass icon): the window of [Waits](#waits).
- **Add to a Roadmap…** (route icon), while the Idea is in none: the window "Add <title> to a Roadmap" with a select of the Roadmaps not archived, labelled "Roadmap", and the button **Add**; toast "<title> is in the Roadmap <name>." The alert "The Idea can't be added" shows a refusal ([2.1.7](../2.1.7-roadmaps.md#items)).
- **Take out of the Roadmap** (route icon), while the Idea is in one, in place of Add to a Roadmap…: toast "<title> is no longer in the Roadmap <name>."
- **Copy link**: copies the Idea's link ([shell.md](shell.md)).
- A divider, then **Drop** (danger): toast "Idea dropped: <title>."; the Idea moves to Dropped.

## Shaped panel

- Heading: check icon, **Shaped**, count.
- A row per shaped Idea: its title, its Project chip, and "· became <link>" to the Task (list-checks icon, its title) or to the Initiative (flag icon, its name); the day it was captured at the end.
- A row has no actions.
- Empty: "None yet".

## Dropped fold

- A fold at the end of the Shaped panel: archive icon, "Dropped · <count>".
- It opens by itself when the linked Idea is among them.
- A row: the title, "dropped <day>", and **Restore**.
- **Restore** puts the Idea back among the New ones; toast "<title> is back among the new Ideas."; a refusal shows as a toast.

## States

- Loading: no cards until the Ideas are read; the empty line of New shows only once they are read.
- Error: the danger alert above the cards of New.
- Shaped with no row: "None yet". Dropped with none: the fold shows "Dropped · 0".
- A shaped Idea whose Task or Initiative isn't read yet shows no "became" link.
- Narrow window: the actions that don't fit a card's row are hidden and stay in its More menu.

## Domain facts

- [Ideas and Attachments](../2.1.2-ideas-and-attachments.md).
- [Work](../2.1-work.md): [Task states](../2.1.3-tasks.md#task-states), [Defaults](../2.1-work.md#defaults).
- [Initiatives](../2.1.4-initiatives.md), [Planning and start](../2.1.5-planning-and-start.md).
- [Waits for](../2.1.4-initiatives.md#waits-for), [Roadmaps](../2.1.7-roadmaps.md).
