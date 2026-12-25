# Publish a branch window

Covers: the Publish a branch window, where it opens from, its fields (Project, source branch, target branch, Open pull request or Merge, Squash into one commit or Keep the commits, the commit message, the Stages to run), its checks and refusals, what pressing it does.

## Where it is

- A window titled "Publish a branch", size large, opened by **Publish a branch…** in:
  - the head of Work › Pull requests ([pull-requests.md](pull-requests.md#head));
  - the Project page's Pull requests tile ([project-page.md](project-page.md#pull-requests-tile)).
- It has no route of its own.
- From the Pull requests section it opens with the Project filter's Project chosen when the filter shows exactly one; from the Project page with that Project chosen and not changeable.
- A person's `publish_branch` call does the same as the window ([6](../6-permissions-and-safety.md#publish-a-branch-by-agents)).

## Layout

- Text: "Ship a branch without leaving The Office: open a pull request for it, or merge it into another branch. A Publish a branch Task does it."
- Fields, top to bottom:
  - **Project**;
  - **Source branch** and **Target branch**;
  - **What to do**: **Open pull request** or **Merge**;
  - **Commits**: **Squash into one commit** or **Keep the commits**;
  - **Commit message**, shown for Squash only;
  - **Stages to run**.
- The buttons at the foot: **Publish a branch** and **Cancel**.

## Fields

- **Project** is a searchable select of the Projects, each with its Project mark; the others stay disabled until one is chosen.
- **Source branch** and **Target branch** are the Branch picker ([project-page.md](project-page.md#the-branch-picker)) of the chosen Project, each choice showing its branch in monospace.
  - The window fetches the Project's remote once per opening, for both, with "Fetching branches…" meanwhile; no choice or Project event fetches again. The branches known here can be used until it ends, then the window reads its choices again.
  - **Publish a branch** checks the pair against a fresh fetch.
  - The source has no default; the target is the base branch until the user picks another.
  - Source choices that would be refused ([Refusals](#refusals)) are listed disabled with their reason on hover, such as "A Task is working on it."
  - **Swap** (arrows icon) between them exchanges the two.
- **What to do**, a radio, **Merge** at first when the Project has no GitHub sign-in or no remote, else **Open pull request**:
  - Open pull request: "Pushes <source> and opens a pull request into <target>."; needs Sign in with GitHub, so it is disabled with "Sign in with GitHub first." without it ([2.3.4](../2.3.4-publish.md#the-offices-own-credentials-for-publishing));
  - Merge: "Lands <source> on <target> here, and pushes <target> when it tracks a remote."
- **Commits**, a radio, Squash into one commit at first:
  - Squash into one commit: "One commit, with the message below.";
  - Keep the commits: "The commits of <source> reach <target> unchanged.", with the source's commit count and a line about the merge commit the moved target needs ([2.3.4](../2.3.4-publish.md#a-publish-a-branch-tasks-publish)).
  - With Open pull request the choice is recorded on the pull request and Merge in Work › Pull requests recommends it (hint "Used when the pull request is merged.").
- **Commit message** (Squash only): a text area filled with a suggestion from the source's own commits (the title and a summary), its first line the commit's subject and, with Open pull request, the pull request's title; the user writes or accepts it.
  - Hint: "Follows <Project>'s commit convention." when the Project's docs define one.
  - An empty message is refused: "Write a commit message."
- **Stages to run**: a checkbox per Stage of the Project's Pipeline for publishing a branch, in order, ticked as the Project keeps them ([2.1.1](../2.1.1-projects.md#project-settings)), the Pipeline's name above them.
  - A Publish Stage is ticked and disabled: "Publish always runs."
  - A Stage left unticked ends Skipped as the Task starts; with nothing ticked only Publish runs, "so it finishes in seconds" ([2.3.1](../2.3.1-stages.md#skipping)).
  - The ticks changed here are for this Task alone; the Project's own are set on its page ([project-page.md](project-page.md#pipeline-for-publishing-a-branch)).
  - A Pipeline of the Project that can't be followed (removed, no Publish Stage) shows the alert "<Project>'s Pipeline for publishing a branch can't be followed", the reason, and a link to the setting; the button stays disabled.

## Refusals

- The window checks the choice as the service does, as the user picks, and shows the reason under the field; the service checks again on **Publish a branch**.
- A source is refused when ([5.5](../5.5-git-and-isolation.md#a-publish-a-branch-tasks-source-branch)):
  - a running Task or Stage works on it ("<Task> is working on this branch."), a Ready Task's `office/<task id>` branch likewise;
  - it is the target ("The source and the target are the same branch.");
  - it has diverged from the remote's copy;
  - it is checked out elsewhere but in a paused or stopped Task's own worktree: in another Task's worktree ("It is checked out in a Task's worktree (<folder>). Once that Task is Done or Dropped, try again."), anywhere else ("It is checked out in <where>."); a Done or Dropped Task's branch is never checked out, as its worktree went when it ended;
  - it holds nothing the target lacks ("Nothing to publish: <target> already has every commit of <source>.").
- A target is refused when it doesn't exist (for a pull request: "<target> isn't on the remote.").
- For Merge, a target checked out in The Office's own clone of the Project with nothing uncommitted is taken: Publish detaches that clone itself ([5.5](../5.5-git-and-isolation.md#a-publish-a-branch-tasks-target-branch)).
- For Merge, a target checked out anywhere else is refused, naming where and what to do:
  - The Office's clone with uncommitted changes: "<target> is checked out in <Project>'s own checkout (<folder>), which has changes nobody committed: a merge into it would change files under that checkout. Commit or discard them there, then try again.";
  - the user's own checkout: "<target> is checked out in <Project>'s own checkout (<folder>), which is outside The Office's folders: a merge into it would change files under that checkout. Check out another branch there, then try again.";
  - a Task's worktree: "<target> is checked out in a Task's worktree (<folder>): a merge into it would change files under that checkout. Once that Task is Done or Dropped, try again.";
  - any other worktree: "<target> is checked out in <folder>: a merge into it would change files under that checkout. Check out another branch there, then try again."
- A Project with no Pipeline for publishing a branch that can be followed, or no `test` command while Tests is ticked, shows the reason beside Stages to run and disables the button.
- The Project's Task limit never refuses: the Task queues.

## Pressing it

- **Publish a branch** makes the Task and starts it at once ([2.1.3](../2.1.3-tasks.md#publish-a-branch-tasks)), then closes the window.
- Done: the toast "Publishing <source> into <target>.", with a link to the Task; a queued one says "Queued, place <n>: <reasons>." and a made one that didn't start "The Task was made but didn't start: <reasons>. It stays Ready."
- A refusal shows as the alert "The branch wasn't published" with the reasons, the window staying open with the choices as they were.
- The Task shows on the board and its page follows the Stages ([task-page.md](task-page.md)); its pull request shows in Work › Pull requests once opened.
- The result of a conflict shows on the Task: "Conflict with <target> in 3 files: …" ([2.3.4](../2.3.4-publish.md#publishs-results)).

## States

- Loading the branches known here: a skeleton in the pickers. The fetch of the remote never holds them up.
- A branch list that can't be read: the alert "The branches can't be read" with the service's words and **Retry**.
- A fetch that failed shows a warning that some branches may be missing, as the Branch picker does.
- Narrow window: the fields stack and the Stages' checkboxes wrap.

## Domain facts

- [Tasks › Publish a branch Tasks](../2.1.3-tasks.md#publish-a-branch-tasks).
- [Publish › A Publish a branch Task's Publish](../2.3.4-publish.md#a-publish-a-branch-tasks-publish).
- [Git and isolation › A Publish a branch Task's source branch](../5.5-git-and-isolation.md#a-publish-a-branch-tasks-source-branch).
