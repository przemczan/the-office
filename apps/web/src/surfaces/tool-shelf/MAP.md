# Tool shelf surface: map

## Owns

- The shelf (`tool-shelf-page.tsx`): the tiles, New tool, the Examples (`examples.tsx`), the empty shelf, the way to Removed tools (`removed-tools-page.tsx`).
- An open tool (`open-tool-page.tsx`): its head, its tabs and Full screen; its page in its frame (`tool-tab.tsx`) and its versions (`versions-tab.tsx`, `files-dialog.tsx`), its access (`access-tab.tsx`, `access-group.tsx`, `background-access.tsx`) and its saved data (`data-tab.tsx`).
- The tool's own folder: on the Access tab `where-its-files-are.tsx`, on the Data tab `files-card.tsx`, worded by `own-folder-words.ts`; a file the tool opens for the user, `use-opened-file.ts` over the shell's `shelf-tools/`.
- The page's end of the channel an open tool speaks over (`tool-channel.ts`), joined to the service and its events by `use-tool-channel.ts`.
- Picking a row's Projects (`projects-picker.tsx`), a window on the Access tab (`pick-projects-dialog.tsx`) and a step of the review; `row-projects.ts` has its words and rules.
- Picking a row's Installed apps (`installed-apps-picker.tsx`), a window (`pick-installed-apps-dialog.tsx`) or a step of the review, worded by `row-installed-apps.ts`; `own-choice.ts` says what each kind of row has picked.
- Picking the people a row may ask (`people-picker.tsx`), a window (`pick-people-dialog.tsx`) or a step of the review, worded by `row-people.ts`; the daily token limit with today's use (`token-limit.tsx`, `token-limit-words.ts`).
- A held tool's named sites: on the Access tab `where-it-can-send.tsx`, in the review `site-rows.tsx`, worded by `named-sites.ts`.
- The secrets of the version in use: the card (`secrets.tsx`), and the windows to type or remove one (`secret-dialogs.tsx`).
- The question before a held tool opens a site it didn't name (`use-tool-links.ts`), over the shell's `shelf-tools/`.
- The times it runs at (`tool-schedule.tsx`, `schedule-editor.tsx`, `schedule-words.ts`), on the Access tab and in the review.
- The record a tool opens on the user's press (`opened-record.ts`).
- What an open tool asks first: the queue (`use-create-asks.ts`), its window (`ask-to-create-dialog.tsx`) and the half second it takes no press in (the shell's `use-hold-presses.ts`).
- The one notice over an open tool's page (`tool-notice.tsx`): the fire alarm, a stop, a version that waits or one that is ready.
- The Record tab (`record-tab.tsx`, `record-words.ts`), a background run in it (`run-details.tsx`, `run-words.ts`), and over it what the tool asked first in the background (`waiting-requests.tsx`).
- The tool's one badge (`badge-of-tool.ts` says which), Start again and Ask for a fix.
- The review of a version (`review-dialog.tsx`), which `?review=<version>` opens over any tab; `version-review.ts` says which version needs one.
- Its windows: Name and icon, Remove, Use version with its choice of saved data (`use-version-dialog.tsx`), Clear, Bring back, Delete for good.

## Talks to

- The service through `src/api/shelf-tools.ts`, the Office actions through `callOfficeAction`, and `/tool-pages/<pass>/…`, which only the frame opens.
- The frame: `office.js`, the service's file, says hello by `postMessage` and is handed one end of a `MessageChannel`; its calls go to `POST /shelf-tools/:id/calls`, and the user's answer to what it asks first to `…/creates/:createId/answer`, `…/questions/:questionId/answer` for a question, or `…/work-changes/:changeId/answer` for a change, drop or start of work.
- The event `shelf-tool.data-changed`: the saved data alone is read again, and an open tool is told, unless its own page changed it.
- The event `shelf-tool.record-changed`: the record alone is read again, with the runs read whole, the requests that wait and today's tokens, whose keys are under its own.
- The event `shelf-tool.event`: handed to the open page of its tool. The stream passes on only the types `src/api/shelf-tools.ts` names.
- The event `shelf-tool.folders-changed`, from `src/api/shelf-tools-folder.ts`: everything of the tools is read again, the folders with it.
- Files spaces: a tool's folder is a link into them, **Try again** is their connection check, and a file opens in the shell's `FilesSpaceLinkWindow`.
- The Installed apps, from `src/api/installed-apps.ts`: an app removed since stays in a tool's picks, so rows count only those there.
- The people a tool may ask, from `GET /shelf-tools-people`, kept under the Roles' key so a hire or a changed card refreshes them: one who can't be asked any more stays in the picks, so rows count only those there.
- The fire alarm's state, from the query of Now.
- The shell's `shelf-tools/`: the question before a site, a file's window and what holds presses off, shared with a tool's Notification.
- The shell's `ToolMark` (also on the chat card and the mention's chip) and `useAskInChat`, for the holder of Builds tools.
- The routes in `router.tsx`: `/tools`, `/tools/removed`, `/tools/$toolId` with its Tool tab, `/versions`, `/record` (and `/record/$entryId`), `/access` and `/data`.

## Traps

- A typed secret stays in its window alone: its mutation is dropped as the window closes (`useToolChange`'s `forgets`), and no query holds one.
- The service refuses a row that uses tokens while the tool has no limit: `access-rows.tsx` sends the starting limit with the first one allowed, the review what its field holds.
- `removed` is a static route of its own, so it never reads as a tool's id.
- A site's row sends that site alone, and a review the token limit only once changed: what the page read may be older than what is set.
- The frame's `sandbox` never gets `allow-same-origin`, `allow-popups`, `allow-modals` or `allow-top-navigation`: the first alone would give a tool the user's sign-in.
- Moving a frame in the document, or changing its place among React's children, loads it again and loses what the user typed: Full screen hides the shell with `data-page-fills-window` on `<html>` instead.
- A frame's second `load` means the tool left its page: a tool is one page, and the browser refuses the rest.
- What a tool sends is untrusted: `tool-channel.ts` answers the window of its own frame alone, once, and forwards a call unread. The tool, the version and the page it names to the service are this page's words, never the tool's.
- An answer `{asked}` never reaches the tool: `use-tool-channel.ts` holds its call until the user's answer gives an outcome.
- Leaving or reloading the tool declines all that wait, but not one whose answer is on its way.
- A create asked first in the background has no call waiting, so closing its window leaves it waiting; one asked from the page is declined.
- Each ask is a window of its own, keyed by the create's id, so the half second starts afresh. It takes the focus from the frame, which would keep Esc, and never puts it on a button.
- What the tool wrote shows as plain text, never as Markdown.
- The Task or Idea in an ask's window opens in a browser tab of its own: going there in place would leave the tool, which declines what it asks.
- Whatever row uses tokens brings the People and tokens group, with no row of its own when the tool asks nobody.
- `openLink` and `openFile` count a press in the tool alone (`pressedInTool` in `tool-channel.ts`): one on The Office's own page, made while it waits too, is waited out first. What a tool hears of `openFile` is that it opened or why not, never the file's ids.
- A held tool's HTML file opens as text: the tool wrote it, and a script in the preview could connect past its sites.
- `ShelfTool.sites` null is the whole internet, an empty list no site at all; with no version in use null says nothing.
- `siteOf` in the shell's `tool-links.ts` names a site as the service's `named-sites.ts` does: change both together.
- `/record/$entryId` has no component: the Record tab reads the id, and further pages until it finds the entry.
- The channel listens from a layout effect, so before a script in the frame can run, and closes as the frame leaves its page.
- `crypto.randomUUID` is missing where The Office is open over plain HTTP, so an opening's id is made with `getRandomValues`.
- A download is read before it is saved, as the service refuses it from a shared tab: a plain link would lose the refusal.
- An earlier version whose `dataFormat` is below the saved data's goes through `use-reviewed` with the data picked; the Office action refuses it.
- `lookNow` reads each token as an element's computed `color`: as a custom property it may still hold `color-mix(…)`, which the contract refuses.
- A page pass ends as the page closes or reloads, and with the service; the frame then loads nothing more until Reload.

## Spec

- [screens/tool-shelf.md](../../../../../docs/spec/screens/tool-shelf.md), [2.19 Tool shelf](../../../../../docs/spec/2.19-tool-shelf.md), [4.1 UI rules](../../../../../docs/spec/4.1-ui-rules.md)

<!-- Generated by `npm run maps` from the code; edit only above this line. -->

## Files

### ./

- `access-group.tsx`: AccessGroup
- `access-groups.ts`: AccessGroupRows, accessGroupsOf, settingsToGive, settingCountWords
- `access-row.tsx`: AccessRow
- `access-rows.tsx`: AccessRows
- `access-tab.tsx`: AccessTab
- `ask-for-a-fix.tsx`: AskForAFix
- `ask-for-a-tool.ts`: NEW_TOOL_DRAFT, AskForATool, useAskForATool, draftAbout
- `ask-to-create-dialog.tsx`: AskToCreateDialog
- `background-access.tsx`: WhyItDoesntRun
- `background-words.ts`: setOffWords, stopWords
- `badge-of-tool.ts`: BadgedTool, ToolBadgeWords, badgeOf
- `data-tab.tsx`: DataTab
- `data-to-start-with.tsx`: StartingData, useStartingData, DataToStartWith
- `examples.tsx`: Examples
- `files-card.tsx`: FilesCard
- `files-dialog.tsx`: filesTitle, FilesDialog, VersionFiles
- `installed-apps-picker.tsx`: InstalledAppsPicker
- `look-now.ts`: lookNow
- `name-and-icon-dialog.tsx`: NameAndIconDialog
- `named-sites.ts`: isReading, allowedSites, sitesAllowedFor, siteCountWords, sitesWithVersion, sentToWords, openLimits, waysOpenWords
- `nothing-picked.tsx`: NothingPicked, focusFirstNothingPicked
- `open-tool-context.ts`: OpenToolContext, useOpenTool
- `open-tool-page.tsx`: OpenToolPage
- `open-tool.fixtures.tsx`: PASSES, opensVersionOne, tabOf, tell, frameOf, helloFrom
- `opened-record.ts`: useOpenRecord
- `own-choice.ts`: OwnChoice, ownChoiceOf, rowsWithNothingPicked
- `own-folder-words.ts`: folderSizeWords, filesTroubleTitle
- `people-picker.tsx`: PeoplePicker
- `pick-installed-apps-dialog.tsx`: PickInstalledAppsDialog
- `pick-people-dialog.tsx`: PickPeopleDialog
- `pick-projects-dialog.tsx`: PickProjectsDialog
- `projects-picker.tsx`: ProjectsPicker
- `record-tab.tsx`: ToolRecordTab
- `record-words.ts`: RECORD_NAMES, WORK_CHANGE_VERBS, entryTitle, questionStart, givenWords, giverName, giverWords, entryLine, fileCountWords, NOT_ANSWERED, answerWords, allowedWords, questionEndWords, timesWords, entryIcon, entriesByDay
- `remove-tool-dialog.tsx`: RemoveToolDialog
- `removed-tools-page.tsx`: RemovedToolsPage
- `review-dialog.tsx`: ReviewInAddress
- `row-giver.tsx`: RowGiverMark, GivenByPerson
- `row-installed-apps.ts`: takesInstalledApps, pickedAppsWords, pickingAppsTitle, withAppsThere, closedToAgentsWords
- `row-people.ts`: PICKING_PEOPLE_TITLE, takesPeople, pickedPeopleWords, withPeopleThere
- `row-projects.ts`: NOTHING_PICKED, PickTarget, takesProjects, takesOfficeWide, rowsToPickFor, isNothing, pickedWords, pickingTitle, pickedNow
- `run-details.tsx`: RunDetails
- `run-words.ts`: runTitle, runLine, runTimeWords, eventName, eventLine, readWords, requestsWords, triesWords, notGivenLines
- `saved-data-words.ts`: takenBeforeWords, valuesWords
- `schedule-editor.tsx`: ScheduleEditor
- `schedule-words.ts`: TimesOfDay, Weekday, EVERY_DAY, TOO_CLOSE, TIME_NOT_ADDED, scheduleProblem, hasTimesTooClose, isSameSchedule, everyWords, scheduleWords, dueWords
- `secret-dialogs.tsx`: TypeSecretDialog, RemoveSecretDialog
- `secrets.tsx`: Secrets, SecretsOfVersion, secretCountWords
- `setting-row.tsx`: SettingRow, ToolSays
- `site-rows.tsx`: SiteRow, SiteList, OpenLimitList
- `start-again.tsx`: StartAgain
- `token-limit-words.ts`: startingLimit, needTokenLimit, limitTyped, startedEarlierWords, tokenUsersWords
- `token-limit.tsx`: TokenLimitField, DailyTokenLimit
- `tool-badge.tsx`: ToolBadge
- `tool-channel.ts`: ToolChannelOptions, ToolChannel, openToolChannel
- `tool-notice.tsx`: ToolNotice
- `tool-schedule.tsx`: ToolSchedule, ReviewedSchedule
- `tool-shelf-page.tsx`: ToolShelfPage
- `tool-shelf.fixtures.ts`: TOOL_ID, TOOL, toolVersion, projectsNamed, CTO_ROLE
- `tool-tab.tsx`: ToolTab
- `use-create-asks.ts`: CreateAsks, useCreateAsks
- `use-opened-file.ts`: useOpenedFile
- `use-tool-change.ts`: useToolChange
- `use-tool-channel.ts`: useToolChannel
- `use-tool-links.ts`: useToolLinks
- `use-version-dialog.tsx`: UseVersionDialog
- `version-review.ts`: startingSetting, startingTimes, allowedAlready, askedBeyond, sitesBeyond, needsReview, waitingVersionOf, stopOf, asksForWords, useOpenReview
- `versions-tab.tsx`: VersionsTab
- `waiting-requests.tsx`: WaitingRequests
- `where-it-can-send.tsx`: WhereItCanSend
- `where-its-files-are.tsx`: WhereItsFilesAre
- Tests: access-and-data.test.tsx, ask-people.test.tsx, asked-first.test.tsx, background.test.tsx, installed-apps-access.test.tsx, named-sites.test.tsx, open-link.test.tsx, open-record.test.tsx, open-tool-page.test.tsx, own-files.test.tsx, record-tab.test.tsx, run-details.test.tsx, schedule-words.test.ts, secrets.test.tsx, tool-channel.test.ts, tool-schedule.test.tsx, version-review.test.tsx
