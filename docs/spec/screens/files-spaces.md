# Files spaces

Covers: the Files spaces page and its place in the rail, the Places column, a Files space's head and tabs, the folder listing, selecting several files and folders, uploading and dragging, New folder, Rename, Delete, a name already there, the progress panel, search by name, a file's page (Preview, Details, Linked from, Versions, History), the Bin tab, the History tab, Unreachable and read-only states, the phone layout.

## Where it is

- The Files spaces themselves, their storage and their credentials are set in [Settings › Files spaces](settings.md#files-spaces); a Project's Project space on its [Project page](project-page.md#project-space); picking files and folders for another screen is the [Files space picker](files-space-picker.md).
- Routes:
  - `/files-spaces`: the Files space last opened in this browser, else the first by name; with none, the [empty page](#states);
  - `/files-spaces/$filesSpaceId`: its root folder;
  - `/files-spaces/$filesSpaceId/folders/$folderId`: a folder;
  - `/files-spaces/$filesSpaceId/files/$fileId`: a [file's page](#a-files-page);
  - `/files-spaces/$filesSpaceId/bin`: the [Bin tab](#bin-tab);
  - `/files-spaces/$filesSpaceId/history`, narrowed by `?folder=<id>` or `?file=<id>`: the [History tab](#history-tab).
- A folder's and a file's address is its link's address, by ids, never by path ([2.17 Linking files and folders](../2.17-files-space.md#linking-files-and-folders)).
- An address whose file or folder has moved to another Files space replaces itself with where it is now, as a link follows its file.
- The search is in the address as `q`, and `all=1` while it searches every Files space ([Search](#search)).
- Open it from **Files spaces** in the rail, after Projects ([shell.md › Rail](shell.md#rail)), from a link's chip, and from the top bar's search.
- The page title is "Files spaces"; its crumb is the open Files space's name.
- The Project filter doesn't narrow it: every Files space is office-wide ([2.17 Files space](../2.17-files-space.md#files-space)).

## Layout

- Two columns: the [Places column](#places-column), a [side column](../4.1-ui-rules.md#list-and-details) 240px wide, beside the open Files space.
- The open Files space: its [head](#head), the tabs **Files**, **Bin** (with its count while above 0) and **History**, then the open tab.
- At a page width of 1224px and under, the Places column is gone and the head's Files space name becomes a select of the Files spaces and Project spaces, grouped as in the column.
- At a page width of 664px and under, the page padding shrinks to 14px and the listing drops its Size and Modified columns; each row's second line shows the size and modified time.

## Places column

- A nav named "Places", in two groups.
- **Files spaces**: a row per Files space, by name, with its kind's icon (the `hard-drive` icon for Local disk, `cloud` for S3-compatible, `server` for SMB) and its name; an Unreachable one adds a danger mark, one being copied an info mark, each with its words in the tooltip.
- **Project spaces**: a row per Project with a Project space set, by name, with the Project's mark, its name and "<Files space> › <folder path>" under it; a press opens that folder.
- The row of the Files space shown is tinted with the accent bar; while the folder shown is a Project space or inside one, its Project's row is tinted instead.
- At its foot, visible however long the listing, **Open in Settings** (gear icon) opens [Settings › Files spaces](settings.md#files-spaces).
- With no Project space set, the second group reads "No Project space yet. Set one on a Project's page." with no link.

## Head

- The Files space's name, its kind as a neutral badge ("Local disk", "S3-compatible", "SMB"), and its state badge while it isn't plainly in use: **Unreachable** (danger) or **Being copied** (info) ([States](#states)).
- Actions on the right, in order:
  - **Upload** (primary, upload icon), a split button: its main half picks files; its menu has **Upload files** and **Upload a folder**;
  - **New folder** (folder-plus icon);
  - **More** (a menu): **Rescan**, **Copy link**, **Open in Settings**.
- **Rescan** reads the Files space again whole ([2.17 Files written outside The Office](../2.17-files-space.md#files-written-outside-the-office)); its button shows "Rescanning…" meanwhile and a toast "<Files space> rescanned" once done.
- Upload and New folder upload into, and make a folder in, the folder shown; on the Bin and History tabs they are hidden.

## Folder bar

- On the Files tab, above the listing, one row: the folder's path as a crumb, then the search field at the row's end ([Search](#search)).
- The crumb starts with the Files space's name; each part is a link to its folder and a drop target ([Dragging](#dragging)); a long path folds its middle parts into a "…" menu.
- While the folder shown is a Project space or inside one, a line under the crumb reads "Project space of <Project mark> <Project>", the Project a link to its page.

## Listing

- A table of the folder's folders and files, folders first, each part sorted by name.
- Columns: a box, **Name**, **Size**, **Modified**, and an unlabelled More column.
- **Name**: the kind's icon (folder, text file, picture, PDF, archive, other file), the name, and its marks:
  - a Project space: the Project's mark, its tooltip "Project space of <Project>";
  - the tools' folder: the Tool shelf's icon (wrench), its tooltip "The tools' folder, which holds a folder for each tool with files"; a tool's own folder: the same icon and, but on a phone, the tool's name, its tooltip "<tool> keeps its files here" ([2.17 The tools' folder](../2.17-files-space.md#the-tools-folder));
  - linked: a link icon with the number of places linking it; a press opens a popover listing them, each a link ([4.1 Marks and their words](../4.1-ui-rules.md#marks-and-their-words));
  - a name that breaks the name rule: a warning icon, tooltip "This name breaks the name rule: <rule>. Rename it before moving or copying it." ([2.17 Names](../2.17-files-space.md#names)).
- **Size**: a file's size ("2.4 MB"); a folder's number of items ("12 items").
- **Modified**: "18 min ago" within the day, "3 Dec, 10:05" before, the full time in the tooltip.
- Pressing a column's head sorts by it, again reverses it; folders stay first; the sort is kept in this browser.
- A press on a folder's row opens the folder; a press on a file's row opens its [page](#a-files-page); the box picks it instead ([Selecting](#selecting)).
- Each row's **More** ("More for <name>") holds, in order: **Open** (a file opens as its kind does; left out for a kind that only downloads), **Download** ("Download as zip" for a folder), **Rename**, **Move to…**, **Copy to…**, **Copy link**, **History**, and **Delete** last, in the menu's danger look.
- **Move to…** and **Copy to…** open the [Files space picker](files-space-picker.md) to choose the folder; **History** opens the History tab narrowed to it.
- A file whose name breaks the rule has Move to… and Copy to… disabled, saying "Rename it first: its name breaks the name rule."
- A long folder's rows are drawn as they scroll into view, so a folder of thousands of entries opens at once.
- While the folder is read from the storage, a thin loader runs under the folder bar and the index's rows show; what the storage holds replaces them once read ([2.17 The index](../2.17-files-space.md#the-index)).
- Empty: "This folder is empty. Drop files here, or use Upload."

## Selecting

- A press on a row's box picks it; Shift-press picks or clears the run from the one pressed last; the head's box picks every row, indeterminate while some are picked.
- Once one is picked, the selection bar replaces the folder bar: the head's box, "<n> selected", **Download** ("Download as zip" for more than one file or any folder), **Move to…**, **Copy to…**, **Delete** (danger, trash icon), and **Clear** at its end.
- Esc or **Clear** ends the selection; opening another folder ends it too.
- Picked rows are tinted, as a picked Attachment is.
- Move to… and Copy to… are disabled while a picked name breaks the name rule, saying which.

## Uploading

- **Upload files** and **Upload a folder** open the browser's own picker; a folder keeps the folders inside it ([2.17 Uploads](../2.17-files-space.md#uploads)).
- A file over the upload size limit is refused before it is sent, in the progress panel: "Not uploaded: over <upload size limit>, the upload size limit."
- A name that breaks the name rule is refused in the progress panel, naming the rule.
- Each upload goes up in parts and shows in the [progress panel](#progress-panel); its file shows in the listing only once complete.

## Dragging

- Files and folders dragged from the computer over the listing show a drop overlay over it, "Drop to upload to <folder>"; over a folder's row or a crumb part, that row or part is ringed and the overlay names it.
- Rows dragged onto a folder's row or a crumb part move there, within the Files space; the picked rows move together when the dragged row is picked.
- A drop onto the folder the rows are in, or a folder into itself, does nothing.
- Every drag has its keyboard and button way: Upload, and Move to….

## New folder

- A small window "New folder in <folder>", with **Name** (placeholder "New folder"), **Make folder** and **Close**.
- A name already in the folder, compared without case, or one that breaks the name rule, holds Make folder with the reason under the field.

## Rename

- A small window "Rename <name>", with **Name** holding the name, its part before the extension selected; **Rename** and **Close**.
- The name rule and a name already there hold Rename with the reason under the field, as in New folder.

## Delete

- **Delete** opens a small window "Delete <name>?" ("Delete <n> items?" for several).
- Its words: "It goes to the bin of <Files space>, where it can be restored for <bin period>." ("They go…"), up to four names and "and <n> more".
- When it deletes a tool's folder, first: "<tool> keeps its files there, and can't read or write them while they are in the bin." ("<n> tools keep their files there…", naming them, for several).
- When anything it deletes is linked: "<n> places link it. Their links show In the bin until it is restored." ([2.17 What a link shows](../2.17-files-space.md#what-a-link-shows)).
- **Delete** (red) first, **Close** on the right.
- Done: the toast "<name> moved to the bin" ("<n> items moved to the bin") with **Undo**, which restores them.
- A refusal shows as the toast "<name> wasn't deleted: <reason>", the service's words, as for a folder holding a Project space deeper down ([2.17 Project space](../2.17-files-space.md#project-space)).
- A Project space's folder can't be deleted: **Delete** in its row's More, and in the selection bar while it is picked, is disabled, with "<folder> is the Project space of <Project>, so it can't be deleted. Delete what is inside it instead." as its title.
- Nor can the tools' folder: **Delete** is disabled the same way, with "<Files space> › <path> holds the tools' files. Choose another folder in Settings › Tool shelf first."

## A name already there

- An upload, a move, a copy or a restore onto a name its folder already holds opens a small window "<name> is already in <folder>" ([2.17 A name already there](../2.17-files-space.md#a-name-already-there)).
- A form of three options, **Keep both** picked at first:
  - **Keep both**, "The new one is named <name (2).ext>.";
  - **Replace**, "The one there goes to the bin.";
  - **Skip**, "This one isn't uploaded." ("moved", "copied", "restored").
- Under them, while more clashes wait, a box **Do this for the rest (<n> more)**.
- **Continue** and **Close**.
- Close cancels what is still to go: files already uploaded stay; a move or copy is undone as one that fails halfway is ([2.17 Moving, renaming and copying](../2.17-files-space.md#moving-renaming-and-copying)).

## Progress panel

- A card in the page's bottom-right corner, above the toasts, 360px wide, while an upload, a move or a copy of a Files space runs; it shows over every page of the shell until it is closed ([shell.md › Layout](shell.md#layout)).
- Its head: what runs ("Uploading 3 of 7 files", "Moving 120 of 340 files", "Copying 2 folders") with its share done ("42%"), a fold chevron, and **Close** once nothing runs.
- A row per file of an upload, or per move or copy: its kind's icon, its name, "to <folder>", a meter, "12.4 MB of 48 MB", and **Cancel** ("Cancel <name>").
- A row's state is one of:
  - **Waiting**;
  - running, with its meter;
  - "Connection lost. It goes on by itself once back." (warning), as an upload resumes from its last part;
  - **Uploaded**, **Moved** or **Copied**, with a check;
  - **Skipped**;
  - "Not uploaded: <reason>" (danger).
- **Try again** shows on a "Not uploaded" row, unless the size limit or the name rule refused it.
- Folded, the panel is its head with one meter for the whole.
- Uploads go on while the user moves around The Office; closing the tab stops them, and picking the same file again for the same folder within 24 hours goes on from its last part ([2.17 Unfinished uploads](../2.17-files-space.md#unfinished-uploads)).
- A full storage fails the row: "Not uploaded: <Files space> is full." ([2.17 A full storage](../2.17-files-space.md#a-full-storage)).

## Search

- The folder bar's field, "Find by name", searches the Files space shown; a select beside it, **In <Files space>** or **In all Files spaces**, widens it ([2.17 Search](../2.17-files-space.md#search)).
- Typing shows the matches in place of the listing, with a **Where** column after Name holding "<Files space> › <folder path>"; the selection, the rows' More and their presses work as in the listing.
- Its note: "Names only, as of each folder's last listing or Rescan."
- Esc or clearing the field brings the folder back.
- Empty: "Nothing matches “<query>”."

## A file's page

- It opens in place of the listing, the Files tab still chosen, the crumb ending in the file's name.
- Its head: the kind's icon, the name, and a line "<kind> · <size> · modified <time>" with its marks, as in the listing.
- Actions, in order:
  - **Open** (primary), left out for a kind that only downloads;
  - **Download**, primary for a kind that only downloads, else secondary;
  - **More**: **Rename**, **Move to…**, **Copy to…**, **Copy link**, and **Delete** last.
- **Open** opens it as a file Attachment opens: a picture in the viewer, a text file in the document window, an HTML file in the sandboxed preview ([2.17 Preview](../2.17-files-space.md#preview), [4.1 Attachments](../4.1-ui-rules.md#attachments)).
- An editable text file's document window has **Edit** in its bar ([Editing in the document window](#editing-in-the-document-window)).
- Below the head, cards stacked in one column, 1100px at most wide: **Preview**, **Details**, **Linked from**, **Versions** and **History**.
- At a page width of 1440px and over, Preview stands on the left and the others in a column on its right, 400px wide.

### Preview

- A picture fitted in a 16:10 box; a press opens the viewer.
- A text file's first 40 lines, monospace with line numbers, and "Open to read it all".
- An HTML file: "Opens in the sandboxed preview." with **Open**; in a tool's folder "Opens as text, as it is in a tool's folder."
- Any other file: "No preview for this kind of file. Download it to open it."

### Details

- Rows: **Files space**, **Path** (with **Copy**), **Kind** (Text file, Picture, HTML file, PDF, File), **Size**, **Modified**, and **Project space** while it is inside one.

### Linked from

- Head "Linked from · <n>"; a row per place linking it: the record's kind icon, the record as a link (a Task, an Initiative, an Idea, or "A message in <Thread>"), "Attachment" or "Mention", who linked it and when.
- Empty: "Nothing links it yet. Attach it to a Task, an Initiative or an Idea, or mention it in a message."

### Versions

- Head "Versions · <n>"; a row per earlier version, newest first: "Replaced <time> by <who>", its size, "In the bin until <day>", **Open** (the version opens as the file's kind does; **Download** for a kind that only downloads) and **Restore this version** ([2.17 Versions](../2.17-files-space.md#versions)).
- **Restore this version** opens a small window "Restore this version?": "The version of <time> replaces the file. The current file goes to the bin as a version.", **Restore** and **Close**.
- A file that changed since the page read it refuses the restore with the [two writers](../2.17-files-space.md#two-writers-on-one-file) words and reads the page again.
- Empty: "No earlier version. A write or a Replace over this file keeps the one it replaces here for <bin period>."

### History

- Its five newest entries, as the [History tab](#history-tab) shows them, and **All of its History**, which opens the tab narrowed to the file.

## Editing in the document window

- A text file the index judges editable, at most 1 MB, has **Edit** in the document window's bar; a larger one opens read-only with its first 1 MB ([2.17 Editing a text file](../2.17-files-space.md#editing-a-text-file)).
- Edit turns the window's body into a plain monospace text editor and its bar into **Save**, **Discard** and **Close**.
- Save writes the file whole with the change tag read as the window opened; a file changed meanwhile is refused with the [two writers](../2.17-files-space.md#two-writers-on-one-file) words, the edit kept, and **Read it again** replacing the window's text after asking.
- Done: the toast "<name> saved. The earlier copy is one of its versions."
- Closing with unsaved edits asks first ([4.1 Closing a window](../4.1-ui-rules.md#closing-a-window)).

## Bin tab

- Its head line: "Deleted files and folders stay here for <bin period>, then are deleted for good.", a field "Find in the bin", and **Empty the bin** (danger, secondary) at its end.
- A table: a box, **Name** (kind icon and name), **Where it was** (its folder's path), **Why** ("Deleted" or "Replaced", the second a version of a file still there), **By** (who, and the record whose work did it as a link), **When**, **Deleted for good** (the day), and **Restore** with a More holding **Delete for good**.
- Picking rows shows the selection bar: "<n> selected", **Restore**, **Delete for good** (danger) and **Clear**.
- **Restore** puts each back where it was, its missing folders made again; a name there asks as in [A name already there](#a-name-already-there); the toast "<n> items restored" with **Show them**, which opens the folder of the first.
- **Delete for good** and **Empty the bin** open a small window: "Delete <n> items for good? They can't be restored." or "Empty the bin of <Files space>? Its <n> items are deleted for good and can't be restored.", adding "<n> places link them. Their links show Deleted." when linked; **Delete for good** or **Empty the bin** (red) and **Close**.
- Deleting for good and emptying the bin are the users' alone ([2.17 Who may do what](../2.17-files-space.md#who-may-do-what)).
- Empty: "The bin is empty. What is deleted in <Files space> waits here for <bin period>."

## History tab

- The Files space's changes, newest first, under a heading per day ([2.17 A Files space's History](../2.17-files-space.md#a-files-spaces-history)).
- An entry: the change's icon, who made it, what ("uploaded 3 files to Specs", "moved spec.md from Specs to Archive", "restored a version of logo.svg", "changed the storage to SMB"), each file and folder a link, "for <record>" naming who asked as a link, and the time.
- An entry of several files folds them: "Show the 3 files".
- Narrowed, a chip above the list reads "In <folder path> and below" or "Only <file>", with × ("Show the whole Files space").
- 50 entries at a time, then **Show older**.
- Empty: "No change yet. Uploads, moves, deletes and restores made in The Office show here." ("…in <folder>" when narrowed).

## States

- No Files space: the page holds only the words "No Files space yet. Add one in Settings to keep files for your Projects in a folder, a bucket or a share." and **Add a Files space**, which opens [Settings › Files spaces](settings.md#files-spaces) with its new form.
- **Unreachable** ([2.17 Connection check](../2.17-files-space.md#connection-check)):
  - the listing and the Bin tab show a danger alert "<Files space> can't be reached" with the storage's error, credentials hidden, "Since 14:02", and **Try again**;
  - Upload, New folder and Rescan are disabled, saying "<Files space> is unreachable. Try again once it answers.";
  - the History tab still shows.
- **Being copied** ([2.17 The copy](../2.17-files-space.md#the-copy)):
  - an info alert above the folder bar, "Being copied to its new storage: 1,204 of 3,880 files · 2.1 GB of 6.8 GB. It is read-only until the copy ends.", with a meter and **Cancel**;
  - reading, opening and downloading work;
  - every action that writes is disabled, saying "<Files space> is read-only while it is copied."
- A folder or file not found: "This folder isn't in <Files space> any more." or "This file isn't in <Files space> any more.", with a link to the Files space's root; one in the bin says so with the day and a link to the Bin tab.
- Loading: a row loader, "Reading <folder>…".
- A listing that can't be read for another reason: a danger alert "<folder> can't be read" with the storage's error.

## Phone

- **Files spaces** is in the [More sheet](shell.md#more-sheet), after Projects.
- `/files-spaces` shows the Places column alone as rows 48px high, each with a chevron at its end; a Files space or Project space opens alone ([4.1 List and details](../4.1-ui-rules.md#list-and-details)).
- The top bar shows **Back**: to the parent folder, from a root folder to Files spaces, from a file's page to its folder; the title is the folder's or file's name.
- Under the head's name a row of the actions, each at least 44px high: **Upload** (primary; files only), **New folder**, **Select**, a search icon button that opens the field across the row, and **More**.
- The tabs scroll sideways in their own row.
- A row is 56px high: the kind's icon, the name wrapping to two lines, "<size> · <modified>" under it, the marks as icons whose words show on a press, and **More** (44px), which opens a Sheet of the row's actions.
- **Select** shows the rows' boxes and the selection bar fixed above the Tab bar: "<n> selected", **Download**, **Move to…**, **Delete**, and **More actions** (Copy to…); **Done** ends it.
- The progress panel is a 40px strip above the Tab bar, "Uploading 3 of 7 · 42%" with a meter, which opens a Sheet of its rows.
- A file's page stacks its cards, Open or Download full width at its top.
- Small windows open as Sheets ([4.1 Phone](../4.1-ui-rules.md#phone)).

## Domain facts

- [2.17 Files space](../2.17-files-space.md).
- [2.1.2 Files space link](../2.1.2-ideas-and-attachments.md#files-space-link).
- [4.1 Attachments](../4.1-ui-rules.md#attachments).

## Defaults

- The listing is sorted by name, folders first, until the user sorts it otherwise in this browser.
- The History tab shows 50 entries at a time.
- A text file's Preview shows its first 40 lines.
- The upload size limit (5 GB) and the bin period (30 days) are Office settings; the words show them as set ([2.17 Defaults](../2.17-files-space.md#defaults)).
