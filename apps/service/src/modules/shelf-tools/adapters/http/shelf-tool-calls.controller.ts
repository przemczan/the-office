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
import { cursorFrom, cursorText } from "../../../../platform/http/page-cursors.js";
import { SignedIn, userOf } from "../../../../platform/http/signed-in-requests.js";
import { ToolCalls } from "../../application/tool-calls.js";
import type { TaskPlace } from "../../domain/office-read.js";
import { CreateAskedFirst } from "../../domain/tool-create.js";
import { ToolCallRefused, type ToolCall, type ToolRequestAnswer } from "../../domain/tool-call.js";
import { outcomeOf, toCreateRequest } from "./shelf-tool-create-responses.js";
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
      return answer instanceof CreateAskedFirst
        ? { asked: toCreateRequest(answer) }
        : { answer: onTheWire(checked, answer) };
    });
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
  if (call.call === "create.idea") {
    const { title, notes, project } = call;
    return { call: "create", content: { record: "idea", title, notes, projectId: project } };
  }
  if (call.call === "create.task") {
    const { call: _call, project, ...task } = call;
    return { call: "create", content: { record: "task", ...task, projectId: project } };
  }
  if (call.call === "read.tasks") {
    const { after, ...asked } = call;
    return after === undefined ? asked : { ...asked, after: placeFrom(after) };
  }
  if (call.call !== "fetch") return call;
  const { address, method, headers, body } = call;
  return {
    call: "fetch",
    request: { address, method, headers, body: body === null ? null : Buffer.from(body, "base64") },
  };
}

/** Where the page before ended. A tool may send any text, so one the database can't read is refused too. */
function placeFrom(after: string): TaskPlace {
  try {
    const { at, id } = cursorFrom(after);
    if (at.getTime() > 0 && z.uuid().safeParse(id).success) return { at, id };
  } catch {
    // Refused below, as one that names no Task.
  }
  throw new ToolCallRefused("wrong-call", "The tool asked for a page of Tasks that isn't there.");
}

/** The answer in the contract's shape; Nest writes its dates as ISO text. */
function onTheWire({ call }: ToolCall, answer: unknown): unknown {
  if (call === "fetch") return inBase64(answer as ToolRequestAnswer);
  if (call === "read.tasks") {
    const { tasks, next } = answer as { readonly tasks: unknown; readonly next: TaskPlace | null };
    return { tasks, next: cursorText(next ?? undefined) };
  }
  return answer;
}

function inBase64({ body, ...answer }: ToolRequestAnswer) {
  return { ...answer, body: Buffer.from(body).toString("base64") };
}
