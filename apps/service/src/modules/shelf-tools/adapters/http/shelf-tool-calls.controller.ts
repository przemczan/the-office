import { Body, Controller, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import {
  shelfToolCallRequestSchema,
  shelfToolCallSchema,
  type ShelfToolCall,
  type ShelfToolCallRequest,
  type ShelfToolCallResponse,
} from "@the-office/contracts";
import { z } from "zod";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { SignedIn } from "../../../../platform/http/signed-in-requests.js";
import { ToolCalls } from "../../application/tool-calls.js";
import { ToolCallRefused, type ToolCall, type ToolRequestAnswer } from "../../domain/tool-call.js";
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
    @SignedIn() { signedInDeviceId }: SignedIn,
  ): Promise<ShelfToolCallResponse> {
    try {
      this.usersOwnTab.refuseSharedCall(signedInDeviceId);
      const checked = checkedCall(call);
      const answer = await this.calls.answer({ toolId, version, page }, checked);
      return { answer: checked.call === "fetch" ? inBase64(answer as ToolRequestAnswer) : answer };
    } catch (error) {
      if (!(error instanceof ToolCallRefused)) throw error;
      return { refusal: { code: error.code, message: error.message } };
    }
  }
}

function checkedCall(given: unknown): ToolCall {
  const { data, error } = shelfToolCallSchema.safeParse(given);
  if (error) {
    throw new ToolCallRefused(
      "wrong-call",
      `The tool made a call The Office doesn't know: ${z.prettifyError(error)}`,
    );
  }
  return toToolCall(data);
}

function toToolCall(call: ShelfToolCall): ToolCall {
  if (call.call !== "fetch") return call;
  const { address, method, headers, body } = call;
  return {
    call: "fetch",
    request: { address, method, headers, body: body === null ? null : Buffer.from(body, "base64") },
  };
}

function inBase64({ body, ...answer }: ToolRequestAnswer) {
  return { ...answer, body: Buffer.from(body).toString("base64") };
}
