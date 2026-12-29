import { describe, expect, it } from "vitest";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import type { Project } from "../domain/project.js";
import { aProject } from "../domain/project.fixtures.js";
import type { CommitTree, Git } from "../ports/git.js";
import type { ProjectRepository } from "../ports/project-repository.js";
import type { ProjectCommandRunner } from "./project-command-runner.js";
import { SharedCacheFillSources } from "./shared-cache-fill-sources.js";
import type { TaskBases } from "./task-bases.js";

type Files = Readonly<Record<string, string>>;

/** Over a repository whose commits hold these files. */
function sourcesOver(project: Project, commits: Readonly<Record<string, Files>> = {}) {
  const projects: Pick<ProjectRepository, "find"> = {
    find: (id) => Promise.resolve(id === project.id ? project : undefined),
  };
  const git = {
    commitTree: (_path: string, commit: string): Pick<CommitTree, "filePaths" | "bytesOf"> => ({
      filePaths: () => Promise.resolve(Object.keys(commits[commit] ?? {})),
      bytesOf: (path) => Promise.resolve(Buffer.from(commits[commit]?.[path] ?? "")),
    }),
  };
  return new SharedCacheFillSources(
    projects as ProjectRepository,
    {} as TaskBases,
    git as unknown as Git,
    {} as ProjectCommandRunner,
    new OfficeDataDirectory("/office-data"),
  );
}

const BASE: Files = {
  ".devcontainer/compose.yaml": "services: {}",
  "gradle/libs.versions.toml": "kotlin = 2.0",
  "gradle.properties": "daemon=false",
  "src/main.kt": "main",
};

describe("SharedCacheFillSources", () => {
  it("digests the listed files and folders and .devcontainer/, and nothing else", async () => {
    const project = aProject({
      sharedCache: { commandKey: "test", commandsBefore: [], files: ["gradle"] },
    });
    const sources = sourcesOver(project, {
      base: BASE,
      code: { ...BASE, "src/main.kt": "changed", "gradle.properties": "daemon=true" },
      listed: { ...BASE, "gradle/libs.versions.toml": "kotlin = 2.1" },
      definition: { ...BASE, ".devcontainer/compose.yaml": "services: { app: {} }" },
    });

    const base = await sources.digestAt(project.id, "base");

    expect(base).toBeDefined();
    expect(await sources.digestAt(project.id, "code")).toBe(base);
    expect(await sources.digestAt(project.id, "listed")).not.toBe(base);
    expect(await sources.digestAt(project.id, "definition")).not.toBe(base);
  });

  it("digests nothing with no files listed, as only the user starts a fill then", async () => {
    const project = aProject({
      sharedCache: { commandKey: "test", commandsBefore: [], files: [] },
    });

    expect(await sourcesOver(project, { base: BASE }).digestAt(project.id, "base")).toBeUndefined();
  });

  it("answers the commands in order, naming those the Project no longer has", async () => {
    const project = aProject({
      runEnvironment: "on",
      sharedCache: { commandKey: "test", commandsBefore: ["install", "gone"], files: [] },
    });

    const source = await sourcesOver(project).find(project.id);

    expect(source?.commands.map(({ name }) => name)).toEqual(["Install", "Test"]);
    expect(source?.missingCommands).toEqual(["gone"]);
    expect(source?.runEnvironmentOn).toBe(true);
  });
});
