import { Body, Controller, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import {
  shelfToolCallRequestSchema,
  type ShelfToolCallRequest,
  type ShelfToolCallResponse,
} from "@the-office/contracts";
import { z } from "zod";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { SignedIn, userOf } from "../../../../platform/http/signed-in-requests.js";
import { ToolCalls } from "../../application/tool-calls.js";
import { CreateAskedFirst } from "../../domain/tool-create.js";
import { QuestionAskedFirst } from "../../domain/tool-question.js";
import { WorkChangeAskedFirst } from "../../domain/tool-work-change.js";
import { checkedCall, onTheWire } from "../wire/tool-call-wire.js";
import { outcomeOf, toCreateRequest } from "./shelf-tool-create-responses.js";
import { toQuestionRequest } from "./shelf-tool-question-responses.js";
import { toWorkChangeRequest } from "./shelf-tool-work-change-responses.js";
import { UsersOwnTab } from "./users-own-tab.js";

const paramsSchema = z.object({ toolId: z.uuid() });

/**
 * The open page's end of the way in (spec §2.19): The Office's page says which tool and version it
 * opened, and what the tool sent is checked here. A refusal is an answer too, for the tool to read.
 */
@Controller("shelf-tools/:toolId/calls")
export class ShelfToolCallsController {
  constructor(
    private readonly calls: ToolCalls,
    private readonly usersOwnTab: UsersOwnTab,
  ) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  async answer(
    @Param(new ContractPipe(paramsSchema)) { toolId }: z.infer<typeof paramsSchema>,
    @Body(new ContractPipe(shelfToolCallRequestSchema))
    { version, page, call }: ShelfToolCallRequest,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ShelfToolCallResponse> {
    return outcomeOf(async () => {
      this.usersOwnTab.refuseSharedCall(signedIn.signedInDeviceId);
      const checked = checkedCall(call);
      const opened = { toolId, version, page, openedBy: userOf(signedIn) };
      const answer = await this.calls.answer(opened, checked);
      if (answer instanceof CreateAskedFirst) return { asked: toCreateRequest(answer) };
      if (answer instanceof QuestionAskedFirst) return { asked: toQuestionRequest(answer) };
      if (answer instanceof WorkChangeAskedFirst) return { asked: toWorkChangeRequest(answer) };
      return { answer: onTheWire(checked, answer) };
    });
  }
}
