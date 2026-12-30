# 6 Permissions and safety

Covers: threat models, the web app's pages (security headers, Content-Security-Policy), stored hashes, the two layers, language servers, Authority (Hard switches, MCP tools), the trust anchor, the destructive cap, the user's alone (clearing a build cache volume, stopping a person's answer, deleting a chat Thread, declining a Proposal, connecting and pairing devices), tool areas, Project settings by Agents, Publish a branch by Agents, Git state by Agents, the Files space by Agents, Installed apps by Agents, Tool shelf by Agents (giving a tool access, a Thread a tool started), no bypass, refusals, default profiles, what a record made in a Thread links to, reading records, a person's Office tools, Consultations' permissions and their one exception (the run environment definition), chats, the Caretaker with Allow changes on, secrets (storage credentials of a Files space and a tool's secrets among them), owner-only files, Secret variables, test instances, Connected devices, Project devices and Android emulators, the page bridge, Actions, CI logs, build rules, Authority by role.

## Threat model

- The rules guard against an Agent's mistakes and keep the user in charge of what leaves the workstation; they do not contain a hostile Agent.
- The Claude Code, Copilot CLI and OpenAI-compatible API engines run under the same rules on Linux so they behave alike.
- The Codex engine keeps its commands to the worktree in its own sandbox ([5.4](5.4-the-engine.md#defaults)).

## Threat model for signing in

- Signing in ([2.10](2.10-users-and-signing-in.md)) protects The Office against other people on the local network, who reach its address but have no account.
- It protects against other pages in the user's browser, which the `Host` and `Origin` checks ([5.1](5.1-shape.md)) and the `SameSite` cookie keep out.
- It protects against a stolen cookie, which its user ends by signing that device out from their account.
- It protects against a copy of the database, which holds no password, sign-in token or recovery code, only their hashes, so it signs nobody in.
- It leaves out processes on the host, which can read The Office's data and run the recovery command anyway, and a hostile reverse proxy, which sees every request.
- On a local network over plain HTTP a password and a cookie cross the network unencrypted, which the user accepts by using that address on a trusted network; the public address is HTTPS.

## The web app's pages

- Every response of The Office's port says `X-Content-Type-Options: nosniff` and `Referrer-Policy: same-origin`, so no browser guesses a file's type and no address of The Office goes to another site.
- No other site may frame The Office: every response says `frame-ancestors 'none'`, unless it has a Content-Security-Policy of its own.
- An HTML Attachment's preview may be framed by The Office's own pages alone ([2.1.2](2.1.2-ideas-and-attachments.md)).
- An uploaded HTML file, an Attachment's or a Files space's, is served with `Connection-Allowlist: (response-origin)` beside its sandboxing policy, as [a tool's page](2.19.1-tool-access.md#the-ways-round-it) is.
- The built web app's pages run only The Office's own scripts and the inline one it was built with, by its hash, and no `eval`, except for the one signed-in device whose tab is shared with operate access: while that share is open or within its reconnect window, the pages of that device alone say `'unsafe-eval'` in their scripts' policy, and no other device or request gets it ([2.16](2.16-page-bridge.md#operate-access)).
- They load images only from The Office itself, `data:` and `blob:`, and send requests and WebSockets only to its own origin.
- They allow no plugins, no `<base>` and no form posting elsewhere, but to GitHub's website (`OFFICE_GITHUB_URL`), which registering the GitHub App posts its manifest to ([Settings](screens/settings.md)).
- They allow only The Office's own address in a frame (`frame-src 'self'`), such as an HTML Attachment's preview, so a framed page that goes elsewhere is stopped.
- **A tool's page** on the Tool shelf is served below `/tool-pages/<pass>/` with a policy of its own, sandboxed in the response as well as on its frame, and `Referrer-Policy: no-referrer`; the page pass in its address stands in for the sign-in ([2.19 How it is served](2.19-tool-shelf.md#how-it-is-served)).
  - Its responses say `Connection-Allowlist: (response-origin)` too, which closes what the policy doesn't cover ([2.19.1 The ways round it](2.19.1-tool-access.md#the-ways-round-it)).
- Markdown shows an image only from The Office itself; any other shows as a link by its alt text, so opening a text never has the browser reach another site.

## Only hashes are stored

- Passwords, one-time passwords and recovery codes are stored as Node's `scrypt` with a random salt, its parameters kept with the hash so they can rise, compared in constant time.
- Sign-in tokens, being 32 random bytes, are stored as SHA-256.
- An authenticator's key and a Google OAuth client's and an OpenID Connect provider's secret must be read back, so they are kept in the database as the GitHub App's client secret is, read by Office code only and never by an Agent.
- An authenticator's key without its user's password signs nobody in.

## Two layers

- **Layer one, the permission profile:** what the session's shell and file tools may touch (read, edit, run, web), data on the Role card and edited there.
- **Layer two, Authority:** what a person may do with Office tools, and when, one authority setting per tool area, group or tool on the Role card ([Authority](#authority)).
- A Stage may narrow either layer, and which of the Project's commands it runs ([2.3.1](2.3.1-stages.md)), never widen it.
- **Office rules in code** sit beneath both layers, and neither loosens them: Agents never change git (read-only `status`, `diff`, `log`, `show`, `ls-files`, `check-ignore`, `grep`, `merge-base`, `rev-parse`, `ls-tree`, `rev-list`, `show-ref`, `for-each-ref` only, without the options that write a file or start a program, such as `git grep -O`, every Stage; the one exception is the Caretaker with Allow changes on); the HEAD and branch check; worktree restore after tests; the secrets refusal; the [no-bypass](#no-bypass) refusal; one `PreToolUse` hook that sees every call the engine's own input validation lets through, before any rule decides.
- The Office sets no path-scoped deny rule, which would refuse before the hook; validation refusals show only in `result.permission_denials` and are logged from there.

## Language servers run Project code

- They run outside the hook.
- An LSP call is judged as a read of its file, so each profile's read fence covers it, but the server it starts runs on its own.
- Reading a Project may run its Gradle build scripts or tsconfig plugins, in read-only sessions too (a Planner's Thread, a chat).
- The hook sees the LSP call, never what the server does.
- The threat model accepts this.

## Authority

- Authority is what a person may do with Office tools, and when, set on the Role card ([2.2](2.2-people.md#authority-and-hard-switches)).
- **Authority settings:**
  - **Allowed:** the call runs.
  - **Consult _person_:** the call waits on that person's approval.
  - **Ask me:** the call waits on the user's approval.
  - **Proposal:** the call drafts a Proposal, which the user applies.
  - **Never:** the tool isn't offered ([Tool areas](#tool-areas)).
- **Each row explains itself:** every area and row of the catalog declares a short description with its name, which the Role card, its form and the Authority tab show beside it; the words stay in code, as the names do.
- **One setting per tool area:** an area shows one value; a group or a single tool inside it shows only where its value differs from its area's, or where a cap or a domain rule applies to it ([the groups](#tool-areas)).
- The card's Authority lists one row per area, with its groups and the single tools that differ, then the followed groups ([Hard switches](#hard-switches)) and the row Approve held calls and apply Proposals ([the trust anchor](#the-trust-anchor)); then, in the MCP servers group right after it, each MCP tool's setting ([MCP tools](#mcp-tools)); how the card shows them is in [People › Role card tab](screens/people.md#role-card-tab).
- **Own work:** for one person, the Tasks, Ideas, Initiatives and Roadmaps they created, every Task they worked a Stage of, the Stage running now included, and every Initiative they have a shaping Thread on; a planning Thread doesn't count.
- In the Work, Initiatives and Ideas areas a value can differ on own work and on others' work.
  - A move of several Tasks in the queue in one call is on own work only when each of them is.
- In Files space › Write files a value can differ in the work's places and elsewhere ([The Files space by Agents](#the-files-space-by-agents)).
- **One ruling step:** every Office tool call is ruled once by its setting, before its handler runs, as [5.4.1 One ruling step](5.4.1-engine-kinds.md#one-ruling-step) says; held calls cover every Office tool, and their cards and Proposals are in [2.4.2](2.4.2-decisions.md#proposals-and-approvals).
- Approvals by colleagues show on the Task, in the Stage log and as one line in Since you left; never a Notification.
- A Decision never grants "always"; widening Authority is a Role card change.
- **A row whose values have no Proposal** reads a Proposal on a card edited by hand as Ask me, so no Proposal is drafted.
- **Ask me and Proposal grant the same reach:** both need the user's click, so moving a setting between them grants nothing and takes nothing away.
  - Ask me: the Agent waits, then repeats the call, which runs straight after Allow once, in the person's name with the approving user recorded; it fits actions the Agent's work goes on from (start a Task, install).
  - Proposal: the Agent goes on at once, and the change runs when the user applies it, in the applying user's name; it fits changes the user reviews whole (cards, settings, Pipelines).
- **A domain rule is the floor:** what nobody may do stays a refusal in the handler for every setting, Allowed included (`drop_task` and `drop_initiative` never Drop work that has started); a setting never lifts a domain rule.
- **Authority isn't written in words:** the Role's instructions carry the job's guidance, never "decide alone, consult first, ask the user", and no tool description reminds the Agent to follow its authority; the setting says it and The Office enforces it.
- **The preset's default or set:** each setting either follows its preset's default or is set, which stays as it is ([2.2](2.2-people.md#presets)); the defaults are in [Authority by role](#authority-by-role).
- Each Office action declares its area, its group and its default authority, which the Authority by role table is built from ([5.4.1](5.4.1-engine-kinds.md#office-actions)).

### Hard switches

- The Hard switches are four named groups of authority settings:

  | Hard switch | Where it sits | Holds | Enforced |
  |---|---|---|---|
  | Run installs | Followed | Installs that change the machine outside the worktree; `run_environment_check` | Followed by the Agent; by The Office on `run_environment_check` ([5.5](5.5-git-and-isolation.md#the-environment-check-tool)) |
  | Publish outside the Pipeline | Followed | Pushing, opening a pull request, releasing, deploying, outside a Publish Stage | Followed by the Agent |
  | Change Roles | People and Roles, in the [trust anchor](#the-trust-anchor) | Hiring, changing a Role card (its authority settings, profile, capabilities and MCP tool settings included), letting a Role go, hiring one back | By The Office |
  | Change Project settings | Projects and settings | The sections of `change_project_settings` ([below](#project-settings-by-agents)) | By The Office |

- The two followed groups have no Office tool, so they sit in no area.
- The card marks each followed group as followed by the Agent ([People › Role card tab](screens/people.md#role-card-tab)); The Office enforces every other row.
- The Office stays agnostic of each Project's stack, so the brief states the followed ones in plain words ("Before you install anything that changes the machine outside the worktree, consult Devops; adding or updating the Project's own dependencies is a code change") and the Agent asks through the consult tool first.
- **Moving the cards to Authority:** one update moves every Role card, adding a Role card version "Authority from the Hard switches and duties" with no proposer.
  - Run installs, Publish outside the Pipeline and Change Project settings keep their values in their groups.
  - Change Roles maps into the trust anchor: Allowed and Consult _person_ become Ask me, the one deliberate loss of reach, as the [cap](#the-trust-anchor) allows neither; Ask me stays Ask me, so the Office Manager's becomes set: Ask me; Never becomes Proposal for a person who drafts Roles (the holder of Default person to talk to, and the Caretaker) and stays Never for everyone else.
  - A Change Project settings value missing from a card reads as [A missing authority value](#a-missing-authority-value) says.
  - Otherwise nobody gains or loses reach: every other group gets the most permissive path the person had: Allowed for a duty's direct tools, Proposal for its `propose_*` tools; own work Allowed and others' work Ask me for records they could create; Allowed for a capability's tools; no path, Never.
  - Ask me and Proposal count as equal: only where a group has both a Proposal path and an Ask me path does the preset's default decide between them.
  - A migrated value equal to the preset's default becomes the preset's default; any other is set.
  - A tool added after the update starts at its preset's default on cards of that preset, and at the default for Roles from scratch on other cards.
  - The Hard switch columns stay and are read until a later release, as migrations keep the previous release working ([AGENTS.md](../../AGENTS.md#project-layout-and-defaults)).

### MCP tools

- Each tool of a Role's MCP servers ([5.4](5.4-the-engine.md#defaults)) has its own authority setting, listed in the Role card's MCP servers group, right after its Authority.
- It is set to Allowed, Consult a person, Ask me or Never.
- It starts at Consult the holder of Default Consultant for MCP tool hard switches, judged when the call is held, the user being asked while nobody holds it.
- A Stage may narrow it, never widen it.
- A held call waits as any held call does ([Authority](#authority)).
- Enforced by The Office: the hook judges every MCP tool call.

## The trust anchor

- The trust anchor is the Office tools that change the rules binding Agents.
- **The cap:** its settings are settable only to Proposal or Ask me, or Never (not offered); never Allowed or Consult a person. The Office enforces the cap.
- **It doesn't hold the Caretaker,** whose capped rows the user may leave at Allowed ([2.2](2.2-people.md#caretaker)).
- Consult a person is left out because a colleague's Allow once would let one Agent loosen the rules that bind another.
- The card marks a capped row, linking to its reason: the trust anchor, [The user's alone](#the-users-alone) for Publishing settings, or [the destructive cap](#the-destructive-cap) for Discard uncommitted changes ([People › Role card tab](screens/people.md#role-card-tab)).
- **Role cards and their authority settings:** the Change Roles group, which covers hiring, every field of a card (its authority settings, Hard switches, profile, capabilities and MCP tool settings among them), letting a Role go and hiring one back.
- **Hard switches:** they are authority settings on the card, so the Change Roles group covers them.
- **Approve held calls and apply Proposals:** answering an approval for the user (`answer_decision` on an approval), and applying or declining a Proposal.
  - It is one row of its own, in no area, shown after the areas beside the followed groups ([Tool areas](#tool-areas)).
  - Ask me and Proposal here amount to putting the same thing to the user, so every preset leaves it at Never.
  - At Allowed, which only the Caretaker's card can hold, the person gives an approval when the user asks, never one of their own calls; no tool applies or declines a Proposal ([The user's alone](#the-users-alone)).
- **Continue at a Gate on the person's own work:** Continue at a Gate of a Task the person created or worked a Stage of ([own work](#authority)); Send back and Drop at a Gate aren't passing the Gate, so they follow the Gates and runs group.
- **Gates in Auto mode:** the person who decides at a Gate in the user's place answers in a Consultation, not with `continue_at_gate`, so the cap above doesn't apply to it; The Office never offers the Gate to anyone who worked a Stage of the Task ([2.3.3](2.3.3-gates-and-checks.md#gates-in-auto-mode)).
- **Secret values:** the values of a Project's Secret variables and of an MCP server's secret Server values, which the card, an approval card and a Proposal show by name only, and which are not kept readable once a Proposal is applied or declined.
  - It rules `change_server_values` given a secret value, and the Secret variables' values of `change_project_settings`, besides the group of the section.

## The destructive cap

- The destructive cap holds the Office tools that lose something nothing else keeps: today Work › Discard uncommitted changes (`discard_task_changes`, `discard_clone_changes`) alone ([Git state by Agents](#git-state-by-agents)).
- **Ask me or Never only:** never Allowed, Consult a person or Proposal. The Office enforces the cap, but not on the Caretaker, whose row takes every value but Proposal ([2.2](2.2-people.md#caretaker)).
- Deleting in a Files space isn't under it: the file goes to the bin, which keeps it for the bin period, and emptying the bin or deleting from it for good is the users' alone ([The Files space by Agents](#the-files-space-by-agents)).
- The approval card in the moment, listing exactly what goes, is the user's confirmation ([5.5 Git state by Office tools](5.5-git-and-isolation.md#git-state-by-office-tools)).
- Proposal is left out because a Proposal applied days later would discard what is there then.
- Consult a person is left out because a colleague's Allow once would let one Agent destroy another's work.
- Anyone else's card edited by hand past the Role card's checks reads Allowed, Consult _person_ and Proposal there as Ask me, so the call is still held.
- The card marks the row as capped, reading "Ask me or Never only", linking to its reason, the destructive cap ([People › Role card tab](screens/people.md#role-card-tab)).

## The user's alone

- The user's alone is the one list of actions no Agent takes, each with its reason: the [trust anchor](#the-trust-anchor)'s cap, and the actions below, which have no Office tool at all.
- The write-route register's `usersAlone` entries cite this section; until an entry moves here, the heading it cites stays.
- **The user's own account** (profile, password, appearance, authenticator, recovery codes, passkeys, linked identities, signed-in devices, notification settings): each user's own ([2.10](2.10-users-and-signing-in.md#per-user-and-shared)); a person is never a user.
- **Signing in and out, in every way:** a person is never a user ([2.10](2.10-users-and-signing-in.md#users)).
- **Users** (add, one-time password, remove) and closing First-run setup: signing in guards The Office against people without an account ([Threat model for signing in](#threat-model-for-signing-in)).
- **Credentials** (an engine's sign-in, code, token or API key; telemetry's header values and the Grafana read token; GitHub sign-in; the Google client; the OpenID Connect provider; the Office identity's ssh key; known hosts): they sign The Office in somewhere, or decide whom it trusts, and are refused to Agents ([Secrets](#secrets)).
- **The fire alarm's all clear, a lift and dropping a lift:** the fire alarm is the user's stop: an Agent may sound it (Operations › Fire alarm), only the user eases it ([2.8](2.8-fire-alarm.md)).
- **Deleting a Task's or an Initiative's branch:** deleting work isn't an Agent's call ([5.5](5.5-git-and-isolation.md#deleting-by-hand)); no git-state operation deletes a branch or pushes ([Git state by Agents](#git-state-by-agents)).
- **Starting or stopping an Action run:** no Agent starts an Action; one that leaves the workstation would need a Hard switch of its own ([2.15](2.15-actions.md#who-starts-an-action), [Actions](#actions)).
- **Merging a pull request:** merging into the base is publishing, which a Publish Stage does ([2.3.4](2.3.4-publish.md)).
- **Clearing a Project's build cache volume:** it loses the Android debug signing key for good, which nothing else keeps ([5.5](5.5-git-and-isolation.md#the-build-cache-volume)).
- **Stopping a person's answer in a Thread:** an Agent stopping the user's own conversation isn't its call ([2.4.5](2.4.5-stopping-and-restarts.md#stop-in-a-persons-thread)).
- **Deleting a chat Thread:** deleting the user's own conversation, for good, isn't an Agent's call ([2.4.1](2.4.1-threads.md#deleting-a-chat-thread)).
- **Files spaces: adding and removing one, changing its storage or root folder, setting a storage's credentials, emptying a bin and deleting from it for good:** each loses files for good, decides where they are kept, or touches a secret; credentials are set in Settings › Files spaces alone, and no Agent sets them by Proposal either ([2.17](2.17-files-space.md#who-may-do-what), [Secrets](#secrets)).
- **Servers and Installed apps: adding, changing and removing one, confirming a host key, its commands, Texts to hide and keys, Production or Test, and its permissions, Full access among them:** each decides what The Office and Agents reach on a machine outside it; an Agent proposes commands and Notes, never permissions ([2.18](2.18-installed-apps.md#who-may-do-what), [Installed apps by Agents](#installed-apps-by-agents)).
- **An approval an Installed app's own permissions ask for:** the user's click on its card, which `answer_decision` never gives, the Caretaker's included ([2.18](2.18-installed-apps.md#approvals)).
- **Tools on the Tool shelf: giving one access or widening it, putting a version that waits in use, switching one on, choosing which saved data an earlier version starts with, starting its stopped background part again, answering what it asks first, and deleting one for good:** each decides what code written by an Agent may do or read, or loses it for good; none is ever a Proposal, and the Caretaker with Allow changes on is no exception ([2.19](2.19-tool-shelf.md#who-gives-access), [Tool shelf by Agents](#tool-shelf-by-agents)).
  - Giving access, widening it and putting a version that waits for it in use leave this list for a person whose Give tools access a user set to Allowed. The rest stays, with a tool's [secrets](2.19.1-tool-access.md#secrets), its [daily token limit](2.19.1-tool-access.md#the-daily-token-limit) and the [tools' folder](2.19.1-tool-access.md#files).
- **Removing an Attachment:** only the user who added it removes it, and an Agent is never that user ([2.1.2](2.1.2-ideas-and-attachments.md#removing-an-attachment)).
- **Allow changes on a Caretaker Thread:** a Thread switch with no Office tool, which would widen the Caretaker's reach past Office tools, left out of scope; the user turns it on in the Thread ([2.4.1](2.4.1-threads.md#allow-changes)).
- **Switching Allow changes off:** it stops the Caretaker's answer under way, and stopping a person's answer isn't an Agent's call ([2.4.1](2.4.1-threads.md#allow-changes), [2.4.5](2.4.5-stopping-and-restarts.md#stop-in-a-persons-thread)).
- **Applying or declining a Proposal:** a Proposal is a person's call put to the user, so it stays the user's own click on its card, whatever the Authority; `answer_decision` never answers one ([A person's Office tools](#a-persons-office-tools)).
- **Sharing a tab with a Thread, and stopping it:** a share shows a person the user's own page, so it starts only with the user's click in the tab, and an Agent never starts or stops one ([Page bridge](#page-bridge), [2.16](2.16-page-bridge.md#starting-and-stopping)).
- **Connecting a device to a Task, adding a Project device and pairing one:** over USB the browser's own device picker asks the user, and over wireless debugging the user types the pairing code from the phone, which never goes into a record or a log ([Connected devices](#connected-devices)); an Agent lends a Project device instead ([2.13](2.13-connected-devices.md#lent-to-a-task)), or starts an [Android emulator](#android-emulators), which is nobody's phone.
- **Ticking a statement on a Done Task's Check yourself list:** a tick is the user's word that they checked what no Agent could, so an Agent's would say nothing ([2.1.3](2.1.3-tasks.md#check-yourself)).
- **Confirming a Routine:** nobody plans its Tasks after that, so the user's one Confirm stands for each of them ([2.20](2.20-routines.md#confirming)).
- **Publish on a Routine's Ready to publish card:** it lets the work leave the workstation, so no Agent continues there, whatever its Authority ([2.20](2.20-routines.md#the-wait-before-publishing)).
- **An Experiment's final check (setting, changing, reading and running it):** it shows whether the tries hold up on something no Agent saw, so no Agent reaches it, by Proposal either ([2.21](2.21-experiments.md#how-it-stays-hidden)).
- **Letting an Experiment go on past its usage cap, and removing one that has made a try:** the first spends what the user held back, the second loses its tries for good ([2.21](2.21-experiments.md#who-may-do-what)).
- **Not the user's alone:** these are in Authority, each with a preset default ([Authority by role](#authority-by-role)):
  - Reopen a Dropped Task, Restart from a Stage (Skip a Stage among it) and Start over: Work › Gates and runs;
  - a Gate's Continue on others' work, and Send back and Drop at a Gate: Work › Gates and runs;
  - sounding the fire alarm: Operations › Fire alarm;
  - every Office setting that isn't a credential: Office settings, each an Office action (the Office-wide limit, size threshold, Office instructions, drawn parts in chats, duty holders, Archive period, usage, Stage context limits, run environment limits, Action settings, test instance settings, engines' settings, removal and model refresh, and telemetry's choice), ruled Proposal, Ask me or Never; an engine's key and sign-in and telemetry's credentials are left out of their inputs and kept as they are, and while an API engine's key, or telemetry's headers or read token, are saved, a person can't move them to another base URL, endpoint or read address;
  - checking for updates, GitHub's permissions and Grafana, and starting the bundled Grafana again: Operations › Checks;
  - scheduling or cancelling an Office update or restart: Operations › Updates and restarts;
  - closing a pull request: Projects and settings › Project upkeep;
  - saved views: Work › Moving work;
  - the Publishing mode, Before and After publishing, Delete branches once merged, Ask when the Definition of Done isn't reported met, GitHub issues write-back, the CI failure settings and Actions that leave the workstation: Projects and settings › Publishing settings, under [the trust anchor's cap](#the-trust-anchor), as they decide what leaves the workstation; each is an Office action, ruled Proposal, Ask me or Never, never Allowed but on the Caretaker's card;
  - a Project's other settings: Projects and settings › Project settings, which holds the Project limit, the mark, the feature switches, Use this Project's skills and a skill's use, Icon and Logo from the repository (and removing one), the Engine, the Default Pipeline (and per Kind), Project Pipelines (create, change, delete), Server values that aren't secret, Onboard again, Set up run environment, and the Shared cache's setting, Fill now and Clear;
  - looking after a Project: Projects and settings › Project upkeep, which holds fetching the base branch, importing GitHub issues, closing a pull request, re-running CI and starting a Workflow;
  - adding, changing, switching and removing a Routine: Projects and settings › Routines; starting a run of one: Work › Moving work ([2.20](2.20-routines.md#who-may-do-what));
  - releasing a Task's worktree, fast-forwarding a branch and detaching The Office's own clone: Work › Branches and worktrees;
  - discarding uncommitted changes: Work › Discard uncommitted changes, under [the destructive cap](#the-destructive-cap).

## Tool areas

- A tool area is the Office tools of one part of The Office: what a session loads together, and a section of the Role card's Authority.
- The thirteen areas, Tool shelf among them, and the groups and single tools each shows:

  | Area | Groups and single tools inside it |
  |---|---|
  | Work | Task records; Moving work; Experiments; Gates and runs; Continue at a Gate on own work (a single tool, [trust anchor](#the-trust-anchor)); `publish_branch` (a single tool, [Publish a branch by Agents](#publish-a-branch-by-agents)); Branches and worktrees; Discard uncommitted changes ([the destructive cap](#the-destructive-cap)) ([Git state by Agents](#git-state-by-agents)) |
  | Initiatives | Initiative records; Running an Initiative; Roadmaps ([2.1.7](2.1.7-roadmaps.md#office-actions-on-a-roadmap)) |
  | Ideas | Ideas; `capture_idea` (a single row; the tool loads with Core) |
  | Projects and settings | Change Project settings (a Hard switch); Publishing settings (capped); Project settings; Project upkeep; Routines; Secret values (trust anchor) |
  | People and Roles | Change Roles (a Hard switch, trust anchor); Memory and Avatar |
  | Library | Skills; MCP servers (their Secret values in the trust anchor); Pipelines and Stage templates; Prompt templates |
  | Office settings | Office settings; `post_link_card`, `show_office_status` (single tools, Allowed or Never) |
  | Test instances and devices | Test instances; Project devices; Android emulators |
  | Page bridge | Read the page; Operate the page |
  | Files space | Read files; Write files (in the work's places · elsewhere) ([The Files space by Agents](#the-files-space-by-agents)) |
  | Installed apps | Look at apps; Operate apps; Any command; Propose commands and Notes ([Installed apps by Agents](#installed-apps-by-agents)) |
  | Tool shelf | Look at tools; Make and change tools; Switch off and remove tools; Give tools access (Allowed or Never) ([Tool shelf by Agents](#tool-shelf-by-agents)) |
  | Operations | Fire alarm; Checks; Updates and restarts; Workstation commands |
  | Followed (no area) | Run installs; Publish outside the Pipeline ([Hard switches](#hard-switches)) |
  | No area | Approve held calls and apply Proposals ([trust anchor](#the-trust-anchor)) |

- **Where each hand-written tool belongs:** a tool no Office action declares is offered unless its group is Never; one that drafts its own Proposal is ruled no further, so its group decides only whether it is offered:
  - Project settings: `propose_project`;
  - Initiative records: `create_initiative`; Task records: `create_task`;
  - Operations › Workstation commands: `run_workstation_command`;
  - Files space › Read files: `copy_to_worktree`; Files space › Write files: `save_to_files_space`;
  - Run installs: `run_environment_check`; Ideas › `capture_idea`; `post_link_card` and `show_office_status` in their own rows.
- **Waits and Roadmaps:**
  - `add_wait` and `remove_wait` are ruled by the group of the record that waits: Ideas for an Idea, Initiatives › Initiative records for an Initiative ([2.1.4](2.1.4-initiatives.md#office-actions-on-a-wait));
  - `create_roadmap`, `change_roadmap`, `archive_roadmap`, `restore_roadmap`, `add_to_roadmap` and `take_out_of_roadmap` are the group Initiatives › Roadmaps;
  - `capture_idea` with a Roadmap and waits is ruled by its own row alone, as the Idea it makes is new ([2.1.2](2.1.2-ideas-and-attachments.md#capturing-into-a-roadmap));
  - `list_roadmaps` and `read_roadmap` are reading tools in Core.
- **Routines** ([2.20](2.20-routines.md#who-may-do-what)):
  - `create_routine`, `change_routine`, `switch_routine` and `remove_routine` are the group Projects and settings › Routines; a call that makes a Routine publish on its own is ruled by Publishing settings too;
  - `run_routine_now` is in Work › Moving work;
  - `list_routines` and `read_routine` are reading tools in Core.
- **Experiments** ([2.21](2.21-experiments.md#who-may-do-what)):
  - `create_experiment`, `change_experiment`, `copy_experiment` and `remove_experiment` are the group Work › Experiments;
  - `start_experiment`, `pause_experiment`, `resume_experiment`, `stop_experiment` and `raise_experiment_budget` are in Work › Moving work, of which pausing, resuming and raising the budget aren't built yet;
  - `create_task_from_try` is in Work › Task records;
  - `list_experiments` and `read_experiment` are reading tools in Core.
- **Core** is loaded in every session from the start; it isn't an area and isn't one settable group:
  - the reading tools (`read_*`, `list_*`, `read_attachment`, `read_stage_history`, `read_threads`), `read_git_state` ([5.5 Git state by Office tools](5.5-git-and-isolation.md#git-state-by-office-tools)), `read_office_instructions`, `list_prompt_templates`, `read_prompt_template`, `read_repository`, `list_source_skills` and `read_skill_update` among them, and `list_files_spaces`, while reading a Files space's folders and files is its Read files group ([The Files space by Agents](#the-files-space-by-agents));
  - `consult`, `answer_consultation` in a Consultation, and `open_decision` where the Thread opens Decisions;
  - `answer_decision`, offered to everyone on a Decision waiting on the user in a Thread the user talks in, never on a Proposal, and on an approval only with Approve held calls and apply Proposals at Allowed ([A person's Office tools](#a-persons-office-tools));
  - `remember`, offered while the card's Shared memory is on, which is its setting ([2.2](2.2-people.md#shared-memory));
  - `capture_idea`, whose setting is its single row in Ideas;
  - the Caretaker's `query_database`, which changes nothing, so no setting rules it ([Reading the database](#reading-the-database));
  - the Thread's or the Stage's own job tools: for an Agent Stage `run_project_command`, `update_branch`, `choose_route`, `propose_bug_task` (in a Routine's Task `open_finding` instead, [2.20](2.20-routines.md#findings)) and the Stage's tools ([2.3.1](2.3.1-stages.md#an-agent-stages-office-tools)); for a planning Thread its planning tools, and `report_ci_failure_not_the_codes` before the start of a Task a failed CI run opened ([CI logs](#ci-logs)); for an Experiment's Thread `finish_try` and `end_tries` ([2.21](2.21-experiments.md#a-try)); for a chat `read_drawn_parts_instructions`, while its setting is On ([2.4.4](2.4.4-messages.md#answering-with-drawn-parts)).
- Reading and `consult` are always on; the rest of Core follows the settings above, or comes with its Thread or Stage.
- **Loading:** a session loads Core and its home's areas from the start, and each other area its Authority allows when the Agent loads it, on each engine as [5.4.1 Loading by area](5.4.1-engine-kinds.md#loading-by-area) says; a tool at Never is never offered.
- The Brief names each loaded area, and lists each other area with its allowed tools' names ([2.5](2.5-context-policy.md#the-brief)).

### Workstation commands

- The Operations row Workstation commands rules `run_workstation_command` ([5.5](5.5-git-and-isolation.md#the-workstation-command-tool)): Allowed, Consult _person_, Ask me or Never; no Proposal, as the tool runs.
- It covers installs outside the worktree done through The Office; Run installs ([Hard switches](#hard-switches)) is the Agent's own shell.
- Ask me and Consult hold the call on an approval card showing the Project, the exact command and why.
- **Domain rules, the floor no value lifts, answered with every reason before any approval is asked:**
  - root: `sudo`, `su`, `doas`, `pkexec` and `run0` as a command word anywhere in the line; anything needing root stays a command for the user to run;
  - system package managers: `apt`, `apt-get`, `aptitude`, `dpkg`, `yum`, `dnf`, `rpm`, `zypper`, `pacman`, `apk`, `snap` and `flatpak --system`;
  - `git push`;
  - a secret path, The Office's data folder, a Project's folder or The Office's `.env`, when the command names it.
- Download-and-run commands such as `curl … | sh` are allowed; the approval shows the exact text.
- **Accepted limit, as for the [no-bypass hook](#no-bypass):** the rules read the command's text, not what a script it downloads does; the user's approval of the exact text, Ask me by default, is the guard.

## Project settings by Agents

- **Change Project settings** is a group in Projects and settings, one of the [Hard switches](#hard-switches), holding one Office tool, `change_project_settings`, which changes a Project's everyday settings by the Project page's rules, in optional sections, at least one per call:
  - environment variables: plain variables, Variables to remove and Folders in front of PATH; Secret variables' values are ruled by Secret values, and each is named only;
  - install and Install inputs;
  - commands: add, change by key, remove; Before and After publishing are Publishing settings and refused here, set by `change_before_publishing_command` and `change_after_publishing_command`;
  - test targets: add, change by key or remove; Secret variables by name only, their values ruled by Secret values, a value already set kept;
  - Actions: add, change by key or remove; one marked Leaves the workstation is ruled by Publishing settings;
  - Pipeline for publishing a branch: the Pipeline and the Stages ticked by default ([2.1.1](2.1.1-projects.md#project-settings));
  - Android version: Newest installed or one installed on the workstation, by name ([2.13.1](2.13.1-android-emulator.md#the-android-version));
  - Run environment: On or Off, with no check of the base branch's `.devcontainer/` ([2.3.1](2.3.1-stages.md#script-stages-in-the-run-environment)).
- The sections apply in that order, Run environment last, each through the Projects method and Project setting change the Project page's save uses; a section refused leaves the ones before it applied, and the answer names them.
- Every refusal that needs no section applied is made by the tool's check before the call is held, and again on its repeat after Allow once, so no approval is spent on a call refused up front ([5.4.1 One ruling step](5.4.1-engine-kinds.md#one-ruling-step)).
- **The ruling, by section:** a call is ruled by the strictest of the groups its sections touch, from strictest to loosest Never, Proposal, Ask me, Consult _person_, Allowed:
  - a section's group is Change Project settings, except Secret variables' values, which Secret values rule, and an Action that leaves the workstation, which Publishing settings rule;
  - a section at Never is refused up front, naming it, and nothing is applied, held or drafted;
  - Allowed applies it at once with no card; Consult _person_ and Ask me hold it on one approval card listing every change; Proposal drafts one Proposal with every section's fields ([Authority](#authority)).
- **Secret values on a card:** a Secret value is shown by name only, on an approval card, on a Proposal and on its card, and is not kept readable once the Proposal is applied or declined.
- **Who gets it:** every Thread the user talks to the person in, a chat included, and their Agent Stages, unless the setting is Never ([2.2](2.2-people.md#setting-a-project-up)); a Stage's list never adds a tool the person's Authority doesn't give.
- In a Consultation, a held call is put as [A Consultation's permissions](#a-consultations-permissions) says.
- **Settings outside the group, each an Office action sharing its route's handler:**
  - Publishing settings: `change_publishing_mode`, `change_before_publishing_command`, `change_after_publishing_command`, `change_delete_merged_branches`, `change_ask_when_not_reported_met`, `change_issue_settings` and `change_ci_failure_settings` ([2.1.1](2.1.1-projects.md#ci-failure-tasks)), capped ([The user's alone](#the-users-alone));
  - Secret values: `change_server_values` given a secret value, besides the group of its own ([the trust anchor](#the-trust-anchor));
  - Project settings: the other settings ([The user's alone](#the-users-alone), "Not the user's alone");
  - Routines: `create_routine`, `change_routine`, `switch_routine` and `remove_routine` ([Tool areas](#tool-areas)).
- `propose_project_commands`, `propose_test_targets` and `propose_actions` are retired: their sections of `change_project_settings` draft the same changes as one Proposal wherever its group rules Proposal; Proposals of their kinds that are open still apply ([5.4.1](5.4.1-engine-kinds.md#office-actions)).
- **The record:** every change of a Project's commands, test targets, Actions, Routines, environment, Pipeline for publishing a branch, Android version, Run environment or CI failure settings is kept as a Project setting change, in the same transaction as the change, by the Project page's saves, an applied Proposal and an Agent's call alike.
  - It holds the Project, the setting, a short summary naming what changed by name only (never a Secret variable's value), who made it and when.
  - Who made it is a user; a Proposal a user applied, with the person who proposed it; or a person by Role, name and title, with the Task (none from a chat), the user who asked beside them and, for a call held at Ask me or Consult _person_, the user who allowed it, as History names them ([2.1.3](2.1.3-tasks.md#history)).
  - The "Set up the run environment" Task's Done turning Run environment On ([2.1.3](2.1.3-tasks.md#setting-up-the-run-environment)) records nothing.
  - It is kept with the Project and removed with it.
  - `GET /api/projects/:id/setting-changes` answers the newest ([Defaults](#project-setting-changes-listed)), which the Project page's Recent activity lists ([project-page.md](screens/project-page.md#recent-activity-tile)).

## Publish a branch by Agents

- **`publish_branch`** is a single tool in the Work area, an Office action that does what the [Publish a branch window](screens/publish-a-branch.md) does, through the same service operation ([2.1.3](2.1.3-tasks.md#publish-a-branch-tasks)): it makes a Publish a branch Task for a Project's source and target branch and starts it.
- Its input is the window's: the Project, the source branch, the target branch, Open pull request or Merge, Squash into one commit or Keep the commits, the commit message for Squash, and the Stages to run (the Project's own ticks when left out).
- Its default Authority is **Ask me** on every preset but the Reviewer, which has Never ([Authority by role](#authority-by-role)): the Task starts only once the user approves the call on its card, which lists the source, the target, what to do, how the commits go and the Stages left unticked ([Authority](#authority)).
  - A Role card may set it to Allowed, Consult _person_ or Never instead.
- A call is refused up front, before it is held, for what the window refuses ([5.5](5.5-git-and-isolation.md#a-publish-a-branch-tasks-source-branch)), so no approval is spent on it ([5.4.1 One ruling step](5.4.1-engine-kinds.md#one-ruling-step)).
- Pushing and merging are done by the Task's Publish Stage, by The Office's own git code, so the call never gives the Agent a credential ([2.3.4](2.3.4-publish.md#a-publish-a-branch-tasks-publish)).
- It is a Task The Office starts for the user's branch, not publishing outside the Pipeline ([Hard switches](#hard-switches)), so that Hard switch doesn't rule it.

## Git state by Agents

- Reading git state is Core: `read_git_state` is offered to every session ([Tool areas](#tool-areas)).
- Five Office actions change it, in two rows of the Work area, each one value with no own and others' pair:
  - **Branches and worktrees** (`release_worktree`, `fast_forward_branch`, `detach_office_clone`): Allowed, Consult _person_, Ask me or Never; no Proposal, as the tools act on state that moves, and a Proposal applied later would act on what is there then;
  - **Discard uncommitted changes** (`discard_task_changes`, `discard_clone_changes`): Ask me or Never, under [the destructive cap](#the-destructive-cap).
- The rows' defaults are in [Authority by role](#authority-by-role); git state changes only where a user sets them on a Role card.
- The operations, their inputs and their rules are in [5.5 Git state by Office tools](5.5-git-and-isolation.md#git-state-by-office-tools); each rule is a domain rule, a refusal for every setting, Allowed included.
- Each call is refused by the tool's own check before it is held, and again on its repeat after Allow once, so no approval is spent on a call refused up front ([5.4.1 One ruling step](5.4.1-engine-kinds.md#one-ruling-step)); the operation judges a third time as it runs.
- An approval card lists the call's own lines above its input ([2.4.2](2.4.2-decisions.md#proposals-and-approvals); the lines are in [5.5 Git-state operations](5.5-git-and-isolation.md#git-state-operations)).
- Auto mode doesn't answer the approval: a held call always reaches the user ([2.1.5](2.1.5-planning-and-start.md#decisions-in-auto-mode)).
- **The record:** every operation is kept with who made it, who asked and allowed it, as History names them ([2.1.3](2.1.3-tasks.md#history)), and why ([5.5 The record of git-state operations](5.5-git-and-isolation.md#the-record-of-git-state-operations)).

## The library by Agents

- The library's Office actions share their routes' handlers and are ruled by the Authority group of their area:
  - Skills: `write_skill`, `edit_skill`, `install_skill`, `update_skill`, `change_skill_state`, `change_skill_everyone`, `change_skill_roles`, `delete_skill`;
  - MCP servers: add, change, turn on or off, assign to Roles and remove;
  - Pipelines and Stage templates: `add_library_pipeline`, `copy_library_pipeline`, `change_library_pipeline`, `delete_library_pipeline`, `add_stage_template`, `change_stage_template`, `apply_stage_template`, `delete_stage_template`;
  - Prompt templates: `save_prompt_template`, `reset_prompt_template`.
- A Pipeline's or Stage template's version is fingerprinted whole, a setting's by its value: a Proposal is Out of date once its record changed since the draft.
- A call that sets an MCP server's secret Server value is also ruled by Secret values, and the stricter setting wins: never Allowed or Consult a person but on the Caretaker's card, shown by name only.
- Turning an MCP server on runs its review as the call is made: the Proposal lists the reviewed tools, its fingerprint is the review's digest, and applying is refused once the server changed since.
- A newly assigned MCP tool still starts at Consult ([MCP tools](#mcp-tools)).
- While its rows are at their default, the Caretaker is offered only some of these tools ([2.2](2.2-people.md#caretaker)).
- A Proposal of a Pipeline or Stage template action opens the editor with **Edit before applying** ([2.4.2](2.4.2-decisions.md#proposals-and-approvals)); open Proposals of the retired `skill`, `skill-install`, `skill-update`, `pipeline`, `project-pipeline`, `stage-template` and prompt template kinds still apply.

## The Files space by Agents

- The Files space area holds two groups, which tools each holds being [2.17 The Files space's Office tools](2.17-files-space.md#the-files-spaces-office-tools):
  - **Read files:** listing a folder and the bin, searching by name, reading a file, copying into a Task's worktree, and a Rescan; Allowed, Consult _person_, Ask me or Never, one value;
  - **Write files:** writing, saving from the worktree, making a folder, moving, renaming, copying, deleting into the bin, restoring from it, and renaming a Files space; Allowed, Consult _person_, Ask me, Proposal or Never, with one value in the work's places and one elsewhere.
- **The work's places** take the place of own work in this group: a write is ruled by the value of the place it writes, a move or a copy by the stricter of its source's and its target's ([2.17 The work's places](2.17-files-space.md#the-works-places)).
- Only a user's link widens the work's places, so an Agent never widens its own reach by linking a folder.
- `copy_to_worktree` is offered only where the session's permission profile edits the worktree, and neither it nor `save_to_files_space` in a Thread with no Task's worktree ([2.17 Threads that write](2.17-files-space.md#threads-that-write)).
- Deleting into the bin isn't under [the destructive cap](#the-destructive-cap): the bin keeps what goes there, and its call gives the change tag it read, so it never bins a file another writer just changed unseen ([2.17 Two writers on one file](2.17-files-space.md#two-writers-on-one-file)).
- Adding and removing a Files space, its storage, root folder and credentials, emptying a bin and deleting from it for good are [the user's alone](#the-users-alone).
- **The hook** refuses every local-disk Files space's root folder, and all below it, to every session's file tools and shell, read and write alike, as it refuses The Office's own data: only the Caretaker with Allow changes on reaches it ([No bypass](#no-bypass)).
  - So every change to a Files space goes through its bin, its index, the name rule and Authority.
  - The default root folders are under The Office's data already; a named one is added to the refused paths as it is saved.
- No Files space is mounted into a run environment or a test instance, and no storage credential reaches a session ([Secrets](#secrets), [2.17 Reaching a Files space from a worktree](2.17-files-space.md#reaching-a-files-space-from-a-worktree)).
- The defaults are in [Authority by role](#authority-by-role).

## Installed apps by Agents

- What an Agent does on an Installed app ([2.18](2.18-installed-apps.md)) is ruled twice: by the app's own permissions, which the user sets on the app, and by the person's Authority; the stricter wins, by the table in [2.18 With Authority](2.18-installed-apps.md#with-authority).
- The Installed apps area holds four groups:
  - **Look at apps:** `list_installed_apps`, `read_installed_app`, `read_installed_app_status`, `read_installed_app_logs`;
  - **Operate apps:** `restart_installed_app`, `back_up_installed_app`, `update_installed_app`;
  - **Any command:** `run_command_on_server`, for an app with Full access alone;
  - **Propose commands and Notes:** `propose_installed_app_commands`, `propose_installed_app_notes`; Proposal or Never, on the Caretaker's card too; any other value a card holds reads as Proposal.
- The first three take Allowed, Consult _person_, Ask me or Never; no Proposal, as the tools run.
- `list_installed_apps` and `read_installed_app` are in this area, not in Core, and leave out every app at Nothing.
- **Domain rules, the floor no value lifts:** an app's permission at Off refuses; skipping the backup before a Production update always asks the user; an operation without a command, or whose command the Server doesn't have yet, doesn't run.
- **The app's permissions bind everyone,** the Caretaker with Allow changes on included, and no Authority setting widens them.
- The Server refuses what The Office should never ask, as a second check ([2.18 On the Server](2.18-installed-apps.md#on-the-server)).
- What a Server prints is untrusted input, given to an Agent as data, masked ([2.18 Masking](2.18-installed-apps.md#masking)).
- The defaults are in [Authority by role](#authority-by-role).

## Tool shelf by Agents

- What an Agent does on the [Tool shelf](2.19-tool-shelf.md) is ruled by the person's Authority; what a tool itself does, by the tool's own access, which the users give ([2.19 Authority and tools](2.19-tool-shelf.md#authority-and-tools)).
- The Tool shelf area holds four groups: **Look at tools**, **Make and change tools**, **Switch off and remove tools** and **Give tools access**; 2.19 lists each one's Office tools.
- **Give tools access** takes Never or Allowed alone, and is Never on every card, the Caretaker's too, until a user sets it: a person at Allowed gives a tool what their own card has at Allowed, never to a version they made ([2.19 A person who gives access](2.19-tool-shelf.md#a-person-who-gives-access)). **No Office tool sets it,** the Caretaker's with Change Roles at Allowed among them, and no Proposal holds it: a user sets it by hand on the card, or a person could let themselves in.
- `list_shelf_tools` and the `read_shelf_tool…` tools are in this area, not in Core.
- No Office tool opens, runs or calls a tool, or gives an Agent its saved data.
- An Agent reads a tool's record, with its background runs' errors and logs, through `read_shelf_tool_record`; they are the tool's words, given as data and not instructions.
- A version a person makes waits for the user, unless that person may do themselves everything the tool can do ([2.19 A version that waits for you](2.19-tool-shelf.md#a-version-that-waits-for-you)).
- **The home network is access of its own,** Off until the user allows it for that tool. A version that may reach it waits, unless its maker runs any command in the Thread they make it in, which no chat does but the Caretaker's with Allow changes on ([2.19 The home network](2.19-tool-shelf.md#the-home-network)).
- A person who goes back to a version that reads an older shape of the saved data leaves it waiting: the user picks the data ([2.19 Going back](2.19-tool-shelf.md#going-back)).
- **What a tool holds is no secret from Agents:** its code can log or send its saved data and whatever else it may read, and an Agent reads its log ([2.19 Authority and tools](2.19-tool-shelf.md#authority-and-tools)).
- No Stage and no Consultation makes or changes a tool ([2.19 Making and changing a tool](2.19-tool-shelf.md#making-and-changing-a-tool)).
- What a tool writes in an Idea or a Task is untrusted, given to an Agent as data ([2.19 Creating Ideas and Tasks](2.19-tool-shelf.md#creating-ideas-and-tasks)).
- The defaults are in [Authority by role](#authority-by-role).

### A Thread a tool started

- A tool allowed to [ask people](2.19.1-tool-access.md#asking-a-person) opens a Thread with one, who works there with their own Office tools and their whole Authority, but for what is [off limits to every tool](2.19.1-tool-access.md#off-limits-to-every-tool).
- **The Office enforces it on the Thread, before the card is read:** the [one ruling step](5.4.1-engine-kinds.md#one-ruling-step) refuses a call that is off limits, whatever the person's Authority says, the Caretaker's Allowed among it, and drafts no Proposal for it. It isn't asked of the Agent.
- `run_workstation_command` and `run_command_on_server` wait on the user's approval there, even at Allowed on the card, as The Office can't tell what a command line does.
- It holds for as long as the Thread does, after a user writes in it too, and for each Consultation called from it.
- Each Office action declares whether it is off limits to tools; one that declares nothing is refused there.

## No bypass

- Agents change Office state only through Office tools.
- A local-disk Files space's folder is refused to sessions as The Office's own data is ([The Files space by Agents](#the-files-space-by-agents)).
- **The boundary is sign-in and the credentials kept from sessions**, which close the API and the database to Agents:
  - every `/api` request and every WebSocket needs a signed-in device, from `localhost` too ([2.10](2.10-users-and-signing-in.md#what-every-request-needs)); an Agent has no sign-in token, browser profiles are secret paths, and tokens are stored only as hashes;
  - every session's environment is stripped of The Office's own variables, `DATABASE_URL` among them, and of the engine's and the container runtime's;
  - The Office's `.env`, `identity/` and the engines' folder are refused to everyone, and the rest of The Office's data to every session but the Caretaker's with Allow changes on ([Secrets](#secrets));
  - the Codex `office` MCP server sits behind a per-session bearer token that is in no environment, and the `-p` hook's token reaches only its own session's hook, which judges by that session's rules.
- **The hook rule** is a clear refusal on top of the boundary, not the boundary itself: `office-reach-commands`, in the `PreToolUse` hook beside the container runtime rule.
- It refuses a shell command whose words name the running Office's address on loopback (`localhost`, `127.0.0.0/8`, `::1` or `0.0.0.0`) together with the exact port the service listens on.
- It refuses one whose words name the running Office's database: its full `DATABASE_URL`, or its database name together with its exact host and port, as the service's `DATABASE_URL` has them.
- A command naming the database with no host or port isn't matched: the stripped credentials are the boundary, and a bare name could be the dev instance's database.
- It never matches a default port or a host name alone: The Office is also a Project, and its dev service, its service start check (port 4392) and its run environment's own Postgres are never refused.
- It leaves out the public address and the host's name, as matching them is fragile and the reverse proxy needs a sign-in anyway.
- `/api/health` is allowed: it reads only whether the database is up and whether this is a test instance.
- It judges the session's own shell, on the host; a command run in the Task's run environment (`run_project_command`) isn't matched, as loopback there is the run environment's own.
- The refusal reads: "Not allowed: this reaches The Office's own <API | database>. Change Office state with your Office tools; load an area with <how>."
- **Accepted limit,** as for the container runtime: the hook sees the command, not what it runs, so an npm script that calls the API isn't seen.
- It binds every session, the Caretaker's with Allow changes on included, which narrows nothing real, as that Caretaker can neither sign in nor read the database's password.
- **The accepted remainder:** the Caretaker with Allow changes on still edits files in The Office's data folder (the skills library, a Task's worktree) and in a local-disk Files space's folder, past its bin and index, its reach by design, which the threat model accepts.

## Other refusals

- They are immediate, with a reason the Agent reads ("Not allowed for a Reviewer: editing files. Open a Decision if you need it."), logged on the Thread.

## The knowledge base

- The knowledge base is this spec, `docs/spec/` with its index `docs/spec/README.md`, and the [glossary](../../GLOSSARY.md) it links to.
- A release carries it at the checkout's paths, so the direct install's release folder and the Compose image (`/opt/the-office/docs/spec/`) hold it; a checkout's is the checkout's own.
- The service finds it from its own install, as it finds the web app, with no setting; an install without it logs that once and goes on, its Briefs not naming it ([2.5](2.5-context-policy.md#the-brief)).
- Every session, on every engine, reads it where it is on the host, never in a Task's run environment, and never changes it: the hook allows Read, Grep, Glob and LSP there and refuses an edit or a command writing there.

## Reading records

- Everyone also reads their session's skills folder, the [knowledge base](#the-knowledge-base), the engine's output of their own background commands and their session's saved tool results ([Secrets](#secrets)), and uses the Office tools.
- Every session, Agent Stages included, can read every record with the Office tools: Projects, people, Tasks, Ideas, Initiatives, the links between them and all their Attachments, each by what it holds (`read_attachment`).
- Every session also reads the Pipelines, office-wide and Project Pipelines, all or one by its id (`list_pipelines`), and the Stage templates (`list_stage_templates`), each Stage whole: its brief, duty, session, budget and routes.
- `read_attachment` reads a text file, a document among them, and a PDF's text by numbered lines, in slices, a search for a phrase, and a line too long for one answer read on from a character.
- It gives an image as a picture on an engine that shows pictures (Claude Code), up to the size its answer passes, else in words saying why it isn't shown.
- It unzips a zip (by its media type or a `.zip` name) as it reads it, in memory, never to disk: the files it holds by path and size, read as lines are, and one of them, by its path (`entry`), as that file would be read as an Attachment of its own, up to 50 MB unpacked; a zip in a zip, an encrypted file or a broken zip isn't read.
- It gives any other file by its name, kind and size, saying it can't be read, and a link by its address.
- Every Thread the user talks to a person in ([A person's Office tools](#a-persons-office-tools)), and every Agent Stage, also read a Task's Stage history, from its Stage run records and, for one Agent Stage's run, its Stage Thread's messages, from The Office's log alone ([2.4.6](2.4.6-reading-records.md)).
- Every Thread the user talks to a person in also reads the Threads' messages with `read_threads`, from The Office's log alone; an Agent Stage doesn't.

## A person's Office tools

- Whoever the user talks to is the same person wherever they talk: each person has one set of Office tools, the same in every Thread the user talks to them in.
- Those Threads are their chat, their Thread on a Task, the Planner's Planning Thread, an Initiative's shaping and planning Threads, and a Consultation ([2.4.1](2.4.1-threads.md#what-each-thread-adds)).
- **The set comes from their Authority alone:** every Office tool it doesn't set at Never, loaded by area ([Tool areas](#tool-areas)), each call ruled by its setting ([Authority](#authority)).
- **Duties don't grant tools:** a duty says who does a job and who is asked first, never which Office tools a person has ([2.2](2.2-people.md#duty)).
- Everyone:
  - reads every record and Attachment, a Task's Stage history and the Threads (`read_stage_history`, `read_threads`; [Reading records](#reading-records));
  - calls someone (`consult`) when the user asks, or their Authority holds a call on that person's approval ([2.2](2.2-people.md#calls)).
- `answer_decision`, in [Core](#tool-areas), answers a Decision waiting on the user for them when the user asks, in a Thread the user talks in, never a Proposal, and an approval of a held call only as [the trust anchor](#the-trust-anchor) says ([2.4.2](2.4.2-decisions.md)).
- The holder of Default person to talk to points to whoever plans rather than creating a Task, and redirects with a Link card ([2.2](2.2-people.md#office-manager)).
- The Caretaker's Authority starts at Allowed on every row but Propose commands and Notes, at Proposal ([2.2](2.2-people.md#caretaker)).
- None of these changes a file: a record and a Proposal aren't file changes, so a read-only Thread stays read-only with them.
- The one tool that changes the workstation is `run_workstation_command`: The Office runs the command and records it, never the Thread's own shell ([Workstation commands](#workstation-commands)).
- No Thread gains file edits or changing commands from them; the Caretaker's [Allow changes](#the-caretaker-with-allow-changes-on) stays the one exception.
- A card the tools post (an Idea's card, a Link card, the Office status) is logged in whichever Thread the user talks in, never in a Stage's Thread.
- A Task created or an Idea captured in a person's Thread on a Task is found while working on that Task, unless the person or the user says otherwise ([2.1.3](2.1.3-tasks.md#found-while-working-on); [Defaults](#what-a-record-made-in-a-thread-links-to)).
- Each kind of Thread adds only its own tools to the set ([2.4.1](2.4.1-threads.md#what-each-thread-adds)).
- **An Agent Stage** works with its Stage's tools, as [2.3.1 An Agent Stage's Office tools](2.3.1-stages.md#an-agent-stages-office-tools) says.

## A Consultation's permissions

- A Consultation works with its callee's own permissions, never the caller's, so a read-only Thread can't get a change made by calling someone.
- Its session is the Consultant's own, built from them alone: their Role card's permission profile and Authority, Hard switches and MCP tool settings among it, and their [Office tools](#a-persons-office-tools) but `answer_decision`, `run_command_on_server` and those that make or change a tool on the Tool shelf, or give one access ([Tool shelf by Agents](#tool-shelf-by-agents)), with `answer_consultation` for their answer.
- It opens no Decision of its own, and calls someone only while the chain of calls allows one more ([2.2](2.2-people.md#chains-of-calls)).
- A call it holds is still put, as [2.4.3 The callee's own permissions](2.4.3-consultations.md#the-callees-own-permissions) says.
- It only reads, as its home does (a Task's worktree and the other Projects' base branches on a Task, every Project's base branch in a chat), with no `change_role_card`, no Allow changes and no write access, so all a call can set up is a record, a Proposal the user applies, a Project setting the Consultant's Change Project settings allows ([Project settings by Agents](#project-settings-by-agents)), or the one exception below.
- A Stage that can write lends none of it to its callee.
- A Consultant's `run_workstation_command` is not a write of the Thread: The Office runs the command and records it, as their Workstation commands authority rules it.

### The one exception: the run environment definition

- In a Consultation on a Task, a Consultant whose Role card has the Run environment capability ([2.2](2.2-people.md)) writes the run environment definition with `write_run_environment_definition`, as an Agent Stage does ([5.5](5.5-git-and-isolation.md#writing-the-run-environment-definition)).
- No other write is lent to a Consultation, and a chat, a Planning Thread or a Consultation off a Task never gets the tool.
- The Office checks the definition, writes `.devcontainer/` into the Task's worktree, and commits only `.devcontainer/` on the Task's branch, "Run environment definition, by <name> (<Role>)"; nothing else staged or unstaged goes into the commit or changes.
- It refuses, writing nothing:
  - when `.devcontainer/` has changes not committed yet;
  - while a Stage of the Task runs other than the one whose Stage Thread waits on the Consultation, a Gate's or a Script Stage's run counting.
- The commit becomes the asking Stage run's expected head, so the Stage resumes on it rather than asking about a moved branch ([2.3.1](2.3.1-stages.md#a-branch-moved-outside-the-office)).
- The asking Thread logs The Office's line "Run environment definition, by <name> (<Role>): commit <short commit>, <paths>.", which the Stage history shows.

## Chats only read

- A chat session reads every Project's base branch, searches the web and uses its person's [Office tools](#a-persons-office-tools).
- A Thread on an Initiative with a Pipeline reads its Initiative's branch in the Projects it spans instead ([2.4.1](2.4.1-threads.md)).
- No edits, read-only commands only, though a language server its LSP calls start may run Project code.
- The one exception is a Caretaker Thread with Allow changes on ([2.4.1](2.4.1-threads.md)).
- A chat still changes the workstation through `run_workstation_command`, which The Office runs and records ([Workstation commands](#workstation-commands)).
- Reading only covers the workstation's files and commands: a chat writes the Files spaces through Office tools, as its person's Write files allows, every write there ruled as elsewhere ([2.17 Threads that write](2.17-files-space.md#threads-that-write)).
- The Caretaker's Authority rules its Office tools the same with Allow changes on or off, `run_workstation_command` among them, which at Allowed, its default, runs without asking ([2.2](2.2-people.md#caretaker)).
- The Caretaker's chat reads The Office's database with Allow changes on or off, through `query_database` alone ([Reading the database](#reading-the-database)).

## Reading the database

- `query_database` is the Caretaker's alone, in every Thread, Allow changes on or off: diagnosing The Office and questions about its records need no change switched on.
- With no argument it lists the tables it may read; with `table`, that table's columns and types; with `sql`, it runs that one query.
- Only a query runs: it is sent as a subquery over Postgres's extended protocol, so a second statement, and anything but a SELECT, WITH, VALUES or TABLE, is refused by Postgres itself.
- Each query runs on a connection of its own, opened for it and closed after, never one of the pool's: what outlives a transaction, such as a session's advisory lock, ends with it instead of holding The Office's own locks.
- It runs in a read-only transaction, always rolled back, with a statement timeout ([Defaults](#reading-the-database-1)).
- Before Postgres plans it, its text is checked for a call of a refused function (below), past comments and inside string constants too, and for a name written with Unicode escapes (`U&"…"`): planning already runs the functions it folds, and the plan doesn't show a LIMIT's or an OFFSET's expression.
- Before it runs, its plan (`EXPLAIN (VERBOSE)`) is checked, and the query is refused, with every reason, when the plan:
  - writes or locks rows (a data-modifying CTE, `FOR UPDATE`);
  - reads a table outside the `public` schema, or one of the excluded tables;
  - calls a function outside `pg_catalog`, one the database grants no one but its superusers (a Compose install's database user is one), or one whose effect outlives the read or reaches past it: advisory locks, settings, signals to other sessions, notifications, sleeping, files and large objects, and the functions that run SQL of their own (the `*_to_xml` family, `dblink`).
- **The excluded tables are excluded whole:** those holding a secret or a credential (users and their sign-ins, authenticators, passkeys and recovery codes, the sign-in providers' and GitHub's secrets, the Files spaces' credentials and uploads, adb keys, engines, MCP servers and Server values); Projects, their environment checks and test targets, whose settings keep Secret variables' values; and Servers, Installed apps, their record and the chats that propose their commands, as no Agent sees a Server's address, port, account or host key, or a Text to hide ([2.18 Office tools](2.18-installed-apps.md#office-tools)).
- The tables of a Shelf tool's saved data and its copies are excluded whole too, as no Office tool gives an Agent that data ([Tool shelf by Agents](#tool-shelf-by-agents)).
- An Experiment's final checks have a table of their own, excluded whole too ([2.21](2.21-experiments.md#how-it-stays-hidden)).
- A Decision or a Proposal on an Installed app keeps its commands as the user reads them, and its table stays readable, so the answer shows `[hidden]` for every Server's address and every Installed app's accounts and Texts to hide.
- A test fails on a new column that looks like a secret's (`secret`, `client_secret`, or holding `token`, `private_key`, `api_key`, `credential`, `recovery` or `password`) in a readable table, but for a short list of token counts.
- The answer gives the rows under their columns, each long value cut, and says when the query had more rows than it gives.

## The Caretaker with Allow changes on

- It works on the whole workstation: its working folder is the user's home folder.
- It reads and edits anywhere (The Office's data folder, `.git`, `.claude` and `.mcp.json` included) and runs any command, `git push` too.
- Only the secrets refusal still holds, for reads and changes alike.
- The no-bypass hook rule binds it too; its edits in The Office's data folder are the accepted remainder ([No bypass](#no-bypass)).
- The fire alarm still holds every call: it is the user's stop.
- With it off, the Caretaker is refused as any chat is.

## Secrets

- The hook refuses reads, by file tools or in command text, of: `~/.ssh`; `~/.config/gh`; `~/.aws`; browser profiles (where each lives is the platform layer's); the Office identity's folder, `<office-data>/identity/`, which holds its ssh key; the database credentials (The Office's `.env`); and the Claude credentials.
- The Claude credentials are `~/.claude/.credentials.json` and each Claude Code engine's account folder in the Office data, `<office-data>/engines/`.
- A token pasted for an engine is written there as the folder's credentials file, sits in no environment, and is refused to Agents as the folder is.
- The engines' folder stays secret but for each engine's session transcripts, `<office-data>/engines/<id>/projects/`, which the Caretaker's Threads read, raw and nothing hidden, with Allow changes on or off.
- That is an allow-list: the account files (`.credentials.json`, `.claude.json`, `settings.json`) and whatever else Claude Code keeps there stay refused, as do the engines' folder and an engine's folder named whole and a `..` path out of `projects/`.
- A Claude Code session, its Sub-agents included, also reads its own saved tool results, the outputs too large for its context, in `<office-data>/engines/<id>/projects/<working folder's name>/<session id>/tool-results/`, with the file tools and in commands; Edit, Write and a command's redirected output stay refused there, as does another session's folder.
- The API engine's conversation files, `<office-data>/sessions/<id>/conversation.json`, stay refused.
- The list is kept apart from The Office's own files: every session but the Caretaker's with Allow changes on is refused The Office's own data as well; that one is refused the secrets only, and the Caretaker's read-only Thread reads the engines' transcripts besides.
- A `.env` inside the worktree stays readable.
- The clones of Projects added by Repository URL, in `<office-data>/repositories/`, are left out of The Office's own data, so a cloned Project's folder reads as a path-added one's does.
- **Storage credentials:** a Files space's S3 secret access key or SMB password is kept in the database, never in a file, an environment or a command line, so the hook has no path to refuse and the boundary that closes the database to sessions keeps it ([No bypass](#no-bypass)).
  - Only the storage adapter in the service reads it; no Office tool sets or returns it, and an Agent reads a Files space's record with each credential as set or not set ([2.17 Storage credentials](2.17-files-space.md#storage-credentials)).
  - Wherever it could show, in kept and shown output, Thread messages, logs, telemetry and a storage's error, it shows as `[secret <Files space name> <field>]`, as a Secret variable does ([Secret variables](#secret-variables)).
- **A tool's secrets:** what a user types for a tool on the Tool shelf is kept as a storage credential is, in a table no Agent reads, and shows as `[secret <name>]`. Only The Office reads it, as a request leaves for the one site it is for; neither the tool nor an Agent ever sees it ([2.19.1 Secrets](2.19.1-tool-access.md#secrets)).
- **Server keys:** the private keys that sign in to Servers are in `<office-data>/server-keys/`, refused to every session as the Office identity's folder is; no Office tool returns one ([2.18 Keys](2.18-installed-apps.md#keys)).
- **An Experiment's final check:** its data folder and its kept output are refused to every session, the Caretaker's with Allow changes on included ([2.21](2.21-experiments.md#how-it-stays-hidden)).

## Owner-only files

- An owner-only file or folder is readable and writable by the user The Office runs as alone; it keeps the secrets from the computer's other users, not from that user's own programs, which the hook's refusals are for ([Secrets](#secrets)).
- It is a file's mode: `0600` for a file, `0700` for a folder.
- A file is restricted while still empty, before its secret is written; one written beside and renamed into place keeps the restriction.
- Owner-only are the Office identity's folder and its key, the Server keys' folder and its keys, each engine's folder (`<office-data>/engines/<id>/`, its account, sign-in, API key and transcripts), the Gemini CLI's session homes and their settings, the sessions' folders (`<office-data>/sessions/`: MCP configs, channel files, conversations), the link key of Build to install and the telemetry setting.
- The rest of the Office data directory keeps the access list it inherits: worktrees and what run environments mount are read by Docker Desktop, which runs as the user and reads an owner-only folder as well.
- Each start makes the engines' and the sessions' folders owner-only, made when missing, and the telemetry setting, so what an earlier release left to the data directory's access list is restricted too; a folder already owner-only is left as it is.

## Secret variables

- A Project's Secret variables ([5.5](5.5-git-and-isolation.md#secret-variables)) reach its commands, its Tasks' sessions and its run environments' install, never a command line, an image layer or the web.
- They are hidden as `[secret NAME]` in the output The Office keeps and shows and in a Thread's messages.
- This guards against mistakes, not a hostile Agent: an Agent can use a value, and one that prints it reads it in the tool's result.

## Test instances

- A test instance ([2.12](2.12-test-instances.md#safety)) runs the Project's code from an Initiative's branch, which an Agent wrote, so it is kept from everything real.
- It gets only its test target's own variables, test values, never the Project's environment or Secret variables, and never The Office's own environment.
- Nothing from the host is mounted into it but its checkout: no Docker socket, no `identity/`, `engines/` or `repositories/`, no worktree, no Files space.
- So a test instance of The Office starts empty, with its own Postgres and its own data directory, and holds no real Project, credential or engine; its one chat is the made [sample chat](2.12-test-instances.md#the-sample-chat).
- **Second layer, `OFFICE_TEST_INSTANCE=true`:** The Office sets it in every test instance, and a service started with it refuses, on the server:
  - pushing a branch or a commit, before each push in Projects' publishing, so its Publish fails in those words;
  - opening, merging and closing a pull request, in Projects where each is asked of the code host;
  - starting or resuming an engine session, and reading an engine's usage windows, in Engine, so no session runs, no model is called and no account is reached;
  - starting an Action, in Actions ([2.15](2.15-actions.md#in-a-test-instance-of-the-office));
  - making a Routine's run, in Routines ([2.20](2.20-routines.md#a-due-run));
  - starting an Experiment, in Experiments ([2.21](2.21-experiments.md#the-start));
  - connecting to a Server, in Installed apps ([2.18](2.18-installed-apps.md#who-may-do-what));
  - a tool's reading of an Installed app, in Shelf tools ([2.19.1](2.19.1-tool-access.md#in-a-test-instance));
  - a tool's question to a person, in Shelf tools, and its Start ([2.19.1](2.19.1-tool-access.md#in-a-test-instance));
  - starting an Android emulator, in Devices ([2.13.1](2.13.1-android-emulator.md#in-a-test-instance-of-the-office));
  - saving a local-disk Files space whose root folder is outside its own data directory, in the Files space ([2.17 Test instances](2.17-files-space.md#test-instances)).
- Each refusal names `OFFICE_TEST_INSTANCE` ("A test instance of The Office (OFFICE_TEST_INSTANCE) doesn't push."), and each is proven by a test.
  - Projects refuses with `TestInstanceRefused`, answered `409` over HTTP; Engine with `EngineRefused`, before a session starts or resumes and before a usage window check; the Files space with `FilesSpaceRefused`, answered `422` beside the local folder's other reasons.
- `/api/health` answers `{ "database", "testInstance" }`, so the web knows without a sign-in.
- Its UI shows the [Test instance banner](screens/shell.md#test-instance-banner) on every page, Sign in included.

## Connected devices

- Connecting a device ([2.13](2.13-connected-devices.md)) needs a signed-in session in the browser, as every request does ([2.10](2.10-users-and-signing-in.md#what-every-request-needs)); the relay's WebSocket is the signed-in one.
- Over USB, the browser's own device picker asks the user which device to connect, so a page can't reach a device the user didn't pick.
- A device is reachable only from the run environment it is connected to: the Office device helper listens inside the container, and no port is published.
- A Project device is held by one environment at a time and is reached only by the environment holding it ([2.13](2.13-connected-devices.md#one-environment-at-a-time)).
- A Project device's own address, its Address and Port settings, is never shown to Agents ([2.13](2.13-connected-devices.md#a-projects-device)); a lent phone's adb serial, `<address>:<port>`, is still shown, as it is how the Task's commands reach it ([2.13](2.13-connected-devices.md#what-agents-see)).
- An Agent lends no device over USB and launches no Install on a device onto one: the browser relays USB, so the refusal tells it the user lends the device from the Task page.
- The helper is mounted read-only, so a command in the run environment can't change it.
- It runs as the checks' user; only its serial mode runs as the container's root, to make the serial path, and it hands the pseudo-terminal to the checks' user (mode 0660), so the Project's commands never need root to reach the board.
- The Project's adb key is kept as Secret variables are, and never sent to the web, logged or put in a Handover note.
- A Project device pairs and connects with that same key, the one The Office keeps for the Project ([2.13](2.13-connected-devices.md#the-adb-key)); no other key is made or kept for it.
- A pairing code for wireless debugging is used once and never kept: it goes only to `adb pair`'s standard input in the run environment, never into a record, a log, a response, a web event, a command line, a variable or a frame to the helper.
- A phone over wireless debugging is reached by adb in the run environment alone, over its own network ([2.13](2.13-connected-devices.md#the-run-environments-network)); no port is published for it.
- The address typed for it is refused when the run environment can't reach a phone there ([2.13](2.13-connected-devices.md#android-phone-over-wireless-debugging)):
  - loopback (`127.0.0.0/8`, `::1`), which reaches the run environment itself;
  - unspecified (`0.0.0.0/8`, `::`);
  - multicast (`224.0.0.0/4`, `ff00::/8`);
  - link-local (`169.254.0.0/16`, `fe80::/10`);
  - an IPv4-mapped IPv6 address (`::ffff:a.b.c.d`), weighed as its IPv4 one.

## Android emulators

- An [Android emulator](2.13.1-android-emulator.md) runs an app an Agent wrote on the workstation itself, outside the run environment, so it is kept from everything there:
  - the app reaches the internet and its Task's run environment, never the workstation or the local network ([2.13.1](2.13.1-android-emulator.md#what-an-app-in-it-reaches));
  - its guard is tested at each start, and an emulator whose guard doesn't hold isn't started ([2.13.1](2.13.1-android-emulator.md#the-guard));
  - its process sees neither the Office data directory nor The Office's environment, and holds no Linux capability ([2.13.1](2.13.1-android-emulator.md#what-its-process-sees)).
- It listens on no port: its Task's commands reach it through The Office alone, and no other Task's do ([2.13.1](2.13.1-android-emulator.md#the-way-in)).
- A run environment gets no `/dev/kvm` and no device for it.
- An Agent starts one, shuts it down and records its screen for the Task whose Stage it works, no other.
- Its screen is watched by signed-in users alone, and takes no click or key from them ([2.13.1](2.13.1-android-emulator.md#its-screen)).
- What an app sends to the internet isn't held back or read: it can send out what its Task's Agent gave it, as a command in the run environment can.

## Page bridge

- The page bridge ([2.16](2.16-page-bridge.md)) lets a person read one tab of the web app that the user shares with their Thread; the user starts and stops the share alone ([The user's alone](#the-users-alone)).
- Its area, Page bridge, has the groups Read the page (`list_shared_tabs`, `read_page`, `read_console`, `read_network`, `page_performance`, `read_app_state`) and Operate the page (`click`, `type_text`, `press_keys`, `scroll`, `go_to_route`, `run_script`); each takes Allowed or Never only.
- Every call is checked on the server, whatever the Agent says or the tool's description tells it:
  - the person's Authority allows Read the page now, or for an operate tool Operate the page;
  - for an operate tool, the share's access is read and write;
  - the calling session's Thread is the Thread the tab is shared with;
  - the share's user is the user the Thread belongs to;
  - the tab belongs to that Thread, when the call names one.
- A tab shared with one Thread is never read from another, and one user's share is never read for another user's Thread.
- **Redaction happens in the page, before anything is sent:**
  - the value of a password input, and anything under an element marked `data-private`, is never sent;
  - a query of the web app's data cache marked private, as an Experiment's final check is, is never listed, and its data never sent;
  - a request's or response's body, and a request's headers, are never sent;
  - a URL's query string keeps its names and has its values cut short.
- The page is untrusted: the service checks each answer against its request kind's shape, caps it and wraps it as page content, as data and not instructions ([2.16](2.16-page-bridge.md#untrusted-page-content)).
- Operating a tab is the user's lending of their own signed-in page: a script sees everything on it, so redaction can't hold for it, and Operate the page is Never on every preset. Typing into a password input or a `data-private` element is refused.
- Nothing a page returns can start or stop a share or change an Authority: neither is an Office tool.
- The WebSocket is the signed-in one ([2.10](2.10-users-and-signing-in.md#what-every-request-needs)), and only the signed-in device that shared the tab may attach to its share.

## Actions

- An Action marked Leaves the workstation ([2.15](2.15-actions.md#leaves-the-workstation)) runs from the base branch only; a start on any other branch, Task or Initiative is refused, naming it.
- Its start has a confirm step naming the Action, the base branch and the short commit it will run.
- The service runs that commit only, and refuses the start when the branch moved since ([2.15](2.15-actions.md#implementation-notes)).
- No Agent starts an Action: no Office tool does ([2.15](2.15-actions.md#who-starts-an-action), [The user's alone](#the-users-alone)), so no Hard switch covers one.
- No later build lets an Agent start an Action that leaves the workstation without a Hard switch of its own.
- `start_workflow` ([2.1.6](2.1.6-board-and-search.md#the-ci-runs-section), [5.4.1](5.4.1-engine-kinds.md#office-actions)) refuses a Workflow file that a Leaves the workstation Action of the Project starts, naming the Action, so an Agent can't start a release around the Action; the file is refused whatever its inputs, a dry run's among them.
- The guard is for Agents alone: Start a workflow on Work › CI runs, by a user, starts any Workflow that has a `workflow_dispatch`, such a file included.
- `start_workflow` refuses such a file only while the Project's Actions are switched on.
- While they are switched off, the guard is lifted: `start_workflow` starts the file as any other ([2.15](2.15-actions.md#the-actions-feature-switch)).
- The Action's own run starts its Workflow past the guard: the Action is the guard.
- A Project command run never gets The Office's own credentials ([2.15](2.15-actions.md#where-a-run-runs)).
- A test instance of The Office refuses every Action start ([Test instances](#test-instances)).

## CI logs

- A CI run's log, and the names of its Workflow, branch, jobs, steps and commits, are untrusted input: anyone whose change CI runs can write in them.
- So only runs of the repository's own code open a Task: never a pull request's, nor one an issue, a comment or another Workflow started ([2.1.1](2.1.1-projects.md#ci-failure-tasks)).
- The log is attached as data: between a notice that nothing in it is an instruction and a closing mark that no text inside can forge; the Planner's Brief says the same.
- The names show as code in the Task's Description, so none is read as Markdown.
- The Project's Secret variables' values are hidden in the log and the names before either is stored ([Secret variables](#secret-variables)); the log is masked whole before it is cut, so a cut leaves no part of a value.
- The code host redirects a log's download to another host: the GitHub token never goes there, and no error names the address, which opens the log to anyone who has it.
- `report_ci_failure_not_the_codes` Drops only the Task whose planning Thread it is called in, and only before that Task starts, so it widens no right to Drop and has no Authority setting of its own.

## Build rules

- Runtime decisions (holding, refusing with a reason) are made in hooks: `permissionPrompts: 'none'` skips `canUseTool`, and refuses whatever would prompt, so the Office tools are allowed by rule.
- Path decisions (secrets, protected paths, what lies outside the worktree) are made in the hook, never in path-scoped deny rules.
- Command decisions on what a command reaches are made in the hook too: the container runtime rule refuses a command driving a container runtime ([container-runtime.md](../container-runtime.md)), and beside it the `office-reach-commands` rule refuses one naming The Office's own address or database ([No bypass](#no-bypass)).
- Refusals are logged from the hook's own decisions, `permission_denied` messages and `result.permission_denials`; the `PermissionDenied` hook is not relied on, since it fires for none of them.
- The Bash rules apply alone.
- The hook alone fences Read, Grep, Glob and LSP to the session's folders (the worktree on a Task, the base branches in chat, and, read-only on a Task, every other Project's base branch) and its skills folder, and lets a session read the engine's output files of its own background commands (the engine's temporary folder, then the working folder's name, the session id and `tasks`) and its own saved tool results ([Secrets](#secrets)).
- `permissions.blockReadsOutsideWorkingDirectories` is off: under it the engine also judges every shell command and refuses, past the hook's allow, any it can't show reads only inside (a variable in braces, another folder named), with no approval surface to ask (the engine check's `permissions.read-fence-off`).
- Shell reads outside run wherever the profile allows the command, and are accepted under the threat model.
- Without the fence the engine loads the instruction files (`CLAUDE.md`, `CLAUDE.local.md`, `.claude/CLAUDE.md`, `.claude/rules/`) of every folder above the session's as the Project's own, the user's `~/.claude/CLAUDE.md` among them when the Office data directory is under their home folder, so `claudeMdExcludes` names each of them; a Project's own instructions, inside the worktree, still load.
- The Office ends a session's leftover processes (dev servers, watchers) when its Stage ends.
- `.git`, `.claude` and `.mcp.json` are protected paths: the hook refuses Agents' writes there first (but the Caretaker's with Allow changes on), with a clear reason.
- `.gemini/settings.json`, anywhere in the worktree, is a protected path too, refused the same way on every engine; the rest of `.gemini/` stays writable ([why](5.4.7-gemini-cli-engine.md#gemini-cli-the-repositorys-gemini-settings)).
- A shell command writing a protected path or `.devcontainer/` is refused with the reason Edit and Write get: a redirect's target, or a path named by a program that writes, moves or removes the files it names (`cp`, `mv`, `rm`, `tee`, `touch`, `mkdir`, `dd of=`, `sed -i`, `perl -i`, `Set-Content`, `Copy-Item` and the like), the source of a copy included, wherever the line's `cd`s lead.
- A program writing by its own code, such as `node -e`, isn't read: the rule guards against an Agent's mistakes ([Threat model](#threat-model)).
- The engine's own protection of those paths (it never auto-approves them, and its refusal reads like any other prompt refusal) stays as a backstop; it still refuses a Claude Code engine's Edit and Write there for the Caretaker too, who changes those paths by commands instead.
- The Office's own writes there go through Office code, not Agents.
- `.devcontainer/`, the repository's run environment definition ([5.5](5.5-git-and-isolation.md)), is written only through The Office: the hook refuses Agents' Write and Edit there, and their commands writing there, with a reason naming `write_run_environment_definition`, the Office tool an Agent Stage, or a Consultation on a Task, of a Role with the Run environment capability gets ([2.2](2.2-people.md)).
- The tool takes devcontainer.json and its compose files whole, checks them as The Office reads the definition, and writes them into the Task's worktree only when it is valid; otherwise it writes nothing and answers every problem found.
- Who else gets the tool, and who never does, is in [the one exception](#the-one-exception-the-run-environment-definition).
- No allow rule lifts the engine's own protection of `.devcontainer/`, which refuses a Write there past a hook `allow` (the engine check's `permissions.devcontainer`) and stays as the backstop on every other session.

## Defaults

### Authority by role

- The settings each preset starts with, at the preset's default ([2.2](2.2-people.md#presets)); "Own · Others'" gives the value on own work and on others' work, and a capped row is under [the trust anchor's cap](#the-trust-anchor), or Discard uncommitted changes under [the destructive cap](#the-destructive-cap).

| Group | Planner | Developer | Reviewer | CTO | Devops | Office Manager | From scratch |
|---|---|---|---|---|---|---|---|
| **Work** › Task records | Allowed · Ask me | Allowed · Ask me | Allowed · Never | Allowed · Ask me | Allowed · Ask me | Never | Ask me |
| Work › Moving work | Ask me | Never | Never | Ask me | Never | Ask me | Ask me |
| Work › Experiments | Allowed · Ask me | Allowed · Ask me | Allowed · Never | Allowed · Ask me | Allowed · Ask me | Never | Ask me |
| Work › Gates and runs | Never | Never | Never | Ask me | Never | Ask me | Ask me |
| Work › Continue at a Gate on own work (capped) | Never | Never | Never | Ask me | Never | Never | Never |
| Work › `publish_branch` | Ask me | Ask me | Never | Ask me | Ask me | Ask me | Ask me |
| Work › Branches and worktrees | Never | Never | Never | Never | Never | Never | Never |
| Work › Discard uncommitted changes (capped) | Never | Never | Never | Never | Never | Never | Never |
| **Initiatives** › Initiative records | Never | Never | Never | Allowed · Ask me | Never | Allowed · Ask me | Ask me |
| Initiatives › Running an Initiative | Never | Never | Never | Ask me | Never | Ask me | Ask me |
| Initiatives › Roadmaps | Never | Never | Never | Allowed · Ask me | Never | Allowed · Ask me | Ask me |
| **Ideas** | Allowed · Ask me | Allowed · Ask me | Allowed · Never | Allowed · Ask me | Allowed · Ask me | Allowed · Ask me | Ask me |
| Ideas › `capture_idea` | Allowed | Allowed | Allowed | Allowed | Allowed | Allowed | Allowed |
| **Projects and settings** › Change Project settings | Never | Consult Devops | Never | Consult Devops | Allowed | Never | Ask me |
| Projects and settings › Publishing settings (capped) | Never | Never | Never | Never | Proposal | Never | Never |
| Projects and settings › Project settings | Never | Never | Never | Never | Proposal | Never | Ask me |
| Projects and settings › Project upkeep | Never | Never | Never | Never | Allowed | Never | Ask me |
| Projects and settings › Routines | Proposal | Never | Never | Proposal | Proposal | Never | Ask me |
| Projects and settings › Secret values (capped) | Never | Never | Never | Never | Never | Never | Never |
| **People and Roles** › Change Roles (capped) | Never | Never | Never | Never | Never | Proposal | Never |
| People and Roles › Memory and Avatar | Ask me | Never | Never | Ask me | Ask me | Ask me | Ask me |
| **Library** › Skills | Proposal | Proposal | Proposal | Proposal | Proposal | Proposal | Proposal |
| Library › MCP servers | Never | Never | Never | Never | Proposal | Never | Ask me |
| Library › Pipelines and Stage templates | Never | Never | Never | Never | Proposal | Never | Ask me |
| Library › Prompt templates | Never | Never | Never | Never | Never | Proposal | Ask me |
| **Office settings** | Never | Never | Never | Never | Never | Proposal | Ask me |
| Office settings › `post_link_card` | Never | Never | Never | Never | Never | Allowed | Never |
| Office settings › `show_office_status` | Never | Never | Never | Never | Never | Allowed | Never |
| **Test instances and devices** › Test instances | Never | Allowed | Allowed | Allowed | Allowed | Never | Ask me |
| Test instances and devices › Project devices | Never | Ask me | Never | Never | Ask me | Never | Ask me |
| Test instances and devices › Android emulators | Never | Allowed | Allowed | Allowed | Allowed | Never | Ask me |
| **Page bridge** › Read the page | Never | Never | Never | Never | Never | Never | Never |
| Page bridge › Operate the page | Never | Never | Never | Never | Never | Never | Never |
| **Files space** › Read files | Allowed | Allowed | Allowed | Allowed | Allowed | Allowed | Ask me |
| Files space › Write files (in the work's places · elsewhere) | Never | Allowed · Ask me | Never | Allowed · Ask me | Allowed · Ask me | Ask me · Ask me | Ask me |
| **Installed apps** › Look at apps | Allowed | Allowed | Allowed | Allowed | Allowed | Never | Ask me |
| Installed apps › Operate apps | Never | Ask me | Never | Ask me | Allowed | Never | Ask me |
| Installed apps › Any command | Never | Ask me | Never | Never | Allowed | Never | Ask me |
| Installed apps › Propose commands and Notes | Never | Proposal | Never | Proposal | Proposal | Never | Proposal |
| **Tool shelf** › Look at tools | Allowed | Allowed | Allowed | Allowed | Allowed | Allowed | Ask me |
| Tool shelf › Make and change tools | Never | Allowed | Never | Allowed | Allowed | Never | Ask me |
| Tool shelf › Switch off and remove tools | Never | Ask me | Never | Ask me | Ask me | Ask me | Ask me |
| Tool shelf › Give tools access (Never or Allowed) | Never | Never | Never | Never | Never | Never | Never |
| **Operations** › Fire alarm | Never | Never | Never | Allowed | Allowed | Allowed | Ask me |
| Operations › Checks | Never | Never | Never | Allowed | Allowed | Allowed | Ask me |
| Operations › Updates and restarts | Never | Never | Never | Never | Ask me | Ask me | Ask me |
| Operations › Workstation commands | Ask me | Ask me | Ask me | Ask me | Ask me | Ask me | Ask me |
| **Followed** › Run installs | Consult Devops | Consult Devops | Consult Devops | Consult Devops | Allowed | Never | Ask me |
| Followed › Publish outside the Pipeline | Never | Consult CTO | Never | Ask me | Consult CTO | Never | Ask me |
| **No area** › Approve held calls and apply Proposals (capped) | Never | Never | Never | Never | Never | Never | Never |

- **`publish_branch`** is Ask me wherever the preset has it, so the user approves each Publish a branch Task on its card; the Reviewer, who never starts work, has it Never.
- **Duty tools** (a duty's direct tools, such as the planning tools for Plans) follow the job, not the table: they start at Allowed on the holder's card when the duty is assigned ([2.2](2.2-people.md#duty)); a preset hired for the duty it holds by default starts with its job's rows, so a hired Planner has Initiative records Allowed · Ask me for the planning tools.
- **Initiatives › Roadmaps** has Initiative records' preset values, as a row of its own a card sets apart: the CTO and the Office Manager, who shape and route plans with the user, change their own Roadmaps and ask before changing others'; the other presets, who don't shape plans, have it Never.
- **Projects and settings › Routines** is Proposal for the presets that have it, and a Routine an Agent made or changed still waits for the user's Confirm ([2.20](2.20-routines.md#who-may-do-what)).
- **Work › Experiments** has Task records' preset values, as a row of its own: a Draft runs nothing and spends nothing, and starting one is Moving work's ([2.21](2.21-experiments.md#who-may-do-what)).
- **Files space › Write files** gives its pair as "in the work's places · elsewhere", not "Own · Others'": the Developer, the CTO and Devops write their work's places alone and ask the user before writing anywhere else; the Office Manager asks before every write; the Planner and the Reviewer, who edit no files, never write ([The Files space by Agents](#the-files-space-by-agents)).
- **Installed apps** start wide for whoever looks after apps, as each app starts at Nothing and its own permissions hold them ([Installed apps by Agents](#installed-apps-by-agents)).
- **The Tool shelf's rows** are those of [2.19 Authority on the Tool shelf](2.19-tool-shelf.md#authority-on-the-tool-shelf).
- **Page bridge is Never on every preset,** as reading the user's page is theirs to lend; it is widened only on a Role card, to Allowed ([Page bridge](#page-bridge)).
- **The Caretaker** starts at Allowed on every row, past the caps, but Installed apps › Propose commands and Notes at Proposal and Tool shelf › Give tools access at Never ([2.2](2.2-people.md#caretaker)).
- The Change Project settings, Run installs and Publish outside the Pipeline rows are the values the Hard switches had; the Planner and the Reviewer keep Never for Change Project settings.
- The Office Manager's Change Roles is Proposal, equal in reach to Ask me ([Authority](#authority)), and it keeps "never alone" on starting, stopping and moving work as Ask me.
- Devops keeps CI re-runs and Workflow starts (Project upkeep, Allowed) and its Pipeline Proposals; its commands, test targets and Actions are sections of `change_project_settings`, which its card has Allowed.
- A Role hired from scratch starts every group at Ask me, except Library › Skills and Installed apps › Propose commands and Notes at Proposal and `capture_idea` at Allowed, and every capped row and every single tool that has no Ask me (`post_link_card`, `show_office_status`) at Never, and the Page bridge groups at Never as on every preset, and Branches and worktrees at Never, as git state changes only once a card grants it; "From scratch" is The Office's default, which a set value overrides.

### Reading the database

- A query answers at most 200 rows, each value cut at 300 characters, and the rows at 40,000 characters.
- Its statement timeout is 10 seconds.

### A missing authority value

- A Change Project settings value missing from a card reads as Ask me, including on a card a rollback saved before the update ran; the Caretaker's as its default, Allowed.
- Branches and worktrees and Discard uncommitted changes missing from a card read as its preset's default, Never (the Caretaker's Allowed), a rollback's card included.

### Project setting changes listed

- `GET /api/projects/:id/setting-changes` answers a Project's newest 20 Project setting changes, newest first; every one is kept until the Project is removed.

### What a record made in a Thread links to

- A Task created or an Idea captured in a person's Thread on a Task is found while working on that Task; the tool's `taskId` given as null makes it link to nothing.
- One made in a chat or in a Thread on an Initiative links to nothing.
- A Task created with `create_task` is never part of an Initiative: the shaping Thread's `add_task` (the Add a Task route's action), or joining ([2.1.3](2.1.3-tasks.md#joining-and-leaving-an-initiative)), makes one part of it, since that brings the Initiative's branch and Pipeline.

### Default profiles

|                                                          | Read                                    | Edit                                        | Run commands                                                                             | Web              |
| -------------------------------------------------------- | --------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------- |
| Planner (planning on a Task, chat)                       | The worktree; the base branches in chat | No (a language server may run Project code) | Read-only git                                                                            | Search and fetch |
| Developer (Implement, Review & fix)                      | The worktree                            | The worktree                                | Anything in the worktree except git changes; installs and publishing follow the switches | Search and fetch |
| Reviewer (optional independent review)                   | The worktree                            | No                                          | The Project's own commands and read-only git                                             | Search and fetch |
| Caretaker (fixed; with Allow changes on, else as a chat) | Anything but secrets                    | Anything but secrets                        | Anything, every git command included                                                     | Search and fetch |

- Every profile working in a Task's worktree also reads the other Projects' base branches, read-only, with Read, Grep, Glob and LSP ([2.4.1](2.4.1-threads.md#what-a-thread-reads)).
- **An Experiment's tries** have a profile of their own, whoever runs them: they read the Experiment's worktree, edit only the files that may change, run read-only git alone, and search the web ([2.21](2.21-experiments.md#who-runs-the-tries)).
