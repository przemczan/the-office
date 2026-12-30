/** A user's question in the sample chat and the answer shown for it. */
export interface SampleAnswer {
  readonly asked: string;
  readonly answer: string;
}

/**
 * Real answers, as the models wrote them: recorded on 2026-12-30 with the Copilot CLI and kept in
 * tools/openui-proof/src/samples/copilot-cli.auto.own.json. Their Tasks and numbers are made up
 * (tools/openui-proof/src/questions.ts).
 */
export const RECORDED_ANSWERS: readonly SampleAnswer[] = [
  {
    asked: "How did this week's Tasks go?",
    answer: [
      "This week improved across throughput and review quality.",
      "",
      "```drawn",
      '{"part":"stat-cards","cards":[{"label":"Tasks done","value":"20","note":"↑ 5 from last week"},{"label":"Sent back","value":"4","note":"↓ 3 from last week"},{"label":"Median Ready-to-Done","value":"5.2h","note":"1.6h faster"}]}',
      "```",
      "",
      "```drawn",
      '{"part":"chart","kind":"bar","title":"Tasks completed by day","labels":["Mon","Tue","Wed","Thu","Fri"],"series":[{"name":"Done","values":[3,5,2,6,4]},{"name":"Sent back","values":[1,0,2,1,0]}]}',
      "```",
    ].join("\n"),
  },
  {
    asked: "Which Projects used the most tokens this month?",
    answer: [
      "**Harbour** used the most tokens this month, at **41.2 million**.",
      "",
      "```drawn",
      '{"part":"chart","kind":"bar","title":"December token usage (millions)","labels":["Harbour","Lantern","Orchard","Pebble","Quill"],"series":[{"name":"Tokens","values":[41.2,28.7,12.4,6.1,1.9]}]}',
      "```",
    ].join("\n"),
  },
  {
    asked: "How do our two engines compare on Tasks?",
    answer: [
      "Claude Code completed more Tasks and passed Review more reliably, while Codex was faster and used fewer tokens per Task.",
      "",
      "```drawn",
      '{"part":"comparison","title":"Claude Code vs Codex","sides":["Claude Code","Codex"],"rows":[{"label":"Tasks done","values":["48","22"]},{"label":"Review first time","values":["81%","68%"]},{"label":"Median time","values":["4.9 hours","3.7 hours"]},{"label":"Tokens per Task","values":["2.1M","1.6M"]}]}',
      "```",
    ].join("\n"),
  },
  {
    asked: "What is waiting on me?",
    answer: [
      "Three items are waiting on you:",
      "",
      "```drawn",
      '{"part":"task-list","title":"Waiting on you","tasks":[{"id":"3f0c9a52-6d1e-4b7a-9c35-1e8f2a4b6c01","title":"Export a report as PDF","state":"Needs you","note":"Choose the page size; decision open for 2 hours."},{"id":"7a1d4e83-2b5f-4c96-8e07-5d3b9f1a2c02","title":"Sign in with a passkey","state":"Ready to publish","note":"Waiting since this morning."},{"id":"b85e2f17-9c4a-4d38-a1f6-0c7e6d5b4a03","title":"Colours for the week view","state":"Needs you","note":"Approve the design; waiting since yesterday."}]}',
      "```",
    ].join("\n"),
  },
  {
    asked: "How has our 7-day usage window filled up?",
    answer: [
      "Usage climbed steadily to **72%**, after 64 points of growth over the week.",
      "",
      "```drawn",
      '{"part":"chart","kind":"line","title":"7-day usage window","labels":["Thu","Fri","Sat","Sun","Mon","Tue","Wed"],"series":[{"name":"Used","values":[8,19,23,25,41,58,72]}]}',
      "```",
    ].join("\n"),
  },
  {
    asked: "Where did the time go in the backups Task?",
    answer: [
      "Of the 240 minutes, **Implement** took the most time (96 minutes), followed by **waiting on you** (64 minutes) and **Review & fix** (38 minutes).",
      "",
      "```drawn",
      '{"part":"chart","kind":"bar","title":"Backups task time (minutes)","labels":["Plan","Implement","Lint","Review & fix","Tests","Waiting on you"],"series":[{"name":"Minutes","values":[14,96,6,38,22,64]}]}',
      "```",
    ].join("\n"),
  },
  {
    asked: "Compare this month with last month.",
    answer: [
      "December was more productive, with faster and more decisive execution despite slightly higher token usage.",
      "",
      "```drawn",
      '{"part":"comparison","title":"December vs November","sides":["December","November"],"rows":[{"label":"Tasks done","values":["70","+12"]},{"label":"Dropped","values":["9","−3"]},{"label":"Tokens","values":["90.3M","+6.3M"]},{"label":"Decisions asked","values":["31","−13"]},{"label":"Median time","values":["4.6 hours","−1.5 hours"]}]}',
      "```",
    ].join("\n"),
  },
  {
    asked: "Which Stage fails most often?",
    answer: [
      "Tests fails most often, with 26 failures.",
      "",
      "```drawn",
      '{"part":"chart","kind":"bar","title":"Failures by stage (last 30 days)","labels":["Lint","Tests","Review & fix","Publish"],"series":[{"name":"Failed runs","values":[9,26,3,2]}]}',
      "```",
    ].join("\n"),
  },
  {
    asked: "What is in progress right now, and how far is it?",
    answer: [
      "```drawn",
      '{"part":"task-list","title":"Work in progress","tasks":[{"id":"e6d7f8a9-1b2c-4d3e-8f40-2a6b8c0d1e05","title":"Search in the log","state":"50% complete","note":"Stage 3 of 6: Review & fix; started 2 hours ago"},{"id":"3f0c9a52-6d1e-4b7a-9c35-1e8f2a4b6c01","title":"Export a report as PDF","state":"33% complete","note":"Stage 2 of 6: Implement; waiting on a decision"},{"id":"b85e2f17-9c4a-4d38-a1f6-0c7e6d5b4a03","title":"Colours for the week view","state":"20% complete","note":"Stage 1 of 5: Design; waiting on approval"}]}',
      "```",
    ].join("\n"),
  },
  {
    asked: "What does parking a Task do?",
    answer: [
      "Parking a started Task pauses it and frees its slot under the Project limit. Its Agent stops, while the worktree and branch remain intact; unparking restores it to its prior place.",
    ].join("\n"),
  },
];

/**
 * Written by hand, for what no recorded answer shows: the other kinds of chart, values that are hard
 * to fit, and the two faults, a block that stops half way and one in the wrong shape.
 */
export const MADE_UP_ANSWERS: readonly SampleAnswer[] = [
  {
    asked: "Show a stacked bar chart.",
    answer: [
      "Each day's Tasks, passed and sent back in one bar.",
      "",
      "```drawn",
      '{"part":"chart","kind":"stacked-bar","title":"Tasks through Review by day","labels":["Mon","Tue","Wed","Thu","Fri"],"series":[{"name":"Passed","values":[3,5,2,6,4]},{"name":"Sent back","values":[1,0,2,1,0]}]}',
      "```",
    ].join("\n"),
  },
  {
    asked: "Show a donut.",
    answer: [
      "Implement took the largest share.",
      "",
      "```drawn",
      '{"part":"chart","kind":"donut","title":"Minutes by Stage","labels":["Plan","Implement","Review & fix","Tests"],"series":[{"name":"Minutes","values":[14,96,38,22]}]}',
      "```",
    ].join("\n"),
  },
  {
    asked: "Show a chart with values below zero.",
    answer: [
      "Three Projects used fewer tokens than last month.",
      "",
      "```drawn",
      '{"part":"chart","kind":"bar","title":"Tokens against last month (millions)","labels":["Harbour","Lantern","Orchard","Pebble","Quill"],"series":[{"name":"Change","values":[6.3,-4.8,2.1,-0.7,-1.2]}]}',
      "```",
    ].join("\n"),
  },
  {
    asked: "Show an answer that stops half way.",
    answer: [
      "The answer was cut off inside its chart.",
      "",
      "```drawn",
      '{"part":"chart","kind":"bar","title":"Tasks done by day","labels":["Mon","Tue","Wed"],"series":[{"name":"Done","val',
    ].join("\n"),
  },
  {
    asked: "Show a part in the wrong shape.",
    answer: [
      "The chart below has five labels and three values, so it can't be drawn.",
      "",
      "```drawn",
      '{"part":"chart","kind":"bar","title":"Tasks done by day","labels":["Mon","Tue","Wed","Thu","Fri"],"series":[{"name":"Done","values":[3,5,2]}]}',
      "```",
    ].join("\n"),
  },
  {
    asked: "Show a stat card with a very long value.",
    answer: [
      "The first card's value is far longer than a number.",
      "",
      "```drawn",
      '{"part":"stat-cards","cards":[{"label":"Longest Task","value":"Nightly backups to the NAS, with a check that last night\'s copy opens and a Notification when it doesn\'t, for every Project with a Files space of its own","note":"240 minutes"},{"label":"Tasks done","value":"20"},{"label":"Sent back","value":"4"}]}',
      "```",
    ].join("\n"),
  },
];
