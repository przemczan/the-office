import { Body, Controller, Delete, Get, Param, Post, Put, UseFilters } from "@nestjs/common";
import {
  addProjectSchema,
  androidVersionChangeSchema,
  commandChangeSchema,
  environmentChangeSchema,
  installCommandChangeSchema,
  installInputsChangeSchema,
  pipelineForPublishingABranchChangeSchema,
  projectCommandSchema,
  projectSkillListSchema,
  type AddProject,
  type AndroidVersionChange,
  type CommandChange,
  type EnvironmentChange,
  type InstallCommandChange,
  type InstallInputsChange,
  type PipelineForPublishingABranchChange,
  type Project as ProjectResponse,
  type ProjectRemoteNeeds,
  type RemoteNeeds as RemoteNeedsResponse,
  type ProjectCommand,
  type ProjectSkill,
} from "@the-office/contracts";
import { ContractPipe } from "../../../../platform/http/contract-pipe.js";
import { SignedIn, userOf } from "../../../../platform/http/signed-in-requests.js";
import { ProjectSkills } from "../../../skills/index.js";
import type { RemoteNeeds } from "../../../office-identity/index.js";
import { ProjectRemotes } from "../../application/project-remotes.js";
import { ProjectService } from "../../application/project-service.js";
import type { Project } from "../../domain/project.js";
import { ProjectRefusalsFilter } from "./project-refusals.filter.js";
import { ProjectResponder } from "./project-responder.js";
import { byUser } from "./setting-changed-by.js";

@Controller("projects")
@UseFilters(ProjectRefusalsFilter)
export class ProjectsController {
  constructor(
    private readonly projects: ProjectService,
    private readonly projectSkills: ProjectSkills,
    private readonly remotes: ProjectRemotes,
    private readonly responder: ProjectResponder,
  ) {}

  private respond(project: Project): Promise<ProjectResponse> {
    return this.responder.respond(project);
  }

  @Post()
  async add(
    @Body(new ContractPipe(addProjectSchema)) { runEnvironmentAnswer, ...newProject }: AddProject,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ProjectResponse> {
    return this.respond(
      await this.projects.add(
        newProject,
        runEnvironmentAnswer && { answer: runEnvironmentAnswer, by: userOf(signedIn) },
      ),
    );
  }

  @Get()
  async list(): Promise<ProjectResponse[]> {
    return this.responder.respondAll(await this.projects.list());
  }

  @Get(":id")
  async read(@Param("id") id: string): Promise<ProjectResponse> {
    return this.respond(await this.projects.read(id));
  }

  @Put(":id/install-command")
  async changeInstallCommand(
    @Param("id") id: string,
    @Body(new ContractPipe(installCommandChangeSchema)) { commandLine }: InstallCommandChange,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ProjectResponse> {
    return this.respond(
      await this.projects.changeInstallCommand(id, commandLine, byUser(signedIn)),
    );
  }

  @Post(":id/commands")
  async addCommand(
    @Param("id") id: string,
    @Body(new ContractPipe(projectCommandSchema)) command: ProjectCommand,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ProjectResponse> {
    return this.respond(await this.projects.addCommand(id, command, byUser(signedIn)));
  }

  @Put(":id/commands/:key")
  async changeCommand(
    @Param("id") id: string,
    @Param("key") key: string,
    @Body(new ContractPipe(commandChangeSchema)) change: CommandChange,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ProjectResponse> {
    return this.respond(await this.projects.changeCommand(id, key, change, byUser(signedIn)));
  }

  @Delete(":id/commands/:key")
  async removeCommand(
    @Param("id") id: string,
    @Param("key") key: string,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ProjectResponse> {
    return this.respond(await this.projects.removeCommand(id, key, byUser(signedIn)));
  }

  @Put(":id/install-inputs")
  async changeInstallInputs(
    @Param("id") id: string,
    @Body(new ContractPipe(installInputsChangeSchema)) { installInputs }: InstallInputsChange,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ProjectResponse> {
    return this.respond(
      await this.projects.changeInstallInputs(id, installInputs, byUser(signedIn)),
    );
  }

  @Put(":id/environment")
  async changeEnvironment(
    @Param("id") id: string,
    @Body(new ContractPipe(environmentChangeSchema)) { environment }: EnvironmentChange,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ProjectResponse> {
    return this.respond(await this.projects.changeEnvironment(id, environment, byUser(signedIn)));
  }

  @Put(":id/android-version")
  async changeAndroidVersion(
    @Param("id") id: string,
    @Body(new ContractPipe(androidVersionChangeSchema)) { androidVersion }: AndroidVersionChange,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ProjectResponse> {
    return this.respond(
      await this.projects.changeAndroidVersion(id, androidVersion, byUser(signedIn)),
    );
  }

  @Put(":id/pipeline-for-publishing-a-branch")
  async changePipelineForPublishingABranch(
    @Param("id") id: string,
    @Body(new ContractPipe(pipelineForPublishingABranchChangeSchema))
    change: PipelineForPublishingABranchChange,
    @SignedIn() signedIn: SignedIn,
  ): Promise<ProjectResponse> {
    return this.respond(
      await this.projects.changePipelineForPublishingABranch(id, change, byUser(signedIn)),
    );
  }

  /**
   * Which part of the Office identity the base branch's remote needs, read from the repository
   * each time; apart from the record, so a list of Projects runs no git.
   */
  @Get(":id/remote-needs")
  async remoteNeeds(@Param("id") id: string): Promise<ProjectRemoteNeeds> {
    const needs = await this.remotes.needsOf(await this.projects.read(id));
    return { remoteNeeds: needs === undefined ? null : toRemoteNeedsResponse(needs) };
  }

  /** The repository's own skills and commands, read from its checkout; never stored. */
  @Get(":id/skills")
  async skills(@Param("id") id: string): Promise<ProjectSkill[]> {
    const project = await this.projects.read(id);
    return projectSkillListSchema.parse(await this.projectSkills.of(project.id, project.path));
  }
}

function toRemoteNeedsResponse(needs: RemoteNeeds): RemoteNeedsResponse {
  switch (needs.kind) {
    // The wire knows one host with a sign-in, GitHub, by its own names.
    case "signed-in-https":
      return { kind: "github-https", missing: needs.missing.map(() => "sign-in-with-github") };
    case "ssh":
      return { kind: needs.kind, host: needs.host, port: needs.port, missing: [...needs.missing] };
    default:
      return needs;
  }
}
