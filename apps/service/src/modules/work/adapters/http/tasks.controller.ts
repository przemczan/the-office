import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseFilters,
} from "@nestjs/common";
import {
  archivedQuerySchema,
  causedByChangeSchema,
  foundInVersionChangeSchema,
  newTaskSchema,
  taskListQuerySchema,
  targetBranchChoicesQuerySchema,
  type TargetBranchChoices as TargetBranchChoicesResponse,
  type TargetBranchChoicesQuery,
  tagsChangeSchema,
  taskMoveCheckQuerySchema,
  type ArchivedQuery,
  type ArchivedTasksPage,
  type CausedByChange,
  type History,
  type FoundInVersionChange,
  type NewTask,
  type Readiness,
  type TaskReadinessList,
  type TaskListQuery,
  type StartCheck,
  type TagsChange,
  type Task as TaskResponse,
  type TaskSummary as TaskSummaryResponse,
  type TaskMoveCheckQuery,
  type TaskMoveCheck,
  type TaskWaysBack as TaskWaysBackResponse,
} from "@the-office/contracts";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { SignedIn } from "../../../../platform/http/signed-in-requests.js";
import { PlanningService } from "../../application/planning-service.js";
import { SearchService } from "../../application/search-service.js";
import { StartService } from "../../application/start-service.js";
import { TargetBranches } from "../../application/target-branches.js";
import { TaskService } from "../../application/task-service.js";
import { TaskWaysBack } from "../../application/task-ways-back.js";
import { reasonsOf } from "../../domain/wait.js";
import { searchedQuery } from "./searched-query.js";
import { authorOf } from "./signed-in-author.js";
import {
  toHistoryResponse,
  toReadinessResponse,
  toUsageEstimateResponse,
} from "./work-responses.js";
import { TaskResponses } from "./task-responses.js";
import { WorkRefusalsFilter } from "./work-refusals.filter.js";

@Controller("tasks")
@UseFilters(WorkRefusalsFilter)
export class TasksController {
  constructor(
    private readonly tasks: TaskService,
    private readonly planning: PlanningService,
    private readonly starting: StartService,
    private readonly search: SearchService,
    private readonly responses: TaskResponses,
    private readonly waysBack: TaskWaysBack,
    private readonly targetBranches: TargetBranches,
  ) {}

  @Post()
  async create(
    @Body(new ContractPipe(newTaskSchema)) given: NewTask,
    @SignedIn() signedIn: SignedIn,
  ): Promise<TaskResponse> {
    return this.responses.task(await this.tasks.create(given, authorOf(signedIn)));
  }

  /**
   * The Tasks on the board matching the query, every one without one, in the board's order; or
   * the archived Tasks, archived last first. Without their long texts, which `read` answers.
   */
  @Get()
  async list(
    @Query(new ContractPipe(taskListQuerySchema)) { query, archived }: TaskListQuery,
  ): Promise<TaskSummaryResponse[]> {
    const listed = archived
      ? await this.tasks.archived()
      : await this.search.tasksMatching(searchedQuery(query));
    return this.responses.summaries(listed);
  }

  /** A page of the archived Tasks, searched, filtered and counted in the store. */
  @Get("archived")
  async archived(
    @Query(new ContractPipe(archivedQuerySchema))
    { query, state, page, project }: ArchivedQuery,
  ): Promise<ArchivedTasksPage> {
    const filters = { state, page, projects: project };
    return this.responses.archivedPage(
      await this.tasks.archivedPage(searchedQuery(query), filters),
      filters,
    );
  }

  /** The "Before Ready" checklist of every Task on the board in Planning or Backlog. */
  @Get("readiness")
  async readinessOnTheBoard(): Promise<TaskReadinessList> {
    const readiness = await this.planning.readinessOnTheBoard();
    return [...readiness].map(([taskId, lines]) => ({ taskId, ...toReadinessResponse(lines) }));
  }

  @Get(":id")
  async read(@Param("id", ParseUUIDPipe) id: string): Promise<TaskResponse> {
    return this.responses.task(await this.tasks.read(id));
  }

  /** Its History, oldest first: its state changes and the edits of its fields, with who made each. */
  @Get(":id/history")
  async history(@Param("id", ParseUUIDPipe) id: string): Promise<History> {
    return toHistoryResponse(await this.tasks.history(id));
  }

  /** The Task whose work caused this Bug, or null for none. */
  @Put(":id/caused-by")
  async changeCausedBy(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ContractPipe(causedByChangeSchema)) { causedBy }: CausedByChange,
  ): Promise<TaskResponse> {
    return this.responses.task(await this.tasks.changeCausedBy(id, causedBy ?? undefined));
  }

  /** The version the Bug was found in, free text, or null for none. */
  @Put(":id/found-in-version")
  async changeFoundInVersion(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ContractPipe(foundInVersionChangeSchema)) { foundInVersion }: FoundInVersionChange,
  ): Promise<TaskResponse> {
    return this.responses.task(
      await this.tasks.changeFoundInVersion(id, foundInVersion ?? undefined),
    );
  }

  @Put(":id/tags")
  async changeTags(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ContractPipe(tagsChangeSchema)) { tags }: TagsChange,
    @SignedIn() signedIn: SignedIn,
  ): Promise<TaskResponse> {
    return this.responses.task(await this.tasks.changeTags(id, tags, authorOf(signedIn)));
  }

  /** The "Before Ready" checklist: what Mark Ready waits for, and what is met already. */
  @Get(":id/readiness")
  async readiness(@Param("id", ParseUUIDPipe) id: string): Promise<Readiness> {
    return toReadinessResponse(await this.planning.readiness(id));
  }

  /**
   * Why the Task can't start now, refusals apart from waits, the blockers holding it back, its
   * Overlaps, its Usage estimate and what starting it anyway past its usage caps does, for the Task
   * page beside Start.
   */
  @Get(":id/start")
  async startCheck(@Param("id", ParseUUIDPipe) id: string): Promise<StartCheck> {
    const {
      refusals,
      waits,
      blockers,
      initiativeWaits,
      overlaps,
      usageEstimate,
      pastUsageCaps,
      pastLimits,
    } = await this.starting.check(id);
    return {
      refusals: [...refusals],
      waits: reasonsOf(waits),
      blockers: blockers.map(({ id: taskId, title }) => ({ taskId, title })),
      initiativeWaits: initiativeWaits.map(({ kind, id: recordId, name }) => ({
        kind,
        id: recordId,
        name,
      })),
      overlaps: overlaps.map(({ taskId, title }) => ({ taskId, title })),
      usageEstimate: usageEstimate ? toUsageEstimateResponse(usageEstimate) : null,
      pastUsageCaps: pastUsageCaps
        ? {
            passes: [...pastUsageCaps.passes],
            engines: pastUsageCaps.engines.map(({ name, standingInFor }) => ({
              name,
              standingInFor: standingInFor ?? null,
            })),
            refusals: [...pastUsageCaps.refusals],
          }
        : null,
      pastLimits: pastLimits
        ? { passes: [...pastLimits.passes], refusals: [...pastLimits.refusals] }
        : null,
    };
  }

  /**
   * The Task's ways back (spec 2.4.5): Restart from… and Start over for a Task Paused by the user,
   * Reopen… to Backlog or Ready for a Dropped one, each offered or why not (null where the Task's
   * state has no such way back), whether it had started and where a reset takes its branch.
   */
  @Get(":id/ways-back")
  async waysBackOf(@Param("id", ParseUUIDPipe) id: string): Promise<TaskWaysBackResponse> {
    const { restart, startOver, reopen, reopenToReady, resetBranch, started, resetTo } =
      await this.waysBack.waysBack(id);
    return { restart, startOver, reopen, reopenToReady, resetBranch, started, resetTo };
  }

  /**
   * The branches the Task can pick as its Target branch: those known here, or with `?fetch=1` its
   * Project's remote fetched first (the Office action choose_target_branch picks one).
   */
  @Get(":id/target-branches")
  async targetBranchChoices(
    @Param("id", ParseUUIDPipe) id: string,
    @Query(new ContractPipe(targetBranchChoicesQuerySchema)) { fetch }: TargetBranchChoicesQuery,
  ): Promise<TargetBranchChoicesResponse> {
    const { baseBranch, lockedByInitiative, branches, fetchProblem } =
      await this.targetBranches.choices(id, { fetch });
    return {
      baseBranch,
      lockedByInitiative,
      branches: [...branches],
      fetchProblem: fetchProblem ?? null,
    };
  }

  /** Move's check: every reason the Task can't move to another Project now. */
  @Get(":id/move")
  async moveCheck(
    @Param("id", ParseUUIDPipe) id: string,
    @Query(new ContractPipe(taskMoveCheckQuerySchema)) { projectId }: TaskMoveCheckQuery,
  ): Promise<TaskMoveCheck> {
    return { problems: [...(await this.tasks.moveProblems(id, projectId))] };
  }
}
