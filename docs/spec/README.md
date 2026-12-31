# The Office: specification and knowledge base

The Office is an all-day workspace run like an office, for a few users who each sign in. The user hires people for Roles, and their Agents turn Ideas into published changes across the user's Projects while the user plans, steers and decides.

This spec is The Office's one source of truth, and the knowledge base Agents read about it. It describes The Office as it is.

## How to use it

- Find the concept or question in the [topic map](#topic-map) and open the one page and heading it links to.
- Each page opens with a "Covers:" line, has one `##` heading per concept, and one fact per bullet; its `## Defaults` come last and fill in what the body leaves open.
- A fact lives in one place; other pages link to it. Words are the [glossary](../../GLOSSARY.md)'s, used exactly.
- What the user sees: one page per screen, as built, in [screens/](#screens); [4](4-ux-direction.md) is the cross-screen direction and [4.1](4.1-ui-rules.md) the building rules.

## Topic map

### A

- **Account, Users, User**: [2.10 Users](2.10-users-and-signing-in.md#users); screen: [Account](screens/account.md#account-page)
- **Action, Actions section, Actions tile, who starts an Action**: [2.15 Action](2.15-actions.md#action); [2.15 Who starts an Action](2.15-actions.md#who-starts-an-action); screens: [Project page › Actions](screens/project-page.md#actions), [Project page › Actions tile](screens/project-page.md#actions-tile)
- **Action kinds (Project command, Test target, Workflow)**: [2.15 Kinds](2.15-actions.md#kinds)
- **Action limits, Actions at once, an Action's time limit, one run of each Action at a time**: [2.15 Limits](2.15-actions.md#limits); [2.15 Actions at once](2.15-actions.md#actions-at-once); [2.15 An Action's time limit](2.15-actions.md#an-actions-time-limit); screen: [Settings › Office limits](screens/settings.md#office-limits)
- **Action run, where a run runs, OFFICE_ACTION, OFFICE_ACTION_BRANCH, OFFICE_ACTION_COMMIT, an Action run's checkout**: [2.15 Action run](2.15-actions.md#action-run); [2.15 Where a run runs](2.15-actions.md#where-a-run-runs); [2.15 What The Office sets](2.15-actions.md#what-the-office-sets); [5.5 An Action run's checkout](5.5-git-and-isolation.md#an-action-runs-checkout)
- **Action run states, log and history, Action runs kept**: [2.15 States](2.15-actions.md#states); [2.15 Log](2.15-actions.md#log); [2.15 History](2.15-actions.md#history); [2.15 When a run stops](2.15-actions.md#when-a-run-stops); [2.15 Action runs kept](2.15-actions.md#action-runs-kept); screens: [Project page › History](screens/project-page.md#history), [Project page › A run's log](screens/project-page.md#a-runs-log)
- **Action run Outcomes**: [2.7 Action run Outcomes](2.7-notifications.md#action-run-outcomes)
- **Action tone, go, plan, hold, stop**: [4.1 Action tones](4.1-ui-rules.md#action-tones); screen: [Task page › Head actions](screens/task-page.md#head-actions)
- **Actions by Proposal, Ask <Devops> to propose Actions (defining Actions)**: [2.15 Defining Actions](2.15-actions.md#defining-actions); screen: [Project page › Actions](screens/project-page.md#actions)
- **Actions during the fire alarm**: [2.8 Actions during the alarm](2.8-fire-alarm.md#actions-during-the-alarm)
- **Actions feature switch**: [2.15 The Actions feature switch](2.15-actions.md#the-actions-feature-switch); [2.1.1 Project settings](2.1.1-projects.md#project-settings)
- **Actions safety**: [6 Actions](6-permissions-and-safety.md#actions); [2.15 Leaves the workstation](2.15-actions.md#leaves-the-workstation); [2.15 In a test instance of The Office](2.15-actions.md#in-a-test-instance-of-the-office)
- **Activity, session, activity, activity.changed**: [2.14 Activity](2.14-activity.md#activity); [2.14 Sessions](2.14-activity.md#sessions); [2.14 Activities](2.14-activity.md#activities); [2.14 Other running work](2.14-activity.md#other-running-work); [2.14 The count](2.14-activity.md#the-count); screen: [Activity](screens/activity.md#activity); [Shell › Status strip](screens/shell.md#status-strip); [5.3 Activity reads through ports of its own](5.3-modules.md#activity-reads-through-ports-of-its-own)
- **Android emulator, Waiting for a turn, Android version, SDK folder, the emulator's guard, what an app in it reaches, `start_android_emulator`**: [2.13.1 Android emulator](2.13.1-android-emulator.md#android-emulator); [2.13.1 A turn](2.13.1-android-emulator.md#a-turn); [2.13.1 What ends it](2.13.1-android-emulator.md#what-ends-it); [2.13.1 The Android version](2.13.1-android-emulator.md#the-android-version); [2.13.1 What an app in it reaches](2.13.1-android-emulator.md#what-an-app-in-it-reaches); [2.13.1 The guard](2.13.1-android-emulator.md#the-guard); [6 Android emulators](6-permissions-and-safety.md#android-emulators); screens: [Task page › The Android emulator](screens/task-page.md#the-android-emulator), [Project page › Android emulator](screens/project-page.md#android-emulator), [Settings › Office limits](screens/settings.md#office-limits)
- **Android emulator's screen, Watch the screen, screenshots and recordings of it** (not the Live view): [2.13.1 Its screen](2.13.1-android-emulator.md#its-screen); [2.13.1 Screenshots and recordings](2.13.1-android-emulator.md#screenshots-and-recordings); screen: [Task page › The Android emulator](screens/task-page.md#the-android-emulator)
- **Android phone over USB, adb connect, adb serial**: [2.13 Android phone over USB](2.13-connected-devices.md#android-phone-over-usb); screen: [Task page › Devices](screens/task-page.md#devices-tab)
- **Android phone over wireless debugging, adb pair, pairing code, pairing port**: [2.13 Android phone over wireless debugging](2.13-connected-devices.md#android-phone-over-wireless-debugging); [2.13 The run environment's network](2.13-connected-devices.md#the-run-environments-network); [6 Connected devices](6-permissions-and-safety.md#connected-devices); screen: [Task page › Devices](screens/task-page.md#devices-tab)
- **adb key**: [2.13 The adb key](2.13-connected-devices.md#the-adb-key); [6 Connected devices](6-permissions-and-safety.md#connected-devices)
- **Agent**: [2.2 Agent](2.2-people.md#agent)
- **Agent's choice of route, choose_route, Choice row**: [2.3.2 How an Agent chooses its route](2.3.2-flows.md#how-an-agent-chooses-its-route); [2.3.2 The route forms](2.3.2-flows.md#the-route-forms); screen: [Pipeline flow editor › Routes out](screens/pipeline-flow-editor.md#routes-out)
- **After publishing, Before publishing**: [2.3.4 Publish's before and after lines](2.3.4-publish.md#publishs-before-and-after-lines); screen: [Project page › Commands](screens/project-page.md#commands)
- **All clear**: [2.8 All clear](2.8-fire-alarm.md#all-clear); screen: [Now › The all clear's review](screens/now.md#the-all-clears-review)
- **Allow changes**: [2.4.1 Allow changes](2.4.1-threads.md#allow-changes); screen: [Thread › Allow changes bar](screens/thread.md#allow-changes-bar)
- **API endpoint, Search endpoint, Sees images, OpenAI-compatible API**: [5.4.2 The OpenAI-compatible API engine](5.4.2-openai-compatible-api-engine.md#the-openai-compatible-api-engine-is-the-offices-own-agent-loop); [5.4.5 An OpenAI-compatible API engine](5.4.5-engines-and-cascade.md#an-openai-compatible-api-engine)
- **Days, the office day**: [2.1.3 Days](2.1.3-tasks.md#days); [2.7 Today's figures](2.7-notifications.md#todays-figures); screen: [Days section](screens/days.md)
- **Archive, Archived, Archive period, Restore**: [2.1.3 Archive](2.1.3-tasks.md#archive); screen: [Archived section](screens/archived.md#archived-section)
- **Ask me again, Asked again**: [2.4.2 Sending a Decision](2.4.2-decisions.md#sending-a-decision); screen: [Decision card › Ask me again](screens/decision-card.md#ask-me-again)
- **Attachment**: [2.1.2 Attachment](2.1.2-ideas-and-attachments.md#attachment); screen: [Task page › Attachments tab](screens/task-page.md#attachments-tab)
- **Authenticator**: [2.10 The authenticator](2.10-users-and-signing-in.md#the-authenticator); screen: [Account › Authenticator](screens/account.md#authenticator)
- **Authority, authority setting (Allowed, Consult a person, Ask me, Proposal, Never), one setting per Office tool or group, Own work, the work's places (Files space)**: [6 Authority](6-permissions-and-safety.md#authority); [2.17 The work's places](2.17-files-space.md#the-works-places); [6 Authority by role](6-permissions-and-safety.md#authority-by-role); [2.2 Authority and Hard switches](2.2-people.md#authority-and-hard-switches); screen: [People › Role card tab](screens/people.md#role-card-tab); [People › Authority section](screens/people.md#authority-section) (everyone's side by side)
- **Auto-align, its Undo**: screen: [Pipeline flow editor › Auto-align](screens/pipeline-flow-editor.md#auto-align)
- **Auto mode, its remembered default, effective Auto mode, a Ready Task starting by itself, a Task Auto mode couldn't start**: [2.1.5 Auto mode](2.1.5-planning-and-start.md#auto-mode); [2.1.3 A Task's Auto mode](2.1.3-tasks.md#a-tasks-auto-mode); [2.1.4 An Initiative's Auto mode](2.1.4-initiatives.md#an-initiatives-auto-mode); [2.3.4 Publish in Auto mode](2.3.4-publish.md#publish-in-auto-mode); screens: [Task page › Auto mode](screens/task-page.md#auto-mode), [Initiative page › Auto mode](screens/initiative-page.md#auto-mode), [Work board › Marks](screens/work-board.md#marks)
- **A Decision in Auto mode put to a person in the user's place, its topic, the critical categories, what always reaches the user, Answers for the user in Auto mode**: [2.1.5 Decisions in Auto mode](2.1.5-planning-and-start.md#decisions-in-auto-mode); [2.1.5 What always reaches the user](2.1.5-planning-and-start.md#what-always-reaches-the-user); [2.4.3 In Auto mode](2.4.3-consultations.md#in-auto-mode); [2.1.3 History](2.1.3-tasks.md#history); [2.5 The Brief](2.5-context-policy.md#the-brief); screens: [Decision card](screens/decision-card.md), [Task page › History](screens/task-page.md#history-tab)
- **Avatar**: [2.2 Avatar](2.2-people.md#avatar)

### B

- **Back to Shaping**: [2.1.4 Back to Shaping](2.1.4-initiatives.md#back-to-shaping); screen: [Initiative page › Back to Shaping](screens/initiative-page.md#back-to-shaping)
- **Basic stats, Full stats**: [2.11.2 Basic stats](2.11.2-tokens-and-cost.md#basic-stats); [2.11.2 Full stats](2.11.2-tokens-and-cost.md#full-stats)
- **Bin (of a Files space), bin period**: [2.17 The bin](2.17-files-space.md#the-bin); [2.17 Bin period](2.17-files-space.md#bin-period)
- **Branch picker**: screen: [Project page › The Branch picker](screens/project-page.md#the-branch-picker); [2.15 What it runs from](2.15-actions.md#what-it-runs-from)
- **Brief**: [2.5 The Brief](2.5-context-policy.md#the-brief)
- **Budget (a Stage's)**: [2.3.1 A Stage's Budget](2.3.1-stages.md#a-stages-budget); screen: [Pipeline flow editor](screens/pipeline-flow-editor.md)
- **Bug Task Decision**: [2.4.2 The Bug Task Decision](2.4.2-decisions.md#the-bug-task-decision); screen: [Decision card › The Bug Task card](screens/decision-card.md#the-bug-task-card)
- **Builds tools (the duty)**: [2.19 Builds tools](2.19-tool-shelf.md#builds-tools); [2.2 Duties](2.2-people.md#duties); screen: [Settings › Duties](screens/settings.md#duties)

### C

- **Caused by, Found in version**: [2.1.3 Bug details](2.1.3-tasks.md#bug-details); screen: [Task page › Bug](screens/task-page.md#bug)
- **Caretaker**: [2.2 Caretaker](2.2-people.md#caretaker); [6 The Caretaker with Allow changes on](6-permissions-and-safety.md#the-caretaker-with-allow-changes-on)
- **Change Project settings, Project settings by Agents, `change_project_settings`**: [6 Project settings by Agents](6-permissions-and-safety.md#project-settings-by-agents); [2.2 Authority and Hard switches](2.2-people.md#authority-and-hard-switches)
- **CI failure, CI failure Tasks, Failed CI runs create Tasks, `change_ci_failure_settings`, `ci-log.txt`**: [2.1.1 CI failure Tasks](2.1.1-projects.md#ci-failure-tasks); [2.1.1 CI failure settings](2.1.1-projects.md#ci-failure-settings); [2.7 CI failure Outcomes](2.7-notifications.md#ci-failure-outcomes); [6 CI logs](6-permissions-and-safety.md#ci-logs)
- **CI run, Workflow**: [2.1.6 The CI runs section](2.1.6-board-and-search.md#the-ci-runs-section); screen: [CI runs section › Start a workflow window](screens/ci-runs.md#start-a-workflow-window)
- **Phone, Tab bar, More sheet**: [4 Phone](4-ux-direction.md#phone); screen: [Shell › Phone](screens/shell.md#phone)
- **Home Screen, Add to Home Screen, web app manifest**: [4 Home Screen](4-ux-direction.md#home-screen); screen: [Shell › Home Screen](screens/shell.md#home-screen)
- **Side column**: [4.1 List and details](4.1-ui-rules.md#list-and-details)
- **Sheet**: [4.1 Sheets](4.1-ui-rules.md#sheets); screen: [Shell › More sheet](screens/shell.md#more-sheet)
- **How a page's data is read, reads waiting for the event stream**: screen: [Shell › How a page's data is read](screens/shell.md#how-a-pages-data-is-read)
- **Figures sheet**, the phone's status strip: [Shell › Figures sheet](screens/shell.md#figures-sheet)
- **A surface's sections, section sheet**: [Shell › Rail](screens/shell.md#rail); [Shell › A surface's sections](screens/shell.md#a-surfaces-sections); [Shell › Section sheet](screens/shell.md#section-sheet)
- **Chat drawer**: [4.1 The chat drawer](4.1-ui-rules.md#the-chat-drawer); screen: [Shell › The chat drawer](screens/shell.md#the-chat-drawer)
- **Check yourself, a statement's tick, `open_bug_task_from_statement`**: [2.1.3 Check yourself](2.1.3-tasks.md#check-yourself); screen: [Task page › Check yourself](screens/task-page.md#check-yourself)
- **Checks**: [2.3.3 Gates](2.3.3-gates-and-checks.md#gates); [2.3.4 Publish](2.3.4-publish.md#publish); screen: [Pull requests › Table](screens/pull-requests.md#table)
- **Choice, Choice of several, Question, Open question, Comment, General comment, Submit**: [2.4.2 The Decision form](2.4.2-decisions.md#the-decision-form); screen: [Decision card › Submit](screens/decision-card.md#submit)
- **Command kind, Project command**: [2.1.1 Project commands](2.1.1-projects.md#project-commands); screen: [Project page › Commands](screens/project-page.md#commands)
- **Commit message**: [2.1.3 Commit message](2.1.3-tasks.md#commit-message); [2.3.4 The Task's commit message](2.3.4-publish.md#the-tasks-commit-message); screen: [Task page › Commit message](screens/task-page.md#commit-message)
- **Compose install, Direct install**: [5.1.1 Installing with Docker Compose](5.1.1-releases-and-installs.md#installing-with-docker-compose); [5.1.1 Installing on Debian/Ubuntu](5.1.1-releases-and-installs.md#installing-on-debianubuntu)
- **Condition, Route, Not taken**: [2.3.2 Which route the walk follows](2.3.2-flows.md#which-route-the-walk-follows); [2.3.2 Built-in conditions](2.3.2-flows.md#built-in-conditions); screen: [Pipeline flow editor › Condition builder](screens/pipeline-flow-editor.md#condition-builder)
- **Confirm, Save**: [4.1 A step before an action](4.1-ui-rules.md#a-step-before-an-action)
- **Conflict chain, Conflict handling**: [2.3.4 Conflicts in the flow](2.3.4-publish.md#conflicts-in-the-flow); screen: [Pipeline flow editor › Routes out](screens/pipeline-flow-editor.md#routes-out)
- **Conflict resolution Task**: [2.1.3 Conflict resolution Tasks](2.1.3-tasks.md#conflict-resolution-tasks); [2.3.4 Resolve conflicts](2.3.4-publish.md#resolve-conflicts); screen: [Pull requests › Resolve conflicts](screens/pull-requests.md#resolve-conflicts)
- **Connected device, device key, Waiting for the run environment, Disconnected reasons**: [2.13 Connected device](2.13-connected-devices.md#connected-device); [2.13 One device to one Task](2.13-connected-devices.md#one-device-to-one-task); [2.13 States](2.13-connected-devices.md#states); [2.13 Lifecycle](2.13-connected-devices.md#lifecycle); [6 Connected devices](6-permissions-and-safety.md#connected-devices); screen: [Task page › Devices](screens/task-page.md#devices-tab)
- **Consultant, Consultation**: [2.4.3 Consultation](2.4.3-consultations.md#consultation); [2.2 Calls](2.2-people.md#calls); [6 The one exception: the run environment definition](6-permissions-and-safety.md#the-one-exception-the-run-environment-definition); [2.4.3 Proposals in a Consultation](2.4.3-consultations.md#proposals-in-a-consultation)
- **Content-Security-Policy, security headers**: [6 The web app's pages](6-permissions-and-safety.md#the-web-apps-pages)
- **Continue with GitHub, Continue with Google, Continue with <name>, OpenID Connect provider**: [2.10 Continue with GitHub](2.10-users-and-signing-in.md#continue-with-github); [2.10 Continue with an OpenID Connect provider](2.10-users-and-signing-in.md#continue-with-an-openid-connect-provider); screen: [Sign in › Ways to sign in](screens/sign-in.md#ways-to-sign-in)
- **CPU limit, Run environments at once**: [5.5 The CPU limit](5.5-git-and-isolation.md#the-cpu-limit); [5.5 The other limits of run environments](5.5-git-and-isolation.md#the-other-limits-of-run-environments)

### D

- **Daily cap, Window cap, Usage window**: [2.1.5 A pause by the usage window](2.1.5-planning-and-start.md#a-pause-by-the-usage-window); [5.4.6 Checking the usage windows](5.4.6-stand-in-engines-and-usage-windows.md#checking-the-usage-windows)
- **Decision**: [2.4.2 The Decision form](2.4.2-decisions.md#the-decision-form); screen: [Decision card](screens/decision-card.md#decision-card)
- **"You check: ", the user's own statements, still to meet, Ask when the Definition of Done isn't reported met**: [2.1.5 What a Definition of Done holds](2.1.5-planning-and-start.md#what-a-definition-of-done-holds); [2.3.3 The user's own statements](2.3.3-gates-and-checks.md#the-users-own-statements); [2.3.3 Not asking when it isn't reported met](2.3.3-gates-and-checks.md#not-asking-when-it-isnt-reported-met); screen: [Project page › Commands](screens/project-page.md#commands)
- **Definition of Done, Plan**: [2.1.5 Plan and Definition of Done](2.1.5-planning-and-start.md#plan-and-definition-of-done); screen: [Task page › Definition of Done](screens/task-page.md#definition-of-done)
- **Deleting merged branches, Delete branches once merged, Delete branch…**: [5.5 Deleting merged branches](5.5-git-and-isolation.md#deleting-merged-branches); screens: [Project page › Commands](screens/project-page.md#commands), [Task page › Delete branch window](screens/task-page.md#delete-branch-window)
- **Destructive operation, the destructive cap (the rows settable only to Ask me or Never)**: [6 The destructive cap](6-permissions-and-safety.md#the-destructive-cap); [5.5 Safety rules](5.5-git-and-isolation.md#safety-rules); screen: [People › Role card tab](screens/people.md#role-card-tab)
- **Density**: [4 Densities](4-ux-direction.md#densities); [4 Density](4-ux-direction.md#density)
- **Description**: [2.1.3 Description](2.1.3-tasks.md#description)
- **Details**: [2.9.3 The details](2.9.3-streaming-and-ui.md#the-details); screen: [Decision card › The details window](screens/decision-card.md#the-details-window-open-details)
- **Devices section, Connect a device, Pair over wireless debugging**: [2.13 Two ways to connect](2.13-connected-devices.md#two-ways-to-connect); [2.13 Who connects](2.13-connected-devices.md#who-connects); screen: [Task page › Devices](screens/task-page.md#devices-tab)
- **Drop, who may Drop**: [2.1.3 Dropping](2.1.3-tasks.md#dropping); [2.1.4 An Initiative is done](2.1.4-initiatives.md#an-initiative-is-done)
- **Saved Drop reasons**: [2.1.3 Saved Drop reasons](2.1.3-tasks.md#saved-drop-reasons); screen: [Settings › Drop reasons](screens/settings.md#drop-reasons)
- **Drop reason**: [2.1.3 Drop reason](2.1.3-tasks.md#drop-reason); screen: [Task page › Task menu](screens/task-page.md#task-menu); [Archived section › Archived Tasks](screens/archived.md#archived-tasks)
- **Dismiss, Dismissed**: [2.4.2 Dismiss](2.4.2-decisions.md#sending-a-decision); screen: [Decision card › Dismiss](screens/decision-card.md#dismiss)
- **Duty, a duty is a job (who does it, who is asked first), not a permission**: [2.2 Duty](2.2-people.md#duty); [2.2 Duties](2.2-people.md#duties); screen: [Settings › Duties](screens/settings.md#duties)
- **Drawn part, `drawn` block, Drawing…, This part couldn't be drawn**: [2.4.4 Drawn parts](2.4.4-messages.md#drawn-parts), [2.4.4 Answering with drawn parts](2.4.4-messages.md#answering-with-drawn-parts); screen: [Thread › Drawn parts](screens/thread.md#drawn-parts), [Settings › Office instructions](screens/settings.md#office-instructions)

### E

- **Empty repository, empty clone, first commit**: [2.1.1 Empty repositories](2.1.1-projects.md#empty-repositories); [5.5 An empty repository's first commit](5.5-git-and-isolation.md#an-empty-repositorys-first-commit); screen: [Projects › Add a Project](screens/projects.md#add-a-project)
- **End, Final Stage**: [2.3.1 How a Stage ends](2.3.1-stages.md#how-a-stage-ends); [2.3.2 The Pipeline's order](2.3.2-flows.md#the-pipelines-order)
- **Engine, Engine type, an engine's default model and effort**: [5.4.5 Engines are a list](5.4.5-engines-and-cascade.md#engines-are-a-list); [5.4.5 Models and efforts of an engine type](5.4.5-engines-and-cascade.md#models-and-efforts-of-an-engine-type); [5.4.1 Engine kinds](5.4.1-engine-kinds.md#engine-kinds); screen: [Settings › Engines](screens/settings.md#engines)
- **Engine cascade, Office default, Project default**: [5.4.5 Two cascades](5.4.5-engines-and-cascade.md#two-cascades); [5.4.5 The engine cascade](5.4.5-engines-and-cascade.md#the-engine-cascade); screens: [Settings › Engines](screens/settings.md#engines), [Project page › Engine](screens/project-page.md#engine)
- **Engine override (a Task's, an Initiative's), a forced engine with no stand-ins**: [5.4.5 The engine cascade](5.4.5-engines-and-cascade.md#the-engine-cascade); [2.1.3 A Task's engine](2.1.3-tasks.md#a-tasks-engine); [2.1.4 An Initiative's engine](2.1.4-initiatives.md#an-initiatives-engine); [5.4.6 A forced engine has no stand-ins](5.4.6-stand-in-engines-and-usage-windows.md#a-forced-engine-has-no-stand-ins); screens: [Task page › Engine tab](screens/task-page.md#engine-tab), [Initiative page › Engine fold](screens/initiative-page.md#engine-fold)
- **Engine settings moved over (Role override, Project's Role overrides, Use for every Role)**: [5.4.5 Moving the earlier engine settings over](5.4.5-engines-and-cascade.md#moving-the-earlier-engine-settings-over)
- **Workstation command, `run_workstation_command`**: [5.5 The workstation command tool](5.5-git-and-isolation.md#the-workstation-command-tool); [6 Workstation commands](6-permissions-and-safety.md#workstation-commands); screen: [Project page › Workstation commands](screens/project-page.md#workstation-commands)
- **Environment check (of the base branch or a Task), `run_environment_check`**: [5.5 The environment check](5.5-git-and-isolation.md#the-environment-check); [5.5 The environment check tool](5.5-git-and-isolation.md#the-environment-check-tool); screen: [Project page › Environment check](screens/project-page.md#environment-check)
- **Models an engine lists, Refresh models, No longer offered**: [5.4.5 Models an engine lists](5.4.5-engines-and-cascade.md#models-an-engine-lists); screen: [Settings › Engines](screens/settings.md#engines)

### F

- **External call**: [2.11.3 External calls](2.11.3-system-health.md#external-calls); [5.2 Traces](5.2-stack.md#traces); [5.3 External calls sit in the platform layer](5.3-modules.md#external-calls-sit-in-the-platform-layer); screen: [Stats › External calls](screens/stats.md#external-calls)
- **Files space, Project space, what a Task's work reaches of the Files spaces, no space of an Initiative's or a Task's own, archived and Dropped work, storage on the local disk, S3-compatible providers or SMB, the decisions behind it (open questions, all settled)**: [2.17 Files space](2.17-files-space.md#files-space); [2.17 Project space](2.17-files-space.md#project-space); [2.17 Initiatives and Tasks](2.17-files-space.md#initiatives-and-tasks); [2.17 What a Task's work reaches](2.17-files-space.md#what-a-tasks-work-reaches); [2.17 Who may do what](2.17-files-space.md#who-may-do-what); [2.17 Removing a Files space](2.17-files-space.md#removing-a-files-space); [2.17 Archived and Dropped work](2.17-files-space.md#archived-and-dropped-work); [2.17 Storage](2.17-files-space.md#storage); [2.17 Defaults](2.17-files-space.md#defaults); [open questions](../files-space/open-questions.md); screens: [Files spaces](screens/files-spaces.md), [Files space picker](screens/files-space-picker.md)
- **Files space link, Attach a copy, Save to a Files space**: [2.1.2 Files space link](2.1.2-ideas-and-attachments.md#files-space-link); [2.1.2 Attach a copy](2.1.2-ideas-and-attachments.md#attach-a-copy); [2.1.2 Save to a Files space](2.1.2-ideas-and-attachments.md#save-to-a-files-space); screen: [Task page › Files space links](screens/task-page.md#files-space-links)
- **Files space storage: where it is set, the storage port, The Office's own folder (`.office/`), writing in parts, the local disk, S3-compatible providers and their required features, SMB and its fallback, the index of files, the connection check and Unreachable, the local disk's default folder, upload part size**: [2.17 Storage](2.17-files-space.md#storage); [2.17 The storage port](2.17-files-space.md#the-storage-port); [2.17 The Office's own folder](2.17-files-space.md#the-offices-own-folder); [2.17 Writing in parts](2.17-files-space.md#writing-in-parts); [2.17 Upload part size](2.17-files-space.md#upload-part-size); [2.17 Local disk](2.17-files-space.md#local-disk); [2.17 Local disk folder](2.17-files-space.md#local-disk-folder); [2.17 S3-compatible providers](2.17-files-space.md#s3-compatible-providers); [2.17 SMB](2.17-files-space.md#smb); [2.17 The index](2.17-files-space.md#the-index); [2.17 Connection check](2.17-files-space.md#connection-check); [Settings › Files spaces](screens/settings.md#files-spaces)
- **Files space files: folders and files and how a file is judged, names, uploads and downloads, a name already there, moving and copying, files written outside The Office, Rescan, upload size limit, unfinished uploads**: [2.17 Folders and files](2.17-files-space.md#folders-and-files); [2.17 Names](2.17-files-space.md#names); [2.17 Uploads](2.17-files-space.md#uploads); [2.17 Downloads](2.17-files-space.md#downloads); [2.17 A name already there](2.17-files-space.md#a-name-already-there); [2.17 Moving, renaming and copying](2.17-files-space.md#moving-renaming-and-copying); [2.17 Files written outside The Office](2.17-files-space.md#files-written-outside-the-office); [2.17 Upload size limit](2.17-files-space.md#upload-size-limit); [2.17 Unfinished uploads](2.17-files-space.md#unfinished-uploads)
- **Files space extras in the first release: a full storage, a file's versions in the bin and Restore this version, search by name and `search_files_spaces`, preview, editing a text file and the editable text size, what the first release leaves out**: [2.17 A full storage](2.17-files-space.md#a-full-storage); [2.17 Versions](2.17-files-space.md#versions); [2.17 Search](2.17-files-space.md#search); [2.17 Preview](2.17-files-space.md#preview); [2.17 Editing a text file](2.17-files-space.md#editing-a-text-file); [2.17 Editable text size](2.17-files-space.md#editable-text-size); [2.17 Not in the first release](2.17-files-space.md#not-in-the-first-release)
- **History of a Files space, changes on the work's History, Files space Notifications, Files spaces in System health, space left, how long History is kept, how often storage is read**: [2.17 A Files space's History](2.17-files-space.md#a-files-spaces-history); [2.17 History kept](2.17-files-space.md#history-kept); [2.17 Changes on the work's History](2.17-files-space.md#changes-on-the-works-history); [2.17 Notifications](2.17-files-space.md#notifications); [2.17 System health](2.17-files-space.md#system-health); [2.17 Storage readings in System health](2.17-files-space.md#storage-readings-in-system-health); [2.11.3 Files spaces](2.11.3-system-health.md#files-spaces); screen: [Stats › Files spaces block](screens/stats.md#files-spaces-block)
- **Changing a Files space's storage, Copy the files there, Use what is there, the copy and a copy failing halfway**: [2.17 Changing a Files space's storage](2.17-files-space.md#changing-a-files-spaces-storage); [2.17 The copy](2.17-files-space.md#the-copy); [2.17 Changing storage](2.17-files-space.md#changing-storage)
- **The Files module: what it owns, how Work, Conversations, Projects, People and Engine reach it, `FilesSpaceEntries`, `FilesSpaceLinkedFrom`, `WorkPlaces`, its contracts and first migrations**: [5.3 Files is its own module](5.3-modules.md#files-is-its-own-module); [5.3 Files is reached through ports of the reader's own](5.3-modules.md#files-is-reached-through-ports-of-the-readers-own); [5.3 The Files space's contracts](5.3-modules.md#the-files-spaces-contracts); [5.3 The Files space's first migrations](5.3-modules.md#the-files-spaces-first-migrations); [2.17 Architecture](2.17-files-space.md#architecture)
- **Files space on the direct and Compose installs, `docker-compose.override.yml`, the SMB fallback mount, Files space backups, Files spaces in a test instance**: [2.17 On the direct and Compose installs](2.17-files-space.md#on-the-direct-and-compose-installs); [2.17 Backups](2.17-files-space.md#backups); [2.17 Test instances](2.17-files-space.md#test-instances); [2.17 Files spaces in a test instance](2.17-files-space.md#files-spaces-in-a-test-instance); [6 Test instances](6-permissions-and-safety.md#test-instances)
- **Files space by Agents: the Files space tool area, Read files and Write files, the work's places, its Office tools (`copy_to_worktree`, `save_to_files_space` among them), reach from a worktree and the hook, two writers on one file and the change tag, Threads that write, the Files spaces in a Brief, Agents ask before writing elsewhere**: [2.17 Agents in the Files space](2.17-files-space.md#agents-in-the-files-space); [2.17 The work's places](2.17-files-space.md#the-works-places); [2.17 Agents ask before writing elsewhere](2.17-files-space.md#agents-ask-before-writing-elsewhere); [2.17 The Files space's Office tools](2.17-files-space.md#the-files-spaces-office-tools); [2.17 Reaching a Files space from a worktree](2.17-files-space.md#reaching-a-files-space-from-a-worktree); [2.17 Two writers on one file](2.17-files-space.md#two-writers-on-one-file); [2.17 Threads that write](2.17-files-space.md#threads-that-write); [6 The Files space by Agents](6-permissions-and-safety.md#the-files-space-by-agents); [6 Authority by role](6-permissions-and-safety.md#authority-by-role); [2.5 The Brief](2.5-context-policy.md#the-brief)
- **Files space picker**: screen: [Files space picker](screens/files-space-picker.md)
- **Files to change**: [2.1.4 Initiative](2.1.4-initiatives.md#initiative); screen: [Task page › Overview](screens/task-page.md#overview)
- **Fire alarm, Sound the alarm**: [2.8 The alarm](2.8-fire-alarm.md#the-alarm); screen: [Shell › Fire alarm control](screens/shell.md#fire-alarm-control)
- **Safe pause ASAP, Safe pause after the current Stages, Safe pause after the current Tasks (the fire alarm's ways)**: [2.8 Safe pause ASAP](2.8-fire-alarm.md#safe-pause-asap); [2.8 Safe pause after the current Stages](2.8-fire-alarm.md#safe-pause-after-the-current-stages); [2.8 Safe pause after the current Tasks](2.8-fire-alarm.md#safe-pause-after-the-current-tasks); [2.8 Making it stricter](2.8-fire-alarm.md#making-it-stricter); screen: [Shell › Fire alarm control](screens/shell.md#fire-alarm-control)
- **First-run setup**: [2.10 First-run setup](2.10-users-and-signing-in.md#first-run-setup); screen: [Sign in › First user](screens/sign-in.md#first-user)
- **Found while working on (a Task's, an Idea's), the default link from a Thread on a Task**: [2.1.3 Found while working on](2.1.3-tasks.md#found-while-working-on); [6 A person's Office tools](6-permissions-and-safety.md#a-persons-office-tools); screens: [Task page › Found while working on](screens/task-page.md#found-while-working-on), [Ideas section › Idea card](screens/ideas.md#idea-card)
- **Forced model and effort (Force this model and effort for everyone), a Project's setting for a person**: [5.4.5 The model and effort cascade](5.4.5-engines-and-cascade.md#the-model-and-effort-cascade); screen: [Project page › Engine](screens/project-page.md#engine)

- **Feature switch, Connected devices / Test targets / GitHub issues / Run environment switches**: [2.1.1 Feature switches](2.1.1-projects.md#feature-switches); [2.1.1 Onboarding a Project](2.1.1-projects.md#onboarding-a-project); screen: [Project page › Features](screens/project-page.md#features)

### G

- **Gate**: [2.3.3 Gates](2.3.3-gates-and-checks.md#gates); screen: [Task page › Gate](screens/task-page.md#gate)
- **A Gate in Auto mode, put to the Reviews holder or the CTO**: [2.3.3 Gates in Auto mode](2.3.3-gates-and-checks.md#gates-in-auto-mode); [2.1.5 Gates in Auto mode](2.1.5-planning-and-start.md#gates-in-auto-mode); [2.4.3 In Auto mode](2.4.3-consultations.md#in-auto-mode); screens: [Task page › Gate](screens/task-page.md#gate), [Decision card](screens/decision-card.md)
- **Git state, `read_git_state`, The Office's own clone**: [5.5 Git state by Office tools](5.5-git-and-isolation.md#git-state-by-office-tools); [6 Tool areas](6-permissions-and-safety.md#tool-areas) (Core)
- **Git-state operation, Release a worktree, Discard uncommitted changes, fast-forward a branch, detach The Office's clone, Branches and worktrees**: [5.5 Git-state operations](5.5-git-and-isolation.md#git-state-operations); [5.5 Safety rules](5.5-git-and-isolation.md#safety-rules); [5.5 The record of git-state operations](5.5-git-and-isolation.md#the-record-of-git-state-operations); [6 Git state by Agents](6-permissions-and-safety.md#git-state-by-agents)
- **GitHub issue, Import issues, auto-import**: [2.1.1 GitHub issues](2.1.1-projects.md#github-issues); [2.3.4 The Task's commit message](2.3.4-publish.md#the-tasks-commit-message) (`Fixes #n`); screen: [Project page › GitHub issues](screens/project-page.md#github-issues)
- **Grafana read address, Read token**: [5.2 Stats reads Grafana](5.2-stack.md#stats-reads-grafana); [5.2 The bundled Grafana](5.2-stack.md#the-bundled-grafana)

### H

- **Handover note**: [2.5 Handover note](2.5-context-policy.md#handover-note); screen: [Thread › Handover note prefilled](screens/thread.md#handover-note-prefilled)
- **Hard switch (one of four named groups of authority settings)**: [6 Hard switches](6-permissions-and-safety.md#hard-switches); [6 Authority](6-permissions-and-safety.md#authority); [2.2 Authority and Hard switches](2.2-people.md#authority-and-hard-switches)
- **Health reading, Statement shape**: [2.11.3 System health](2.11.3-system-health.md#system-health); [2.11.3 Routes are named by their template, statements by their shape](2.11.3-system-health.md#routes-are-named-by-their-template-statements-by-their-shape)
- **History (of a Task, an Idea, an Initiative), the user who asked**: [2.1.3 History](2.1.3-tasks.md#history); screens: [Task page › History](screens/task-page.md#history-tab), [Ideas section › History](screens/ideas.md#history), [Initiative page › History](screens/initiative-page.md#history)

### I

- **Icon, Logo**: [2.1.1 Icon and Logo](2.1.1-projects.md#icon-and-logo); screen: [Project page › Appearance](screens/project-page.md#appearance)
- **Idea**: [2.1.2 Idea](2.1.2-ideas-and-attachments.md#idea); screen: [Ideas section](screens/ideas.md#ideas-section)
- **Initiative, Short name**: [2.1.4 Initiative](2.1.4-initiatives.md#initiative); screen: [Initiative page](screens/initiative-page.md#initiative-page)
- **Initiative's branch**: [5.5 The Initiative's branch](5.5-git-and-isolation.md#the-initiatives-branch); [2.3.4 Publishing into an Initiative's branch](2.3.4-publish.md#publishing-into-an-initiatives-branch)
- **Initiative's Pipeline**: [2.1.4 An Initiative's Pipeline](2.1.4-initiatives.md#an-initiatives-pipeline); screen: [Initiative page › Pipelines block](screens/initiative-page.md#pipelines-block)
- **Install inputs**: [5.5 Install inputs](5.5-git-and-isolation.md#install-inputs)
- **Installed app, Production, Test, its operations (Status, Logs, Restart, Back up, Update) and their commands, Run as, Notes, version and health, Texts to hide, Connection lost**: [2.18 Installed app](2.18-installed-apps.md#installed-app); [2.18 Operations and commands](2.18-installed-apps.md#operations-and-commands); [2.18 Version and health](2.18-installed-apps.md#version-and-health); [2.18 Logs](2.18-installed-apps.md#logs); [2.18 Notes](2.18-installed-apps.md#notes); [2.18 Changing an app](2.18-installed-apps.md#changing-an-app); [2.18 Examples](2.18-installed-apps.md#examples); screen: [Project page › Installed apps](screens/project-page.md#installed-apps)
- **An Installed app's permissions (Off, Asked first, Allowed), levels (Nothing, Look only, Look and approved operations, Full access, Custom), approvals, its record, Installed apps by Agents**: [2.18 Permissions](2.18-installed-apps.md#permissions); [2.18 With Authority](2.18-installed-apps.md#with-authority); [2.18 Full access](2.18-installed-apps.md#full-access); [2.18 The record](2.18-installed-apps.md#the-record); [6 Installed apps by Agents](6-permissions-and-safety.md#installed-apps-by-agents); screen: [Project page › An Installed app's permissions](screens/project-page.md#an-installed-apps-permissions)
- **Install on a device, Installing, Installed, Install time**: [2.12 Install on a device](2.12-test-instances.md#install-on-a-device); [2.12 Install time](2.12-test-instances.md#install-time); [2.13 One environment at a time](2.13-connected-devices.md#one-environment-at-a-time); screen: [Project page › Test targets](screens/project-page.md#test-targets)

### J

- **Join, Walk**: [2.3.2 A Pipeline is a flow](2.3.2-flows.md#a-pipeline-is-a-flow); [2.3.2 The Pipeline's order](2.3.2-flows.md#the-pipelines-order)

### K

- **Knowledge base**: [6 The knowledge base](6-permissions-and-safety.md#the-knowledge-base); [2.5 The Brief](2.5-context-policy.md#the-brief)

### L

- **Language server**: [5.4.1 Language servers for Agents](5.4.1-engine-kinds.md#language-servers-for-agents); [6 Language servers run Project code](6-permissions-and-safety.md#language-servers-run-project-code)
- **Leaves the workstation**: [2.15 Leaves the workstation](2.15-actions.md#leaves-the-workstation); [6 Actions](6-permissions-and-safety.md#actions); screen: [Project page › The Run window](screens/project-page.md#the-run-window)
- **Lent to a Task, Use a Project device**: [2.13 Lent to a Task](2.13-connected-devices.md#lent-to-a-task); screen: [Task page › Devices](screens/task-page.md#devices-tab)
- **Launcher, Office updater**: [5.1.2 Updating The Office](5.1.2-updates-and-restarts.md#updating-the-office); [5.1.2 Restarting The Office](5.1.2-updates-and-restarts.md#restarting-the-office)
- **Agents on Now**: [2.2 What each person is doing now](2.2-people.md#what-each-person-is-doing-now); screen: [Now › Agents](screens/now.md#agents)
- **Link card, Office status**: [2.2 What each person is doing now](2.2-people.md#what-each-person-is-doing-now); screen: [Thread › Lines and cards in the log](screens/thread.md#lines-and-cards-in-the-log)
- **Linked Stage, Take the template's, Unlink**: [2.3.1 A Stage linked to its Stage template](2.3.1-stages.md#a-stage-linked-to-its-stage-template); [2.3.5 Editing a template with linked Stages](2.3.5-library.md#editing-a-template-with-linked-stages); screen: [Pipeline flow editor › Stage templates](screens/pipeline-flow-editor.md#stage-templates); [Settings › Pipelines](screens/settings.md#pipelines)
- **Link to a Files space's file or folder: where it is linked, following moves, In the bin, Deleted, Gone, folder links, Agents reading through links, folder link listing**: [2.17 Linking files and folders](2.17-files-space.md#linking-files-and-folders); [2.17 Where files and folders are linked](2.17-files-space.md#where-files-and-folders-are-linked); [2.17 A link follows its file](2.17-files-space.md#a-link-follows-its-file); [2.17 What a link shows](2.17-files-space.md#what-a-link-shows); [2.17 Folder links](2.17-files-space.md#folder-links); [2.17 Agents and links](2.17-files-space.md#agents-and-links); [2.17 Folder link listing](2.17-files-space.md#folder-link-listing); [2.4.4 Mentioning a file or folder](2.4.4-messages.md#mentioning-a-file-or-folder); screens: [Thread › Mentions](screens/thread.md#mentions), [Task page › Files space links](screens/task-page.md#files-space-links), [Initiative page › Attachments](screens/initiative-page.md#attachments)
- **Linked identity**: [2.10 Linking](2.10-users-and-signing-in.md#linking); screen: [Account › Linked identities](screens/account.md#linked-identities)
- **Live view**: screen: [Live view](screens/live-view.md#live-view); [2.2 A person's headline state on the Live view](2.2-people.md#a-persons-headline-state-on-the-live-view)
- **Lockout**: [2.10 Slow-down and lockout](2.10-users-and-signing-in.md#slow-down-and-lockout); [2.10 Wrong tries](2.10-users-and-signing-in.md#wrong-tries)

### M

- **Mark**: [4 Project mark](4-ux-direction.md#project-mark); [4.1 Marks and their words](4.1-ui-rules.md#marks-and-their-words); screen: [Work board › Marks](screens/work-board.md#marks)
- **MCP server**: [5.4.1 MCP servers for Agents](5.4.1-engine-kinds.md#mcp-servers-for-agents); [5.3 MCP servers is its own module](5.3-modules.md#mcp-servers-is-its-own-module); screen: [Settings › MCP servers](screens/settings.md#mcp-servers)
- **Memory, Memory note**: [2.2 Shared memory](2.2-people.md#shared-memory); screen: [People › Memory tab](screens/people.md#memory-tab)
- **Mention, of a Server or an Installed app too**: [2.4.4 Mentions](2.4.4-messages.md#mentions); screen: [Thread › Mentions](screens/thread.md#mentions)
- **Menu drawn over the page, menu items, focus in a menu**: [4.1 Menus drawn over the page](4.1-ui-rules.md#menus-drawn-over-the-page)
- **Merge method**: [2.3.4 Publish](2.3.4-publish.md#publish); screen: [Pull requests › Merge window](screens/pull-requests.md#merge-window)
- **Merge the base first**: [2.3.1 An Agent Stage may merge the base first](2.3.1-stages.md#an-agent-stage-may-merge-the-base-first)
- **Model and effort cascade, a person's Model and effort per engine type, the Stage's effort**: [5.4.5 Two cascades](5.4.5-engines-and-cascade.md#two-cascades); [5.4.5 The model and effort cascade](5.4.5-engines-and-cascade.md#the-model-and-effort-cascade); [5.4.5 A session whose engine changes](5.4.5-engines-and-cascade.md#a-session-whose-engine-changes); screens: [People › Role card tab](screens/people.md#role-card-tab), [Pipeline flow editor › Stage panel](screens/pipeline-flow-editor.md#stage-panel)
- **Model price**: [2.11.2 Estimated cost](2.11.2-tokens-and-cost.md#estimated-cost); [5.2 Estimated cost](5.2-stack.md#estimated-cost)
- **Move**: [2.1.3 Moving a Task](2.1.3-tasks.md#moving-a-task); screen: [Task page › Move to another Project](screens/task-page.md#move-to-another-project)

### N

- **No bypass, Agents change Office state only through Office tools, the hook's loopback rule**: [6 No bypass](6-permissions-and-safety.md#no-bypass); [6 Build rules](6-permissions-and-safety.md#build-rules)
- **Not the code's, `report_ci_failure_not_the_codes`**: [2.1.1 CI failure Tasks](2.1.1-projects.md#ci-failure-tasks); [2.7 CI failure Outcomes](2.7-notifications.md#ci-failure-outcomes)
- **Notification**: [2.7 A Notification](2.7-notifications.md#a-notification); [2.7 Kinds](2.7-notifications.md#kinds)

### O

- **Office action, its area, group and default authority**: [2.4.4 Office actions in Threads](2.4.4-messages.md#office-actions-in-threads); [5.4.1 Office actions](5.4.1-engine-kinds.md#office-actions); [2.1.3 Office actions on a Task](2.1.3-tasks.md#office-actions-on-a-task); [2.1.4 Office actions on an Initiative](2.1.4-initiatives.md#office-actions-on-an-initiative)
- **Office limits' In use panels, an engine's use in the office day (`/in-use`, `/settings/usage/today`)**: [2.1.5 Usage estimates](2.1.5-planning-and-start.md#usage-estimates); [2.12 Test instances at once](2.12-test-instances.md#test-instances-at-once); [2.15 Actions at once](2.15-actions.md#actions-at-once); [5.5 The other limits of run environments](5.5-git-and-isolation.md#the-other-limits-of-run-environments); screen: [Settings › Office limits](screens/settings.md#office-limits)
- **Office tools, a person's (the same in every Thread the user talks to them in), what each Thread kind adds**: [6 A person's Office tools](6-permissions-and-safety.md#a-persons-office-tools); [2.4.1 What each Thread adds](2.4.1-threads.md#what-each-thread-adds)
- **Office command, Skill command**: [2.4.4 Commands in the message box](2.4.4-messages.md#commands-in-the-message-box); [2.6 Skill commands](2.6-skills.md#skill-commands); screen: [Thread › Commands](screens/thread.md#commands)
- **Office device helper, the relay**: [2.13 The relay](2.13-connected-devices.md#the-relay); [2.13 The helper's start and stop](2.13-connected-devices.md#the-helpers-start-and-stop); [2.13 What the image needs](2.13-connected-devices.md#what-the-image-needs); [5.5 The Office device helper in a run environment](5.5-git-and-isolation.md#the-office-device-helper-in-a-run-environment); [5.3 Devices uses Run environments through their public interface](5.3-modules.md#devices-uses-run-environments-through-their-public-interface)
- **Office identity, Office ssh key, Trusted host, Unconfirmed host, Sign in with GitHub**: [5.5 The Office identity](5.5-git-and-isolation.md#the-office-identity); [5.3 Office identity is its own module](5.3-modules.md#office-identity-is-its-own-module); [2.3.4 The Office's own credentials for publishing](2.3.4-publish.md#the-offices-own-credentials-for-publishing); screen: [Settings › Office identity](screens/settings.md#office-identity)
- **Office instructions**: [2.2 Office instructions](2.2-people.md#office-instructions); screen: [Settings › Office instructions](screens/settings.md#office-instructions)
- **Office Manager**: [2.2 Office Manager](2.2-people.md#office-manager)
- **Serial board, serial path, DTR/RTS reset, the Devices section's notices**: [2.13 Serial boards](2.13-connected-devices.md#serial-boards); [2.13 RFC 2217 port](2.13-connected-devices.md#rfc-2217-port); [2.13 Notices](2.13-connected-devices.md#notices); [2.13 Serial path](2.13-connected-devices.md#serial-path); [2.13 The round trip](2.13-connected-devices.md#the-round-trip); screen: [Task page › Devices](screens/task-page.md#devices-tab)
- **OFFICE_CONNECTED_DEVICES, ANDROID_SERIAL**: [2.13 What Agents see](2.13-connected-devices.md#what-agents-see); [5.5 The Office device helper in a run environment](5.5-git-and-isolation.md#the-office-device-helper-in-a-run-environment)
- **Office release, Office update, Office restart**: [5.1.1 Released versions](5.1.1-releases-and-installs.md#released-versions); [5.1.2 Updating The Office](5.1.2-updates-and-restarts.md#updating-the-office); [5.1.2 Restarting The Office](5.1.2-updates-and-restarts.md#restarting-the-office)
- **The Office was updated, Reload the page, the web app's build**: [5.1.2 Updating The Office](5.1.2-updates-and-restarts.md#updating-the-office); screen: [Shell › Office messages slot](screens/shell.md#office-messages-slot)
- **Office-wide Pipeline, Pipeline library**: [2.3.5 Library](2.3.5-library.md#library); screen: [Settings › Pipelines](screens/settings.md#pipelines)
- **Off-board Task, Onboard Task, Retry**: [2.1.3 Off-board Tasks](2.1.3-tasks.md#off-board-tasks); screen: [Project page › Following an Off-board Task](screens/project-page.md#following-an-off-board-task); [Now › Needs you](screens/now.md#needs-you); [Task page › Head](screens/task-page.md#head)
- **Onboarding, Onboard, Onboard again, Onboarding history**: [2.1.1 Onboarding a Project](2.1.1-projects.md#onboarding-a-project); screen: [Project page › Onboarding](screens/project-page.md#onboarding)
- **One-time password**: [2.10 The one-time password](2.10-users-and-signing-in.md#the-one-time-password)
- **Open page**: [2.4.4 Open page](2.4.4-messages.md#open-page); screen: [Thread › Open page](screens/thread.md#open-page)
- **Out of reach, Reported met**: [2.3.3 Statements Out of reach](2.3.3-gates-and-checks.md#statements-out-of-reach); [2.3.3 Reports count across Stages](2.3.3-gates-and-checks.md#reports-count-across-stages-and-the-check-runs-before-publish)
- **Overlap**: [2.1.5 Overlaps at Start](2.1.5-planning-and-start.md#overlaps-at-start)
- **Overview, a Project's dashboard, Recent activity**: [2.1.1 Recent activity](2.1.1-projects.md#recent-activity); screen: [Project page › Overview](screens/project-page.md#overview), [Project page › Recent activity tile](screens/project-page.md#recent-activity-tile)

### P

- **Palette**: [4 Palettes](4-ux-direction.md#palettes); [4 Palette](4-ux-direction.md#palette); screen: [Shell › Theme menu](screens/shell.md#theme-menu)
- **Page bridge, Shared tab, Share this tab, Read the page, Operate the page, `list_shared_tabs`, `read_page`, `read_console`, `read_network`, `page_performance`, `read_app_state`, `click`, `type_text`, `press_keys`, `scroll`, `go_to_route`, `run_script`**: [2.16 Page bridge](2.16-page-bridge.md#page-bridge); [2.16 Shared tab](2.16-page-bridge.md#shared-tab); [2.16 Reading the shared tab](2.16-page-bridge.md#reading-the-shared-tab); [2.16 Operate access](2.16-page-bridge.md#operate-access); [2.16 Operating the shared tab](2.16-page-bridge.md#operating-the-shared-tab); [6 Page bridge](6-permissions-and-safety.md#page-bridge); screens: [Shell › Share this tab](screens/shell.md#share-this-tab)
- **Passkey**: [2.10 Ways to sign in](2.10-users-and-signing-in.md#ways-to-sign-in); screen: [Account › Passkeys](screens/account.md#passkeys)
- **Park, Parked, Unpark, Wait for Tasks**: [2.4.5 Park and Unpark](2.4.5-stopping-and-restarts.md#park-and-unpark); screen: [Task page › Run controls](screens/task-page.md#run-controls)
- **Pause the Initiative, Resume the Initiative**: [2.1.4 Pause the Initiative](2.1.4-initiatives.md#pause-the-initiative); [2.8 The alarm and an Initiative's Pause](2.8-fire-alarm.md#the-alarm-and-an-initiatives-pause)
- **Pinned version, Source, Update (skills)**: [2.6 The pinned version](2.6-skills.md#the-pinned-version); [2.6 Installing from a source](2.6-skills.md#installing-from-a-source); [2.6 Updates are flagged, then proposed](2.6-skills.md#updates-are-flagged-then-proposed)
- **Pipeline**: [2.3.2 A Pipeline is a flow](2.3.2-flows.md#a-pipeline-is-a-flow); screen: [Pipeline flow editor](screens/pipeline-flow-editor.md#pipeline-flow-editor)
- **Pipeline's order, Move earlier, Move later**: [2.3.2 The Pipeline's order](2.3.2-flows.md#the-pipelines-order); screen: [Pipeline flow editor › Moving a Stage in the order](screens/pipeline-flow-editor.md#moving-a-stage-in-the-order)
- **Pipeline rail**: screen: [Task page › Pipeline rail](screens/task-page.md#pipeline-rail)
- **Pipeline diagram**: screen: [Task page › Pipeline diagram](screens/task-page.md#pipeline-diagram)
- **Pipeline heat, Stats' Pipelines section, a round that went wrong**: [2.11.4 Pipeline heat](2.11.4-pipeline-heat.md#pipeline-heat); [2.11.4 A round that went wrong](2.11.4-pipeline-heat.md#a-round-that-went-wrong); screen: [Stats › Pipeline heat](screens/stats.md#pipeline-heat)
- **Pipeline for publishing a branch, Stages ticked by default**: [2.1.1 Project settings](2.1.1-projects.md#project-settings); [2.3.4 The Publish a branch Pipeline](2.3.4-publish.md#the-publish-a-branch-pipeline); screen: [Project page › Pipeline for publishing a branch](screens/project-page.md#pipeline-for-publishing-a-branch)
- **Plan the Initiative**: [2.1.4 Plan the Initiative](2.1.4-initiatives.md#plan-the-initiative)
- **Position (a Stage's), End's position, snapping, guides, the narrow view's bands, the move to positions**: [2.3.2 A Stage's position](2.3.2-flows.md#a-stages-position); [2.3.5 The move to positions](2.3.5-library.md#the-move-to-positions); screens: [Pipeline flow editor › Moving a Stage](screens/pipeline-flow-editor.md#moving-a-stage), [Pipeline flow editor › Narrow view](screens/pipeline-flow-editor.md#narrow-view)
- **Preset, a preset's default vs set**: [2.2 Presets](2.2-people.md#presets); [6 Authority by role](6-permissions-and-safety.md#authority-by-role)
- **Process, Sub-agent**: [2.9.1 Sub-agents and Processes](2.9.1-the-model.md#sub-agents-and-processes); screen: [Thread › Sub-agents and Processes](screens/thread.md#sub-agents-and-processes)
- **Project**: [2.1.1 Project](2.1.1-projects.md#project); screen: [Projects page](screens/projects.md#projects-page-and-add-a-project)
- **Project device, at rest, in use, Paired, Didn't answer, Not paired, Over USB**: [2.13 A Project's device](2.13-connected-devices.md#a-projects-device); [2.13 At rest and in use](2.13-connected-devices.md#at-rest-and-in-use); [2.13 A Project device over USB](2.13-connected-devices.md#a-project-device-over-usb); [2.13 One environment at a time](2.13-connected-devices.md#one-environment-at-a-time); [2.13 Removing a Project device](2.13-connected-devices.md#removing-a-project-device); screen: [Project page › Devices](screens/project-page.md#devices)
- **Pairing a Project device, pairing environment**: [2.13 Pairing a Project device](2.13-connected-devices.md#pairing-a-project-device); [5.5 A pairing environment](5.5-git-and-isolation.md#a-pairing-environment); screen: [Project page › Devices](screens/project-page.md#devices)
- **Project picker, Find a Project, quick picks**: screen: [Shell › Project picker](screens/shell.md#project-picker)
- **Project filter**: [2.1.6 Saved views and the Project filter](2.1.6-board-and-search.md#saved-views-and-the-project-filter); screen: [Shell › Project filter](screens/shell.md#project-filter)
- **Project limit, Task limit**: [2.1.1 Project limit](2.1.1-projects.md#project-limit); [2.2 Limits](2.2-people.md#limits)
- **Project Pipeline**: [2.3.5 Project Pipelines](2.3.5-library.md#project-pipelines); screen: [Project page › Pipelines](screens/project-page.md#pipelines)
- **Project setting change, `GET /api/projects/:id/setting-changes`**: [6 Project settings by Agents](6-permissions-and-safety.md#project-settings-by-agents), "The record"; screen: [Project page › Recent activity tile](screens/project-page.md#recent-activity-tile)
- **Project's own stand-in list, Use this Project's own list**: [5.4.6 A Project's own list](5.4.6-stand-in-engines-and-usage-windows.md#a-projects-own-list); screen: [Project page › Engine](screens/project-page.md#engine)
- **Prompt template**: [2.2 Prompt templates](2.2-people.md#prompt-templates); [5.3 Prompt templates is its own module](5.3-modules.md#prompt-templates-is-its-own-module); screen: [Settings › Prompt templates](screens/settings.md#prompt-templates)
- **Proposal**: [2.3.2 Route and condition Proposals](2.3.2-flows.md#route-and-condition-proposals); [2.3.5 Proposals](2.3.5-library.md#proposals); [2.3.5 Project commands by Proposal and by hand](2.3.5-library.md#project-commands-by-proposal-and-by-hand); screen: [Task page › Pipeline proposal](screens/task-page.md#pipeline-proposal)
- **Proposals and approvals, the generic Proposal (kind office-action), a call ruled Proposal, approval card**: [2.4.2 Proposals and approvals](2.4.2-decisions.md#proposals-and-approvals); [6 Authority](6-permissions-and-safety.md#authority)
- **Public address**: [5.1 The public address](5.1-shape.md#the-public-address); [2.10 Which ways work on which address](2.10-users-and-signing-in.md#which-ways-work-on-which-address)
- **Publish a branch Task, Publish a branch window, `publish_branch`**: [2.1.3 Publish a branch Tasks](2.1.3-tasks.md#publish-a-branch-tasks); [2.3.4 A Publish a branch Task's Publish](2.3.4-publish.md#a-publish-a-branch-tasks-publish); [6 Publish a branch by Agents](6-permissions-and-safety.md#publish-a-branch-by-agents); screen: [Publish a branch window](screens/publish-a-branch.md)
- **Publish a branch Pipeline, Review the diff**: [2.3.4 The Publish a branch Pipeline](2.3.4-publish.md#the-publish-a-branch-pipeline); [2.3.5 Built-ins](2.3.5-library.md#built-ins)
- **Publish Stage, Publish's results (Published, Nothing to publish, Conflict, After publishing failed)**: [2.3.4 Publish](2.3.4-publish.md#publish); [2.3.4 Publish's results](2.3.4-publish.md#publishs-results); screen: [Pipeline flow editor › Routes out](screens/pipeline-flow-editor.md#routes-out)
- **Publishing Task**: [2.1.4 Publishing Tasks](2.1.4-initiatives.md#publishing-tasks); [2.3.4 A Publishing Task's Publish](2.3.4-publish.md#a-publishing-tasks-publish)
- **Pull request**: [2.3.4 The Office records the pull requests it opens](2.3.4-publish.md#the-office-records-the-pull-requests-it-opens-and-refreshes-them-every-minute); [2.1.6 The Pull requests section](2.1.6-board-and-search.md#the-pull-requests-section); screen: [Pull requests section](screens/pull-requests.md#pull-requests-section)

### Q

- **Blockers first in the queue**: [2.1.5 Blockers first in the queue](2.1.5-planning-and-start.md#blockers-first-in-the-queue); screen: [Work board › Dragging](screens/work-board.md#dragging)
- **Queue, Short reason**: [2.1.5 A queue for Start](2.1.5-planning-and-start.md#a-queue-for-start); screen: [Work board › Queue for Start](screens/work-board.md#queue-for-start)
- **Quiet hours**: [2.7 Quiet hours hold the desktop](2.7-notifications.md#quiet-hours-hold-the-desktop); screen: [Account › Notifications](screens/account.md#notifications)

### R

- **Ready to shape, ready to start (the nudge on Now)**: [2.7 Ready to shape and ready to start on Now](2.7-notifications.md#ready-to-shape-and-ready-to-start-on-now); [2.4.2 Waiting for you](2.4.2-decisions.md#waiting-for-you); [2.1.7 An item's state](2.1.7-roadmaps.md#an-items-state); screen: [Now › Waiting for you](screens/now.md#waiting-for-you)
- **Reading the database, `query_database`**: [6 Reading the database](6-permissions-and-safety.md#reading-the-database); [2.2 Caretaker](2.2-people.md#caretaker)
- **Re-run command**: [2.1.1 The re-run command](2.1.1-projects.md#the-re-run-command); screen: [Project page › Commands](screens/project-page.md#commands)
- **Recovery code**: [2.10 Recovery codes](2.10-users-and-signing-in.md#recovery-codes); screen: [Account › Recovery codes](screens/account.md#recovery-codes)
- **Reopen, reopen a Dropped Task**: [2.1.3 Reopen](2.1.3-tasks.md#reopen); screen: [Task page › Reopen window](screens/task-page.md#reopen-window)
- **Repository file browser**: screen: [Project page › Files](screens/project-page.md#files)
- **Repository URL**: [5.5 Clones](5.5-git-and-isolation.md#clones); screen: [Projects › A git URL](screens/projects.md#a-git-url)
- **Request**: [2.2 Calls](2.2-people.md#calls); [2.4.3 Calls from chats](2.4.3-consultations.md#calls-from-chats)
- **Request traces**: [5.2 Which traces are kept](5.2-stack.md#which-traces-are-kept); screen: [Settings › Telemetry](screens/settings.md#telemetry)
- **Resolve**: [2.3.4 The Resolve Stage](2.3.4-publish.md#the-resolve-stage); [2.3.4 Resolve conflicts](2.3.4-publish.md#resolve-conflicts); screen: [Pull requests › Resolve conflicts](screens/pull-requests.md#resolve-conflicts)
- **Roadmap, its items, an item's state, order, progress, archiving a Roadmap, Office actions on a Roadmap**: [2.1.7 Roadmap](2.1.7-roadmaps.md#roadmap); [2.1.7 Items](2.1.7-roadmaps.md#items); [2.1.7 An item's state](2.1.7-roadmaps.md#an-items-state); [2.1.7 Order](2.1.7-roadmaps.md#order); [2.1.7 Progress](2.1.7-roadmaps.md#progress); [2.1.7 Archiving a Roadmap](2.1.7-roadmaps.md#archiving-a-roadmap); [2.1.7 What a Roadmap doesn't do](2.1.7-roadmaps.md#what-a-roadmap-doesnt-do); [2.1.7 Office actions on a Roadmap](2.1.7-roadmaps.md#office-actions-on-a-roadmap); [2.1.2 Capturing into a Roadmap](2.1.2-ideas-and-attachments.md#capturing-into-a-roadmap); [5.3 Roadmaps live in Work](5.3-modules.md#roadmaps-live-in-work); screen: [Roadmaps section](screens/roadmaps.md#roadmaps-section)
- **Role, Role card**: [2.2 Role](2.2-people.md#role); [2.2 Role card](2.2-people.md#role-card); screen: [People › Role card tab](screens/people.md#role-card-tab)
- **Route back, Route limit, When a limit runs out**: [2.3.2 A route's limit](2.3.2-flows.md#a-routes-limit); [2.3.2 When a limit runs out](2.3.2-flows.md#when-a-limit-runs-out); screen: [Pipeline flow editor › Routes out](screens/pipeline-flow-editor.md#routes-out)
- **Route drawing (Right angles, Curves)**: screen: [Pipeline flow editor › Route drawing](screens/pipeline-flow-editor.md#route-drawing)
- **Routine, its schedule, its runs (Skipped, catch-up, Run now), confirming one, Couldn't start, Can't run**: [2.20 Routine](2.20-routines.md#routine); [2.20 Schedule](2.20-routines.md#schedule); [2.20 A due run](2.20-routines.md#a-due-run); [2.20 When it can't run](2.20-routines.md#when-it-cant-run); [2.20 Runs](2.20-routines.md#runs); screen: [Project page › Routines](screens/project-page.md#routines)
- **Routine's usage cap, Parked by the cap**: [2.20 Usage cap](2.20-routines.md#usage-cap)
- **Routine's publishing, Ready to publish, a quiet end, findings, finding key, `open_finding`**: [2.20 Publishing](2.20-routines.md#publishing); [2.20 A quiet end](2.20-routines.md#a-quiet-end); [2.20 Findings](2.20-routines.md#findings)
- **Estimates against tokens used, learnt and the Planner's own, about right / too low / too high**: [2.11.2 Estimates against tokens used](2.11.2-tokens-and-cost.md#estimates-against-tokens-used); screen: [Stats › Estimates against tokens used](screens/stats.md#estimates-against-tokens-used)
- **Experiment, its states (Draft, Running, Held, Paused, Ended), Better found, Nothing better, the budget**: [2.21 Experiment](2.21-experiments.md#experiment); [2.21 States](2.21-experiments.md#states); [2.21 The budget](2.21-experiments.md#the-budget); screen: [Experiments section](screens/experiments.md)
- **What ends an Experiment, Pause and Stop**: [2.21 What ends it](2.21-experiments.md#what-ends-it); [2.21 Pause and Stop](2.21-experiments.md#pause-and-stop)
- **Score, score command, score's label, runs per try, checks, the starting score, Couldn't start (an Experiment)**: [2.21 The score command](2.21-experiments.md#the-score-command); [2.21 Reading a score](2.21-experiments.md#reading-a-score); [2.21 Checks](2.21-experiments.md#checks); [2.21 The start](2.21-experiments.md#the-start)
- **Try, Kept, Undone, No score, steady and varying scores, the smallest improvement, the ranking, `finish_try`, `end_tries`**: [2.21 A try](2.21-experiments.md#a-try); [2.21 Comparing a try](2.21-experiments.md#comparing-a-try); [2.21 The ranking](2.21-experiments.md#the-ranking); [2.21 Who runs the tries](2.21-experiments.md#who-runs-the-tries)
- **Files that may change, Locked files, the final check, Holds up**: [2.21 What may change](2.21-experiments.md#what-may-change); [2.21 The final check](2.21-experiments.md#the-final-check); [2.21 How it stays hidden](2.21-experiments.md#how-it-stays-hidden)
- **Giving way, an Experiment's usage cap, fire alarm and restarts**: [2.21 Giving way](2.21-experiments.md#giving-way); [2.21 The usage cap](2.21-experiments.md#the-usage-cap); [2.21 The fire alarm and restarts](2.21-experiments.md#the-fire-alarm-and-restarts)
- **An Experiment's session and Brief**: [2.21 What the Agent is told](2.21-experiments.md#what-the-agent-is-told); [2.21 When its session starts fresh](2.21-experiments.md#when-its-session-starts-fresh)
- **Make a Task from a try, what an Experiment keeps, removing one, who may use its Office tools**: [2.21 A Task from a try](2.21-experiments.md#a-task-from-a-try); [2.21 What is kept](2.21-experiments.md#what-is-kept); [2.21 Who may do what](2.21-experiments.md#who-may-do-what)
- **Run environment (On or Off), Set up run environment, a Task's run environment from its own branch, run environments after a restart**: [2.3.1 Script Stages in the run environment](2.3.1-stages.md#script-stages-in-the-run-environment); [5.5 Run environments after a restart](5.5-git-and-isolation.md#run-environments-after-a-restart); [2.1.3 Setting up the run environment](2.1.3-tasks.md#setting-up-the-run-environment); [5.5 Writing the run environment definition](5.5-git-and-isolation.md#writing-the-run-environment-definition); screen: [Project page › Run environment](screens/project-page.md#run-environment)
- **Run environment definition (what it may set), a run environment's image and its key, the compose CLI's environment**: [5.5 What a run environment definition may set](5.5-git-and-isolation.md#what-a-run-environment-definition-may-set); [5.5 A run environment's image](5.5-git-and-isolation.md#a-run-environments-image); [5.5 The compose CLI's environment](5.5-git-and-isolation.md#the-compose-clis-environment)
- **Run environment mounts, container path, git data in a run environment**: [5.5 A host folder's path in a run environment](5.5-git-and-isolation.md#a-host-folders-path-in-a-run-environment); [5.5 The repository's git data in a run environment](5.5-git-and-isolation.md#the-repositorys-git-data-in-a-run-environment)

### S

- **Sample chat (a test instance's)**: [2.12 The sample chat](2.12-test-instances.md#the-sample-chat)
- **Saved view**: [2.1.6 Saved views and the Project filter](2.1.6-board-and-search.md#saved-views-and-the-project-filter); screen: [Work board › Saved views](screens/work-board.md#saved-views)
- **Secret variable, Server value**: [5.5 Secret variables](5.5-git-and-isolation.md#secret-variables); [6 Secret variables](6-permissions-and-safety.md#secret-variables); screen: [Project page › Server values](screens/project-page.md#server-values)
- **Servers page, asking about a Server or an Installed app, Looks after Servers and Installed apps**: [2.18 Asking about a Server or an Installed app](2.18-installed-apps.md#asking-about-a-server-or-an-installed-app); [2.2 Duties](2.2-people.md#duties); screen: [Servers › Chat buttons](screens/servers.md#chat-buttons)
- **Server, its host key and states, the setup command, the guard, the restricted account, Server keys** (never an MCP server's Server values): [2.18 Server](2.18-installed-apps.md#server); [2.18 On the Server](2.18-installed-apps.md#on-the-server); [2.18 Keys](2.18-installed-apps.md#keys); screen: [Servers](screens/servers.md); [Project page › Server setup](screens/project-page.md#server-setup)
- **Setting a Project up (who does it, in a Stage, a Consultation or a chat)**: [2.2 Setting a Project up](2.2-people.md#setting-a-project-up); [2.3.1 Stage kinds](2.3.1-stages.md#stage-kinds)
- **Setup token**: [2.10 The setup token](2.10-users-and-signing-in.md#the-setup-token)
- **Shaping**: [2.1.4 Shaping without a CTO](2.1.4-initiatives.md#shaping-without-a-cto); [2.1.4 Initiative states](2.1.4-initiatives.md#initiative-states); screen: [Initiatives section › Shaping card](screens/initiatives-tab.md#shaping-card)
- **Side panels, one at a time**: [4 Side panels](4-ux-direction.md#side-panels); screen: [Shell › Needs you panel](screens/shell.md#needs-you-panel)
- **Sign out, Signed-in device**: [2.10 Signed-in devices](2.10-users-and-signing-in.md#signed-in-devices); screen: [Account › Signed-in devices](screens/account.md#signed-in-devices)
- **Sign-in starts per address, request bodies, open routes**: [2.10 What every request needs](2.10-users-and-signing-in.md#what-every-request-needs); [2.10 Sign-in starts](2.10-users-and-signing-in.md#sign-in-starts); [2.10 Request bodies](2.10-users-and-signing-in.md#request-bodies)
- **Skill**: [2.6 The library](2.6-skills.md#the-library); screen: [Settings › Skills](screens/settings.md#skills)
- **Skill use**: [2.6 Skill uses](2.6-skills.md#skill-uses); [2.6 A skill use](2.6-skills.md#a-skill-use)
- **Source branch (a Publish a branch Task's), allowed and refused sources**: [5.5 A Publish a branch Task's source branch](5.5-git-and-isolation.md#a-publish-a-branch-tasks-source-branch); [2.3.4 A Publish a branch Task's Publish](2.3.4-publish.md#a-publish-a-branch-tasks-publish)
- **Target branch (a Publish a branch Task's merge), fast-forwarded, The Office's clone detached, refusals**: [5.5 A Publish a branch Task's Target branch](5.5-git-and-isolation.md#a-publish-a-branch-tasks-target-branch)
- **Squash into one commit, Keep the commits**: [2.3.4 A Publish a branch Task's Publish](2.3.4-publish.md#a-publish-a-branch-tasks-publish); screen: [Publish a branch window › Fields](screens/publish-a-branch.md#fields)
- **Stage**: [2.3.1 Stage kinds](2.3.1-stages.md#stage-kinds); [2.3.1 What a Stage declares](2.3.1-stages.md#what-a-stage-declares)
- **Stage history**: [2.4.6 Reading the Stage history](2.4.6-reading-records.md#reading-the-stage-history); screen: [Task page › Stage history](screens/task-page.md#stage-history)
- **Stage retry**: [2.3.2 When a Stage fails](2.3.2-flows.md#when-a-stage-fails); [2.3.2 A route's limit](2.3.2-flows.md#a-routes-limit); [2.3.2 Sending a failed Script Stage back](2.3.2-flows.md#sending-a-failed-script-stage-back)
- **Stage template**: [2.3.5 Stage templates](2.3.5-library.md#stage-templates); screen: [Pipeline flow editor › Stage templates](screens/pipeline-flow-editor.md#stage-templates)
- **Stages line**: [2.3.5 Library](2.3.5-library.md#library); screen: [Settings › Pipelines](screens/settings.md#pipelines)
- **Stand-in Engine**: [5.4.6 Stand-in Engines](5.4.6-stand-in-engines-and-usage-windows.md#stand-in-engines); [5.4.6 A person's Thread switches](5.4.6-stand-in-engines-and-usage-windows.md#a-persons-thread-switches)
- **Stand-ins of another engine type**: [5.4.6 Stand-ins of another engine type](5.4.6-stand-in-engines-and-usage-windows.md#stand-ins-of-another-engine-type); [5.4.6 A running Stage switches](5.4.6-stand-in-engines-and-usage-windows.md#a-running-stage-switches)
- **Start past usage caps**: [2.1.5 Start past usage caps](2.1.5-planning-and-start.md#start-past-usage-caps); screen: [Task page › Start and the queue](screens/task-page.md#start-and-the-queue)
- **Start past the limit**: [2.1.5 Start past the limit](2.1.5-planning-and-start.md#start-past-the-limit); screen: [Task page › Start and the queue](screens/task-page.md#start-and-the-queue)
- **Start Ready Tasks**: [2.1.4 Start Ready Tasks](2.1.4-initiatives.md#start-ready-tasks); screen: [Work board › Start Ready Tasks](screens/work-board.md#start-ready-tasks)
- **Stats**: [2.11.1 What Stats shows](2.11.1-the-stats-page.md#what-stats-shows); screen: [Stats](screens/stats.md#stats)
- **Storage credentials (of a Files space)**: [2.17 Storage credentials](2.17-files-space.md#storage-credentials); [6 Secrets](6-permissions-and-safety.md#secrets); screen: [Settings › Files spaces](screens/settings.md#files-spaces)

### T

- **Tag**: [2.1.3 Tags](2.1.3-tasks.md#tags)
- **Target branch**: [2.1.3 Target branch](2.1.3-tasks.md#target-branch); [2.3.4 Publishing into the Target branch](2.3.4-publish.md#publishing-into-the-target-branch)
- **Test target, Hosted, Build to install, Install on a device, Deployed elsewhere, entry points only**: [2.12 Test target](2.12-test-instances.md#test-target); [2.12 Kinds](2.12-test-instances.md#kinds); [2.12 Entry points only](2.12-test-instances.md#entry-points-only); screen: [Project page › Test targets](screens/project-page.md#test-targets)
- **Test targets by Proposal, Set up test targets, test targets chat**: [2.12 Writing test targets](2.12-test-instances.md#writing-test-targets); [2.12 Set up test targets](2.12-test-instances.md#set-up-test-targets); [2.3.5 Built-ins](2.3.5-library.md#built-ins); screen: [Project page › Test targets](screens/project-page.md#test-targets)
- **Test instance, launching on a branch, linked to an Initiative, Building, Installing, Running, Stopped, Built, Installed, Failed**: [2.12 Test instance](2.12-test-instances.md#test-instance); [2.12 Linking to an Initiative](2.12-test-instances.md#linking-to-an-initiative); [2.12 Test instance states](2.12-test-instances.md#test-instance-states); [2.1.4 Test instances of an Initiative](2.1.4-initiatives.md#test-instances-of-an-initiative); [2.7 Test instance Outcomes](2.7-notifications.md#test-instance-outcomes); screens: [Initiative page › Test instances](screens/initiative-page.md#test-instances), [Project page › Test instances](screens/project-page.md#test-instances)
- **Test instance proxy, hand-off link, Proxy ports, Open's addresses**: [2.12 Reaching a Hosted instance](2.12-test-instances.md#reaching-a-hosted-instance); [5.1 The test instance proxy](5.1-shape.md#the-test-instance-proxy); [2.10 Signing in to a test instance](2.10-users-and-signing-in.md#signing-in-to-a-test-instance)
- **Build to install files, QR code link, build time, Kept Build to install files (linked and unlinked builds)**: [2.12 Build to install](2.12-test-instances.md#build-to-install); [2.12 Kept Build to install files](2.12-test-instances.md#kept-build-to-install-files); [2.12 Build time](2.12-test-instances.md#build-time); [5.5 The build cache volume](5.5-git-and-isolation.md#the-build-cache-volume)
- **Build cache volume, its size, clearing it**: [5.5 The build cache volume](5.5-git-and-isolation.md#the-build-cache-volume); screen: [Project page › Build cache volume](screens/project-page.md#build-cache-volume)
- **Shared cache, its fill, Fill now, Clear, the label `office.shared-cache`**: [5.5 The Shared cache](5.5-git-and-isolation.md#the-shared-cache); screen: [Project page › Shared cache](screens/project-page.md#shared-cache)
- **Build to install QR link**: [2.12 Build to install](2.12-test-instances.md#build-to-install); [2.10 What every request needs](2.10-users-and-signing-in.md#what-every-request-needs)
- **Test instances at once, Idle time**: [2.12 Test instances at once](2.12-test-instances.md#test-instances-at-once); [2.12 Idle time](2.12-test-instances.md#idle-time); screen: [Settings › Office limits](screens/settings.md#office-limits)
- **Test target commands before the entry point, port variable, what The Office sets**: [2.12 Commands before the entry point](2.12-test-instances.md#commands-before-the-entry-point); [2.12 What The Office sets](2.12-test-instances.md#what-the-office-sets); [5.5 A test instance's checkout](5.5-git-and-isolation.md#a-test-instances-checkout); screen: [Project page › Test targets](screens/project-page.md#test-targets)
- **Test target Memory per service, tool settings (Gradle memory)**: [2.12 A target's memory](2.12-test-instances.md#a-targets-memory); [2.12 Tool settings](2.12-test-instances.md#tool-settings); [5.5 The other limits of run environments](5.5-git-and-isolation.md#the-other-limits-of-run-environments)
- **Test instance safety, OFFICE_TEST_INSTANCE, Test instance banner**: [6 Test instances](6-permissions-and-safety.md#test-instances); [2.12 Safety](2.12-test-instances.md#safety); screen: [The shell › Test instance banner](screens/shell.md#test-instance-banner)
- **Task**: [2.1.3 Task](2.1.3-tasks.md#task); screen: [Task page](screens/task-page.md#task-page)
- **Task kind (Feature, Bug, Chore), a Kind's default Pipeline**: [2.1.3 Task kind](2.1.3-tasks.md#task-kind); [2.1.1 Project settings](2.1.1-projects.md#project-settings); screen: [Work board › Marks](screens/work-board.md#marks)
- **Text file**: [2.1.2 Text files and PDFs](2.1.2-ideas-and-attachments.md#text-files-and-pdfs)
- **Thread**: [2.4.1 Threads](2.4.1-threads.md#threads); screen: [Thread view](screens/thread.md#thread-view)
- **Tokens and cost**: [2.11.2 Tokens and cost](2.11.2-tokens-and-cost.md#levels); screen: [Stats › Tokens and estimated cost over time](screens/stats.md#tokens-and-estimated-cost-over-time)
- **Timeline (a Task's), Working, Retrying, Queued, No record, Fold long waits**: [2.1.8 Timeline](2.1.8-timeline.md#timeline); [2.1.8 Kinds of time](2.1.8-timeline.md#kinds-of-time); screen: [Task page › Timeline](screens/task-page.md#timeline)
- **Tool area, Core, tool loading (a session loads Core and its home's areas, the rest deferred)**: [6 Tool areas](6-permissions-and-safety.md#tool-areas); [5.4.1 Loading by area](5.4.1-engine-kinds.md#loading-by-area); [5.4.1 Office actions](5.4.1-engine-kinds.md#office-actions)
- **Trust anchor (the tools settable only to Proposal or Ask me, or Never)**: [6 The trust anchor](6-permissions-and-safety.md#the-trust-anchor)
- **Stop in a person's Thread, /stop, Not delivered: you stopped**: [2.4.5 Stop in a person's Thread](2.4.5-stopping-and-restarts.md#stop-in-a-persons-thread); screen: [Thread › Composer](screens/thread.md#composer)
- **Deleting a chat Thread, Select (the Thread list)**: [2.4.1 Deleting a chat Thread](2.4.1-threads.md#deleting-a-chat-thread); screens: [Shell › A person's chat](screens/shell.md#a-persons-chat), [Thread › Head](screens/thread.md#head)
- **Turn**: [2.4.4 Barge-in](2.4.4-messages.md#barge-in); [2.4.5 Stop and Pause](2.4.5-stopping-and-restarts.md#stop-and-pause)
- **Tool shelf, Shelf tool, its states, its record, removing one, example tools** (never an Agent's Office tools or an MCP server's tools): [2.19 Tool shelf](2.19-tool-shelf.md#tool-shelf); [2.19 The record](2.19-tool-shelf.md#the-record); [2.19 Removing a tool](2.19-tool-shelf.md#removing-a-tool); [2.19 Examples](2.19-tool-shelf.md#examples); screen: [Tool shelf](screens/tool-shelf.md)
- **A Shelf tool's versions, a version that waits for you, going back, the declaration (`tool.json`)**: [2.19 Versions](2.19-tool-shelf.md#versions); [2.19 The declaration](2.19-tool-shelf.md#the-declaration)
- **Tool access, allowing access, who gives it, what a tool reads and creates**: [2.19 Access](2.19-tool-shelf.md#access); [2.19 What a read answers](2.19-tool-shelf.md#what-a-read-answers); [2.19 Authority and tools](2.19-tool-shelf.md#authority-and-tools); [2.19 Creating Ideas and Tasks](2.19-tool-shelf.md#creating-ideas-and-tasks); [6 Tool shelf by Agents](6-permissions-and-safety.md#tool-shelf-by-agents); [2.7 Tool shelf Notifications](2.7-notifications.md#tool-shelf-notifications)
- **A Shelf tool's events (`office.on`), its background part, background runs, Start again, loops**: [2.19 Events](2.19-tool-shelf.md#events); [2.19 Background running](2.19-tool-shelf.md#background-running); [2.19 When it is stopped](2.19-tool-shelf.md#when-it-is-stopped); [2.19 Loops](2.19-tool-shelf.md#loops); [2.8 Tools during the alarm](2.8-fire-alarm.md#tools-during-the-alarm); [2.14 Other running work](2.14-activity.md#other-running-work); screen: [Tool shelf › Record tab](screens/tool-shelf.md#record-tab)
- **A Shelf tool's Projects on each access row, its named sites, private readings, the ways round them**: [2.19 In which Projects](2.19-tool-shelf.md#in-which-projects); [2.19.1 Named sites](2.19.1-tool-access.md#named-sites); [2.19.1 The ways round it](2.19.1-tool-access.md#the-ways-round-it); screen: [Tool shelf › Access tab](screens/tool-shelf.md#access-tab)
- **A Shelf tool's secrets**: [2.19.1 Secrets](2.19.1-tool-access.md#secrets); screen: [Tool shelf › Its secrets](screens/tool-shelf.md#its-secrets)
- **A Shelf tool's files, tool folder, the tools' folder**: [2.19.1 Files](2.19.1-tool-access.md#files); [2.17 The tools' folder](2.17-files-space.md#the-tools-folder); screen: [Settings › Tool shelf](screens/settings.md#tool-shelf)
- **A Shelf tool's schedule, opening records**: [2.19.1 Schedule](2.19.1-tool-access.md#schedule); [2.19.1 Opening records](2.19.1-tool-access.md#opening-records)
- **A Shelf tool reading a repository**: [2.19.1 Repository](2.19.1-tool-access.md#repository)
- **A Shelf tool reading Installed apps, the tools that may read one**: [2.19.1 Installed apps](2.19.1-tool-access.md#installed-apps); screen: [Project page › An Installed app](screens/project-page.md#an-installed-app)
- **A Shelf tool reading Threads and Attachments**: [2.19.1 Threads and Attachments](2.19.1-tool-access.md#threads-and-attachments)
- **A Shelf tool changing and starting work**: [2.19.1 Changing work](2.19.1-tool-access.md#changing-work); [2.19.1 Starting work](2.19.1-tool-access.md#starting-work)
- **A tool asking a person, a Thread a tool started, off limits to every tool, the daily token limit, `ask-people`, `office.ask`, `question.answered`**: [2.19.1 Asking a person](2.19.1-tool-access.md#asking-a-person); [2.19.1 When a question is asked first](2.19.1-tool-access.md#when-a-question-is-asked-first); [2.19.1 Off limits to every tool](2.19.1-tool-access.md#off-limits-to-every-tool); [2.19.1 The daily token limit](2.19.1-tool-access.md#the-daily-token-limit); [6 A Thread a tool started](6-permissions-and-safety.md#a-thread-a-tool-started); screens: [Thread › A Thread a tool started](screens/thread.md#a-thread-a-tool-started), [Tool shelf › Daily token limit](screens/tool-shelf.md#daily-token-limit)
- **A person giving a tool access (Give tools access)**: [2.19 A person who gives access](2.19-tool-shelf.md#a-person-who-gives-access)
- **A tool's own Notifications, muting a tool**: [2.7 A tool's own Notifications](2.7-notifications.md#a-tools-own-notifications)
- **A Shelf tool's page and its isolation, the way in, saved data, the internet, the home network**: [2.19 The page](2.19-tool-shelf.md#the-page); [2.19 The way in](2.19-tool-shelf.md#the-way-in); [2.19 Saved data](2.19-tool-shelf.md#saved-data); [2.19 The internet](2.19-tool-shelf.md#the-internet); [2.19 The home network](2.19-tool-shelf.md#the-home-network); [5.3 Tool shelf is its own module](5.3-modules.md#tool-shelf-is-its-own-module)

### U

- **Usage estimate**, and the one each Start keeps: [2.1.5 Usage estimates](2.1.5-planning-and-start.md#usage-estimates)
- **The user's alone (the list of actions no Agent takes, each with its reason)**: [6 The user's alone](6-permissions-and-safety.md#the-users-alone); [6 The trust anchor](6-permissions-and-safety.md#the-trust-anchor)

### W

- **Waiting for you**: [2.4.2 Waiting for you](2.4.2-decisions.md#waiting-for-you); [2.7 The tab counts Needs you and blinks for a new item](2.7-notifications.md#the-tab-counts-needs-you-and-blinks-for-a-new-item)
- **Waits for (between Ideas and Initiatives), what counts as Done for a wait, waits carried over on shaping, a waiting Initiative's Tasks held at Start, Office actions on a wait**: [2.1.4 Waits for](2.1.4-initiatives.md#waits-for); [2.1.4 What counts as Done for a wait](2.1.4-initiatives.md#what-counts-as-done-for-a-wait); [2.1.4 Waits carried over on shaping](2.1.4-initiatives.md#waits-carried-over-on-shaping); [2.1.2 An Idea's waits](2.1.2-ideas-and-attachments.md#an-ideas-waits); [2.1.5 A waiting Initiative's Tasks are held](2.1.5-planning-and-start.md#a-waiting-initiatives-tasks-are-held); [2.1.4 Office actions on a wait](2.1.4-initiatives.md#office-actions-on-a-wait); screens: [Ideas section › Waits](screens/ideas.md#waits), [Initiative page › Waits for](screens/initiative-page.md#waits-for)
- **What an Action runs from (a branch, a Task or an Initiative)**: [2.15 What it runs from](2.15-actions.md#what-it-runs-from); screen: [Project page › The Branch picker](screens/project-page.md#the-branch-picker)
- **Window start, Start at set times, Start again after each reset**: [5.4.6 Starting the 5-hour window](5.4.6-stand-in-engines-and-usage-windows.md#starting-the-5-hour-window); [5.4.6 When it is skipped](5.4.6-stand-in-engines-and-usage-windows.md#when-it-is-skipped); screen: [Settings › Engines](screens/settings.md#engines)
- **Workstation figure**: [4 Densities](4-ux-direction.md#densities); screen: [Shell › Workstation figure](screens/shell.md#workstation-figure)

### Questions Agents ask

- **Archive and restore a Task**: [2.1.3 Archive](2.1.3-tasks.md#archive)
- **Cache breakers**: [5.4.1 Cache breakers](5.4.1-engine-kinds.md#cache-breakers)
- **Commit message convention**: [2.3.4 The Task's commit message](2.3.4-publish.md#the-tasks-commit-message); [2.1.3 Commit message](2.1.3-tasks.md#commit-message)
- **Context policy (resume, fresh or hand off)**: [2.5 The three moves](2.5-context-policy.md#the-three-moves); [2.5 Choosing a move](2.5-context-policy.md#choosing-a-move)
- **Context limits (Soft limit, Hard limit)**: [2.5 A Stage's session has a Soft limit and a Hard limit](2.5-context-policy.md#a-stages-session-has-a-soft-limit-and-a-hard-limit); [2.3.1 A Stage run restarts in a fresh session at its limits](2.3.1-stages.md#a-stage-run-restarts-in-a-fresh-session-at-its-limits); screen: [Settings › Office limits](screens/settings.md#office-limits)
- **Crash loop**: [2.4.5 Crash loop](2.4.5-stopping-and-restarts.md#crash-loop)
- **Dependencies between Tasks**: [2.1.3 Dependencies](2.1.3-tasks.md#dependencies); [2.1.3 A Dropped blocker](2.1.3-tasks.md#a-dropped-blocker)
- **Engine types**: [5.4.1 Engine kinds](5.4.1-engine-kinds.md#engine-kinds); [5.4.1 The AgentEngine port](5.4.1-engine-kinds.md#the-agentengine-port)
- **Which engine, model and effort a session gets**: [5.4.5 Two cascades](5.4.5-engines-and-cascade.md#two-cascades); [5.4.5 The engine cascade](5.4.5-engines-and-cascade.md#the-engine-cascade); [5.4.5 The model and effort cascade](5.4.5-engines-and-cascade.md#the-model-and-effort-cascade); `GET /tasks/:id/engine-cascade`: [5.4.5 The API](5.4.5-engines-and-cascade.md#the-api)
- **Escalation and calls between people**: [2.2 Escalation](2.2-people.md#escalation); [2.2 Chains of calls](2.2-people.md#chains-of-calls)
- **Authority by Role**: [6 Authority by role](6-permissions-and-safety.md#authority-by-role); [6 Default profiles](6-permissions-and-safety.md#default-profiles)
- **How a Stage ends**: [2.3.1 How a Stage ends](2.3.1-stages.md#how-a-stage-ends)
- **Manual order and priority**: [2.1.3 Priority and order](2.1.3-tasks.md#priority-and-order)
- **Plan with…, Make a plan, Back to Backlog**: [2.1.5 Three ways to plan](2.1.5-planning-and-start.md#three-ways-to-plan); [2.1.5 Plan with…](2.1.5-planning-and-start.md#plan-with); [2.1.5 Back to Backlog](2.1.5-planning-and-start.md#back-to-backlog); screen: [Task page › Planning actions](screens/task-page.md#planning-actions)
- **Mark Ready**: [2.1.3 Ready](2.1.3-tasks.md#ready); [2.1.3 Mark Ready](2.1.3-tasks.md#mark-ready); screen: [Task page › Before Ready](screens/task-page.md#before-ready)
- **Migrations keep the previous release working**: [5.1.2 Updating The Office](5.1.2-updates-and-restarts.md#updating-the-office)
- **Modules and boundaries**: [5.3 Architecture](5.3-modules.md#architecture); [5.3 The modules](5.3-modules.md#the-modules); [5.3 The domain layers take other modules' values from their domain entries](5.3-modules.md#the-domain-layers-take-other-modules-values-from-their-domain-entries); [5.3 Engine types' adapters stay apart](5.3-modules.md#engine-types-adapters-stay-apart)
- **Notification kinds and channels**: [2.7 Kinds](2.7-notifications.md#kinds); [2.7 Channels](2.7-notifications.md#channels); [2.7 Office kinds](2.7-notifications.md#office-kinds)
- **Notification settings, each user's own (routing, at the desk, quiet hours, batching)**: [2.7 Each user's own settings](2.7-notifications.md#each-users-own-settings); [2.7 A user's settings start from the defaults](2.7-notifications.md#a-users-settings-start-from-the-defaults); screen: [Account › Notifications](screens/account.md#notifications)
- **Office data directory**: [5.2 Data](5.2-stack.md#data); [5.1 The service](5.1-shape.md#the-service)
- **Operating systems (Linux only)**: [5.1 Operating systems](5.1-shape.md#operating-systems); [5.1 Linux only](5.1-shape.md#linux-only)
- **Only hashes are stored**: [6 Only hashes are stored](6-permissions-and-safety.md#only-hashes-are-stored)
- **Owner-only files (file modes)**: [6 Owner-only files](6-permissions-and-safety.md#owner-only-files)
- **Permissions: the two layers and the threat model**: [6 Threat model](6-permissions-and-safety.md#threat-model); [6 Two layers](6-permissions-and-safety.md#two-layers)
- **Publish**: [2.3.4 Publish](2.3.4-publish.md#publish); [2.3.4 Merge mode when the base moved](2.3.4-publish.md#merge-mode-when-the-base-moved); [2.3.4 Conflicts in the flow](2.3.4-publish.md#conflicts-in-the-flow)
- **Releases and installs**: [5.1.1 Released versions](5.1.1-releases-and-installs.md#released-versions)
- **Restarting The Office**: [5.1.2 Restarting The Office](5.1.2-updates-and-restarts.md#restarting-the-office); [2.4.5 Restarting](2.4.5-stopping-and-restarts.md#restarting)
- **Sign-in ways**: [2.10 Ways to sign in](2.10-users-and-signing-in.md#ways-to-sign-in); screen: [Sign in › Ways to sign in](screens/sign-in.md#ways-to-sign-in)
- **Skipping a Stage**: [2.3.1 Skipping](2.3.1-stages.md#skipping)
- **Review & fix Stage**: [2.3.1 Review & fix Stage](2.3.1-stages.md#review--fix-stage)
- **Restart from, Skipped by a restart**: [2.4.5 Restart from](2.4.5-stopping-and-restarts.md#restart-from); screen: [Task page › Run controls](screens/task-page.md#run-controls)
- **Start over, Reset the branch, earlier start**: [2.4.5 Start over](2.4.5-stopping-and-restarts.md#start-over); screen: [Task page › Run controls](screens/task-page.md#run-controls)
- **Stop and Pause a Task**: [2.4.5 Stop and Pause](2.4.5-stopping-and-restarts.md#stop-and-pause)
- **Park and Unpark a Task**: [2.4.5 Park and Unpark](2.4.5-stopping-and-restarts.md#park-and-unpark)
- **Task states**: [2.1.3 Task states](2.1.3-tasks.md#task-states)
- **Telemetry, traces, metrics and logs**: [5.2 Telemetry](5.2-stack.md#telemetry); [5.2 The telemetry setting](5.2-stack.md#the-telemetry-setting)
- **Themes and palettes**: [4 Palettes](4-ux-direction.md#palettes); [4 Palette](4-ux-direction.md#palette)
- **Updating The Office**: [5.1.2 Updating The Office](5.1.2-updates-and-restarts.md#updating-the-office)
- **Usage windows and pauses**: [5.4.6 A turn refused for a used-up usage window](5.4.6-stand-in-engines-and-usage-windows.md#a-turn-refused-for-a-used-up-usage-window); [2.4.5 A turn refused for the usage window](2.4.5-stopping-and-restarts.md#a-turn-refused-for-the-usage-window); [2.7 A usage window used up](2.7-notifications.md#a-usage-window-used-up)
- **What a Stage gets (its message and Brief)**: [2.3.1 An Agent Stage's message names the Stages after it](2.3.1-stages.md#an-agent-stages-message-names-the-stages-after-it); [2.5 The Brief](2.5-context-policy.md#the-brief)
- **What a Thread reads**: [2.4.1 What a Thread reads](2.4.1-threads.md#what-a-thread-reads); [2.5 A chat Thread's Brief](2.5-context-policy.md#a-chat-threads-brief)
- **What a session gets (skills)**: [2.6 What a session gets](2.6-skills.md#what-a-session-gets); [5.6 What a session must list at start](5.6-skills-per-session.md#what-a-session-must-list-at-start)
- **Who is asked on failure**: [2.3.2 Who is asked](2.3.2-flows.md#who-is-asked); [2.3.2 The holder of Asked first on failures](2.3.2-flows.md#the-holder-of-asked-first-on-failures)
- **Who did what**: [2.1.3 Who did what](2.1.3-tasks.md#who-did-what); [2.4.1 Who wrote it](2.4.1-threads.md#who-wrote-it)
- **Window and panel motion (UI)**: [4.1 Window and panel motion](4.1-ui-rules.md#window-and-panel-motion); [4.1 Windows](4.1-ui-rules.md#windows), [4.1 Sheets](4.1-ui-rules.md#sheets), [Shell › Layout](screens/shell.md#layout)
- **Window sizes (UI)**: [4.1 Window sizes](4.1-ui-rules.md#window-sizes); [4.1 Windows](4.1-ui-rules.md#windows)
- **Worktree per Task**: [5.5 A worktree per Task](5.5-git-and-isolation.md#a-worktree-per-task); [5.5 Guards](5.5-git-and-isolation.md#guards)
- **Words and copy (UI)**: [4.1 Words](4.1-ui-rules.md#words); [4 Copy](4-ux-direction.md#copy)
- **Known risks**: [8 Subscription terms](8-risks.md#subscription-terms); [8 No sandbox](8-risks.md#no-sandbox); [8 Tools on the Tool shelf](8-risks.md#tools-on-the-tool-shelf)

## Contents

- [1. The user's day](1-the-users-day.md): morning, during the day, while work runs.

### 2. Domain model

- [2.1 Work](2.1-work.md): index of the pages below.
  - [2.1.1 Projects](2.1.1-projects.md): Project, its settings, a Kind's default Pipeline, test targets, Project limit, Icon and Logo, Project commands, the re-run command, feature switches, GitHub issues, CI failure Tasks.
  - [2.1.2 Ideas and Attachments](2.1.2-ideas-and-attachments.md): Idea, Attachment, Files space link, Attach a copy, Save to a Files space, text files and PDFs, pasted images.
  - [2.1.3 Tasks](2.1.3-tasks.md): Task, its Kind and bug details, its states, Ready, Description, Commit message, dependencies, Dropping, Drop reason, Reopen, GitHub issue, priority, History, Office actions on a Task, Off-board Tasks, setting up the run environment, archive, moving, Publish a branch Tasks.
  - [2.1.4 Initiatives](2.1.4-initiatives.md): Initiative, its states, waits for between Ideas and Initiatives, shaping, Plan the Initiative, its Pipeline, Back to Shaping, Publishing Tasks, Pause, its test instances.
  - [2.1.5 Planning and Start](2.1.5-planning-and-start.md): Plan and Definition of Done, Planning, Auto mode, the queue for Start, overlaps, Usage estimates.
  - [2.1.6 Board and search](2.1.6-board-and-search.md): the board, the Kind filter, search, Saved views, Group by Initiative, the Pull requests and CI runs sections.
  - [2.1.7 Roadmaps](2.1.7-roadmaps.md): Roadmap, its items and their states, order, progress, archiving, what it doesn't do, Office actions on a Roadmap.
  - [2.1.8 Timeline](2.1.8-timeline.md): where a Task's hours went, the kinds of time, its totals, starts, long waits, older Tasks.
- [2.2 People](2.2-people.md): Role, Agent, Role card, authority, escalation, setting a Project up, presets, duties, the Office Manager, limits.
- [2.3 Pipelines](2.3-pipelines.md): index of the pages below.
  - [2.3.1 Stages](2.3.1-stages.md): Stage kinds, what a Stage declares, how it ends, skipping, Review & fix, linked Stages.
  - [2.3.2 Flows](2.3.2-flows.md): routes, routes back and their limits, the Pipeline's order, a Stage's position, the route forms, an Agent's choice, conditions, the stage runs file, who is asked, validation.
  - [2.3.3 Gates and checks](2.3.3-gates-and-checks.md): Gates, Gates in Auto mode, Send back, Gate notes, Reported met and Out of reach.
  - [2.3.4 Publish](2.3.4-publish.md): the Publish Stage and its results, conflicts in the flow, the commit message, before and after publishing, pull requests, Publish a branch Tasks.
  - [2.3.5 Library and Project Pipelines](2.3.5-library.md): built-in Pipelines, the library, Proposals' positions, Stage templates, Project Pipelines, the move to routes back and Publish Stages, the move to positions.
- [2.4 Conversations](2.4-conversations.md): index of the pages below.
  - [2.4.1 Threads](2.4.1-threads.md): homes, Threads, what each Thread adds, what a Thread reads, Allow changes.
  - [2.4.2 Decisions](2.4.2-decisions.md): the form, Submit and Ask me again, the Bug Task Decision, where it shows, Waiting for you.
  - [2.4.3 Consultations](2.4.3-consultations.md): Consultation, calls from chats, Proposals in a Consultation.
  - [2.4.4 Messages](2.4.4-messages.md): barge-in, Office actions, Mentions, Copy, drawn parts, images, Open page, commands.
  - [2.4.5 Stopping and restarts](2.4.5-stopping-and-restarts.md): Stop, Pause, Park, Restart from, Start over, shutdown, restarts, refused turns.
  - [2.4.6 Reading records](2.4.6-reading-records.md): reading the Stage history and the Threads.
- [2.5 Context policy](2.5-context-policy.md): resume, fresh or hand off; the Brief, the Handover note, overrides, a Stage's context limits.
- [2.6 Skills](2.6-skills.md): the library, adding skills, Project skills, what a session gets.
- [2.7 Notifications](2.7-notifications.md): kinds, channels, content, routing defaults, each user's own settings.
- [2.8 Fire alarm](2.8-fire-alarm.md): the alarm, its three ways and the all clear.
- [2.9 Sub-agents and processes](2.9-sub-agents-and-processes.md): index of the pages below.
  - [2.9.1 The model](2.9.1-the-model.md): Sub-agents and Processes, what is kept and for how long.
  - [2.9.2 Session events](2.9.2-session-events.md): what each engine reports.
  - [2.9.3 Streaming and the UI](2.9.3-streaming-and-ui.md): live streaming and the read-only view.
- [2.10 Users and signing in](2.10-users-and-signing-in.md): users, the ways to sign in, signed-in devices, lockout, recovery, signing in to a test instance, who did what.
- [2.11 Stats](2.11-stats.md): index of the pages below.
  - [2.11.1 The Stats page](2.11.1-the-stats-page.md): basic and full stats, the states between.
  - [2.11.2 Tokens and cost](2.11.2-tokens-and-cost.md): what is counted, Estimates against tokens used, estimated cost, metric attributes.
  - [2.11.3 System health](2.11.3-system-health.md): health readings, slow routes, queries and External calls.
  - [2.11.4 Pipeline heat](2.11.4-pipeline-heat.md): which Stage of a Pipeline goes wrong most, over many Tasks.
- [2.12 Test instances](2.12-test-instances.md): test targets and their kinds, what runs before the entry point and what The Office sets, the Proposal that writes them, test instances, their states, the proxy, Build to install files, Install on a device, safety, the sample chat, limits.
- [2.13 Connected devices](2.13-connected-devices.md): a device connected to a Task's run environment over USB through the browser or over Android wireless debugging, one to one Task, Project devices (at rest and in use, pairing one, over USB, one environment at a time, lent to a Task, removing one), the relay and the Office device helper, states and lifecycle, what the image needs, the adb key, pairing a phone over wireless debugging, the run environment's network, what Agents see, who connects.
  - [2.13.1 Android emulator](2.13.1-android-emulator.md): a clean Android phone The Office runs for one Task, who starts one, a turn, what ends it, the Android version, the way in, what an app in it reaches, the guard, its screen, and the Agent's tools.
- [2.14 Activity](2.14-activity.md): active sessions per subject and the other running work, since, the count, live updates.
- [2.15 Actions](2.15-actions.md): Action and its kinds, Leaves the workstation, what it runs from, Action runs, where they run, what The Office sets, their states, log and history, when a run stops, limits, who starts and who defines Actions, the feature switch.
- [2.16 Page bridge](2.16-page-bridge.md): Page bridge and Shared tab, which Thread, starting and stopping, the reconnect window, how a share ends, the Thread's lines, the tools that read the tab, operate access and its tools, lists and caps, one request at a time, what a page never sends, untrusted page content.
- [2.17 Files space](2.17-files-space.md): Files space, Project space, Initiatives and Tasks, what a Task's work reaches, folders and files, names, uploads and downloads, a name already there, moving and copying, files written outside The Office, who may do what, the bin, removing a Files space, archived work, storage on the local disk, S3-compatible providers and SMB, the storage port, the index, the connection check, storage credentials, Agents in the Files space, the work's places, the Files space's Office tools, reaching a Files space from a worktree, two writers on one file, Threads that write, linking files and folders, where they are linked, what a link shows, folder links, Agents and links, a full storage, versions, search, preview, editing a text file, a Files space's History, changes on the work's History, notifications, System health, what the first release leaves out, and its Defaults; the decisions behind it, every group settled, are in [docs/files-space/open-questions.md](../files-space/open-questions.md).
- [2.18 Servers and Installed apps](2.18-installed-apps.md): Server and its host key, Installed app, operations and their commands, version and health, logs and masking, Notes, updating with a backup first, permissions and levels, the setup on the Server, keys, Full access, the record, example commands for three apps.
- [2.19 Tool shelf](2.19-tool-shelf.md): Shelf tools and their states, making and changing one in a chat, versions, the declaration, access, creating Ideas and Tasks, the isolated page, the way in, events, saved data, the internet, the home network, the background part, the record, removing one, examples.
  - [2.19.1 What a tool's access lets it do](2.19.1-tool-access.md): named sites and the ways round them, files, schedule, repository, Installed apps, Threads and Attachments, asking a person, what is off limits, changing and starting work, the daily token limit, secrets, a tool's Notifications.
- [2.20 Routines](2.20-routines.md): Routine, confirming it, schedule, due, skipped and catch-up runs, usage cap, the wait before publishing, quiet ends, findings, what a run knows of the last one, when it can't run, its runs, its Office tools.
- [2.21 Experiments](2.21-experiments.md): Experiment, the score command and how a score is read, checks, a try and how it is compared, what may change, the hidden final check, the budget, giving way, the usage cap, what ends one, the ranking, a Task from a try, its Office tools (built in part).

### 4. UX

- [4. UX direction](4-ux-direction.md): the shell, themes, brand, copy, and the list of screens.
- [4.1 UI rules](4.1-ui-rules.md): how every screen is built: `packages/ui` components, action tones, windows, list and details, long text, words.

### Screens

One page per screen, as built. Where a [design](../design/README.md) differs, the screen page wins.

- [Shell](screens/shell.md): rail, top bar, status strip, chat drawer, Needs you panel.
- [Now](screens/now.md)
- [Work board](screens/work-board.md): the Work page and its Tasks section.
- [Ideas](screens/ideas.md), [Initiatives section](screens/initiatives-tab.md), [Roadmaps section](screens/roadmaps.md), [Pull requests](screens/pull-requests.md), [CI runs](screens/ci-runs.md), [Days](screens/days.md), [Archived](screens/archived.md): Work's other sections.
- [Experiments section](screens/experiments.md): Work's Experiments, an Experiment's page and its windows (built in part).
- [Publish a branch window](screens/publish-a-branch.md): opened from Work › Pull requests and the Project page.
- [Task page](screens/task-page.md)
- [Initiative page](screens/initiative-page.md)
- [Thread](screens/thread.md) and [Decision card](screens/decision-card.md): shared by the chat drawer, the Task page and the Initiative page.
- [Projects](screens/projects.md) and [Project page](screens/project-page.md)
- [Servers](screens/servers.md): the Servers list, an open Server, its host key and the Installed apps on it.
- [Pipeline flow editor](screens/pipeline-flow-editor.md): shared by Settings › Pipelines, Project Pipelines and a Task's Stages.
- [Files spaces](screens/files-spaces.md): one folder at a time, a file's page, the Bin and History tabs; and the [Files space picker](screens/files-space-picker.md), the window other screens pick files and folders with.
- [Tool shelf](screens/tool-shelf.md): the tools, an open tool, its versions, access, data and record (built in part).
- [People](screens/people.md)
- [Settings](screens/settings.md)
- [Stats](screens/stats.md)
- [Live view](screens/live-view.md)
- [Activity](screens/activity.md): a panel over any page, opened from the status strip's Activity figure.
- [Account](screens/account.md)
- [Sign in](screens/sign-in.md): the sign-in pages and First-run setup.

### 5. Architecture and stack

- [5.1 Shape](5.1-shape.md): one Node service, its addresses and the public address, the test instance proxy, Linux only.
  - [5.1.1 Releases and installs](5.1.1-releases-and-installs.md): released versions, the direct and Compose installs.
  - [5.1.2 Updates and restarts](5.1.2-updates-and-restarts.md): updating and restarting The Office.
- [5.2 Stack](5.2-stack.md): TypeScript on Node 22, backend, web, data, infrastructure, telemetry.
- [5.3 Modules](5.3-modules.md): the bounded contexts and how they talk.
- [5.4 The engine](5.4-the-engine.md): index of the pages below.
  - [5.4.1 Engine port and kinds](5.4.1-engine-kinds.md): the `AgentEngine` port, the engine types, native features, cache breakers, pinned versions.
  - [5.4.2 The OpenAI-compatible API engine](5.4.2-openai-compatible-api-engine.md)
  - [5.4.3 The Codex engine](5.4.3-codex-engine.md)
  - [5.4.4 The Copilot CLI engine](5.4.4-copilot-cli-engine.md)
  - [5.4.5 Engines and the engine cascade](5.4.5-engines-and-cascade.md): the engine list, engine types, the engine cascade, the model and effort cascade, engine overrides, moving the earlier engine settings over.
  - [5.4.6 Stand-in Engines and usage windows](5.4.6-stand-in-engines-and-usage-windows.md): Stand-in Engines, a Project's own list, stand-ins of another engine type, a forced engine, switching, usage windows, Window start.
  - [5.4.7 The Gemini CLI engine](5.4.7-gemini-cli-engine.md)
- [5.5 Git and isolation](5.5-git-and-isolation.md): a worktree per Task, guards, deleting merged branches, environment as data, the environment check, the Office identity, run environments, test instances' checkouts.
- [5.6 Skills per session](5.6-skills-per-session.md): what a session lists at start.

### Safety and risks

- [6. Permissions and safety](6-permissions-and-safety.md): threat model, only hashes stored, the two layers, Authority (one setting per Office tool or group, Hard switches, MCP tools), the trust anchor, the destructive cap, the user's alone, Git state by Agents, no bypass, tool areas, a person's Office tools, profiles, secrets, test instances, Actions, CI logs, build rules.
- [8. Risks](8-risks.md)

## Defaults

Where each default lives, by page:

- 2.1.1 Projects
  - [No re-run command](2.1.1-projects.md#no-re-run-command)
  - [Feature switches](2.1.1-projects.md#feature-switches-1)
  - [GitHub issues switches](2.1.1-projects.md#github-issues-switches)
  - [CI failure settings](2.1.1-projects.md#ci-failure-settings)
  - [Onboarding a Project](2.1.1-projects.md#onboarding-a-project)
  - [Recent activity](2.1.1-projects.md#recent-activity)
- 2.1.2 Ideas and Attachments
  - [Plan as a Task with the Planner](2.1.2-ideas-and-attachments.md#plan-as-a-task-with-the-planner)
- 2.1.3 Tasks
  - [New Tasks are Features](2.1.3-tasks.md#new-tasks-are-features)
  - [Saved Drop reasons list](2.1.3-tasks.md#saved-drop-reasons-list)
  - [Tasks of an Initiative still being shaped](2.1.3-tasks.md#tasks-of-an-initiative-still-being-shaped)
  - [Archive](2.1.3-tasks.md#archive)
  - [Moving a Task](2.1.3-tasks.md#moving-a-task)
  - [A Dropped blocker](2.1.3-tasks.md#a-dropped-blocker)
  - [Tags](2.1.3-tasks.md#tags)
  - [Conflict resolution Tasks](2.1.3-tasks.md#conflict-resolution-tasks)
  - [Publish a branch Tasks](2.1.3-tasks.md#publish-a-branch-tasks)
- 2.1.4 Initiatives
  - [Shaping without a CTO](2.1.4-initiatives.md#shaping-without-a-cto)
  - [Creating an Initiative](2.1.4-initiatives.md#creating-an-initiative)
  - [The CTO's changes to an Initiative](2.1.4-initiatives.md#the-ctos-changes-to-an-initiative)
  - [Decisions in the shaping Thread](2.1.4-initiatives.md#decisions-in-the-shaping-thread)
  - [An Initiative starts in its Idea's Project](2.1.4-initiatives.md#an-initiative-starts-in-its-ideas-project)
  - [The user writes the outcome](2.1.4-initiatives.md#the-user-writes-the-outcome)
  - [An Initiative is done](2.1.4-initiatives.md#an-initiative-is-done)
  - [An Initiative's Pipeline](2.1.4-initiatives.md#an-initiatives-pipeline)
  - [An Initiative's engine](2.1.4-initiatives.md#an-initiatives-engine)
  - [An Initiative's Auto mode](2.1.4-initiatives.md#an-initiatives-auto-mode)
  - [Back to Shaping](2.1.4-initiatives.md#back-to-shaping)
  - [Publishing Tasks](2.1.4-initiatives.md#publishing-tasks)
  - [Start Ready Tasks](2.1.4-initiatives.md#start-ready-tasks)
  - [Pause the Initiative](2.1.4-initiatives.md#pause-the-initiative)
  - [Office actions on an Initiative](2.1.4-initiatives.md#office-actions-on-an-initiative)
  - [Office actions on a wait](2.1.4-initiatives.md#office-actions-on-a-wait)
  - [The Initiatives section is a board](2.1.4-initiatives.md#the-initiatives-section-is-a-board)
- 2.1.5 Planning and Start
  - [Auto mode starts Off](2.1.5-planning-and-start.md#auto-mode-starts-off)
  - [Waiting on you while planning](2.1.5-planning-and-start.md#waiting-on-you-while-planning)
  - [The Planner joins on the first message](2.1.5-planning-and-start.md#the-planner-joins-on-the-first-message)
  - [A queue for Start](2.1.5-planning-and-start.md#a-queue-for-start)
  - [Blockers first in the queue](2.1.5-planning-and-start.md#blockers-first-in-the-queue)
  - [A waiting Initiative's Tasks are held](2.1.5-planning-and-start.md#a-waiting-initiatives-tasks-are-held)
  - [Start past usage caps](2.1.5-planning-and-start.md#start-past-usage-caps)
  - [Overlaps at Start](2.1.5-planning-and-start.md#overlaps-at-start)
  - [A pause by the usage window](2.1.5-planning-and-start.md#a-pause-by-the-usage-window)
  - [Usage estimates](2.1.5-planning-and-start.md#usage-estimates)
- 2.1.6 Board and search
  - [Search](2.1.6-board-and-search.md#search)
  - [Saved views and the Project filter](2.1.6-board-and-search.md#saved-views-and-the-project-filter)
  - [Group by Initiative](2.1.6-board-and-search.md#group-by-initiative)
  - [The Pull requests section](2.1.6-board-and-search.md#the-pull-requests-section)
  - [The CI runs section](2.1.6-board-and-search.md#the-ci-runs-section)
- 2.1.7 Roadmaps
  - [A Roadmap's name and goal](2.1.7-roadmaps.md#a-roadmaps-name-and-goal)
  - [Dropped items are left out of progress](2.1.7-roadmaps.md#dropped-items-are-left-out-of-progress)
  - [Ties go by when an item was added](2.1.7-roadmaps.md#ties-go-by-when-an-item-was-added)
  - [A Roadmap is archived by hand](2.1.7-roadmaps.md#a-roadmap-is-archived-by-hand)
- 2.1.8 Timeline
  - [The Timeline starts at the queue](2.1.8-timeline.md#the-timeline-starts-at-the-queue)
  - [A wait folds after an hour](2.1.8-timeline.md#a-wait-folds-after-an-hour)
- 2.2 People
  - [A Task waiting on the user or paused still counts](2.2-people.md#a-task-waiting-on-the-user-or-paused-still-counts), a Parked one counts against no limit
  - [The Office-wide limit on running Tasks](2.2-people.md#the-office-wide-limit-on-running-tasks)
  - [Preset Task limits](2.2-people.md#preset-task-limits)
  - [Duties](2.2-people.md#duties)
  - [Who holds a duty](2.2-people.md#who-holds-a-duty)
  - [Duties on screen](2.2-people.md#duties-on-screen)
  - [Setting up an Office with nobody hired](2.2-people.md#setting-up-an-office-with-nobody-hired)
  - [A person's headline state on the Live view](2.2-people.md#a-persons-headline-state-on-the-live-view)
- 2.3.1 Stages
  - [A Stage names a Role or a duty](2.3.1-stages.md#a-stage-names-a-role-or-a-duty)
  - [A Stage's Budget](2.3.1-stages.md#a-stages-budget)
  - [An Agent Stage's Project commands](2.3.1-stages.md#an-agent-stages-project-commands)
  - [An Agent Stage's Office tools](2.3.1-stages.md#an-agent-stages-office-tools)
  - [An Agent Stage's message names the Stages after it](2.3.1-stages.md#an-agent-stages-message-names-the-stages-after-it)
  - [An Agent Stage may merge the base first](2.3.1-stages.md#an-agent-stage-may-merge-the-base-first)
  - [Script Stages in the run environment](2.3.1-stages.md#script-stages-in-the-run-environment)
  - [The Task's branch keeps up with the base](2.3.1-stages.md#the-tasks-branch-keeps-up-with-the-base)
  - [A branch moved outside The Office](2.3.1-stages.md#a-branch-moved-outside-the-office)
- 2.3.2 Flows
  - [A route's limit by default](2.3.2-flows.md#a-routes-limit-by-default)
  - [The holder of Asked first on failures](2.3.2-flows.md#the-holder-of-asked-first-on-failures)
  - [A refused turn is no failure](2.3.2-flows.md#a-refused-turn-is-no-failure)
  - [A Stage's position](2.3.2-flows.md#a-stages-position): a Stage without one, End without one, the bounds
- 2.3.3 Gates and checks
  - [The user's own statements](2.3.3-gates-and-checks.md#the-users-own-statements)
  - [Statements Out of reach](2.3.3-gates-and-checks.md#statements-out-of-reach)
  - [Not asking when it isn't reported met](2.3.3-gates-and-checks.md#not-asking-when-it-isnt-reported-met): asking is On
  - [Reports count across Stages, and the check runs before Publish](2.3.3-gates-and-checks.md#reports-count-across-stages-and-the-check-runs-before-publish)
  - [A Gate just before Publish is the check](2.3.3-gates-and-checks.md#a-gate-just-before-publish-is-the-check)
- 2.3.4 Publish
  - [The Office's own credentials for publishing](2.3.4-publish.md#the-offices-own-credentials-for-publishing)
  - [Publish is a Stage kind, not a Project command](2.3.4-publish.md#publish-is-a-stage-kind-not-a-project-command)
  - [The Task's commit message](2.3.4-publish.md#the-tasks-commit-message)
  - [Publish's before and after lines](2.3.4-publish.md#publishs-before-and-after-lines)
  - [Merge mode when the base moved](2.3.4-publish.md#merge-mode-when-the-base-moved)
  - [The Changes tab after Publish shows what Publish shipped](2.3.4-publish.md#the-changes-tab-after-publish-shows-what-publish-shipped)
  - [The proof-of-concept publish target](2.3.4-publish.md#the-proof-of-concept-publish-target)
  - [The merge order stays first to Publish](2.3.4-publish.md#the-merge-order-stays-first-to-publish)
  - [Publishing into the Target branch](2.3.4-publish.md#publishing-into-the-target-branch)
  - [Publishing into an Initiative's branch](2.3.4-publish.md#publishing-into-an-initiatives-branch)
  - [A Publishing Task's Publish](2.3.4-publish.md#a-publishing-tasks-publish)
  - [A Publish a branch Task's Publish](2.3.4-publish.md#a-publish-a-branch-tasks-publish)
  - [The Publish a branch Pipeline](2.3.4-publish.md#the-publish-a-branch-pipeline)
  - [Not included](2.3.4-publish.md#not-included)
  - [The Office records the pull requests it opens, and refreshes them every minute](2.3.4-publish.md#the-office-records-the-pull-requests-it-opens-and-refreshes-them-every-minute)
- 2.3.5 Library and Project Pipelines
  - [Project commands by Proposal and by hand](2.3.5-library.md#project-commands-by-proposal-and-by-hand)
  - [A Pipeline needs the commands it runs](2.3.5-library.md#a-pipeline-needs-the-commands-it-runs)
  - [Project Pipelines](2.3.5-library.md#project-pipelines)
  - [The move to routes back and Publish Stages](2.3.5-library.md#the-move-to-routes-back-and-publish-stages)
  - [The move to positions](2.3.5-library.md#the-move-to-positions)
- Pipeline flow editor (screen)
  - [Moving a Stage](screens/pipeline-flow-editor.md#moving-a-stage): the 16-unit snapping grid, snapping to other Stages within 8 screen pixels
  - [Narrow view](screens/pipeline-flow-editor.md#narrow-view): bands under 560px
  - [Route drawing](screens/pipeline-flow-editor.md#route-drawing): Right angles, kept per browser; Right angles draws in full up to 8 Stages and 16 lines
- 2.4.1 Threads
  - [Thread titles](2.4.1-threads.md#thread-titles)
- 2.4.2 Decisions
  - [Agents wait on the user without blocking a tool call](2.4.2-decisions.md#agents-wait-on-the-user-without-blocking-a-tool-call)
  - [A Decision belongs to the asking Agent's Thread](2.4.2-decisions.md#a-decision-belongs-to-the-asking-agents-thread)
  - [The Decision on Stages waiting for a Stand-in Engine](2.4.2-decisions.md#the-decision-on-stages-waiting-for-a-stand-in-engine)
- 2.4.4 Messages
  - [Drawn parts in chats](2.4.4-messages.md#drawn-parts-in-chats): Off
  - [Drawn part limits](2.4.4-messages.md#drawn-part-limits): 20,000 characters a block, 31 labels, 6 series, 6 cards, 4 sides, 20 rows
- 2.4.5 Stopping and restarts
  - [A turn refused for the usage window](2.4.5-stopping-and-restarts.md#a-turn-refused-for-the-usage-window)
  - [An answer the Task didn't go on from](2.4.5-stopping-and-restarts.md#an-answer-the-task-didnt-go-on-from)
  - [After a restart](2.4.5-stopping-and-restarts.md#after-a-restart)
- 2.5 Context policy
  - [A Stage's session has a Soft limit and a Hard limit](2.5-context-policy.md#a-stages-session-has-a-soft-limit-and-a-hard-limit)
  - [A person's session default decides only the cold case](2.5-context-policy.md#a-persons-session-default-decides-only-the-cold-case)
  - [The Context policy's size threshold counts what the conversation added](2.5-context-policy.md#the-context-policys-size-threshold-counts-what-the-conversation-added)
  - [A chat Thread's Brief](2.5-context-policy.md#a-chat-threads-brief)
  - [A person's Thread on a Task's Brief](2.5-context-policy.md#a-persons-thread-on-a-tasks-brief)
  - [An Initiative's planning Thread's Brief](2.5-context-policy.md#an-initiatives-planning-threads-brief)
- 2.6 Skills
  - [Skills the user writes or uploads](2.6-skills.md#skills-the-user-writes-or-uploads)
  - [A skill's new version waits for review too](2.6-skills.md#a-skills-new-version-waits-for-review-too)
  - [Installing from a source](2.6-skills.md#installing-from-a-source)
  - [The pinned version](2.6-skills.md#the-pinned-version)
  - [Updates are flagged, then proposed](2.6-skills.md#updates-are-flagged-then-proposed)
  - [An applied update is its review](2.6-skills.md#an-applied-update-is-its-review)
  - [A skill drafted as a Proposal](2.6-skills.md#a-skill-drafted-as-a-proposal)
  - [A skill's description](2.6-skills.md#a-skills-description)
  - [Editing a skill](2.6-skills.md#editing-a-skill)
  - [A skill's frontmatter is read as the engine reads it](2.6-skills.md#a-skills-frontmatter-is-read-as-the-engine-reads-it)
  - [A skill's frontmatter is flagged, not refused](2.6-skills.md#a-skills-frontmatter-is-flagged-not-refused)
  - [A user-only skill](2.6-skills.md#a-user-only-skill)
  - [Project skills turn off one by one](2.6-skills.md#project-skills-turn-off-one-by-one)
  - [A skill use](2.6-skills.md#a-skill-use)
  - [The count](2.6-skills.md#the-count)
- 2.7 Notifications
  - [Office kinds](2.7-notifications.md#office-kinds)
  - [A failed Task](2.7-notifications.md#a-failed-task)
  - [Since you left begins after five idle minutes](2.7-notifications.md#since-you-left-begins-after-five-idle-minutes)
  - [Window nearly used at 90%](2.7-notifications.md#window-nearly-used-at-90)
  - [A usage window used up](2.7-notifications.md#a-usage-window-used-up)
  - [Stages waiting for a Stand-in Engine](2.7-notifications.md#stages-waiting-for-a-stand-in-engine)
  - [Opening what a Notification points to handles it](2.7-notifications.md#opening-what-a-notification-points-to-handles-it)
  - [A user's settings start from the defaults](2.7-notifications.md#a-users-settings-start-from-the-defaults)
  - [Quiet hours hold the desktop](2.7-notifications.md#quiet-hours-hold-the-desktop)
  - [Batching Outcomes](2.7-notifications.md#batching-outcomes)
  - [The grid's rows](2.7-notifications.md#the-grids-rows)
  - [Test instance Outcomes](2.7-notifications.md#test-instance-outcomes)
  - [Action run Outcomes](2.7-notifications.md#action-run-outcomes)
  - [CI failure Outcomes](2.7-notifications.md#ci-failure-outcomes)
  - [Tool shelf Notifications](2.7-notifications.md#tool-shelf-notifications)
  - [Initiatives being shaped on Now](2.7-notifications.md#initiatives-being-shaped-on-now)
  - [Ready to shape and ready to start on Now](2.7-notifications.md#ready-to-shape-and-ready-to-start-on-now)
  - [Today's figures](2.7-notifications.md#todays-figures)
  - [The tab counts Needs you and blinks for a new item](2.7-notifications.md#the-tab-counts-needs-you-and-blinks-for-a-new-item)
  - [A Decision in a chat isn't in Needs you](2.7-notifications.md#a-decision-in-a-chat-isnt-in-needs-you)
- 2.8 Fire alarm
  - [Acting during the alarm](2.8-fire-alarm.md#acting-during-the-alarm)
  - [The alarm's details](2.8-fire-alarm.md#the-alarms-details)
  - [Stopping and resuming during the alarm](2.8-fire-alarm.md#stopping-and-resuming-during-the-alarm)
  - [The alarm and an Initiative's Pause](2.8-fire-alarm.md#the-alarm-and-an-initiatives-pause)
  - [The alarm, an Initiative's Pause and the usage window](2.8-fire-alarm.md#the-alarm-an-initiatives-pause-and-the-usage-window)
- 2.9.1 The model
  - [How long they are kept](2.9.1-the-model.md#how-long-they-are-kept)
  - [Caps on what is kept](2.9.1-the-model.md#caps-on-what-is-kept)
  - [Masking a Process's output](2.9.1-the-model.md#masking-a-processs-output)
  - [Output batching](2.9.1-the-model.md#output-batching)
- 2.9.2 Session events
  - [What the adapters report](2.9.2-session-events.md#what-the-adapters-report)
- 2.9.3 Streaming and the UI
  - [What the web events carry](2.9.3-streaming-and-ui.md#what-the-web-events-carry)
- 2.10 Users and signing in
  - [Password rules](2.10-users-and-signing-in.md#password-rules)
  - [The one-time password](2.10-users-and-signing-in.md#the-one-time-password)
  - [Slow-down and lockout](2.10-users-and-signing-in.md#slow-down-and-lockout)
  - [How long a device stays signed in](2.10-users-and-signing-in.md#how-long-a-device-stays-signed-in)
  - [Recovery codes](2.10-users-and-signing-in.md#recovery-codes)
  - [The authenticator](2.10-users-and-signing-in.md#the-authenticator)
  - [Sign-in starts](2.10-users-and-signing-in.md#sign-in-starts)
  - [Request bodies](2.10-users-and-signing-in.md#request-bodies)
  - [Removing users](2.10-users-and-signing-in.md#removing-users)
  - [The setup token](2.10-users-and-signing-in.md#the-setup-token)
  - [Skipping the basics](2.10-users-and-signing-in.md#skipping-the-basics)
  - [Records from before users](2.10-users-and-signing-in.md#records-from-before-users)
  - [Since you left per user](2.10-users-and-signing-in.md#since-you-left-per-user)
- 2.11.1 The Stats page
  - [Tokens per day and the Usage windows are Office-wide](2.11.1-the-stats-page.md#tokens-per-day-and-the-usage-windows-are-office-wide)
  - ["This week"](2.11.1-the-stats-page.md#this-week)
  - [System health is Office-wide](2.11.1-the-stats-page.md#system-health-is-office-wide)
- 2.11.2 Tokens and cost
  - [Estimated cost](2.11.2-tokens-and-cost.md#estimated-cost)
  - [When an estimate is about right](2.11.2-tokens-and-cost.md#when-an-estimate-is-about-right)
  - [The Task attribute](2.11.2-tokens-and-cost.md#the-task-attribute)
  - [Metric attributes carry names](2.11.2-tokens-and-cost.md#metric-attributes-carry-names)
  - [The default range of Tokens and cost](2.11.2-tokens-and-cost.md#the-default-range-of-tokens-and-cost)
- 2.11.3 System health
  - [Routes are named by their template, statements by their shape](2.11.3-system-health.md#routes-are-named-by-their-template-statements-by-their-shape)
  - [A route is slow over 500 ms](2.11.3-system-health.md#a-route-is-slow-over-500-ms)
  - [1 h is the default range](2.11.3-system-health.md#1-h-is-the-default-range)
- 2.11.4 Pipeline heat
  - [The default range of Pipeline heat](2.11.4-pipeline-heat.md#the-default-range-of-pipeline-heat)
  - [Ten rounds before colour](2.11.4-pipeline-heat.md#ten-rounds-before-colour)
- 2.12 Test instances
  - [Port variable](2.12-test-instances.md#port-variable)
  - [Test instances at once](2.12-test-instances.md#test-instances-at-once)
  - [Idle time](2.12-test-instances.md#idle-time)
  - [Proxy ports](2.12-test-instances.md#proxy-ports)
  - [Build time](2.12-test-instances.md#build-time)
  - [Install time](2.12-test-instances.md#install-time)
  - [Kept Build to install files](2.12-test-instances.md#kept-build-to-install-files)
  - [Implementation notes](2.12-test-instances.md#implementation-notes)
- 2.13 Connected devices
  - [Serial path](2.13-connected-devices.md#serial-path)
  - [RFC 2217 port number](2.13-connected-devices.md#rfc-2217-port-number)
  - [The round trip](2.13-connected-devices.md#the-round-trip)
  - [The helper's wait](2.13-connected-devices.md#the-helpers-wait)
  - [adb steps](2.13-connected-devices.md#adb-steps)
  - [adb reconnect](2.13-connected-devices.md#adb-reconnect)
  - [The pairing's wait](2.13-connected-devices.md#the-pairings-wait)
  - [The pairing environment's start](2.13-connected-devices.md#the-pairing-environments-start)
  - [A run's relay](2.13-connected-devices.md#a-runs-relay)
  - [A paired phone's reconnect](2.13-connected-devices.md#a-paired-phones-reconnect)
  - [The adb key's size](2.13-connected-devices.md#the-adb-keys-size)
  - [A dropped relay socket](2.13-connected-devices.md#a-dropped-relay-socket)
  - [Browsers supported](2.13-connected-devices.md#browsers-supported)
- 2.13.1 Android emulator
  - [Android emulators at once](2.13.1-android-emulator.md#android-emulators-at-once)
  - [Idle time](2.13.1-android-emulator.md#idle-time)
  - [Its size](2.13.1-android-emulator.md#its-size)
  - [How long it may take](2.13.1-android-emulator.md#how-long-it-may-take)
  - [The screen's pictures](2.13.1-android-emulator.md#the-screens-pictures)
  - [Implementation notes](2.13.1-android-emulator.md#implementation-notes)
- 2.15 Actions
  - [Actions at once](2.15-actions.md#actions-at-once)
  - [An Action's time limit](2.15-actions.md#an-actions-time-limit)
  - [Action runs kept](2.15-actions.md#action-runs-kept)
  - [Implementation notes](2.15-actions.md#implementation-notes)
- 2.16 Page bridge
  - [Reconnect window](2.16-page-bridge.md#reconnect-window)
  - [Operate access](2.16-page-bridge.md#operate-access)
  - [Lists and caps](2.16-page-bridge.md#lists-and-caps)
  - [One request at a time](2.16-page-bridge.md#one-request-at-a-time)
  - [Defaults](2.16-page-bridge.md#defaults)
- 2.17 Files space
  - [Agents ask before writing elsewhere](2.17-files-space.md#agents-ask-before-writing-elsewhere)
  - [Local disk folder](2.17-files-space.md#local-disk-folder)
  - [Changing storage](2.17-files-space.md#changing-storage)
  - [Files spaces in a test instance](2.17-files-space.md#files-spaces-in-a-test-instance)
  - [Upload part size](2.17-files-space.md#upload-part-size)
  - [Upload size limit](2.17-files-space.md#upload-size-limit)
  - [Unfinished uploads](2.17-files-space.md#unfinished-uploads)
  - [Bin period](2.17-files-space.md#bin-period)
  - [Folder link listing](2.17-files-space.md#folder-link-listing)
  - [Editable text size](2.17-files-space.md#editable-text-size)
  - [History kept](2.17-files-space.md#history-kept)
  - [Storage readings in System health](2.17-files-space.md#storage-readings-in-system-health)
- 2.18 Servers and Installed apps
  - [A new Installed app](2.18-installed-apps.md#a-new-installed-app)
  - [When status is read](2.18-installed-apps.md#when-status-is-read)
  - [Operation time limits](2.18-installed-apps.md#operation-time-limits)
  - [Output kept and shown](2.18-installed-apps.md#output-kept-and-shown)
  - [How long the record is kept](2.18-installed-apps.md#how-long-the-record-is-kept)
  - [Authority on Installed apps](2.18-installed-apps.md#authority-on-installed-apps)
  - [Not in the first release](2.18-installed-apps.md#not-in-the-first-release)
- 2.19 Tool shelf
  - [File limits](2.19-tool-shelf.md#file-limits)
  - [Data limits](2.19-tool-shelf.md#data-limits)
  - [Internet limits](2.19-tool-shelf.md#internet-limits)
  - [Reading limits](2.19-tool-shelf.md#reading-limits)
  - [Background limits](2.19-tool-shelf.md#background-limits)
  - [Limits](2.19-tool-shelf.md#limits)
  - [Builds tools](2.19-tool-shelf.md#builds-tools)
  - [Authority on the Tool shelf](2.19-tool-shelf.md#authority-on-the-tool-shelf)
  - [Left for later](2.19-tool-shelf.md#left-for-later)
- 2.19.1 What a tool's access lets it do
  - [Named sites' limits](2.19.1-tool-access.md#named-sites-limits)
  - [Powers' limits](2.19.1-tool-access.md#powers-limits)
  - [Left for later](2.19.1-tool-access.md#left-for-later)
- 2.20 Routines
  - [A new Routine](2.20-routines.md#a-new-routine)
  - [The Routine's usage cap](2.20-routines.md#the-routines-usage-cap)
  - [Looking for due runs](2.20-routines.md#looking-for-due-runs)
  - [Runs kept](2.20-routines.md#runs-kept)
- 2.21 Experiments
  - [A new Experiment](2.21-experiments.md#a-new-experiment)
  - [Time limits](2.21-experiments.md#time-limits)
  - [An Experiment's usage cap](2.21-experiments.md#an-experiments-usage-cap)
  - [Output kept](2.21-experiments.md#output-kept)
- 4 UX direction
  - [Palette](4-ux-direction.md#palette)
  - [Density](4-ux-direction.md#density)
  - [Rail](4-ux-direction.md#rail)
  - [Phone](4-ux-direction.md#phone)
  - [Home Screen](4-ux-direction.md#home-screen)
- 4.1 UI rules
  - [Window sizes](4.1-ui-rules.md#window-sizes)
  - [Window and panel motion](4.1-ui-rules.md#window-and-panel-motion)
  - [Chat drawer width](4.1-ui-rules.md#chat-drawer-width)
  - [Needs you panel width](4.1-ui-rules.md#needs-you-panel-width)
  - [Reading width](4.1-ui-rules.md#reading-width)
  - [Picture thumbnails](4.1-ui-rules.md#picture-thumbnails)
- Shell (screen)
  - [How a page's data is read](screens/shell.md#how-a-pages-data-is-read): reads wait at most 500 ms for the event stream
  - [Project picker](screens/shell.md#project-picker): up to 10 Projects offered show as tiles
  - [Project picker](screens/shell.md#project-picker): past 10, at most 6 quick picks, Office-wide included
- 5.1 Shape
  - [Linux only](5.1-shape.md#linux-only)
  - [Only The Office's own pages reach the service](5.1-shape.md#only-the-offices-own-pages-reach-the-service)
  - [The public address](5.1-shape.md#the-public-address)
  - [Idle connections](5.1-shape.md#idle-connections)
  - Proxy ports: [2.12](2.12-test-instances.md#proxy-ports)
- 5.1.1 Releases and installs
  - [Released versions](5.1.1-releases-and-installs.md#released-versions)
  - [Installing on Debian/Ubuntu](5.1.1-releases-and-installs.md#installing-on-debianubuntu)
  - [Uninstalling](5.1.1-releases-and-installs.md#uninstalling)
  - [Installing with Docker Compose](5.1.1-releases-and-installs.md#installing-with-docker-compose)
- 5.1.2 Updates and restarts
  - [Updating The Office](5.1.2-updates-and-restarts.md#updating-the-office)
  - [Restarting The Office](5.1.2-updates-and-restarts.md#restarting-the-office)
- 5.2 Stack
  - [Which traces are kept](5.2-stack.md#which-traces-are-kept)
- 5.3 Modules
  - [Skills is its own module](5.3-modules.md#skills-is-its-own-module)
  - [MCP servers is its own module](5.3-modules.md#mcp-servers-is-its-own-module)
  - [Prompt templates is its own module](5.3-modules.md#prompt-templates-is-its-own-module)
  - [GitHub is its own module](5.3-modules.md#github-is-its-own-module)
  - [Now lives in the Notifications module](5.3-modules.md#now-lives-in-the-notifications-module)
  - [Roadmaps live in Work](5.3-modules.md#roadmaps-live-in-work)
  - [The Live view's read model lives in Conversations](5.3-modules.md#the-live-views-read-model-lives-in-conversations)
  - [Users is its own module](5.3-modules.md#users-is-its-own-module)
  - [Telemetry owns Stats](5.3-modules.md#telemetry-owns-stats)
  - [Activity reads through ports of its own](5.3-modules.md#activity-reads-through-ports-of-its-own)
  - [The System health recorder sits in the platform layer](5.3-modules.md#the-system-health-recorder-sits-in-the-platform-layer)
  - [External calls sit in the platform layer](5.3-modules.md#external-calls-sit-in-the-platform-layer)
  - [Test instances uses Run environments through their public interface](5.3-modules.md#test-instances-uses-run-environments-through-their-public-interface)
  - [Devices uses Run environments through their public interface](5.3-modules.md#devices-uses-run-environments-through-their-public-interface)
  - [Actions uses Run environments through their public interface](5.3-modules.md#actions-uses-run-environments-through-their-public-interface)
  - [Office identity is its own module](5.3-modules.md#office-identity-is-its-own-module)
  - [The domain layers take other modules' values from their domain entries](5.3-modules.md#the-domain-layers-take-other-modules-values-from-their-domain-entries)
  - [Engine types' adapters stay apart](5.3-modules.md#engine-types-adapters-stay-apart)
  - [Code hosts report their own words](5.3-modules.md#code-hosts-report-their-own-words)
  - [Modules reach Busy work, never Office updates](5.3-modules.md#modules-reach-busy-work-never-office-updates)
- 5.4.1 Engine port and kinds
  - [Office actions](5.4.1-engine-kinds.md#office-actions)
  - [One ruling step](5.4.1-engine-kinds.md#one-ruling-step)
  - [Per-kind Proposal tools fold in](5.4.1-engine-kinds.md#per-kind-proposal-tools-fold-in)
  - [Loading by area](5.4.1-engine-kinds.md#loading-by-area)
  - [The `-p` fallback matches the Agent SDK adapter](5.4.1-engine-kinds.md#the--p-fallback-matches-the-agent-sdk-adapter)
  - [MCP servers for Agents](5.4.1-engine-kinds.md#mcp-servers-for-agents)
  - [Language servers for Agents](5.4.1-engine-kinds.md#language-servers-for-agents)
  - [A Stage's Sub-agents run in the foreground](5.4.1-engine-kinds.md#a-stages-sub-agents-run-in-the-foreground)
- 5.4.2 The OpenAI-compatible API engine
  - [The OpenAI-compatible API engine is The Office's own agent loop](5.4.2-openai-compatible-api-engine.md#the-openai-compatible-api-engine-is-the-offices-own-agent-loop)
- 5.4.3 The Codex engine
  - [The Codex engine](5.4.3-codex-engine.md#the-codex-engine)
  - [Codex sign-in](5.4.3-codex-engine.md#codex-sign-in)
  - [Codex: the Office rules through approval requests](5.4.3-codex-engine.md#codex-the-office-rules-through-approval-requests)
  - [Codex: sandbox kept to the worktree](5.4.3-codex-engine.md#codex-sandbox-kept-to-the-worktree)
  - [Codex: Office tools over MCP](5.4.3-codex-engine.md#codex-office-tools-over-mcp)
  - [Codex: Stage answers held to the schema](5.4.3-codex-engine.md#codex-stage-answers-held-to-the-schema)
  - [Codex: usage windows](5.4.3-codex-engine.md#codex-usage-windows)
  - [Codex: cost](5.4.3-codex-engine.md#codex-cost)
  - [Codex: capabilities as the engine check showed them](5.4.3-codex-engine.md#codex-capabilities-as-the-engine-check-showed-them)
  - [Codex's own features kept out](5.4.3-codex-engine.md#codexs-own-features-kept-out)
- 5.4.4 The Copilot CLI engine
  - [The Copilot CLI engine](5.4.4-copilot-cli-engine.md#the-copilot-cli-engine)
  - [Copilot CLI: the Office rules through the pre-tool-use hook](5.4.4-copilot-cli-engine.md#copilot-cli-the-office-rules-through-the-pre-tool-use-hook)
  - [Copilot CLI: Office tools and MCP servers](5.4.4-copilot-cli-engine.md#copilot-cli-office-tools-and-mcp-servers)
  - [Copilot CLI: kept out](5.4.4-copilot-cli-engine.md#copilot-cli-kept-out)
  - [Copilot CLI: Sub-agents](5.4.4-copilot-cli-engine.md#copilot-cli-sub-agents)
  - [Copilot CLI: usage](5.4.4-copilot-cli-engine.md#copilot-cli-usage)
  - [Copilot CLI: capabilities as the engine check showed them](5.4.4-copilot-cli-engine.md#copilot-cli-capabilities-as-the-engine-check-showed-them)
- 5.4.5 Engines and the engine cascade
  - [Engines are a list](5.4.5-engines-and-cascade.md#engines-are-a-list)
  - [Models and efforts of an engine type](5.4.5-engines-and-cascade.md#models-and-efforts-of-an-engine-type)
  - [Models an engine lists](5.4.5-engines-and-cascade.md#models-an-engine-lists)
  - [A Claude Code engine](5.4.5-engines-and-cascade.md#a-claude-code-engine)
  - [A Copilot CLI engine](5.4.5-engines-and-cascade.md#a-copilot-cli-engine)
  - [A Gemini CLI engine](5.4.5-engines-and-cascade.md#a-gemini-cli-engine)
  - [An OpenAI-compatible API engine](5.4.5-engines-and-cascade.md#an-openai-compatible-api-engine)
  - [Two cascades](5.4.5-engines-and-cascade.md#two-cascades)
  - [The engine cascade](5.4.5-engines-and-cascade.md#the-engine-cascade)
  - [The model and effort cascade](5.4.5-engines-and-cascade.md#the-model-and-effort-cascade)
  - [A session whose engine changes](5.4.5-engines-and-cascade.md#a-session-whose-engine-changes)
  - [Roles that need Office tools and a held answer](5.4.5-engines-and-cascade.md#roles-that-need-office-tools-and-a-held-answer)
  - [The API](5.4.5-engines-and-cascade.md#the-api)
  - [Removing an engine](5.4.5-engines-and-cascade.md#removing-an-engine)
  - [Moving the earlier engine settings over](5.4.5-engines-and-cascade.md#moving-the-earlier-engine-settings-over)
- 5.4.6 Stand-in Engines and usage windows
  - [Stand-in Engines](5.4.6-stand-in-engines-and-usage-windows.md#stand-in-engines)
  - [A Project's own list](5.4.6-stand-in-engines-and-usage-windows.md#a-projects-own-list)
  - [Stand-ins of another engine type](5.4.6-stand-in-engines-and-usage-windows.md#stand-ins-of-another-engine-type)
  - [Picking the engine to run on](5.4.6-stand-in-engines-and-usage-windows.md#picking-the-engine-to-run-on)
  - [A forced engine has no stand-ins](5.4.6-stand-in-engines-and-usage-windows.md#a-forced-engine-has-no-stand-ins)
  - [Stand-ins at Start](5.4.6-stand-in-engines-and-usage-windows.md#stand-ins-at-start)
  - [A running Stage switches](5.4.6-stand-in-engines-and-usage-windows.md#a-running-stage-switches)
  - [A person's Thread switches](5.4.6-stand-in-engines-and-usage-windows.md#a-persons-thread-switches)
  - [Carrying a session](5.4.6-stand-in-engines-and-usage-windows.md#carrying-a-session)
  - [A turn refused for a used-up usage window](5.4.6-stand-in-engines-and-usage-windows.md#a-turn-refused-for-a-used-up-usage-window)
  - [Checking the usage windows](5.4.6-stand-in-engines-and-usage-windows.md#checking-the-usage-windows)
  - [Window start](5.4.6-stand-in-engines-and-usage-windows.md#window-start)
- 5.4.7 The Gemini CLI engine
  - [The Gemini CLI engine](5.4.7-gemini-cli-engine.md#the-gemini-cli-engine)
  - [Gemini CLI: sign-in](5.4.7-gemini-cli-engine.md#gemini-cli-sign-in)
  - [Gemini CLI: the headless transport](5.4.7-gemini-cli-engine.md#gemini-cli-the-headless-transport)
  - [Gemini CLI: the repository's Gemini settings](5.4.7-gemini-cli-engine.md#gemini-cli-the-repositorys-gemini-settings)
  - [Gemini CLI: the Office rules through the BeforeTool hook](5.4.7-gemini-cli-engine.md#gemini-cli-the-office-rules-through-the-beforetool-hook)
  - [Gemini CLI: Office tools and MCP servers](5.4.7-gemini-cli-engine.md#gemini-cli-office-tools-and-mcp-servers)
  - [Gemini CLI: answers held to a schema](5.4.7-gemini-cli-engine.md#gemini-cli-answers-held-to-a-schema)
  - [Gemini CLI: skills and instructions](5.4.7-gemini-cli-engine.md#gemini-cli-skills-and-instructions)
  - [Gemini CLI: usage](5.4.7-gemini-cli-engine.md#gemini-cli-usage)
  - [Gemini CLI: capabilities as the engine check showed them](5.4.7-gemini-cli-engine.md#gemini-cli-capabilities-as-the-engine-check-showed-them)
- 5.5 Git and isolation
  - [Merged branches kept](5.5-git-and-isolation.md#merged-branches-kept)
  - [Install inputs](5.5-git-and-isolation.md#install-inputs)
  - [Git-state operations' limits](5.5-git-and-isolation.md#git-state-operations-limits)
  - [The base branch's upstream](5.5-git-and-isolation.md#the-base-branchs-upstream)
  - [Clones](5.5-git-and-isolation.md#clones)
  - [An empty repository's first commit](5.5-git-and-isolation.md#an-empty-repositorys-first-commit)
  - [A Publish a branch Task's source branch](5.5-git-and-isolation.md#a-publish-a-branch-tasks-source-branch)
  - [A Publish a branch Task's Target branch](5.5-git-and-isolation.md#a-publish-a-branch-tasks-target-branch)
  - [The Office identity](5.5-git-and-isolation.md#the-office-identity)
  - [The CPU limit](5.5-git-and-isolation.md#the-cpu-limit)
  - [The other limits of run environments](5.5-git-and-isolation.md#the-other-limits-of-run-environments)
  - [A test instance's checkout](5.5-git-and-isolation.md#a-test-instances-checkout)
  - [An Action run's checkout](5.5-git-and-isolation.md#an-action-runs-checkout)
  - [A pairing environment](5.5-git-and-isolation.md#a-pairing-environment)
  - [Run environments after a restart](5.5-git-and-isolation.md#run-environments-after-a-restart)
  - [The build cache volume](5.5-git-and-isolation.md#the-build-cache-volume)
  - [The Shared cache](5.5-git-and-isolation.md#the-shared-cache)
  - [A host folder's path in a run environment](5.5-git-and-isolation.md#a-host-folders-path-in-a-run-environment)
  - [The repository's git data in a run environment](5.5-git-and-isolation.md#the-repositorys-git-data-in-a-run-environment)
  - [The file of earlier Stage runs in a run environment](5.5-git-and-isolation.md#the-file-of-earlier-stage-runs-in-a-run-environment)
  - [The Office device helper in a run environment](5.5-git-and-isolation.md#the-office-device-helper-in-a-run-environment)
  - [Run environments with a non-root Office](5.5-git-and-isolation.md#run-environments-with-a-non-root-office)
  - [What a run environment definition may set](5.5-git-and-isolation.md#what-a-run-environment-definition-may-set)
  - [A run environment's image](5.5-git-and-isolation.md#a-run-environments-image)
  - [The compose CLI's environment](5.5-git-and-isolation.md#the-compose-clis-environment)
  - [Writing the run environment definition](5.5-git-and-isolation.md#writing-the-run-environment-definition)
  - [The environment check tool](5.5-git-and-isolation.md#the-environment-check-tool)
  - [The workstation command tool](5.5-git-and-isolation.md#the-workstation-command-tool)
- 6 Permissions and safety
  - [Authority by role](6-permissions-and-safety.md#authority-by-role)
  - [Reading the database](6-permissions-and-safety.md#reading-the-database-1)
  - [A missing authority value](6-permissions-and-safety.md#a-missing-authority-value)
  - Tool loading: [5.4.1](5.4.1-engine-kinds.md#loading-by-area)
  - [Project setting changes listed](6-permissions-and-safety.md#project-setting-changes-listed)
  - [Default profiles](6-permissions-and-safety.md#default-profiles)
  - [What a record made in a Thread links to](6-permissions-and-safety.md#what-a-record-made-in-a-thread-links-to)

A new default goes into the Defaults of the page it belongs to and gets a line here; a new concept gets a line in the [topic map](#topic-map) ([AGENTS.md](../../AGENTS.md), "Knowledge base").
