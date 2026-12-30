import { Injectable, type OnModuleInit } from "@nestjs/common";
import { DRAWN_PARTS_INSTRUCTIONS } from "@the-office/contracts";
import { z } from "zod";
import { CORE_AREA, OfficeToolRegistry } from "../../../engine/index.js";
import { READ_DRAWN_PARTS_INSTRUCTIONS_TOOL } from "../../domain/session-instructions.js";

/**
 * The instructions are worded as measured (docs/design/openui-proof.md), for an answer that is
 * drawn; this keeps them from making every later answer one.
 */
const WHEN_THEY_HOLD =
  "What follows holds only for an answer in this chat that you decided to draw, because a picture says more there than a sentence or a small table would. Any other answer stays in words. Never put a drawn block in a Decision, a Proposal, a record, a Handover note or a call.";

/**
 * The Office tool a chat's session reads the drawn parts' instructions with once an answer needs
 * them (spec §2.4.4); `SessionPlaces` offers it.
 */
@Injectable()
export class DrawnPartsOfficeTools implements OnModuleInit {
  constructor(private readonly registry: OfficeToolRegistry) {}

  onModuleInit(): void {
    this.registry.register({
      name: READ_DRAWN_PARTS_INSTRUCTIONS_TOOL,
      area: CORE_AREA,
      description:
        "Reads how to draw a chart, stat cards, a comparison or a list of Tasks in your answer in this chat. Read it once, before the first answer you draw.",
      input: z.object({}),
      run: () =>
        Promise.resolve({
          text: `${WHEN_THEY_HOLD}\n\n${DRAWN_PARTS_INSTRUCTIONS}`,
          isError: false,
        }),
    });
  }
}
