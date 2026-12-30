# The shell

Covers: the rail and its two states, a surface's sections in the rail, the Files spaces item and its progress panel, the Tool shelf item, the phone's Tab bar, More sheet, section sheet, top bar and Home Screen, the top bar (title and crumb, Project filter, search, Create, fire alarm control, user menu, Chat button), the Theme menu, the status strip and its figures (the Activity figure among them) and the Figures sheet, the Needs you panel, the chat drawer and its Share this tab button, toasts, the Office messages slot, the Workstation figure, the Test instance banner.

## Where it is

- Every signed-in page opens in the shell, except `/setup`, which has its own small frame ([sign-in.md](sign-in.md)).
- `/sign-in` is drawn bare, outside the shell.
- The shell shows only once `GET /account` has answered, and only then connects the event stream.
- Which frame a page gets follows the matched routes, never the location.

## How a page's data is read

- As a signed-in page opens, its reads wait until the event stream's subscription is in place, 500 ms at most, so no event between subscribing and reading is lost.
- A connection that fails lets the waiting reads go at once.
- Once the subscription is in place, everything read before it is read again: the account and First-run setup always, and the page's own data when its reads went out without it.
- Every reconnect reads everything again.
- Reads wait only as a page opens: neither a page change within the app nor a reconnect holds them. Signing in again in the same tab is a new opening.
- Changes the user makes, the sign-in pages and First-run setup's page never wait.
- An event that comes while a query's first read is on its way has it read again once it is answered.

## Layout

- A grid: the rail in column 1 (on a phone the [Tab bar](#phone) takes its place, below the page); the top bar (56px), the status strip and the page in column 2; the chat drawer in column 3 under the strip.
- Page, top to bottom: top bar, status strip, `main` (the page, scrolling).
- The status strip's height (52px, or 94px at two rows; one row of 40px on a phone) sets the grid's second row.
- The open chat drawer pushes the page aside; at 601-900px it lies over it; at 600px and under it fills the window ([the chat drawer](#the-chat-drawer)).
- A page lays itself out by its own width (`@container page`), so an open drawer folds it; only what is on the body keeps `@media`.
- The side panels (the chat drawer, the Needs you panel, the Activity panel, the conversation's drawer, and the Live view's People list) slide in from the window's right edge and back out to it, in each of their places, the dimmed backdrop of one lying over the page fading with it ([4.1 Defaults](../4.1-ui-rules.md#window-and-panel-motion)); under reduced motion they appear and go at once.
- Toasts stack in the page's corner.
- While an upload, a move or a copy of a Files space runs, the Files spaces' [progress panel](files-spaces.md#progress-panel) sits in the page's bottom-right corner, above the toasts, on every page; on a phone it is a strip above the Tab bar.
- In a test instance of The Office the grid gets a row above the rail and the top bar for the [Test instance banner](#test-instance-banner).
- The shell is `100dvh` high (less the banner) and pads left and right by the safe areas ([Phone](#phone)).

## Test instance banner

- On a phone it is one 28px line ([Phone](#phone)).
- Shown on every page of a service started with `OFFICE_TEST_INSTANCE=true`, `/sign-in` and `/setup` included, above the rail and the top bar; it can't be closed.
- Amber (the warning tones), with a filled "Test instance" mark, so it is never taken for the real Office in the next tab; `role="note"`.
- The web reads `testInstance` from `/api/health`, which needs no sign-in.
- Why: [6](../6-permissions-and-safety.md#test-instances).

## Rail

- A nav named "Surfaces", shown above 600px; on a phone the [Tab bar](#phone) replaces it. At its head The Office's logo, a link to `/now` named "The Office".
- Items in order: **Now** (`/now`), **Work** (`/work`, also active on `/tasks/…`), **Projects** (`/projects`), **Servers** (`/servers`, server icon; [servers.md](servers.md)), **Files spaces** (`/files-spaces`, folder icon; [files-spaces.md](files-spaces.md)), **Tool shelf** (`/tools`; [tool-shelf.md](tool-shelf.md)), **People** (`/people`), **Stats** (`/stats`; also matches `/stats/system-health`), **Live view** (`/live-view`).
- Files spaces has no sections in the rail: its Files spaces and Project spaces are listed on its page, as they are the user's own and come and go. So are Servers' Servers and the Tool shelf's tools.
- Then a spacer, then **Settings** (`/settings`), **Theme**, and the toggle.
- The active item is marked `aria-current="page"`.
- Two states: icon-only, with each label as a tooltip beside the icon; or expanded, with each label beside its icon, and no tooltips.
- The logo at its head is the icon, the open door alone, in the icon-only rail, and the full logo, the open door and "the office", in the expanded one; the open door keeps its size and place as the rail opens. Each shows its light version in a light palette and its dark version in a dark one.
- The toggle at its foot reads "Expand sidebar" / "Collapse sidebar".
- The choice is kept in this browser's local storage, never sent to the service; icon-only when none is kept or storage is blocked.
- The rail sets its own width and the grid follows it.
- The Needs you count is never a rail badge; the only counts the rail shows are Work's section counts ([A surface's sections](#a-surfaces-sections)).
- Between the logo and Settings the rail's list scrolls by itself in a short window, with a fade at its foot; Settings, Theme and the toggle stay put.

### A surface's sections

- A surface with sections lists them under its own item; **Work** (nine), **People** (two) and **Stats** (two) have them, in order:
  - Work: **Tasks** (`/work`), **Ideas** (`/work/ideas`), **Initiatives** (`/work/initiatives`), **Experiments** (`/work/experiments`, [experiments.md](experiments.md#where-it-is)), **Roadmaps** (`/work/roadmaps`), **Pull requests**, **CI runs**, **Days**, **Archived**;
  - People: **People** (`/people`; a person's page and `/hire` belong to it) and **Authority** (`/authority`);
  - Stats: **Tokens and cost** (`/stats`) and **System health** (`/stats/system-health`).
    - Not built yet: a third, **Pipelines** (`/stats/pipelines`, [stats.md](stats.md#pipeline-heat)).
- Each is a link to its route, in a list named "<Surface>'s sections" ("Work's sections", "Stats' sections") inside the nav "Surfaces".
- Only Work's sections have counts, which follow the Project filter and read the same lists as the boards, so their events keep them current:
  - Tasks: those neither Done nor Dropped;
  - Ideas: the new ones;
  - Initiatives: those Shaping or Active, not archived;
  - Experiments: those Running, Held and Paused;
  - Roadmaps: the active ones, neither archived nor All done;
  - Pull requests: the open ones;
  - CI runs: those Queued or Running;
  - Days and Archived have none.
- A link's accessible name includes its count ("Ideas, 3 new").
- Exactly one item of the list has `aria-current="page"`: the section shown; Tasks on a Task's page, Initiatives on an Initiative's page, Experiments on an Experiment's page, Roadmaps on a Roadmap's page, People on a person's page and on `/hire`.
- The surface stays a link to its first section; it is lit (fill and ember bar) only while its sections are folded; on one of its pages the section shown is lit instead.
- Expanded rail (208px):
  - the sections are listed under the surface on every page, indented on a guide line that starts under its icon;
  - rows are 32px, under the surface's 40px, each with a 15px icon, its name and its count at the end while above 0;
  - the section shown has the active fill, its name a step bolder and the ember mark on the guide line beside it;
  - a chevron at the surface's end folds the list, named "Hide <Surface>'s sections" / "Show <Surface>'s sections" ("Hide Work's sections");
  - each surface's fold is kept on its own in this browser's local storage, never sent to the service; the sections are shown when none is kept or storage is blocked.
- Icon rail (56px):
  - while a page of the surface shows (a section, or a Task's, Initiative's or Experiment's page for Work) a tray of 32px icons, one per section, hangs under it, on the sunken surface with a fine border, in a group named "<Surface>'s sections"; elsewhere the tray is gone;
  - the section shown is raised (raised surface, a hairline, a shadow) with the ember bar at the rail's edge;
  - each icon's tooltip is its name and count ("Ideas · 3 new"); no number is drawn on the icon rail, and never a badge.
- Every section is a link in Tab order; nothing opens on hover alone.

## Theme menu

- The rail's **Theme** item opens a 180px menu; its tooltip is hidden while the menu is open.
- Heading **Palette**: one row per palette, with its swatch and name, a check on the one in use.
- Heading **Density**: **Compact**, **Comfortable**, **Relaxed**, each with an icon (`rows-4`, `rows-3`, `rows-2`), a check on the one in use.
- Until a palette is chosen the system's light or dark is shown.
- A choice is saved to the account (`PUT /account/appearance`), as in Account › Appearance ([account.md](account.md)).

## Top bar

- Left: the page's title as `h1`, then its crumb: a parent link, " › ", then the crumb text.
- The title and crumb come from the page; a route without its own uses its static title.
- Right, in order: Project filter, search, **Create**, fire alarm control, user menu, Chat button.
- At 900px wide and under the search is hidden and a button keeps its mark alone (the words "Create", "Sound the alarm", "All clear…", the user's name and "Chat" are hidden); under 720px the bar's padding shrinks and the Project filter shows no label.
- On a phone the bar is another one: Back, the mini title, Search as an icon button, and no user menu or Chat button ([Phone](#phone)).
- The bar never makes the window scroll sideways.

## Phone

- A phone is a window 600px wide or less (`@media (max-width: 600px)` on the body), the width at which the chat drawer fills the window; a phone held sideways (601-900px) gets the layout above.
- Pages still lay out by their own width (`@container page`).
- The shell is `100dvh` high, less the Test instance banner, and pads left and right by the safe areas; Sign in and First-run setup are `100dvh` too; the viewport has `viewport-fit=cover`.

### Tab bar

- A nav named "Tab bar" at the foot replaces the rail: 56px high plus the bottom safe area, five equal tabs, each an icon over its label, with no tooltips.
- In order: **Now**, **Work**, **Chat**, **Needs you**, **More**.
- The tabs work like radio buttons: one view shows, and exactly one tab is lit (`aria-current="page"`): **Chat** while the chat drawer is open, **Needs you** while its panel is open, **More** while its sheet is open, else the page's tab.
- **Now** and **Work** are links, lit on their pages; Work is lit on a Task's page too, and while the [section sheet](#section-sheet) is open on a Work section. Pressing one closes the chat drawer and the Needs you and Activity panels and shows the page; a panel's history entry is replaced, so Back returns to the page and never reopens what was left.
- **Work** pressed while a Work section shows opens the section sheet; pressed elsewhere (a Task's, an Initiative's and an Experiment's page included) it goes to `/work`.
- **Chat** has the [Chat button](#chat-button)'s name, face and dot, and opens the chat drawer; pressed while lit it leaves the drawer open, and the drawer closes by its ×, Back or another tab.
- **Needs you** shows a badge with the Needs you count, none at 0, and opens the [Needs you panel](#needs-you-panel), closing the chat drawer; pressed while lit it leaves the panel open.
- **More** opens the [More sheet](#more-sheet); it is lit on Projects, Servers, Files spaces, Tool shelf, People, Stats, Live view, Settings and Account while no drawer, panel or sheet but the section sheet covers the page. People and Stats have no tab: their section sheet opens from the top bar.
- The Tab bar is hidden while the on-screen keyboard is open ([On-screen keyboard](#on-screen-keyboard)).

### More sheet

- A [Sheet](../4.1-ui-rules.md#sheets) whose head shows the user's name and email.
- Its body lists, in order: Projects, Servers, Files spaces, Tool shelf, People, Stats, Live view and Settings (the rail's own list, rows 48px high); then **Theme**, with the Palette swatches and Density as a segmented control; then **Account** and **Sign out**.
- Each item does what its rail or menu item does ([Theme menu](#theme-menu), [User menu](#user-menu)).
- A surface or Account closes the chat drawer and the panels as it shows its page.
- A surface, Account or Sign out closes the sheet; a Palette or Density choice applies at once and leaves it open, the choice marked.

### Section sheet

- A [Sheet](../4.1-ui-rules.md#sheets) titled with the surface's name (**Work**, **People**, **Stats**), opened by the top bar's section switcher ([Top bar on a phone](#top-bar-on-a-phone)) and, for Work, by the Tab bar's Work pressed on a Work section.
- Its body lists the surface's sections ([A surface's sections](#a-surfaces-sections)): one 48px row each, with its icon, name and count while above 0, and a check on the section shown.
- A row goes to its section and closes the sheet; Back, × or a press outside closes it.
- It adds one history entry, as every Sheet does ([Panels, windows and Back](#panels-windows-and-back)).
- A Task's page, an Initiative's page, an Experiment's page, a person's page and `/hire` keep Back and have no switcher.

### Top bar on a phone

- 48px high plus the top safe area.
- A page without a parent shows its title; a page with a parent shows **Back** (a chevron, named "Back to <label>") and its title becomes the mini title, shown once the page has scrolled.
- On a section of a surface with sections (Work, People, Stats) the title is a button, the section switcher: the surface's name, small, over the section's name and a chevron, named "Work: Tasks. Choose a section" or "People: Authority. Choose a section"; it opens the [section sheet](#section-sheet).
- A Settings or Account section has no parent: it shows **Back to Settings** or **Back to Account**, and the section's name is its mini title.
- The crumb is hidden.
- Kept: the Project filter, **Search** as an icon button, **Create** and the fire alarm control, each at least 44 by 44px; the fire alarm is always in the bar.
- Search opens its field across the whole bar and closes as the wide search does ([Search](#search)).
- The user menu and the Chat button are hidden: they have moved to the More sheet and the Chat tab.

### Test instance banner on a phone

- One 28px line under the top safe area, without the variable's name `OFFICE_TEST_INSTANCE`; the words stay, cut with an ellipsis.

### Status strip on a phone

- The strip is one row of 40px, chosen by the phone test in code, not by the strip's width, so it never shows both the wide and the phone strip.
- Left to right: **Activity**, the fullest engine's **5-hour window**, a spacer, and a chevron button named "Every figure and the Office Notifications".
- Activity shows its count, with "· N other" from 460px.
- The 5-hour window shows the fullest engine's meter and %, with "· 7d N%" from 420px and "resets 14:20" from 460px.
- The chevron button shows a dot while Office Notifications exist, and is danger while the fire alarm is on.
- Needs you's count is not in the strip; it shows on the Needs you tab ([Tab bar](#tab-bar)).
- Pressing Activity opens the [Activity panel](activity.md).
- Pressing the window or the chevron button opens the **Figures sheet**.

#### Figures sheet

- A [Sheet](../4.1-ui-rules.md#sheets) titled "Status strip" with rows 48px high.
- Rows in order: the fire alarm (while it is on), Needs you with its count, Activity, every engine's 5-hour and 7-day windows, Desks in use, Tokens today, the Workstation (its Medium window) and the Office Notifications.
- Pressing a row closes the sheet and opens what the same figure opens in the wide strip ([Status strip](#status-strip)).

### On-screen keyboard

- The keyboard counts as open while focus is in a text box, a text field or an editable area on a phone.
- While it is open the Tab bar and the **Conversation** button are hidden and their room is given back to the page.
- The chat drawer and a conversation's drawer end at the visible part of the window, so the message box stays above the keyboard.
- The viewport asks the browser to resize the page for the keyboard; where a browser doesn't, the app follows the visible part of the window itself.

### Home Screen

- Add to Home Screen opens `/now` standalone, named "The Office", with The Office's icon, its light version on the Light background, as its icon.
- The status bar is translucent over the top bar's safe area.
- The browser's theme colour follows Light or Dark by the system setting.
- Nothing works offline.

### Panels, windows and Back

- The Needs you panel, the Activity panel and Search run from under the top bar (or the Test instance banner) down to the Tab bar, which stays visible and pressable.
- On a phone the chat drawer fills the window, so it closes as a panel opens (the Needs you or Activity panel, from any place that opens it), and the panels close as it opens; above 600px it stays open beside the page and the Needs you panel opens over it.
- Their close buttons are at least 44px; Search has a **Cancel** text button.
- A window of Medium, Large or Extra large size fills the screen (`100dvh` less the Test instance banner, the safe areas, no radius) and has no Maximize; a Small window is a bottom Sheet ([4.1 Phone](../4.1-ui-rules.md#phone)).
- Every menu opens as a Sheet, its items 48px high, with no `menu` role.
- A window's bar runs: its main action, widest; **More actions**, a Sheet of its other actions; **Close**.
- An open step takes the body's place.
- Toasts and touch rules: [Toasts](#toasts), [4.1 Phone](../4.1-ui-rules.md#phone).
- Each window, step, Sheet, panel and Search adds one history entry; Back closes the topmost first.
- ×, Close, Esc and a press outside go back when the layer's entry is on top.
- Closing by an action that navigates (Open Changes, Submit) never goes back past the new page, and a replace never closes a layer.
- At every width the Needs you and Activity panels' × goes back, past the entries left by windows opened from the panel and closed by their own action, so Back after × doesn't reopen the panel.

## Project filter

- A button named "Project filter: <label>" with `aria-haspopup`; the label is **All projects**, the one Project's name, or "<N> projects".
- While narrowed, the button shows up to 3 Project marks and is marked narrowed; while on All projects it shows the `layers` icon.
- It opens a group "Projects shown": first **All projects** (choosing it closes the menu), then each Project with a check, its mark and its name.
- Pressing a Project turns it on or off and the menu stays open; the last one shown stays on, as none is no choice.
- Turning every Project on counts as **All projects**, so Projects added later show.
- Each row has a crosshair button, "Show only <name>" (title the same), which shows that Project alone and closes the menu.
- Under 720px the menu is fixed to the window's right, 52px from the top.
- The choice is kept in this browser's local storage (`the-office.project-filter`), never in the address, so no Saved view holds it; another tab's change is followed.
- Projects the service no longer has are left out of the filter.
- The filter narrows Needs you (on Now, in the panel and in the strip), Running, Queue, Shaping, Since you left, and every Work section, with the rail's Work section counts; the rail shows Work's section counts and no other count ([now.md](now.md), [work-board.md](work-board.md)).
- What it leaves out is counted in a note: "N more <things> in other Projects", with **Show all projects** at its end, which turns the filter back to All projects.

## Search

- A combobox named "Search The Office", placeholder "Find a Task, person, Idea…", with a shortcut hint: `⌘K` on Mac and iOS, `Ctrl K` elsewhere.
- ⌘K or Ctrl+K focuses and selects it from anywhere in the app and opens it.
- It reads `GET /search` for the words typed, with the Project filter; the words are at most 12, letters and digits only, lower-cased, each once, each matched as the start of a word.
- People are matched here, from those hired (not let go), by name or title, each word as the start of a word.
- Results are listed in groups, in this order, a group with nothing left out: **Tasks**, **Initiatives**, **Ideas**, **People**, **Documents**, **Files**.
- **Files** holds the files and folders of every Files space whose name matches, read from the index; the Project filter doesn't narrow it, and an option shows its kind's icon, its name and "<Files space> › <folder path>" in place of Project marks ([2.17 Search](../2.17-files-space.md#search)).
- Each option shows a kind icon, its label, a badge ("Archived" for a Task off the board) and the marks of the Projects it belongs to (none for a person or an Office-wide record).
- Keys: arrows choose (wrapping), Enter opens the chosen one; a press (mouse down) opens one.
- An empty result reads "Nothing matches “<query>”."
- Matches the Project filter leaves out are counted in the note "N more matches in other Projects", with **Show all projects**.
- Picking opens: a Task's page, an Initiative's page, Work › Ideas with `?idea=<id>`, a person's page, a document in a window rendered as Markdown (held by the top bar so it stays once the search closes), or a file's page or a folder in [Files spaces](files-spaces.md).
- Picking closes the search and clears the text.
- Records are also found by their id or a pasted link ([2.1.6](../2.1.6-board-and-search.md)).
- On a phone it runs down to the Tab bar and has a **Cancel** text button; it is one history entry ([Panels, windows and Back](#panels-windows-and-back)).

## Create

- A blue button (the accent button filled with the info blue), plus icon, named "Create", so it stands out in the bar.
- It opens one window ([task-page.md](task-page.md) for the Task it makes): **Task** or **Idea** chosen at its top by a segmented control, Task first; below it the body of "New Task" or "Capture an Idea", the window titled after it.
- It starts in the Project of the Project page or Task page shown, else the one Project the filter shows, else none; the user may choose otherwise.
- Switching between Task and Idea keeps the title, the Description (the Idea's notes), the Project chosen (Office-wide kept for the Idea while the Task shows its own) and the Attachments.
- New Task: a title, a **Kind**, a Description, the Project ([Project picker](#project-picker)), Tags, and Attachments last, as in Capture an Idea; "Add a Task to <Initiative>" has the same fields, with Must wait for before Attachments. It then opens the new Task's page.
- In New Task and Capture an Idea, **Add** › **From a Files space** opens the [Files space picker](files-space-picker.md#attaching) as a step of the window, to attach files and folders as Files space links ([Task page › Files space links](task-page.md#files-space-links)).
- A changed Project is unsaved input.
- Kind: a segmented control of **Feature**, **Bug** and **Chore**, each with its glyph, between the title and the Description; Feature at first ([2.1.3](../2.1.3-tasks.md#task-kind)). "Add a Task to <Initiative>" has it too; an Idea has none.
  - Choosing Bug while the Description is empty fills in the Bug outline, "**Steps to reproduce**", "1. ", "**Expected**" and "**Actual**", the cursor at the end of "1. ".
  - While the Description is the untouched outline, its hint reads "Optional. Choosing Bug filled in this outline because the Description was empty. Edit it freely.", and on a Bug the field is eight rows tall rather than four.
  - Leaving Bug while the Description is still the untouched outline empties it again; a Description with the user's words is never touched.
  - The outline is the web's alone: the service sees only a Description.
  - A changed Kind is unsaved input.
- Tags' hint: "Optional. Words to find it by, such as its area."
- See [2.1.3](../2.1.3-tasks.md) and [2.1.2](../2.1.2-ideas-and-attachments.md).

## Project picker

- Where a window asks for a Project (New Task and Add a Task, Capture an Idea, Edit the Idea, Which Project is the Task in?, Move to another Project), one picker offers the Projects.
- Up to 10 Projects offered, each is a radio tile with its mark and name, three to a row (two on a phone, 48px high); one press picks, and the arrows move the choice.
- More than 10: up to 6 tiles of quick picks, then a box **Find a Project** that lists every Project offered with its mark.
- Quick picks, each once and in this order: the Project the window starts in, the Projects the Project filter shows while it is narrowed, then the Projects of the Tasks added last.
- Typing narrows the list to the Projects whose name or Mark matches, best match first; with none it reads "No Project matches."
- Keys in the box: Up and Down move, Enter picks, Esc closes the list alone; focusing the box selects its text.
- The choice shows once: as the checked tile, or, picked from the box and not a tile, in the box with its mark.
- An Idea's picker has **Office-wide** first: the first tile, counted as one of the 6 quick picks.
- With nothing to start in, the first option offered is chosen: the first tile, or the first quick pick.
- Move counts only the Projects it offers, which leave out the Task's own.

## Fire alarm control

- While off: a danger-ghost menu button with the siren icon, label "Sound the alarm", title "Fire alarm: pause automated work", opening a menu 400px wide of the three ways ([2.8](../2.8-fire-alarm.md)), each a tall item with room around it and a gap between items, its name over a one-line hint:
  - **Safe pause ASAP**: "Every Stage stops at its next safe point; chats lose their tools."
  - **Safe pause after the current Stages**: "Running Stages finish; no new Stage starts."
  - **Safe pause after the current Tasks**: "Started Tasks finish; no new Task starts."
- Choosing a way asks no confirmation. The toast reads "Alarm sounded: every Stage stops at its next safe point. Chats stay open.", "Alarm sounded: running Stages finish, then no new Stage starts. Chats keep their tools." or "Alarm sounded: started Tasks finish, then no new Task starts. Chats keep their tools."
- While on: a danger button "All clear…", title "See what will resume, then give the all clear". It opens the review on Now (it goes to `/`).
- While on in a softer way, it is a split: "All clear…" joined to a chevron button named "Make the alarm stricter", opening a menu of the stricter ways only. The toast reads "Alarm made stricter: " and the way's words, as above.
- A refusal shows a notice "The alarm wasn't sounded" (or "The alarm wasn't made stricter") with the service's reasons.
- The alarm is read from Now's data; its changes arrive by `fire-alarm.sounded` and `fire-alarm.all-clear`.
- The review is on Now ([now.md](now.md#fire-alarm-panel)).
- Under a chat's composer, while the alarm is on ASAP, a note: "Alarm on: <name> answers but runs no tools." with the button **Let <name> act in this thread**; once lifted: "<name> may run tools in this thread while the alarm is on." with **Take it back**. A refusal shows "That didn't change". A Stage Thread has no note.
- A Task the alarm holds shows the state "Paused by the alarm"; one its engine's usage window holds shows "Usage window used up · resumes 14:00" (local time).
- See [2.8](../2.8-fire-alarm.md).

## User menu

- A ghost button with the user icon, named "User menu: <name>" (the name, or "Account" until read), opening a menu 200px wide.
- **Account** goes to `/account` ([account.md](account.md)).
- **Sign out** signs this device out and lands on `/sign-in`; it is disabled while it runs.

## Share this tab

- **Share this tab** is an icon button (screen-share icon) in the chat drawer's input row, right of the `@` Mention button, inside the message box's strip ([thread.md](thread.md#composer)); it is off until the user chooses it ([2.16](../2.16-page-bridge.md)). Only the chat drawer's Thread has it; the top bar has no Share this tab and no badge.
- It shares the tab with the Thread open in the drawer; no Thread is picked. A press opens a popup over the button (inside the window, a Sheet on a phone).
- Nothing shared: the popup says "Share this tab", "With this Thread: <title>", the note that the person can read this page (its content, console, network and performance; passwords and anything marked private are never sent), an access choice **Read** (default) or **Read and operate** (which adds a line that Operate lets the person click, type and run script on the tab as the user, and that the tab reloads), and a **Share this tab** action. A refusal shows "The tab wasn't shared" with the service's words. A Consultation can't be shared: the button is off, its tooltip "A Consultation can't be shared".
- Shared with this Thread: the popup says "Shared with <Thread's title>", the access ("Read", or "Read and operate" with "Operate access on"), the tab's state ("Connecting…", "Connected", "Reconnecting…" with "The share ends if the tab isn't back within 30 seconds."), the page, and **Stop sharing**, which ends the share with one click and closes the popup; stopping an operate share reloads the tab once.
- Shared with another Thread: the popup says "Shared with another Thread", links to it (opening it in the drawer), shows the same facts, says a tab is shared with one Thread at a time, and has **Stop sharing**; after it the form shows in place.
- The button shows the share: a green dot while connected (pulsing while connecting), an amber pulsing dot while reconnecting, a pointer mark for operate access, and a hollow dot while shared with another Thread. Connecting, Connected and Reconnecting follow the tab's own connection, the rest the service's share.
- The tab's connection is kept by the shell, so a share stays connected while the drawer is closed, and a reload keeps it for 30 seconds ([2.16 Reconnect window](../2.16-page-bridge.md#reconnect-window)). When the share ends, or a duplicate of the tab takes it over, the button is plain again.
- Another tab of the same user follows the share through the `shared-tab.changed` event; only the shared tab itself holds the connection.
- The Thread shows a line when the tab is shared and when it ends ([2.16](../2.16-page-bridge.md#what-the-thread-shows)).

## Chat button

- At the top bar's end, labelled "Chat"; it opens the chat drawer, and while the drawer is open it closes it. Its `aria-expanded` follows.
- It shows a face and a dot, never a number: nothing new is a `message-circle` icon, named "Chat: nothing new"; a person answering shows their avatar with an answering dot, "Chat: <name> is answering"; an answer waiting shows up to the 2 latest answerers' avatars with an answered dot, "Chat: <A> and <B> answered".
- With an answer waiting it opens that person's chat on the newest answer; otherwise where the user left off.
- It reads `GET /chats/activity` with the hired people who have chat on.
- Closing the drawer gives focus back to the button, or to the Chat tab on a phone.

## Status strip

- A `status` region named "Status strip", under the top bar, live from `now.changed`; it is its own container (`@container strip`).
- Left, never hidden: **Needs you**, **Activity**, **Usage windows**, **Desks in use**, **Tokens today**; then **Fire alarm** while the alarm is on. One separator stands between each two figures shown; a figure not yet read leaves none (the strip alone draws them).
- Right: the Workstation figure and the Office messages slot.
- Each figure is a small label over its value; one that opens something is a button, the rest are plain.
- Widths (by the strip's own width): under 1,180px the Workstation's cores and a narrower slot (260px); under 900px shorter words, gaps of 12px and a slot of 216px; under 600px two rows (93px high), labels shortened ("Desks in use" to "Desks", "Tokens today" to "Tokens", "Usage windows" to "Usage"). A figure is never hidden by width, only words. Words hidden by width stay in the DOM.
- Needs you: label "Needs you" with a still live dot (no pulsing ring) while the count is above 0, then the count of items in the Projects shown, then, while Waiting for you holds items in the Projects shown, a small faint "· N waiting" ("·N" when tight, title "N waiting for you"), and "+N in other Projects" ("+N" when tight, title "N more in other Projects") while more wait elsewhere. A button named "<N> need(s) you[, N more in other Projects][, N waiting for you]", which opens the [Needs you panel](#needs-you-panel). It is an alert while something waits in the Projects shown, a softer tint while only other Projects have something, and quiet otherwise; it pops once each time the count goes up (not on the first load; reduced motion has no pop). Waiting for you's count never changes the tone, the pop or the live dot.
- Usage windows: nothing until an engine's windows are read. Under its label two small rows, 5h over 7d, each a meter and % per engine. One engine: wider meters, and its 5h row ends with "resets 14:20" (or "used up until 14:20" / "used up"). Two or three engines: a column each, in Settings › Engines' order, and "· N engines" after the label; each reading titled "<engine>: 5h N%, 7d N%". More than three: each window's highest, titled with its engine ("Highest 5h: <engine> N%"), and "· highest of N" after the label. Each % and meter turns amber from 90% (nearly used) and red at 100% (used up), by its own window. A button named "Usage windows: <engine> 5h N%, 7d N%; …" that opens a list "Usage by engine": per engine, the 5h and 7d windows each with a meter, % and "resets …"; engines in Settings › Engines' order, one no longer listed last by its id. The list is drawn on the body, placed under the figure.
- Desks in use: a dot (running while above 0, idle otherwise), the count and "/ <limit>"; title "N of M desks in use". While the fire alarm is on ASAP it reads 0, though its Tasks keep their desks; under a softer way it counts as usual.
- Activity: label "Activity" with a still live dot (no pulsing ring) while anything runs, then in bold the count `GET /activity` answers (the activities and the other running work, [2.14 The count](../2.14-activity.md#the-count)); shown once it has answered, and live from `activity.changed`. A button named "Activity: N sessions, M other running", which opens the [Activity panel](activity.md).
- Tokens today: the count of input, output and cache writes (cache reads left out) with an info icon giving each kind and its cost.
- Fire alarm figure: a siren icon and "Fire alarm", then "Stopping at safe points" or "On since 14:02" ("On" when tight) under ASAP, "Stopping after Stages" or "Stopping after Tasks" under a softer way. A button named "Fire alarm: <words>. See what will resume, then give the all clear", which opens the review on Now.
- On a phone the strip is one row with the Figures sheet ([Status strip on a phone](#status-strip-on-a-phone)).
- See [2.11.3](../2.11.3-system-health.md) for Stats; the strip's figures are Office-wide whatever the Project filter shows, except Needs you.

## Workstation figure

- Label "Workstation" ("CPU" when tight); an icon, the CPU use in % (tinted when busy or high), and "· N cores" (hidden under 1,180px). While no use is read yet it says "Measuring…".
- It polls `GET /workstation/load` every 2 s itself (paused while the tab is hidden), so it shows while Now loads; nothing shows after a failed read.
- A button named "Workstation: <use> CPU, <cores>" that opens a panel (dialog "Workstation") placed under it, right-aligned, on the body.
- The panel: a head with the CPU model and speed ("3.2 GHz") and "Live · every 2 s" with a live dot; two tiles **CPU** (use, cores, a sparkline) and **Memory** (use in %, "Used" and "N GB / M GB", a sparkline); **Use per core** (a bar per core, up to 32 a row, each titled "Core N: P%"); a memory bar split into "The Office", "Other used" and "Available" in GB; the foot: **CPU temperature** (for example "62 °C", where the system reports one; Linux's CPU hwmon sensor, else a CPU thermal zone), **Load average** (1, 5 and 15 minutes, where the system reports one) and **Up for** (for example "3d 4h", "2h 5m", "12m").
- Levels colour each meter: calm, busy from 60%, high from 85%.
- The CPU temperature is tinted busy from 70 °C and high from 85 °C; calm, it stays untinted.
- The sparklines keep the last 60 reads (about 2 minutes), in this browser only, empty after a reload and not growing while the tab is hidden.

## Office messages slot

- A button of fixed width at the strip's right end, shown only while there is something to tell, so a long message never moves a figure. It shows the first message's icon, its short line (about 34 characters at most), who says it and when, "+N" for the rest and a chevron. Named "Office Notifications: <short line>[, N more]".
- It opens a popover headed "Office Notifications · N" that lists each message whole, each with its tone (amber, red, green, blue or grey on its left edge), icon, line, who says it and when, and its action.
- Order: **Reconnecting to The Office…** first (while the web lost the service; its icon pulses; line "The web has lost the service and is reconnecting. The figures are the last ones read.", detail "Figures may be out of date"); then **The Office was updated** (blue, `refresh-cw`, once the service serves a newer build of the web app than this tab runs, until the page is reloaded; line "The Office was updated since this page opened. Reload the page to use the new version.", detail "Reload to use it"; [5.1.2](../5.1.2-updates-and-restarts.md#updating-the-office)); then the Office's own open Notifications (kinds starting `office.`), newest first; then a scheduled update or restart ("Update scheduled" / "Restart scheduled", with "Waiting for N things" or nothing when none); then **Turn on desktop notifications** until the user answers.
- A Notification's kind sets its look: window nearly used (amber, `gauge`), window used up (red), window reset (green, `rotate-ccw`), service down and engine down (red, `triangle-alert`), alarm lifted (green, `siren`), update done (green, `check`), update failed (red), a Files space Unreachable (red, `triangle-alert`), a Files space full (amber, `hard-drive`).
- The meta line is the speaker's avatar, name and the time ("Pam · 13:05"), or the time alone while nobody speaks (The Office).
- A message naming an instant words it in the browser's time zone: "17:10" the same day, "Tue 17 Nov 17:10" otherwise.
  - An instant a text names, as a queue reason's reset, a paused Stage's result, a stand-in's reason or the Stand-in choice's result, is a time mark the service writes into the text (`{time:<instant>}` short, `{at:<instant>}` for "at 14:30" and "on Thu 5 Nov at 14:30"), which the browser words the same way, wherever the text shows.
  - A text with no mark, as one stored before time marks, shows as stored; Agents get marks worded in UTC, and the phone gets them worded in the user's own time zone, the browser's most recently reported, or the service's until one is ([2.7](../2.7-notifications.md#routing)).
- Actions: **Open Settings › Updates** (a link, for a scheduled update or restart and an `office-update` Notification); **Open the Files space** (a link, for a `files-space` Notification); the button **Reload the page** (for The Office was updated); the button **Turn on desktop notifications** (the browser asks once).
- A slot's list opens under the slot from its left edge, kept inside the window, and the slot shows no tooltip on hover.

## Needs you panel

- A drawer titled "Needs you", description "<N> need(s) you, oldest first", opened from the strip's Needs you figure; it lies over any page and shows the same cards as Now, with the Waiting for you group under them ([now.md](now.md#waiting-for-you)); the description counts only the Decisions and Gates.
- Its left edge resizes it (handle "Resize the Needs you panel"); its width is kept, and at a narrow window it fills the window.
- Opening it closes the Activity panel and a conversation's drawer, and leaves the chat drawer open under it; opening the chat closes it ([4 Side panels](../4-ux-direction.md#side-panels)).
- Esc closes one thing at a time: a menu, then a window, then the side panel opened last (the panel, the Activity panel, the chat drawer and a conversation's drawer are side panels).
- Nothing shows while the panel is closed or Needs you is unread.
- On a phone it runs under the top bar down to the Tab bar, its × is at least 44px, and Back closes it ([Panels, windows and Back](#panels-windows-and-back)).
- At every width its × goes back, so Back after × doesn't reopen it.
- A Decision or Gate is answered in place; a Gate window's Open Changes goes to the Task and leaves the panel out of the address.

## Notification channels

- In-app: a toast (below). Desktop: the browser's own notification, left out for a Notification quiet hours hold (the toast still shows). Phone: the service pushes it; the web ignores it. Notifications open when the page loads, or raised while the page was out of touch and read as it reconnects, aren't toasted or sent to the desktop; only those raised after are.
- A raised Notification takes the place of those it `replaces` (collapsed Outcomes).
- The tab's title is "(N) The Office" while Needs you holds N items across every Project, else "The Office"; while the tab is hidden an item new to it blinks the title between "(N) The Office" and "N need(s) you" and the favicon each second, never under reduced motion. Outcomes, Office kinds and Waiting for you aren't counted.
- The favicon is The Office's icon, light or dark by the system's colour setting and not the palette, as the browser's tab bar follows the system; the count is drawn over either. A desktop notification shows the app icon.
- The web raises its own "service down" while the service is out of reach: the line "I lost touch with the service and am reconnecting." (the speaker is the holder of Default person to talk to, else the Caretaker) or, with no speaker, "The Office lost its service and is reconnecting.", to the browser's channels the user's routing gives it.
- Opening a Notification goes to its Task, its Initiative (an Initiative Decision at its card), Now for the Office's own state or a Stand-in choice (with the speaker's chat open for an Office kind that has a speaker), or Settings › Updates for an Office update.
- While the tab is focused, the user is reported active once a minute, which holds phone pushes.
- See [2.7](../2.7-notifications.md).

## Toasts

- Short messages in the page's corner. A confirmation of what the user just did stays 4 s; a Notification's notice (with a title and a description) stays 10 s.
- Each toast is a status of its own, with a close button; the stack has no role.
- A toast with the same key replaces the earlier one.
- On a phone a toast is full width, one line, above the Tab bar.

## The chat drawer

- An `aside` named "Chat with <name>" (or "Chat" at the picker), focus moved into it on opening; Esc or the close button "Close (Esc)" closes it; it is a side panel, not a window, so the page stays usable and it stays open as the user moves about.
- Where it stands lives in this tab's session storage (Links, Back and Forward leave it; a reload keeps it); `?chat=…&thread=…` is a way in and is taken out of the address as it opens.
- Width: 360px at least, 420px standard, 1080px at most, and as far as the room leaves the page 480px beside it or 240px under it; the choice is kept in this browser's local storage (`the-office.chat-drawer-width`). Its left edge resizes it ("Resize the chat"). Beside the page (over 900px) it pushes it; at 601-900px it lies over the page with no backdrop, right under the strip; at 600px and under it fills the window and has no resize edge.
- It lists direct chats only; people with chat off aren't listed.
- On a phone it runs from the top of the window down to the Tab bar, and down to the keyboard while the keyboard is open.
- On a phone opening it adds one history entry and Back closes it; ×, Esc and the Chat tab leave no entry behind.
- On a phone a link inside it closes it, so the page shows.

### The person picker

- With no chat open: head "Chat" with "Pick a person to talk to" and the close button; each person with chat on, in one fixed order: avatar, name, title and their standing.
- Standing: "No Threads yet", "Answered · <day and time>" (wins over answering, as it waits on the user), "Answering…", or the time of the last move.
- The note "People with chat off aren't listed. Chat is turned on in a person's Role card."

### A person's chat

- The head: one switch to someone else (title "Chat with someone else"), the whole person: their avatar, name, title and a chevron, and a line "Reads, and changes only in a Thread where you allow changes" for the Caretaker, "Reads every Project and changes no file" for everyone else; all of it shows hover and focus. The close button stands apart, beside it.
- The switch opens a menu "Chat with": each person as a radio with their avatar, name, title and a standing dot (title: their standing), and a foot "Open <name>'s page for their Role card and Memory." linking to `/people/<role>`.
- Under the head, tabs, one per person opened (a tablist "People open in the chat", each with a × to close and a title "<name> · <standing>"); opening a person adds a tab or shows the one open; closing one shows its right-hand neighbour, else the left, else the picker. Each tab keeps the Thread or Thread list the user left it on. A person no longer offered has no tab.
- One column: the open Thread fills the drawer; the Thread list is a step back from it.
- The Thread list: a button **New thread** (plus icon) and "Threads · N", then each Thread: its title (or "New thread"), a dot while it has an answer the user hasn't seen, a context dot (warm: "Cache warm"; else "Starts fresh with a brief, or continues a small context"), the day and time of its last move, "answering" and "answered" marks; a page at a time with **Show more**.
- **Select** (list-checks icon) beside **New thread** turns the list into a selection: a checkbox on each row (a locked Thread's is off, its tooltip saying why), and a selection bar that stays at the top, with a checkbox that picks every Thread that can be picked ("Select threads · N of M shown", indeterminate while some are picked; Shift picks a run of rows), "N selected", **Delete** (trash icon, red) and **Cancel**.
- **Delete**, and the trash icon in an open Thread's head ([thread.md](thread.md#head)), open a small window "Delete N Threads with <name>?" / "Delete this Thread with <name>?" that lists their titles, says what changes (an answer stopped first, Decisions withdrawn, Proposals declined), and says it is for good and what stays (the records made in it, its tokens in Stats); **Delete** first, in red, and **Close** on the right. A refusal shows its reason in the window.
- A toast "Thread deleted" / "N Threads deleted" confirms it, with no Undo; the rows leave the list as they go, and the Thread open in a tab, if it was one, shows "This Thread was deleted" with the way back to the list. See [2.4.1](../2.4.1-threads.md#deleting-a-chat-thread).
- Empty list: "No threads with <name> yet." and "A new Thread starts a session that reads every Project's base branch." with **New thread**.
- Inside a Thread: the way back **Threads** (title "Every Thread with <name>", a dot while another Thread has an unseen answer), an icon button "New thread", then the Thread ([thread.md](thread.md)).
- A refusal to start a Thread shows "No new Thread".
- On a phone the person rows are 64px high, the Thread rows at least 48px, and the tab ×, **Threads** and the head's buttons 44px.
- On a phone the Thread's head icons give way to one button, **More for this Thread**, which opens a Sheet of buttons: New thread, Rename the Thread, Details and Delete the Thread ([thread.md](thread.md#head)).
- The Thread's input row has **Share this tab** beside `@` ([Share this tab](#share-this-tab)), and only here.
- The Thread's `@` picker offers the Open page and a message mentioning it sends it ([thread.md](thread.md#open-page)); the drawer is the only place that offers one.
- A Mention of a waiting Decision opens its window rather than moving the page.
- A Proposal's card in Waiting for you, and a chat's title in Activity when a Decision waits on you in it (its card), open the chat at that Thread with the card brought into view and marked (`aria-current`, the focus ring); the mark is the drawer's own and leaves with any other move in the drawer, and is never kept in session storage.
- The newest message on screen is reported to the service while the tab is visible, so what the user has seen holds in every browser ([2.4.1](../2.4.1-threads.md#what-the-user-has-seen-in-a-chat)).
- Below 901px, "Show it on the flow" on a Proposal closes the chat; "Back to the Thread" opens it again.
- Asking someone from a page (a Project's Commands, a library Pipeline, a Project's Pipelines) opens a new chat Thread whose composer starts from the question left for it, or shows a note while nobody holds the duty.
- See [2.4](../2.4-conversations.md).

## States

- Loading: the shell waits for the account and First-run setup before drawing; each figure shows nothing until its data is read.
- Service out of reach: "Reconnecting to The Office…" in the slot; the figures keep their last values.
- Signed out: any `/api` 401 sends the page to `/sign-in?returnTo=<path and query>`; the WebSocket's close code 4401 stops the stream until the user signs in again in the tab, when it connects anew.
- An answer this tab can't read, as after an Office update: the place that read it says "The Office answered in a way this page can't read, as after an update. Reload the page."; it isn't tried again.
- First-run setup open: every page but `/setup` and `/settings/engines` goes to `/setup` ([sign-in.md](sign-in.md)).
- Narrow window: see Layout and the widths above, and [Phone](#phone) at 600px and under; at 900px and under the top bar shows marks alone ([Top bar](#top-bar)).
- Reduced motion: no pops, pulses or blinking, and windows, Sheets and side panels appear and go without a fade, a zoom or a slide.
- Window unfocused or tab hidden: endless pulses, blinks and spinners pause and run on again when the window is focused; pops, popovers and toasts still play.

## Domain facts

- Needs you, Decisions and Gates: [2.4.2](../2.4.2-decisions.md#where-a-decision-shows), [2.3.3](../2.3.3-gates-and-checks.md).
- Notifications and channels: [2.7](../2.7-notifications.md#channels).
- Fire alarm: [2.8](../2.8-fire-alarm.md).
- Page bridge, Share this tab: [2.16](../2.16-page-bridge.md).
- Chat and Threads: [2.4.1](../2.4.1-threads.md), [thread.md](thread.md).
- Appearance and signing in: [2.10](../2.10-users-and-signing-in.md), [4.1](../4.1-ui-rules.md).
- Usage windows: [5.4.6](../5.4.6-stand-in-engines-and-usage-windows.md).
