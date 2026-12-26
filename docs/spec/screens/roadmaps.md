# Roadmaps section

Covers: the Work page's Roadmaps section: the Roadmaps list, New Roadmap, the Archived fold, a Roadmap's page (its head, progress, its items drawn in order with their states and waits as a Diagram, a list on a phone, Add an item, an item's menu with the Idea's actions and Remove from the Roadmap, Edit, Archive, Restore) and their states.

## Where it is

- Route `/work/roadmaps`, the Roadmaps section of [Work](work-board.md), after Experiments in the rail's Work sections ([shell.md](shell.md#a-surfaces-sections)); its count is of the active Roadmaps ([work-board.md](work-board.md#sections)).
- A Roadmap's page is `/work/roadmaps/<id>`, opened from its row in the list, from the Roadmap chip on an Idea's card ([ideas.md](ideas.md#idea-card)) or an Initiative's page ([initiative-page.md](initiative-page.md#head)), or from a link in a Thread.
- On a Roadmap's page the page title and crumb are its name, the parent crumb "Roadmaps", and the rail lights Roadmaps.
- The Project filter in the top bar narrows the list by the Roadmaps' Projects: a Roadmap shows while any of its Projects is shown ([2.1.7](../2.1.7-roadmaps.md#roadmap)).
- A Roadmap's page shows all its items, whatever the Project filter.

## Roadmaps list

- Head: the line "A plan of Ideas and Initiatives, in the order they can be done." and **New Roadmap** (plus icon, primary) at its end.
- One row per Roadmap not archived, the one made last on top: its name (a link to its page), its goal, its Project chips, and its progress, a bar with "<done> of <counted> done" or "All done" ([2.1.7 Progress](../2.1.7-roadmaps.md#progress)).
- Under the progress, while any item is Ready to shape or Waiting: "<n> ready to shape · <n> waiting", each count only while above 0.
- Under the rows, the note "N more Roadmaps in other Projects" with **Show all projects**, while the Project filter leaves any out ([shell.md](shell.md#project-filter)).

## New Roadmap

- The window "New Roadmap": **Name** (placeholder "NotHomeAlone v1"), **Goal** (one line, placeholder "A family can use it daily") and **Projects** (a checkbox for each Project, as the [Project picker](shell.md#project-picker) chooses one alone; the Projects the Project filter shows chosen first, and the only Project while it shows all), and the button **Create**.
- Create is disabled until a name, a goal and one Project are set; the limits are [2.1.7's](../2.1.7-roadmaps.md#a-roadmaps-name-and-goal).
- Toast "Roadmap created: <name>."; its page opens.
- The alert "The Roadmap can't be created" shows a refusal in the service's words.

## Archived fold

- At the foot of the list, a fold line "Archived" (archive icon) with its count, folded at first and as this browser last left it; left out while none is archived.
- Unfolded, a row per archived Roadmap: its name (a link to its page), its Project chips, its last progress and "archived <day>".

## A Roadmap's page

### Head

- The name (`h2`) and, while archived, the badge **Archived <day>**.
- The goal on the line under it.
- Its Project chips, then "· made by <name> · <day>".
- Progress: a bar with "<done> of <counted> done", or "All done" once every item is Done or Dropped; "No item yet" with none.
- At its end: **Edit** (pencil, secondary), **Add an item** (plus, primary) and **More for <name>**, whose menu holds **Copy link** (toast "Link to the Roadmap copied.") and **Archive**; while archived the head shows **Restore** (primary) alone, and More holds only Copy link.

### Items

- A fold "Items" (route icon), as the Initiative page's [Tasks block](initiative-page.md#tasks-block) is: open by default, remembered per Roadmap in this browser.
- Summary: "None yet", "1 item" or "<n> items".
- It holds the line "Each item stands after every item it waits for." over the Diagram; it has no tabs.
- A Roadmap with no item shows its empty state ([States](#states)) instead of the Diagram.
- The section follows the work events, so a state, a wait or an Idea replaced by its Initiative shows at once.

### Diagram

- The items drawn as a wait graph named "Roadmap diagram", laid out, arrowed and highlighted as the [Task graph](initiative-page.md#task-graph) is: an arrow from each item to the items waiting for it, a wait on a Done item green, a wait from outside dashed.
- The items stand in the order of [2.1.7 Order](../2.1.7-roadmaps.md#order) within a column, Dropped ones in their place ([2.1.7 Dropped items](../2.1.7-roadmaps.md#dropped-items)).
- Each record an item waits for from outside this Roadmap is drawn once, as an outside node, before the items.
- Each node is a link to the Idea on Work › Ideas or to the Initiative's page.
- An item's node shows the lightbulb icon for an Idea or the flag icon for an Initiative, its name, its Project chips or "Office-wide", and its state badge ([2.1.7 An item's state](../2.1.7-roadmaps.md#an-items-state)): **Waiting** (hourglass, amber), **Ready to shape** (lightbulb, accent), **Shaping** (neutral), **Active** (info), **Done** (check, green) and **Dropped** (muted).
- A Waiting Initiative's badge names its own state too, "Waiting · Shaping" or "Waiting · Active".
- An Active Initiative's node adds "<done> of <counted> Tasks done", counting its Tasks not Dropped, its Publishing Tasks among them, while it has any.
- A Dropped item's node is muted, its name struck through; a wait on it is an ordinary arrow, as only a Done item's waits are green.
- An item's node carries **More for <name>** (ellipsis) in its top corner, beside its link rather than inside it, so pressing it never opens the record; it is reached by Tab after the node's link.
- An outside node shows its icon, its name and "outside this Roadmap", with **Done** or **Dropped** while it is one; a record still holding has no badge; it has no menu.
- The legend names the lines drawn: "must be Done or Dropped first", "the item it waits for is Done" and "from outside this Roadmap".

### Item menu

- A new Idea's menu (its item Ready to shape or Waiting, the Idea still new) opens with the Idea's actions, as on its card on Ideas: **Shape into a Feature Task**, **Shape into a Bug Task**, **Shape into a Chore Task**, **Plan as a Task with <Planner>** and **Shape into an Initiative with <shaper>**, with the same window for an Office-wide Idea, toasts and pages opened ([ideas.md › Idea actions](ideas.md#idea-actions)).
- The Idea's actions aren't in an Initiative's menu, nor in an Idea's once it is Shaping, Active, Done or Dropped.
- Every item's menu then holds **Remove from the Roadmap** (danger).
- Remove from the Roadmap asks first: the window "Remove <name> from the Roadmap?" with the text "<name> stays as it is; only <Roadmap> no longer lists it.", **Remove** (danger) and Close.
- Remove takes the item out ([2.1.7 Items](../2.1.7-roadmaps.md#items)); the window closes with the toast "<name> is no longer in the Roadmap <Roadmap>."
- The alert "The item can't be removed" shows a refusal in the window, in the service's words.
- Closing the window changes nothing.

### Add an item

- The window "Add to <Roadmap>": one search field labelled "Idea or Initiative" over a list of checkboxes, and the button **Add**.
- The list offers new Ideas and Initiatives not Dropped and in no Roadmap that are Office-wide or in at least one of the Roadmap's Projects; one in another Project is still added from its own card or page.
- Each row shows the lightbulb or flag icon, the name and its Project chips, or "Office-wide".
- Several items can be ticked; the search narrows what is shown, and a ticked item it hides stays ticked.
- The button reads **Add**, or **Add <n>** with several ticked, and is disabled while nothing is ticked.
- Add adds the ticked items one after another, in the list's order.
- All added: the window closes with the toast "<name> is in the Roadmap <Roadmap>." for one, or "<n> items are in the Roadmap <Roadmap>." for several.
- Some refused: those added leave the list and the window stays open with the alert "The item can't be added" (or "<n> items can't be added"), naming each refused item with the service's words, such as an item in another Roadmap ([2.1.7 Items](../2.1.7-roadmaps.md#items)); nothing is tried again by itself.
- With nothing to offer: "Nothing to add: every new Idea and Initiative of <Roadmap>'s Projects is in a Roadmap. Capture an Idea first."
- An Idea is also added from its card's More menu ([ideas.md](ideas.md#more-menu)), and a person captures a new one straight into the Roadmap with `capture_idea` ([2.1.2](../2.1.2-ideas-and-attachments.md#capturing-into-a-roadmap)).

### Edit

- The window "Edit the Roadmap" with **Name**, **Goal** and **Projects** as in New Roadmap, and **Save**; toast "Roadmap saved: <name>."
- The alert "The Roadmap can't be saved" shows a refusal; closing with changes asks first.

### Archive and Restore

- **Archive** archives at once with no confirmation; toast "<name> is archived."; the page stays, read-only, with **Restore**.
- **Restore** brings it back to the list; toast "<name> is back among the Roadmaps."
- While archived, Edit, Add an item and every item's menu, with the Idea's actions and Remove from the Roadmap, aren't shown ([2.1.7 Archiving a Roadmap](../2.1.7-roadmaps.md#archiving-a-roadmap)).

## Phone

- A Roadmap's page shows its items as a list named "Items in the order they can be done", in the Diagram's order, as the Initiative page's Tasks are on a phone; the Diagram is never drawn.
- One row per item, at least 48px high: its icon, its name as a link, its Project chip or "Office-wide", its state badge, an Active Initiative's "<done> of <counted> Tasks done", and its waits.
- The waits read "Waits for “A”, “B”", each a link, a Done one marked "(done)", a Dropped one struck through with "(dropped)", and one outside this Roadmap marked "(outside this Roadmap)" ([2.1.4 Waits for](../2.1.4-initiatives.md#waits-for)).
- A Dropped item's row stays in its place, its title struck through and its row muted.
- Each row ends with the item's **More for <name>**, the [Item menu](#item-menu), opening as a Sheet; none while the Roadmap is archived.
- The list rows and the item rows wrap: the chips, the badge and the waits go under the title; nothing scrolls sideways.
- New Roadmap, Edit and Add an item open full screen or as a Sheet ([4.1 › Windows](../4.1-ui-rules.md#windows)).

## States

- Loading: nothing is drawn until the Roadmaps are read; a Roadmap's page until it and its items are read.
- Error: a danger alert with the service's message.
- No Roadmap at all: "No Roadmaps yet. Make one with New Roadmap, or ask the CTO to plan one with you."
- All in other Projects: "No Roadmap in the Projects shown."
- A Roadmap with no item: "Nothing in this Roadmap yet. Add an Idea or an Initiative to it." with **Add an item**.
- Missing: an empty state with **Back to Roadmaps** and the service's message when no Roadmap has that id (404), as a Roadmap is never deleted.

## Domain facts

- [Roadmaps](../2.1.7-roadmaps.md): [Items](../2.1.7-roadmaps.md#items), [An item's state](../2.1.7-roadmaps.md#an-items-state), [Order](../2.1.7-roadmaps.md#order), [Progress](../2.1.7-roadmaps.md#progress), [Archiving a Roadmap](../2.1.7-roadmaps.md#archiving-a-roadmap).
- [Waits for](../2.1.4-initiatives.md#waits-for), [What counts as Done for a wait](../2.1.4-initiatives.md#what-counts-as-done-for-a-wait).
- Related screens: [ideas.md](ideas.md), [initiative-page.md](initiative-page.md), [initiatives-tab.md](initiatives-tab.md), [work-board.md](work-board.md), [now.md](now.md).
