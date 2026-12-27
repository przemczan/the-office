import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseFilters,
} from "@nestjs/common";
import {
  answerShelfToolCreateSchema,
  answerShelfToolQuestionSchema,
  answerShelfToolWorkChangeSchema,
  shelfToolRecordQuerySchema,
  type AnswerShelfToolCreate,
  type AnswerShelfToolQuestion,
  type AnswerShelfToolWorkChange,
  type ShelfToolCallOutcome,
  type ShelfToolRecord,
  type ShelfToolRefusedSites,
  type ShelfToolRecordQuery,
  type ShelfToolRequestList,
  type ShelfToolRun,
  type ShelfToolTokensToday,
} from "@the-office/contracts";
import { z } from "zod";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { cursorFrom, cursorText } from "../../../../platform/http/page-cursors.js";
import { SignedIn, userOf } from "../../../../platform/http/signed-in-requests.js";
import { ToolCreates } from "../../application/tool-creates.js";
import { ToolQuestions } from "../../application/tool-questions.js";
import { RefusedSites } from "../../application/refused-sites.js";
import { ToolRecord } from "../../application/tool-record.js";
import { ToolTokens } from "../../application/tool-tokens.js";
import { ToolWorkChanges } from "../../application/tool-work-changes.js";
import { outcomeOf, toWaitingRequest } from "./shelf-tool-create-responses.js";
import { toTokensToday, toWaitingQuestion } from "./shelf-tool-question-responses.js";
import { toRecordEntry, toWholeRun } from "./shelf-tool-record-responses.js";
import { ShelfToolRefusalsFilter } from "./shelf-tool-refusals.filter.js";
import { toWaitingWorkChange } from "./shelf-tool-work-change-responses.js";
import { UsersOwnTab } from "./users-own-tab.js";

const toolParamsSchema = z.object({ toolId: z.uuid() });
const runParamsSchema = toolParamsSchema.extend({ runId: z.uuid() });
const questionParamsSchema = toolParamsSchema.extend({ questionId: z.uuid() });
const workChangeParamsSchema = toolParamsSchema.extend({ changeId: z.uuid() });
const createParamsSchema = toolParamsSchema.extend({ createId: z.uuid() });

/** A tool's record, and the user's answer to what it asks first (spec §2.19). */
@Controller("shelf-tools/:toolId")
@UseFilters(ShelfToolRefusalsFilter)
export class ShelfToolRecordController {
  constructor(
    private readonly toolRecord: ToolRecord,
    private readonly refusedSites: RefusedSites,
    private readonly creates: ToolCreates,
    private readonly questions: ToolQuestions,
    private readonly workChanges: ToolWorkChanges,
    private readonly tokens: ToolTokens,
    private readonly usersOwnTab: UsersOwnTab,
  ) {}

  @Get("record")
  async read(
    @Param(new ContractPipe(toolParamsSchema)) { toolId }: z.infer<typeof toolParamsSchema>,
    @Query(new ContractPipe(shelfToolRecordQuerySchema)) { after }: ShelfToolRecordQuery,
  ): Promise<ShelfToolRecord> {
    const place = after === undefined ? undefined : cursorFrom(after);
    const { entries, next } = await this.toolRecord.page(toolId, place);
    return { entries: entries.map(toRecordEntry), next: cursorText(next ?? undefined) };
  }

  @Get("runs/:runId")
  async readRun(
    @Param(new ContractPipe(runParamsSchema)) { toolId, runId }: z.infer<typeof runParamsSchema>,
  ): Promise<ShelfToolRun> {
    return toWholeRun(await this.toolRecord.run(toolId, runId));
  }

  @Get("refused-sites")
  async readRefusedSites(
    @Param(new ContractPipe(toolParamsSchema)) { toolId }: z.infer<typeof toolParamsSchema>,
  ): Promise<ShelfToolRefusedSites> {
    return { sites: [...(await this.refusedSites.lastWeek(toolId))] };
  }

  /** What the tool asked first in the background, which waits for a user. */
  @Get("requests")
  async requests(
    @Param(new ContractPipe(toolParamsSchema)) { toolId }: z.infer<typeof toolParamsSchema>,
  ): Promise<ShelfToolRequestList> {
    const [creates, questions, workChanges] = await Promise.all([
      this.creates.waitingRequests(toolId),
      this.questions.waitingRequests(toolId),
      this.workChanges.waitingRequests(toolId),
    ]);
    const requests = [
      ...creates.map(toWaitingRequest),
      ...questions.map(toWaitingQuestion),
      ...workChanges.map(toWaitingWorkChange),
    ];
    return {
      requests: requests.toSorted((one, other) => one.askedAt.localeCompare(other.askedAt)),
    };
  }

  /** What the tool used of its daily token limit, and what used it. */
  @Get("tokens-today")
  async tokensToday(
    @Param(new ContractPipe(toolParamsSchema)) { toolId }: z.infer<typeof toolParamsSchema>,
  ): Promise<ShelfToolTokensToday> {
    return toTokensToday(await this.tokens.tokensToday(toolId));
  }

  /** The user's alone, so no Office tool answers one (spec §2.19, "Who gives access"). */
  @Post("creates/:createId/answer")
  @HttpCode(HttpStatus.OK)
  answer(
    @Param(new ContractPipe(createParamsSchema))
    { toolId, createId }: z.infer<typeof createParamsSchema>,
    @Body(new ContractPipe(answerShelfToolCreateSchema)) { create }: AnswerShelfToolCreate,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ShelfToolCallOutcome> {
    this.usersOwnTab.refuseShared(signedIn.signedInDeviceId);
    return outcomeOf(async () => ({
      answer: await this.creates.answer(toolId, createId, create, userOf(signedIn)),
    }));
  }

  /** The user's alone, as a create's is. */
  @Post("questions/:questionId/answer")
  @HttpCode(HttpStatus.OK)
  answerQuestion(
    @Param(new ContractPipe(questionParamsSchema))
    { toolId, questionId }: z.infer<typeof questionParamsSchema>,
    @Body(new ContractPipe(answerShelfToolQuestionSchema)) { ask }: AnswerShelfToolQuestion,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ShelfToolCallOutcome> {
    this.usersOwnTab.refuseShared(signedIn.signedInDeviceId);
    return outcomeOf(async () => ({
      answer: await this.questions.answer(toolId, questionId, ask, userOf(signedIn)),
    }));
  }

  /** The user's alone, as a create's is. */
  @Post("work-changes/:changeId/answer")
  @HttpCode(HttpStatus.OK)
  answerWorkChange(
    @Param(new ContractPipe(workChangeParamsSchema))
    { toolId, changeId }: z.infer<typeof workChangeParamsSchema>,
    @Body(new ContractPipe(answerShelfToolWorkChangeSchema)) { allow }: AnswerShelfToolWorkChange,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ShelfToolCallOutcome> {
    this.usersOwnTab.refuseShared(signedIn.signedInDeviceId);
    return outcomeOf(async () => ({
      answer: await this.workChanges.answer(toolId, changeId, allow, userOf(signedIn)),
    }));
  }
}
