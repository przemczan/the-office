# Files space picker

Covers: the Files space picker window, what opens it and its titles, picking files and folders to attach, choosing a folder to save, move or copy to, setting a Project space, choosing the tools' folder, its Places list, its listing and search, how it differs from the Repository file browser, the phone layout.

## Where it is

- As [2.17](../2.17-files-space.md) decides it.
- The Files space picker picks from the Files spaces; it is never the [Repository file browser](project-page.md#files), which picks one file committed on a Project's base branch, read from one commit. They share no component and never open each other.
- A medium window, keeping 640px of height as its folders change ([4.1 Windows](../4.1-ui-rules.md#windows)).
- It opens in one of six uses, each with its title:
  - **Attach from a Files space**: **Add** › **From a Files space** on a Task's or an Initiative's Attachments, **Attach…** › **From a Files space** on an Idea's card ([ideas.md](ideas.md#more-menu)), and in New Task and Capture an Idea ([task-page.md › Files space links](task-page.md#files-space-links));
  - **Save to a Files space**: on a file Attachment's viewer, document window or HTML preview ([2.1.2 Save to a Files space](../2.1.2-ideas-and-attachments.md#save-to-a-files-space));
  - **Move <n> items to** and **Copy <n> items to** ("Move <name> to" for one): Move to… and Copy to… in [Files spaces](files-spaces.md#listing);
  - **Set the Project space**: Set Project space and Change on the [Project page](project-page.md#project-space);
  - **Choose the tools' folder**: Choose a folder and Choose another in [Settings › Tool shelf](settings.md#tool-shelf).
- Opened from inside a window (the viewer, the document window, the HTML preview, New Task, Capture an Idea), it is a step of that window rather than a window over it ([4.1 A step before an action](../4.1-ui-rules.md#a-step-before-an-action)).
- As a step it takes the window's body and its bar.
- **Cancel**, in place of Close, goes back to what the window showed.

## Layout

- A body of two columns: the [Places list](#places-list), 200px, beside the [folder](#folder).
- The bar at the foot, with its actions on the left and **Close** on the right ([4.1 Window frame](../4.1-ui-rules.md#window-frame)).
- With no Files space in The Office the body holds only "No Files space yet. Add one in Settings to keep files for your Projects in a folder, a bucket or a share." and a link to [Settings › Files spaces](settings.md#files-spaces).

## Places list

- **For this work**, first, when the window opens for a Task, an Initiative or an Attachment of one: the Project spaces of its Projects, each with the Project's mark and name ([2.17 The work's places](../2.17-files-space.md#the-works-places)).
- **Project spaces**, in Set the Project space, Choose the tools' folder and Move or Copy: every Project space set, each with its Project's mark.
- **Files spaces**: each Files space with its kind's icon; an Unreachable one with its danger mark.
- The place shown is tinted with the accent bar.

## Where it starts

- Attach and Save: the work's first Project space, else the folder this browser used last for that use, else the first Files space's root.
- Move and Copy: the folder the items are in.
- Set the Project space and Choose the tools' folder: the one set, else the first Files space's root.

## Folder

- A crumb of the folder's path from its Files space's name, each part a link, and at its end the field "Find by name", which searches the Files space shown, its matches in place of the folder with their folder's path under each name.
- In every use but Attach, **New folder** sits beside the crumb, making a folder in the folder shown, as in [Files spaces › New folder](files-spaces.md#new-folder), and opening it.
- The rows: the kind's icon, the name, the size or number of items, and the modified time; folders first, by name.
- A press on a folder's name opens it; Enter opens the focused row's folder; Backspace opens the parent.
- An Unreachable Files space shows its danger alert with the error and **Try again** in place of the rows.
- Empty: "This folder is empty."

## Attaching

- Each row, file or folder, has a box; Space or a press on the box picks it, and picks are kept across folders and Files spaces.
- A strip above the bar lists what is picked as chips, each with its icon, name and × ("Leave out <name>"), and "<n> picked".
- The bar: **Attach <n> links** (primary), **Attach copies** (secondary), **Close**.
- **Attach copies** is disabled while a folder is picked, saying "A folder is always attached as a link." ([2.1.2 Attach a copy](../2.1.2-ideas-and-attachments.md#attach-a-copy)).
- Both are disabled while nothing is picked, saying "Pick a file or folder first."
- Done: the window closes and the toast says "<n> links attached" or "<n> copies attached".

## Choosing a folder

- In every use but Attach the folder shown is the one chosen; files show dimmed, as they can't be chosen, and folders open.
- The bar's main action names it: **Save here**, **Move here**, **Copy here**, **Set as Project space**, **Use as the tools' folder**, with the folder's path in its tooltip.
- It is disabled, with its reason on hover, for a folder that can't take it:
  - the folder the items are in already, for a move: "They are already in this folder.";
  - a folder being moved, or inside it: "A folder can't move into itself.";
  - an Unreachable Files space, or one being copied: "<Files space> is unreachable." or "<Files space> is read-only while it is copied.";
  - for a Project space, another Project's space or a folder inside or above it: "<folder> overlaps <Project>'s Project space." ([2.17 Project space](../2.17-files-space.md#project-space));
  - for the tools' folder, one that overlaps any Project space, with the same words; the one set, "<Files space> › <path> is the tools' folder already."; or a tool's own folder or one in it, "<folder> is in the folder of <tool>. Choose one outside the tools' own." These show as an alert under the picker too.
- A name already in the folder asks as [Files spaces › A name already there](files-spaces.md#a-name-already-there) does, in a step over the bar.
- A move or copy closes the window at once and goes on in the [progress panel](files-spaces.md#progress-panel).

## Setting a Project space

- Above the folder, a form of two options ([2.17 Project space](../2.17-files-space.md#project-space)):
  - **A new folder** (picked at first): "Named <Project>, made in the folder below.";
  - **The folder below**.
- With A new folder, the main action reads **Make the folder and set it**, and a folder of that name already there holds it, saying "<folder> already holds <Project>. Open it and pick The folder below to use it."
- Done: the window closes and the Project space section shows the new place.

## Phone

- The window fills the screen ([4.1 Phone](../4.1-ui-rules.md#phone)).
- It opens on the folder it starts in; **‹ Places**, the crumb's first part, shows the Places list alone as rows 48px high with a chevron.
- Rows are 56px high, boxes and folders' presses at least 44px.
- The bar runs: the main action, widest; **More actions** (Attach copies; New folder); **Close**.

## Domain facts

- [2.17 Linking files and folders](../2.17-files-space.md#linking-files-and-folders).
- [2.1.2 Files space link](../2.1.2-ideas-and-attachments.md#files-space-link).

## Defaults

- Attach and Save start in the work's first Project space, else the folder last used for that use in this browser.
