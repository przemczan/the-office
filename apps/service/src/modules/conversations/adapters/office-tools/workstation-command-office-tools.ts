import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import { OfficeToolRegistry, type OfficeToolResult } from "../../../engine/index.js";
import { RoleCards } from "../../../people/index.js";
import {
  ProjectNotFound,
  ProjectRefused,
  ProjectService,
  WorkstationCommands,
  type WorkstationCommandRunRecord,
} from "../../../projects/index.js";
import { HeldCalls, type HeldCallOutcome } from "../../application/held-calls.js";
import { SessionStops } from "../../application/session-stops.js";
import { RUN_WORKSTATION_COMMAND_TOOL } from "../../domain/session-instructions.js";
import { ThreadRepository } from "../../ports/thread-repository.js";
import { fenced, refusal, tailOf } from "./command-output-words.js";

const DESCRIPTION = `Runs one shell command on the workstation, as The Office's user and in its home folder, to repair a Project's environment: installing a missing toolchain such as uv, or fixing PATH. The Office runs it and records it on the Project's page, with its output. It never needs root: sudo, su, doas, pkexec, run0 and system package managers (apt, dnf, pacman, snap and the like) are refused, and so are git push and the secrets, The Office's own data folder, .env and the Projects' folders; give the user a command needing root to run themselves, and change a Project's code through a Task. A command that downloads and runs a script, such as curl … | sh, is allowed, and the approval shows its exact text. Your Workstation commands Authority decides the call: Allowed runs it at once; Ask me or Consult holds it as an approval card, so end your turn: the answer comes as your next message, and after "Allow once" you repeat the same call, word for word, which then runs once; Never doesn't offer the tool. After a command passes, run run_environment_check for the Project to confirm.`;

const input = z.object({
  project: z.string().describe("The Project's id, as list_projects gives it."),
  commandLine: z
    .string()
    .describe("The one command line to run, for Bash; its exact text is what the user approves."),
  why: z.string().describe("Why you run it, in a sentence or two."),
});

type Input = z.infer<typeof input>;

/**
 * The Office tool that runs one command on the workstation to repair a Project's environment (spec
 * §5.5): refused at once when the rules refuse its text, else held behind the Workstation commands
 * Authority row, then run and recorded by Projects. It waits for the command, which stops when the
 * session does.
 */
@Injectable()
export class WorkstationCommandOfficeTools implements OnModuleInit {
  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly projects: ProjectService,
    private readonly commands: WorkstationCommands,
    private readonly heldCalls: HeldCalls,
    private readonly threads: ThreadRepository,
    private readonly roleCards: RoleCards,
    private readonly stops: SessionStops,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      name: RUN_WORKSTATION_COMMAND_TOOL,
      area: "operations",
      description: DESCRIPTION,
      input,
      run: (given, { sessionId }) => this.run(sessionId, given),
    });
  }

  private async run(sessionId: string, given: Input): Promise<OfficeToolResult> {
    const thread = await this.threads.findBySession(sessionId);
    if (!thread) return refusal("The Office doesn't know this session's Thread.");
    const commandLine = given.commandLine.trim();
    if (commandLine === "") return refusal("Give the command line to run.");
    try {
      const project = await this.projects.find(given.project.trim());
      if (!project) return refusal(`The Office has no Project "${given.project.trim()}".`);
      const problems = await this.commands.problemsOf(project.id, commandLine);
      if (problems.length > 0) {
        return refusal(
          `The Office refuses this command:\n${problems.map((problem) => `- ${problem}`).join("\n")}`,
        );
      }
      const outcome = await this.heldCalls.holdForGroup(
        "workstationCommands",
        "Workstation commands",
        {
          sessionId,
          call: `Run on the workstation for the Project ${project.name}: ${commandLine}`,
          context: `${given.why}\n\nProject: ${project.name}\n\nCommand:\n${fenced(commandLine)}\n\nIt runs on the workstation as The Office's user, in its home folder.`,
          why: given.why,
          card: {
            action: `run a command on the workstation for the Project ${project.name}`,
            description: "It runs as The Office's user, in its home folder.",
            input: { project: project.name, commandLine, why: given.why },
            callAsSent: { project: project.id, commandLine, why: given.why },
          },
        },
      );
      if (outcome.kind === "refused") return refusal(outcome.reason);
      if (outcome.kind === "held") {
        return {
          text: `The call waits on ${outcome.waitingOn}, as a Decision in this Thread. End your turn now: their answer comes as your next message, and after "Allow once" you make the same call, with the same input, which then runs once.`,
          isError: false,
        };
      }
      const approvedBy = await this.approverOf(outcome);
      const run = await this.commands.run({
        projectId: project.id,
        commandLine,
        why: given.why,
        askedBy: { roleKey: thread.roleKey, name: await this.nameOf(thread.roleKey) },
        ...(approvedBy !== undefined && { approvedBy }),
        threadId: thread.id,
        ...(thread.home.kind === "task" && { taskId: thread.home.taskId }),
        signal: this.stops.signalOf(sessionId),
      });
      return answer(project.name, run);
    } catch (error) {
      if (error instanceof ProjectRefused || error instanceof ProjectNotFound) {
        return refusal(error.message);
      }
      throw error;
    }
  }

  /** Who approved the call, by name: the user, or the Consultant; none when it was Allowed. */
  private async approverOf(
    outcome: Extract<HeldCallOutcome, { kind: "proceed" }>,
  ): Promise<string | undefined> {
    if (outcome.allowedBy) return outcome.allowedBy.name;
    if (outcome.allowedByConsultant === undefined) return undefined;
    return this.nameOf(outcome.allowedByConsultant);
  }

  /** The name of the person filling the Role, or its key when nobody fills it now. */
  private async nameOf(roleKey: string): Promise<string> {
    return (await this.roleCards.find(roleKey))?.card.name ?? roleKey;
  }
}

/** How the command went, with the tail of its output; a pass points to the environment check. */
function answer(projectName: string, run: WorkstationCommandRunRecord): OfficeToolResult {
  const lines = [
    `The command ended: ${run.outcome}, exit code ${run.exitCode ?? "none"}, ${Math.round(run.durationMs / 1000)} s.`,
  ];
  const tail = tailOf(run.output);
  if (tail !== "") lines.push(fenced(tail));
  if (run.outcome === "passed") {
    lines.push(
      `Run run_environment_check for ${projectName} to confirm the environment now passes.`,
    );
  }
  return { text: lines.join("\n\n"), isError: run.outcome !== "passed" };
}
