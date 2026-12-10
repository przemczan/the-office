import { Injectable } from "@nestjs/common";
import { ProjectSpaceSource, type ProjectSpaceOfProject } from "../ports/project-space-source.js";

/**
 * The Project spaces, given by Files as The Office starts through the composition root: Files reads
 * the Projects' names through Projects, so Projects can't ask it directly (the module template's
 * registry). With none registered, no Project has a Project space.
 */
@Injectable()
export class ProjectSpaceRegistry extends ProjectSpaceSource {
  private registered: ProjectSpaceSource | undefined;

  register(source: ProjectSpaceSource): void {
    this.registered = source;
  }

  async of(projectId: string): Promise<ProjectSpaceOfProject | undefined> {
    return this.registered?.of(projectId);
  }

  async all(): Promise<ReadonlyMap<string, ProjectSpaceOfProject>> {
    return this.registered?.all() ?? new Map();
  }
}
