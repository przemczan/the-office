import type {
  ExperimentEngine,
  ExperimentProject,
  ExperimentStaffing,
} from "./domain/experiment-problems.js";
import { ExperimentPeople } from "./ports/experiment-people.js";
import { ExperimentProjects } from "./ports/experiment-projects.js";

export const WINDOWS_ENGINE: ExperimentEngine = {
  engineId: "claude-max",
  name: "Claude Max",
  measure: { kind: "usage-windows", fiveHour: 38, sevenDay: 61 },
};

export const UNCAPPED_ENGINE: ExperimentEngine = {
  engineId: "claude-api",
  name: "Claude API",
  measure: { kind: "daily-cap", tokens: undefined, dollars: undefined },
};

export class ExperimentProjectsStandIn extends ExperimentProjects {
  readonly projects = new Map<string, ExperimentProject & { readonly folder: string }>();
  files: readonly string[] = [];

  find(projectId: string): Promise<ExperimentProject | undefined> {
    return Promise.resolve(this.projects.get(projectId));
  }

  folders(): Promise<readonly { name: string; folder: string }[]> {
    return Promise.resolve([...this.projects.values()]);
  }

  baseBranchFiles(): Promise<readonly string[]> {
    return Promise.resolve(this.files);
  }
}

/** Dana, the developer, who edits files, and Rae, the reviewer, who doesn't. */
export class ExperimentPeopleStandIn extends ExperimentPeople {
  implementer(): Promise<string | undefined> {
    return Promise.resolve("developer");
  }

  staffing(
    _projectId: string,
    { roleKey, engineId }: { readonly roleKey: string | null; readonly engineId: string | null },
  ): Promise<ExperimentStaffing> {
    const people = new Map([
      ["developer", { name: "Dana", editsFiles: true }],
      ["reviewer", { name: "Rae", editsFiles: false }],
    ]);
    const engines = [WINDOWS_ENGINE, UNCAPPED_ENGINE];
    return Promise.resolve({
      person: roleKey === null ? undefined : people.get(roleKey),
      engine: engines.find((each) => each.engineId === (engineId ?? WINDOWS_ENGINE.engineId)),
    });
  }
}
