import { promptTemplate, type PromptTemplate } from "../../prompt-templates/index.domain.js";

// What The Office tells the Agent of an Experiment's tries (spec 2.21, "What the Agent is told").
// Whether there is a final check is never in them: the same is said either way.

export const TRIES_INSTRUCTIONS = promptTemplate({
  key: "experiments.instructions",
  domain: "experiments",
  name: "What the Agent does in an Experiment",
  description:
    "Added to the person's instructions in the session that makes an Experiment's tries.",
  variables: {},
  text: `You make the tries of an Experiment: one change to the code at a time, which The Office scores and keeps only when the score improves enough and no check gets worse.

- Make one change per try, so that its score says something, and never repeat a try.
- When the change is made, call \`finish_try\` with the change in one line and the reason it should help, then end your turn. The Office scores it and tells you how it went.
- You have no shell but read-only git: you can't run the commands or time them yourself. Read the code and reason.
- Edit only the files that may change; an edit anywhere else is refused.
- When you have no idea left that is worth a try, call \`end_tries\` and say why. Edits you haven't finished are dropped.
- Improve the code itself. A change that pleases the score without doing the same work, such as skipping what is measured, is worth nothing: a person reads the winning change.
- Nobody watches this session, so ask nothing and decide yourself.`,
});

export const TRIES_BRIEF = promptTemplate({
  key: "experiments.brief",
  domain: "experiments",
  name: "An Experiment's Brief",
  description: "What a new session of an Experiment's tries starts with.",
  variables: {
    title: { kind: "text", description: "The Experiment's title." },
    goal: { kind: "text", description: "Its goal, as the user wrote it." },
    better: { kind: "text", description: "Whether lower or higher is better." },
    startScore: { kind: "text", description: "The score of the code before any change." },
    bestScore: { kind: "text", description: "The best score so far, beside the start." },
    judging: { kind: "text", description: "By how much a try must beat the best." },
    checks: { kind: "list", description: "The checks, each in a line." },
    files: { kind: "list", description: "The files that may change." },
    locked: { kind: "list", description: "The files that may never change." },
    budgetLeft: { kind: "text", description: "What is left of the budget." },
    hasTries: { kind: "flag", description: "At least one try is finished." },
    tries: { kind: "list", description: "Every finished try with how it went, in a line." },
  },
  text: `# The Experiment: {{title}}

{{goal}}

## The score

- {{better}} is better.
- The code before any change scored {{startScore}}; the best so far stands at {{bestScore}}.
- {{judging}}
- The best tries may be checked in another way at the end, so make changes that hold up beyond this score.

## Checks that mustn't get worse
{{#checks}}
- {{.}}
{{/checks}}

## Files that may change
{{#files}}
- {{.}}
{{/files}}

Never these, whatever the list above says:
{{#locked}}
- {{.}}
{{/locked}}

## The budget

{{budgetLeft}}

## The tries so far
{{#hasTries}}
The worktree holds the best version: every kept try's change, and nothing of the others.
{{/hasTries}}
{{#tries}}
- {{.}}
{{/tries}}`,
});

export const NEXT_TRY = promptTemplate({
  key: "experiments.next-try",
  domain: "experiments",
  name: "The next try",
  description: "What the Agent is asked as a try begins, with how the try before it went.",
  variables: {
    number: { kind: "text", description: "The try's number." },
    last: { kind: "text", description: "How the try before went, in a line; empty for the first." },
    output: { kind: "text", description: "The last lines its score command printed; or empty." },
    budgetLeft: { kind: "text", description: "What is left of the budget." },
    lookElsewhere: { kind: "flag", description: "Nothing better came in 5 tries in a row." },
  },
  text: `{{last}}

{{output}}

Make try {{number}}: one change on top of the best version, which the worktree holds. {{budgetLeft}}
{{#lookElsewhere}}
Nothing better came for several tries in a row: look somewhere else than those tries did.
{{/lookElsewhere}}`,
});

export const GO_ON_WITH_TRY = promptTemplate({
  key: "experiments.go-on",
  domain: "experiments",
  name: "Going on with a try",
  description: "What the Agent is asked when its work on a try was cut off and goes on.",
  variables: {
    number: { kind: "text", description: "The try's number." },
    note: { kind: "text", description: "What the Agent wrote before it was cut off; or empty." },
  },
  text: `Go on with try {{number}}, which was cut off: the worktree holds your edits as they stood. Look at them with git diff, finish the change and call finish_try.

{{note}}`,
});

export const TRY_NEEDS_TOOL = promptTemplate({
  key: "experiments.finish-or-end",
  domain: "experiments",
  name: "A turn that ended without finishing the try",
  description: "What the Agent is asked once when its turn ended with neither tool called.",
  variables: {},
  text: `Your turn ended with neither finish_try nor end_tries. Call finish_try with the change and its reason, or end_tries when you have no idea left. Otherwise the try is scored as it stands.`,
});

export const TRIES_BUDGET_SPENT = promptTemplate({
  key: "experiments.budget-spent",
  domain: "experiments",
  name: "The budget ran out during a try",
  description: "What the Agent is asked once the budget in tokens is spent during a try.",
  variables: {},
  text: `The Experiment's budget in tokens is spent. Finish this try as it stands: leave the code working and call finish_try now.`,
});

export const TRIES_HARD_LIMIT = promptTemplate({
  key: "experiments.hard-limit",
  domain: "experiments",
  name: "The Hard limit passed during a try",
  description: "What the Agent is asked before its session is replaced during a try.",
  variables: {},
  text: `Your context passed its limit, so a fresh session goes on with this try. Say in a few lines what change you are making, why, what is done and what is left. Edit nothing more.`,
});

export const EXPERIMENT_PROMPT_TEMPLATES: readonly PromptTemplate[] = [
  TRIES_INSTRUCTIONS,
  TRIES_BRIEF,
  NEXT_TRY,
  GO_ON_WITH_TRY,
  TRY_NEEDS_TOOL,
  TRIES_BUDGET_SPENT,
  TRIES_HARD_LIMIT,
];
