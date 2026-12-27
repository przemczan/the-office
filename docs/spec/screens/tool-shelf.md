# Tool shelf

Covers: the Tool shelf page (its tiles, New tool, Examples, Removed tools, the empty shelf), an open tool's head and tabs (Tool, Versions, Record, Access, Data), its notices, Full screen, the windows Allow access, Review, "asks to create", Use version, Files, Name and icon and Remove, picking a row's Projects, named sites, a link to a site not named, picking people, the daily token limit, the schedule, secrets, its cards in a chat and in Needs you, the phone layout.

> **Built in part** ([the design](../../design/tool-shelf.html)). The rules behind it are in [2.19](../2.19-tool-shelf.md), and what waits for later Tasks in [2.19 What is built](../2.19-tool-shelf.md#what-is-built). The new powers are drawn in [tool-powers.html](../../design/tool-powers.html), and those not built yet are marked as designed here.

## Not built yet

- On the [Record tab](#record-tab), the filter, openings and changes to the tool itself.
- **Open the record** where a tool left its page.
- On the Access tab, the requests of the last 7 days to each site and device; the refused sites are there.
- The last error in the notice of a stop, which says only why it was stopped.
- What [Remove](#remove)'s window says of what the tool created.

## Where it is

- Routes:
  - `/tools`: the shelf;
  - `/tools/removed`: Removed tools;
  - `/tools/$toolId`: an open tool, on its Tool tab;
  - `/tools/$toolId/versions`, `/record`, `/access` and `/data`: its other tabs; `/record/$entryId` has that entry open;
  - `?review=<version>` on any of an open tool's addresses opens that version's [review](#reviewing-a-version).
- Open it from the Tool shelf item in the rail, on a phone from the More sheet ([shell.md](shell.md#rail)).
- The page title is "Tool shelf"; its crumb is the count of tools ("1 tool" or "N tools") on the shelf, "Removed tools" there, else the open tool's name.
- The Project filter doesn't narrow it: a tool is in no Project.

## The shelf

- A line, "Small tools Agents built for you, shared by everyone here.", with **New tool** (primary, plus icon) at its end.
- Every tool as a tile, by name, in as many columns as fit at 248px or wider. The whole tile opens the tool.
- A tile: the tool's [mark](#a-tools-mark), its name, What it does in two lines at most, then "Version N", with "· Runs in the background" while it is allowed, not stopped, and the tool is on.
- A badge at its corner only when there is something to know: **Waits for you**, **Background stopped** or **Switched off** (its mark and words muted too). Of several, the first of these shows.
- **New tool** opens the chat drawer on a new Thread with the holder of the duty [Builds tools](../2.19-tool-shelf.md#builds-tools), its message box reading "Describe the tool, such as: a page that shows when the bins are collected".
  - While nobody holds the duty, a note takes the button's place: "Nobody holds Builds tools. Ask anyone who may make tools, or choose who in Settings › Duties." While its holder has no chat, the note starts "Marek holds Builds tools, and has no chat."
- **Examples**, under the tiles, or under the empty shelf, while no tool on the shelf came from them: "Adding one makes a tool of your own.", then a dashed card per [example](../2.19-tool-shelf.md#examples) with its mark, its name, what it does and **Add to the shelf**, which opens the review of its version 1.
- **Removed tools (N)** at the foot, while there is one.

### Removed tools

- A card with a row per tool: "Removed by <user> on <date>, deleted for good on <date>", **Restore** and **Delete for good** (red), which asks first in a small window; **Back to the shelf** in its head.
- Foot: "Restore brings a tool back with its versions and data, and with no access until you allow it again."

### A tool's mark

- An icon in a rounded square, in one of eight colours: blue, green, amber, grey, violet, red, pink and teal. It is grey while the tool is switched off.
- It stands for the tool everywhere: its tile, its head, its windows, its chat card, its chip and its Needs you card.

## An open tool

- Its head: its mark, its name and its badge, then **Ask for a change** (message icon), **Switch off**, **Full screen** (an icon, on the Tool tab alone) and **More actions**.
- **More actions**: **Name and icon** and, in red, **Remove from the shelf**.
- Its tabs: **Tool**, **Versions** (with "1" while a version waits), **Record** (with the count of the requests that wait for you), **Access**, **Data**.
- **Ask for a change** opens a new Thread as New tool does, with the tool mentioned in its message box.

### Tool tab

- The tool's own page fills everything under the tabs, edge to edge, with nothing of The Office's over it but the one notice line above it:
  - blue: "Version 8 waits for you." with what it asks for, "Version 7 goes on meanwhile." and **Review**;
  - blue: "Version 8 is ready. You have version 7 open." with **Reload**;
  - red: "Its background part was stopped today at 03:12," with why, "after 5 failed runs in a row." or "after 100 runs within an hour.", **Ask for a fix** and **Start again**, whose toast says "The background part runs again.";
  - red, under the [fire alarm](../2.19-tool-shelf.md#the-fire-alarm-and-restarts): "The fire alarm is on." with what the tool can't do now: "Its background runs wait for the all clear.", under ASAP "Release radar can't create Tasks" too. A tool the alarm doesn't touch shows none.
- Of several, one shows: the fire alarm, then the stop, then the version that waits, then the one that is ready.
- In the page's place, a centred block with one main button:
  - **Switched off:** "Release radar is switched off", by whom and when, "Its page doesn't open and nothing of it runs. Its data, versions and access stay as they are." and **Switch on**;
  - **no version in use yet:** "Version 1 waits for you", who made it and what it asks for, and **Review**;
  - **it left its page:** "The tool left its page", **Reload** and **Open the record**.
- **Full screen** gives the page the whole window under a dark bar with the tool's name, "a tool on your Tool shelf" and **Leave full screen**; Esc leaves it while the bar has the focus.

### Versions tab

- A card **Versions** with its count, newest first. A row: its number, the line saying what changed, "<who>, <when> · N files, N KB", **Files** and **Use this version**.
- The version in use is tinted, with the accent bar and **In use** in the button's place; the one that waits has **Waits for you** and **Review**.
- A line between two rows says where the saved data changed shape, and until when a copy from before it is kept.
- **Files** opens a window "Files of version N": the files with their sizes on the left, the one picked on the right, to read only.
- **Use this version** opens a window:
  - small, when the data has the same shape: "Use version 6?", what the tool opens as, "Your saved data stays as it is", **Use version 6**;
  - medium, when it hasn't: "Use version 5?" and which data to start with, **The copy from before version 6** (recommended, picked at first) or **The data as it is now**, each with what is in it; "The data you don't pick is kept as a copy for 30 days, on the Data tab.";
  - when that version asks for more than is allowed now, the [review](#reviewing-a-version) opens instead, with that choice of data in it when it needs one.

### Record tab

- A card **Waits for you** over everything, while the tool asked first from the background: a row per request, "Asks to create the Task “<title>”", "Asks to change the Task “<title>”" (or "to drop", "to start") or "Asks to put a question to Andy: “<its start>”", "In the background, <when>. You can answer it until <when>." and **Answer**.
  - Answer opens the window [Asked first](#asked-first). Closing it there leaves the request waiting.
- A filter, **Everything**, **Runs**, **Openings**, **Creates and changes** and **Errors and refusals**; a failed run is in Runs and in the last.
- A [list and details](../4.1-ui-rules.md#list-and-details): the entries by day, newest first, each with an icon, what happened, its time and a line under it; everything about the one picked on the right.
- A **create**: "Created the Task “<title>”", "Asked to create the Task “<title>”" or "Refused: the Task “<title>”", an Idea alike.
  - Under it: "Allowed by <user>", "Declined by <user>", "Not answered", "Version N, open by <user>" (or "in the background"), or why it was refused, with "N times." when more than once.
  - Its details: the Task or Idea (a link to the one made), Why it was refused, When, Version, Who had it open ("Nobody: it ran in the background"), and Asked first with who answered and when.
- A **change**, a **drop** or a **start**: "Changed the Task “<title>”", "Dropped the Idea “<title>”", "Started the Task “<title>”"; "Asked to change the Task “<title>”" while it isn't allowed or once declined; or "Refused: changing the Task “<title>”", "Refused: changing a Task it can't reach" for one it may not see.
  - Under it and in its details: as for a create, with the Task or Idea as a link, and a change's fields each **Before** and **After**, or **As it would be** when it wasn't made.
- A **question**: "Asked Andy “<its start>”", "Asked to put a question to Andy: “<its start>”" while it isn't allowed or once declined, or "Refused: the question to Andy “<its start>”", an empty one as "Refused: an empty question to Andy".
  - Under it: "Being answered", "Answered", "Stopped", "Failed" or "Not allowed yet", each with "Version N, open by <user>" (or "in the background"); "Declined by <user>"; or why it was refused, with "N times." when more than once.
  - Its details: Person, the Question whole (a refused one's start), Why it was refused, How it went ("Andy answered, and the tool got the answer"), Its Thread (**Open the Thread**, or "It is gone"), Tokens, When, Version, Who had it open, and Asked first with who allowed or declined it and when.
- An **access given**: "Gave access: Read Tasks, api.example.com", or "Allowed version 8" when that put it in use. Taking access back gives nothing, so it has none.
  - Under it: "By Ann." or "By Andy, asked by Ann.", and for a version allowed, what it was given or "Nothing more".
  - Its details: What it was given, Given by, When and Version.
- A **refused site**: "Refused: objects.example.com, a site it didn't name", or "Refused: other sites it didn't name".
  - Its details: Why it was refused, When, with how many times, Version and Who had it open.
- **Changed files**, by an open tool: "Changed its files", under it "3 written, 1 deleted. Version 8, open by Ana".
  - Its details: In its folder, with the same counts, When, Version and Who had it open.
- With no entry in the address the newest is open. **Show more** reads the next page.
- A **background run**: "Running in the background", "Ran in the background", "Failed in the background", "Stopped by the fire alarm", "Stopped, as it was switched off" or "Cut by a restart".
  - Under it: its error with the file and line, else how many events it had.
  - Its details:
    - its error in a red block with the file and line;
    - When, with how long it took, and Version;
    - What set it off: each event, a link to its record (a request's to its entry here), with the states before and after and when;
    - What it read, "3 Projects, 14 Tasks, acme/radar, Radar (Shop)", each repository by its name and each Installed app by its name and Project, or "Nothing";
    - Its files, only when it changed any: "3 written, 1 deleted";
    - Internet: a line per site, "2 requests, 12 KB, 1 failed", with "1 refused, as it didn't name this site", or "Nothing";
    - Tries: whether its events were given the first time or the second;
    - Events not given, only when there are any: how many were skipped, dropped or left out, each with why;
    - **What it logged**, as plain text, with how many more lines weren't kept.
- A failed run or an opening with an error has **Ask for a fix**, which opens a Thread as Ask for a change does; beside it, "The Agent reads this record itself, so there is nothing to copy."
- Foot: "Kept for 90 days; creates and changes for as long as the tool."

### Access tab

- What the version in use asks for, in **groups**, each a card, only those with a row but the last, which always shows:
  - **Reads:** Projects, Tasks, Initiatives and Roadmaps, Ideas, Stats;
  - **Private things it reads:** repositories, Threads and Attachments, each with its Projects; the status and the logs of Installed apps, each with its own apps;
  - **Creates, changes and starts:** Ideas, Tasks;
  - **Files:** its own folder, with Off, Read only and Read and write, none past what the version asks for; under it "Its folder: NAS › tools/Release radar", a link, and what keeps it from its files, with **Choose one in Settings** or **See its Data tab**;
  - **When it runs:** Runs in the background;
  - **[Where it can send things](#where-it-can-send-things)**: its sites and the home network.
- **Over the groups, the tab in one line:** "4 allowed, 1 asked first, 1 off. 2 rows have nothing picked yet." with **Pick Projects for all rows**. "2 rows have nothing picked yet" leads to the first of them.
  - A tool that asks for nothing: "It asks for nothing of The Office."
- **While any reading is Allowed and the tool names no sites,** a warning over the groups: "It can send anything it reads anywhere on the internet", "Set reading to Off if you wouldn't be fine with that." It says "your home network" in place of "reading" when that is all the tool may read.
- **A row:** what it is and what it lets the tool do, "The tool says:" with its reason, and its setting at the end, a segmented control of Off, Asked first and Allowed as the [access list](../2.19-tool-shelf.md#the-access-list) has them.
  - Under them, while it isn't Off, its Projects as a button: "In 3 Projects", "In every Project, later ones too", each with "and Office-wide" when ticked, "Office-wide alone", or "In no Project yet" (amber).
  - On the rows of Installed apps the button says "2 Installed apps", or "No Installed app yet" (amber). They count among the rows with nothing picked; an app removed from The Office doesn't count.
- **Picking:** the button opens a small window named after the row, **Where it may read Tasks**: **Every Project** ("and those added later"), or the Projects with their marks as checkboxes, with a search over 10; under a line of its own **Office-wide**, on the rows that have it; **Save**, once something is changed, and **Close**.
- **Picking Installed apps:** the same small window, **Installed apps whose status it may read** or **Installed apps whose logs it may read**, with "An app you add later isn't picked by itself."
  - Each app is a checkbox with its name, "NotHomeAlone · on Home server" and Production or Test, with a search over 10.
  - Where Agents may not read it themselves, in amber: "Agents may not read these logs. What this tool reads, they can find in its log."; for the status, "this status".
  - With none in The Office: "No Installed app yet. Add one on a Project's page, under Installed apps."
- **Pick Projects for all rows** is the same window, **Projects for all rows**, "The same Projects on 5 rows. You can change each after." It counts the rows that aren't Off, and starts with what they have when they all have the same. The rows of Installed apps aren't in it.
- Each change counts at once, one that widens too, as the user makes it.
- **Runs in the background** also says "What sets it off: when a Task is Done."
  - While it is stopped, the red block of the [notice](#tool-tab), with **Start again**.
  - While its runs wait, such as for Docker, a warning "Its background runs wait" with why.
- **No version in use yet:** it says so, with **Review**, as access is given on the version's review.

#### Where it can send things

- **No version in use yet:** "No version is in use yet, so it can't send anything anywhere. The review of version 1 shows where it could."
- **A tool that names no sites:** "Any address on the internet, through The Office's server, as it names no sites. So there is nothing to allow for it. The Office itself and its workstation are never reachable."
- **A tool held to its [named sites](../2.19.1-tool-access.md#named-sites):** "It can send things to these 2 sites, and to no other.", then:
  - a row per site, "Send things to api.example.com", with the tool's reason and Off or Allowed; each sets its site alone, whatever another user set of the others since;
  - "Refused in the last 7 days: objects.example.com, 3 times", the 5 refused most, and **Open the record**;
  - **3 ways stay open**, folded: the [accepted limits](../2.19.1-tool-access.md#the-ways-round-it), while it may read anything.
- **Held, but its version in use names no sites:** a warning "Version 10 names no sites", "It is held to the sites of before. With the whole internet allowed, it could send what earlier versions read and saved anywhere.", with **Allow the whole internet**. A site of before says "The version in use doesn't name it. An earlier one did."
- **The home network:** the row **Reach your home network**, "Read from and send commands to any device there, such as a router, a meter or a server."; else "Version 7 doesn't ask for your home network, so it can't reach it."

### The Access tab with the rest of the new powers

> **Built** ([the design](../../design/tool-powers.html)), but for the requests of the last 7 days, which are designed, not built yet. It adds to the tab above.

- **More groups,** in this order among the others:
  - in **Creates, changes and starts:** changes and starts;
  - **People and tokens:** Ask people, then the [daily token limit](#daily-token-limit), which Starts shares;
  - **Tells and opens:** Notifications, opening records;
  - in **When it runs:** a [schedule](#its-schedule);
  - **[Secrets](#its-secrets)**, before Where it can send things.
- **A row's own choice** may be people: "Andy", and in amber "Nobody yet". The rows with nothing picked count these too.
  - Up to 3 people are named, "Andy and Jim"; more are counted, "4 people".
- **Who gave it:** "Given by <name> on <date>" is on an info mark beside the title of a row that isn't Off; one a person gave says "Given by Andy, asked by Ann." in the row too. One given before The Office kept who has neither.
- **Picking people,** in the same small window, **People it may ask**: "They answer with their own Office tools and Authority. Someone you hire later isn't picked by itself.", then each as a checkbox with their Avatar, name and Role; the Caretaker isn't listed.
  - With nobody to ask: "Nobody can be asked yet. Chat is turned on in a person's Role card."
- **Where it can send things** also shows the requests of the last 7 days, to each named site, or to each site and device of a tool that names none, a device marked "at home".

#### Daily token limit

- Before the tool has one: "Allowing Ask people or Start Tasks, or having it asked first, sets a daily token limit of 200,000 tokens, which you can change here.", naming only those of the two its version asks for.
- A field with its unit, "200,000 tokens a day", under it "For answering its questions and the Tasks started for it: input, output and cache writes.", **Save** once it is changed, and today's use on a bar: "124,000 of 200,000 used today · resets 00:00".
- Under it what used it, the most first: a question or a Task, a link, with its tokens; "Started yesterday" on one of an earlier day. One whose Thread is deleted is plain words, and a Task no longer there "A Task that is gone".
- An empty field says "Set a daily token limit.", and one under the least "A daily token limit is 10,000 tokens or more."
- Used up: the bar is full in the danger colour, "Used up. It asks and starts nothing more until 00:00. What runs goes on."

#### Its schedule

- **At times of day** or **Every so often**, a segmented control; the times as chips with **Add a time** and the weekdays as toggles, or one select. "On the office's clock, Europe/Warsaw." and "Next: tomorrow at 03:00".
- "Version 8 suggests every day at 06:00." with **Use these times**, when the tool's suggestion differs.
- A time less than 15 minutes from another is refused under it: "At least 15 minutes apart."
- While a time is typed and not added, **Save**, and the main button of a review, are disabled: "Add the time you typed, or clear it."

#### Its secrets

- A row per secret the version names: its name, "for api.example.com", the tool's reason, and **Not set** with **Set**, or "Set by Ana on 24 Dec" with **Change** and **Remove**. The card's head counts them: "1 set, 1 not set".
- **Set** opens a small window of The Office's with a password field: "Sent only to api.example.com, by The Office. The tool and Agents never see it." **Change** opens the same, empty, as the old one is never shown.
  - For a device reached over http, a warning in it: "It is sent without encryption", "This device is reached over http, so anybody on your home network could read the secret on its way."
- **Remove** asks first, in a small window: "The tool can't use it for api.example.com any more, until you type it again. The Office doesn't keep it."
- Note under them: "From now on each version a person makes waits for you.", or before any is set "Once one is set, each version a person makes waits for you."

### Data tab

- **Saved data**: how much of its limit is used, on a bar, how many values and when they last changed, **Download** and **Clear** (red), which asks first in a small window; and the note "Not a place for passwords or keys": "What is typed into a tool is plain data, readable in The Office's backups. A tool's code can also write it to its log, which Agents read."
- **Copies**: a row per copy with what it was taken before, when, its size and until when it is kept, **Download** and **Bring back**, which asks first.

- **Files**, a card between the two, while the tool has a folder or is allowed Files: its path with **Open in Files spaces**, "84 files, 87 MB, and 9 MB more in the bin", "There is no limit on it." Each trouble of [2.19.1](../2.19.1-tool-access.md#when-its-files-space-doesnt-answer) shows as an alert here:
  - "NAS can't be reached." with the storage's error and **Try again**; the size reads "at 14:02";
  - "Its folder is gone." with **Make a new folder**;
  - "Its folder is being moved." and "NAS is full.";
  - "No folder is chosen for tools yet." with **Choose one in Settings**.

## Its windows

- Each is a [window](../4.1-ui-rules.md#windows) of The Office's, drawn outside the tool's page.

### Reviewing a version

- Medium. Its title is **Allow access** when the version asks for more, else **Review version N**, with the tool's mark, name and version.
- From the top:
  - what changed, who made it, when, in which Thread (a link), how many files changed, and **Show its files**;
  - **Why it waits for you**, when it isn't for what it asks: who may not do themselves what the tool may, or who asked to use a version that reads an older shape of the saved data;
  - **Which data to start with**, for such a version: the two choices of [Use this version](#versions-tab);
  - **It names no sites any more**, in red, for a version that names none after one that did: "Version 10 could reach any address on the internet. It could send what earlier versions read and saved anywhere on the internet.";
  - **It asks for** (a first version) or **It asks for N more**, the rows in the [Access tab's groups](#access-tab), each with its setting and its Projects, and **Pick Projects for all rows**;
    - each site it adds to those of before is a row among them, "Send things to github.com", Off or Allowed;
  - **Allowed already**, as badges, "Change these on its Access tab";
  - **Where it can send things**, for a version that names its sites, never folded: each site with its reason and **New** on one added, then **What stays open**, the [accepted limits](../2.19.1-tool-access.md#the-ways-round-it) that apply;
  - "It may reach any address on the internet.", for a version that names no sites, and "It reaches your home network only if you allow it, and The Office and its workstation never."
- Between the body and the bar, never scrolled away, while any reading, the home network included, is allowed already, or asked for and not at Off: "**Release radar can send anything it reads anywhere on the internet.** Allow it only if you'd be fine with that."
  - For a tool held to its sites: "**Release radar can send what it reads to these 2 sites, and to no other:** registry.npmjs.org and libraries.io.", with "3 ways stay open", which leads to What stays open. Over 3 sites it says how many, without their names.
  - For a version that names no sites any more, in red: "**Release radar could send anything it holds anywhere on the internet.** Allow it only if you'd be fine with that."
- Under it, "2 rows have nothing picked yet. You can use the version all the same.", which leads to the first and stops nothing.
- **Picking Projects** is a step of this window, with **Cancel** in place of Close, never a window over it ([4.1 A step before an action](../4.1-ui-rules.md#a-step-before-an-action)).
- Its bar: **Allow N and use version 8** (primary, N counting the rows not at Off, sites among them), **Use without it**, **Keep version 7**, and Close, which chooses nothing. With every row at Off, or nothing asked, the first is **Use version 8** and the second goes. A first version has no Keep.
  - For a version that names no sites any more, the first is **Allow the whole internet and use version 10** (red), and **Keep version 9** is the primary one.
- A press outside asks "Close without saving?" once anything in it is set otherwise than it opened ([4.1 Closing a window](../4.1-ui-rules.md#closing-a-window)).
- While a tab of the device is shared with operate access, a red alert "Stop sharing this tab first" with **Stop sharing** is at the top, and the buttons that give access are disabled, saying so. A share of another tab of the device shows as the service's refusal, once a button is pressed.

### Allow access with the rest of the new powers

> **Built.**

- **Daily token limit** shows, with the tool's own or 200,000 in it, while Ask people or Start Tasks isn't Off; the main button is disabled with "Set a daily token limit." while it is empty, or with what else is wrong with it. The tool's own limit is set only once the user changes it here.
- **Picking people** is a step of the window, as picking Projects is.
- **When it runs:** the suggested times, changed in place.
- **Its secrets**, under Where it can send things: each with its name, its site and the tool's reason, and "Not set: you type it on its Access tab.", or "Set already." when the version may use the one typed before.
- **A person who gives access** has no window: the record and the row name them.

### A site the tool didn't name

- Small, over the open tool, when a tool held to its named sites opens another: "Release radar opens a site it didn't name", the whole address in a frame of its own with the site in bold, "What is in the address reaches that site.", **Open it**, **Don't open it** and Close, which doesn't either. As in Asked first, nothing takes a press in the first half second.
- The same from a tool's [Notification](../2.7-notifications.md#a-tools-own-notifications), over any page. While the tool's sites can't be read its title is "Release radar opens a site".

### Asked first

- Medium, over the open tool, or from the [Record tab](#record-tab) for a request from the background: "Release radar asks to create a Task" (or "to capture an Idea"), with the record as it would be made: its Project (or "Office-wide"), and for a Task its Kind, Priority, Tags and "Comes to Backlog"; then its title and its whole text, as plain text in a frame of their own.
- Above the bar, never scrolled away: "These are the tool's words. Nothing starts by itself: the Task comes to Backlog with Auto mode off. To stop being asked, set Create Tasks to Allowed on the tool's Access tab." For an Idea, it waits in Ideas, and the access is Capture Ideas.
- **Create the Task** or **Create the Idea** (primary), **Don't create it**, and Close, which means don't for an ask from the page and leaves one from the background waiting. Nothing in the window, Close and Esc included, takes a press in its first half second.
- Further asks wait behind it, each in a window of its own.
- A toast says how it ended: "The Task was created in Backlog.", "The Idea was created.", or "The Task wasn't created." with why.
- An answer that couldn't be sent keeps the window open, with "Your answer wasn't taken" and the service's words.
- **A question,** in the same window: "Morning report asks to put a question to Andy", the Person, then the question and the material apart, each as plain text in a frame of its own, the material folded over 12 lines with **Show it whole**, or "It has no material."
  - Above the bar: "These are the tool's words. Andy works with their own Office tools. Settings, access and Plans stay refused. To stop being asked, set Ask people to Allowed on the tool's Access tab."
  - **Ask Andy** (primary) and **Don't ask**; the toast says "The question was put.", or "The question wasn't put." with why.
- **For changing and starting work,** the same window, with the Task or Idea as a link that opens in a new tab, as leaving the open tool declines what it asks, and its Project:
  - **a change:** "Release radar asks to change a Task", then each field **Now** and **As it would be**; **Change it** and **Don't change it**; a drop is "asks to drop a Task", with **Drop it** in red and **Don't drop it**;
  - **a start:** "Release radar asks to start a Task", its Pipeline and Usage estimate, and "Its tokens count toward the tool's 200,000 a day."; **Start it** and **Don't start it**.
  - Above the bar: "These are the tool's words. To stop being asked, set Change Tasks and Ideas to Allowed on the tool's Access tab.", or Start Tasks;
  - the toast says "The Task was changed.", "The Task was dropped." or "The Task was started, or waits in the queue.", or "The Task wasn't changed." with why.

### Name and icon

- Medium: **Name**, **What it does** ("One line, shown on its tile."), **Icon** and **Colour**, each a row of tiles, and **Save**.

### Remove

- Small, "Remove Release radar?": "It leaves the shelf for everyone, stops running and loses its access. Its versions, data and record are kept for 30 days under Removed tools.", what it created that stays, and **Remove** (red).

## Elsewhere

- **In a chat,** each version an Agent makes shows as a card: the tool's mark, its name, "Version 8 · 3 files changed", **In use** or **Waits for you** (with an amber edge), what changed, then **Open**, or **Review** and **Open version 7**.
- **In Needs you:**
  - "Version 8 of the tool Release radar waits for you", when it was made, what it asks for or why else it waits, and **Review**;
  - "The tool Advisory watch asks to create a Task", the record as in [Asked first](#asked-first), "A request nobody answers ends after 7 days.", **Create the Task** and **Don't create it**; the answer is final, and the toast is Asked first's.
- **In Activity,** each background run while it runs: [Activity › Other running work](activity.md#other-running-work).
- **As Notifications,** a request from the background and the two that only tell: [2.7 Tool shelf Notifications](../2.7-notifications.md#tool-shelf-notifications).

### Elsewhere with the new powers

> **Built,** but for the filter, which is designed, not built yet.

- **In Needs you:** a change, a start and a question asked first from the background, each as [Asked first](#asked-first) shows it; and [what waits in a Thread the tool started](now.md#needs-you).
- **As a Notification:** the toast has the tool's mark, "The tool Release radar", its line as plain text, the site's name under it when it opens one, and **Mute this tool**. Muting says "Release radar is muted for you. Unmute it in Account › Notifications." A file that doesn't open says why in a toast, and the Notification stays open for everyone, as one whose site the user chose not to open does ([2.7](../2.7-notifications.md#a-tools-own-notifications)).
- **In the record:** [questions](#record-tab) with their Thread and tokens, starts, changes with before and after, Notifications, secrets used by name and site. The filter gains **Questions and starts** and **Files**.
- **In a Thread it started:** [thread.md](thread.md#a-thread-a-tool-started).

## States

- **No tool yet:** a card "No tools yet", "Describe a small tool in a chat: a list you share, a converter, a page that watches something. An Agent builds it, and it stays here for everyone.", **New tool** and "New tool opens a chat with <name>, who holds Builds tools."; Examples under it.
- **An empty record:** "Nothing here yet", "What the tool creates, what it is refused and its background runs show here." A failed read of it: "The record can't be read"; an entry that isn't there: "This entry isn't in the record."
- A failed read of the tools shows the danger alert "The tools can't be read" with the service's words.
- An address of no tool says "This tool isn't on the shelf any more.", with **Removed tools** when it is there.
- **Page width 1000px and under:** the record's list narrows to 300px at most; nothing else changes.

### On a phone

- 600px and under ([Phone](../4.1-ui-rules.md#phone)):
  - the shelf is one card of rows with a chevron, each with its badge under its words, and **New tool** is full width;
  - an open tool shows alone with **Back to Tool shelf** in the top bar; Full screen stays in its head, and Ask for a change and Switch off move to its **More actions** Sheet, above Name and icon and Remove;
  - the notice line's buttons are full width under its words;
  - the Record tab shows the list, then the entry picked alone with **All entries**;
  - a row's settings go under its words, as wide as the row.
  - the Access tab's groups are folded cards, each head naming what is in it, "Reads · 3 allowed", with "2 to pick" in amber; the first with something to fix is open;
  - a row's Projects are a button as wide as the row, and Picking opens as a Sheet.
- **Reviewing a version**, **Asked first** and **A site the tool didn't name** keep every choice in their bar, the main one across it and the others two beside each other, and not under More actions: a choice that gives less is never harder to find than the one that gives more.

## Domain facts

- The tools, their versions, access, data, record and limits: [2.19](../2.19-tool-shelf.md).
- What the users alone may do here: [2.19 Who gives access](../2.19-tool-shelf.md#who-gives-access).
- The duty Builds tools: [2.2 Duties](../2.2-people.md#duties).
