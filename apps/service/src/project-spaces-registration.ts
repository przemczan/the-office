import { Injectable, type OnModuleInit } from "@nestjs/common";
import { ProjectSpaces, type ProjectSpaceShown } from "./modules/files/index.js";
import { ProjectSpaceRegistry, type ProjectSpaceOfProject } from "./modules/projects/index.js";

/**
 * Gives Projects the Project spaces Files keeps (spec §5.3, "Files is reached through ports of the
 * reader's own"): the composition root fills Projects' own port, as neither module imports the
 * other.
 */
@Injectable()
export class ProjectSpacesRegistration implements OnModuleInit {
  constructor(
    private readonly registry: ProjectSpaceRegistry,
    private readonly projectSpaces: ProjectSpaces,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      of: async (projectId) => {
        const shown = await this.projectSpaces.of(projectId);
        return shown && ofProject(shown);
      },
      all: async () =>
        new Map(
          [...(await this.projectSpaces.all())].map(([projectId, shown]) => [
            projectId,
            ofProject(shown),
          ]),
        ),
    });
  }
}

function ofProject({
  filesSpaceId,
  filesSpaceName,
  folderId,
  path,
  state,
}: ProjectSpaceShown): ProjectSpaceOfProject {
  return { filesSpaceId, filesSpaceName, folderId, path, state };
}
