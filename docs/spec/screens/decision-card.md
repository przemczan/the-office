# Decision card

Covers: the Decision card and its forms (the form in place, the compact card, the approval card, the Bug Task card, the answered card), the details window, Submit, Accept, Ask me again, Dismiss, comments, progress, drafts, where a card shows.

## Where it is

- On Now and in the Needs you panel ([now.md](now.md#needs-you), [shell.md](shell.md#needs-you-panel)), where it sits under the Task's title and Project chip with when it was asked in place of where.
- On the Task page's Needs you card ([task-page.md](task-page.md)), on an Initiative's page for a Decision on no Task ([initiative-page.md](initiative-page.md)).
- In a Thread's log ([thread.md](thread.md)): short while open, whole once answered; inline and whole in a person's chat.
- In a window (Open details), from the compact card or from a Mention of a waiting Decision in a chat.
- A link to a Decision (`?decision=<id>`, with `taskThread` or `initiativeThread`) brings its card into view and marks it (`aria-current`).
- The same Decision shows one draft wherever it shows.

## Layout

- A card (`section`) named "Decision: <first question>[ (and N more questions)]". Top line: a **Decision** badge (amber while open, gray once settled), who asks (the person's tag, or "The Office"), "to <Consultant>" while it is put to one, "· N questions" past one, where or when it was asked, and a link icon button "Copy link".
- Below: the card's body, one of the forms below.
- The card's `where` decides the form: Needs you (Now, the panel, the Task page), a Thread that answers it in place, or inline in a chat.
- One action, one look, on every form: an action that sends the answer is primary (**Submit**, **Accept**, **Create the Bug Task**, the **Ask me again** and **Dismiss** steps' confirm, the approval card's recommended option); one that only opens something or starts a step is secondary (**Open details**, **Ask me again**, **Dismiss**, **Previous**, **Next**, **Cancel**), so the filled button is always the answer.

## Which form

- Answered, asked again or closed: the answered card.
- An approval (`kind` approval): the approval card, never a form.
- A Bug Task Decision (`kind` bug-task): the Bug Task card, compact in the shared feed.
- In the shared feed (Now and the Needs you panel), with 2 or more questions or any Attachment: the compact card.
- On the Task page's Needs you card and in Threads, past 3 questions or with any Attachment, outside an inline chat card: the compact card.
- Otherwise: the form in place. An inline chat card is always the whole form in place.
- Where a card shows is in [2.4.2](../2.4.2-decisions.md#where-a-decision-shows).

## The form in place

- Per question, a group named "Question N": the question as Markdown, numbered when there are several (the number turns to a check once answered).
- A choice (radio list, native radios): each option with a **Recommended** badge on the recommended one, and the last line **None of these: answer in words**. The recommended option is picked at first. Under the list: "<asker> recommends “<option>”: <reason>".
- A choice of several (checkbox list, native checkboxes, the group named by the question): the hint "Pick every option that applies." under the question, each option with a **Recommended** badge on each recommended one, no None of these line. The recommended options are checked at first. Under the list: "<asker> recommends “<option>”, “<option>”: <reason>".
- With None of these picked, or a choice of several with no box checked, a required box **Your answer in words** (placeholder "None of the options: say what you want instead"), which is the answer; no comment link then.
- An open question: the label "Answered in words" and, when the asker gave why, "Why <asker> needs it: <why>"; a required box **Your answer** (placeholder "Your answer in words"; for a request "Say what you did, or why you can't").
- A request (`kind` request) has no question text of its own: the card's line reads "Asked <you|name> to: <the request>".
- Each answer's comment is folded behind **Add a comment** (plus icon) until opened or written, then a box **Comment** ("Optional.", placeholder "Anything to add to this answer"). An approval has none.
- Above the questions: the context as Markdown, and "<Name> passed it on: <reason>" lines for each Consultant that passed it on.
- A Gate put in Auto mode ([2.3.3](../2.3.3-gates-and-checks.md#gates-in-auto-mode)) is a Decision with Continue and one Send back option per Stage the Gate allows, its context giving the Definition of Done with the user's own statements apart, the changes, how to read the diff and the Attachments, which the card lists too; once someone acts at the Gate, it reads as closed.
- A Decision put in Auto mode ([2.1.5](../2.1.5-planning-and-start.md#decisions-in-auto-mode)) adds lines there: "In Auto mode: put to <Name> for <topic>"; "<Reviewer> can't be consulted" (or "asked it themselves") for each person passed over; "Nobody could answer in Auto mode, so it waits on you" when none could; and "<Name> passed it on to you as critical, <category>: <reason>" for a pass-on to the user, for you to judge.
- In a Consultation: "Waiting on <name> in a Consultation. Take it over to answer here." with **Take it over** (secondary). The form is locked until it is pressed: options, comments, Submit, Ask me again, Accept and an approval's options wait, with "Take it over first." as the reason.
- **Take it over** only unlocks the form, wherever the Decision shows on the page; the line then reads "Waiting on <name> in a Consultation. Your answer here takes it over.", and the answer takes the Decision from the Consultant.
- After the questions: the **General comment** box ("Optional.", placeholder "Anything about the form as a whole").
- Actions: **Submit** (primary), **Ask me again** (secondary, rotate icon), **Dismiss** (secondary, circle-x icon, where [allowed](#dismiss)) and, with several questions, the progress line.
- Under the actions: why the form waits, the hints below, and the follow-up hint.

### Submit

- Submit sends each question's answer in order with its comment, a choice with no option (or a choice of several with no box checked) as its words, and the general comment when written.
- It is disabled, with the reason as its title, while: the asker is still answering ("<name> is still answering. Answer once they finish."); an answer is being sent ("Sending your answer…"); a question has no answer: "Pick an option or write your answer first." / "Write your answer first." (one question), "Answer question N in its words first." (a choice on None of these, or a choice of several with no box checked), "Answer question N first."
- A refusal shows "The answer wasn't sent" and the draft stays.
- Once sent the draft goes, the Thread takes the answer as the person's next message, and the card becomes the answered card.

### Ask me again

- Asks the person to explain or change; it is shown while the Decision has a person asking and isn't an approval.
- Pressing it replaces the actions with a step (section "Ask me again"): a box "What should <asker> explain or change?" ("Optional.", placeholder "Your general comment, sent alone"), the text "Sends this comment and no answers. Your picks stay here as a draft until you send; <asker> explains and asks again in a new form.", then **Ask me again** and **Cancel**.
- It sends the general comment alone; the picks stay in the draft.
- Disabled while the asker is still answering ("<name> is still answering. Ask again once they finish.") or an answer is sending.

### Dismiss

- Closes the Decision unanswered; shown beside Ask me again on the form in place, the compact card and the details window, and beside an approval's options ([The approval card](#the-approval-card)), only where the service allows it ([2.4.2](../2.4.2-decisions.md#sending-a-decision)): never on The Office's own Decisions, a Stage Thread's, one put to a Consultant, or one settled.
- Pressing it replaces the actions with a step (section "Dismiss"): a box "Why dismiss it?" ("Optional.", placeholder "Your general comment, sent with your next message"), the text "Closes the Decision unanswered. <asker> learns of it with your next message in the Thread.", then **Dismiss** and **Cancel**.
- Disabled while an answer is sending.

### Progress line

- "5 of 8 answered" with a bar, an untouched recommendation (a choice of several's recommended options as checked at first) counting as answered; then "Ready to submit" or the link "Question N needs an answer", which jumps to (and focuses) the first unanswered question.

### Hints

- While the person answers: "<name> is still answering. Answer once they finish." and Submit, Ask me again and Accept wait.
- In an Initiative's planning Thread the card stays answerable and says "Reaches <name> when this turn ends."
- "A question first? Ask <name> in the Thread; the Decision stays open." (inline in a chat: "below"), shown where the user may write in the Thread (never in a Stage Thread, never for The Office).

## The compact card

- For a long form or one with Attachments: the context's first line; "Question 1 of N" (or "The question" for one), the question, the recommended option with a **Recommended** badge and "<asker> recommends it: <reason>" (for a choice of several each recommended option with its badge and "<asker> recommends them: <reason>"; "Answered in words." for an open question).
- Notes: "N more questions, M of them open questions" and "N Attachments to look at in Open details" joined by " · ".
- Actions: **Accept** (check icon), **Open details**, **Dismiss** (where allowed), the badge "Draft kept · N changes" once the draft differs from the recommendations (a general comment counts as one), and the progress line (several questions).
- **Accept** shows only while every question is a choice or a choice of several and the draft is untouched; it sends every recommended option with no comments. It waits while the asker answers.
- **Open details** (secondary, maximize icon, whether Accept is shown or not) opens the window; it is disabled with "Reading the Attachments…" while they load. The progress line's "Question N needs an answer" opens the window at that question.
- The hints and the follow-up hint show under the actions.

## The approval card

- For a call held past a Hard switch, an authority setting or an MCP tool ([6 Authority](../6-permissions-and-safety.md#authority)): the question as Markdown, the context, the Consultation note, "<asker> recommends “<option>”: <reason>", and a group named "Options" with one button per option, the recommended one primary (such as **Allow once** and **Deny**).
- A held Office tool call names the real action and its input, never `call_office_tool`, and lists each field it changes, before and after, long texts as a diff, Secret values by name only ([2.4.2](../2.4.2-decisions.md#proposals-and-approvals)).
- The question reads as plain words, "Allow <asker> to <action's title>?" ([2.4.2](../2.4.2-decisions.md#proposals-and-approvals)), here, on the answered card and in the shared feed.
- Under it, a held call shows the action's title, its description (Markdown) when known, "On <subject link>" when it acts on a record, and its input as a labelled list: each key in words ("taskId" as **Task**, an id that is the subject's as its link), long texts as Markdown blocks, lists and objects as nested lists, empty values left out, Secret values by name only; a list over 20 items shows the first 20 and a fold "and <n> more" that opens the rest.
- A collapsed disclosure, "Show the call as sent", holds the exact call as formatted JSON. An approval with no held call (the consult tool's own, or one asked before the card had words) shows its question as written.
- For an operation on an [Installed app](../2.18-installed-apps.md#approvals): the question names the app and its Server ("Allow Dwight to update NotHomeAlone on home-server?"), and under it Production or Test, the operation, the exact command, whom it runs as and, for an update, whether it backs up first. An update without a backup says so in its question and in a danger notice, with **Deny** first and as the primary button.
- One click sends the answer; there is no comment, no Ask me again, no words.
- **Dismiss** (secondary, circle-x icon, where [allowed](#dismiss)) follows the options: one click closes it unanswered with no comment and no step, its title "Closes it unanswered. <asker> learns of it with your next message in the Thread."
- The options are disabled while the asker answers (title says why) or an answer is sending; Dismiss only while sending or until taken over. A refusal shows "The answer wasn't sent".

## The Bug Task card

- For a Bug Task Decision ([2.4.2](../2.4.2-decisions.md#the-bug-task-decision)): under the top line, "<asker> proposes a Bug Task", then the Agent's why as the context.
- The proposed Task's fields, editable: **Title** (required), **Description**, **Project** (the Agent's Task's at first) and **Caused by** ("Optional.", a Task picker, "Find a Task by its title").
- The **General comment** ("Optional.", placeholder "Anything about the form as a whole").
- Actions: **Create the Bug Task** (waits with "Write a title first." while the title is empty), **Don't create it**, **Fix now** (on a Decision that offers it) and **Ask me again**, with the hint "It goes to Backlog as a Bug, found while working on this Task."
- Ask me again is a step asking "What should <asker> explain or change?", as on any form.
- No Dismiss, as on any Stage Thread's Decision.
- A Create that is refused keeps the card open with its refusal shown.
- In the shared feed (Now, the Needs you panel): the context's first line, "Bug Task: <title>" and **Open details** (secondary, maximize icon, as on the compact card), which opens a Large window "<asker> proposes a Bug Task", "Found while working on <Task>" on a line under it, with the same form and its actions in the bar.
- Answered: "Created the Bug Task <Task>", linked with its state, "Chose to fix it in this Task" for Fix now, or "Didn't create the Bug Task", then the outcome line and "General comment: …".

## The details window (Open details)

- A Large window, kept at one height when there are several questions, titled with the Decision badge, who asks and "· N questions", and on a line under them the title of the Task it is on (none for a Decision on no Task). Its bar: **Submit** (closes the window once sent), **Ask me again** and, where allowed, **Dismiss**; each of the two is a step: the field, the button and **Cancel**.
- Closing keeps the draft and asks nothing first.
- With several questions: the progress line on top; the list "Questions" on the left, each row its number (check once answered), the question and its answer so far ("IndexedDB (recommended)", for a choice of several the picks joined by ", " ("IndexedDB (recommended), Cookies"), "In words: …", "Needs an answer in words", "Needs an answer"); on the right the context and Attachments, "Question N of M", the question, and **Previous** / **Next**; the last question shows **Submit** in Next's place (not while asking again). Under 900px the list is a row of numbers ("Questions by number", each "Question N", answered or missing) above the question.
- The fold at the top of the details reads **Context** or "Context and N Attachments", open at first, with the context, the passed-on lines, the Consultation note and the Attachment gallery (images and recordings open the viewer).
- With one question: the context and the question alone, scrolling.
- The general comment and the hints are at the window's foot.
- It opens at the question the progress line named, else the first.
- On a phone it is full screen, one question at a time ([4.1 Phone](../4.1-ui-rules.md#phone)):
  - the options are 48px rows and the inputs 16px text;
  - the bar is **Submit** (widest), **More actions** (**Ask me again**, **Dismiss**) and **Close**;
  - the general comment hides while a text box has focus;
  - a disabled Submit shows its reason when pressed.

## The answered card

- Read-only, where it was asked: the context's first line, then each question (numbered when several) with its answer (with "(recommended)" after the recommended option; a choice of several's picks joined by ", ", each recommended one marked so), "Comment: …", and "General comment: …".
- Past 3 questions it shows the first 3 and **Show all N**.
- The outcome line: "Answered" or "Answered by you" / "Answered by <user>"; "Answered by <person> at your request" (or "at <user>'s request") with a link to the Thread asked in; "Answered by <Consultant> in a Consultation" with **Open the Consultation** ("Answered by <Name> in a Consultation, in Auto mode" for one put in Auto mode); "Answered by The Office[: <comment>]"; "Asked again[ by …]: <comment>" or "Asked again, with no comment" (its questions read "Not answered"); "Dismissed by you" / "Dismissed by you: <comment>" (or "by <user name>" for another user; its questions read "Not answered"); or the closed line. A Thread's short form shows the same.
- Closed: "Closed: the Task was dropped." or "Closed: the Initiative ended."
- A request reads "Asked <you|name> to: …" and no question list until answered.

## The Decision in a Thread

- While open and not answerable in the Thread: a short form: the first question (with "N questions, starting with: " past one), "Waits on you." (or "Waiting on <name> in a Consultation."), and the link **Answer it in Needs you** (or **Take it over in Needs you**), which opens the Task's page at the card; and **Open the Consultation** for one put to a Consultant.
- In an Initiative's Thread a Decision on a Task names it ("On <Task>"); one on no Task reads "On no Task: about the Initiative as a whole" and is answered in the Thread itself, the whole card (compact past the threshold), the card a link lands on.
- A Decision made from a chat has no Needs you link and no copy link; a request reads "Asked <name> to: …" with no options.
- One waiting on the user in a person's chat (not a Consultation) is the whole form inline, answered there, and waits while the person answers.

## States

- Open, answering, sending, answered, asked again and closed as above.
- Waiting: Submit, Accept, Ask me again and the options wait while the asker answers; a Decision put to a Consultant shows "Waiting on <name> in a Consultation."
- Error: "The answer wasn't sent".
- Narrow window: the window's question list becomes a row of numbers under 900px.
- Drafts: one per Decision, kept in the page's memory while it lives; kept on closing the window or after a refusal, cleared once sent.

## Domain facts

- The Decision form, sending, where a Decision shows, closing: [2.4.2](../2.4.2-decisions.md).
- Consultations: [2.4.3](../2.4.3-consultations.md).
- Hard switches and approvals: [6](../6-permissions-and-safety.md).
- Window sizes and the form's rules: [4.1](../4.1-ui-rules.md).
