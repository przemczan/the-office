# Settings

Covers: the Settings page and its sections (Pipelines list, Stage templates and their linked Stages, Duties, Skills, MCP servers, Engines, Files spaces, Tool shelf, Users, Signing in, Office identity, Office limits, Office instructions, Prompt templates, Drop reasons, Telemetry, Updates), First-run setup.

## Where it is

- Routes: `/settings/<section>`; `/settings` opens Pipelines; on a phone it shows the menu alone. `/settings/appearance` goes to `/account/appearance`, and for one release `/settings/notifications` goes to `/account/notifications` ([account.md](account.md#notifications)): notification settings are each user's own.
- `/settings/servers` and the addresses under it go to the same under `/servers` ([servers.md](servers.md#where-it-is)).
- Open it from the Settings item in the rail ([shell.md](shell.md)).
- The page title is "Settings"; its crumb is the open section's name.
- The Project filter in the top bar doesn't narrow Settings: it holds Office-wide settings.

## Layout

- A left-hand menu named "Settings", a [side column](../4.1-ui-rules.md#list-and-details) with items 200px wide, beside the open section, 1100px at most wide.
- At a page width of 924px and under, the menu is a row above the open section, scrolling sideways.
- On a phone the menu is a list of rows 48px high, each with a chevron at its end, shown alone while no section is open; a section opens alone, with **Back to Settings** in the top bar and the section's name as its title.
- Menu items, in order, each with an icon: **Pipelines**, **Duties**, **Skills**, **MCP servers**, **Engines**, **Files spaces**, **Tool shelf** (the Tool shelf's icon), **Users**, **Signing in**, **Office identity**, **Office limits**, **Office instructions**, **Prompt templates**, **Drop reasons** (tag icon), **Telemetry**, **Updates**.
- Each section is a page of its own at its route: `/settings/pipelines`, `/settings/duties`, `/settings/skills`, `/settings/mcp-servers`, `/settings/engines`, `/settings/files-spaces`, `/settings/tool-shelf`, `/settings/users`, `/settings/signing-in`, `/settings/office-identity`, `/settings/office-limits`, `/settings/office-instructions`, `/settings/prompt-templates`, `/settings/drop-reasons`, `/settings/telemetry`, `/settings/updates`.
- Most sections are cards. A card with a draft has **Save** and **Discard** (disabled while nothing changed; titles "No changes to save", "No changes to discard"); a refusal shows as an alert under the card with the service's reasons.
- A section that can't read its data shows a problem alert named "The <thing> can't be read".

## Pipelines

- Route: `/settings/pipelines` (the first section), `/settings/pipelines/<pipelineId>`, `/settings/pipelines/stage-templates`, `/settings/pipelines/stage-templates/$stageTemplateId`; `?proposal=<id>` names an open Proposal of that Pipeline's routes.
- Two tabs, each with its count: **Pipelines** and **Stage templates**, each a list beside its open item. A Stage template's address opens its tab; `/settings/pipelines/stage-templates` opens the first template.
- Pipelines tab: a list named "Office-wide Pipelines" beside the open item. Each row links to its Pipeline; its second line is its Stages line.
- The list's head has **New Pipeline**; its foot has **Duplicate** (for the open Pipeline; a refusal shows as "The Pipeline wasn't duplicated"). Empty: "No Pipeline yet. Make one from scratch with New Pipeline."
- The open Pipeline: its head with the badge **Office-wide**, its name, description and Stages in the shared Stage editor ([pipeline-flow-editor.md](pipeline-flow-editor.md) holds the flow editor), **Save**, **Discard** and **Remove** (with the service's reasons).
- Saving it never changes a Project Pipeline, even one copied from it ([2.3.5](../2.3.5-library.md#library)).
- A problem of the check holds Save; a flag (a Role nobody fills) doesn't. A row's "Needs fixing" mark comes from one check of the whole library (`GET /api/pipelines/library/needs-fixing`), never one check per row.
- A change the user makes (Save, Duplicate, Remove) waits only for the list to read again before the address follows; the checks read again after it, on the change's event.
- With `?proposal=<id>` and "Show it on the flow" on a Proposal's card, the Proposal shows read-only on the flow under the banner in place of the form.
- With `?proposal=<id>` of an open Proposal of an added or changed Pipeline or Stage template ("Edit before applying" on its card), the editor opens filled in with the Proposal's input, the state line reads "Proposed; applies as you edit it here", and **Apply the Proposal** takes the place of Save; the Proposal is applied with the edited Pipeline or Stage and the address follows it.
- **Stage templates** tab: a list "Stage templates" with **New template** (a menu of the Stage kinds: **Agent Stage**, **Script Stage**, **Gate**, **Publish Stage**). Each row links to its template with its kind's icon, who works it or its command, and a warning mark from its own check. Empty: "No Stage template yet. Make one with New template, or use Save as template on a Stage in a Pipeline."
- An open template shows in the detail column: its one Stage in the Stage form (no Routes out; its Project command picked from every Project's keys), **Ask Devops** in its head with a draft naming the template, **Save**, **Discard** and **Remove**.
- Under the form, a **Linked Stages · N** card: a row per linked Stage with its Pipeline ("<Pipeline> · office-wide", or "<Project>'s <Pipeline>"), the Stage's name and "Same as the template" or "Differs in <fields>", each linking to the Stage in its Pipeline's editor. Empty: "No Stage is linked to it."
- Only Pipelines' Stages are linked; a Task's own Stages are copies and never listed ([2.3.1](../2.3.1-stages.md#a-stage-linked-to-its-stage-template)).
- **Save** of an edit, while it has linked Stages, opens the dialog "Apply the edit to linked Stages":
  - "This edit changes <fields>.";
  - a table: a checkbox, **Pipeline** ("<Pipeline> · office-wide" or "<Project>'s <Pipeline>"), **Stage**, **How it differs** ("Same as the template" or "Differs in <fields>"), and "Its own <field> is replaced" where the Stage differs in a field the edit changes;
  - the Stages that don't differ in the fields the edit changes are ticked to begin with;
  - buttons **Save and apply to N Stages**, **Save the template only**, **Cancel**.
- Its result: the toast "<template> saved and applied to N Stages."; a Pipeline that refused the edit is named with why in an alert, the others applied ([2.3.5](../2.3.5-library.md#editing-a-template-with-linked-stages)).
- **Save the template only**: the toast "<template> saved. Its linked Stages keep their fields."
- With no linked Stage, or an edit of only the name, Save saves the template at once: the toast "<template> saved."
- **Remove** confirms, saying its N linked Stages keep their fields and are unlinked; it is never refused.
- Ask Devops' Proposal of the template's Stage, applied, opens the same dialog to choose the linked Stages that get it, the template saved already: buttons **Apply to N Stages**, **Leave them as they are**, **Cancel**; the toast "<template>'s edit applied to N Stages."
- Under 1224px, the list or the open item shows, with "‹ All Pipelines" or "‹ All Stage templates" to go back.
- Facts: [2.3](../2.3-pipelines.md), [2.3.5](../2.3.5-library.md).

## Duties

- Card "Duties" with the text "Each duty is done by the person holding it. Duties follow the Role, so renaming a Role changes nothing; letting someone go leaves their duties to what happens while nobody holds them. A change reaches only what starts after it."
- A row per duty (on a phone the select fills the row): its label in bold, its description, and a select named by the label with **Nobody** and each hired Role's person ("Ada · Developer"; the Caretaker and anyone let go aren't offered).
- A pick saves at once; the toast is "<duty>: <name> holds it now." or "<duty>: nobody holds it now."; there is no Save.
- Notes under a row: the fallback while nobody holds it ("The Caretaker is the one to talk to.", "You do it yourself.", "Pipelines whose Stages name it are flagged, and Start is refused."), a holder let go named ("<name> held it and was let go; it goes back to them if they are hired back."), and a holder whose Consultant is off ("<name>'s Consultant is off, so they are passed over and you are asked.").
- After a pick, the row lists the job's settings that differ on the new holder's card, "This job needs: <group> <value>, …", with **Give <name> these settings** (secondary) beside them; the previous holder's note reads "<name> keeps the authority on their card" ([2.2 Duty](../2.2-people.md#duty)).
- A refusal shows under its row as "<duty> wasn't changed".
- The duties: **Default person to talk to**, **Shapes Initiatives**, **Plans**, **Implements**, **Reviews**, **Answers for the user in Auto mode**, **Asked first when a Stage runs out of tries**, **Onboards and repairs Projects**, **Looks after Servers and Installed apps**, **Builds tools**, **Default Consultant for MCP tool hard switches**.
- Facts: [2.2](../2.2-people.md#duties-on-screen).

## Skills

- Card "Skills" (the library) with the button **Add a skill** in its head; a table with columns **Skill**, **Source** (with an installed skill's pinned version), **Who has it**, **Uses** (the skill's uses in the last 7 days; the tooltip and accessible name read the number in full), **State** (a badge), and actions.
- An update found at an installed skill's Source shows as "→ version" on its row and in the banner; **Review the update** asks Devops for the update Proposal, or shows their open one with its notes and diff, to apply.
- **Add a skill** opens a window: **Install from a source** (asks Devops in their chat with the source drafted, or says installing needs someone with the Devops Role), **Upload** and **Write**.
- Row actions open windows: Review (a skill waiting for review), Edit, Upload a version, Who has it, Update.
- Empty: "The library is empty. Add a skill: install it from a source, upload it or write it here." A failed read shows "The library can't be read".
- Facts: [2.6](../2.6-skills.md), [5.6](../5.6-skills-per-session.md).

## MCP servers

- Card "MCP servers" (the library) with **Add an MCP server**; a table: **MCP server**, how it runs, **Server values** (and which required ones aren't set Office-wide), **Who has it**, **State** (**On** or **Off**), actions.
- **Add an MCP server**: the form, or pasting a JSON config, which is read into the form to check before adding (nothing kept until then).
- **Edit**: saving turns a server off when what runs changed, and opens its review.
- **Review**: a test connection showing how it runs, its values and the tools it lists (names too long are flagged), or why it couldn't connect; **Turn it on** (against the reviewed state), **Turn it off** and **Remove**.
- A secret's Office-wide value is never sent back: its field is empty and keeps the saved value unless the user types a new one or removes it.
- Empty: "The library is empty. Add an MCP server by the form or by pasting its JSON config." A failed read shows "The library can't be read".
- Facts: [2.2](../2.2-people.md), [6](../6-permissions-and-safety.md).

## Engines

- Route: `/settings/engines`. Everything is edited as one draft with **Save** and **Discard**; Save sends only what the user changed, each engine and each setting on its own ([5.4.5](../5.4.5-engines-and-cascade.md#engines-are-a-list)), so another person's save meanwhile stays. Toast: "Engines saved. Sessions started from now on use them."
- A refusal stops the Save there and shows "The engines weren't saved" with every reason; what was sent before it stays saved, and the rest stays in the draft for another try.
- The settings read again meanwhile (another person's save, an event) show everywhere the user hasn't changed; the user's own changes stay in the draft.
- **Defaults** card: **Office default**, two selects side by side, **Engine type** (the types with a saved engine still listed, in the list's order of types, the picked type's icon beside it) and **Account** (that type's saved engines only, the first in the list's order picked when the type changes), with the hint under both "Where every session runs unless a Project, an Initiative or a Task sets another. How each person works there comes from their Role card." While no engine is saved: "No engine is listed, so no session starts. The first engine saved becomes the Office default."; and the **Search endpoint** (**Base URL**, hint "SearXNG, with json among its search formats. WebSearch on the OpenAI-compatible API goes through it, and is refused while none is set.").
- **Stand-in Engines** card: the Office-wide ordered list by engine name, each row with the engine type's icon, **Move up**, **Move down** and **Remove**; **Add a stand-in** over the saved engines not listed, of every type; the note "On another engine type, a Thread or a new session starts fresh with each person's model and effort for it; a running Stage waits for the reset instead. A Project can use a list of its own."; the field "Ask before switching a Stage whose context is over" (tokens; hint "Above this size a switch of a running Stage waits for your answer; 0 always asks."). Empty: "No Stand-in Engine yet, so work waits for its own engine's usage window to free up."
- The list of engines (a `PickList`) beside the selected one, grouped by engine type under a small heading per type: Claude Code engines first, then Codex, then Copilot CLI, then Gemini CLI, then API endpoints. Each row: the type's icon, the name, a line ("Signed in" or "Signed out" · the default model · "effort <effort>", the effort left out while Not set; an API endpoint's number of models), the Office default marked, and a warning mark for a price that holds Save or an endpoint without a model.
- **Add an engine** in the list's head: a menu with one entry per engine type. Empty: "No engine is listed, so no session starts. Add one with "Add an engine"."
- The detail: the engine's name with **Remove** and tabs. **Settings**: a Claude Code engine's name, **Default model**, **Default effort** and the -p fallback switch; a Codex engine's name, default model and default effort; an API endpoint's name, base URL, key and default model; a Copilot CLI engine's name and default model (Auto); a Gemini CLI engine's name and default model (Auto, Pro, Flash or Flash-Lite). Only Claude Code and Codex engines show a Default effort, as only their types take efforts ([5.4.5](../5.4.5-engines-and-cascade.md#models-and-efforts-of-an-engine-type)). **Default effort** offers "Not set" and the type's efforts in its order; its hint is "How hard the model thinks for anyone who leaves their effort to the engine.", followed by "Left to <type>." while Not set. **Default model** offers the models the engine lists ([5.4.5](../5.4.5-engines-and-cascade.md#models-an-engine-lists)); a saved default it no longer lists stays, "<model> · No longer offered", with the hint "The engine no longer offers it. It stays until another is picked." The key never comes back; it is kept unless the user types one or chooses "Remove the key".
- **Account** (once saved): Claude Code: the line (email and plan, "A pasted token signs it in", "An API key signs it in" or "Signed out"), **Sign in** (a link to the sign-in page and a Code box with **Finish**), **Paste a token instead** (**Save the token**), **Use an API key** (**Save the API key**), **Sign out**. Codex: **Sign in with ChatGPT** (shows the device page and its one-time code), **Use an API key instead** (**Save the key**), **Sign out**. Copilot CLI: **Sign in** (GitHub's device page and one-time code), **Paste a token instead** (a fine-grained personal access token), **Sign out**. Gemini CLI: the line ("A Gemini API key signs it in" or "Signed out"), **Use an API key** (**Save the key**; **Use another API key** once one is set), **Sign out**; no Sign in. What is typed there stays out of the draft.
- **Refresh models** (on the **Settings** tab of a saved Claude Code, Codex or Copilot CLI engine): "Models listed at 14:02" ("Models listed 25 Oct, 14:02" on another day), or "Models: the built-in list, until the engine answers." while its type's fixed list stands in, with **Refresh models** (secondary, small), which asks the engine at once and reads the models again; a failure shows "The models weren't listed" with the engine's words. The models also read again on `engine.models-listed`.
- **Window start** (on the **Settings** tab, only on an engine with usage windows: a Claude Code engine signed in with an account, a Codex engine signed in with ChatGPT; [5.4.6](../5.4.6-stand-in-engines-and-usage-windows.md#starting-the-5-hour-window)): **Start at set times**, a list of `HH:MM` times each with **Remove**, **Add a time**, and the service's time zone beside them ("Times in Europe/Warsaw", from `timeZone`); the switch **Start again after each reset**; "Next start 17:00" ("Tue 17 Nov 17:00" on another day), or no line while no start is set; the last outcome, "Last: started 17:00", "Last: skipped 17:00 · 5-hour window already running" or "Last: failed 17:00 · <error>", or no line before the first.
- A skip's words by reason: `readings-unknown` "usage windows unknown", `engine-used-up` "engine used up", `no-5-hour-window` "no 5-hour window", `window-running` "5-hour window already running", `weekly-used-up` "weekly window used up", `weekly-nearly-used-up` "weekly window nearly used up". A Codex engine on the ChatGPT Free plan shows "usage windows unknown", as its one 30-day window isn't read ([5.4.6](../5.4.6-stand-in-engines-and-usage-windows.md#when-it-is-skipped)).
- Window start is part of the draft, saved with its engine by the page's **Save**; a time repeated, a 25th time or one not `HH:MM` holds Save with its reason. Its next start and last outcome refresh on `engine.window-start-changed`.
- **Models and prices**: four prices per model (all four or none); Claude models' and Codex models' prices are shared by every engine of that type and say so; a Copilot CLI engine's, a Gemini CLI engine's and an API endpoint's are its own. An API endpoint's models have a context window and a **Sees images** checkbox each, **Add a model** and **Remove**.
- A saved engine's **Remove** opens a window: the replacement among the other engines (one of the same type suggested, else the Office default), what moves (the Office default, each Project default and Stand-in Engine list, from to; each person whose Role card names it, "The engine of <person>" (they move to "Place's engine" when it was the only engine); each Task and Initiative whose engine override names it, by name, a Done or Dropped one with its state; a note when the replacement is of another type, or when people's settings for the type go unused as its last engine leaves), problems holding Remove or the warning that the only engine moves everything to none; it saves at once and discards unsaved changes. Toast: "Engine removed. What named it moved to the replacement." An unsaved engine leaves the draft by its Remove.
- While a price on a tab out of sight holds Save, the Save bar names its engine with **Show it**.
- Facts: [5.4](../5.4-the-engine.md), [5.4.1](../5.4.1-engine-kinds.md), [5.4.5](../5.4.5-engines-and-cascade.md), [5.4.6](../5.4.6-stand-in-engines-and-usage-windows.md).

## Files spaces

- This section sets each Files space's storage, as [2.17 Storage](../2.17-files-space.md#storage) decides it; the files themselves are browsed in [Files spaces](files-spaces.md).
- Routes: `/settings/files-spaces`, the first Files space open; `/settings/files-spaces/$filesSpaceId`; `/settings/files-spaces/new`, the new form.
- A `PickList` "Files spaces" with its count and **Add a Files space** in its head, beside the open Files space ([4.1 List and details](../4.1-ui-rules.md#list-and-details)).
- Each row: its kind's icon, its name, and "<Local disk, S3-compatible or SMB> · <root folder>" under it; an Unreachable one adds a danger mark, one being copied an info mark.
- Under 1224px, the list or the open Files space shows, with "‹ All Files spaces" to go back; on a phone the list shows alone as rows 48px high.
- The open Files space's head: its name, its kind as a badge, **Open in Files spaces** (a go-to icon), **Rescan**, and **Remove** last.
- Under the head, a state line: "Reachable · answered 14:02", or **Unreachable** with the storage's error and **Try again** while it is ([Connection check](../2.17-files-space.md#connection-check)).
- A card **Storage** with the fields below, **Save** and **Discard**; then a card **Project spaces here**, a row per Project whose Project space is in it, with the Project's mark, name and folder path, each a link to its Project space section; empty: "No Project space is set here."
- **Add a Files space** opens the new form in the item's place: **Name**, then **Storage**, a segmented control of **Local disk**, **S3-compatible** and **SMB**, then the storage's fields:
  - Local disk: **Folder**, either "A new folder in the Office data directory" (`files/<id>/`, the default) or "A folder on this computer" with an absolute path; a hint under it reads that on the Compose install the folder must be mounted into the container ([2.17 Local disk](../2.17-files-space.md#local-disk));
  - S3-compatible: **Endpoint** (empty for AWS S3), **Region**, **Bucket**, **Path-style addressing**, **Access key id**, **Secret access key**, and **Root folder** (a key prefix, empty for the whole bucket) ([2.17 S3-compatible providers](../2.17-files-space.md#s3-compatible-providers));
  - SMB: **Server**, **Share**, **Domain**, **User name**, **Password**, and **Root folder** (a path in the share, empty for the whole share) ([2.17 SMB](../2.17-files-space.md#smb)).
- A credential field (Secret access key, Password) is a password field that is never filled back: once saved it reads "Set" with **Change**, and a save that leaves it empty keeps it ([2.17 Storage credentials](../2.17-files-space.md#storage-credentials)).
- **Save** runs the connection check first, showing "Checking the storage…"; a failure leaves the card open with an alert "The storage didn't pass the check" and the storage's error, credentials hidden, in plain words for a root folder, share or bucket that isn't there ([2.17 Connection check](../2.17-files-space.md#connection-check)).
- A root folder that overlaps another Files space's on the same storage, or a local folder that is refused, is refused under the card, naming why ([2.17 Storage](../2.17-files-space.md#storage), [Local disk](../2.17-files-space.md#local-disk)).
- An open Files space's **Storage** card holds the same fields; **Remove** opens a small window "Remove <Files space>?": "The Office forgets it. Its files, its bin among them, stay in the storage. <n> Project spaces set in it are unset, and links into it show Files space removed.", then, while tools keep files there, "5 tools keep their files there. The files stay in the storage, and each tool's new folder starts empty.", **Remove** (red) and **Close** ([2.17 Removing a Files space](../2.17-files-space.md#removing-a-files-space)).
- Saving a changed storage or root folder first opens the window "Change <Files space>'s storage" asking what happens to the files, a form of **Copy the files there** (picked at first; "The new place must be empty. <Files space> is read-only until every file is copied and checked.") and **Use what is there** ("It switches at once and rescans. A file not found there shows Gone in its links."), with **Change the storage** and **Close** ([2.17 Changing a Files space's storage](../2.17-files-space.md#changing-a-files-spaces-storage)). **Change the storage** runs the connection check before anything changes, showing "Checking the storage…"; a failure closes the window and shows the alert on the card.
  - While the copy runs, the row's mark and a card above Storage show "Being copied to its new storage", a meter, files and bytes copied of the whole, and **Cancel**; the card's fields and **Remove** are disabled ([2.17 The copy](../2.17-files-space.md#the-copy)).
  - Once it ends, the card says "Copied. The old storage still holds the files; removing them is up to you."; a failed or cancelled copy says "The copy didn't finish, so <Files space> stays on its old storage" with the error.
- With no Files space yet, the list reads "No Files space yet. Add one to keep files for your Projects in a folder, a bucket or a share." and the new form is open.
- Adding and removing a Files space, and changing its storage, root folder or credentials, are the users' alone, never an Office action; renaming it and Rescan follow the Agents' Authority ([6](../6-permissions-and-safety.md#the-users-alone), [2.17 Who may do what](../2.17-files-space.md#who-may-do-what)).

## Tool shelf

- One choice, where tools keep their files ([2.19.1 Files](../2.19.1-tool-access.md#files)), by the users alone.
- **The tools' folder** card: "Each tool you allow Files gets a folder of its own in it, and reaches nothing else." The folder as "<Files space> › <path>", a link to it, its state as a Files space's ("Reachable · answered 14:02", or **Unreachable** with **Try again**), and **Choose another**.
  - None yet: "No folder is chosen, so no tool keeps files." with **Choose a folder**, which opens the [Files space picker](files-space-picker.md), a new folder among its choices.
  - One that is, is in or holds a Project space is refused under the picker, naming the Project. So are the tools' folder of now, a Files space's root and a tool's own folder, or one in it.
  - Its folder no longer there: a danger alert "The tools' folder is gone", "It was deleted outside The Office. Bring it back there, or choose another folder."
- **Tools' folders** card, a row a tool with a folder: the tool's mark and name, Read only or Read and write, its folder's name, how much it holds, and anything wrong with it. The sum is in the head. Empty: "No tool keeps files yet."
- **Choose another**, while a tool has a folder, asks first: "Move 5 tools' folders?", "212 MB moves from NAS › tools to Cloud › tools, one tool after another. While its folder is moved a tool can read its files but not write.", **Move them** (**Move it** for one) and **Close**. When either storage doesn't answer: "Nothing was changed", with its error.
- **While it moves:** a card over the others, "Moving the tools' folders: 2 of 5", a meter, the tool of now, and **Cancel** ("The rest stay where they are and go on working."). Each row says **Moved**, **Moving** or **Waiting**.
- **Ended with some left:** an amber alert "3 of 5 tools' folders moved", "2 stay where they were, and go on working there.", each with why, and **Move the rest**. A folder that is gone isn't among them: "The folder of Price watch is gone, so it was left out."
- What a failed copy left at the new place that couldn't be removed is listed with **Try again**.
- On a phone each row's size and state go under its name, and the buttons are full width.

## Users

- Card "Users": "Everyone who signs in to The Office. Each has their own account; everything else is shared." A table of the users; your own row is marked "You" and its **Remove** is off ("You can't remove yourself.").
- A user who hasn't set their own password is marked "Waiting for first sign-in", or "One-time password expired" past its 7 days.
- **Add a user** (name and email; "Give a name and an email.") opens a window; the answer shows in the same window titled "<name> was added" with the one-time password (**Copy**, alert "Shown only once": it can't be read again). A refusal shows "The user can't be added".
- **New one-time password** on a waiting user's row confirms ("Make a new one-time password for <name>?"; the old one stops working), then shows the new one the same way. A refusal: "The one-time password can't be made".
- **Remove** confirms "Remove <name>?" (it signs out all their devices and their name stays on what they did; "Their email can be given to a new user afterwards."). A refusal: "<name> can't be removed".
- Facts: [2.10](../2.10-users-and-signing-in.md).

## Signing in

- Two cards for the sign-in providers a user can link from Account › Linked identities ([account.md](account.md)).
- **Google**: "Continue with Google signs users in through a Google OAuth client you register, one for every user." Fields **Client ID** and **Client secret** (write-only; "Saved" placeholder once set; an empty secret on Save keeps it), **Save**, **Remove** (confirms "Remove the Google OAuth client?": linked Google accounts stay linked). Toast: "The Google OAuth client was saved: Continue with Google is offered at localhost and the public address." Unset: "Not set up: Continue with Google isn't offered."
- Under it **Redirect URIs** (localhost's, none when the page is open at an IP address, and the public address's; each with **Copy**) and "Setting up the client in Google Cloud Console": the steps to create the client, add each URI under Authorized redirect URIs, copy the ID and secret here, and on the OAuth consent screen choose External with the scopes openid and email.
- **OpenID Connect**: "Continue with your own identity provider (Zitadel, Authentik, Keycloak and others) signs users in through an OpenID Connect client you register there, one for every user." Fields **Name** (shown on the sign-in page as Continue with this name), **Issuer URL** (its discovery document is read as it saves), **Client ID**, **Client secret** (kept as Google's is); **Save**, **Remove** (confirms; linked identities stay linked).
- Saving at another issuer shows the warning "A different issuer unlinks every linked identity". The service's refusals (unreachable, not a discovery document, another issuer) show as written.
- Its **Redirect URIs** (this address's and the public address's, each with **Copy**) come with the note that Zitadel needs the secret's authentication method Basic and Development mode for plain-HTTP URIs.
- Facts: [2.10](../2.10-users-and-signing-in.md).

## Office identity

- Intro: every git command The Office runs uses only these, never your own credentials: Sign in with GitHub for GitHub over https, the Office ssh key for ssh remotes on any host.
- **Sign in with GitHub** card: **Register the GitHub App** (fetches the manifest form and has the browser post it to GitHub, which comes back to `/settings/office-identity`); signed out with the reason The Office gave and **Sign in** (to GitHub's authorize page); signed in as the login with **Sign out**.
- While the App lacks a permission The Office needs, a prompt lists each missing one, with links to add them to the App and to accept them per installation, and **Check again**. The App's install page is a link.
- Once the App is registered, **Continue with GitHub's setup**: the callback URLs to add to the App on GitHub (this address's and the public address's, each with **Copy**; at most 10), a note that a private App must be made public for others, and the warning not to revoke the App's authorization from the git identity's account.
- A registration or sign-in failure shows in the address until dismissed.
- **Office ssh key** card: the public half, masked until **Show**, **Copy the public key** (the whole key either way) and **Regenerate…** (a window enabled once its consequences are acknowledged; toast "The Office ssh key is new. Add its public half to each host The Office reaches over ssh.").
- **Unconfirmed hosts**: each scanned for its keys with **Confirm fingerprint** ("No Unconfirmed host." when none; "Nothing answered on its ssh port, so it shows no key."; toast "<host> is trusted now.").
- **Trusted hosts**: each with its fingerprints; GitHub's marked **From GitHub** ("No Trusted host yet.").
- Facts: [5.5](../5.5-git-and-isolation.md), [5.1](../5.1-shape.md#defaults).

## Office limits

- Route: `/settings/office-limits?tab=at-once|usage|context-policy|services|keeping`; the open tab is in the address, **At once** when none.
- Five tabs: **At once**, **Usage**, **Context policy**, **Services**, **Keeping**; on a phone the tabs scroll sideways.
- At once, Context policy and Services each have a panel beside their cards (**In use**, "An Agent Stage session", **This computer**); under 1180px it sits above them. Usage and Keeping have none.
- A card that saves each change as it is made says "Saves as you change it" in its head; an engine's card on Usage saves with its own **Save** instead.
- Every number is a stepper or a field as it was; each route keeps what it sends.

### At once

- One **At once** card ("Saves as you change it") with five limits, each with "<n> of <limit>" and a small meter, amber near the limit:
  - **Running Tasks at once** (a stepper from 1; "Talking is never limited: chats, consultations and Decisions don't take a desk."; "Lowering it lets running Tasks finish; nothing new starts until one ends."; use: "desks in use");
  - **Run environments at once** ("A Stage past them waits for one to stop. Raising it lets a waiting Stage start at once."; use: running); each change sends the whole set of the Run environments' limits, as the Services tab's card does;
  - **Test instances at once** (a stepper, 1 to 6; "Building, Installing and Running count, apart from run environments. Lowering it stops none: the next launch is refused until fewer are running."; use: running); each change sends the whole set (`PUT /settings/test-instances`), shared with the Services tab's card;
  - **Actions at once** (a stepper, 1 to 6, 2 at first; "Project command runs of Actions. A Test target run counts as a test instance instead, a Workflow run toward neither. Lowering it stops none: the next start is refused until fewer are running."; use: running); it saves at each step (`PUT /settings/actions`); rules: [2.15](../2.15-actions.md#actions-at-once);
  - **Android emulators at once** (a stepper, 1 to 4, 1 at first; "Each takes about 5.5 GB of this computer's <n> GB of memory. A Task past them waits its turn. Lowering it shuts none down."; use: running, and "<n> waiting" while any does); each change sends both of the emulators' settings (`PUT /settings/android-emulators`), shared with the Services tab's card; rules: [2.13.1](../2.13.1-android-emulator.md#android-emulators-at-once).
- The warning "This computer hasn't the memory for <n> emulators" shows in the card when they would need more than all of it, saying "They need <n> GB, and it has <n> GB: the last ones would always wait."; for one, "It needs <n> GB, and this computer has <n> GB: it would always wait."
- The warning "Fewer run environments than running Tasks" shows in the card when Run environments at once is below Running Tasks at once.
- A refusal shows under the card's limits.
- **In use** panel: Desks in use ("Each running Task holds a desk."), Run environments ("A running Task's run environment takes one while its Project's Run environment is On."), Test instances ("Building, Installing or Running.") and Action runs ("Project command runs of Actions."), each "<n> of <limit>" on a bar, amber near the limit; "Test instances and Action runs are counted apart from run environments."
  - Read from Now's desks and `GET /run-environments/in-use`, `GET /test-instances/in-use` and `GET /action-runs/in-use`, each `{ inUse }`, counted as each limit counts.
  - Android emulators ("Starting, Connected or waiting for the run environment."), last, from `GET /android-emulators/in-use`, which also answers how many wait.

### Usage

- **Usage estimates in**: chips for the measures, each saving as it changes (`PUT /settings/usage/measures/:measure`); toasts "Usage estimates now in <measures>." and "Usage estimates are off."
- An alert lists each queued Task held by a usage reason, with a link and its short reasons: "<n> Task(s) wait(s) in the queue for a cap" ([2.1.5](../2.1.5-planning-and-start.md#usage-estimates)).
- One card per engine, in the engines list's order: its name and a badge:
  - "Within its caps";
  - "Near a cap", at 80% of a cap whose measure is on;
  - "Past a cap";
  - "Windows not read yet";
  - "No caps on".
- **Window caps** (**5-hour window**, **7-day window**, in %; "No Usage windows" for an engine without them) and **Daily caps** (**Tokens a day**, **Dollars a day**; empty is off).
  - Each cap is drawn on a bar of its use now with the cap marked, the window's use and reset beside a Window cap; a bar turns amber at 80% of its cap (a window with no cap, at 80% of the window) and red once it reaches it; striped while the windows aren't read yet.
  - A Daily cap shows the engine's tokens and dollars in the office day: "<used> of <cap> today · resets <time>" (`GET /settings/usage/today`).
  - A cap whose measure is off is greyed with "Holds no Start: Usage estimates aren't made in <measure>." and kept.
  - Reset times are in the reader's time zone.
- Each engine card has its own **Save** and **Discard**, shown only while it has changes: Save sends only that engine's changed caps (`PUT /settings/usage/caps/:engineId`); toast "<engine>'s caps saved. The queue is weighed against the caps again."
  - A refusal stops the Save and the card keeps what was typed; settings read again meanwhile (another person's save, an event) show everywhere the user hasn't changed, and the user's own changes stay.
- Facts: [2.1.5](../2.1.5-planning-and-start.md#usage-estimates), [2.7](../2.7-notifications.md#todays-figures).

### Context policy

- **Context policy** card ("Saves as you change it"): **Size threshold** (tokens): "Once a Thread's cache has cooled, an hour after its last call, its next message starts a fresh session with a Brief if the conversation has added more than this since the session began." Under it: "It applies from each Thread's next message; a person's session default decides whether it is used."
- Under **Agent Stage sessions**, **Soft limit** ("Past it a session is asked for a Handover note. At least 50k, and at least 20k below the Hard limit.") and **Hard limit** ("Past it The Office stops the session's turn and asks for a Handover note at once. At most 1M."); tokens, defaults 100k and 180k, in steps of 5k (`GET`/`PUT /settings/stage-context-limits`).
- Panel "An Agent Stage session": the Soft and Hard limits drawn on one scale with both marks and numbers, a line saying what each does, and "The Stage goes on in a fresh session either way."

### Services

- **Run environments** card: **CPUs per run environment** (**Automatic** or **Fixed**, the fixed number up to this computer's cores; a note says what Automatic gives here), **Memory per service** ("The most memory each service may use, with no swap."; in GB) and **Processes per service** ("The most processes each service may run at once."); each change sends the whole set; foot: a change applies from each run environment's next start, running ones keep their limits.
- **Test instances** card:
  - **Idle time** (a stepper in minutes, 5 to 240 by 5; "A running test instance stops after this long with no request.");
  - **Proxy ports** (a first and a last port, with the count beside; "Each running test instance is opened at one of these ports on <OFFICE_HOST>. To reach them from another device on your network, The Office must listen on its LAN address and its firewall must let these ports in.");
  - each change sends the whole set (`PUT /settings/test-instances`): a stepper saves at each step, a port when its field loses focus or on Enter;
  - foot: "Running instances keep their port.";
  - a refusal shows under the card, naming the field, and marks it ([Proxy ports' rules](../2.12-test-instances.md#proxy-ports)).
- **Android emulators** card:
  - **Idle time** (a stepper in minutes, 5 to 120 by 5; "An emulator no command used for this long is shut down. Watching its screen isn't use."), saved at each step, each change sending both settings (`PUT /settings/android-emulators`);
  - **On this computer**, read each time the tab opens: a line each for the **Android SDK** (its folder), the **Emulator** (its version), the **Android versions** (each by name), **Virtualization** (`/dev/kvm`) and **The emulator's guard** (pasta and nft), with a green check, or a warning mark and what to do ([2.13.1](../2.13.1-android-emulator.md#what-is-missing));
  - a line that can't be read because an earlier one is missing says "Not looked for yet.";
  - head badge: "Ready", or "Something is missing" in the warning tone;
  - on a Docker Compose install only the one line that it can't run one yet.
- **This computer** panel: Cores, what Automatic gives ("<n> checks · <n> each other service") and the Proxy ports' count on <OFFICE_HOST>.

### Keeping

- **Archive** card: **Archive period** (days): "Done and Dropped Tasks finished longer ago than this are archived at the next daily run, …". Foot: it applies from the next daily run.
- **Files spaces** card:
  - **Upload size limit** (a field in GB, 0.001 to 80, 5 at first; "The largest file one upload, or an Agent's copy, may write into a Files space; a larger one is refused before it is sent.");
  - **Bin period** (a stepper in days, 1 to 365, 30 at first; "What is deleted in a Files space stays in its bin this long, then is deleted for good.");
  - each change sends both (`PUT /settings/files-spaces`): the stepper saves at each step, the field when it loses focus or on Enter;
  - a limit outside its range isn't sent: "The Upload size limit is from 0.001 GB to 80 GB.";
  - foot: "A change applies to what is deleted from now on; what is in a bin already keeps its date.";
  - a refusal shows under the card.
  - Rules: [2.17 Defaults](../2.17-files-space.md#defaults).
- Facts: [2.2](../2.2-people.md#limits), [2.5](../2.5-context-policy.md), [2.1.3](../2.1.3-tasks.md), [2.12](../2.12-test-instances.md#defaults), [2.15](../2.15-actions.md#defaults), [2.17](../2.17-files-space.md#defaults).

## Office instructions

- Card "Office instructions": one text box named "Office instructions" (hint "At most <N> words."), **Save** and **Discard**. Only what the user typed is held, so an untouched text follows changes made elsewhere and typing survives them; the text is compared and counted trimmed, and a text over the limit holds Save.
- Toast: "Office instructions saved. Sessions that start from now on get them." Refusal: "The Office instructions weren't saved".
- Card "Drawn parts", under it: a note saying what On and Off do, and the switch "Answer with drawn parts in chats", which saves as it is switched.
  - Toast: "Drawn parts are on, from each chat's next message." or "Drawn parts are off, from each chat's next message." Refusal: "Drawn parts weren't saved"; not read: "Drawn parts can't be read".
- Facts: [2.2](../2.2-people.md#office-instructions), [2.4.4](../2.4.4-messages.md#answering-with-drawn-parts).

## Prompt templates

- Route: `/settings/prompt-templates`; the tab and the open template are in the address (`domain`, `template`).
- Tabs, one per domain that has templates; a list of the domain's templates beside the open one; each row shows **Customised** and a warning mark while its saved text no longer passes the check. Under 1224px the list or the open one shows, with "All Prompt templates" to go back. Empty: "No Prompt template yet."
- The open template: its name with **Customised** or **Default** (who saved or reset it, and when), the stored problems as a warning ("The saved text no longer passes the check, so The Office uses the default until it is fixed."), a text box named "<name> text" (hint "At most <N> words."; compared exactly, no trimming), **Save**, **Discard**, **Reset to default** (confirms "Reset <name> to default?": "The saved text is replaced by the default that ships with The Office.") and "Variables", each as it is written ("This template uses no variables." when none).
- A refused save names each problem's line and column and keeps the typed text. Toasts: "Prompt template saved", "Prompt template reset to default".
- Facts: [2.2](../2.2-people.md#prompt-templates).

## Drop reasons

- Route: `/settings/drop-reasons`.
- Card "Drop reasons": the saved Drop reasons of the Office, last used first, each row with its words and "Last used <date>" or "Not used yet" ([2.1.3](../2.1.3-tasks.md#saved-drop-reasons)). Empty: "No saved reason yet. Add one here, or with + when you drop a Task."
- **Add a reason** opens an input at the top of the list; Enter or the check saves, Esc or the cross cancels.
- Under the card: "<n> of 100 reasons saved, each 1 to 500 characters. A custom reason is for one Task alone and isn't listed here."
- Each row has **Rename** (pencil), which edits the words in place: Enter or the check saves, Esc or the cross cancels; and **Remove** (trash), which removes it at once with the toast "“<words>” removed. Tasks dropped with it keep it."
- Refusals show under the row: "“<words>” is saved already." and "The list holds 100 reasons: remove one first."
- Facts: [2.1.3](../2.1.3-tasks.md#saved-drop-reasons).

## Telemetry

- Card "Telemetry": "Where The Office sends its traces, metrics and logs, for a dashboard such as Grafana." Radio **Where telemetry goes**: **Off: nothing is exported**, **Bundled Grafana, on this computer at <endpoint>**, **Your own endpoint, over OTLP/HTTP**.
- Your own endpoint: **Endpoint URL** (hint "The OTLP/HTTP base address: /v1/traces, /v1/metrics and /v1/logs are added to it."), **Headers** (name and value rows; a saved value is never shown, an empty one keeps it; "None. Add one when the endpoint needs a key, such as Authorization."), **Export timeout** (hint "How long one export may take; empty is 10 seconds.").
- With Bundled Grafana or Your own endpoint, radio **Request traces**: **5 %, enough for everyday use** (picked at first) or **All, while you look into something slow**, with the help "Every Task's trace is always kept. Applies the next time The Office starts." ([5.2](../5.2-stack.md#which-traces-are-kept)).
- The Stats group: **Grafana read address** (hint "The Grafana your endpoint feeds."; an emptied address saves none) and **Read token** (never shown, kept while empty), **Test** ("Tries the address and token as typed, before Save."; an Agent's check, the tool `check_grafana`, takes no read token and sends the saved one only to the saved read address, so it can't carry the token to another address; answered "Grafana answered at <address>.", "Grafana refused the read token." or "Couldn't reach Grafana at <address>: <problem>") and **Remove** (toast "The Grafana read address was removed: Stats shows the basic stats.").
- "Applies the next time The Office starts." While what is saved isn't running yet, **Restart The Office** shows beside it ("A restart is scheduled." or that a scheduled update applies it, with a link to Settings › Updates; or the reason it is refused).
- Read-only with the alert "The environment sets telemetry" when the `OTEL_` variables set it.
- With Bundled Grafana saved, its state: "Bundled Grafana: Starting…" ("The first start pulls its image, which can take a few minutes."), "Bundled Grafana: Running" with **Open Grafana** (a new tab), or "Bundled Grafana: Couldn't start" with its problem and **Try again**; the earlier bundled Grafana The Office stopped is kept.
- The card is reused as First-run setup's last step.
- Facts: [2.11.2](../2.11.2-tokens-and-cost.md), [stats.md](stats.md).

## Updates

- **Version** card: the version The Office runs ("Current version"), how it was installed, **Check for updates** (a daily check installs nothing), "Update available" with the commits behind (or the newer versions with their notes, "This release has no notes.") and **Update**. Refusals: "The check couldn't fetch", "Update is refused", "The check failed", "The update wasn't scheduled".
- **Restart** card: **Restart The Office** ("Waits for the work going on, as an update does."); disabled with the refusal as its title and the warning "Restart is refused".
- A scheduled update or restart shows what it waits for (a list), "Meanwhile, new Starts join the queue and each Task waits before its next Stage.", and **Cancel**.
- **Last update** card: the last result with its log.
- Facts: [5.1.2](../5.1.2-updates-and-restarts.md), [5.1.1](../5.1.1-releases-and-installs.md).

## First-run setup

- Route: `/setup?step=engine|github|telemetry`, drawn outside the shell (no rail). It opens on the first run; **Skip the rest** and **Finish** close it (`POST /first-run-setup/close`) and go to `/now`.
- The Office's full logo above the heading, light or dark by the palette shown and read as "The Office".
- Heading "First-run setup": "A few basics before work starts. Each one can be skipped and set up later in Settings." A numbered list "Steps" and "Step N of 3".
- Steps: **Engine** ("The engine runs the sessions of The Office's people. Sign the Office default engine in now, or later in Settings › Engines."; card "Office default engine", its account sign-in, or a link to Settings › Engines for an API engine), **Sign in with GitHub** ("The Office's own git identity for GitHub over https …; Settings › Office identity has it later."), **Telemetry** ("Where The Office sends its traces, metrics and logs. Saving the choice finishes the setup; Settings › Telemetry changes it later.").
- Each step has **Skip** and **Next**; a refusal to close shows "First-run setup wasn't closed".
- On a phone the page is one column, with full-width fields and buttons.
- Facts: [5.1](../5.1-shape.md#defaults).

## States

- Loading: a card draws nothing, or "Reading the engines…", until read; a failed read shows its problem alert.
- Phone (600px and under): the menu and the open section take the window one at a time, as [Layout](#layout) says; its tables stack into labelled rows; its inputs are 16px and its form buttons full width, 44px high at least.
- Narrow window: the menu is a row above the section (924px and under, [Layout](#layout)); Pipelines and Prompt templates show the list or the open item (under 1224px).

## Domain facts

- Duties and Roles: [2.2](../2.2-people.md). Pipelines and Stage templates: [2.3](../2.3-pipelines.md).
- Skills: [2.6](../2.6-skills.md). Users and signing in: [2.10](../2.10-users-and-signing-in.md).
- Office settings by Agents: every setting on these pages that isn't a credential is an Office action ruled by the person's Authority, shared with the route the page saves through ([6](../6-permissions-and-safety.md#the-users-alone)); an engine's key and sign-in and telemetry's header values and read token are the user's alone, as are Files spaces and their storage credentials ([2.17](../2.17-files-space.md#who-may-do-what)).
- Engines: [5.4](../5.4-the-engine.md). Updates and installs: [5.1](../5.1-shape.md).
