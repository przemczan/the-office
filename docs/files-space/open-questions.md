# Files space: open questions

**Closed on 2026-12-09:** every group below is settled, and [2.17 Files space](../spec/2.17-files-space.md) is the final spec the build follows, its defaults in [2.17 Defaults](../spec/2.17-files-space.md#defaults). This page is kept as the record of the decisions.

The decisions that stood between the draft Files space page and a full spec, grouped by decision. Each group is one decision: the question in a line, why it matters, the questions inside it, and the spec pages its answer changes. A decision Task settles a group, writes the answer into the spec, and marks the group settled here with a link to it. The facts behind an answer go in [research/](research/README.md).

## Space model and scope

- **Settled** on 2026-12-09 by the user: a Files space is a storage the user adds with a root folder, every one office-wide; a Project space is a folder of a Files space; Initiatives and Tasks have none; every Task's work reaches every Files space. The answer is in [2.17 Files space](../spec/2.17-files-space.md#files-space) through [What a Task's work reaches](../spec/2.17-files-space.md#what-a-tasks-work-reaches), and its default in [Agents ask before writing elsewhere](../spec/2.17-files-space.md#agents-ask-before-writing-elsewhere). The questions below are kept as a record.
- **Question:** what is a space, and what does each one reach?
- **Why it matters:** every other group builds on it: storage, Authority, links and the UI all name a space.
- **Inside it:**
  - What a space is: a root folder with a storage behind it, or a record with settings of its own (name, storage, limits).
  - Whether there are only the office-wide space and one per Project, or also spaces the user adds (for a team, a customer, an Initiative).
  - Whether an Initiative or a Task gets a space or a folder of its own, such as a folder for an Initiative's research notes.
  - Whether a Task in one Project, or an Initiative spanning several, reads another Project's space, and whether a file can be shared between Projects or only copied.
  - The term: "Files space" or "space" in the UI, and the [glossary](../../GLOSSARY.md) entry (the glossary avoids "workspace" for a Project, and calls The Office itself a workspace).
- **Spec pages:** [2.17](../spec/2.17-files-space.md), [2.1.1 Projects](../spec/2.1.1-projects.md), [2.1.4 Initiatives](../spec/2.1.4-initiatives.md), the glossary.

## Folders, files and uploads

- **Settled** on 2026-12-09 by the user: uploads go in parts and resume for 24 hours, at most 5 GB a file by default; many files and whole folders upload at once and a folder downloads as a zip; one portable name rule on every storage, case-insensitive; empty folders are kept; files and folders move, rename and copy across spaces too; a file is judged as an Attachment is; files written outside The Office show when a folder is listed, or on Rescan. The answer is in [2.17 Folders and files](../spec/2.17-files-space.md#folders-and-files) through [Files written outside The Office](../spec/2.17-files-space.md#files-written-outside-the-office), and its defaults in [Upload size limit](../spec/2.17-files-space.md#upload-size-limit) and [Unfinished uploads](../spec/2.17-files-space.md#unfinished-uploads). The questions below are kept as a record.
- **Question:** what may a space hold, and how does a file get in and out?
- **Why it matters:** it sets the limits the storage port, the API and the upload UI must keep, and what a user can count on.
- **Inside it:**
  - Upload size limit per file, and how large uploads go (chunked or resumable, progress, a broken connection).
  - Uploading many files or a whole folder at once, dragging and dropping, and downloading a folder (as a zip).
  - Names: allowed characters, case, length, the same name twice, names that differ only by case on SMB.
  - Empty folders, which S3-compatible storage has no notion of.
  - Moving, renaming and copying files and folders, and across spaces.
  - Whether The Office judges a file's kind and text as it does for an Attachment ([Text files and PDFs](../spec/2.1.2-ideas-and-attachments.md#text-files-and-pdfs)).
  - Files written to a space outside The Office (straight into the bucket or the share): seen at once, on a rescan, or never.
- **Spec pages:** [2.17](../spec/2.17-files-space.md), [2.1.2 Ideas and Attachments](../spec/2.1.2-ideas-and-attachments.md).

## Storage port and providers

- **Settled** on 2026-12-09 in Auto mode, answered for the user by the CTO: storage is per Files space, added and set in Settings › Files spaces, and one storage may hold several Files spaces whose root folders don't overlap; there is none until a user adds one; the local disk's default folder is `files/<id>/` under the Office data directory, or a folder the user names; The Office keeps an index of files in the database as a cache of the storage; SMB goes through the `smb3-client` library, with a system mount added as a local folder as the fallback; uploads and downloads go through the service, never presigned links; The Office keeps its bin and uploads in `.office/` at each root; saving checks the storage, and a failing call marks it Unreachable until the next one succeeds. The answer is in [2.17 Storage](../spec/2.17-files-space.md#storage) through [Connection check](../spec/2.17-files-space.md#connection-check), [Settings › Files spaces](../spec/screens/settings.md#files-spaces), [Project page › Project space](../spec/screens/project-page.md#project-space) and [5.2 Backend](../spec/5.2-stack.md#backend), and its defaults in [Local disk folder](../spec/2.17-files-space.md#local-disk-folder) and [Upload part size](../spec/2.17-files-space.md#upload-part-size). The questions below are kept as a record.
- **Question:** what is the storage port, and how do the local disk, S3-compatible providers and SMB sit behind it?
- **Why it matters:** it is the boundary everything else is built on; a port that fits one provider badly makes every later feature work around it.
- **Inside it:**
  - The port's operations (list, read, write, stream, move, delete, stat) and what each provider lacks: atomic rename on S3, listing cost, SMB's locks and path rules.
  - Where a Files space is added and set (Settings), and where a Project space is set (the Project page). Storage is per Files space, each being one storage ([Space model and scope](#space-model-and-scope)).
  - Whether one storage may be added twice with different root folders, and what root folder the local disk's first Files space has.
  - Where the local disk's files live: under the Office data directory (a new `files/` folder beside `attachments/`) or any folder the user names.
  - Whether The Office keeps its own index of files in the database, or reads the storage live.
  - SMB from Node on Linux: a library speaking SMB, or a share mounted by the system; what each needs on the machine.
  - Which S3-compatible features are required (multipart upload, presigned links) so AWS S3, R2 and MinIO all pass.
  - How the provider is checked when it is set (a connection check) and what the user sees when it is unreachable later.
- **Spec pages:** [2.17](../spec/2.17-files-space.md), [5.2 Stack](../spec/5.2-stack.md), [5.3 Modules](../spec/5.3-modules.md), [Settings](../spec/screens/settings.md), [Project page](../spec/screens/project-page.md).

## Credentials and secrets

- **Settled** on 2026-12-09 in Auto mode, answered for the user by the CTO: a storage's credentials are kept in the database as Secret variables are, never sent back and never in an environment, a command line or a file; only the storage adapter reads them, so no Agent ever gets them; they show as `[secret <Files space name> <field>]` wherever they could show, and as set or not set on cards; setting them is the users' alone, never by Proposal. The answer is in [2.17 Storage credentials](../spec/2.17-files-space.md#storage-credentials), [6 Secrets](../spec/6-permissions-and-safety.md#secrets) and [6 The user's alone](../spec/6-permissions-and-safety.md#the-users-alone). The questions below are kept as a record.
- **Question:** where are a provider's keys and passwords kept, and who and what may read them?
- **Why it matters:** an S3 key or an SMB password is a secret of the user's; leaking it to an Agent, a log or the web is a safety failure.
- **Inside it:**
  - Stored in the database like a Project's Secret variables, or in an owner-only file under the Office data directory ([Owner-only files](../spec/6-permissions-and-safety.md#owner-only-files)).
  - Whether the hook refuses Agents the credentials as it does the other [Secrets](../spec/6-permissions-and-safety.md#secrets), and whether an Agent ever gets them, or only goes through The Office.
  - Who sets them: the user alone, or an Agent by Proposal under a Secret values row ([The trust anchor](../spec/6-permissions-and-safety.md#the-trust-anchor)).
  - How they are hidden in output and on cards, as `[secret NAME]` is.
- **Spec pages:** [6 Permissions and safety](../spec/6-permissions-and-safety.md), [2.17](../spec/2.17-files-space.md), [Settings](../spec/screens/settings.md).

## Moving storage and backups

- **Settled** on 2026-12-09 in Auto mode, answered for the user by the CTO: changing a Files space's storage or root folder offers Copy the files there (into an empty place) or Use what is there (a switch, then a Rescan, a file it doesn't find showing Gone); during a copy the Files space is read-only, reads and links coming from the old place, and switches only once every file is copied and checked; a copy that fails, is cancelled or is cut by a restart leaves the old place in use and removes the partial copy; The Office never deletes the old place's files; a Project space follows its folder through a move, and choosing another folder moves nothing; the install's backup covers the default folders and the index, a named folder is the user's to back up, and providers back themselves up. The answer is in [2.17 Project space](../spec/2.17-files-space.md#project-space), [Changing a Files space's storage](../spec/2.17-files-space.md#changing-a-files-spaces-storage), [The copy](../spec/2.17-files-space.md#the-copy) and [Backups](../spec/2.17-files-space.md#backups), and its default in [Changing storage](../spec/2.17-files-space.md#changing-storage). The questions below are kept as a record.
- **Question:** what happens when the user changes a space's storage, and how is a space backed up?
- **Why it matters:** files are the user's own data; changing storage or restoring a backup must not lose them or break links.
- **Inside it:**
  - Moving a Files space's files to another storage: The Office copies them over, or the new Files space starts empty and the old one is left as it is.
  - Moving a Project space to another folder or Files space: whether its files move with it.
  - What a running copy does to Agents and links meanwhile, and what happens when it fails halfway.
  - Whether the local disk's files are part of the backup [installing.md](../installing.md#backups) describes, and the database's index with them.
  - Whether The Office backs a provider up at all, or leaves that to the provider.
- **Spec pages:** [2.17](../spec/2.17-files-space.md), [docs/installing.md](../installing.md), [5.1 Shape](../spec/5.1-shape.md).

## Users: who may do what

- **Settled** on 2026-12-09 by the user: every signed-in user reads and writes every Files space, and no file action is the uploader's alone; adding, removing or re-pointing a Files space, setting its credentials, and emptying or deleting from the bin are the users' alone. The answer is in [2.17 Who may do what](../spec/2.17-files-space.md#who-may-do-what) and [6 The user's alone](../spec/6-permissions-and-safety.md#the-users-alone); each new write route's register entry is left to the build. The questions below are kept as a record.
- **Question:** what may each signed-in user do in each space?
- **Why it matters:** The Office has a few users; a space without rules lets one user delete another's files.
- **Inside it:**
  - Whether every user reads and writes every space, as they see every Project, or some actions are the uploader's alone, as [removing an Attachment](../spec/2.1.2-ideas-and-attachments.md#removing-an-attachment) is.
  - Which actions are the users' alone, never an Agent's ([The user's alone](../spec/6-permissions-and-safety.md#the-users-alone)): deleting, changing storage, setting credentials.
  - Each new write route's entry in the [write-route register](../../packages/contracts/src/write-routes.ts) or its Office action (AGENTS.md, "Every user action has its Agent tool").
- **Spec pages:** [2.10 Users](../spec/2.10-users-and-signing-in.md), [6 Permissions and safety](../spec/6-permissions-and-safety.md).

## Agents: Authority and reach

- **Settled** on 2026-12-09 in Auto mode, answered for the user by the CTO: a new tool area, Files space, with Read files (Allowed on every preset) and Write files, whose pair is "in the work's places · elsewhere" (Developer, CTO and Devops Allowed · Ask me, Office Manager Ask me · Ask me, Planner and Reviewer Never, from scratch Ask me; the Caretaker reads and never writes); the work's places are the work's Project spaces and what a user linked to it, which replaces the lift by words, and a chat has none; deleting into the bin isn't under the destructive cap; Agents reach a space only through Office tools (`copy_to_worktree` and `save_to_files_space` between it and the worktree), the hook refusing a local-disk Files space's folder and no Files space mounted in a run environment; a Stage narrows the groups as any; chats write as their Authority allows, always elsewhere; a replace, move or delete gives the change tag it read and is refused once the file changed, writes to one path running one at a time; the Brief names the Files spaces and the work's places with no listing. The answer is in [2.17 Agents in the Files space](../spec/2.17-files-space.md#agents-in-the-files-space) and the headings after it, [2.17 Agents ask before writing elsewhere](../spec/2.17-files-space.md#agents-ask-before-writing-elsewhere), [6 The Files space by Agents](../spec/6-permissions-and-safety.md#the-files-space-by-agents), [6 Authority by role](../spec/6-permissions-and-safety.md#authority-by-role) and [2.5 The Brief](../spec/2.5-context-policy.md#the-brief). The questions below are kept as a record.
- **Question:** which Office tools read and write a space, how are they ruled, and how does an Agent reach the files where it works?
- **Why it matters:** this is how the Files space helps the work; too narrow and Agents can't use it, too wide and an Agent overwrites or leaks files.
- **Inside it:**
  - The [tool area](../spec/6-permissions-and-safety.md#tool-areas): a new area "Files space" or groups in an existing one; reading and writing as separate groups; own work and others' work.
  - Defaults by role in [Authority by role](../spec/6-permissions-and-safety.md#authority-by-role); whether deleting falls under [the destructive cap](../spec/6-permissions-and-safety.md#the-destructive-cap).
  - The tools: list, read (by lines, as `read_attachment` reads), write, upload from the worktree, move, delete, and copy into the worktree.
  - Reach in a Task's worktree and run environment: Office tools only, a read-only mount of the space, or a copy into the worktree; what the [hook](../spec/6-permissions-and-safety.md#no-bypass) allows on the local disk's folder.
  - Whether a Stage can narrow it, as it narrows MCP tools.
  - Two Agents, or an Agent and a user, writing the same file: last write wins, a lock, or a refusal on a changed file.
  - Whether chat Threads, which [only read](../spec/6-permissions-and-safety.md#chats-only-read), may write a space.
  - How the Brief and Role instructions tell an Agent to ask before writing outside its work's Project spaces ([decided](../spec/2.17-files-space.md#agents-ask-before-writing-elsewhere)), and whether Authority enforces it.
  - What the Brief says about the spaces, and how much of a space's listing it loads ([2.5 Context policy](../spec/2.5-context-policy.md)).
  - Decided by [Linking](#linking-attachments-and-mentions), as constraints: a link never grants access, so an Agent reading through a link is ruled by its own Authority over that Files space ([2.17 Linking files and folders](../spec/2.17-files-space.md#linking-files-and-folders)); `attach_file` links a Files space's file or folder but never saves into one, and saving a worktree file into a space and copying a space's file into the worktree are the Files space's own tools ([2.17 Agents and links](../spec/2.17-files-space.md#agents-and-links)).
- **Spec pages:** [6 Permissions and safety](../spec/6-permissions-and-safety.md), [2.2 People](../spec/2.2-people.md), [5.4.1 Engine kinds](../spec/5.4.1-engine-kinds.md), [5.5 Git and isolation](../spec/5.5-git-and-isolation.md), [2.5 Context policy](../spec/2.5-context-policy.md).

## Linking: Attachments and Mentions

- **Settled** on 2026-12-09 in Auto mode, answered for the user by the CTO: a link is a reference by the file's or folder's id, following moves in The Office, and showing In the bin, Deleted, Gone, Files space removed or Unreachable when its file is missing; a delete is never refused, its confirmation counting the links; a file can be attached as a copy instead, a folder never; a folder link lists one level, at most 50 entries, to an Agent; Tasks, Initiatives and Ideas link as Attachments, every Thread and a Description, Idea notes and an outcome by Mention, Plans, Decision contexts and Handover notes by an Agent's id-based Markdown link; `attach_file` links but never saves into a space; an Attachment can be saved to a Files space as a copy; a link never grants access, so an Agent reads through it only as its own Authority allows. The answer is in [2.17 Linking files and folders](../spec/2.17-files-space.md#linking-files-and-folders) and the headings after it, [2.1.2 Files space link](../spec/2.1.2-ideas-and-attachments.md#files-space-link) and [2.4.4 Mentioning a file or folder](../spec/2.4.4-messages.md#mentioning-a-file-or-folder), and its default in [Folder link listing](../spec/2.17-files-space.md#folder-link-listing). The questions below are kept as a record.
- **Question:** what is a link to a space's file or folder, and what does it show when the file changes, moves or goes?
- **Why it matters:** links are how a space reaches the work; a link that silently points at a different file, or at nothing, misleads both the user and the Agents reading it.
- **Inside it:**
  - An Attachment picked from a space: a copy of the file as it was, or a reference to the file in the space.
  - A link to a folder: what it shows, and what an Agent reads through it.
  - Moving or renaming a file: links follow it (an id, not a path), or break.
  - Deleting a file: its links show it as gone, as "Image removed" does, or the delete is refused while links remain.
  - The `@` picker ([Thread › Mentions](../spec/screens/thread.md#mentions)): how files and folders sit beside records, how many, and how a Mention reads in the message and to the Agent.
  - Which places link: Tasks, Initiatives, chats; also Ideas, Decisions, Descriptions, outcomes and Plans.
  - Whether an Agent's `attach_file` can save a worktree file into a space, and the reverse.
  - Whether existing Attachments can move into a space.
- **Spec pages:** [2.1.2 Ideas and Attachments](../spec/2.1.2-ideas-and-attachments.md), [2.4.4 Messages](../spec/2.4.4-messages.md), [Thread](../spec/screens/thread.md#mentions), [Task page › Attachments tab](../spec/screens/task-page.md#attachments-tab), [Initiative page › Attachments](../spec/screens/initiative-page.md#attachments).

## Lifecycle: deleting and removing

- **Settled** on 2026-12-09 by the user: a delete goes to the Files space's bin for 30 days by default, and Replace sends the replaced file there too; a Project space is never made by itself and never overlaps another; it is kept as an ordinary folder when its Project is removed, once that exists; Archived and Dropped work changes nothing; removing a Files space forgets it and leaves its files untouched. The answer is in [2.17 Project space](../spec/2.17-files-space.md#project-space), [The bin](../spec/2.17-files-space.md#the-bin), [Removing a Files space](../spec/2.17-files-space.md#removing-a-files-space) and [Archived and Dropped work](../spec/2.17-files-space.md#archived-and-dropped-work), and its default in [Bin period](../spec/2.17-files-space.md#bin-period). The questions below are kept as a record.
- **Question:** what happens to files when they are deleted, and to a space when its Project goes?
- **Why it matters:** deleting is the one action that loses data; the rules decide whether a mistake can be undone.
- **Inside it:**
  - Whether a delete goes to a bin the user can restore from, for how long, or is final.
  - What happens to a Project's space when the Project is removed: kept, archived, or deleted with a warning.
  - What Archived and Dropped work does to the files it linked.
  - Whether a Project with no Project space set gets one by default, and where.
  - Whether two Projects' spaces may be the same folder, or one inside the other.
  - What removing a Files space does to the Project spaces set in it and to links into it.
- **Spec pages:** [2.17](../spec/2.17-files-space.md), [2.1.1 Projects](../spec/2.1.1-projects.md), [Archived](../spec/screens/archived.md).

## Quotas, versions, search and preview

- **Settled** on 2026-12-09 in Auto mode, answered for the user by the CTO: no size cap is set in The Office, and a write the storage refuses as full fails naming the Files space; a file's versions are its earlier copies in the bin, restored from the file's page, never the storage's own versioning; files and folders are searched by name over the index, in the Files space, the top bar's search and an Agent's `search_files_spaces`, never by their text; a file opens as an Attachment does, a PDF downloading and folders showing no thumbnails; a text file of at most 1 MB is edited in the document window. The answer is in [2.17 A full storage](../spec/2.17-files-space.md#a-full-storage), [Versions](../spec/2.17-files-space.md#versions), [Search](../spec/2.17-files-space.md#search), [Preview](../spec/2.17-files-space.md#preview), [Editing a text file](../spec/2.17-files-space.md#editing-a-text-file) and [Not in the first release](../spec/2.17-files-space.md#not-in-the-first-release), and its default in [Editable text size](../spec/2.17-files-space.md#editable-text-size). The questions below are kept as a record.
- **Question:** which of these does the first release have, and how far does each go?
- **Why it matters:** each is a lot of work and changes the storage port; deciding them late means reworking the port.
- **Inside it:**
  - Quotas: a size cap per space or for The Office, and what a full space does to uploads and to Agents.
  - Versions: whether writing a file keeps the earlier one, how many, and whether the provider's own versioning is used.
  - Search: by name only, or the text of text files and PDFs too; whether it joins [the board's search](../spec/2.1.6-board-and-search.md).
  - Preview: which kinds open in the app (images, Markdown in the document window, PDFs, the HTML preview), and which only download.
  - Editing a text file in the app.
- **Spec pages:** [2.17](../spec/2.17-files-space.md), [2.1.6 Board and search](../spec/2.1.6-board-and-search.md), [4.1 UI rules](../spec/4.1-ui-rules.md).

## History, Activity and notifications

- **Settled** on 2026-12-09 in Auto mode, answered for the user by the CTO: The Office records each change it makes in a Files space, with who, who asked and when, shown per Files space and narrowed to a folder or a file, kept until the Files space is removed; an Agent's changes also show on its Task's or Initiative's History, one entry per Stage run; Activity is unchanged; a Files space Unreachable or full makes an in-app Office Notification, raised once until a call succeeds again; System health has a Files spaces block with each one's state and space left, read only while the tab is visible, which adds an optional Space left to the storage port. The answer is in [2.17 A Files space's History](../spec/2.17-files-space.md#a-files-spaces-history), [Changes on the work's History](../spec/2.17-files-space.md#changes-on-the-works-history), [Notifications](../spec/2.17-files-space.md#notifications) and [System health](../spec/2.17-files-space.md#system-health), and its defaults in [History kept](../spec/2.17-files-space.md#history-kept) and [Storage readings in System health](../spec/2.17-files-space.md#storage-readings-in-system-health). The questions below are kept as a record.
- **Question:** what record does a change in a space leave, and who hears of it?
- **Why it matters:** an Agent writing the user's files must be traceable; noisy notifications for every upload would bury what needs the user.
- **Inside it:**
  - A History per file or folder, or per space: who uploaded, changed, moved or deleted what, and when.
  - Whether changes show in [Activity](../spec/2.14-activity.md) and on the Task whose Agent made them.
  - Whether anything makes a [Notification](../spec/2.7-notifications.md), such as a full space or a provider that stopped answering.
  - [System health](../spec/2.11.3-system-health.md) for the storage: reachable, space left.
- **Spec pages:** [2.14 Activity](../spec/2.14-activity.md), [2.7 Notifications](../spec/2.7-notifications.md), [2.11.3 System health](../spec/2.11.3-system-health.md), [2.1.3 Tasks › History](../spec/2.1.3-tasks.md#history).

## Test instances

- **Settled** on 2026-12-09 in Auto mode, answered for the user by the CTO: a test instance of The Office starts with no Files space and gets nothing real copied in; its users may add any kind there, a local disk staying under its own data directory, or a test provider in the Project's `.devcontainer/` with plain test values, never the Project's Secret variables; no real storage credential ever reaches it. The answer is in [2.17 Test instances](../spec/2.17-files-space.md#test-instances), [2.12 Safety](../spec/2.12-test-instances.md#safety) and [6 Test instances](../spec/6-permissions-and-safety.md#test-instances), and its default in [Files spaces in a test instance](../spec/2.17-files-space.md#files-spaces-in-a-test-instance). The questions below are kept as a record.
- **Question:** what does a test instance of The Office see of the spaces?
- **Why it matters:** a test instance runs code an Agent wrote and is [kept from everything real](../spec/6-permissions-and-safety.md#test-instances); real files and provider keys must not reach it.
- **Inside it:**
  - An empty local space of its own, a read-only copy, or no Files space at all.
  - Whether a test instance may be given a test provider (a MinIO in its run environment) to test the providers.
- **Spec pages:** [2.12 Test instances](../spec/2.12-test-instances.md), [6 Test instances](../spec/6-permissions-and-safety.md#test-instances).

## Installs: direct and Compose

- **Settled** on 2026-12-09 in Auto mode, answered for the user by the CTO: the local disk's default folder is in the data folder on both installs, reached in Compose through the data folder's mount, so neither `install.sh` nor `docker-compose.yml` changes; a named folder needs write access for `the-office` on the direct install, and on the Compose install a bind mount at the same path in a `docker-compose.override.yml`, writable by uid 10001; SMB needs nothing, its `cifs-utils` fallback being the administrator's; uninstalling keeps the default folders unless `--purge`, and never touches a named folder, a mount or a provider; the install docs say it once the Files space is built. The answer is in [2.17 On the direct and Compose installs](../spec/2.17-files-space.md#on-the-direct-and-compose-installs) and [5.1.1 Releases and installs](../spec/5.1.1-releases-and-installs.md). The questions below are kept as a record.
- **Question:** how do the direct and the Compose installs hold a space's files and reach the providers?
- **Why it matters:** the local disk under Compose lives in a volume, and SMB may need system packages the installer doesn't add today.
- **Inside it:**
  - The local disk's folder under each install, and the volume Compose mounts for it.
  - What SMB needs on the machine (a library in the service, or `cifs-utils` and a mount, which needs root).
  - Whether `install.sh` or `docker-compose.yml` change, and the [install docs](../installing.md) with them.
  - Uninstalling: whether the files are kept, as the data directory is.
- **Spec pages:** [5.1.1 Releases and installs](../spec/5.1.1-releases-and-installs.md), [docs/installing.md](../installing.md), the README.

## The UI

- **Settled** on 2026-12-09 by the user, approving the Files space screens prototype at its design Task's Review Design: **Files spaces** is a surface of its own in the rail, after Projects (in the More sheet on a phone), with a Places column of the Files spaces and the Project spaces; it shows one folder at a time as a list (no grid, as there are no thumbnails), with boxes for picking several, a selection bar, uploads and drags onto folders, a progress panel kept over every page while uploads, moves and copies run, a file's page with its Preview, Linked from, Versions and History, and a Bin and a History tab; attaching, saving, moving, copying and setting a Project space use one Files space picker window, never the Repository file browser; the `@` picker adds a Files group; Settings › Files spaces is a list beside the open Files space, as Engines is; the Project page's Project space section sets the folder and opens it in Files spaces. The answer is in the screen pages [Files spaces](../spec/screens/files-spaces.md) and [Files space picker](../spec/screens/files-space-picker.md), and in [Shell › Rail](../spec/screens/shell.md#rail), [Settings › Files spaces](../spec/screens/settings.md#files-spaces), [Project page › Project space](../spec/screens/project-page.md#project-space), [Thread › Mentions](../spec/screens/thread.md#mentions), [Task page › Files space links](../spec/screens/task-page.md#files-space-links) and [Initiative page › Attachments](../spec/screens/initiative-page.md#attachments). The questions below are kept as a record.
- **Question:** where does the Files space sit in the app, and which screens does it have?
- **Why it matters:** it is a new surface; its place decides how often the user meets it, and each screen needs its page in `docs/spec/screens/`.
- **Inside it:**
  - A rail item of its own ([Shell › Rail](../spec/screens/shell.md#rail)), a section of Projects, or both; a Project space on the Project page.
  - The browser: a folder at a time, a tree, list or grid; selection and actions on several files.
  - The picker for attaching from a space, and how it differs from the [Repository file browser](../../GLOSSARY.md).
  - The storage settings' place on [Settings](../spec/screens/settings.md) and the [Project page](../spec/screens/project-page.md).
  - The phone layout.
- **Spec pages:** new screen pages, [Shell](../spec/screens/shell.md), [Settings](../spec/screens/settings.md), [Project page](../spec/screens/project-page.md), [4.1 UI rules](../spec/4.1-ui-rules.md).

## Architecture

- **Settled** on 2026-12-09 in Auto mode, answered for the user by the CTO: a new module, Files, owns the Files spaces, the storage port and its adapters, credentials, the index, the bin, uploads, the copy, History, Project spaces and the Files space's Office tools. Work keeps Files space links in a table of its own and resolves them live through a port. Work and Conversations keep their Mentions' references and fill Files' `FilesSpaceLinkedFrom` registry. Files reads the work's places from Work through a port. People owns the Read files and Write files rows. Every change is a domain event that Work, Notifications and the web follow. The first release's migrations are new tables only. The answer is in [5.3 Files is its own module](../spec/5.3-modules.md#files-is-its-own-module) through [The Files space's first migrations](../spec/5.3-modules.md#the-files-spaces-first-migrations), [5.2 Backend](../spec/5.2-stack.md#backend) and [2.17 Architecture](../spec/2.17-files-space.md#architecture). The questions below are kept as a record.
- **Question:** which module owns the Files space, and what does it talk to?
- **Why it matters:** the spec's [modules](../spec/5.3-modules.md) are bounded contexts; the Files space touches Attachments, Conversations, Projects and Authority, and a wrong owner couples them.
- **Inside it:**
  - A new module "Files" with the storage port and its adapters, or a part of an existing module.
  - How Attachments and Mentions reach it: its public interface, or domain events.
  - The contracts it adds to `packages/contracts`.
  - Migrations that keep the previous release working (AGENTS.md, "Migrations keep the previous release working").
- **Spec pages:** [5.3 Modules](../spec/5.3-modules.md), [5.2 Stack](../spec/5.2-stack.md).
