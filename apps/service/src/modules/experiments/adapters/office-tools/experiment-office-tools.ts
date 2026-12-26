import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import { CORE_AREA, OfficeToolRegistry, type OfficeTool } from "../../../engine/index.js";
import { ExperimentStarts } from "../../application/experiment-starts.js";
import { Experiments } from "../../application/experiments.js";
import { experimentLine, experimentRecord, failedOutputWords } from "../experiment-words.js";
import { answered } from "../office-actions/experiment-tool-answers.js";

const LIST_INPUT = z.object({
  projectId: z
    .string()
    .min(1)
    .optional()
    .describe("Only this Project's Experiments, by its id; every Project's when left out."),
});
const READ_INPUT = z.object({
  experimentId: z.uuid().describe("The Experiment's id, as list_experiments gives it."),
});

/** The Office tools every session reads Experiments with (spec §2.21, "Who may do what"). */
@Injectable()
export class ExperimentOfficeTools implements OnModuleInit {
  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly experiments: Experiments,
    private readonly starts: ExperimentStarts,
  ) {}

  onModuleInit(): void {
    this.registry.register(this.listExperiments());
    this.registry.register(this.readExperiment());
  }

  private listExperiments(): OfficeTool<typeof LIST_INPUT> {
    return {
      name: "list_experiments",
      area: CORE_AREA,
      description:
        "Lists the Experiments, in which an Agent tries changes against a score, the one changed last first: each one's id, title, Project, state, how far it is or why it couldn't start, and whether it has a final check.",
      input: LIST_INPUT,
      run: ({ projectId }) =>
        answered(async () => {
          const experiments = (await this.experiments.list()).filter(
            ({ experiment }) => projectId === undefined || experiment.projectId === projectId,
          );
          return experiments.map(experimentLine).join("\n") || "There is no Experiment.";
        }),
    };
  }

  private readExperiment(): OfficeTool<typeof READ_INPUT> {
    return {
      name: "read_experiment",
      area: CORE_AREA,
      description:
        "Reads an Experiment whole: its goal, score command, checks, files that may change, budget, runs per try, who makes the tries and on which engine, usage cap, why it can't start yet, and its start: every score, the checks' results and the output of the command that failed. Of its final check it says only whether there is one.",
      input: READ_INPUT,
      run: ({ experimentId }) =>
        answered(async () => {
          const read = await this.experiments.read(experimentId);
          const failedRunId = read.start?.failure?.runId;
          const output = failedRunId && (await this.starts.outputOf(experimentId, failedRunId));
          return [experimentRecord(read), ...(output ? [failedOutputWords(output)] : [])].join(
            "\n",
          );
        }),
    };
  }
}
