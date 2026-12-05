// The week behind the sample office: Tasks in their states, the Stage runs with their Handover
// notes, commands and tokens, Initiatives, Ideas, pull requests, CI runs and the Days' tokens.
// The API stamps "now" on what it makes and can't make a Task done, so this writes the rows, with
// every time relative to the seeded day (`SEEDED_NOW`).
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, type APIRequestContext } from "@playwright/test";
import { pipelineListSchema, type Stage } from "@the-office/contracts";
import { addRun, FAKE_GITHUB_URL } from "../fake-github.ts";
import { queryOfficeDatabase } from "../office-database.ts";
import { SEEDED_NOW } from "./capture.ts";
import { GITHUB_ACCOUNT, PEOPLE, USER, type SampleOffice } from "./seed.ts";
import { PROJECTS, TASKS, type ProjectKey, type TaskSpec } from "./sample-office.ts";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** `time` ("HH:MM", UTC) on the day `daysAgo` days before the seeded one. */
function dayAt(daysAgo: number, time: string): Date {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  const day = new Date(SEEDED_NOW.getTime() - daysAgo * DAY);
  day.setUTCHours(hours, minutes, 0, 0);
  return day;
}

const iso = (date: Date): string => date.toISOString();
const json = (value: unknown): string => JSON.stringify(value);

/** What the live sessions wrote is moved back so it reads "a few minutes ago" at 14:30. */
const LIVE_SINCE_MINUTES = 25;

/** Tables whose times are the sign-in's, which a shift would end or keep from starting. */
const NOT_SHIFTED = /user|sign|session|passkey|authent|setup|github|device|identity|credential/;

export async function writeHistory(
  request: APIRequestContext,
  office: SampleOffice,
): Promise<void> {
  await shiftLiveRecords();
  const library = await libraryStages(request, office.pipelineId);
  const engine = await claudeEngine(request);
  const author = { kind: "user", user: { userId: office.userId, name: USER.name } };
  const initiatives = await addedInitiatives(author);
  await updatedTasks(office, library, initiatives, author);
  await capturedIdeas(request, office, initiatives, author);
  await pullRequestsAndCi(office);
  for (const spec of TASKS) await writtenRuns(office, spec, library, engine);
  await stateChanges(office, author);
  await dayTokens();
  await raisedGate(office);
  await queryOfficeDatabase(`update work_settings set office_wide_limit = 6`, []);
  await queryOfficeDatabase(
    `insert into user_activity (user_id, last_active_at, left_at) values ($1, $2, $3)
     on conflict (user_id) do update set last_active_at = excluded.last_active_at, left_at = excluded.left_at`,
    [office.userId, iso(dayAt(0, "14:28")), iso(new Date(SEEDED_NOW.getTime() - 3 * 60 * MINUTE))],
  );
  // The sign-in's tables keep the run's own times (`NOT_SHIFTED`); the users were added long before.
  await queryOfficeDatabase(`update users set created_at = $1`, [iso(dayAt(41, "09:12"))]);
  // The people were hired long before, so the Live view shows none of them as New.
  await queryOfficeDatabase(`update roles set hired_at = $1`, [iso(dayAt(40, "10:00"))]);
}

/** The Gate of "Delivery photos on an order" waits for the user, as the walk raises it. */
async function raisedGate(office: SampleOffice): Promise<void> {
  const taskId = office.taskIds["delivery-photos"] ?? "";
  const [row] = await queryOfficeDatabase(
    `insert into notifications (id, kind, role_key, line, points_to, raised_at, gathers, for_user, channels, held)
     select $1, 'needs-you.gate', null, 'Review the design waits for your look.',
       $2::jsonb, raised_at, gathers, for_user, channels, held
     from notifications where kind = 'needs-you.decision' limit 1 returning id`,
    [randomUUID(), json({ kind: "gate", taskId, stageKey: "review-the-design" })],
  );
  await queryOfficeDatabase(
    `insert into notification_deliveries (notification_id, user_id, channels, held)
     select $1, user_id, channels, held from notification_deliveries
     where notification_id = (select id from notifications where kind = 'needs-you.decision' limit 1)`,
    [row?.["id"]],
  );
}

/** Moves every record the run made so far to end `LIVE_SINCE_MINUTES` before the seeded time. */
async function shiftLiveRecords(): Promise<void> {
  const shiftSeconds = Math.round(
    (SEEDED_NOW.getTime() - Date.now()) / 1000 - LIVE_SINCE_MINUTES * 60,
  );
  await queryOfficeDatabase(
    `do $$
     declare shifted record;
     begin
       for shifted in
         select c.table_name, c.column_name from information_schema.columns c
         join information_schema.tables t using (table_schema, table_name)
         where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
           and c.data_type = 'timestamp with time zone'
           and c.table_name !~ '${NOT_SHIFTED.source}'
       loop
         execute format('update %I set %I = %I + make_interval(secs => ${shiftSeconds}) where %I is not null',
           shifted.table_name, shifted.column_name, shifted.column_name, shifted.column_name);
       end loop;
     end $$`,
    [],
  );
}

async function libraryStages(request: APIRequestContext, pipelineId: string): Promise<Stage[]> {
  const library = pipelineListSchema.parse(await (await request.get("/api/pipelines")).json());
  return library.find(({ id }) => id === pipelineId)?.stages ?? [];
}

interface ClaudeEngine {
  readonly id: string;
  readonly name: string;
}

async function claudeEngine(request: APIRequestContext): Promise<ClaudeEngine> {
  const saved = (await (await request.get("/api/settings/engines")).json()) as {
    engines: { id: string; name: string; kind: string }[];
  };
  const engine = saved.engines.find(({ kind }) => kind === "claude-code");
  expect(engine, "a Claude Code engine").toBeDefined();
  return { id: engine?.id ?? "", name: engine?.name ?? "" };
}

type Author = Record<string, unknown>;

/** The two Initiatives, by their key in `TASKS`. */
async function addedInitiatives(author: Author): Promise<Record<"wuphf" | "release", string>> {
  const ids = { wuphf: randomUUID(), release: randomUUID() };
  const rows = [
    {
      id: ids.wuphf,
      name: "WUPHF.com",
      shortName: "wuphf",
      outcome:
        "Clients sign in once, reps keep their orders on every phone, and the accounting API stays fast for everyone, as Ryan promised.",
      state: "active",
      createdAt: dayAt(5, "09:00"),
      endedAt: null,
    },
    {
      id: ids.release,
      name: "Infinity 1.4 release",
      shortName: "infinity-1-4",
      outcome:
        "Version 1.4 is in the Play Store with the dark order screen and nightly backups behind it.",
      state: "done",
      createdAt: dayAt(5, "09:30"),
      endedAt: dayAt(1, "17:10"),
    },
  ];
  for (const row of rows) {
    await queryOfficeDatabase(
      `insert into initiatives (id, name, short_name, outcome, state, created_by, created_at, ended_at)
       values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)`,
      [
        row.id,
        row.name,
        row.shortName,
        row.outcome,
        row.state,
        json(author),
        iso(row.createdAt),
        row.endedAt ? iso(row.endedAt) : null,
      ],
    );
  }
  return ids;
}

/** Every Task's record as the week left it: state, text, Initiative, times and Stages. */
async function updatedTasks(
  office: SampleOffice,
  library: Stage[],
  initiatives: Record<"wuphf" | "release", string>,
  author: Author,
): Promise<void> {
  let place = 0;
  for (const spec of TASKS) {
    const id = office.taskIds[spec.key] ?? "";
    const live = LIVE_TASKS.has(spec.key);
    const made = dayAt(spec.madeDaysAgo, "09:05");
    await queryOfficeDatabase(
      `update tasks set description = $2, created_at = $3, initiative_id = $4, created_by = $5::jsonb where id = $1`,
      [
        id,
        spec.description,
        iso(made),
        spec.initiative ? initiatives[spec.initiative] : null,
        json(author),
      ],
    );
    if (!live) {
      await queryOfficeDatabase(
        `update tasks set state = $2, plan = $3, plan_confirmed = $4, definition_of_done = $5,
           definition_of_done_confirmed = $4, ended_at = $6, drop_reason = $7 where id = $1`,
        [
          id,
          stateOf(spec),
          spec.plan,
          spec.plan !== "",
          spec.definitionOfDone,
          spec.endedAt ? iso(dayAt(spec.endedAt.daysAgo, spec.endedAt.time)) : null,
          spec.standing === "dropped" ? "wont-fix" : null,
        ],
      );
      if (spec.archived && spec.endedAt) {
        await queryOfficeDatabase(
          `update tasks set archived_at = $2, archived_by = $3::jsonb where id = $1`,
          [id, iso(dayAt(spec.endedAt.daysAgo, "18:30")), json(author)],
        );
      }
    } else if (spec.plan !== "") {
      await queryOfficeDatabase(
        `update tasks set plan = $2, plan_confirmed = true, definition_of_done = $3,
           definition_of_done_confirmed = true where id = $1`,
        [id, spec.plan, spec.definitionOfDone],
      );
    }
    await queryOfficeDatabase(
      `insert into task_stages (task_id, pipeline_id, stages, made_at, edited_for_task)
       values ($1, $2, $3::jsonb, $4, false)
       on conflict (task_id) do update set stages = excluded.stages, made_at = excluded.made_at`,
      [id, office.pipelineId, json(library), iso(made)],
    );
    if (spec.standing === "queued") {
      place += 1;
      await queryOfficeDatabase(
        `insert into queue (task_id, place, queued_at, queued_by, reasons, short_reasons, behind)
         values ($1, $2, $3, $4::jsonb, $5, $6, '{}')`,
        [
          id,
          place,
          iso(dayAt(0, `13:${10 + place * 7}`)),
          json(author),
          [QUEUE_REASONS[spec.project]],
          ["Project limit"],
        ],
      );
    }
  }
}

/** The Tasks the live sessions work or wait on, whose state the service keeps. */
const LIVE_TASKS: ReadonlySet<string> = new Set([
  "offline-orders",
  "address-crash",
  "postgres-17",
  "export-csv",
  "rate-limit",
]);

const QUEUE_REASONS: Record<ProjectKey, string> = {
  infinity: "Dunder Mifflin Infinity is at its Project limit (2 Tasks)",
  site: "Jim is at the Task limit (3 Tasks)",
  accounting: "Accounting API is at its Project limit (1 Task)",
};

function stateOf(spec: TaskSpec): string {
  switch (spec.standing) {
    case "queued":
    case "ready":
      return "ready";
    case "at-the-gate":
      return "waiting-on-you";
    case "paused":
      return "paused";
    case "done":
      return "done";
    case "dropped":
      return "dropped";
    case "backlog":
      return "backlog";
    default:
      return "in-progress";
  }
}

// --- Stage runs --------------------------------------------------------------------------------

interface RunPlan {
  readonly stageKey: string;
  readonly minutes: number;
  /** Definition of Done statements met by the run, 1-based. */
  readonly met?: readonly number[];
  /** The Gate's run, ended done with no Gate action yet: the Task waits there for the user. */
  readonly open?: true;
}

/** The Stage runs a Task has behind it, in order, before its live one. */
function runPlansOf(spec: TaskSpec): RunPlan[] {
  const all = spec.definitionOfDone.map((_, index) => index + 1);
  const design = [
    { stageKey: "plan", minutes: 6 },
    { stageKey: "create-a-design", minutes: 14 },
    { stageKey: "review-the-design", minutes: 3 },
  ];
  switch (spec.key) {
    case "offline-orders":
      return [...design, { stageKey: "implement", minutes: 48, met: [1, 2, 3] }];
    case "address-crash":
      return [...design, { stageKey: "implement", minutes: 31, met: [1, 2] }];
    case "postgres-17":
      return design;
    case "delivery-photos":
      return [design[0]!, design[1]!, { stageKey: "review-the-design", minutes: 0, open: true }];
    case "kotlin-2-2":
      return [design[0]!];
  }
  if (spec.standing !== "done") return [];
  return [
    ...design,
    { stageKey: "implement", minutes: 52, met: all.slice(0, Math.max(1, all.length - 1)) },
    { stageKey: "review-and-fix", minutes: 24, met: all },
    { stageKey: "tests", minutes: 4 },
    { stageKey: "publish", minutes: 1 },
  ];
}

const ROLE_OF_STAGE: Record<string, keyof typeof PEOPLE | undefined> = {
  plan: "planner",
  "create-a-design": "developer",
  implement: "developer",
  "review-and-fix": "reviewer",
};

const TEST_COMMANDS: Record<ProjectKey, string> = {
  infinity: "./gradlew testDebugUnitTest",
  site: "npm test",
  accounting: "npm test",
};

async function writtenRuns(
  office: SampleOffice,
  spec: TaskSpec,
  library: Stage[],
  engine: ClaudeEngine,
): Promise<void> {
  const plans = runPlansOf(spec);
  if (plans.length === 0) return;
  const taskId = office.taskIds[spec.key] ?? "";
  // A live run keeps its place after the history, so its number moves up first.
  await queryOfficeDatabase(`update stage_runs set number = number + $2 where task_id = $1`, [
    taskId,
    plans.length,
  ]);
  const total = plans.reduce((sum, { minutes }) => sum + minutes, 0);
  let at = spec.endedAt
    ? new Date(dayAt(spec.endedAt.daysAgo, spec.endedAt.time).getTime() - total * MINUTE)
    : plans.at(-1)?.open
      ? new Date(dayAt(0, GATE_REACHED_AT).getTime() - total * MINUTE)
      : dayAt(Math.max(spec.madeDaysAgo - 1, 1), "10:00");
  const prNumber = pullRequestNumbers.get(spec.key);
  for (const [index, run] of plans.entries()) {
    const started = at;
    const ended = new Date(started.getTime() + run.minutes * MINUTE);
    at = ended;
    const stage = library.find(({ key }) => key === run.stageKey);
    const role = ROLE_OF_STAGE[run.stageKey];
    const note = spec.notes?.[run.stageKey] ?? defaultNote(spec, run.stageKey);
    const gate = stage?.kind === "gate";
    const script = stage?.kind === "script";
    const outcome = {
      status: "done",
      summary: summaryOf(spec, run.stageKey),
      handoverNote: gate || script ? undefined : note,
      ...(run.met ? { definitionOfDoneMet: run.met } : {}),
      ...(run.stageKey === "publish"
        ? {
            publishResult: "published",
            pullRequestUrl: pullRequestUrl(spec, prNumber ?? 1),
          }
        : {}),
    };
    const commands = commandsOf(spec, run.stageKey);
    await queryOfficeDatabase(
      `insert into stage_runs (id, task_id, stage_key, number, role_key, session, engine_id, engine_name, model,
         command_runs, command_outputs, tokens, outcome, gate_action, published, started_at, ended_at, changed_files)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12::jsonb, $13::jsonb, $14::jsonb,
         $15::jsonb, $16, $17, $18::jsonb)`,
      [
        randomUUID(),
        taskId,
        run.stageKey,
        index + 1,
        role && !gate && !script ? role : null,
        role ? "fresh" : null,
        role ? engine.id : null,
        role ? engine.name : null,
        role ? "claude-sonnet-5-5" : null,
        json(commands.map(({ wholeOutput: _output, ...kept }) => kept)),
        json(commands.map(({ wholeOutput }) => wholeOutput)),
        json(tokensOf(spec.key, index, role !== undefined)),
        json(outcome),
        gate && !run.open
          ? json({ kind: "continue", byUser: { userId: office.userId, name: USER.name } })
          : null,
        run.stageKey === "publish"
          ? json({
              kind: "pull-request-opened",
              branch: `office/${taskId}`,
              commit: commitOf(spec.key),
              pullRequestUrl: pullRequestUrl(spec, prNumber ?? 1),
            })
          : null,
        iso(started),
        iso(ended),
        json(role === "developer" ? FILES[spec.project] : []),
      ],
    );
  }
}

/** When a Task waiting at its Gate reached it, on the seeded day. */
const GATE_REACHED_AT = "13:52";

/** Filled in by `pullRequestsAndCi` before the runs are written. */
const pullRequestNumbers = new Map<string, number>();

const FILES: Record<ProjectKey, readonly string[]> = {
  infinity: [
    "app/src/main/kotlin/com/dundermifflin/infinity/Orders.kt",
    "app/src/test/kotlin/com/dundermifflin/infinity/OrdersTest.kt",
  ],
  site: ["src/pages/index.astro", "src/components/Header.astro"],
  accounting: ["src/routes/accounts.ts", "src/routes/accounts.test.ts"],
};

function pullRequestUrl(spec: TaskSpec, number: number): string {
  return `https://github.example/${GITHUB_ACCOUNT}/${PROJECTS[spec.project].folder}/pull/${number}`;
}

function commitOf(key: string): string {
  return Buffer.from(`dunder-mifflin-${key}`).toString("hex").padEnd(40, "0").slice(0, 40);
}

function summaryOf(spec: TaskSpec, stageKey: string): string {
  const summaries: Record<string, string> = {
    plan: `Wrote the Plan and the Definition of Done for “${spec.title}”.`,
    "create-a-design": "Drew the design: the parts it touches, the interfaces and the risks.",
    "review-the-design": "The design was approved at the Gate.",
    implement: `Implemented the Plan: ${spec.definitionOfDone.length} statements to meet.`,
    "review-and-fix": "Reviewed the diff against the Plan and fixed what it found.",
    tests: "The project's tests passed.",
    publish: "Published: the pull request was opened.",
  };
  return summaries[stageKey] ?? "Done.";
}

function defaultNote(spec: TaskSpec, stageKey: string): string {
  const notes: Record<string, string> = {
    plan: `Scoped “${spec.title}” to one change with a test for each statement.`,
    "create-a-design": "The design keeps to the existing layers; no new dependency.",
    implement: "Implemented the Plan and its tests; the unit tests pass locally.",
    "review-and-fix": "No blocking findings; two naming nits fixed.",
  };
  return notes[stageKey] ?? "Done.";
}

interface RecordedCommand {
  readonly purpose: "install" | "command";
  readonly commandLine: string;
  readonly outcome: "passed";
  readonly exitCode: 0;
  readonly durationMs: number;
  readonly output: string;
  readonly wholeOutput: string;
}

const INSTALL_COMMANDS: Record<ProjectKey, string> = {
  infinity: "./gradlew --quiet dependencies",
  site: "npm ci",
  accounting: "npm ci",
};

function commandsOf(spec: TaskSpec, stageKey: string): RecordedCommand[] {
  if (stageKey === "implement" || stageKey === "review-and-fix") {
    const output = "Dependencies are up to date.\n";
    return [
      {
        purpose: "install",
        commandLine: INSTALL_COMMANDS[spec.project],
        outcome: "passed",
        exitCode: 0,
        durationMs: 9_400,
        output,
        wholeOutput: output,
      },
    ];
  }
  if (stageKey !== "tests") return [];
  const output = [
    `> ${TEST_COMMANDS[spec.project]}`,
    "",
    ...spec.definitionOfDone.map((statement) => ` ✓ ${statement}`),
    "",
    `Tests  ${spec.definitionOfDone.length + 14} passed (${spec.definitionOfDone.length + 14})`,
    "Duration  18.2s",
    "",
  ].join("\n");
  return [
    {
      purpose: "command",
      commandLine: TEST_COMMANDS[spec.project],
      outcome: "passed",
      exitCode: 0,
      durationMs: 18_200,
      output,
      wholeOutput: output,
    },
  ];
}

/** Deterministic, plausible token counts for a run. */
function tokensOf(key: string, index: number, agent: boolean): Record<string, number> {
  if (!agent) return { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 };
  const seed = [...key].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) + index * 37;
  const between = (low: number, high: number, salt: number): number =>
    low + ((seed * (salt + 7919)) % (high - low));
  return {
    input: between(9_000, 41_000, 1),
    output: between(4_000, 22_000, 2),
    cacheRead: between(120_000, 640_000, 3),
    cacheCreation: between(20_000, 84_000, 4),
  };
}

// --- State changes, Ideas, pull requests and Days -----------------------------------------------

async function stateChanges(office: SampleOffice, author: Author): Promise<void> {
  await queryOfficeDatabase(`delete from task_state_changes`, []);
  for (const spec of TASKS) {
    const id = office.taskIds[spec.key] ?? "";
    const [row] = await queryOfficeDatabase(`select state from tasks where id = $1`, [id]);
    const current = String(row?.["state"]);
    const made = dayAt(spec.madeDaysAgo, "09:05");
    const started = new Date(made.getTime() + DAY / 3);
    const steps: [string | null, string, Date, unknown][] = [[null, "backlog", made, author]];
    if (current !== "backlog")
      steps.push(["backlog", "ready", new Date(made.getTime() + 20 * MINUTE), author]);
    if (!["backlog", "ready", "dropped"].includes(current) || spec.standing === "queued") {
      if (current !== "ready") steps.push(["ready", "in-progress", started, author]);
    }
    if (["done", "dropped", "paused", "waiting-on-you"].includes(current)) {
      const end = spec.endedAt ? dayAt(spec.endedAt.daysAgo, spec.endedAt.time) : dayAt(1, "12:00");
      steps.push(["in-progress", current, end, { kind: "pipeline" }]);
    }
    for (const [from, to, changedAt, by] of steps) {
      await queryOfficeDatabase(
        `insert into task_state_changes (task_id, from_state, to_state, changed_at, changed_by)
         values ($1, $2, $3, $4, $5::jsonb)`,
        [id, from, to, iso(changedAt), json(by)],
      );
    }
    if (spec.standing === "done" && spec.endedAt) {
      await queryOfficeDatabase(
        `insert into task_outcomes (task_id, outcome, occurred_at, stage_name) values ($1, 'done', $2, 'Publish')`,
        [id, iso(dayAt(spec.endedAt.daysAgo, spec.endedAt.time))],
      );
    }
  }
}

const IDEAS = [
  {
    title: "Dundie Awards leaderboard",
    notes:
      "A page anyone at the branch can open without the app, to show who sold the most this year.",
    project: "infinity",
  },
  {
    title: "WUPHF.com",
    notes: "Ryan's idea: sign-in, orders on every phone and a public API that keeps up.",
    project: null,
  },
  {
    title: "Client search by first letters",
    notes: "Typing the first letters should narrow the list at once.",
    project: "infinity",
  },
  {
    title: "Widget for the home screen",
    notes: "Today's order count on the home screen.",
    project: "infinity",
  },
  {
    title: "Sales call recordings",
    notes:
      "Record a call next to an order and match it later. Toby wants to know who would hear them.",
    project: "infinity",
  },
  {
    title: "Sell Schrute Farms beets on the site",
    notes: "Dwight insists. Out of our reach this year.",
    project: "site",
  },
] as const;

async function capturedIdeas(
  request: APIRequestContext,
  office: SampleOffice,
  initiatives: Record<"wuphf" | "release", string>,
  author: Author,
): Promise<void> {
  const ids: string[] = [];
  for (const idea of IDEAS) {
    const created = await request.post("/api/ideas", {
      data: {
        title: idea.title,
        notes: idea.notes,
        projectId: idea.project ? office.projects[idea.project].id : null,
      },
    });
    expect(created.ok(), await created.text()).toBe(true);
    ids.push(((await created.json()) as { id: string }).id);
  }
  for (const [index, id] of ids.entries()) {
    await queryOfficeDatabase(
      `update ideas set captured_at = $2, captured_by = $3::jsonb where id = $1`,
      [id, iso(dayAt(6 - index, "16:20")), json(author)],
    );
  }
  const [, second, third, , , sixth] = ids;
  await queryOfficeDatabase(`update ideas set state = 'shaped', initiative_id = $2 where id = $1`, [
    second,
    initiatives.wuphf,
  ]);
  await queryOfficeDatabase(`update initiatives set origin_idea_id = $2 where id = $1`, [
    initiatives.wuphf,
    second,
  ]);
  await queryOfficeDatabase(`update ideas set state = 'shaped', task_id = $2 where id = $1`, [
    third,
    office.taskIds["client-search"],
  ]);
  await queryOfficeDatabase(`update tasks set origin_idea_id = $2 where id = $1`, [
    office.taskIds["client-search"],
    third,
  ]);
  await queryOfficeDatabase(`update ideas set state = 'dropped', dropped_at = $2 where id = $1`, [
    sixth,
    iso(dayAt(2, "11:10")),
  ]);
}

interface PullRequestSeed {
  readonly key: string;
  readonly state: "open" | "merged" | "closed";
  readonly checks: "passing" | "failing";
}

/** A Task is Done once Publish opens its pull request: the one done today still waits for its merge. */
const PULL_REQUESTS: readonly PullRequestSeed[] = [
  ...TASKS.filter(({ standing }) => standing === "done").map(
    ({ key }) =>
      ({ key, state: key === "dark-theme" ? "open" : "merged", checks: "passing" }) as const,
  ),
  { key: "kotlin-2-2", state: "open", checks: "failing" },
  { key: "remove-v1", state: "closed", checks: "passing" },
];

async function pullRequestsAndCi(office: SampleOffice): Promise<void> {
  for (const project of Object.values(office.projects)) trackOrigin(project.path);
  const runIds = new Map<ProjectKey, number>();
  const numbers = new Map<ProjectKey, number>();
  for (const seed of PULL_REQUESTS) {
    const spec = TASKS.find(({ key }) => key === seed.key)!;
    const folder = PROJECTS[spec.project].folder;
    const fullName = `${GITHUB_ACCOUNT}/${folder}`;
    const taskId = office.taskIds[seed.key] ?? "";
    const number = (numbers.get(spec.project) ?? 40) + 1;
    numbers.set(spec.project, number);
    pullRequestNumbers.set(seed.key, number);
    const openedAt = spec.endedAt
      ? new Date(dayAt(spec.endedAt.daysAgo, spec.endedAt.time).getTime() - 2 * MINUTE)
      : dayAt(1, "13:00");
    const endedAt = seed.state === "open" ? null : new Date(openedAt.getTime() + 9 * MINUTE);
    const url = pullRequestUrl(spec, number);
    await queryOfficeDatabase(
      `insert into pull_requests (id, project_id, task_id, remote_url, number, url, title, branch, base_branch,
         opened_at, state, checks, mergeable, head_commit, base_commit, checked_at, ended_at, stale)
       values ($1, $2, $3, $4, $5, $6, $7, $8, 'main', $9, $10, $11, 'yes', $12, $13, $14, $15, false)`,
      [
        randomUUID(),
        office.projects[spec.project].id,
        taskId,
        `${FAKE_GITHUB_URL}/${fullName}.git`,
        number,
        url,
        spec.title,
        `office/${taskId}`,
        iso(openedAt),
        seed.state,
        seed.checks,
        commitOf(seed.key),
        commitOf("main"),
        iso(dayAt(0, "14:20")),
        endedAt ? iso(endedAt) : null,
      ],
    );
    if (endedAt) {
      await queryOfficeDatabase(`update tasks set pull_request_end = $2::jsonb where id = $1`, [
        taskId,
        json({
          outcome: seed.state,
          number,
          url,
          at: iso(endedAt),
          method: seed.state === "merged" ? "squash" : null,
          by: { kind: "code-host", name: "dunder-mifflin-bot" },
        }),
      ]);
    }
    const runId = (runIds.get(spec.project) ?? 9_000) + 1;
    runIds.set(spec.project, runId);
    await addRun(fullName, {
      id: runId + (spec.project === "infinity" ? 0 : spec.project === "site" ? 100 : 200),
      name: "CI",
      displayTitle: spec.title,
      runNumber: runId - 9_000,
      status: "completed",
      conclusion: seed.checks === "failing" ? "failure" : "success",
      headBranch: seed.state === "merged" ? "main" : `office/${taskId}`,
      headSha: commitOf(seed.key),
      startedAt: iso(openedAt),
      updatedAt: iso(new Date(openedAt.getTime() + 6 * MINUTE)),
    });
  }
}

/**
 * Work › CI runs lists the runs of the repository the base branch tracks. Set only once the live
 * sessions have started, since a Task's start fetches that upstream, and the fake GitHub serves no
 * git.
 */
function trackOrigin(repository: string): void {
  for (const [name, value] of [
    ["branch.main.remote", "origin"],
    ["branch.main.merge", "refs/heads/main"],
  ] as const) {
    execFileSync("git", ["config", name, value], { cwd: repository, stdio: "ignore" });
  }
}

async function dayTokens(): Promise<void> {
  const week = [1_900_000, 2_600_000, 3_100_000, 2_300_000, 4_200_000, 5_800_000, 1_600_000];
  const days: [string, number][] = week.map((total, index) => [
    iso(dayAt(index, "00:00")).slice(0, 10),
    total,
  ]);
  // The status strip's Tokens today reads the service's own day, which is the day after the seeded
  // one on a run before 14:45 UTC: that day reads as the seeded one.
  const serviceDay = iso(new Date()).slice(0, 10);
  if (serviceDay !== days[0]?.[0]) days.push([serviceDay, week[0] ?? 0]);
  for (const [day, total] of days) {
    await queryOfficeDatabase(
      `insert into day_tokens (day, input, output, cache_read, cache_creation) values ($1, $2, $3, $4, $5)
       on conflict (day) do update set input = excluded.input, output = excluded.output,
         cache_read = excluded.cache_read, cache_creation = excluded.cache_creation`,
      [
        day,
        Math.round(total * 0.05),
        Math.round(total * 0.03),
        Math.round(total * 0.82),
        Math.round(total * 0.1),
      ],
    );
  }
}
