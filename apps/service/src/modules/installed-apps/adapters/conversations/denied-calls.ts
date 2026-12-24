import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import { EventBus } from "../../../../platform/events/event-bus.js";
import { APPROVAL_OPTIONS, DecisionAnswered } from "../../../conversations/index.js";
import { InstalledApps } from "../../application/installed-apps.js";
import { InstalledAppNotFound } from "../../domain/installed-app-refused.js";
import type { Operation } from "../../domain/operations.js";
import { AgentSessions } from "../../ports/agent-sessions.js";
import { operationOfTool } from "../office-tools/installed-app-operation-tools.js";

const callAsSentSchema = z.object({ action: z.string() });

/** Keeps a denied call of an Installed app's operation in its record (spec §2.18, "The record"). */
@Injectable()
export class DeniedCalls implements OnModuleInit {
  constructor(
    private readonly events: EventBus,
    private readonly apps: InstalledApps,
    private readonly sessions: AgentSessions,
  ) {}

  onModuleInit(): void {
    this.events.subscribe(DecisionAnswered, (answered) => this.record(answered));
  }

  private async record({ thread, decision }: DecisionAnswered): Promise<void> {
    const denied = deniedOperation(decision);
    if (denied === undefined || decision.roleKey === undefined) return;
    const { answer, roleKey, taskId } = decision;
    const consultant = answer?.answeredBy;
    const denier =
      consultant === undefined
        ? (answer?.user?.name ?? answer?.atUsersRequest?.user?.name ?? "the user")
        : await this.sessions.nameOf(consultant);
    const by = {
      kind: "person",
      roleKey,
      name: await this.sessions.nameOf(roleKey),
      threadId: thread.id,
      taskId: taskId ?? null,
      askedBy: null,
    } as const;
    try {
      const { installedAppId, operation } = denied;
      await this.apps.recordRefused(installedAppId, operation, by, `Denied by ${denier}.`);
    } catch (error) {
      // Removed while the call waited: nothing is left to refuse.
      if (!(error instanceof InstalledAppNotFound)) throw error;
    }
  }
}

function deniedOperation({
  questions,
  answer,
}: DecisionAnswered["decision"]):
  { readonly installedAppId: string; readonly operation: Operation } | undefined {
  const [question] = questions;
  if (question?.kind !== "choice" || answer?.kind !== "submitted") return undefined;
  const [given] = answer.answers;
  const chosen = given?.kind === "option" ? question.options[given.option] : undefined;
  const { heldCall } = question;
  if (chosen !== APPROVAL_OPTIONS[1] || heldCall?.subject === undefined) return undefined;
  const sent = callAsSentSchema.safeParse(heldCall.callAsSent);
  const operation = sent.success ? operationOfTool(sent.data.action) : undefined;
  return operation && { installedAppId: heldCall.subject.id, operation };
}
