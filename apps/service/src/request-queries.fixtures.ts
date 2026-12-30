import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import type { Pool } from "pg";
import { ANN_LEE } from "./modules/conversations/index.fixtures.js";
import { aRole, RoleRepository } from "./modules/people/index.fixtures.js";
import { CiRunWatch, type CiRun } from "./modules/projects/index.js";
import { DATABASE_POOL } from "./platform/database/database-pool.js";
import { SIGNED_IN_FOR_TESTS } from "./platform/http/signed-in-requests.fixtures.js";

/** A row by its columns' names; a column left out takes its default. */
type Row = Readonly<Record<string, unknown>>;

/** The records the routes of one record are asked for; every round of the seed adds to them. */
export interface RecordsAskedFor {
  readonly taskId: string;
  readonly initiativeId: string;
  readonly projectId: string;
  readonly threadId: string;
  readonly experimentId: string;
  readonly roadmapId: string;
}

/** A round's own Task, Initiative and Project. */
type RoundsRecords = Pick<RecordsAskedFor, "taskId" | "initiativeId" | "projectId">;

const AT = "2026-10-25T09:00:00.000Z";
const LEFT_AT = "2026-10-24T18:00:00.000Z";
const ANN = { kind: "user", user: ANN_LEE };
const ANN_WITH_KIND = { kind: "user", ...ANN_LEE };
const NO_TOKENS = { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 };
const PIPELINE = "quick-fix";
const ENDED_WELL: Row = { ended_at: AT, outcome: { status: "done", summary: "Built." } };

/**
 * Fills a database of its own with records of every kind the list routes answer. Rows, not
 * requests: no event is published, so nothing starts in the background, and hundreds of records
 * take less than a second. Each round makes a Project, a person, an Initiative, an Idea and a
 * Roadmap of its own, with Tasks in every state, so a read per record of any kind shows.
 */
export class SeededOffice {
  /** What the CI run watch lists; it keeps its runs in memory, as a code host told it. */
  readonly ciRuns: CiRun[] = [];
  private readonly pool: Pool;
  private rounds = 0;
  private askedFor: RecordsAskedFor | undefined;

  constructor(private readonly app: INestApplication) {
    this.pool = app.get<Pool>(DATABASE_POOL, { strict: false });
    app.get(CiRunWatch, { strict: false }).list = () => ({ runs: this.ciRuns, projects: [] });
  }

  get records(): RecordsAskedFor {
    if (!this.askedFor) throw new Error("Seed a round first.");
    return this.askedFor;
  }

  /** What the rounds share: the holders of the duties the routes look for, and a user who left. */
  async prepare(): Promise<void> {
    await this.hire(["planner", "developer", "reviewer", "cto", "devops"]);
    await this.insert("user_activity", [
      { user_id: SIGNED_IN_FOR_TESTS.userId, last_active_at: LEFT_AT, left_at: LEFT_AT },
    ]);
  }

  private async hire(keys: readonly string[]): Promise<void> {
    const roles = this.app.get(RoleRepository, { strict: false });
    for (const key of keys) {
      const role = aRole({ key });
      await roles.add({ ...role, card: { ...role.card, name: `Ada ${key}` } });
    }
  }

  async addRounds(count: number): Promise<void> {
    for (let added = 0; added < count; added += 1) await this.addRound();
  }

  private async addRound(): Promise<void> {
    const round = this.rounds;
    this.rounds += 1;
    const roleKey = `person-${round}`;
    const projectId = `project-${round}`;
    const pipelineId = `project-pipeline-${round}`;
    const own = { taskId: randomUUID(), initiativeId: randomUUID(), projectId };
    const threadId = randomUUID();
    const experimentId = randomUUID();
    const roadmapId = randomUUID();
    this.askedFor ??= { ...own, threadId, experimentId, roadmapId };
    const asked = this.askedFor;

    await this.hire([roleKey]);
    await this.insert("projects", [
      {
        id: projectId,
        name: `Project ${round}`,
        path: `/nowhere/${projectId}`,
        repository_url: `https://github.com/acme/${projectId}`,
        base_branch: "main",
        mark_label: "PR",
        mark_colour: "teal",
        install_command: "npm ci",
        publishing_mode: "merge",
        default_pipeline: PIPELINE,
        use_project_skills: false,
        added_at: AT,
      },
    ]);
    await this.addPipelines(round, projectId, pipelineId);
    const shapingId = randomUUID();
    const [ideaId, shapedIdeaId] = [randomUUID(), randomUUID()];
    await this.insert("initiatives", [
      {
        ...this.initiative(own.initiativeId, `Initiative ${round}`, "active"),
        short_name: `initiative-${round}`,
        pipelines: [{ projectId, pipelineId }],
        branches: [{ projectId, madeAt: AT }],
      },
      this.initiative(shapingId, `Shaping ${round}`, "shaping"),
    ]);
    await this.insert("ideas", [
      this.idea(ideaId, `Idea ${round}`, "new", projectId),
      {
        ...this.idea(shapedIdeaId, `Shaped ${round}`, "shaped", null),
        initiative_id: own.initiativeId,
      },
    ]);
    await this.insert("roadmaps", [
      {
        id: roadmapId,
        name: `Roadmap ${round}`,
        goal: "Ship it.",
        project_ids: [projectId],
        created_at: AT,
        created_by: ANN,
      },
    ]);
    const item = { added_at: AT, added_by: ANN };
    await this.insert("roadmap_items", [
      { ...item, roadmap_id: roadmapId, record_kind: "idea", record_id: ideaId },
      {
        ...item,
        roadmap_id: asked.roadmapId,
        record_kind: "initiative",
        record_id: own.initiativeId,
      },
    ]);
    await this.insert("waits", [
      {
        ...item,
        waiting_kind: "idea",
        waiting_id: ideaId,
        waits_for_kind: "initiative",
        waits_for_id: own.initiativeId,
      },
    ]);
    await this.insert("saved_views", [
      { id: randomUUID(), name: `View ${round}`, filters: { priority: "high" }, saved_at: AT },
    ]);
    await this.insert("notifications", [
      {
        id: randomUUID(),
        kind: "outcomes.task-done",
        line: `Task ${round} is Done.`,
        points_to: { kind: "task", taskId: own.taskId },
        raised_at: AT,
      },
    ]);
    await this.pool.query(
      `insert into notification_deliveries (notification_id, user_id, channels)
       select id, $1, '["in-app"]' from notifications on conflict do nothing`,
      [SIGNED_IN_FOR_TESTS.userId],
    );
    await this.addExperiment(experimentId, projectId, roleKey);
    await this.addOtherWork(round, own);
    const queuedId = await this.addTasks(round, own, shapingId, asked);
    await this.addThreads(round, own, queuedId, roleKey, { threadId, experimentId }, asked);
    await this.addFromTheCodeHost(round, own, asked);
  }

  private async addPipelines(round: number, projectId: string, id: string): Promise<void> {
    await this.pool.query(
      `insert into pipelines (id, name, description, stages)
       select $1, $2, description, stages from pipelines where id = $3`,
      [`pipeline-${round}`, `Pipeline ${round}`, PIPELINE],
    );
    await this.pool.query(
      `insert into project_pipelines (id, project_id, name, description, stages)
       select $1, $2, $3, description, stages from pipelines where id = $4`,
      [id, projectId, `Project Pipeline ${round}`, PIPELINE],
    );
  }

  /** A Task in each state, some in other records than the round's; answers the queued one. */
  private async addTasks(
    round: number,
    own: RoundsRecords,
    shapingId: string,
    asked: RecordsAskedFor,
  ): Promise<string> {
    const { projectId, initiativeId } = own;
    const [backlogId, queuedId, atGateId, doneId] = Array.from({ length: 4 }, () => randomUUID());
    const ready = { pipeline_id: PIPELINE, estimated_tokens: 100_000, plan_confirmed: true };
    const tasks: Row[] = [
      { id: own.taskId, state: "in-progress", initiative_id: initiativeId, ...ready },
      { id: backlogId, state: "backlog", initiative_id: asked.initiativeId },
      { state: "planning", initiative_id: shapingId, blocked_by: [backlogId] },
      { id: queuedId, state: "ready", initiative_id: initiativeId, ...ready },
      { state: "ready", project_id: asked.projectId, ...ready },
      { id: atGateId, state: "waiting-on-you", ...ready, pipeline_id: "publish-a-branch" },
      { state: "paused", ...ready },
      { id: doneId, state: "done", ended_at: AT, ...ready },
      { state: "in-progress", made_for: "onboard", ...ready, pipeline_id: "onboard" },
    ];
    await this.insert(
      "tasks",
      tasks.map((task, index) => ({
        id: randomUUID(),
        title: `Task ${round}.${index}`,
        project_id: projectId,
        priority: "normal",
        order_key: `round-${String(round).padStart(4, "0")}-${index}`,
        plan: "Do it.",
        created_by: ANN,
        created_at: AT,
        ...task,
      })),
    );
    await this.pool.query(
      `insert into task_stages (task_id, pipeline_id, stages, made_at)
       select tasks.id, pipelines.id, pipelines.stages, $1
       from tasks join pipelines on pipelines.id = tasks.pipeline_id
       where tasks.state in ('in-progress', 'waiting-on-you', 'paused', 'done')
       on conflict do nothing`,
      [AT],
    );
    await this.insert(
      "task_state_changes",
      [asked.taskId, doneId].map((id) => ({
        task_id: id,
        from_state: "ready",
        to_state: "in-progress",
        changed_at: AT,
        changed_by: ANN,
      })),
    );
    await this.insert("queue", [
      {
        task_id: queuedId,
        place: round + 1,
        queued_at: AT,
        queued_by: ANN,
        reasons: ["The Office-wide limit is reached."],
        short_reasons: ["Office-wide limit"],
      },
    ]);
    await this.insert("task_outcomes", [{ task_id: doneId, outcome: "done", occurred_at: AT }]);
    await this.insert("stage_runs", [
      this.stageRun(own.taskId, "implement", 1000),
      this.stageRun(atGateId, "review-the-diff", 1),
      { ...this.stageRun(doneId, "implement", 1), ...ENDED_WELL },
      { ...this.stageRun(asked.taskId, "implement", round + 1), ...ENDED_WELL },
    ]);
    return queuedId as string;
  }

  /** Threads in every home, with Decisions: the round's own, and one more on the Task asked for. */
  private async addThreads(
    round: number,
    own: RoundsRecords,
    queuedId: string,
    roleKey: string,
    { threadId, experimentId }: { readonly threadId: string; readonly experimentId: string },
    asked: RecordsAskedFor,
  ): Promise<void> {
    const planningThreadId = randomUUID();
    const askingId = randomUUID();
    const threads: Row[] = [
      { id: threadId, ...home("chat", roleKey) },
      { ...home("chat", roleKey), state: "answering", answering_since: AT },
      { id: askingId, ...home("task", asked.taskId) },
      { ...home("task", own.taskId), state: "answering", answering_since: AT },
      { ...home("task", queuedId), state: "answering", answering_since: AT },
      { id: planningThreadId, ...home("initiative", asked.initiativeId) },
      { ...home("initiative", own.initiativeId), state: "answering", answering_since: AT },
      home("experiment", experimentId),
    ].map((thread) => ({
      id: randomUUID(),
      role_key: roleKey,
      title: `Thread ${round}`,
      state: "waiting",
      tokens: NO_TOKENS,
      started_at: AT,
      session: {
        id: randomUUID(),
        roleKey,
        cardVersion: 1,
        engineId: "claude-code",
        startedAt: AT,
        lastCallAt: AT,
        contextTokens: 34_000,
        startContextTokens: 33_000,
        full: false,
        officeInstructionsVersion: 0,
      },
      ...thread,
    }));
    await this.insert("threads", threads);
    await this.insert(
      "thread_messages",
      threads.map(({ id }) => ({
        id: randomUUID(),
        thread_id: id,
        body: { kind: "person", roleKey, text: "Here is what I found." },
        at: AT,
      })),
    );
    await this.insert("initiative_planning_threads", [
      {
        thread_id: planningThreadId,
        initiative_id: asked.initiativeId,
        auto_mode: false,
        with_user: false,
        opened_by: ANN,
        opened_at: AT,
      },
    ]);
    const decision = {
      kind: "question",
      role_key: roleKey,
      question: "Which way?",
      context: "Both work.",
      options: ["This", "That"],
      recommendation: { option: 0, reason: "It is simpler." },
      asked_at: AT,
    };
    await this.insert("decisions", [
      { ...decision, id: randomUUID(), thread_id: askingId, task_id: asked.taskId },
      { ...decision, id: randomUUID(), thread_id: planningThreadId, task_id: own.taskId },
      {
        ...decision,
        id: randomUUID(),
        thread_id: planningThreadId,
        put_to: "cto",
        auto_mode: {
          topic: "other",
          duty: "answers-in-auto-mode",
          fellBack: false,
          passedOver: [],
        },
      },
    ]);
    await this.insert("proposals", [
      {
        id: randomUUID(),
        thread_id: threadId,
        drafted_by: roleKey,
        drafted_at: AT,
        change: { kind: "hire-from-preset", roleKey: "tester", name: "Bo" },
        status: "open",
      },
    ]);
  }

  /** What Activity lists besides sessions. */
  private async addOtherWork(round: number, { taskId, projectId }: RoundsRecords): Promise<void> {
    await this.insert("test_instances", [
      {
        id: randomUUID(),
        project_id: projectId,
        branch: "main",
        target_key: "web",
        target_name: "Web",
        kind: "hosted",
        state: "running",
        commit: "abc1234",
        port: 40_000 + round,
        launched_by: ANN,
        launched_at: AT,
        running_at: AT,
      },
    ]);
    await this.insert("action_runs", [
      {
        id: randomUUID(),
        project_id: projectId,
        action_key: "release",
        action_name: "Release",
        kind: "project-command",
        state: "running",
        source_kind: "branch",
        branch: "main",
        start_commit: "abc1234",
        started_by: ANN_LEE,
        started_at: AT,
      },
    ]);
    await this.insert("connected_devices", [
      {
        id: randomUUID(),
        task_id: taskId,
        project_id: projectId,
        kind: "android-usb",
        name: `Phone ${round}`,
        device_key: `phone-${round}`,
        state: "connected",
        ever_connected: true,
        connected_by: ANN_LEE,
        connected_at: AT,
      },
    ]);
  }

  private async addExperiment(id: string, projectId: string, roleKey: string): Promise<void> {
    await this.insert("experiments", [
      {
        id,
        project_id: projectId,
        state: "ended",
        set_up_by: ANN_WITH_KIND,
        created_at: AT,
        changed_at: AT,
        title: `Faster ${projectId}`,
        goal: "Make it faster.",
        score_command: "npm run score",
        commands_before: [],
        score_label: "ms",
        better: "lower",
        runs_per_try: 1,
        time_limit_minutes: 10,
        smallest_improvement: 1,
        checks: [],
        files_that_may_change: ["src/**"],
        locked_files: [],
        tries: 5,
        role_key: roleKey,
        usage_cap: { fiveHour: 80, sevenDay: 80, dailyCap: 80 },
        started_at: AT,
        ended_at: AT,
        result: "nothing-better",
        end_reason: "tries",
      },
    ]);
    await this.insert("experiment_tries", [
      {
        experiment_id: id,
        number: 1,
        state: "finished",
        started_at: AT,
        parent: "abc1234",
        change: "Cached it.",
        reason: "It was read twice.",
        sent_back: false,
        restarts: 0,
        finished_at: AT,
        result: "undone",
        checks: [],
      },
    ]);
  }

  private async addFromTheCodeHost(
    round: number,
    { taskId, projectId }: RoundsRecords,
    asked: RecordsAskedFor,
  ): Promise<void> {
    const remoteUrl = `https://github.com/acme/${projectId}`;
    await this.insert("pull_requests", [
      {
        id: randomUUID(),
        project_id: projectId,
        task_id: taskId,
        remote_url: remoteUrl,
        number: round + 1,
        url: `${remoteUrl}/pull/${round + 1}`,
        title: `Pull request ${round}`,
        branch: `office/${taskId}`,
        base_branch: "main",
        opened_at: AT,
        state: "open",
        checks: "failing",
        mergeable: "conflicts",
      },
    ]);
    await this.insert("issue_links", [
      {
        id: randomUUID(),
        project_id: projectId,
        remote_url: remoteUrl,
        number: round + 1,
        task_id: taskId,
        title: `Issue ${round}`,
        url: `${remoteUrl}/issues/${round + 1}`,
        author_login: "ann",
        author_url: "https://github.com/ann",
        imported_at: AT,
        imported_by: ANN,
      },
    ]);
    const run = { id: round + 1, number: round + 1, attempt: 1 };
    const workflow = { workflowId: "ci", workflow: "CI" };
    const url = `${remoteUrl}/actions/runs/${run.id}`;
    const failure = {
      project_id: projectId,
      attempt: run.attempt,
      run_number: run.number,
      workflow_id: workflow.workflowId,
      workflow: workflow.workflow,
      branch_group: "base-branch",
      branch: "main",
      commit: "abc1234",
      url,
      recorded_at: AT,
    };
    await this.insert("ci_failures", [
      { ...failure, id: randomUUID(), run_id: run.id, outcome: "opened", task_id: taskId },
      {
        ...failure,
        id: randomUUID(),
        run_id: 100_000 + run.id,
        outcome: "joined",
        task_id: asked.taskId,
      },
    ]);
    this.ciRuns.push({
      ...run,
      ...workflow,
      projectId,
      taskId: null,
      title: `CI run ${round}`,
      trigger: "push",
      branch: "main",
      commit: "abc1234",
      status: "failed",
      startedAt: new Date(AT),
      updatedAt: new Date(AT),
      url,
    });
  }

  private initiative(id: string, name: string, state: string): Row {
    return { id, name, outcome: "It works.", state, created_by: ANN, created_at: AT };
  }

  private idea(id: string, title: string, state: string, projectId: string | null): Row {
    return {
      id,
      title,
      notes: "",
      project_id: projectId,
      state,
      initiative_id: null,
      captured_by: ANN,
      captured_at: AT,
    };
  }

  private stageRun(taskId: unknown, stageKey: string, number: number): Row {
    return { id: randomUUID(), task_id: taskId, stage_key: stageKey, number, started_at: AT };
  }

  /** Postgres types each value by its column. */
  private async insert(table: string, rows: readonly Row[]): Promise<void> {
    for (const row of rows) {
      const columns = Object.keys(row).join(", ");
      await this.pool.query(
        `insert into ${table} (${columns})
         select ${columns} from jsonb_populate_record(null::${table}, $1)`,
        [JSON.stringify(row)],
      );
    }
  }
}

function home(kind: string, id: string): Row {
  return { home_kind: kind, home_id: id };
}
